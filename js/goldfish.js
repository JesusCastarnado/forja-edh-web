// «Probar mano»: mano inicial con mulligan de Commander, partida en solitario (goldfish) con maná y
// zonas de juego, y simulación automática de mil partidas para ver si el mazo arranca.
import * as A from "./analysis.js";
import * as SF from "./scryfall.js";
import * as Decks from "./decks.js";
import { slugOf } from "./edhrec.js";
import { findCombos } from "./combos.js";

// Combos que ganan la partida (Commander Spellbook): listas de nombres de cartas para el simulador.
// Si no se puede consultar, null (se simula sin combos y se avisa).
const WINS = /win the game|lose the game|infinite (damage|life ?loss|combat damage|mill)/i;
const winCombos = d => findCombos(d)
  .then(r => r.included.filter(v => v.produces.some(p => WINS.test(p))).map(v => v.cards.map(c => c.name)))
  .catch(() => null);

const $ = s => document.querySelector(s);
let H = null; // utilidades de app.js: esc, toast, getDeck
const g = { key: "", phase: "empty", library: [], hand: [], lands: [], perms: [], grave: [], cmd: [], turn: 0, landPlayed: false, spent: 0, mulls: 0, bottom: 0, log: [] };
let uid = 0;

/* ---------- reglas aproximadas a partir del texto ---------- */
const PERM = /Creature|Artifact|Enchantment|Planeswalker|Battle/;
const isCreature = c => /Creature/.test(c.type);
// Maná que produce un permanente al girarse (0 si no produce o si cuesta maná activarlo).
export function manaOf(c) {
  if (A.isLand(c)) return 1;
  const m = c.text.match(/(^|\n)([^\n:]*\{T\}[^\n:]*): Add ([^.\n]*)/i);
  if (!m || /\{X\}/.test(m[2])) return 0;
  // Coste de activación en maná (p. ej. los Signets: «{1}, {T}: Add {R}{W}» dan +1 neto).
  const cost = (m[2].match(/\{[0-9WUBRGC]+\}/g) || []).reduce((n, s) => n + (/^\{\d+\}$/.test(s) ? +s.slice(1, -1) : 1), 0);
  const add = m[3].split(/ or /i)[0];
  const syms = (add.match(/\{[WUBRGC]\}/g) || []).length;
  const out = syms || (/three mana/i.test(add) ? 3 : /two mana/i.test(add) ? 2 : /mana/i.test(add) ? 1 : 0);
  return Math.max(0, out - cost);
}
// Tierras que entran giradas (sin la cláusula «unless…», que suele cumplirse).
const entersTapped = c => /enters (the battlefield )?tapped/i.test(c.text) && !/unless|you may pay/i.test(c.text);
// Hechizos de ramp que ponen tierras en juego: { bf: cuántas al campo, hand: cuántas a la mano, basic }.
export function landSearch(c) {
  if (A.isLand(c)) return null;
  const t = c.text.toLowerCase();
  const m = t.match(/search your library for (up to )?(a|an|one|two|three|x) ([^.]*?)(lands?|forests?|plains|islands?|swamps?|mountains?)( cards?)?/);
  if (!m || !/onto the battlefield/.test(t)) return null;
  const n = { a: 1, an: 1, one: 1, two: 2, three: 3, x: 1 }[m[2]] || 1;
  let bf = n, hand = 0;
  if (n >= 2 && /(put )?one onto the battlefield/.test(t) && /(the other|into your hand)/.test(t)) { bf = 1; hand = n - 1; }
  return { bf, hand, basic: /basic/.test(m[3]) || /basic/.test(t.slice(m.index, m.index + 80)) };
}
const tagged = c => ({ c, id: ++uid });

