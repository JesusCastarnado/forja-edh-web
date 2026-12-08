// Simulador de partidas (goldfish): tu mazo juega solo contra un rival que no hace nada, miles de veces, para medir
// cuánto tarda en ganar y cómo arranca. No usa el DOM: corre en un Web Worker (js/simworker.js).
//
// Es una aproximación: no aplica el texto de cada carta, solo lo que se puede sacar de forma fiable (coste, tierras,
// maná, fuerza de las criaturas, prisa, doble daño, infectar, robar, daño directo a los rivales y fichas que crean).
// La IA juega de forma voraz: tierra, rampa, comandante, amenazas, y ataca con todo cada turno.
//
// Las cartas llegan ya «traducidas» (simCard() en js/goldfish.js):
// { n, cmc, land, basic, tapped, perm, cr, pow, haste, ds, infect, mana, dork, ls: {bf, hand, basic, tapped} | null,
//   draw, burn, tok: { n, pow, haste } | null }

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const landsIn = (h, C) => h.reduce((n, i) => n + (C[i].land ? 1 : 0), 0);
const isRamp = c => !c.land && (c.mana > 0 || !!c.ls);
const dmgOf = c => (c.cr && !c.dork ? c.pow * (c.ds ? 2 : 1) : 0) + (c.tok ? c.tok.n * c.tok.pow : 0);

// Mulligan de Commander: el primero es gratis; se repite si la mano tiene menos de 2 o más de 5 tierras (hasta 2 veces).
// Del segundo en adelante se ponen cartas al fondo: las tierras de más o las más caras.
function openingHand(deck, C) {
  let lib, hand, mulls = 0;
  for (;;) {
    lib = shuffle(deck.slice()); hand = lib.splice(0, 7);
    const nl = landsIn(hand, C);
    if ((nl >= 2 && nl <= 5) || mulls >= 2) break;
    mulls++;
  }
  for (let k = 0; k < Math.max(0, mulls - 1); k++) {
    const nl = landsIn(hand, C);
    let worst = -1;
    hand.forEach((i, j) => { if (worst < 0) { worst = j; return; } const a = C[i], b = C[hand[worst]];
      const score = x => (x.land ? (nl > 3 ? 100 : -100) : x.cmc); if (score(a) > score(b)) worst = j; });
    lib.push(hand.splice(worst, 1)[0]);
  }
  return { lib, hand, mulls };
}

/* ---------- combos (de Commander Spellbook) ---------- */
// Un combo son las claves de sus cartas. Está montado si cada pieza está ya en juego, en la mano o (el comandante)
// en la zona de mando, y hay maná para lanzar las que faltan: entonces se gana ese turno. Solo llegan aquí los que
// ganan la partida (daño o pérdida de vidas infinitos, «win the game»…); los requisitos extra no se comprueban.
export const nk = s => String(s).toLowerCase().split(" // ")[0].trim();
const keysOf = combos => (combos || []).map(c => [...new Set(c.map(nk))]); // mismo orden que la lista recibida
// cmdCost: Map(clave → coste) de los comandantes que siguen en la zona de mando. Devuelve el índice del combo o -1.
function readyCombo(combos, hand, K, inPlay, cmdCost, avail) {
  for (let k = 0; k < combos.length; k++) {
    let cost = 0, ok = true;
    for (const p of combos[k]) {
      if (inPlay.has(p)) continue;
      const hi = hand.findIndex(i => K[i] === p);
      if (hi >= 0) { cost += K.cmc[hand[hi]]; continue; }
      if (cmdCost.has(p)) { cost += cmdCost.get(p); continue; }
      ok = false; break;
    }
    if (ok && cost <= avail) return k;
  }
  return -1;
}
// Tutor: trae a la mano una pieza que falte del combo más cercano (el que tenga menos piezas por conseguir).
function tutorFor(combos, hand, lib, K, inPlay, cmdCost) {
  let best = -1, bestMiss = Infinity;
  for (const combo of combos) {
    const miss = combo.filter(p => !inPlay.has(p) && !cmdCost.has(p) && !hand.some(i => K[i] === p));
    if (!miss.length || miss.length >= bestMiss) continue;
    const k = lib.findIndex(i => miss.includes(K[i]));
    if (k >= 0) { best = k; bestMiss = miss.length; }
  }
  if (best >= 0) hand.push(lib.splice(best, 1)[0]);
  return best >= 0;
}
// Claves de las cartas de un mazo (y su coste), para comparar con las piezas de los combos sin rehacerlas cada vez.
function keyTable(C) { const K = C.map(c => nk(c.n)); K.cmc = C.map(c => c.cmc); return K; }
const cmdCostOf = st => { const m = new Map(); st.forEach(x => { if (!x.out) m.set(nk(x.c.n), x.c.cmc + 2 * x.casts); }); return m; };

