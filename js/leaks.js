// «Filtraciones» (Explorar, #filtraciones): lo que se sabe de las colecciones que aún no han salido.
// - Cartas: las cartas nuevas filtradas o en preview (Scryfall), las conocidas hace menos primero.
// - Mazos: los mazos completos filtrados (tabla leaked_decks de Supabase, se añaden desde Admin) y los
//   productos de Commander que vienen, con todas sus cartas reveladas (Scryfall).
// Rutas: #filtraciones, #filtraciones/mazos, #filtraciones/mazo/<id>, #filtraciones/set/<código>.
import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { refine } from "./brkcache.js";
import { money } from "./currency.js";

const $ = s => document.querySelector(s);
let H = null; // utilidades de app.js: esc, thinking, pipsHTML, toast, buildDeck, deckHead, deckStatsHTML, ago, openInAnalyze, saveCopy
const st = { cards: null, sets: null, decks: null, q: "", set: "", only: "all", shown: 120, seq: 0, deck: null };
const PAGE = 120;

export function initLeaks(helpers) {
  H = helpers;
  const root = $("#leakView");
  root.addEventListener("input", e => {
    if (e.target.id === "lkQ") { st.q = e.target.value; st.shown = PAGE; renderCardList(); }
  });
  root.addEventListener("change", e => {
    if (e.target.id === "lkSet") { st.set = e.target.value; st.shown = PAGE; renderCardList(); }
  });
  root.addEventListener("click", e => {
    const z = e.target.closest("[data-lkimg]"); if (z) { openLeakZoom(z); return; }
    const b = e.target.closest("[data-lk]"); if (!b) return;
    const a = b.dataset.lk;
    if (a === "only") { st.only = b.dataset.v; st.shown = PAGE; renderCardTools(); renderCardList(); }
    else if (a === "more") { st.shown += PAGE; renderCardList(); }
    else if (a === "retry") { st.cards = st.sets = st.decks = null; showLeaks(); }
    else if (a === "analyze" && st.deck) H.openInAnalyze(st.deck.text);
    else if (a === "save" && st.deck) H.saveCopy(st.deck.name, st.deck.text);
    else if (a === "copy" && st.deck) copy(st.deck.text);
  });
  addEventListener("currencychange", () => { if (!$("#view-filtraciones").hidden) showLeaks(); });
}