// Una carta «traducida» para el simulador (js/sim.js): solo lo que se puede sacar de su texto de forma fiable.
// De un permanente solo cuenta lo que hace al entrar («When … enters, draw a card»); de un instantáneo o conjuro,
// todo su texto. Lo demás (disparos, efectos que copian, cartas que cambian las reglas…) no se simula.
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, x: 2 };
const numOf = s => (/^\d+$/.test(s) ? +s : NUM[s.toLowerCase()] || 1);
export function simCard(c) {
  const land = A.isLand(c), cr = isCreature(c), perm = land || PERM.test(c.type), text = c.text || "";
  const face = (c.pt && c.pt[0]) || {}, kw = c.kw || [];
  const once = perm ? text.split("\n").filter(l => /^when [^,]*?enters/i.test(l)).join("\n") : text;
  const dr = once.match(/\bdraws? (a|an|one|two|three|four|five|x|\d+) cards?/i);
  let burn = 0, burnEach = false;
  if (!perm) {
    const b = text.match(/deals (\d+) damage to (any target|target player|target opponent|each opponent|target player or planeswalker)/i);
    const l = text.match(/each opponent loses (\d+) life/i);
    burn = Math.max(b ? +b[1] : 0, l ? +l[1] : 0);
    burnEach = !!((b && /each opponent/i.test(b[2]) && +b[1] === burn) || (l && +l[1] === burn)); // a todos los rivales
  }
  const tk = once.match(/create (a|an|one|two|three|four|five|x|\d+) (?:tapped )?(\d+)\/(\d+) [^.]*?creature tokens?([^.]*)/i);
  const ls = landSearch(c), mana = land ? 0 : manaOf(c), has = k => kw.includes(k);
  const fl = c.flags || 0;
  return {
    n: c.name, cmc: c.cmc || 0, land, basic: land && A.isBasic(c), tapped: land && entersTapped(c), perm, cr,
    pow: cr ? Math.max(0, parseInt(face.pow, 10) || 0) : 0, // «*» cuenta como 0
    tou: cr ? Math.max(1, parseInt(face.tou, 10) || 1) : 0,
    haste: has("haste"), ds: has("double strike"), infect: has("infect"),
    // Para jugar contra rivales: quién puede bloquear a quién y qué pasa en el combate.
    fly: has("flying"), reach: has("reach"), trample: has("trample"), dt: has("deathtouch"), ll: has("lifelink"),
    vig: has("vigilance"), menace: has("menace"), indes: has("indestructible"),
    mana, dork: cr && mana > 0,
    ls: ls ? { ...ls, tapped: /onto the battlefield tapped/i.test(text) } : null,
    draw: dr ? numOf(dr[1]) : 0, burn, burnEach,
    // Quitar una criatura (destruir, exiliar, devolver, hacer daño…) y barrer la mesa, según las etiquetas de la web.
    rem: !land && !!(fl & A.F.REM) && !(fl & A.F.WIPE), wipe: !land && !!(fl & A.F.WIPE),
    tutor: !land && !!(fl & A.F.TUTOR), // busca una carta en la biblioteca: trae la pieza que falte de un combo
    tok: tk ? { n: numOf(tk[1]), pow: +tk[2], tou: Math.max(1, +tk[3]), haste: /haste/i.test(tk[0]), fly: /flying/i.test(tk[0]) } : null,
  };
}

/* ---------- partida manual ---------- */
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function libraryOf(d) { const lib = []; for (const { c, q } of d.cards.values()) for (let k = 0; k < q; k++) lib.push(c); return shuffle(lib); }
const log = msg => { g.log.push({ t: g.turn, msg }); };

function newHand(keepMull) {
  const d = H.getDeck();
  g.key = A.deckToText(d);
  g.library = libraryOf(d); g.hand = g.library.splice(0, 7).map(tagged);
  g.lands = []; g.perms = []; g.grave = []; g.cmd = d.cmds.map(c => ({ c, casts: 0 }));
  g.turn = 0; g.landPlayed = false; g.spent = 0; g.bottom = 0;
  if (!keepMull) { g.mulls = 0; g.log = []; }
  g.phase = g.library.length + g.hand.length ? "mull" : "empty";
  if (keepMull) log(`Mulligan ${g.mulls}${g.mulls > 1 ? ` (pondrás ${g.mulls - 1} al fondo)` : " (gratis)"}.`);
  render();
}
function keep() {
  if (g.phase !== "mull") return;
  g.bottom = Math.max(0, g.mulls - 1);
  log(`Te quedas con ${g.hand.length} cartas (${g.hand.filter(h => A.isLand(h.c)).length} tierras).`);
  if (g.bottom) { g.phase = "bottom"; render(); return; }
  startTurn();
}
function startTurn() {
  g.phase = "play"; g.turn++; g.landPlayed = false; g.spent = 0;
  g.lands.forEach(l => { l.tapped = false; }); g.perms.forEach(p => { p.sick = false; });
  if (g.turn > 1 || $("#gfDrawFirst").checked) draw(true);
  render();
}
function draw(auto) {
  if (!g.library.length) { H.toast("La biblioteca está vacía"); return; }
  const h = tagged(g.library.shift()); g.hand.forEach(x => { x.isNew = false; }); h.isNew = true; g.hand.push(h);
  if (g.phase === "play") log(`${auto ? "Robas" : "Robas (extra)"} ${h.c.name}.`);
  render();
}
const totalMana = () => g.lands.filter(l => !l.tapped).length + g.perms.filter(p => !p.sick).reduce((n, p) => n + manaOf(p.c), 0);
const available = () => Math.max(0, totalMana() - g.spent);