// Una partida. Devuelve lo que pasó, turno a turno.
function playGame(C, deck, cmds, o) {
  const { lib, hand, mulls } = openingHand(deck, C);
  const cmdState = cmds.map(c => ({ c, casts: 0, out: false }));
  let lands = 0, tappedLands = 0, rocks = 0, life = o.life, poison = 0, cmdDmg = 0, cmdTurn = 0;
  const dorks = [], crs = []; // dorks: maná de criaturas (mareadas el primer turno); crs: criaturas que atacan
  const per = [], dmgBy = new Map();
  let win = 0, how = "", burnLast = false, comboIdx = -1;
  const addDmg = (name, d) => { if (!win) dmgBy.set(name, (dmgBy.get(name) || 0) + d); }; // solo hasta ganar
  const drawN = n => { for (let k = 0; k < n && lib.length; k++) hand.push(lib.shift()); };
  const K = o.K, combos = o.combosK, inPlay = new Set(); // inPlay: claves de lo que está en juego (piezas de combo)
  const tryCombo = (t, avail) => { if (win || !combos.length) return; const k = readyCombo(combos, hand, K, inPlay, cmdCostOf(cmdState), avail); if (k >= 0) { win = t; how = "combo"; comboIdx = k; } };
  for (let t = 1; t <= o.maxTurns; t++) {
    // Enderezar: lo que entró girado o mareado ya sirve.
    lands += tappedLands; tappedLands = 0;
    dorks.forEach(d => { d.sick = false; }); crs.forEach(x => { x.sick = false; });
    if (t > 1 || o.drawFirst) drawN(1);
    // Tierra: mejor una que entre enderezada.
    let li = hand.findIndex(i => C[i].land && !C[i].tapped);
    if (li < 0) li = hand.findIndex(i => C[i].land);
    if (li >= 0) { const i = hand.splice(li, 1)[0], c = C[i]; inPlay.add(K[i]); if (c.tapped) tappedLands++; else lands++; }
    let avail = lands + rocks + dorks.reduce((n, d) => n + (d.sick ? 0 : d.mana), 0);
    tryCombo(t, avail); // ¿se puede montar un combo con todo el maná del turno?
    // Lanzar lo mejor que se pueda pagar, hasta que no quepa nada más.
    for (;;) {
      let best = null, bestScore = -1;
      const consider = (cost, score, act) => { if (cost <= avail && score > bestScore) { best = { cost, act }; bestScore = score; } };
      hand.forEach((i, j) => {
        const c = C[i]; if (c.land) return;
        let s;
        if (isRamp(c)) s = t <= 6 ? 100 - c.cmc : 30;
        else if (c.burn && c.burn >= life) s = 200;
        else if (dmgOf(c)) s = 50 + dmgOf(c) * 4 + c.cmc;
        else if (c.draw) s = hand.length <= 3 ? 70 : 40 + c.draw;
        else if (c.burn) s = 35 + c.burn;
        else if (c.tutor && combos.length) s = 75; // buscar la pieza que falta del combo
        else s = 10 + c.cmc; // el resto: se lanza para usar el maná, pero no hace nada en la simulación
        if (combos.length && combos.some(cb => cb.includes(K[i]))) s += 15; // las piezas de combo, antes
        consider(c.cmc, s, () => cast(hand.splice(j, 1)[0]));
      });
      cmdState.forEach(x => { if (!x.out) consider(x.c.cmc + 2 * x.casts, 90 + dmgOf(x.c) * 4, () => castCmd(x)); });
      if (!best) break;
      avail -= best.cost; best.act();
    }
    tryCombo(t, avail); // con lo que ha entrado este turno y el maná que queda
    function cast(i) {
      const c = C[i];
      if (c.perm) inPlay.add(K[i]);
      if (c.tutor && combos.length) tutorFor(combos, hand, lib, K, inPlay, cmdCostOf(cmdState));
      if (c.mana > 0) { if (c.dork) dorks.push({ mana: c.mana, sick: true }); else { rocks += c.mana; avail += c.mana; } }
      if (c.ls) {
        for (let n = 0; n < c.ls.bf; n++) { const k = lib.findIndex(x => C[x].land && (!c.ls.basic || C[x].basic)); if (k >= 0) { lib.splice(k, 1); if (c.ls.tapped) tappedLands++; else { lands++; avail++; } } }
        for (let n = 0; n < c.ls.hand; n++) { const k = lib.findIndex(x => C[x].land && (!c.ls.basic || C[x].basic)); if (k >= 0) hand.push(lib.splice(k, 1)[0]); }
        shuffle(lib);
      }
      // Las criaturas de maná se giran para dar maná: no atacan.
      if (c.cr && c.pow > 0 && !c.dork) crs.push({ n: c.n, pow: c.pow, ds: c.ds, infect: c.infect, sick: !c.haste });
      if (c.tok) for (let k = 0; k < c.tok.n; k++) crs.push({ n: c.n, pow: c.tok.pow, ds: false, infect: false, sick: !c.tok.haste });
      if (c.draw) drawN(c.draw);
      if (c.burn) { life -= c.burn; addDmg(c.n, c.burn); burnLast = true; }
    }
    function castCmd(x) {
      x.casts++; x.out = true; if (!cmdTurn) cmdTurn = t;
      const c = x.c; inPlay.add(nk(c.n));
      if (c.mana > 0 && c.dork) dorks.push({ mana: c.mana, sick: true });
      if (c.cr && c.pow > 0 && !c.dork) crs.push({ n: c.n, pow: c.pow, ds: c.ds, infect: c.infect, sick: !c.haste, cmd: true });
      if (c.tok) for (let k = 0; k < c.tok.n; k++) crs.push({ n: c.n, pow: c.tok.pow, ds: false, infect: false, sick: !c.tok.haste });
      if (c.draw) drawN(c.draw);
    }
    if (!win && life <= 0) { win = t; how = "directo"; }
    // Combate: el rival no bloquea; ataca todo lo que no esté mareado.
    if (!win) {
      let dealt = 0;
      for (const x of crs) {
        if (x.sick) continue;
        const d = x.pow * (x.ds ? 2 : 1);
        if (x.infect) poison += d; else { life -= d; dealt += d; }
        if (x.cmd && !x.infect) cmdDmg += d;
        addDmg(x.n, d);
      }
      if (dealt) burnLast = false;
      if (poison >= 10) { win = t; how = "veneno"; }
      else if (cmdDmg >= 21) { win = t; how = "comandante"; }
      else if (life <= 0) { win = t; how = burnLast ? "directo" : "combate"; }
    }
    // La partida sigue hasta el último turno aunque ya se haya ganado, para medir bien el maná de cada turno.
    per.push({ lands: lands + tappedLands, mana: lands + tappedLands + rocks + dorks.reduce((n, d) => n + d.mana, 0), cmd: cmdTurn > 0, handLands: landsIn(hand, C) });
  }
  return { win, how, mulls, cmdTurn, per, dmgBy, comboIdx };
}