// Mazos filtrados de dos sitios: los que añade el administrador (tabla leaked_decks de Supabase, cualquiera los
// lee) y los que se publican enteros en Card Game Base (/api/filtraciones). Si un mazo está en los dos, se queda
// el del administrador. Los más recientes primero.
async function manualDecks() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return [];
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/leaked_decks?select=id,name,set_name,cmds,text,stats,source,note,added&order=added.desc&limit=200`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, signal: ctl.signal });
    return r.ok ? (await r.json()).map(d => ({ ...d, id: String(d.id), date: d.added, site: "" })) : [];
  } catch { return []; } finally { clearTimeout(t); }
}
async function autoDecks() {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch("/api/filtraciones", { signal: ctl.signal });
    const d = r.ok ? await r.json() : {};
    return (d.decks || []).map(x => ({ ...x, set_name: "", note: "", stats: null }));
  } catch { return []; } finally { clearTimeout(t); }
}
const cmdKey = d => (d.cmds || []).map(n => SF.norm(n)).sort().join("|");
export async function leakedDecks(force = false) {
  if (st.decks && !force) return st.decks;
  const [mine, auto] = await Promise.all([manualDecks(), autoDecks()]);
  const have = new Set(mine.map(cmdKey));
  st.decks = mine.concat(auto.filter(d => !have.has(cmdKey(d)))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return st.decks;
}
// Las cifras de los mazos que no las traen (los de Card Game Base): se calculan con Scryfall al verlos.
async function fillStats(decks, my) {
  // Sin buscar una a una las cartas que Scryfall no conoce: en las filtraciones son muchas. Si falla (Scryfall corta
  // 30 segundos cuando se le pide demasiado), se espera y se reintenta una vez.
  const build = d => H.buildDeck(d.text, [], { fuzzyLimit: 0 });
  for (const d of decks) {
    if (d.stats || my !== st.seq) continue;
    try {
      const deck = await build(d).catch(() => new Promise(r => setTimeout(r, 35_000)).then(() => my === st.seq ? build(d) : Promise.reject())), s = A.analyze(deck);
      d.stats = { total: s.total, usd: Math.round(s.usd), eur: Math.round(s.eur), price: Math.round(s.usd), bracket: s.bracket, grade: s.grade, ci: s.ci, art: (deck.cmds[0] && deck.cmds[0].art) || "" };
    } catch { if (my !== st.seq) return; d.stats = {}; }
    if (my !== st.seq) return;
    const card = document.querySelector(`[data-lkdeck="${CSS.escape(d.id)}"]`);
    if (card) card.outerHTML = deckCard(d);
  }
}
export const forgetLeakedDecks = () => { st.decks = null; };

export async function showLeaks() {
  const h = location.hash.slice(1), my = ++st.seq;
  const m = /^filtraciones\/(mazos|mazo\/([\w-]+)|set\/([a-z0-9]+))$/i.exec(h);
  const tab = m ? (m[3] ? "set" : m[2] ? "deck" : "decks") : "cards";
  const root = $("#leakView");
  root.innerHTML = head(tab) + `<div id="lkBody">${H.thinking(tab === "cards" ? "Buscando las últimas filtraciones en Scryfall…" : "Cargando…")}</div>`;
  try {
    if (tab === "cards") {
      const [cards, decks] = await Promise.all([SF.leakedCards(), leakedDecks().catch(() => [])]);
      if (my !== st.seq) return;
      st.cards = cards; st.fromDecks = await deckOnlyCards(cards, decks);
      if (my !== st.seq) return;
      $("#lkBody").innerHTML = `<div class="lktools" id="lkTools"></div><div id="lkList"></div>`;
      renderCardTools(); renderCardList();
    } else if (tab === "decks") {
      const [decks, sets] = await Promise.all([leakedDecks(), SF.upcomingSets().catch(() => [])]);
      if (my !== st.seq) return;
      renderDecks(decks, sets); fillStats(decks, my);
    } else if (tab === "deck") await showDeck(m[2], my);
    else await showSet(m[3].toLowerCase(), my);
  } catch {
    if (my !== st.seq) return;
    $("#lkBody").innerHTML = `<div class="empty"><div><b>No se ha podido consultar Scryfall</b><p>Comprueba la conexión y vuelve a intentarlo.</p></div><div class="row"><button class="btn" data-lk="retry">Reintentar</button></div></div>`;
  }
}

function head(tab) {
  const back = tab === "deck" || tab === "set";
  return `<div class="hero">${back ? '<a class="small" href="#filtraciones/mazos">← Todos los mazos filtrados</a>' : ""}<h2>Filtraciones.</h2>
    <p>Lo que se sabe de las colecciones que aún no han salido: las cartas sueltas que se van filtrando y los mazos que se conocen enteros.</p></div>
    <div class="seg mtabs" role="tablist" aria-label="Filtraciones">
      <a class="btn" href="#filtraciones" role="tab" aria-selected="${tab === "cards"}">Cartas</a>
      <a class="btn" href="#filtraciones/mazos" role="tab" aria-selected="${tab !== "cards"}">Mazos</a>
    </div>`;
}

/* ---------- Cartas ---------- */
// Las cartas nuevas de los mazos filtrados que no salen entre las previews de Scryfall (Scryfall no publica
// filtraciones): [{ name, deck, c }], con `c` si Scryfall ya la tiene y solo el nombre si no.
async function deckOnlyCards(cards, decks) {
  const known = new Set(cards.map(c => SF.norm(c.name))), want = new Map();
  for (const d of decks) for (const n of d.newCards || []) {
    const k = SF.norm(n); if (!known.has(k) && !want.has(k)) want.set(k, { name: n, deck: d, c: null });
  }
  if (!want.size) return [];
  const { found } = await SF.collection([...want.values()].map(x => x.name), { fuzzyLimit: 0 }).catch(() => ({ found: new Map() }));
  for (const [k, x] of want) x.c = found.get(k) || null;
  return [...want.values()].sort((a, b) => a.deck.name.localeCompare(b.deck.name) || a.name.localeCompare(b.name));
}
const DAY = 864e5;
function dayLabel(iso) {
  if (!iso) return "Sin fecha de filtración";
  const d = new Date(iso + "T12:00:00"), t = new Date(); t.setHours(12, 0, 0, 0);
  const n = Math.round((t - d) / DAY);
  if (n <= 0) return "Hoy";
  if (n === 1) return "Ayer";
  return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
}
// Colecciones con filtraciones y cuántas cartas tiene cada una, la que más primero.
const sets = () => {
  const count = new Map(); (st.cards || []).forEach(c => count.set(c.set, (count.get(c.set) || 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
function renderCardTools() {
  const e = H.esc, box = $("#lkTools"); if (!box) return;
  const opts = sets().map(([s, n]) => `<option value="${e(s)}"${s === st.set ? " selected" : ""}>${e(s)} (${n})</option>`).join("");
  box.innerHTML = `<input type="search" id="lkQ" value="${e(st.q)}" autocomplete="off" placeholder="Buscar por nombre, tipo o texto…" aria-label="Buscar entre las filtraciones">
    <select id="lkSet" aria-label="Colección"><option value="">Todas las colecciones</option>${opts}</select>
    <div class="seg" role="group" aria-label="Qué cartas">
      <button class="btn sm" data-lk="only" data-v="all" aria-pressed="${st.only === "all"}">Todas</button>
      <button class="btn sm" data-lk="only" data-v="cmd" aria-pressed="${st.only === "cmd"}">Solo comandantes</button>
    </div>`;
}
function filtered() {
  const q = SF.norm(st.q);
  return (st.cards || []).filter(c => (!st.set || c.set === st.set) && (st.only !== "cmd" || c.isCmd)
    && (!q || SF.norm(c.name + " " + c.type + " " + c.sub + " " + c.text).includes(q)));
}
function deckOnlyFiltered() {
  if (st.set) return [];
  const q = SF.norm(st.q);
  return (st.fromDecks || []).filter(x => (st.only !== "cmd" || (x.c && x.c.isCmd)) && (!q || SF.norm(x.name + " " + x.deck.name + (x.c ? " " + x.c.type + " " + x.c.text : "")).includes(q)));
}
function renderCardList() {
  const e = H.esc, box = $("#lkList"); if (!box) return;
  const all = filtered(), list = all.slice(0, st.shown);
  const extra = deckOnlyFiltered();
  if (!st.cards.length && !extra.length) { box.innerHTML = '<div class="empty"><div><b>No hay filtraciones ahora mismo</b><p>Cuando se empiecen a conocer cartas de la próxima colección, saldrán aquí.</p></div></div>'; return; }
  if (!all.length && !extra.length) { box.innerHTML = '<div class="empty"><div><b>Ninguna carta coincide</b><p>Prueba con otra búsqueda o con otra colección.</p></div></div>'; return; }
  const groups = [];
  for (const c of list) {
    const k = c.previewed || "";
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, cards: [] });
    groups[groups.length - 1].cards.push(c);
  }
  box.innerHTML = `<p class="muted small">${all.length} ${all.length === 1 ? "carta" : "cartas"}${st.set ? "" : ` de ${sets().length} ${sets().length === 1 ? "colección" : "colecciones"}`}, las filtradas hace menos primero. Pulsa una para verla en grande.</p>`
    + groups.map(g => `<div class="vgroup"><h4>${e(dayLabel(g.k))} · ${g.cards.length}</h4><div class="grid-cards">${g.cards.map(c => `<div class="gc-item">
      <button class="vcard" data-name="${e(c.name)}" aria-label="${e(c.name)}">${c.img ? `<img src="${e(c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(c.name)}</span>`}</button>
      <div class="meta lkmeta"><span class="lkset" title="${e(c.set)} · sale el ${e(c.released)}">${c.isCmd ? '<span class="tag new">Comandante</span> ' : ""}${e(c.set)}</span>${H.pipsHTML(c.ci)}</div></div>`).join("")}</div></div>`).join("")
    + (all.length > list.length ? `<div class="row gmore"><button class="btn" data-lk="more">Ver más (${all.length - list.length})</button></div>` : "")
    + (extra.length ? `<div class="vgroup"><h4>Nuevas en mazos filtrados · ${extra.length}</h4>
      <p class="muted small" style="margin-top:0">Cartas nuevas que se conocen por las listas filtradas. Las que Scryfall aún no tiene salen con la imagen de la filtración: púlsala para leerla en grande, o pulsa el mazo para verlo entero.</p>
      <div class="grid-cards">${extra.map(x => `<div class="gc-item">
        ${x.c ? `<button class="vcard" data-name="${e(x.c.name)}" aria-label="${e(x.c.name)}">${x.c.img ? `<img src="${e(x.c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(x.c.name)}</span>`}</button>` : leakTile(x.name, (x.deck.images || {})[x.name], x.deck)}
        <div class="meta lkmeta"><a class="lkset" href="#filtraciones/mazo/${e(x.deck.id)}">${e(x.deck.name)}</a>${x.c ? H.pipsHTML(x.c.ci) : ""}</div></div>`).join("")}</div></div>` : "");
}

/* ---------- Cartas filtradas que Scryfall aún no tiene ---------- */
// Su imagen sale del artículo de la filtración (no hay texto escrito: se lee en la imagen, en grande al pulsarla).
function leakTile(name, url, d) {
  const e = H.esc;
  return url ? `<button class="vcard lkimg" data-lkimg="${e(url)}" data-lkname="${e(name)}" data-lksrc="${e((d && d.source) || "")}" data-lksite="${e((d && d.site) || "")}" aria-label="Ver ${e(name)} en grande"><img src="${e(url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`
    : `<div class="vcard lknoimg"><span class="noimg">${e(name)}</span></div>`;
}
let zoomDlg = null;
function openLeakZoom(b) {
  const e = H.esc;
  if (!zoomDlg) {
    zoomDlg = document.createElement("dialog"); zoomDlg.className = "lkzoom"; document.body.append(zoomDlg);
    zoomDlg.addEventListener("click", ev => { if (ev.target === zoomDlg || ev.target.closest("[data-lkclose]")) zoomDlg.close(); });
  }
  const { lkimg: url, lkname: name, lksrc: src, lksite: site } = b.dataset;
  zoomDlg.innerHTML = `<img src="${e(url)}" alt="${e(name)}" referrerpolicy="no-referrer">
    <div class="lkzmeta"><b>${e(name)}</b><p class="muted small">Carta filtrada: aún no está en Scryfall, así que su texto solo se puede leer en la imagen${site ? ` (de ${e(site)})` : ""}.</p>
    <div class="row">${src ? `<a class="btn sm" href="${e(src)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Ver la filtración ↗</a>` : ""}<button class="btn sm" data-lkclose>Cerrar</button></div></div>`;
  zoomDlg.showModal();
}

/* ---------- Mazos ---------- */
const fromWhere = d => d.site ? `en ${H.esc(d.site)}` : "";
function deckCard(d) {
  const e = H.esc, s = d.stats || {};
  return `<article class="deckcard" data-lkdeck="${e(d.id)}">
      ${H.deckHead(d.name, d.cmds || [], s)}
      <div class="dbody">
        ${d.stats ? H.deckStatsHTML(d, s) : H.thinking("Calculando sus cifras…")}
        <div class="small muted">${d.set_name ? `<b>${e(d.set_name)}</b> · ` : ""}${d.date ? `publicado ${H.ago(Date.parse(d.date))}` : ""} ${fromWhere(d)}${d.note ? ` · ${e(d.note)}` : ""}</div>
        <div class="row"><a class="btn sm primary" href="#filtraciones/mazo/${e(d.id)}" style="text-decoration:none">Ver el mazo</a>${d.source ? `<a class="btn sm" href="${e(d.source)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Fuente ↗</a>` : ""}</div>
      </div></article>`;
}
// El símbolo de la colección (un SVG negro de Scryfall) se pinta del color del texto, para que se vea en los dos temas.
const setIcon = (url, px) => `<span class="seticon" aria-hidden="true" style="--icon:url('${H.esc(url)}');width:${px}px;height:${px}px"></span>`;
const longDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
function renderDecks(decks, sets) {
  const e = H.esc, cmdSets = sets.filter(s => s.type === "commander");
  const deckCards = decks.map(deckCard).join("");
  const setCards = cmdSets.map(s => `<a class="lkprod" href="#filtraciones/set/${e(s.code)}">
      ${s.icon ? setIcon(s.icon, 28) : ""}
      <span><b>${e(s.name)}</b><small>Sale el ${e(longDate(s.released))} · ${s.count} ${s.count === 1 ? "carta revelada" : "cartas reveladas"}</small></span></a>`).join("");
  $("#lkBody").innerHTML = `
    <h3>Mazos completos filtrados</h3>
    <div class="decks">${deckCards || '<div class="empty"><svg class="ico" aria-hidden="true"><use href="#i-leak"/></svg><div><b>Todavía no hay mazos filtrados enteros</b><p>Cuando se filtre la lista completa de un mazo saldrá aquí, para que la veas carta a carta. ¿Has visto alguno? <a href="#sugerencias">Cuéntanoslo</a>.</p></div></div>'}</div>
    <h3 style="margin-top:28px">Mazos de Commander que vienen</h3>
    <p class="muted small" style="margin-top:0">Todas las cartas que ya se conocen de cada producto, reimpresiones incluidas (según Scryfall).</p>
    <div class="lkprods">${setCards || '<p class="muted">No hay productos de Commander anunciados con cartas reveladas.</p>'}</div>`;
}

async function showDeck(id, my) {
  const decks = await leakedDecks();
  let d = decks.find(x => String(x.id) === String(id));
  if (!d) d = (await leakedDecks(true)).find(x => String(x.id) === String(id));
  if (my !== st.seq) return;
  if (!d) { $("#lkBody").innerHTML = '<div class="empty"><div><b>Este mazo ya no está</b><p>Puede que lo hayamos quitado. Mira los demás en <a href="#filtraciones/mazos">Mazos</a>.</p></div></div>'; return; }
  $("#lkBody").innerHTML = H.thinking("Buscando las cartas en Scryfall…");
  const deck = await H.buildDeck(d.text);
  if (my !== st.seq) return;
  st.deck = { name: d.name, text: d.text };
  const e = H.esc, s = A.analyze(deck);
  const groups = {};
  for (const x of deck.cards.values()) (groups[A.groupOf(x.c)] ||= []).push(x);
  $("#lkBody").innerHTML = `
    <div class="panel sshead">
      ${deck.cmds.length ? "" : (d.cmds || []).filter(n => (d.images || {})[n]).map(n => `<button class="sscmdimg" data-lkimg="${e(d.images[n])}" data-lkname="${e(n)}" data-lksrc="${e(d.source || "")}" data-lksite="${e(d.site || "")}" aria-label="Ver ${e(n)} en grande"><img class="gthumb" src="${e(d.images[n])}" alt="" referrerpolicy="no-referrer"></button>`).join("")}
      ${deck.cmds.filter(c => c.art).map(c => `<button class="cn sscmdimg" data-name="${e(c.name)}" title="Ver ${e(c.name)} en grande" aria-label="Ver ${e(c.name)} en grande"><img class="gthumb" src="${e(c.art)}" alt=""></button>`).join("")}
      <div style="min-width:0"><div class="eyebrow">Mazo filtrado${d.set_name ? " · " + e(d.set_name) : ""}${d.site ? " · según " + e(d.site) : ""}</div><div class="gname">${e(d.name)}</div>
        <div class="muted small">${deck.cmds.map(c => `<button class="cn" data-name="${e(c.name)}">${e(c.name)}</button>`).join(" + ") || e((d.cmds || []).join(" + ")) || "Sin comandante"} ${H.pipsHTML(s.ci)}</div></div>
      <div class="gstats"><div><span class="eyebrow">Cartas</span><b>${s.total}</b></div><div><span class="eyebrow">Precio</span><b>${money(s.price)}</b></div><div><span class="eyebrow">Coste medio</span><b>${s.avgCmc.toFixed(2)}</b></div><div><span class="eyebrow">Bracket</span><b id="lkBrk">B${s.bracket}</b></div></div>
    </div>
    <div class="row" style="margin:12px 0 18px">
      <button class="btn primary" data-lk="analyze">Abrir en Analizar</button>
      <button class="btn" data-lk="save">Guardar una copia</button>
      <button class="btn" data-lk="copy">Copiar lista</button>
      ${d.source ? `<a class="btn" href="${e(d.source)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Fuente ↗</a>` : ""}
    </div>
    ${d.note ? `<p class="muted">${e(d.note)}</p>` : ""}
    ${deck.unknown && deck.unknown.length ? `<div class="vgroup"><h4>Cartas nuevas filtradas · ${deck.unknown.length}</h4><p class="muted small" style="margin-top:0">Cartas nuevas que solo se conocen por la filtración (Scryfall no publica filtraciones): salen con la imagen de la filtración, y al pulsarlas se ven en grande para leer qué hacen. No cuentan en las cifras de arriba.</p>
      <div class="grid-cards">${deck.unknown.map(n => `<div class="gc-item">${leakTile(n, (d.images || {})[n], d)}<div class="meta"><span>${e(n)}</span></div></div>`).join("")}</div></div>` : ""}
    ${A.ORDER.filter(g => groups[g]).map(g => {
      const arr = groups[g].sort((a, b) => a.c.cmc - b.c.cmc || a.c.name.localeCompare(b.c.name));
      return `<div class="vgroup"><h4>${g} · ${arr.reduce((n, x) => n + x.q, 0)}</h4><div class="grid-cards">${arr.map(({ c, q }) => `<div class="gc-item">
        <button class="vcard" data-name="${e(c.name)}" aria-label="${e(c.name)}">${c.img ? `<img src="${e(c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(c.name)}</span>`}${q > 1 ? `<span class="qb">${q}</span>` : ""}</button>
        <div class="meta"><span>${c.released > SF.isoDaysAgo(0) ? '<span class="tag new">Nueva</span>' : ""}</span>${money(c.price)}</div></div>`).join("")}</div></div>`;
    }).join("")}`;
  refine($("#lkBrk"), deck);
}

async function showSet(code, my) {
  const [all, cards] = await Promise.all([SF.upcomingSets().catch(() => []), SF.cardsOfSet(code)]);
  if (my !== st.seq) return;
  const e = H.esc, s = all.find(x => x.code === code);
  const name = s ? s.name : (cards[0] && cards[0].set) || code.toUpperCase();
  const cmds = cards.filter(c => c.isCmd), rest = cards.filter(c => !c.isCmd);
  const grid = list => `<div class="grid-cards">${list.map(c => `<div class="gc-item">
      <button class="vcard" data-name="${e(c.name)}" aria-label="${e(c.name)}">${c.img ? `<img src="${e(c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(c.name)}</span>`}</button>
      <div class="meta"><span>${c.previewed ? e(new Date(c.previewed + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })) : ""}</span>${H.pipsHTML(c.ci)}</div></div>`).join("")}</div>`;
  $("#lkBody").innerHTML = `<div class="panel lksethead">${s && s.icon ? setIcon(s.icon, 40) : ""}<div><div class="gname">${e(name)}</div>
      <div class="muted small">${s ? `Sale el ${e(longDate(s.released))} · ` : ""}${cards.length} ${cards.length === 1 ? "carta revelada" : "cartas reveladas"}. Scryfall no dice a qué mazo va cada carta: aquí salen todas juntas.</div></div></div>
    ${cards.length ? "" : '<div class="empty"><div><b>Aún no hay cartas reveladas</b><p>Vuelve cuando se conozcan las primeras.</p></div></div>'}
    ${cmds.length ? `<div class="vgroup"><h4>Comandantes · ${cmds.length}</h4>${grid(cmds)}</div>` : ""}
    ${rest.length ? `<div class="vgroup"><h4>El resto de cartas · ${rest.length}</h4>${grid(rest)}</div>` : ""}`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); H.toast("Lista copiada"); }
  catch { H.toast("El navegador no deja copiar"); }
}