function playFromHand(i) {
  const h = g.hand[i]; if (!h) return;
  if (g.phase === "bottom") {
    g.hand.splice(i, 1); g.library.push(h.c); g.bottom--;
    log(`Pones ${h.c.name} en el fondo de la biblioteca.`);
    if (!g.bottom) startTurn(); else render();
    return;
  }
  if (g.phase !== "play") { H.toast("Primero quédate con la mano"); return; }
  const c = h.c;
  if (A.isLand(c)) {
    if (g.landPlayed) { H.toast("Ya has jugado una tierra este turno"); return; }
    g.hand.splice(i, 1); g.landPlayed = true; g.lands.push({ ...h, tapped: entersTapped(c) });
    log(`Juegas ${c.name}${entersTapped(c) ? " (entra girada)" : ""}.`);
  } else {
    if (!cast(c, c.cmc)) return;
    g.hand.splice(i, 1);
    resolve(h);
  }
  render();
}
function cast(c, cost) {
  const av = available();
  if (cost > av) { H.toast(`Te falta maná: cuesta ${cost} y tienes ${av}`); return false; }
  g.spent += cost; return true;
}
function resolve(h) {
  const c = h.c;
  if (PERM.test(c.type)) g.perms.push({ ...h, sick: isCreature(c) });
  else g.grave.push(h);
  let extra = "";
  const ls = landSearch(c);
  if (ls) {
    const pick = () => { const k = g.library.findIndex(x => A.isLand(x) && (!ls.basic || A.isBasic(x))); return k >= 0 ? g.library.splice(k, 1)[0] : null; };
    const got = [];
    for (let n = 0; n < ls.bf; n++) { const l = pick(); if (l) { g.lands.push({ ...tagged(l), tapped: /tapped/i.test(c.text) }); got.push(l.name); } }
    for (let n = 0; n < ls.hand; n++) { const l = pick(); if (l) { g.hand.push(tagged(l)); got.push(l.name + " a la mano"); } }
    shuffle(g.library);
    if (got.length) extra = ` (buscas ${got.join(", ")})`;
  }
  log(`Lanzas ${c.name} por ${c.cmc}${extra}.`);
}
function castCommander(i) {
  const x = g.cmd[i]; if (!x || g.phase !== "play") { if (g.phase !== "play") H.toast("Primero quédate con la mano"); return; }
  const cost = x.c.cmc + 2 * x.casts;
  if (!cast(x.c, cost)) return;
  x.casts++; g.perms.push({ ...tagged(x.c), sick: isCreature(x.c), isCmd: i });
  x.out = true;
  log(`Lanzas a tu comandante ${x.c.name} por ${cost}${x.casts > 1 ? ` (impuesto +${2 * (x.casts - 1)})` : ""}.`);
  render();
}
function bounce(zone, i) {
  const arr = g[zone], x = arr[i]; if (!x) return;
  arr.splice(i, 1);
  if (x.isCmd !== undefined) { g.cmd[x.isCmd].out = false; log(`${x.c.name} vuelve a la zona de mando.`); }
  else { g.hand.push(tagged(x.c)); log(`Devuelves ${x.c.name} a la mano.`); }
  render();
}

/* ---------- pintar ---------- */
function cardBtn(c, data, extra = "", cls = "") {
  const e = H.esc;
  return `<button class="gfc ${cls}" data-gf="${data}" data-name="${e(c.name)}" aria-label="${e(c.name)}">${c.img ? `<img src="${e(c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(c.name)}</span>`}${extra}</button>`;
}
function render() {
  const d = H.getDeck();
  if (g.phase !== "empty" && g.key !== A.deckToText(d)) { g.phase = "empty"; g.hand = []; }
  const bar = $("#gfBar"), lands = g.hand.filter(h => A.isLand(h.c)).length;
  $("#btnKeep").hidden = g.phase !== "mull";
  $("#btnMull").hidden = g.phase !== "mull";
  $("#btnNextTurn").hidden = g.phase !== "play";
  $("#gfBoard").hidden = g.phase !== "play";
  if (g.phase === "empty") {
    bar.innerHTML = d.cards.size ? '<span class="muted">Pulsa «Nueva mano» para robar siete.</span>' : '<span class="muted"><a href="#analizar">Analiza una lista</a> o <a href="#guiado">construye un mazo</a> para empezar.</span>';
    $("#handInfo").textContent = ""; $("#hand").innerHTML = ""; paintLog(); return;
  }
  if (g.phase === "mull") bar.innerHTML = `<span><b>Mano inicial</b> · ${lands} ${lands === 1 ? "tierra" : "tierras"}</span>${g.mulls ? `<span class="lo">Mulligan ${g.mulls}${g.mulls > 1 ? ` · al quedarte pondrás ${g.mulls - 1} al fondo` : " (gratis)"}</span>` : ""}<span class="muted">${g.library.length} en la biblioteca</span>`;
  else if (g.phase === "bottom") bar.innerHTML = `<span class="lo"><b>Pulsa ${g.bottom} ${g.bottom === 1 ? "carta" : "cartas"} de la mano para ponerla${g.bottom === 1 ? "" : "s"} en el fondo.</b></span>`;
  else {
    const tot = totalMana(), av = available();
    bar.innerHTML = `<span class="gfturn">Turno ${g.turn}</span><span>Maná <b class="mono">${av}</b> de <b class="mono">${tot}</b></span>
      <span class="${g.landPlayed ? "muted" : "ok"}">${g.landPlayed ? "Tierra jugada" : "Puedes jugar una tierra"}</span><span class="muted">${g.library.length} en la biblioteca</span>`;
  }
  $("#handInfo").textContent = `· ${g.hand.length} ${g.hand.length === 1 ? "carta" : "cartas"} · ${lands} ${lands === 1 ? "tierra" : "tierras"}`;
  const playable = h => g.phase === "play" && (A.isLand(h.c) ? !g.landPlayed : h.c.cmc <= available());
  $("#hand").innerHTML = g.hand.map((h, i) => cardBtn(h.c, "h:" + i, "", (h.isNew ? "new " : "") + (playable(h) ? "can" : g.phase === "play" ? "cant" : ""))).join("");
  if (g.phase === "play") {
    $("#gfCmd").innerHTML = g.cmd.map((x, i) => x.out ? "" : cardBtn(x.c, "c:" + i, `<span class="qb">${x.c.cmc + 2 * x.casts}</span>`, x.c.cmc + 2 * x.casts <= available() ? "can" : "cant")).join("") || '<span class="muted small">En el campo</span>';
    $("#gfLands").innerHTML = g.lands.map((l, i) => cardBtn(l.c, "l:" + i, "", l.tapped ? "tapped" : "")).join("");
    $("#gfPerms").innerHTML = g.perms.map((p, i) => cardBtn(p.c, "p:" + i, manaOf(p.c) ? `<span class="qb">+${manaOf(p.c)}</span>` : "", p.sick ? "sick" : "")).join("") || '<span class="muted small">Nada todavía</span>';
    $("#gfGrave").innerHTML = g.grave.map((x, i) => cardBtn(x.c, "g:" + i)).join("") || '<span class="muted small">Vacío</span>';
    $("#gfLandsN").textContent = g.lands.length; $("#gfPermsN").textContent = g.perms.length; $("#gfGraveN").textContent = g.grave.length;
  }
  paintLog();
}
function paintLog() {
  const e = H.esc, el = $("#gfLog");
  el.innerHTML = g.log.slice(-60).map(x => `<li><span class="mono muted">${x.t ? "T" + x.t : "—"}</span> ${e(x.msg)}</li>`).join("") || '<li class="muted">Aquí aparecerá lo que pase en la partida.</li>';
  el.scrollTop = el.scrollHeight;
}