// Muchas partidas. onProgress(hechas) se llama cada cierto número de partidas.
// combos (opcional): listas de nombres de las cartas de cada combo que gana la partida.
export function simulateSolo(C, cmds, opts = {}, onProgress = null) {
  const o = { games: 1000, maxTurns: 20, life: 40, drawFirst: true, combos: [], ...opts };
  o.K = keyTable(C); o.combosK = keysOf(o.combos);
  const deck = C.map((_, i) => i);
  const T = o.maxTurns;
  const winAt = new Array(T + 1).fill(0), how = { combate: 0, comandante: 0, veneno: 0, directo: 0, combo: 0 };
  const comboWins = new Array(o.combosK.length).fill(0);
  const acc = Array.from({ length: T + 1 }, () => ({ lands: 0, mana: 0, drop: 0, cmd: 0, n: 0 }));
  const dmg = new Map();
  let mull1 = 0, mull2 = 0, screw = 0, flood = 0, cmdSum = 0, cmdN = 0, cmdBy4 = 0, noWin = 0;
  const step = Math.max(100, Math.floor(o.games / 50));
  for (let g = 0; g < o.games; g++) {
    const r = playGame(C, deck, cmds, o);
    if (r.mulls >= 1) mull1++; if (r.mulls >= 2) mull2++;
    if (r.win) { winAt[r.win]++; how[r.how]++; if (r.comboIdx >= 0) comboWins[r.comboIdx]++; } else noWin++;
    if (r.cmdTurn) { cmdSum += r.cmdTurn; cmdN++; if (r.cmdTurn <= 4) cmdBy4++; }
    for (let t = 1; t <= T; t++) {
      const p = r.per[t - 1], a = acc[t];
      a.lands += p.lands; a.mana += p.mana; if (p.lands >= t) a.drop++; if (p.cmd) a.cmd++; a.n++;
    }
    // Corto de tierras: 2 o menos en juego en el turno 4. Inundado: 10 o más tierras vistas (en juego y en la mano)
    // en el turno 8, de unas 15 cartas: casi todo lo que robas es tierra.
    if (r.per[3].lands <= 2) screw++;
    if (T >= 8 && r.per[7].lands + r.per[7].handLands >= 10) flood++;
    for (const [n, d] of r.dmgBy) dmg.set(n, (dmg.get(n) || 0) + d);
    if (onProgress && (g + 1) % step === 0) onProgress(g + 1);
  }
  // Mediana y percentiles del turno de victoria (las que no ganan cuentan como «más tarde que el último turno»).
  const wins = o.games - noWin, pct = q => { let need = Math.ceil(o.games * q), s = 0; for (let t = 1; t <= T; t++) { s += winAt[t]; if (s >= need) return t; } return null; };
  let sum = 0; for (let t = 1; t <= T; t++) sum += winAt[t] * t;
  const byT = k => winAt.slice(1, k + 1).reduce((a, b) => a + b, 0);
  const totalDmg = [...dmg.values()].reduce((a, b) => a + b, 0) || 1;
  return {
    games: o.games, maxTurns: T, life: o.life,
    winAt, how, combos: o.combos.length, comboWins: comboWins.map((n, k) => ({ k, n })).filter(x => x.n).sort((a, b) => b.n - a.n), wins, noWin, mean: wins ? sum / wins : null, median: pct(0.5), fast: pct(0.1), slow: pct(0.9),
    by6: byT(6), by8: byT(8), by10: byT(10),
    mull1, mull2, screw, flood,
    cmd: cmds.length ? { avg: cmdN ? cmdSum / cmdN : null, pct: cmdN / o.games, by4: cmdBy4 } : null,
    acc: acc.map(a => ({ lands: a.n ? a.lands / a.n : 0, mana: a.n ? a.mana / a.n : 0, drop: a.n ? a.drop / a.n : 0, cmd: a.n ? a.cmd / a.n : 0 })),
    top: [...dmg].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, d]) => ({ n, share: d / totalDmg, perGame: d / o.games })),
  };
}

