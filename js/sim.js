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

// Una partida. Devuelve lo que pasó, turno a turno.
function playGame(C, deck, cmds, o) {
  const { lib, hand, mulls } = openingHand(deck, C);
  const cmdState = cmds.map(c => ({ c, casts: 0, out: false }));
  let lands = 0, tappedLands = 0, rocks = 0, life = o.life, poison = 0, cmdDmg = 0, cmdTurn = 0;
  const dorks = [], crs = []; // dorks: maná de criaturas (mareadas el primer turno); crs: criaturas que atacan
  const per = [], dmgBy = new Map();
  let win = 0, how = "", burnLast = false;
  const addDmg = (name, d) => { if (!win) dmgBy.set(name, (dmgBy.get(name) || 0) + d); }; // solo hasta ganar
  const drawN = n => { for (let k = 0; k < n && lib.length; k++) hand.push(lib.shift()); };
  for (let t = 1; t <= o.maxTurns; t++) {
    // Enderezar: lo que entró girado o mareado ya sirve.
    lands += tappedLands; tappedLands = 0;
    dorks.forEach(d => { d.sick = false; }); crs.forEach(x => { x.sick = false; });
    if (t > 1 || o.drawFirst) drawN(1);
    // Tierra: mejor una que entre enderezada.
    let li = hand.findIndex(i => C[i].land && !C[i].tapped);
    if (li < 0) li = hand.findIndex(i => C[i].land);
    if (li >= 0) { const c = C[hand.splice(li, 1)[0]]; if (c.tapped) tappedLands++; else lands++; }
    let avail = lands + rocks + dorks.reduce((n, d) => n + (d.sick ? 0 : d.mana), 0);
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
        else s = 10 + c.cmc; // el resto: se lanza para usar el maná, pero no hace nada en la simulación
        consider(c.cmc, s, () => cast(hand.splice(j, 1)[0]));
      });
      cmdState.forEach(x => { if (!x.out) consider(x.c.cmc + 2 * x.casts, 90 + dmgOf(x.c) * 4, () => castCmd(x)); });
      if (!best) break;
      avail -= best.cost; best.act();
    }
    function cast(i) {
      const c = C[i];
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
      const c = x.c;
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
  return { win, how, mulls, cmdTurn, per, dmgBy };
}

// Muchas partidas. onProgress(hechas) se llama cada cierto número de partidas.
export function simulateSolo(C, cmds, opts = {}, onProgress = null) {
  const o = { games: 1000, maxTurns: 20, life: 40, drawFirst: true, ...opts };
  const deck = C.map((_, i) => i);
  const T = o.maxTurns;
  const winAt = new Array(T + 1).fill(0), how = { combate: 0, comandante: 0, veneno: 0, directo: 0 };
  const acc = Array.from({ length: T + 1 }, () => ({ lands: 0, mana: 0, drop: 0, cmd: 0, n: 0 }));
  const dmg = new Map();
  let mull1 = 0, mull2 = 0, screw = 0, flood = 0, cmdSum = 0, cmdN = 0, cmdBy4 = 0, noWin = 0;
  const step = Math.max(100, Math.floor(o.games / 50));
  for (let g = 0; g < o.games; g++) {
    const r = playGame(C, deck, cmds, o);
    if (r.mulls >= 1) mull1++; if (r.mulls >= 2) mull2++;
    if (r.win) { winAt[r.win]++; how[r.how]++; } else noWin++;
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
    winAt, how, wins, noWin, mean: wins ? sum / wins : null, median: pct(0.5), fast: pct(0.1), slow: pct(0.9),
    by6: byT(6), by8: byT(8), by10: byT(10),
    mull1, mull2, screw, flood,
    cmd: cmds.length ? { avg: cmdN ? cmdSum / cmdN : null, pct: cmdN / o.games, by4: cmdBy4 } : null,
    acc: acc.map(a => ({ lands: a.n ? a.lands / a.n : 0, mana: a.n ? a.mana / a.n : 0, drop: a.n ? a.drop / a.n : 0, cmd: a.n ? a.cmd / a.n : 0 })),
    top: [...dmg].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, d]) => ({ n, share: d / totalDmg, perGame: d / o.games })),
  };
}