/* ---------- simulación de partidas (en un Web Worker) ---------- */
/* ---------- rivales del simulador ---------- */
// Cada rival es uno de «Mis mazos», el mazo medio de EDHREC de un comandante o uno aleatorio (el mazo medio de
// un comandante popular, sorteado en cada simulación). Se recuerdan en el navegador.
const RIV_KEY = "forja-sim-rivales", MAX_RIV = 3;
const POPULAR = ["Edgar Markov", "Atraxa, Praetors' Voice", "The Ur-Dragon", "Yuriko, the Tiger's Shadow", "Krenko, Mob Boss", "Miirym, Sentinel Wyrm",
  "Kenrith, the Returned King", "Lathril, Blade of the Elves", "Giada, Font of Hope", "Wilhelt, the Rotcleaver", "Isshin, Two Heavens as One",
  "Aesi, Tyrant of Gyre Strait", "Korvold, Fae-Cursed King", "Prosper, Tome-Bound", "Meren of Clan Nel Toth", "Muldrotha, the Gravetide",
  "Chulane, Teller of Tales", "Kaalia of the Vast", "Jodah, the Unifier", "Sythis, Harvest's Hand", "Teysa Karlov", "Tergrid, God of Fright",
  "Ghave, Guru of Spores", "Animar, Soul of Elements", "Lord Windgrace", "Marchesa, the Black Rose", "Light-Paws, Emperor's Voice", "Galadriel, Light of Valinor",
  "Gishath, Sun's Avatar", "Pantlaza, Sun-Favored", "Ms. Bumbleflower", "Hakbal of the Surging Soul"];