/* ==================== contra rivales (2 a 4 mazos) ==================== */
// Cada mazo juega como en solitario (mulligan, tierra, rampa, comandante, amenazas, robo) y además:
// - ataca al rival con menos vidas; cada criatura ataca si no va a morir contra el mejor bloqueador de ese rival,
//   si es evasiva o si no tiene quién la bloquee (las demás se quedan para defender);
// - el que defiende bloquea donde le sale bien (sobrevive o mata a la atacante) y se sacrifica criaturas solo si
//   el ataque sería letal. Cuentan vuela, alcance, amenaza, arrollar, toque mortal, vínculo vital, vigilancia,
//   indestructible y doble daño;
// - la eliminación quita la mayor amenaza enemiga; el barrido se lanza si los rivales tienen mucha más fuerza
//   en la mesa; el daño directo va al rival con menos vidas (o a todos, si la carta lo dice);
// - los comandantes que mueren vuelven a la zona de mando (y el impuesto sube al relanzarlos).
// Se elimina a un jugador a 0 vidas, con 10 de veneno o con 21 de daño de un mismo comandante. Gana el último
// que queda; si en o.maxRounds rondas quedan varios, es un empate. Los contrarrestos no se simulan.
const threat = x => x.pow * (x.ds ? 2 : 1) + (x.cmd != null ? 3 : 0) + (x.fly ? 1 : 0) + (x.dt ? 1 : 0);
const canBlock = (b, a) => !a.menace && (!a.fly || b.fly || b.reach);
const hitOf = x => x.pow * (x.ds ? 2 : 1);
const kills = (src, dst) => !dst.indes && (src.dt && hitOf(src) > 0 || hitOf(src) >= dst.tou);
const mkCreature = (c, extra = {}) => ({ n: c.n, pow: c.pow, tou: c.tou || 1, ds: c.ds, infect: c.infect, fly: c.fly, reach: c.reach, trample: c.trample,
  dt: c.dt, ll: c.ll, vig: c.vig, menace: c.menace, indes: c.indes, sick: !c.haste, tapped: false, cmd: null, ...extra });
const mkToken = (c) => ({ n: c.n, pow: c.tok.pow, tou: c.tok.tou || 1, ds: false, infect: false, fly: !!c.tok.fly, reach: false, trample: false,
  dt: false, ll: false, vig: false, menace: false, indes: false, sick: !c.tok.haste, tapped: false, cmd: null });

function playMulti(players, o) {
  const N = players.length;
  const S = players.map((p, idx) => {
    const C = p.cards, { lib, hand, mulls } = openingHand(C.map((_, i) => i), C);
    return { idx, C, lib, hand, mulls, cmds: p.cmds.map(c => ({ c, casts: 0, out: false })), lands: 0, tappedLands: 0, rocks: 0, dorks: [], crs: [],
      life: o.life, poison: 0, cmdFrom: new Array(N * 2).fill(0), alive: true, place: 0, outRound: 0, killer: -1, how: "", lands4: 0,
      K: p.K, combos: p.combosK || [], inPlay: new Set(), comboIdx: -1 };
  });
  let aliveN = N, nextPlace = N, endRound = 0, lastHow = "";
  const elim = (v, killer, how, round) => {
    if (!v.alive) return;
    v.alive = false; v.place = nextPlace--; v.outRound = round; v.killer = killer; v.how = how; aliveN--; lastHow = how;
    if (aliveN === 1) endRound = round;
  };
  const check = (v, killer, how, round) => {
    if (!v.alive) return;
    if (v.poison >= 10) elim(v, killer, "veneno", round);
    else if (v.cmdFrom.some(d => d >= 21)) elim(v, killer, "comandante", round);
    else if (v.life <= 0) elim(v, killer, how, round);
  };
  // Una criatura que muere deja de estar en juego (si era pieza de un combo, ya no cuenta); el comandante vuelve.
  const die = (owner, x) => { const k = owner.crs.indexOf(x); if (k >= 0) owner.crs.splice(k, 1); if (x.cmd != null) owner.cmds[x.cmd].out = false; if (x.key) owner.inPlay.delete(x.key); };
  const first = Math.floor(Math.random() * N);

  function turn(P, round) {
    const C = P.C, K = P.K, lib = P.lib, hand = P.hand, opps = () => S.filter(x => x.alive && x !== P);
    const drawN = n => { for (let k = 0; k < n && lib.length; k++) hand.push(lib.shift()); };
    // Combo montado: gana la partida (elimina a todos los que quedan).
    const tryCombo = avail => {
      if (!P.combos.length || aliveN <= 1) return;
      const k = readyCombo(P.combos, hand, K, P.inPlay, cmdCostOf(P.cmds), avail);
      if (k >= 0) { P.comboIdx = k; opps().forEach(v => elim(v, P.idx, "combo", round)); }
    };
    P.lands += P.tappedLands; P.tappedLands = 0;
    P.dorks.forEach(d => { d.sick = false; }); P.crs.forEach(x => { x.sick = false; x.tapped = false; });
    if (round > 1 || o.drawFirst) drawN(1);
    let li = hand.findIndex(i => C[i].land && !C[i].tapped); if (li < 0) li = hand.findIndex(i => C[i].land);
    if (li >= 0) { const i = hand.splice(li, 1)[0], c = C[i]; P.inPlay.add(K[i]); if (c.tapped) P.tappedLands++; else P.lands++; }
    if (round === 4) P.lands4 = P.lands + P.tappedLands;
    let avail = P.lands + P.rocks + P.dorks.reduce((n, d) => n + (d.sick ? 0 : d.mana), 0);
    tryCombo(avail); if (aliveN <= 1) return;
    const bestEnemy = () => { let best = null, bt = -1, owner = null; for (const v of opps()) for (const x of v.crs) { const t = threat(x); if (t > bt) { bt = t; best = x; owner = v; } } return best ? { x: best, owner, t: bt } : null; };
    const power = v => v.crs.reduce((n, x) => n + hitOf(x), 0);
    function enter(c, cmdIdx) {
      const key = nk(c.n);
      if (c.perm) P.inPlay.add(key);
      if (c.tutor && P.combos.length) tutorFor(P.combos, hand, lib, K, P.inPlay, cmdCostOf(P.cmds));
      if (c.mana > 0) { if (c.dork) P.dorks.push({ mana: c.mana, sick: true }); else { P.rocks += c.mana; avail += c.mana; } }
      if (c.ls) {
        for (let n = 0; n < c.ls.bf; n++) { const k = lib.findIndex(x => C[x].land && (!c.ls.basic || C[x].basic)); if (k >= 0) { lib.splice(k, 1); if (c.ls.tapped) P.tappedLands++; else { P.lands++; avail++; } } }
        for (let n = 0; n < c.ls.hand; n++) { const k = lib.findIndex(x => C[x].land && (!c.ls.basic || C[x].basic)); if (k >= 0) hand.push(lib.splice(k, 1)[0]); }
        shuffle(lib);
      }
      // (las criaturas llevan su clave: si mueren, dejan de contar como pieza de combo; las fichas no)
      if (c.cr && c.pow > 0 && !c.dork) P.crs.push(mkCreature(c, { cmd: cmdIdx, key }));
      else if (c.cr && cmdIdx != null && !c.dork) P.crs.push(mkCreature(c, { cmd: cmdIdx, key })); // un comandante 0/x también está en la mesa
      if (c.tok) for (let k = 0; k < c.tok.n; k++) P.crs.push(mkToken(c));
      if (c.draw) drawN(c.draw);
      if (c.rem) { const e = bestEnemy(); if (e) die(e.owner, e.x); }
      if (c.wipe) for (const v of S) if (v.alive) for (const x of v.crs.slice()) if (!x.indes) die(v, x);
      if (c.burn) {
        const os = opps();
        if (c.burnEach) os.forEach(v => { v.life -= c.burn; });
        else if (os.length) { const v = os.reduce((a, b) => (b.life < a.life ? b : a)); v.life -= c.burn; }
        os.forEach(v => check(v, P.idx, "directo", round));
      }
    }
    for (;;) {
      let best = null, bestScore = -1;
      const consider = (cost, score, act) => { if (score >= 0 && cost <= avail && score > bestScore) { best = { cost, act }; bestScore = score; } };
      const e = bestEnemy(), myPow = power(P), enemyPow = opps().reduce((n, v) => n + power(v), 0);
      const minLife = opps().reduce((m, v) => Math.min(m, v.life), Infinity);
      hand.forEach((i, j) => {
        const c = C[i]; if (c.land) return;
        let s;
        if (c.wipe) s = enemyPow >= 8 && enemyPow >= 2 * myPow + 3 ? 150 : -1; // no barrer si te perjudica más a ti
        else if (isRamp(c)) s = round <= 6 ? 100 - c.cmc : 30;
        else if (c.burn && (c.burnEach ? c.burn >= minLife : c.burn >= minLife)) s = 200;
        else if (c.rem && !c.cr) s = e && e.t >= 3 ? 80 + e.t : -1; // guardar la eliminación para algo que lo merezca
        else if (dmgOf(c)) s = 50 + dmgOf(c) * 4 + c.cmc + (c.rem && e ? 10 : 0);
        else if (c.draw) s = hand.length <= 3 ? 70 : 40 + c.draw;
        else if (c.burn) s = 35 + c.burn * (c.burnEach ? opps().length : 1);
        else if (c.rem) s = e ? 40 : 10;
        else if (c.tutor && P.combos.length) s = 75; // buscar la pieza que falta del combo
        else s = 10 + c.cmc;
        if (s >= 0 && P.combos.length && P.combos.some(cb => cb.includes(K[i]))) s += 15; // las piezas de combo, antes
        consider(c.cmc, s, () => enter(C[hand.splice(j, 1)[0]], null));
      });
      P.cmds.forEach((x, k) => { if (!x.out) consider(x.c.cmc + 2 * x.casts, 90 + dmgOf(x.c) * 4, () => { x.casts++; x.out = true; enter(x.c, k); }); });
      if (!best) break;
      avail -= best.cost; best.act();
      if (aliveN <= 1) return;
    }
    tryCombo(avail); if (aliveN <= 1) return; // con lo que ha entrado este turno y el maná que queda
    // Combate
    const os = opps(); if (!os.length) return;
    // A quién se ataca: a quien más daño se le puede meter (el que tiene menos con qué bloquear a mis criaturas),
    // con prioridad a quien se puede eliminar este turno y un poco más a quien más amenaza.
    const ready = P.crs.filter(a => !a.sick && a.pow > 0);
    const scoreOf = v => {
      const bl = v.crs.filter(b => !b.tapped);
      const through = ready.reduce((n, a) => n + (bl.some(b => canBlock(b, a) && kills(b, a)) ? 0 : bl.some(b => canBlock(b, a)) ? hitOf(a) / 2 : hitOf(a)), 0);
      return (through >= v.life ? 1000 : 0) + through + power(v) * 0.5 - v.life * 0.05;
    };
    const T = os.reduce((a, b) => (scoreOf(b) > scoreOf(a) ? b : a));
    const blockers = T.crs.filter(b => !b.tapped);
    const atk = P.crs.filter(a => {
      if (a.sick || a.pow <= 0) return false;
      const able = blockers.filter(b => canBlock(b, a));
      return !able.length || !able.some(b => kills(b, a));
    });
    if (!atk.length) return;
    atk.forEach(a => { if (!a.vig) a.tapped = true; });
    // Bloqueos del defensor
    const used = new Set(), block = new Map();
    for (const a of atk.slice().sort((x, y) => hitOf(y) - hitOf(x))) {
      const able = blockers.filter(b => !used.has(b) && canBlock(b, a));
      const good = able.filter(b => !kills(a, b)).sort((x, y) => (kills(y, a) - kills(x, a)) || (x.pow - y.pow))[0];
      if (good) { block.set(a, good); used.add(good); }
    }
    const through = () => atk.filter(a => !block.has(a)).reduce((s, a) => { const h = hitOf(a); return a.infect ? { l: s.l, p: s.p + h } : { l: s.l + h, p: s.p }; }, { l: 0, p: 0 });
    let t = through();
    if (t.l >= T.life || T.poison + t.p >= 10) { // letal: se sacrifican bloqueadores, de los más pequeños a los más grandes
      for (const a of atk.filter(x => !block.has(x)).sort((x, y) => hitOf(y) - hitOf(x))) {
        const b = blockers.filter(x => !used.has(x) && canBlock(x, a)).sort((x, y) => threat(x) - threat(y))[0];
        if (b) { block.set(a, b); used.add(b); t = through(); if (t.l < T.life && T.poison + t.p < 10) break; }
      }
    }
    const deadA = [], deadB = [];
    for (const a of atk) {
      const h = hitOf(a), b = block.get(a);
      let toPlayer = h;
      if (b) {
        if (kills(a, b)) deadB.push(b);
        if (kills(b, a)) deadA.push(a);
        toPlayer = a.trample ? Math.max(0, h - (a.dt ? 1 : b.tou)) : 0;
      }
      if (toPlayer > 0) {
        if (a.infect) T.poison += toPlayer; else { T.life -= toPlayer; if (a.cmd != null) T.cmdFrom[P.idx * 2 + a.cmd] += toPlayer; }
      }
      if (a.ll) P.life += h;
    }
    deadA.forEach(x => die(P, x)); deadB.forEach(x => die(T, x));
    check(T, P.idx, "combate", round);
  }

  for (let round = 1; round <= o.maxRounds && aliveN > 1; round++)
    for (let k = 0; k < N && aliveN > 1; k++) { const P = S[(first + k) % N]; if (P.alive) turn(P, round); }
  const winner = aliveN === 1 ? S.find(x => x.alive) : null;
  if (winner) winner.place = 1;
  return { S, winner, endRound: winner ? endRound : o.maxRounds, how: winner ? lastHow : "", first };
}