let rivals = (() => { try { const r = JSON.parse(localStorage.getItem(RIV_KEY) || "[]"); return Array.isArray(r) ? r.slice(0, MAX_RIV) : []; } catch { return []; } })();
const saveRivals = () => { try { localStorage.setItem(RIV_KEY, JSON.stringify(rivals)); } catch {} };
function renderRivals() {
  const e = H.esc, mine = Decks.list();
  $("#simRivals").innerHTML = rivals.map((r, i) => `<div class="simrival">
      <span class="simrivn">${i + 1}</span>
      <select data-rk="${i}" aria-label="De dónde sale el mazo del rival ${i + 1}">
        <option value="random"${r.kind === "random" ? " selected" : ""}>Aleatorio (un comandante popular)</option>
        <option value="edhrec"${r.kind === "edhrec" ? " selected" : ""}>Mazo medio de EDHREC…</option>
        <option value="mine"${r.kind === "mine" ? " selected" : ""}${mine.length ? "" : " disabled"}>Uno de mis mazos…</option>
      </select>
      ${r.kind === "mine" ? `<select data-rd="${i}" aria-label="Mazo del rival ${i + 1}">${mine.map(d => `<option value="${e(d.id)}"${d.id === r.deckId ? " selected" : ""}>${e(d.name)}</option>`).join("")}</select>` : ""}
      ${r.kind === "edhrec" ? `<input data-rc="${i}" value="${e(r.cmd || "")}" placeholder="Comandante, en inglés (p. ej. Edgar Markov)" autocomplete="off" aria-label="Comandante del rival ${i + 1}">` : ""}
      <button class="linkbtn" data-rx="${i}" aria-label="Quitar el rival ${i + 1}">Quitar</button>
    </div>`).join("");
  $("#simAddRival").hidden = rivals.length >= MAX_RIV;
}
// Una lista de cartas (nombres y cantidades) a mazo del simulador, buscando las cartas en Scryfall.
async function simDeckOf(name, cmdNames, entries) {
  await SF.collection([...cmdNames, ...entries.map(x => x[0])], { fuzzyLimit: 10 }).catch(() => {});
  const cards = [], missing = [];
  for (const [n, q] of entries) { const c = SF.cached(n); if (!c) { missing.push(n); continue; } const s = simCard(c); for (let k = 0; k < q; k++) cards.push(s); }
  const cmds = cmdNames.map(n => SF.cached(n)).filter(Boolean).map(simCard);
  if (cards.length < 40) throw new Error(`no se han encontrado las cartas del mazo «${name}»`);
  const names = n => ({ name: (SF.cached(n) || {}).name || n });
  const combos = await winCombos({ cmds: cmdNames.map(names), cards: new Map(entries.map(([n]) => [n, { c: names(n) }])) });
  return { name, cards, cmds, missing: missing.length, combos };
}
async function edhrecDeck(cmd) {
  const r = await fetch(`/api/edhrec?c=${encodeURIComponent(slugOf(cmd))}&medio=1`).catch(() => null);
  if (!r || !r.ok) throw new Error(`EDHREC no tiene un mazo medio de «${cmd}» (o no se ha podido conectar)`);
  const j = await r.json();
  // La web publicada lo da ya resumido; el servidor local, tal cual viene de EDHREC.
  const d = j.deck || j, cmds = Array.isArray(d.commander) ? d.commander : [];
  const entries = Array.isArray(d.cards) ? d.cards : Object.values(d.cards || {}).flat();
  return simDeckOf(`${cmds.join(" + ") || cmd} (mazo medio de EDHREC)`, cmds, entries.filter(x => Array.isArray(x) && typeof x[0] === "string").map(([n, q]) => [n, +q || 1]));
}
async function loadRival(r) {
  if (r.kind === "mine") {
    const d = Decks.get(r.deckId); if (!d) throw new Error("ese mazo ya no está en «Mis mazos»");
    const p = A.parseList(d.text || ""), cmds = p.cmd.length ? p.cmd.map(x => x.name) : (d.cmds || []);
    return simDeckOf(d.name, cmds, p.main.filter(x => !cmds.some(c => SF.norm(c) === SF.norm(x.name))).map(x => [x.name, x.qty || 1]));
  }
  if (r.kind === "edhrec") { if (!(r.cmd || "").trim()) throw new Error("escribe el comandante del rival"); return edhrecDeck(r.cmd.trim()); }
  return edhrecDeck(POPULAR[Math.floor(Math.random() * POPULAR.length)]);
}