// Muchas partidas entre 2 y 4 mazos (el primero, el tuyo). onProgress(hechas) cada cierto número.
// Cada jugador: { cards, cmds, combos? } (combos: listas de nombres de cartas de cada combo que gana).
export function simulateMulti(players0, opts = {}, onProgress = null) {
  const o = { games: 1000, maxRounds: 25, life: 40, drawFirst: true, ...opts };
  const players = players0.map(p => ({ ...p, K: keyTable(p.cards), combosK: keysOf(p.combos) }));
  const N = players.length, R = o.maxRounds;
  const st = players.map(p => ({ wins: 0, winAt: new Array(R + 1).fill(0), how: { combate: 0, comandante: 0, veneno: 0, directo: 0, combo: 0 },
    comboWins: new Array(p.combosK.length).fill(0),
    placeSum: 0, outSum: 0, outN: 0, killedBy: new Array(N).fill(0), kills: 0, mull: 0, screw: 0, firstWins: 0, firstN: 0 }));
  const lenAt = new Array(R + 1).fill(0);
  let draws = 0;
  const step = Math.max(50, Math.floor(o.games / 50));
  for (let g = 0; g < o.games; g++) {
    const r = playMulti(players, o);
    lenAt[Math.min(r.endRound, R)]++;
    if (!r.winner) draws++;
    r.S.forEach((p, i) => {
      const s = st[i];
      if (p.mulls) s.mull++; if (p.lands4 && p.lands4 <= 2) s.screw++;
      if (r.first === i) { s.firstN++; if (r.winner === p) s.firstWins++; }
      if (r.winner === p) { s.wins++; s.winAt[r.endRound]++; if (r.how) s.how[r.how]++; if (r.how === "combo" && p.comboIdx >= 0) s.comboWins[p.comboIdx]++; }
      s.placeSum += r.winner ? p.place : (N + 1) / 2; // en un empate, puesto medio para los que quedan
      if (!p.alive) { s.outSum += p.outRound; s.outN++; if (p.killer >= 0 && p.killer !== i) { s.killedBy[p.killer]++; st[p.killer].kills++; } }
    });
    if (onProgress && (g + 1) % step === 0) onProgress(g + 1);
  }
  const med = arr => { const n = arr.reduce((a, b) => a + b, 0); if (!n) return null; let s = 0; for (let t = 1; t < arr.length; t++) { s += arr[t]; if (s >= n / 2) return t; } return null; };
  return {
    games: o.games, maxRounds: R, life: o.life, draws, lenAt, lenMedian: med(lenAt),
    players: st.map(s => ({
      wins: s.wins, winPct: s.wins / o.games, winAt: s.winAt,
      winMean: s.wins ? s.winAt.reduce((a, n, t) => a + n * t, 0) / s.wins : null, winMedian: med(s.winAt),
      how: s.how, place: s.placeSum / o.games, outMean: s.outN ? s.outSum / s.outN : null, outPct: s.outN / o.games,
      killedBy: s.killedBy, kills: s.kills, mull: s.mull / o.games, screw: s.screw / o.games,
      firstWinPct: s.firstN ? s.firstWins / s.firstN : null,
      combos: players[st.indexOf(s)].combosK.length, comboWins: s.comboWins.map((n, k) => ({ k, n })).filter(x => x.n).sort((a, b) => b.n - a.n),
    })),
  };
}