let worker = null, running = false, simKey = null, simRun = 0;
export function invalidateSimulation(key) {
  if (simKey === null || key === simKey) return;
  simRun++; simKey = null; running = false;
  worker?.terminate(); worker = null;
  $("#gfSim").disabled = false;
  $("#gfSimOut").replaceChildren();
}
async function runSim(d, opts) {
  const run = ++simRun;
  simKey = A.deckToText(d);
  const cards = []; for (const { c, q } of d.cards.values()) { const s = simCard(c); for (let k = 0; k < q; k++) cards.push(s); }
  const cmds = d.cmds.map(simCard);
  const out = $("#gfSimOut");
  running = true; $("#gfSim").disabled = true;
  // Con rivales: primero se cargan sus mazos.
  let players = null;
  out.innerHTML = `<div class="status"><span class="spin"></span><span>${rivals.length ? "Cargando los mazos rivales y sus combos…" : "Buscando tus combos en Commander Spellbook…"}</span></div>`;
  const myCombos = await winCombos(d); if (run !== simRun) return;
  if (rivals.length) {
    try {
      const rs = await Promise.all(rivals.map(loadRival)); if (run !== simRun) return;
      const myName = d.cmds.map(c => c.name).join(" + ") || "Tu mazo";
      players = [{ name: `${myName} (tú)`, cards, cmds, combos: myCombos }, ...rs];
    } catch (err) { if (run !== simRun) return; running = false; $("#gfSim").disabled = false; out.innerHTML = `<p class="lo">No se pudo cargar un rival: ${H.esc(err.message || err)}.</p>`; return; }
  }
  out.innerHTML = `<div class="simprog"><div class="simbar"><i style="width:0%"></i></div><span class="muted small" id="simProgTxt">Simulando 0 de ${opts.games.toLocaleString("es-ES")} partidas…</span></div>`;
  const progress = done => {
    const bar = out.querySelector(".simbar i"), txt = $("#simProgTxt");
    if (bar) bar.style.width = (done / opts.games * 100).toFixed(1) + "%";
    if (txt) txt.textContent = `Simulando ${done.toLocaleString("es-ES")} de ${opts.games.toLocaleString("es-ES")} partidas…`;
  };
  const done = r => { if (run !== simRun) return; running = false; $("#gfSim").disabled = false; if (players) paintMulti(r, players); else paintSim(r, d, myCombos); };
  const fail = msg => { if (run !== simRun) return; running = false; $("#gfSim").disabled = false; out.innerHTML = `<p class="lo">No se pudo simular: ${H.esc(msg)}</p>`; };
  const strip = p => ({ cards: p.cards, cmds: p.cmds, combos: p.combos || [] }); // al Worker, solo lo que necesita el motor
  opts = { ...opts, combos: myCombos || [] };
  try {
    if (!worker) worker = new Worker(new URL("./simworker.js", import.meta.url), { type: "module" });
    worker.onmessage = e => { const m = e.data || {}; if (m.progress) progress(m.progress); else if (m.result) done(m.result); else if (m.error) fail(m.error); };
    worker.onerror = e => { worker = null; fail(e.message || "error en el simulador"); };
    worker.postMessage(players ? { players: players.map(strip), opts } : { cards, cmds, opts });
  } catch {
    // Sin Web Workers: en la propia página (se queda parada mientras simula).
    import("./sim.js").then(S => setTimeout(() => done(players ? S.simulateMulti(players.map(strip), opts) : S.simulateSolo(cards, cmds, opts)), 30)).catch(e => fail(e.message));
  }
}
// Resultados contra rivales.
function paintMulti(r, players) {
  const e = H.esc, G = r.games, N = players.length, P = r.players, me = P[0];
  const fair = 1 / N; // lo que ganaría cada uno si todos fueran igual de buenos
  const howTop = p => { const t = Object.entries(p.how).filter(([, n]) => n).sort((a, b) => b[1] - a[1])[0]; return t ? `${HOW[t[0]]} (${pc(t[1], p.wins)})` : "–"; };
  const maxBar = Math.max(1, ...r.lenAt.slice(1));
  const bars = r.lenAt.slice(1).map((n, i) => `<div class="hb" title="Ronda ${i + 1}: ${pc(n, G)} de las partidas${i + 1 === r.maxRounds ? " (incluye los empates)" : ""}"><i style="height:${(n / maxBar * 100).toFixed(1)}%"></i><span>${i + 1}</span></div>`).join("");
  const verdict = me.winPct >= fair * 1.25 ? "por encima de lo que le tocaría" : me.winPct <= fair * 0.75 ? "por debajo de lo que le tocaría" : "más o menos lo que le tocaría";
  $("#gfSimOut").innerHTML = `
    <div class="simkpis">
      <div><span>Tu mazo gana</span><b>${pc(me.wins, G)}</b><small>con ${N} mazos le tocaría el ${Math.round(fair * 100)} %: ${verdict}</small></div>
      <div><span>Cuando ganas, en la ronda</span><b>${dec(me.winMean)}</b><small>mediana: ${me.winMedian ? "ronda " + me.winMedian : "–"}</small></div>
      <div><span>Tu puesto medio</span><b>${dec(me.place)}</b><small>1 = ganas; ${N} = primero en caer</small></div>
      <div><span>Empates</span><b>${pc(r.draws, G)}</b><small>quedan varios tras ${r.maxRounds} rondas</small></div>
    </div>
    <h4 class="simh">Cada mazo</h4>
    <div class="tablewrap"><table class="cmptab simtab"><thead><tr><th>Mazo</th><th>Gana</th><th>Ronda media al ganar</th><th>Puesto medio</th><th>Cae (ronda media)</th><th>Cómo gana sobre todo</th><th>Gana si empieza</th></tr></thead><tbody>
      ${P.map((p, i) => `<tr${i === 0 ? ' class="me"' : ""}><th>${e(players[i].name)}${players[i].missing ? ` <span class="muted small" title="Cartas que no se han encontrado en Scryfall">(${players[i].missing} sin encontrar)</span>` : ""}</th>
        <td><b>${pc(p.wins, G)}</b></td><td>${dec(p.winMean)}</td><td>${dec(p.place)}</td><td>${pc(Math.round(p.outPct * G), G)} (${dec(p.outMean)})</td><td>${howTop(p)}</td><td>${p.firstWinPct == null ? "–" : Math.round(p.firstWinPct * 100) + " %"}</td></tr>`).join("")}
    </tbody></table></div>
    ${P.some((p, i) => players[i].combos == null || players[i].combos.length) ? `<h4 class="simh">Combos</h4>${P.map((p, i) => (players[i].combos == null || players[i].combos.length) ? `<p class="simsub"><b>${i === 0 ? "Tú" : "Rival " + i}</b> · ${e(players[i].name)}</p>${comboBlock(players[i].combos, p.comboWins, G, "este mazo juega")}` : "").join("")}` : ""}
    <h4 class="simh">Quién elimina a quién</h4>
    <div class="tablewrap"><table class="cmptab simtab"><thead><tr><th>Eliminado ↓ · por →</th>${players.map((p, i) => `<th>${i === 0 ? "Tú" : "Rival " + i}</th>`).join("")}</tr></thead><tbody>
      ${P.map((p, i) => `<tr><th>${i === 0 ? "Tú" : "Rival " + i}</th>${p.killedBy.map((n, j) => `<td>${i === j ? "—" : pc(n, G)}</td>`).join("")}</tr>`).join("")}
    </tbody></table></div>
    <p class="muted small" style="margin:4px 0 0">Porcentaje de partidas en que el de la columna elimina al de la fila.</p>
    <h4 class="simh">Cuánto dura la partida</h4>
    <div class="hist" role="img" aria-label="Reparto de la ronda en que termina la partida">${bars}</div>
    <p class="muted small" style="margin:4px 0 0">Ronda en que queda un solo jugador (mediana: ${r.lenMedian ? "ronda " + r.lenMedian : "–"}). Una ronda es un turno de cada jugador.</p>
    <p class="muted small simnote">${G.toLocaleString("es-ES")} partidas de ${N} mazos, de ${r.life} vidas, sorteando quién empieza en cada una. Cada mazo juega como en solitario y además ataca a quien más daño puede meter, bloquea cuando le sale bien (o si el golpe sería letal), usa la eliminación en la mayor amenaza y barre la mesa si va muy por detrás. Cuentan vuela, alcance, amenaza, arrollar, toque mortal, vínculo vital, vigilancia, indestructible y doble daño. Los combos que ganan la partida salen de Commander Spellbook y, al juntarlos (con maná para bajar lo que falte), eliminan a todos; nadie los contrarresta. No se simulan los contrarrestos, los disparos ni el resto del texto de las cartas, ni la política de mesa. Es una aproximación para comparar mazos, no una predicción.</p>`;
}
const pc = (x, n) => (n ? Math.round(x / n * 100) : 0) + " %";
const dec = x => (x == null ? "–" : x.toFixed(1).replace(".", ","));
const HOW = { combate: "Combate", comandante: "Daño de comandante", veneno: "Veneno", directo: "Daño directo", combo: "Combo" };
// Los combos con los que gana un mazo (o, si no le ha salido ninguno, cuántos tiene).
function comboBlock(list, wins, total, who) {
  const e = H.esc;
  if (list == null) return `<p class="muted small">No se ha podido consultar Commander Spellbook: ${who} sin combos.</p>`;
  if (!list.length) return "";
  const used = (wins || []).filter(x => x.n);
  if (!used.length) return `<p class="muted small">${list.length === 1 ? "Tiene 1 combo que gana" : `Tiene ${list.length} combos que ganan`}, pero no ha llegado a juntarlo en ninguna partida.</p>`;
  return `<div class="tablewrap"><table class="cmptab simtab"><thead><tr><th>Combo</th><th>Partidas que gana con él</th></tr></thead><tbody>
    ${used.slice(0, 8).map(x => `<tr><td>${list[x.k].map(n => `<span class="cn" data-name="${e(n)}">${e(n)}</span>`).join(" + ")}</td><td>${pc(x.n, total)}</td></tr>`).join("")}
  </tbody></table></div>${list.length > used.length ? `<p class="muted small" style="margin:4px 0 0">${list.length - used.length} combo${list.length - used.length === 1 ? "" : "s"} más que no ha llegado a juntar.</p>` : ""}`;
}
function paintSim(r, d, combos) {
  const e = H.esc, G = r.games, cmdName = d.cmds.map(c => c.name).join(" / ");
  const maxBar = Math.max(1, ...r.winAt.slice(1), r.noWin);
  const bars = r.winAt.slice(1).map((n, i) => `<div class="hb" title="Turno ${i + 1}: ${pc(n, G)} de las partidas"><i style="height:${(n / maxBar * 100).toFixed(1)}%"></i><span>${i + 1}</span></div>`).join("")
    + `<div class="hb none" title="Sin ganar en ${r.maxTurns} turnos: ${pc(r.noWin, G)}"><i style="height:${(r.noWin / maxBar * 100).toFixed(1)}%"></i><span>—</span></div>`;
  const hows = Object.entries(r.how).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  $("#gfSimOut").innerHTML = `
    <div class="simkpis">
      <div><span>Ganas, de media, en el</span><b>${r.mean ? "turno " + dec(r.mean) : "–"}</b><small>mediana: ${r.median ? "turno " + r.median : `más de ${r.maxTurns}`}</small></div>
      <div><span>Ganas antes del turno 8</span><b>${pc(r.by8, G)}</b><small>T6: ${pc(r.by6, G)} · T10: ${pc(r.by10, G)}</small></div>
      <div><span>Tus partidas más rápidas</span><b>${r.fast ? "turno " + r.fast : "–"}</b><small>el 10 % gana en este turno o antes</small></div>
      <div><span>Sin ganar en ${r.maxTurns} turnos</span><b>${pc(r.noWin, G)}</b><small>el rival no hace nada: con rivales será más</small></div>
    </div>
    <h4 class="simh">En qué turno ganas</h4>
    <div class="hist" role="img" aria-label="Reparto del turno en que ganas">${bars}</div>
    <p class="muted small" style="margin:4px 0 0">Cada barra es un turno; «—», las partidas que no ganas en ${r.maxTurns} turnos.</p>
    ${hows.length ? `<h4 class="simh">Cómo ganas</h4><div class="kv">${hows.map(([k, n]) => `<div><span>${HOW[k]}</span><b>${pc(n, r.wins)}</b></div>`).join("")}</div>` : ""}
    ${combos !== undefined && (combos == null || combos.length) ? `<h4 class="simh">Combos que te hacen ganar</h4>${comboBlock(combos, r.comboWins, G, "se simula")}` : ""}
    <h4 class="simh">Cómo arranca</h4>
    <div class="kv">
      <div><span>Mulligan</span><b>${pc(r.mull1, G)}</b></div>
      <div><span>Dos mulligans</span><b>${pc(r.mull2, G)}</b></div>
      <div><span>Corto de tierras (≤2 en T4)</span><b>${pc(r.screw, G)}</b></div>
      <div><span>Inundado (≥10 tierras vistas en T8)</span><b>${pc(r.flood, G)}</b></div>
      ${r.cmd ? `<div><span>Comandante, turno medio</span><b>${dec(r.cmd.avg)}</b></div><div><span>Comandante en T4 o antes</span><b>${pc(r.cmd.by4, G)}</b></div>` : ""}
    </div>
    <table class="cmptab simtab"><thead><tr><th>Turno</th><th>Tierras</th><th>Maná</th><th>Tierra cada turno</th>${r.cmd ? "<th>Comandante ya en juego</th>" : ""}</tr></thead><tbody>
    ${r.acc.slice(1, 11).map((a, i) => `<tr><th>${i + 1}</th><td>${dec(a.lands)}</td><td>${dec(a.mana)}</td><td>${Math.round(a.drop * 100)} %</td>${r.cmd ? `<td>${Math.round(a.cmd * 100)} %</td>` : ""}</tr>`).join("")}
    </tbody></table>
    ${r.top.length ? `<h4 class="simh">Qué cartas te hacen ganar</h4><table class="cmptab simtab"><thead><tr><th>Carta</th><th>Del daño hasta ganar</th><th>Por partida</th></tr></thead><tbody>
      ${r.top.map(x => `<tr><td><span class="cn" data-name="${e(x.n)}">${e(x.n)}</span></td><td>${Math.round(x.share * 100)} %</td><td>${dec(x.perGame)}</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="muted small simnote">${G.toLocaleString("es-ES")} partidas contra un rival de ${r.life} vidas que no hace nada (ni bloquea ni quita cosas).${cmdName ? ` Comandante: ${e(cmdName)}.` : ""} Es una aproximación: cuenta el maná, la fuerza de las criaturas (con prisa, doble daño e infectar), el robo, el daño directo y las fichas que crean las cartas, pero no el resto de su texto (disparos, mejoras, costes reducidos…; los dioses cuentan como criaturas), y juega de forma voraz. Los combos que ganan la partida salen de Commander Spellbook: en cuanto tiene todas las piezas y maná para las que le faltan por bajar, gana (los tutores buscan la pieza que falta). Sirve para comparar versiones de tu mazo, no para predecir una partida real.</p>`;
}

/* ---------- arranque ---------- */
export function initGoldfish(helpers) {
  H = helpers;
  $("#btnNewHand").onclick = () => newHand(false);
  $("#btnMull").onclick = () => { if (g.phase !== "mull") return; g.mulls++; newHand(true); };
  $("#btnKeep").onclick = keep;
  $("#btnNextTurn").onclick = () => { if (g.phase === "play") { startTurn(); } };
  $("#btnDraw").onclick = () => { if (g.phase === "empty") { newHand(false); return; } draw(false); };
  $("#view-mano").addEventListener("click", e => {
    const b = e.target.closest("[data-gf]"); if (!b) return;
    const [z, k] = b.dataset.gf.split(":"), i = +k;
    if (z === "h") playFromHand(i);
    else if (z === "c") castCommander(i);
    else if (z === "l") bounce("lands", i);
    else if (z === "p") bounce("perms", i);
  });
  $("#gfSim").onclick = () => {
    const d = H.getDeck();
    if (!d.cards.size) { $("#gfSimOut").innerHTML = '<p class="lo"><a href="#analizar">Analiza una lista</a> o <a href="#guiado">construye un mazo</a> para empezar.</p>'; return; }
    if (running) return;
    runSim(d, { games: +$("#gfGames").value || 1000, life: +$("#gfLife").value || 40, maxTurns: 20, maxRounds: 25, drawFirst: $("#gfDrawFirst").checked });
  };
  // Rivales
  $("#simAddRival").onclick = () => { if (rivals.length < MAX_RIV) { rivals.push({ kind: "random" }); saveRivals(); renderRivals(); } };
  $("#simRivals").addEventListener("change", e => {
    const k = e.target.closest("[data-rk]"), dk = e.target.closest("[data-rd]");
    if (k) { const r = rivals[+k.dataset.rk]; r.kind = k.value; if (r.kind === "mine" && !r.deckId) r.deckId = (Decks.list()[0] || {}).id; saveRivals(); renderRivals(); }
    if (dk) { rivals[+dk.dataset.rd].deckId = dk.value; saveRivals(); }
  });
  $("#simRivals").addEventListener("input", e => { const c = e.target.closest("[data-rc]"); if (c) { rivals[+c.dataset.rc].cmd = c.value; saveRivals(); } });
  $("#simRivals").addEventListener("click", e => { const x = e.target.closest("[data-rx]"); if (x) { rivals.splice(+x.dataset.rx, 1); saveRivals(); renderRivals(); } });
  Decks.onChange(() => renderRivals());
  renderRivals();
}
// Al entrar en la pestaña: si no hay mano (o cambió el mazo), roba una.
export function showGoldfish() {
  const d = H.getDeck();
  if ((g.phase === "empty" || g.key !== A.deckToText(d)) && d.cards.size) newHand(false); else render();
}
