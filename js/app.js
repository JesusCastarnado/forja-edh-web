import("./analytics.js").catch(() => {}); // aparte: si un bloqueador lo corta (o no hay conexión), la web carga igual
import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import * as AI from "./ai.js";
import { initGuided, guidedPreview, showGuided, editInGuided, newDeck } from "./guided.js";
import { CHANGELOG } from "./changelog.js";
import { preference, unsubscribe } from "./mail.js";
import { initAdmin, showAdmin } from "./admin.js";
import { initFeedback, showFeedback, presetKind } from "./feedback.js";
import { BIZUM, PAYPAL } from "./config.js";
import * as Owned from "./owned.js";
import * as Ex from "./exchange.js";
import * as Decks from "./decks.js";
import * as Cloud from "./cloud.js";
import { initShared, showShared } from "./shared.js";
import { initInspiration } from "./inspiration.js";
import { initLeaks, showLeaks } from "./leaks.js";
import { initRanking, showRanking } from "./ranking.js";
import * as Combos from "./combos.js";
import * as Brk from "./brackets.js";
import * as BrkCache from "./brkcache.js";
import * as Edh from "./edhrec.js";
import * as Trim from "./trim.js";
import * as Favs from "./favs.js";
import * as Coll from "./collection.js";
import { initFinder, showFinder } from "./finder.js";
import { initCompare, showCompare, compareTexts } from "./compare.js";
import { initGoldfish, showGoldfish, invalidateSimulation } from "./goldfish.js";
import { initCollection, showCollection, renderColDeck as colDeckHTML, deckMissingCount } from "./colview.js";
import { commanderOfDay, KIND as DAILY_KIND } from "./daily.js";
import { slugOf as edhSlug } from "./edhrec.js";
import { money, cardMoney, currency, symbol, setCurrency, currencyName } from "./currency.js";

const { F } = A;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const today = new Date().toISOString().slice(0, 10);

/* ---------- pequeñas piezas de HTML ---------- */
function manaHTML(cost) {
  if (!cost) return "";
  const parts = cost.split(" // ")[0].match(/\{[^}]+\}/g) || [];
  return '<span class="cost">' + parts.map(p => {
    const s = p.slice(1, -1);
    if (/^[WUBRGC]$/.test(s)) return `<span class="ms ${s}">${s === "C" ? "◇" : ""}</span>`;
    const h = s.match(/^([WUBRG2C])\/([WUBRGP])$/);
    if (h) { const v = x => (x === "P" || x === "2" || x === "C") ? "var(--mC)" : `var(--m${x})`; return `<span class="ms hy" style="--a:${v(h[1])};--b:${v(h[2])}"></span>`; }
    return `<span class="ms">${esc(s)}</span>`;
  }).join("") + "</span>";
}
const pipsHTML = ci => '<span class="pips">' + (ci ? [...ci].map(c => `<span class="ms ${c}"></span>`).join("") : '<span class="ms C">◇</span>') + "</span>";
function tagsHTML(c) {
  const f = c.flags, t = [];
  if (f & F.RAMP) t.push("R"); if (f & F.DRAW) t.push("D"); if (f & F.REM) t.push("X"); if (f & F.WIPE) t.push("B"); if (f & F.TUTOR) t.push("T"); if (f & F.COUNTER) t.push("C");
  return '<span class="tags">' + t.map(x => `<span class="tag">${x}</span>`).join("") + (c.gc ? '<span class="tag gc">GC</span>' : "") + "</span>";
}
const nameBtn = c => `<button class="cn" data-name="${esc(c.name)}">${esc(c.name)}</button>`;
// El arte que tienes de una carta: el elegido en el mazo de Analizar (si la carta está en él) o, si no, el de tu colección.
const inDeck = c => deck.cmds.some(x => x.name === c.name) || deck.cards.has(A.key(c));
const myPrint = c => (deck.prints && inDeck(c) && deck.prints.get(A.key(c))) || Coll.print(c.name);
const imgOf = c => { const p = myPrint(c), img = p && SF.printImg(p); return img ? { img, back: c.back ? SF.printImg(p, true) || c.back : "", foil: p.f } : { img: c.img, back: c.back, foil: !!(p && p.f) }; };
const vcard = (c, extra = "", cls = "") => { const im = imgOf(c); return `<button class="vcard ${cls}${im.foil ? " foil" : ""}" data-name="${esc(c.name)}" aria-label="${esc(c.name)}">${im.img ? `<img src="${esc(im.img)}" alt="" loading="lazy">` : `<span class="noimg">${esc(c.name)}</span>`}${extra}</button>`; };
const isPreview = c => c.released && c.released > today;
function toast(msg) { const d = document.createElement("div"); d.className = "toast"; d.textContent = msg; document.body.append(d); setTimeout(() => d.remove(), 2200); }
const thinking = label => `<div class="status"><span class="spin"></span><span class="msg">${esc(label)}</span></div>`;

/* ---------- vista previa de cartas ---------- */
const peek = $("#peek");
document.addEventListener("mouseover", e => {
  const el = e.target.closest("[data-name]"); if (!el) return;
  const c = SF.cached(el.dataset.name); if (!c || !c.img || el.classList.contains("vcard")) return;
  peek.src = imgOf(c).img; peek.hidden = false;
});
document.addEventListener("mousemove", e => {
  if (peek.hidden) return;
  const w = 250, h = 350, pad = 18;
  let x = e.clientX + pad, y = e.clientY - h / 2;
  if (x + w > innerWidth - 8) x = e.clientX - w - pad;
  y = Math.max(8, Math.min(innerHeight - h - 8, y));
  peek.style.left = x + "px"; peek.style.top = y + "px";
});
document.addEventListener("mouseout", e => { if (e.target.closest("[data-name]")) peek.hidden = true; });

const zoom = $("#zoom");
// Las imágenes de la ficha, con el arte que tienes de la carta (las fichas de token, siempre las suyas).
function zoomImgs(c, token = false) {
  const im = token ? { img: c.img, back: c.back } : imgOf(c);
  return im.img && im.back
      // Cartas de dos caras: una sola carta que se gira (tocándola o con «↻ Girar»).
      ? `<div class="imgs"><button class="zflip" data-zflip aria-label="Girar ${esc(c.name)}" title="Toca para girar la carta"><span class="zfin">
          <img class="zf" src="${esc(im.img)}" alt="${esc(c.name.split(" // ")[0])}"><img class="zb" src="${esc(im.back)}" alt="${esc(c.name.split(" // ")[1] || "Cara trasera")}"></span></button>
          <button class="btn sm zflipbtn" data-zflip>↻ Girar carta</button></div>`
      : `<div class="imgs">${im.img ? `<img src="${esc(im.img)}" alt="${esc(c.name)}">` : ""}</div>`;
}
// `art`: abre directamente el selector de arte.
function openZoom(c, { token = false, art = false } = {}) {
  peek.hidden = true;
  zoom.innerHTML = `<div class="box">
    ${zoomImgs(c, token)}
    <div style="display:grid;gap:8px;align-content:start;min-width:0">
      <div class="row between"><h3>${esc(c.name)}</h3>${manaHTML(c.cost)}</div>
      <div class="typeline">${esc(c.type)}${c.sub ? " — " + esc(c.sub) : ""}</div>
      <div class="oracle">${esc(c.text)}</div>
      <div class="kv"><div><span>EDHREC</span><b>${c.rank >= 99999 ? "–" : "#" + c.rank}</b></div><div><span>Precio</span><b>${cardMoney(c)}</b></div><div><span>Edición</span><b style="font-family:var(--f-body)">${esc(c.set)}</b></div></div>
      ${token ? '<p class="small muted" style="margin:0">Ficha (no va en el mazo).</p>' : `<p class="small" style="margin:0">${c.legal ? '<span class="ok">Legal en Commander</span>' : isPreview(c) ? `<span class="lo">Preview: sale el ${esc(c.released)}</span>` : '<span class="no">No legal en Commander</span>'}${c.gc ? ' · <span class="tag gc">Game Changer</span>' : ""}</p>`}
      <div class="row">${token ? "" : `<button class="btn sm favbtn" data-favz="${esc(c.name)}" aria-pressed="${Favs.has(c.name)}">${Favs.has(c.name) ? "★ En favoritas" : "☆ Favorita"}</button>${$("#view-guiado").hidden && $("#view-compartido").hidden ? `<button class="btn primary sm" data-addto="${esc(c.name)}" aria-expanded="false">Añadir a un mazo ▾</button>` : ""}<button class="btn sm" data-artz="${esc(c.name)}" aria-expanded="false">🎨 Arte</button>`}<a class="btn sm" href="${esc(c.uri)}" target="_blank" rel="noopener" style="text-decoration:none">Ver en Scryfall</a><button class="btn sm" data-close>Cerrar</button></div>
      ${token ? "" : '<div class="artpick" hidden></div>'}
      <div class="addto" hidden></div>
    </div></div>`;
  zoom.hidden = false;
  zoom.querySelector("[data-close]").focus();
  if (art && !token) toggleArt(c);
}

/* ---------- arte de cada carta (qué impresión tienes) ---------- */
// Se guarda en tu colección (si tienes la carta) y en el mazo de Analizar (si está en él; va en la lista como
// «1 Sol Ring (CMM) 400 *F*», así que viaja con el mazo guardado, la nube y la exportación a Moxfield).
const artFor = new Map(); // nombre → impresiones de Scryfall ya pedidas
async function toggleArt(c) {
  const box = zoom.querySelector(".artpick"), btn = zoom.querySelector("[data-artz]"); if (!box) return;
  box.hidden = !box.hidden; if (btn) btn.setAttribute("aria-expanded", String(!box.hidden));
  if (box.hidden) return;
  box.innerHTML = thinking("Buscando sus ediciones en Scryfall…");
  box.scrollIntoView({ block: "nearest" });
  try {
    if (!artFor.has(c.name)) artFor.set(c.name, await SF.printings(c.name));
    if (zoom.hidden || !zoom.contains(box)) return;
    box.innerHTML = artHTML(c);
  } catch (e) { box.innerHTML = `<p class="no small" style="margin:0">No se pudo consultar Scryfall: ${esc(e.message || e)}</p>`; }
}
function artHTML(c) {
  const list = artFor.get(c.name) || [], cur = myPrint(c), owned = Coll.qty(c.name) > 0, inD = inDeck(c);
  const isCur = x => cur && cur.s === x.s && cur.n === x.n;
  const where = [owned ? `<label><input type="checkbox" data-arttgt="col" checked> Tu colección</label>` : "",
    inD ? `<label><input type="checkbox" data-arttgt="deck"${owned && !$("#view-coleccion").hidden ? "" : " checked"}> El mazo de Analizar</label>` : ""].join("");
  return `<div class="eyebrow">¿Con qué arte la tienes? · ${list.length} ${list.length === 1 ? "edición" : "ediciones"}</div>
    ${where ? `<div class="row small artwhere">Guardar en: ${where}<label><input type="checkbox" data-artfoil${cur && cur.f ? " checked" : ""}> Foil ✦</label></div>`
      : '<p class="muted small" style="margin:0">Esta carta no está en tu colección ni en el mazo de Analizar. Añádela a alguno para guardar con qué arte la tienes; mientras, puedes ver sus ediciones.</p>'}
    <div class="artgrid">${list.map(x => `<button class="artopt${isCur(x) ? " sel" : ""}" data-artpick="${esc(x.s)}|${esc(x.n)}" title="${esc(x.setName)} (${esc(x.year)}) · nº ${esc(x.n)}${x.foil && !x.nonfoil ? " · solo foil" : ""}">
      ${x.small ? `<img src="${esc(x.small)}" alt="" loading="lazy">` : `<span class="noimg">${esc(x.setName)}</span>`}<span class="mono">${esc(x.s.toUpperCase())} · ${esc(x.n)}</span><span class="muted">${esc(x.year)}</span></button>`).join("")}</div>
    ${where && cur ? '<div class="row"><button class="btn sm" data-artreset>Volver al arte de siempre</button></div>' : ""}`;
}
// Guarda (o quita, con p = null) el arte de la carta donde esté marcado y repinta lo que lo enseña.
function applyArt(c, p) {
  const box = zoom.querySelector(".artpick"), tgt = k => { const i = box && box.querySelector(`[data-arttgt="${k}"]`); return !!(i && i.checked); };
  const toCol = tgt("col"), toDeck = tgt("deck");
  if (!toCol && !toDeck) { toast("Marca dónde guardarlo: tu colección o el mazo"); return; }
  if (toCol) Coll.setPrint(c.name, p);
  if (toDeck) {
    deck.prints ||= new Map();
    if (p) deck.prints.set(A.key(c), p); else deck.prints.delete(A.key(c));
    const before = A.stripPrints($("#deckText").value);
    syncText(); render();
    // Si es un mazo guardado y no tiene otros cambios sin guardar, se guarda solo (no gasta historial).
    const d = deckId && Decks.get(deckId);
    if (d && sameCmds(d, deck.cmds) && A.stripPrints(d.text) === before) Decks.upsert({ id: d.id, name: d.name, cmds: deck.cmds, cards: deck.cards, prints: deck.prints });
  }
  const imgs = zoom.querySelector(".imgs"); if (imgs) imgs.outerHTML = zoomImgs(c);
  if (box) box.innerHTML = artHTML(c);
  toast(p ? `Arte guardado: ${p.s.toUpperCase()} · ${p.n}${p.f ? " ✦ foil" : ""}` : "Vuelve a su arte de siempre");
}
// «Añadir a un mazo» desde la ficha: el mazo abierto en Analizar (si no está guardado) y cada mazo de «Mis mazos».
// No deja añadirla si ya está o si se sale de los colores del comandante.
function addToHTML(c) {
  const e = esc, opts = [], key = SF.norm(c.name), front = SF.norm(c.name.split(" // ")[0]);
  if (deck.cmds.length && !deckId) {
    const has = deck.cards.has(A.key(c)) || deck.cmds.some(x => x.name === c.name);
    opts.push({ key: "analyze", name: "El mazo de Analizar (sin guardar)", sub: deck.cmds.map(x => x.name).join(" + "), art: deck.cmds[0].art, has, off: !A.subsetCI(c.ci, A.ciUnion(deck.cmds)), total: A.analyze(deck).total });
  }
  for (const d of Decks.list()) {
    const p = A.parseList(d.text), names = new Set([...p.main, ...p.cmd].map(x => SF.norm(x.name)));
    const ci = d.stats && typeof d.stats.ci === "string" ? d.stats.ci : null;
    opts.push({ key: d.id, name: d.name, sub: (d.cmds || []).join(" + ") + (d.id === deckId ? " · abierto en Analizar" : ""), art: d.stats && d.stats.art,
      has: names.has(key) || names.has(front), off: ci !== null && (d.cmds || []).length > 0 && !A.subsetCI(c.ci, ci), total: (d.stats && d.stats.total) || 0 });
  }
  if (!opts.length) return `<p class="muted small" style="margin:0">Aún no tienes mazos guardados. Guarda uno en <a href="#mazos">Mis mazos</a> (o analiza uno) para añadirle cartas desde aquí.</p>`;
  return `<div class="eyebrow">Añadir «${e(c.name)}» a…</div><div class="addopts">${opts.map(o => `<button class="addopt" data-addtodeck="${e(o.key)}"${o.has || o.off ? " disabled" : ""}>
      <span class="art"${o.art ? ` style="background-image:url('${e(o.art)}')"` : ""}></span>
      <span class="nm"><b>${e(o.name)}</b><small>${e(o.sub)}</small></span>
      <span class="st${o.has ? " ok" : o.off ? " no" : ""}">${o.has ? "✓ Ya está" : o.off ? "Fuera de sus colores" : `${o.total} → ${o.total + 1}`}</span></button>`).join("")}</div>`;
}
zoom.addEventListener("click", e => {
  if (e.target === zoom || e.target.closest("[data-close]")) { zoom.hidden = true; return; }
  // Girar una carta de dos caras.
  if (e.target.closest("[data-zflip]")) { const f = zoom.querySelector(".zflip"); if (f) f.classList.toggle("flipped"); return; }
  // Arte: abrir el selector, elegir una edición o volver al de siempre.
  const az = e.target.closest("[data-artz]");
  if (az) { const c = SF.cached(az.dataset.artz); if (c) toggleArt(c); return; }
  const ap = e.target.closest("[data-artpick]"), ar = e.target.closest("[data-artreset]");
  if (ap || ar) {
    const c = SF.cached(zoom.querySelector("[data-artz]").dataset.artz); if (!c) return;
    if (ar) { applyArt(c, null); return; }
    const [s, n] = ap.dataset.artpick.split("|"), x = SF.printInfo({ s, n }) || {}, fb = zoom.querySelector("[data-artfoil]");
    if (!fb) { // sin dónde guardarlo: solo se enseña
      const im = zoom.querySelector(".imgs img"); if (im && x.img) im.src = x.img;
      zoom.querySelectorAll(".artopt").forEach(b => b.classList.toggle("sel", b === ap)); return;
    }
    applyArt(c, { s, n, f: x.nonfoil === false ? true : fb.checked && x.foil !== false });
    return;
  }
  const a = e.target.closest("[data-addz]");
  if (a) { const c = SF.cached(a.dataset.addz); if (c) { addToDeck(c); syncText(); render(); toast(c.name + " añadida"); } zoom.hidden = true; return; }
  // Favorita: marcar o quitar.
  const f = e.target.closest("[data-favz]");
  if (f) { const on = Favs.toggle(f.dataset.favz); f.setAttribute("aria-pressed", String(on)); f.textContent = on ? "★ En favoritas" : "☆ Favorita"; toast(on ? "Guardada en favoritas" : "Quitada de favoritas"); return; }
  // Abrir o cerrar la lista de mazos.
  const t = e.target.closest("[data-addto]");
  if (t) { const box = zoom.querySelector(".addto"), c = SF.cached(t.dataset.addto); if (!box || !c) return;
    box.hidden = !box.hidden; t.setAttribute("aria-expanded", String(!box.hidden)); if (!box.hidden) { box.innerHTML = addToHTML(c); box.scrollIntoView({ block: "nearest" }); } return; }
  // Añadir al mazo elegido.
  const o = e.target.closest("[data-addtodeck]");
  if (o && !o.disabled) {
    const name = zoom.querySelector("[data-addto]").dataset.addto, c = SF.cached(name); if (!c) return;
    const id = o.dataset.addtodeck;
    if (id === "analyze") { addToDeck(c); syncText(); render(); toast(`${c.name} añadida al mazo de Analizar`); }
    else {
      const d = Decks.get(id); if (!d) return;
      let ok;
      // Si es el que está abierto en Analizar, se añade ahí y se guarda tal cual (así los dos quedan iguales).
      if (id === deckId && deck.cmds.length) { addToDeck(c); ok = !!Decks.upsert({ id, name: d.name, cmds: deck.cmds, cards: deck.cards, prints: deck.prints, note: `Añadida: ${c.name}` }); syncText(); render(); }
      else ok = Decks.addCard(id, c.name, { usd: c.usd, eur: c.eur });
      if (!ok) { toast("No se pudo guardar el mazo"); return; }
      toast(`${c.name} añadida a «${d.name}»`);
    }
    zoom.querySelector(".addto").innerHTML = addToHTML(c);
  }
});
zoom.addEventListener("change", e => {
  if (!e.target.matches("[data-artfoil]")) return;
  const c = SF.cached(zoom.querySelector("[data-artz]").dataset.artz), cur = c && myPrint(c);
  if (cur) applyArt(c, { ...cur, f: e.target.checked });
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !zoom.hidden) zoom.hidden = true; });
document.addEventListener("click", e => {
  const el = e.target.closest(".cn,.vcard,.chip");
  if (!el || !el.dataset.name || el.closest("#newCmds")) return;
  const c = SF.cached(el.dataset.name); if (c) openZoom(c);
});

/* ---------- autocompletado con Scryfall ---------- */
function attachAC(input, { query, onPick }) {
  const ul = document.createElement("ul"); ul.hidden = true; ul.setAttribute("role", "listbox");
  input.closest(".ac").append(ul);
  let items = [], sel = -1, timer = null, seq = 0;
  const render = () => {
    ul.hidden = !items.length;
    ul.innerHTML = items.map((c, k) => `<li role="option" data-k="${k}" aria-selected="${k === sel}">${c.art ? `<img src="${esc(c.art)}" alt="">` : "<span></span>"}<span style="min-width:0">${esc(c.name)}<span class="t">${esc(c.type)}${c.sub ? " — " + esc(c.sub) : ""}</span></span>${pipsHTML(c.ci)}</li>`).join("");
  };
  const pick = c => { ul.hidden = true; items = []; onPick ? onPick(c, input) : (input.value = c.name); };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { items = []; render(); return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try { const res = await SF.search(query(q)); if (my !== seq) return; items = res.slice(0, 8); sel = items.length ? 0 : -1; render(); }
      catch { /* sin resultados o sin red */ }
    }, 280);
  });
  input.addEventListener("keydown", e => {
    if (ul.hidden) return;
    if (e.key === "ArrowDown") { sel = Math.min(items.length - 1, sel + 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    else if (e.key === "Enter" && sel >= 0) { pick(items[sel]); e.preventDefault(); }
    else if (e.key === "Escape") ul.hidden = true;
  });
  ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); pick(items[+li.dataset.k]); } });
  input.addEventListener("blur", () => setTimeout(() => { ul.hidden = true; }, 150));
  return () => { clearTimeout(timer); seq++; items = []; ul.hidden = true; };
}
const cmdQuery = q => `is:commander game:paper ${q}`;

/* ---------- estado del mazo ---------- */
let deck = { cmds: [], cards: new Map(), unknown: [], illegal: [] };
let viewMode = store.get("forja-view") === "visual" ? "visual" : "list";

// Si el usuario carga un mazo mientras la página aún está cargando el guardado, el suyo gana.
let userDeck = false;
// Ilustración de bienvenida de Edgar Markov, sin cargar un mazo ni consultar la API.
const welcomeArt = "https://cards.scryfall.io/art_crop/front/a/5/a577ba08-0aa8-45be-aa83-d5078770127c.jpg";
const initialList = store.get("forja-deck") || "";
let restoring = !!initialList.trim();
function localPreview() {
  const { cmd, main } = A.parseList(initialList);
  const saved = Decks.get(deckId);
  const match = saved && saved.cmds.join("|") === cmd.map(c => c.name).join("|");
  return {
    name: (match && saved.name) || cmd.map(c => c.name).join(" + ") || "Lista sin comandante",
    total: [...cmd, ...main].reduce((n, c) => n + c.qty, 0),
    art: match ? saved.stats?.art : "", ci: match ? saved.stats?.ci : undefined
  };
}
let lastStats = null;    // el último análisis, para la tarjeta «Tu mazo» de Inicio
async function loadFromText(text, overrideNames = [], { boot = false } = {}) {
  if (!boot) userDeck = true;
  const n = new Set(A.parseList(text).main.map(e => e.name)).size;
  const st = $("#loadStatus");
  st.innerHTML = `<span class="spin"></span><span>Buscando ${n} cartas en Scryfall…</span>`;
  try {
    const d = await buildDeck(text, overrideNames);
    if (boot && userDeck) return; // mientras tanto el usuario ya ha cargado otro mazo
    deck = d;
    restoring = false;
    if (!boot) store.set("forja-editor", "analizar");
    st.innerHTML = "";
    return true;
  } catch (e) {
    st.innerHTML = `<span class="no">No se pudo consultar Scryfall: ${esc(e.message || e)}. Comprueba la conexión y vuelve a intentarlo.</span>`;
  }
}
// Lee una lista en texto y la convierte en mazo, sin tocar el de Analizar (también lo usa la importación de Mis mazos).
// `fuzzyLimit: 0`: sin buscar las erratas una a una (para calcular muchos mazos de fondo).
async function buildDeck(text, overrideNames = [], { fuzzyLimit } = {}) {
  const p = A.parseList(text);
  const names = [...p.main, ...p.cmd].map(e => e.name).concat(overrideNames);
  {
    const { found } = await SF.collection(names, { fuzzyLimit });
    const get = n => found.get(SF.norm(n)) || SF.cached(n);
    let cmds = (overrideNames.length ? overrideNames : p.cmd.map(e => e.name)).map(get).filter(Boolean);
    let main = p.main;
    if (!cmds.length && p.lastBlock && p.lastBlock.length <= 2) {
      const cs = p.lastBlock.map(e => get(e.name));
      if (cs.every(c => c && c.isCmd)) { cmds = cs; main = main.filter(e => !p.lastBlock.includes(e)); }
    }
    const cards = new Map(), unknown = [], illegal = [], prints = new Map();
    // El arte elegido de cada carta, si la lista lo trae («1 Sol Ring (CMM) 400 *F*»).
    for (const e of [...p.cmd, ...p.main]) { const c = e.print && get(e.name); if (c) prints.set(A.key(c), e.print); }
    p.cmd.forEach(e => { if (!get(e.name)) unknown.push(e.name); });
    for (const e of main) {
      const c = get(e.name);
      if (!c) { unknown.push(e.name); continue; }
      if (cmds.some(x => x.name === c.name)) continue;
      if (!c.legal && !A.isBasic(c)) illegal.push(c);
      const k = A.key(c), cur = cards.get(k);
      cards.set(k, { c, q: (cur ? cur.q : 0) + e.qty });
    }
    return { cmds: cmds.slice(0, 2), cards, unknown, illegal, prints };
  }
}
function syncText() { store.set("forja-editor", "analizar"); $("#deckText").value = A.deckToText(deck); setCmdInputs(); }
function setCmdInputs() { $("#cmd1").value = deck.cmds[0] ? deck.cmds[0].name : ""; $("#cmd2").value = deck.cmds[1] ? deck.cmds[1].name : ""; }
function addToDeck(c, q = 1) { if (deck.cmds.some(x => x.name === c.name)) return; const k = A.key(c), e = deck.cards.get(k); deck.cards.set(k, { c, q: (e ? e.q : 0) + q }); }
function removeFromDeck(c) { const k = A.key(c), e = deck.cards.get(k); if (!e) return; if (e.q > 1 && A.isBasic(c)) e.q--; else deck.cards.delete(k); }

/* ---------- pintar el análisis ---------- */
$("#summary").addEventListener("click", e => {
  if (!e.target.closest("[data-brkgo]")) return;
  e.preventDefault(); $("#brkPanel").scrollIntoView({ block: "center" });
});
// Qué bracket es y por qué: las cartas que lo suben, con las reglas oficiales (brackets.js).
function renderBracket(s) {
  const l = Brk.LIMITS[s.bracket], why = s.brk.why;
  const names = w => w.cards.slice(0, 12).map(n => { const c = SF.cached(n); return c ? nameBtn(c) : esc(n); }).join(", ") + (w.cards.length > 12 ? "…" : "");
  $("#brkPanel").innerHTML = `<div class="row between"><h3 style="margin:0">Bracket ${s.bracket} · ${Brk.BRK[s.bracket]}</h3><a class="small" href="${Brk.RULES_URL}" target="_blank" rel="noopener">Reglas oficiales</a></div>
    ${why.length ? `<ul class="issues" style="margin-top:8px">${why.map(w => `<li><b>${w.text}</b> <span class="muted">(B${w.b} como mínimo)</span>: ${names(w)}</li>`).join("")}</ul>
      <p class="small" style="margin:8px 0 0"><b>Para bajar a B${s.bracket - 1}:</b> ${s.brk.down.join("; ")}.</p>`
      : '<p class="small" style="margin:8px 0 0">Sin Game Changers, combos de dos cartas, varios turnos extra ni destrucción masiva de tierras.</p>'}
    <p class="muted small" style="margin:8px 0 0">${l.setup ? `Se esperan unos ${l.setup} turnos de partida antes de que alguien pierda.` : "Sin restricciones: aquí se juega a ganar, cEDH incluido."} ${s.combosKnown ? "" : "Aún sin contar los combos. "}Es una estimación por cartas: si tu mazo va más rápido o más lento, dilo en la mesa.</p>`;
}
function render() {
  const k = A.deckToText(deck);
  invalidateSimulation(k);
  const s = A.analyze(deck, { combos: comboKey === k ? comboData : null });
  if (s.combosKnown && !deck.unknown.length) BrkCache.remember(k, s.bracket);
  renderBracket(s);
  const cmd0 = deck.cmds[0];
  const cmdNames = deck.cmds.map(c => c.name).join(" + ") || "Sin comandante";
  $("#summary").innerHTML = `
    <div class="cmdcell" ${cmd0 && cmd0.art ? `style="background-image:url('${esc(cmd0.art)}')"` : ""}>${deck.cmds.length ? ciStrip(s.ci) : ""}<div><div class="eyebrow">Comandante</div><div class="cmdname">${deck.cmds.length ? deck.cmds.map(nameBtn).join(" + ") : esc(cmdNames)}</div><div style="margin-top:4px">${deck.cmds.length ? pipsHTML(s.ci) : '<span class="muted small">Elige uno arriba para comprobar la identidad de color.</span>'}</div></div></div>
    <div><div class="eyebrow">Nota</div><div class="big grade">${s.grade}</div><div class="muted small">${s.level} · ${s.score}/100</div></div>
    <div><div class="eyebrow">Bracket estimado</div><div class="big">B${s.bracket}</div><div class="muted small">${Brk.BRK[s.bracket]} · ${s.gc.length} Game ${s.gc.length === 1 ? "Changer" : "Changers"}${s.fast ? ` (${s.fast} de maná rápido)` : ""}${s.twoCard ? ` · ${s.twoCard} ${s.twoCard === 1 ? "combo" : "combos"} de 2 cartas` : ""} · <a href="#" data-brkgo>¿por qué?</a></div></div>
    <div><div class="eyebrow">Cartas</div><div class="big mono ${s.total === 100 ? "" : "no"}">${s.total}</div><div class="muted small">${s.total === 100 ? "Mazo completo" : s.total < 100 ? `Faltan ${100 - s.total}` : `Sobran ${s.total - 100} · <a href="#" data-trimgo>ajustar</a>`}</div></div>
    <div><div class="eyebrow">Precio aprox.</div><div class="big mono">${money(s.price)}</div><div class="muted small">CMC medio ${s.avgCmc.toFixed(2)}</div></div>`;

  const groups = {};
  for (const e of deck.cards.values()) (groups[A.groupOf(e.c)] ||= []).push(e);
  const bad = new Set([...s.offColor, ...deck.illegal].map(c => c.name));
  let html = "";
  if (viewMode === "visual") {
    if (deck.cmds.length) html += `<div class="vgroup"><h4>Comandante</h4><div class="vgrid">${deck.cmds.map(c => vcard(c)).join("")}</div></div>`;
    for (const g of A.ORDER) { const arr = groups[g]; if (!arr) continue;
      arr.sort((a, b) => a.c.cmc - b.c.cmc || a.c.name.localeCompare(b.c.name));
      // Cada carta con su botón «×» para quitarla sin pasar a la vista de lista.
      html += `<div class="vgroup"><h4>${g} · ${arr.reduce((n, e) => n + e.q, 0)}</h4><div class="vgrid">${arr.map(e => `<div class="vwrap">${vcard(e.c, e.q > 1 ? `<span class="qb">${e.q}</span>` : "", bad.has(e.c.name) ? "bad" : "")}<button class="vx" data-rm="${esc(e.c.name)}" title="Quitar ${esc(e.c.name)}${e.q > 1 ? " (una copia)" : ""}" aria-label="Quitar ${esc(e.c.name)}">×</button></div>`).join("")}</div></div>`; }
  } else {
    html = '<div class="groups">';
    if (deck.cmds.length) html += `<div class="group"><h4><span>Comandante</span><span>${deck.cmds.length}</span></h4>${deck.cmds.map(c => rowHTML(c, 1, false, true)).join("")}</div>`;
    for (const g of A.ORDER) { const arr = groups[g]; if (!arr) continue;
      arr.sort((a, b) => a.c.cmc - b.c.cmc || a.c.name.localeCompare(b.c.name));
      html += `<div class="group"><h4><span>${g}</span><span>${arr.reduce((n, e) => n + e.q, 0)}</span></h4>${arr.map(e => rowHTML(e.c, e.q, bad.has(e.c.name))).join("")}</div>`; }
    html += "</div>";
  }
  $("#deckList").innerHTML = deck.cards.size || deck.cmds.length ? html : '<p class="muted">Pega una lista y pulsa «Analizar mazo».</p>';
  // Las imágenes del arte elegido llegan aparte (una petición por cada 75 cartas) y se repinta al llegar.
  const ps = deck.prints ? [...deck.prints.values()] : [];
  if (ps.some(p => !SF.printInfo(p))) SF.loadPrints(ps).then(got => { if (got) render(); }).catch(() => {});

  const max = Math.max(1, ...s.curve);
  $("#curve").innerHTML = s.curve.map((n, i) => `<div class="col"><span class="n">${n}</span><div class="bar" style="height:${n / max * 100}%"></div><span class="lb">${i === 7 ? "7+" : i}</span></div>`).join("");
  $("#curveNote").textContent = `${s.nonland} hechizos · ${s.lands} tierras · CMC medio ${s.avgCmc.toFixed(2)}`;

  $("#meters").innerHTML = A.TARGETS.map(t => {
    const v = s[t.k], scale = t.k === "lands" ? 45 : 16;
    const cls = t.hi ? (v >= t.lo && v <= t.hi ? "ok" : Math.abs(v - t.t) <= 5 ? "lo" : "no") : (v >= t.lo ? "ok" : v >= t.lo - 3 ? "lo" : "no");
    return `<div class="meter"><span>${t.label}${t.k === "interaction" ? ' <span class="muted" style="font-size:12px">+ counters</span>' : ""}</span><div class="track"><div class="fill ${cls}" style="width:${Math.min(100, v / scale * 100)}%"></div><div class="tgt" style="left:${t.t / scale * 100}%"></div></div><span class="v ${cls}">${v} / ${t.t}</span></div>`;
  }).join("") + `<div class="meter"><span>Tutores</span><div></div><span class="v">${s.tutors}</span></div>`;

  $("#types").innerHTML = A.ORDER.filter(g => s.types[g]).map(g => `<div><span>${g}</span><b>${s.types[g]}</b></div>`).join("");
  const pt = Object.values(s.pips).reduce((a, b) => a + b, 0) || 1;
  $("#colors").innerHTML = '<div class="eyebrow" style="margin-bottom:6px">Símbolos de maná en los costes</div>' +
    '<div style="display:flex;height:12px;border-radius:6px;overflow:hidden;border:1px solid var(--line)">' + Object.entries(s.pips).filter(([, v]) => v).map(([k2, v]) => `<div title="${k2}: ${v}" style="width:${v / pt * 100}%;background:var(--m${k2})"></div>`).join("") + "</div>" +
    '<div class="row small" style="margin-top:6px">' + Object.entries(s.pips).filter(([, v]) => v).map(([k2, v]) => `<span>${pipsHTML(k2)} <span class="mono">${v}</span></span>`).join("") + "</div>";

  const N = Math.max(1, s.total - deck.cmds.length), K = s.lands;
  const p2 = A.hyperAtLeast(N, K, 7, 2) - A.hyperAtLeast(N, K, 7, 5), p3 = A.hyperAtLeast(N, K, 7, 3);
  // Con menos de 8 cartas no se puede robar una mano de 7: en vez de «NaN %», se explica qué falta.
  if (N < 8) $("#handOdds").innerHTML = '<p class="muted small" style="margin:0">Añade cartas al mazo para ver las probabilidades de la mano inicial.</p>';
  else $("#handOdds").innerHTML = `<div class="kv"><div><span>Tierras esperadas</span><b>${(K / N * 7).toFixed(1)}</b></div><div><span>2 a 4 tierras</span><b>${Math.round(p2 * 100)} %</b></div><div><span>3 o más</span><b>${Math.round(p3 * 100)} %</b></div><div><span>Ramp en mano</span><b>${Math.round(A.hyperAtLeast(N, s.ramp, 7, 1) * 100)} %</b></div></div>`;

  const iss = [];
  if (!deck.cmds.length) iss.push("Sin comandante: no se puede comprobar la identidad de color.");
  if (s.total !== 100) iss.push(`El mazo tiene ${s.total} cartas; Commander pide exactamente 100.`);
  s.offColor.forEach(c => iss.push(`<span class="no">${esc(c.name)}</span> está fuera de la identidad de color.`));
  deck.illegal.forEach(c => iss.push(`<span class="no">${esc(c.name)}</span> ${isPreview(c) ? "aún no ha salido (preview)" : "está prohibida o no es legal en Commander"}.`));
  s.dupes.forEach(c => iss.push(`${esc(c.name)} aparece repetida; solo se permite una copia.`));
  if (deck.unknown.length) iss.push(`No encontradas en Scryfall (${deck.unknown.length}): ${deck.unknown.slice(0, 12).map(esc).join(", ")}${deck.unknown.length > 12 ? "…" : ""}. Revisa la ortografía y usa el nombre en inglés.`);
  A.TARGETS.forEach(t => { const v = s[t.k]; if (t.hi) { if (v < t.lo) iss.push(`Pocas tierras (${v}); lo normal son 35–38.`); else if (v > t.hi) iss.push(`Muchas tierras (${v}); podrías cambiar alguna por ramp.`); } else if (v < t.lo) iss.push(`${t.label}: ${v}, por debajo de ${t.t}.`); });
  if (s.avgCmc > 3.6) iss.push(`Curva alta (CMC medio ${s.avgCmc.toFixed(2)}); el mazo puede quedarse lento.`);
  if (s.twoCard) iss.push(`${s.twoCard === 1 ? "Hay un combo infinito" : `Hay ${s.twoCard} combos infinitos`} de dos cartas: solo se permiten desde el bracket 4 (mira «Combos»).`);
  $("#issues").innerHTML = iss.length ? iss.map(x => `<li>${x}</li>`).join("") : '<li class="ok">Sin problemas de legalidad ni de esqueleto.</li>';
  // El primer render aún no ha recuperado la lista del navegador.
  if (!restoring && (userDeck || s.total)) store.set("forja-deck", k);
  $("#example").hidden = !!s.total || !!$("#deckText").value.trim();
  $("#summary").hidden = $(".work").hidden = !s.total && !deck.unknown.length;
  renderSavedNote();
  lastStats = s; displayActive(); renderHome();
  renderNews(s.ci);
  renderCombos(k);
  renderTokens(k);
  renderColDeck();
}

/* ---------- fichas del mazo (Scryfall: qué fichas crea cada carta) ---------- */
let tokKey = "", tokData = null, tokTimer = null;
function renderTokens(k) {
  const el = $("#tokens"), cnt = $("#tokCount");
  if (!deck.cards.size && !deck.cmds.length) { tokKey = ""; tokData = null; el.innerHTML = '<p class="muted small" style="margin:0">Analiza un mazo para ver las fichas que crea.</p>'; cnt.textContent = ""; return; }
  if (k === tokKey) { if (tokData) paintTokens(); return; }
  tokKey = k; tokData = null; clearTimeout(tokTimer);
  el.innerHTML = thinking("Buscando las fichas en Scryfall…"); cnt.textContent = "";
  tokTimer = setTimeout(async () => {
    try {
      const data = await SF.tokensOf([...deck.cmds, ...[...deck.cards.values()].map(e => e.c)]);
      if (tokKey !== k) return;
      tokData = data; paintTokens();
    } catch (e) {
      if (tokKey === k) el.innerHTML = `<p class="no small" style="margin:0">No se pudieron buscar las fichas: ${esc(e.message || e)}</p>`;
    }
  }, 600);
}
function paintTokens() {
  const el = $("#tokens");
  $("#tokCount").textContent = tokData.length ? `${tokData.length} ${tokData.length === 1 ? "distinta" : "distintas"}` : "";
  if (!tokData.length) { el.innerHTML = '<p class="muted small" style="margin:0">Ninguna carta del mazo crea fichas.</p>'; return; }
  el.innerHTML = `<div class="tokgrid">${tokData.map((x, k) => `<button class="tokc" data-tokz="${k}" title="${esc(x.t.name)} · la crean: ${esc(x.by.join(", "))}">
      ${x.t.small ? `<img src="${esc(x.t.small)}" alt="${esc(x.t.name)}" loading="lazy">` : `<span class="noimg">${esc(x.t.name)}</span>`}
      <span class="tokn">${esc(x.t.name)}</span><span class="tokby">${esc(x.by.length === 1 ? x.by[0] : `${x.by.length} cartas`)}</span></button>`).join("")}</div>
    <p class="muted small" style="margin:8px 0 0">Las fichas (y emblemas) que crean las cartas de tu mazo, según Scryfall. Útil para tenerlas preparadas o imprimirlas. Pulsa una para verla.</p>`;
}
$("#tokens").addEventListener("click", e => {
  const b = e.target.closest("[data-tokz]"); if (!b || !tokData) return;
  const x = tokData[+b.dataset.tokz]; if (!x) return;
  openZoom(x.t, { token: true });
  const p = document.createElement("p"); p.className = "small"; p.style.margin = "0";
  p.innerHTML = `<b>La crean:</b> ${x.by.map(esc).join(", ")}`;
  zoom.querySelector(".oracle").after(p);
});
function rowHTML(c, q, bad, isCmd) {
  return `<div class="card${bad ? " bad" : ""}"><span class="q">${q}</span>${nameBtn(c)}<span>${tagsHTML(c)} ${manaHTML(c.cost)}</span>${isCmd ? "<span></span>" : `<button class="x" data-rm="${esc(c.name)}" aria-label="Quitar ${esc(c.name)}">×</button>`}</div>`;
}
$("#deckList").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  const c = SF.cached(b.dataset.rm); if (c) { removeFromDeck(c); syncText(); render(); if (viewMode === "visual") toast(`${c.name} quitada`); }
});
document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => {
  viewMode = b.dataset.mode; store.set("forja-view", viewMode);
  document.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  render();
}));
document.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.mode === viewMode)));

function renderColDeck() { colDeckHTML(deck); }

/* ---------- combos (Commander Spellbook) ---------- */
let comboKey = "", comboData = null, comboTimer = null;
// Estadísticas del mazo abierto, con sus combos si ya se han encontrado (cuentan para el bracket).
const deckStats = () => A.analyze(deck, { combos: comboKey === A.deckToText(deck) ? comboData : null });
function renderCombos(k) {
  const el = $("#combos");
  if (!deck.cards.size) { comboKey = ""; comboData = null; el.innerHTML = '<p class="muted small" style="margin:0">Analiza un mazo para buscar sus combos.</p>'; return; }
  if (k === comboKey) { if (comboData) paintCombos(comboData); return; }
  comboKey = k; comboData = null; clearTimeout(comboTimer);
  el.innerHTML = thinking("Buscando combos en Commander Spellbook…");
  // Espera un poco: si estás añadiendo o quitando cartas seguidas, solo se consulta al final.
  comboTimer = setTimeout(async () => {
    try {
      const data = await Combos.findCombos(deck);
      if (comboKey !== k) return;
      comboData = data; render();
    } catch (e) {
      if (comboKey === k) el.innerHTML = `<p class="no small" style="margin:0">No se pudieron buscar los combos: ${esc(e.message || e)}</p><button class="btn sm" id="comboRetry" style="margin-top:8px">Reintentar</button>`;
    }
  }, 900);
}
const tagHTML = v => { const t = Combos.TAGS[v.tag]; return t ? `<span class="verdict ${t[1]}" title="Etiqueta de Commander Spellbook">${t[0]}</span>` : ""; };
function comboHTML(v, missing) {
  const imgs = v.cards.map(c => `<img src="${esc((SF.cached(c.name) || {}).small || c.img)}" alt="" loading="lazy" class="${missing && SF.norm(missing.name) === SF.norm(c.name) ? "miss" : ""}">`).join("");
  const names = v.cards.map(c => missing && SF.norm(missing.name) === SF.norm(c.name) ? `<b class="lo">${esc(c.name)}</b>` : (SF.cached(c.name) ? nameBtn(SF.cached(c.name)) : esc(c.name))).join(" + ");
  return `<details class="combo"><summary><span class="cimgs">${imgs}</span><span class="cbody"><span class="cnames">${names}</span>
      <span class="small muted">${v.produces.slice(0, 3).map(esc).join(" · ")}${v.produces.length > 3 ? " · …" : ""}</span>
      <span class="row" style="gap:6px">${tagHTML(v)}${Brk.isTwoCard(v) ? '<span class="tag gc">2 cartas</span>' : ""}${missing ? `<button class="btn sm" data-cadd="${esc(missing.name)}">Añadir ${esc(missing.name)}</button>` : ""}</span></span></summary>
    <div class="cdesc">${v.prereq ? `<p class="muted small">${esc(v.prereq)}</p>` : ""}<ol>${v.description.split(/\n+/).filter(Boolean).map(l => `<li>${esc(l)}</li>`).join("")}</ol>
      <a class="small" href="${esc(Combos.comboURL(v))}" target="_blank" rel="noopener">Ver en Commander Spellbook</a></div></details>`;
}
let comboAlmostShown = 8;
function paintCombos(d) {
  const el = $("#combos"), two = d.included.filter(Brk.isTwoCard).length;
  el.innerHTML = `<p class="small" style="margin:0 0 8px"><b>${d.included.length}</b> ${d.included.length === 1 ? "combo completo" : "combos completos"} · <b>${d.almost.length}</b> a una carta${two ? ` · <span class="lo">${two} infinito${two === 1 ? "" : "s"} de 2 cartas</span>` : ""}</p>`
    + (d.included.length ? d.included.map(v => comboHTML(v)).join("") : '<p class="muted small" style="margin:0">El mazo no tiene ningún combo conocido completo.</p>')
    + (d.almost.length ? `<div class="eyebrow" style="margin:14px 0 4px">Te falta una carta</div>${d.almost.slice(0, comboAlmostShown).map(v => comboHTML(v, v.missing[0])).join("")}`
      + (d.almost.length > comboAlmostShown ? `<button class="btn sm" id="comboMore" style="margin-top:8px">Ver más (${d.almost.length - comboAlmostShown})</button>` : "") : "");
}
$("#combos").addEventListener("click", async e => {
  if (e.target.closest("#comboRetry")) { comboKey = ""; render(); return; }
  if (e.target.closest("#comboMore")) { comboAlmostShown += 12; if (comboData) paintCombos(comboData); return; }
  const b = e.target.closest("[data-cadd]"); if (!b) return;
  e.preventDefault(); b.disabled = true;
  await SF.collection([b.dataset.cadd]).catch(() => {});
  const c = SF.cached(b.dataset.cadd), ci = A.ciUnion(deck.cmds);
  if (!c) { toast("No se encontró la carta en Scryfall"); b.disabled = false; return; }
  if (!c.legal || (deck.cmds.length && !A.subsetCI(c.ci, ci))) { toast(`${c.name} no es legal o no entra en tus colores`); return; }
  addToDeck(c); syncText(); render(); toast(c.name + " añadida");
});

/* ---------- novedades ---------- */
// Cartas de los últimos 5 meses en los colores del mazo, con las que encajan con el comandante primero:
// sinergia en EDHREC o su tema (tipo de criatura, fichas, contadores…) en el texto de la carta.
let newsKey = null;
const themedNews = new Map();
// Si el comandante es de una tribu (vampiros, elfos…), manda la tribu; los temas genéricos (fichas, contadores…)
// solo cuentan cuando no tiene tribu, para no llenar la lista de cartas que solo crean una ficha.
function newsReason(c, edh, tribal, themes) {
  const e = A.edhOf(edh, c);
  if (e && e.synergy >= 0.1) return `Sinergia +${pctTxt(e.synergy)}`;
  const hay = SF.norm(c.name + " " + c.type + " " + c.sub + " " + c.text);
  const w = tribal.length ? tribal.find(x => hay.includes(x)) : themes.find(x => hay.includes(x));
  return w ? `Tema «${w}»` : "";
}
async function renderNews(ci) {
  if (!deck.cmds.length) { newsKey = null; $("#news").innerHTML = '<p class="muted small">Elige un comandante para ver las cartas nuevas que encajan con él.</p>'; $("#newsLink").hidden = true; return; }
  const key = ci + "|" + deck.cmds.map(c => c.name).join("|");
  if (newsKey === key) { paintNewsButtons(); return; }
  newsKey = key;
  const since = SF.isoDaysAgo(150), q = `${SF.ciQuery(ci)} date>=${since} -t:basic game:paper not:reprint`;
  const words = A.synergyWords(deck.cmds).filter(w => /^[a-z]+$/.test(w)).slice(0, 5);
  $("#newsLink").href = SF.searchURL(words.length ? `${q} (${words.map(w => `t:${w} or o:${w}`).join(" or ")})` : q); $("#newsLink").hidden = false;
  $("#news").innerHTML = thinking("Buscando novedades para tu comandante…");
  // Novedades (no reimpresiones) en sus colores + novedades de su tema; EDHREC dice cuáles ya se juegan con él.
  const tq = words.length ? `${q} (${words.map(w => `t:${w} or o:${w}`).join(" or ")})` : "";
  if (tq && !themedNews.has(tq)) themedNews.set(tq, SF.search(tq, { order: "released", dir: "desc", pages: 1 }).catch(() => []));
  const [base, themed, edh] = await Promise.all([SF.newsFor(ci), tq ? themedNews.get(tq) : [], edhFor(deck.cmds)]);
  if (newsKey !== key) return;
  const cmdKeys = new Set(deck.cmds.map(A.key)), seen = new Set();
  const all = [...themed, ...base].filter(c => { const k = A.key(c); if (seen.has(k) || cmdKeys.has(k) || !A.subsetCI(c.ci, ci)) return false; seen.add(k); return true; });
  const tribal = A.themeWords(deck.cmds, "").filter(w => /^[a-z]+$/.test(w)), themes = words.filter(w => !tribal.includes(w));
  const em = edhMap(edh), items = all.map(c => ({ c, why: newsReason(c, em, tribal, themes) }));
  const fit = items.filter(x => x.why).sort((a, b) => A.fitScore(a.c, { edh: em, words: tribal.length ? tribal : themes }) - A.fitScore(b.c, { edh: em, words: tribal.length ? tribal : themes }));
  const rest = items.filter(x => !x.why).sort((a, b) => (b.c.released || "").localeCompare(a.c.released || ""));
  const list = [...fit, ...rest].slice(0, 18);
  $("#news").innerHTML = list.length ? list.map(({ c, why }) => `<div class="gc-item">${vcard(c)}
      <div class="meta"><span>${isPreview(c) ? '<span class="tag new">Preview</span>' : esc(c.released)}</span><button class="btn sm" data-addnews="${esc(c.name)}" ${deck.cards.has(A.key(c)) ? "disabled" : ""}>Añadir</button></div>
      ${why ? `<span class="tag syn newswhy" title="Por qué encaja con tu comandante">${esc(why)}</span>` : ""}</div>`).join("")
    : '<p class="muted small">No hay cartas nuevas en estos colores en los últimos meses.</p>';
  $("#newsNote").textContent = fit.length
    ? `${fit.length} ${fit.length === 1 ? "encaja" : "encajan"} con ${deck.cmds.map(c => c.name.split(",")[0]).join(" y ")} (primero las de más sinergia); después, el resto de novedades en tus colores.`
    : "Ninguna novedad encaja claramente con tu comandante; estas son las más recientes en tus colores.";
}
// Si añades o quitas cartas, solo se actualizan los botones (sin volver a buscar).
function paintNewsButtons() {
  document.querySelectorAll("#news [data-addnews]").forEach(b => { const c = SF.cached(b.dataset.addnews); b.disabled = !!c && deck.cards.has(A.key(c)); });
}
$("#news").addEventListener("click", e => {
  const b = e.target.closest("[data-addnews]"); if (!b) return;
  const c = SF.cached(b.dataset.addnews); if (!c) return;
  addToDeck(c); syncText(); render(); b.disabled = true; toast(c.name + " añadida");
});
async function newsBrief(ci) {
  const list = (await SF.newsFor(ci).catch(() => [])).filter(c => c.legal).slice(0, 30);
  if (!list.length) return "";
  return "\nCartas recientes dentro de esta identidad de color (pueden ser posteriores a tus conocimientos; considéralas si encajan):\n" +
    list.map(c => `- ${c.name} (${c.cost || "sin coste"}, ${c.type}${c.sub ? " — " + c.sub : ""}): ${c.text.replace(/\n/g, " ").slice(0, 220)}`).join("\n");
}

/* ---------- acciones de la pestaña Analizar ---------- */
// Si en el cuadro de la lista hay un enlace de Archidekt, trae el mazo; si es de Moxfield, explica cómo copiarlo.
// Devuelve { text, name } listo para leer, o null si no se puede (y deja el aviso en `st`).
async function resolveLink(text, st) {
  const link = Ex.deckLink(text);
  if (!link) return { text, name: "" };
  if (link.site === "moxfield") { st.innerHTML = `<span class="lo">${esc(Ex.MOXFIELD_HELP)}</span>`; return null; }
  st.innerHTML = '<span class="spin"></span><span>Importando el mazo de Archidekt…</span>';
  try { return await Ex.fromArchidekt(link.id); }
  catch (e) { st.innerHTML = `<span class="no">${esc(e.message || e)}</span>`; return null; }
}
$("#jumpOptimize").onclick = () => {
  $("#aiPanel").focus({ preventScroll: true });
  $("#aiPanel").scrollIntoView();
};
$("#editInput").onclick = () => { $("#deckText").focus(); $("#deckText").scrollIntoView({block:"center"}); };
function focusAnalysis() {
  if ($("#view-analizar").hidden || $("#summary").hidden) return;
  $("#summary").focus({preventScroll:true});
  $("#summary").scrollIntoView({block:"start"});
}
$("#btnAnalyze").onclick = async () => {
  const got = await resolveLink($("#deckText").value, $("#loadStatus"));
  if (!got) return;
  if (got.name) { $("#deckText").value = got.text; $("#cmd1").value = ""; $("#cmd2").value = ""; toast(`Importado de Archidekt: ${got.name}`); }
  const ov = [$("#cmd1").value, $("#cmd2").value].map(v => v.trim()).filter(Boolean);
  if (!await loadFromText(got.text || $("#deckText").value, ov)) return;
  if (got.name) syncText(); // el cuadro muestra el mazo importado
  setCmdInputs(); render(); $("#aiOut").innerHTML = "";
  focusAnalysis();
};
$("#exportFmt").value = store.get("forja-export") || "moxfield";
$("#exportFmt").onchange = e => store.set("forja-export", e.target.value);
$("#btnCopy").onclick = async () => {
  const fmt = $("#exportFmt").value, t = Ex.exportText(deck, fmt);
  if (fmt !== "moxfield") { try { await navigator.clipboard.writeText(t); toast(`Lista copiada (${Ex.FORMATS[fmt]})`); } catch { toast("No se pudo copiar"); } return; }
  try { await navigator.clipboard.writeText(t); toast("Lista copiada"); }
  catch { const ta = $("#deckText"); ta.value = t; ta.focus(); ta.select(); toast("Selecciona y copia el texto"); }
};
$("#btnEditGuided").onclick = () => {
  if (!deck.cmds.length) { toast("Elige un comandante y pulsa «Analizar mazo» primero"); return; }
  editInGuided(deck.cmds, deck.cards, savedDeck() ? deckId : null);
};

/* ---------- Mis mazos ---------- */
let deckId = store.get("forja-deck-id") || null;
const sameCmds = (d, cmds) => d && d.cmds.join("|") === cmds.map(c => c.name).join("|");
// El mazo de Analizar está «guardado» si viene de Mis mazos y sigue teniendo el mismo comandante.
const savedDeck = () => { const d = deckId && Decks.get(deckId); return sameCmds(d, deck.cmds) ? d : null; };
function setDeckId(id) { deckId = id || null; store.set("forja-deck-id", deckId || ""); renderSavedNote(); }
function renderSavedNote() {
  const d = savedDeck(), p = $("#deckSaved");
  p.hidden = !d; if (d) p.innerHTML = `Guardado en Mis mazos como «${esc(d.name)}». Pulsa «Guardar cambios» para actualizarlo.${d.guide ? ' <button class="linkbtn" id="seeGuide">Ver su guía</button>' : ""}`;
  if (d && d.guide) $("#seeGuide").onclick = () => openGuide(d.id);
  $("#btnSaveDeck").textContent = d ? "Guardar cambios" : "Guardar en Mis mazos";
}
// Guarda (o actualiza, si ya existe con el mismo comandante) y devuelve el id, o null si se cancela.
// Nota de la próxima versión que se guarde (p. ej. «Sugerencias de Pablo»), para el historial.
let pendingNote = "";
async function saveDeckFlow(cmds, cards, id, prints = null) {
  if (!cmds.length) { toast("Elige un comandante antes de guardar"); return null; }
  let d = id ? Decks.get(id) : null;
  if (!sameCmds(d, cmds)) d = null; // otro comandante: es otro mazo
  const name = d ? d.name : await askName("Guardar en Mis mazos", cmds.map(c => c.name).join(" + "));
  if (name === null) return null;
  const nid = Decks.upsert({ id: d && d.id, name, cmds, cards, prints, note: pendingNote });
  if (nid) pendingNote = "";
  if (!nid) { toast("El navegador no deja guardar (¿ventana privada o sin espacio?)"); return null; }
  toast(d ? `«${d.name}» actualizado` : "Guardado en Mis mazos");
  renderDecks();
  return nid;
}
$("#btnSaveDeck").onclick = async () => { const id = await saveDeckFlow(deck.cmds, deck.cards, deckId, deck.prints); if (id) setDeckId(id); };

// Precio guardado en la galería: los mazos antiguos solo tienen `price` (en dólares).
const deckPrice = s => { const v = currency() === "eur" ? s.eur : (s.usd ?? s.price); return v == null ? "?" : money(v); };
const ago = t => {
  const m = (Date.now() - t) / 6e4;
  if (m < 1) return "ahora mismo"; if (m < 60) return `hace ${Math.round(m)} min`;
  const h = m / 60; if (h < 24) return `hace ${Math.round(h)} h`;
  const dd = h / 24; if (dd < 7) return `hace ${Math.round(dd)} ${Math.round(dd) === 1 ? "día" : "días"}`;
  return "el " + new Date(t).toLocaleDateString("es-ES");
};
/* Piezas comunes de las tarjetas de mazo (Mis mazos, Comunidad e Inicio) */
// Franja con la identidad de color del mazo: lo primero que se reconoce de un mazo de Commander.
const CI_VAR = { W: "var(--mW)", U: "var(--mU)", B: "var(--mB)", R: "var(--mR)", G: "var(--mG)" };
function ciStrip(ci) {
  const cs = [...(ci || "")].filter(c => CI_VAR[c]);
  const stops = cs.length ? cs.map((c, i) => `${CI_VAR[c]} ${(i / cs.length * 100).toFixed(1)}% ${((i + 1) / cs.length * 100).toFixed(1)}%`).join(",") : "var(--mC) 0 100%";
  return `<span class="cistrip" style="background:linear-gradient(90deg,${stops})" aria-hidden="true"></span>`;
}
// Las cifras de un mazo, siempre en el mismo orden y con su nombre, para comparar tarjetas de un vistazo.
const dstat = (label, value, cls = "") => `<div class="dstat${cls ? " " + cls : ""}"><dt>${label}</dt><dd>${value}</dd></div>`;
// El bracket no se lee de lo guardado: brkcache.js lo calcula con las reglas actuales.
function deckStatsHTML(d, s = d.stats || {}, price = deckPrice(s)) {
  return `<dl class="dstats">${dstat("Cartas", `${s.total ?? "?"}<small>/100</small>`, s.total === 100 ? "" : "lo")}${dstat("Bracket", BrkCache.brkHTML(d))}${dstat("Nota", s.grade ? esc(s.grade) : "–", "grade")}${dstat("Precio", price)}</dl>`;
}
const deckHead = (name, cmds, s) => `<div class="dhead"${s.art ? ` style="background-image:url('${esc(s.art)}')"` : ""}>${ciStrip(s.ci)}<div><div class="dname">${esc(name)}</div><div class="small dcmd">${esc(cmds.join(" + ")) || "Sin comandante"}</div></div>${pipsHTML(s.ci || "")}</div>`;
const decksEmpty = () => `<div class="empty"><svg class="ico" aria-hidden="true"><use href="#i-decks"/></svg><div><b>Aún no tienes mazos guardados</b><p>Crea uno desde un comandante o guarda una lista que ya tengas. Desde Analizar también puedes pulsar «Guardar en Mis mazos».</p></div></div>`;
function emptyAction(b) {
  if (b.dataset.dempty === "new") $("#decksNew").click();
  else { if (location.hash !== "#mazos") location.hash = "mazos"; $("#decksPasteBtn").click(); }
}

function renderDecks() {
  const el = $("#decksList"), all = Decks.list(), f = SF.norm($("#decksFilter").value || "");
  $("#decksFilter").hidden = $("#decksExport").hidden = $("#mineHero .gstats").hidden = !all.length;
  $("#libraryDecks").textContent = all.length;
  $("#libraryFull").textContent = all.filter(d => d.stats?.total === 100).length;
  if (!all.length) { el.innerHTML = decksEmpty(); return; }
  const list = f ? all.filter(d => SF.norm(d.name + " " + d.cmds.join(" ")).includes(f)) : all;
  const sugg = Cloud.state().suggestions || [], pub = Cloud.state().published || new Set();
  el.innerHTML = list.map(d => {
    const s = d.stats || {}, miss = deckMissingCount(d.text), nNew = sugg.filter(x => x.deck_id === d.id && x.status === "new").length, nAll = sugg.filter(x => x.deck_id === d.id).length;
    return `<article class="deckcard" data-deck="${esc(d.id)}">
      ${deckHead(d.name, d.cmds, s)}
      <div class="dbody">
        ${deckStatsHTML(d)}
        <div class="dmeta small muted"><span>Actualizado ${ago(d.updated)}</span>${miss === null ? "" : `<span class="${miss ? "lo" : "ok"}">${miss ? `Te faltan ${miss}` : "Lo tienes todo"}</span>`}${pub.has(d.id) ? '<span class="ok">✓ En la comunidad</span>' : ""}</div>
        ${nAll ? `<button class="btn sm dsugg${nNew ? " new" : ""}" data-dact="sugg">${nNew ? `${nNew} ${nNew === 1 ? "sugerencia nueva" : "sugerencias nuevas"}` : `${nAll} ${nAll === 1 ? "sugerencia" : "sugerencias"}`}</button>` : ""}
        <div class="row dmain"><button class="btn sm primary" data-dact="open">Abrir</button><button class="btn sm" data-dact="guided">Editar paso a paso</button>
          <details class="dmore"><summary class="btn sm" aria-label="Más acciones para ${esc(d.name)}">Más <span aria-hidden="true">▾</span></summary>
            <div class="hmenu dmenu">
              <button type="button" class="amitem" data-dact="share">Compartir enlace</button>
              ${pub.has(d.id) ? '<button type="button" class="amitem" data-dact="pub" title="Está en la comunidad. Pulsa para quitarlo">Quitar de la comunidad</button>' : '<button type="button" class="amitem" data-dact="pub" title="Publícalo para que otros jugadores lo vean y te sugieran cambios">Publicar en la comunidad</button>'}
              <hr>
              <button type="button" class="amitem" data-dact="copy">Copiar lista</button>
              <button type="button" class="amitem" data-dact="rename">Renombrar</button>
              <button type="button" class="amitem" data-dact="dup">Duplicar</button>
              ${d.guide ? '<button type="button" class="amitem" data-dact="guide">Ver la guía</button>' : ""}
              ${(d.history || []).length ? `<button type="button" class="amitem" data-dact="hist">Historial (${d.history.length})</button>` : ""}
              <hr>
              <button type="button" class="amitem danger" data-dact="del">Borrar</button>
            </div></details></div>
      </div></article>`;
  }).join("") || '<div class="empty"><div><b>Ningún mazo coincide con la búsqueda</b><p>Prueba con otro nombre o con el de su comandante.</p></div></div>';
}
// Los menús «Más» de las tarjetas: uno abierto a la vez, y se cierran al elegir, al pulsar fuera o con Esc.
document.addEventListener("click", e => {
  document.querySelectorAll("details.dmore[open]").forEach(dt => { if (!dt.contains(e.target) || e.target.closest(".dmenu [data-dact]")) dt.open = false; });
});
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll("details.dmore[open]").forEach(dt => { dt.open = false; dt.querySelector("summary").focus(); }); });
// Abrir un mazo guardado en Analizar o en Paso a paso (desde Mis mazos o desde Inicio).
async function openSavedDeck(id, act) {
  const d = Decks.get(id); if (!d) return;
  $("#deckText").value = d.text; $("#cmd1").value = ""; $("#cmd2").value = "";
  if (act === "open") location.hash = "analizar";
  if (!await loadFromText(d.text)) { location.hash = "analizar"; return; }
  setDeckId(id); setCmdInputs(); render(); $("#aiOut").innerHTML = "";
  if (act === "open") focusAnalysis();
  if (act === "guided") { if (deck.cmds.length) editInGuided(deck.cmds, deck.cards, id); else { location.hash = "analizar"; toast("No se encontró el comandante de este mazo"); } }
}
$("#decksFilter").addEventListener("input", renderDecks);
$("#decksList").addEventListener("click", async e => {
  const eb = e.target.closest("[data-dempty]"); if (eb) { emptyAction(eb); return; }
  const b = e.target.closest("[data-dact]"); if (!b) return;
  const id = b.closest("[data-deck]").dataset.deck, d = Decks.get(id); if (!d) return;
  const act = b.dataset.dact;
  if (act === "open" || act === "guided") {
    await openSavedDeck(id, act);
  } else if (act === "copy") {
    navigator.clipboard.writeText(d.text).then(() => toast("Lista copiada"), () => toast("No se pudo copiar"));
  } else if (act === "share") {
    shareDeck(d);
  } else if (act === "pub") {
    publishDeck(d);
  } else if (act === "sugg") {
    openSuggestions(d);
  } else if (act === "rename") {
    const name = await askName("Renombrar mazo", d.name);
    if (name) { Decks.rename(id, name); renderDecks(); renderSavedNote(); }
  } else if (act === "guide") {
    openGuide(d.id);
  } else if (act === "hist") {
    openHistory(d.id);
  } else if (act === "dup") {
    if (Decks.duplicate(id)) { renderDecks(); toast("Mazo duplicado"); } else toast("El navegador no deja guardar más");
  } else if (act === "del") {
    if (!confirm(`¿Borrar «${d.name}» de Mis mazos? No se puede deshacer.`)) return;
    Decks.remove(id); if (deckId === id) setDeckId(null); renderDecks(); toast("Mazo borrado");
  }
});
/* ---------- comunidad ---------- */
async function publishDeck(d) {
  const st = $("#decksStatus"), cs = Cloud.state();
  if (!cs.configured) { st.innerHTML = '<span class="lo">Para publicar hace falta la nube (mira el README).</span>'; return; }
  if (!cs.user) { st.innerHTML = '<span class="lo">Para publicar un mazo en la comunidad, entra primero con tu cuenta en la caja de arriba.</span>'; $("#cloudBox").scrollIntoView({ block: "nearest" }); return; }
  if (cs.published.has(d.id)) {
    if (!confirm(`¿Quitar «${d.name}» de la comunidad? Las sugerencias que ya tengas se quedan.`)) return;
    try { await Cloud.unpublish(d.id); toast("Quitado de la comunidad"); st.innerHTML = ""; }
    catch (e) { st.innerHTML = `<span class="no">No se pudo quitar: ${esc(e.message || e)}</span>`; }
    renderDecks(); return;
  }
  const author = await askName(`Publicar «${d.name}» en la comunidad`, store.get("forja-autor") || Cloud.defaultAuthor(), "Tu nombre en la comunidad (lo verán los demás)");
  if (author === null) return;
  if (!author) { toast("Escribe un nombre para publicar"); return; }
  store.set("forja-autor", author);
  st.innerHTML = '<span class="spin"></span><span>Publicando…</span>';
  try {
    await Cloud.publish(d.id, author);
    st.innerHTML = `<span class="ok">«${esc(d.name)}» ya está en la <a href="#comunidad">comunidad</a>. Las sugerencias que te manden te llegarán aquí, en su tarjeta.</span>`;
  } catch (e) { st.innerHTML = `<span class="no">No se pudo publicar: ${esc(e.message || e)}</span>`; }
  renderDecks();
}

const comm = { q: "", offset: 0, items: [], seq: 0, done: true, timer: null };
async function loadCommunity(reset) {
  const st = $("#commStatus"), my = ++comm.seq;
  if (reset) { comm.offset = 0; comm.items = []; comm.done = true; $("#commList").innerHTML = ""; $("#commMore").hidden = true; }
  if (!Cloud.configured()) { st.innerHTML = '<span class="lo">La comunidad necesita la nube (mira el README).</span>'; return; }
  st.innerHTML = '<span class="spin"></span><span>Cargando la comunidad…</span>';
  try {
    const rows = await Cloud.communityDecks(comm.q, comm.offset, 30);
    if (my !== comm.seq) return;
    comm.items.push(...rows); comm.offset += rows.length; comm.done = rows.length < 30;
    st.innerHTML = ""; renderCommunity();
  } catch (e) { if (my === comm.seq) st.innerHTML = `<span class="no">No se pudo cargar la comunidad: ${esc(e.message || e)}</span>`; }
}
function renderCommunity() {
  $("#commList").innerHTML = comm.items.map(d => {
    const s = d.stats || {}, n = +d.suggestions || 0, when = d.published_at ? ago(Date.parse(d.published_at)) : ago(+d.updated);
    return `<article class="deckcard">
      ${deckHead(d.name, d.cmds || [], s)}
      <div class="dbody">
        ${deckStatsHTML(d)}
        <div class="small muted">Por <b>${esc(d.author || "Anónimo")}</b>${d.mine ? ' <span class="tag gc">Tuyo</span>' : ""} · publicado ${when}${n ? ` · ${n} ${n === 1 ? "sugerencia" : "sugerencias"}` : ""}</div>
        <div class="row"><a class="btn sm primary" href="#compartido/${esc(d.share_id)}" style="text-decoration:none">${d.mine ? "Ver" : "Ver y sugerir"}</a><button class="btn sm" data-cact="copy" data-share="${esc(d.share_id)}">Guardar una copia</button></div>
      </div></article>`;
  }).join("") || (comm.q ? '<div class="empty"><div><b>Ningún mazo coincide con la búsqueda</b><p>Prueba con otro nombre, comandante o autor.</p></div></div>'
    : '<div class="empty"><svg class="ico" aria-hidden="true"><use href="#i-decks"/></svg><div><b>Todavía no hay mazos publicados</b><p>Publica uno de los tuyos desde «Mis mazos»: en su tarjeta, «Más» → «Publicar en la comunidad».</p></div></div>');
  $("#commMore").hidden = comm.done;
}
$("#commFilter").addEventListener("input", () => {
  clearTimeout(comm.timer);
  comm.timer = setTimeout(() => { comm.q = $("#commFilter").value.trim(); loadCommunity(true); }, 350);
});
$("#commReload").onclick = () => loadCommunity(true);
$("#commMore").onclick = () => loadCommunity(false);
$("#commList").addEventListener("click", async e => {
  const b = e.target.closest('[data-cact="copy"]'); if (!b) return;
  b.disabled = true; const label = b.textContent; b.textContent = "Guardando…";
  try {
    const d = await Cloud.sharedDeck(b.dataset.share);
    if (!d) throw new Error("Este mazo ya no está publicado");
    const built = await buildDeck(d.text);
    if (!Decks.upsert({ name: `${d.name}${d.author ? ` (de ${d.author})` : ""}`, cmds: built.cmds, cards: built.cards, prints: built.prints })) throw new Error("el navegador no deja guardar");
    b.textContent = "Guardada en Mis mazos"; toast("Copia guardada en Mis mazos");
  } catch (err) { b.disabled = false; b.textContent = label; toast("No se pudo guardar: " + (err.message || err)); }
});
function setMazosTab(sub) {
  const isComm = sub === "comm";
  $("#mineHero").hidden = isComm; $("#mineBox").hidden = isComm;
  $("#commHero").hidden = !isComm; $("#commBox").hidden = !isComm;
  document.querySelectorAll("[data-mtab]").forEach(a => a.setAttribute("aria-selected", String((a.dataset.mtab === "comm") === isComm)));
  if (isComm) loadCommunity(true); else renderDecks();
}

/* ---------- compartir y sugerencias de amigos ---------- */
async function shareDeck(d) {
  const st = $("#decksStatus");
  if (!Cloud.state().configured) { st.innerHTML = '<span class="lo">Para compartir hace falta la nube (mira el README).</span>'; return; }
  if (!Cloud.state().user) { st.innerHTML = '<span class="lo">Para compartir un mazo, entra primero con tu cuenta en la caja de arriba.</span>'; $("#cloudBox").scrollIntoView({ block: "nearest" }); return; }
  st.innerHTML = '<span class="spin"></span><span>Preparando el enlace…</span>';
  try {
    const url = await Cloud.shareLink(d.id);
    st.innerHTML = `<div class="sharebox"><div><b>Enlace para compartir «${esc(d.name)}»</b><p class="muted small">Quien lo abra verá el mazo y podrá sugerirte cartas para quitar y añadir, sin necesidad de cuenta.</p></div>
      <div class="row"><input type="text" readonly value="${esc(url)}" id="shareUrl" aria-label="Enlace para compartir"><button class="btn sm primary" data-share="copy">Copiar</button><button class="btn sm" data-share="off" data-id="${esc(d.id)}">Dejar de compartir</button></div></div>`;
    navigator.clipboard.writeText(url).then(() => toast("Enlace copiado"), () => {});
  } catch (e) { st.innerHTML = `<span class="no">No se pudo crear el enlace: ${esc(e.message || e)}</span>`; }
}
$("#decksStatus").addEventListener("click", async e => {
  const b = e.target.closest("[data-share]"); if (!b) return;
  if (b.dataset.share === "copy") { const u = $("#shareUrl"); u.select(); navigator.clipboard.writeText(u.value).then(() => toast("Enlace copiado"), () => toast("Selecciónalo y cópialo")); }
  else if (b.dataset.share === "off" && confirm("¿Dejar de compartir este mazo? El enlace dejará de funcionar (las sugerencias que ya tengas se quedan).")) {
    try { await Cloud.unshare(b.dataset.id); $("#decksStatus").innerHTML = '<span class="ok">Ya no se comparte. Si lo vuelves a compartir, tendrá un enlace nuevo.</span>'; }
    catch (err) { toast("No se pudo: " + (err.message || err)); }
  }
});

/* ---------- historial de versiones ---------- */
const histDlg = $("#histDlg");
const vdate = t => new Date(t).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
function openHistory(id) {
  const d = Decks.get(id); if (!d) return;
  const versions = [{ at: d.updated, name: d.name, text: d.text, stats: d.stats || {}, note: d.note || "", current: true }, ...(d.history || [])];
  const chips = (arr, cls) => arr.map(x => `<span class="hchip ${cls}">${cls === "add" ? "+" : "−"}${x.q > 1 ? x.q + " " : ""}${esc(x.name)}</span>`).join("");
  $("#histBody").innerHTML = `<div class="row between"><h3 style="margin:0">Historial de «${esc(d.name)}»</h3><button class="btn sm" data-hclose>Cerrar</button></div>
    <p class="muted small" style="margin:0">Cada vez que guardas el mazo con cambios en la lista se guarda la versión anterior (las últimas 20). Restaurar una versión no borra la actual: pasa al historial.</p>
    ${versions.map((v, i) => {
      const older = versions[i + 1], df = older ? Decks.diff(older.text, v.text) : null, s = v.stats || {};
      return `<div class="hver${v.current ? " cur" : ""}">
        <div class="row between"><div><b>${v.current ? "Versión actual" : "Versión del " + vdate(v.at)}</b>${v.current ? `<span class="muted small"> · guardada el ${vdate(v.at)}</span>` : ""}${v.note ? `<div class="muted small">${esc(v.note)}</div>` : ""}</div>
          <span class="mono small muted">${s.total ?? "?"}/100${BrkCache.peek(v) ? ` · B${BrkCache.peek(v)}` : ""}</span></div>
        ${df ? (df.added.length || df.removed.length ? `<div class="hdiff">${chips(df.removed, "rem")}${chips(df.added, "add")}</div><div class="muted small">Respecto a la versión anterior: ${df.removed.length} fuera, ${df.added.length} dentro.</div>` : '<div class="muted small">Misma lista que la versión anterior (solo cambió el nombre).</div>') : '<div class="muted small">La primera versión guardada.</div>'}
        ${v.current ? "" : `<div class="row"><button class="btn sm" data-hcmp="${i - 1}">Comparar con la actual</button><button class="btn sm primary" data-hrestore="${i - 1}">Restaurar esta versión</button></div>`}
      </div>`;
    }).join("")}`;
  histDlg.dataset.deck = id;
  histDlg.showModal();
}
histDlg.addEventListener("click", e => {
  if (e.target === histDlg || e.target.closest("[data-hclose]")) { histDlg.close(); return; }
  const id = histDlg.dataset.deck, d = Decks.get(id); if (!d) return;
  const cmp = e.target.closest("[data-hcmp]"), rs = e.target.closest("[data-hrestore]");
  if (cmp) {
    const v = d.history[+cmp.dataset.hcmp]; if (!v) return;
    histDlg.close(); compareTexts(v.text, d.text, `${d.name} · ${new Date(v.at).toLocaleDateString("es-ES")}`, `${d.name} · actual`);
  } else if (rs) {
    const v = d.history[+rs.dataset.hrestore]; if (!v) return;
    if (!confirm(`¿Volver a la versión del ${vdate(v.at)}? La versión actual se guarda en el historial, así que podrás deshacerlo.`)) return;
    if (!Decks.restore(id, +rs.dataset.hrestore)) { toast("No se pudo restaurar"); return; }
    if (deckId === id) { $("#deckText").value = Decks.get(id).text; loadFromText(Decks.get(id).text).then(() => { setCmdInputs(); render(); }); }
    renderDecks(); toast("Versión restaurada"); openHistory(id);
  }
});

const suggDlg = $("#suggDlg");
function openSuggestions(d) {
  const list = (Cloud.state().suggestions || []).filter(x => x.deck_id === d.id);
  const when = t => new Date(t).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
  const items = (arr, kind, sid) => (Array.isArray(arr) ? arr : []).map((x, i) => `<label class="sitem"><input type="checkbox" checked data-sid="${esc(sid)}" data-kind="${kind}" data-i="${i}"><span><b>${esc(x.name)}</b>${x.why ? `<span class="muted small"> — ${esc(x.why)}</span>` : ""}</span></label>`).join("");
  $("#suggBody").innerHTML = `<h3 style="margin:0">Sugerencias para «${esc(d.name)}»</h3>` + (list.map(s => `
    <div class="sbox" data-sbox="${esc(s.id)}">
      <div class="row between"><div><b>${esc(s.author || "Alguien")}</b> <span class="muted small">· ${when(s.created)}${s.status === "applied" ? " · aplicada" : ""}</span></div></div>
      ${s.message ? `<p class="smsg">${esc(s.message)}</p>` : ""}
      ${(s.cuts || []).length ? `<div class="eyebrow no">Quitaría</div>${items(s.cuts, "cuts", s.id)}` : ""}
      ${(s.adds || []).length ? `<div class="eyebrow ok">Añadiría</div>${items(s.adds, "adds", s.id)}` : ""}
      <div class="row"><button class="btn sm primary" data-sapply="${esc(s.id)}">Aplicar las marcadas</button><button class="btn sm" data-sdismiss="${esc(s.id)}">Descartar</button></div>
    </div>`).join("") || '<p class="muted">No hay sugerencias para este mazo.</p>') + '<div class="row" style="justify-content:flex-end"><button class="btn" data-sclose>Cerrar</button></div>';
  suggDlg.dataset.deck = d.id;
  suggDlg.showModal();
}
suggDlg.addEventListener("click", async e => {
  if (e.target === suggDlg || e.target.closest("[data-sclose]")) { suggDlg.close(); return; }
  const dis = e.target.closest("[data-sdismiss]");
  if (dis) {
    try { await Cloud.setSuggestionStatus(dis.dataset.sdismiss, "dismissed"); dis.closest(".sbox").remove(); renderDecks(); }
    catch (err) { toast("No se pudo: " + (err.message || err)); }
    return;
  }
  const ap = e.target.closest("[data-sapply]"); if (!ap) return;
  const sid = ap.dataset.sapply, s = (Cloud.state().suggestions || []).find(x => x.id === sid), d = Decks.get(suggDlg.dataset.deck);
  if (!s || !d) return;
  const pick = kind => [...suggDlg.querySelectorAll(`input[data-sid="${CSS.escape(sid)}"][data-kind="${kind}"]:checked`)].map(i => (s[kind] || [])[+i.dataset.i]).filter(Boolean).map(x => String(x.name));
  const cuts = pick("cuts"), adds = pick("adds");
  if (!cuts.length && !adds.length) { toast("Marca alguna carta"); return; }
  ap.disabled = true;
  // Abre el mazo guardado en Analizar con los cambios aplicados; el usuario revisa y pulsa «Guardar cambios».
  $("#deckText").value = d.text; $("#cmd1").value = ""; $("#cmd2").value = "";
  await loadFromText(d.text); setDeckId(d.id);
  await SF.collection([...cuts, ...adds]).catch(() => {});
  let done = 0;
  cuts.forEach(n => { const c = SF.cached(n); if (c && deck.cards.has(A.key(c))) { deck.cards.delete(A.key(c)); done++; } });
  adds.forEach(n => { const c = SF.cached(n); if (c && !deck.cards.has(A.key(c))) { addToDeck(c); done++; } });
  syncText(); render();
  pendingNote = `Sugerencias de ${s.author || "un amigo"}`;
  $("#aiOut").innerHTML = `<p style="margin:0">Aplicadas ${done} sugerencias de <b>${esc(s.author || "tu amigo")}</b> (${cuts.length} quitadas, ${adds.length} añadidas). Revisa el mazo y pulsa <b>«Guardar cambios»</b> para guardarlo.</p>`;
  Cloud.setSuggestionStatus(sid, "applied").catch(() => {});
  suggDlg.close();
  location.hash = "analizar";
});

$("#decksExport").onclick = () => {
  if (!Decks.list().length) { toast("No hay mazos que exportar"); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([Decks.exportJSON()], { type: "application/json" }));
  a.download = `forja-mis-mazos-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
// Nube: caja de cuenta en Mis mazos (solo si config.js tiene los datos de Supabase).
function renderCloud(s = Cloud.state()) {
  const box = $("#cloudBox");
  if (!s.configured) { box.hidden = true; return; }
  box.hidden = false;
  if (!s.user) {
    box.innerHTML = `<div class="dcl"><div><b>Estás como invitado</b><p class="muted small">Tus mazos se guardan solo en este navegador. Entra y se sincronizan entre tus dispositivos (junto con tu colección y tus favoritas).</p></div>
      <div class="row"><button type="button" class="btn primary sm" data-cloud="login">Iniciar sesión</button></div></div>
      ${s.error ? `<div class="status"><span class="no">${esc(s.error)}</span></div>` : ""}`;
  } else {
    box.innerHTML = `<div class="dcl"><div><b>Mazos, colección y favoritas sincronizados en la nube</b><p class="muted small">Sesión iniciada como ${esc(s.user.email || "")} · ${s.syncing ? "sincronizando…" : s.lastSync ? "última sincronización " + ago(s.lastSync) : "pendiente de sincronizar"}</p>${s.error ? `<p class="no small">${esc(s.error)}</p>` : ""}</div>
      <div class="row"><button class="btn sm" data-cloud="sync" ${s.syncing ? "disabled" : ""}>Sincronizar ahora</button><button class="btn sm" data-cloud="out">Cerrar sesión</button></div></div><div id="newsOpt"></div>`;
    preference($("#newsOpt")).catch(() => {});
  }
}
$("#cloudBox").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("#cloudEmail").value.trim(), st = $("#cloudStatus"), btn = e.target.querySelector("button");
  btn.disabled = true; st.innerHTML = '<span class="spin"></span><span>Enviando…</span>';
  try {
    await Cloud.signIn(email);
    st.innerHTML = `<span class="ok">Te hemos enviado un enlace a ${esc(email)}. Ábrelo en este mismo navegador para entrar (mira también en spam).</span>`;
  } catch (err) {
    st.innerHTML = `<span class="no">No se pudo enviar el enlace: ${esc(err.message || err)}</span>`;
  } finally { btn.disabled = false; }
});
$("#cloudBox").addEventListener("click", async e => {
  const b = e.target.closest("[data-cloud]"); if (!b) return;
  if (b.dataset.cloud === "login") { openLogin(); return; }
  if (b.dataset.cloud === "github") {
    b.disabled = true;
    try { await Cloud.signInWithGitHub(); }
    catch (err) { b.disabled = false; $("#cloudStatus").innerHTML = `<span class="no">No se pudo entrar con GitHub: ${esc(err.message || err)}</span>`; }
  } else if (b.dataset.cloud === "sync") Cloud.sync();
  else if (b.dataset.cloud === "out" && confirm("¿Cerrar sesión? Los mazos se quedan en este navegador, pero dejarán de sincronizarse.")) Cloud.signOut();
});
/* ---------- cuenta: iniciar sesión o seguir como invitado ---------- */
// El diálogo se abre desde Cuenta y ajustes o Mis mazos.
const GUEST = "forja-invitado";
const GH_ICON = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
const userName = u => { const m = (u && u.user_metadata) || {}; return String(m.user_name || m.preferred_username || m.name || m.full_name || (u && u.email ? u.email.split("@")[0] : "") || "Tu cuenta"); };
const userAvatar = u => ((u && u.user_metadata) || {}).avatar_url || "";
// El botón de la cuenta abre un menú con la cuenta y los ajustes (moneda, sugerencias, apoyar, admin…).
const USER_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
function renderAccountBtn(s = Cloud.state()) {
  const b = $("#btnAccount"), head = $("#acctHead"), login = $("#acctLogin");
  login.hidden = !s.configured;
  if (!s.user) {
    b.innerHTML = `${USER_ICON}<span class="an">Invitado</span><span class="car" aria-hidden="true">▾</span>`; b.classList.remove("in"); b.title = "Tu cuenta y ajustes";
    head.innerHTML = `<b>Estás como invitado</b><span>Todo se guarda en este navegador.</span>`;
    login.textContent = "Iniciar sesión"; login.classList.add("amstrong");
    return;
  }
  const av = userAvatar(s.user), nm = userName(s.user);
  b.innerHTML = `${av ? `<img src="${esc(av)}" alt="">` : `<span class="avi">${esc(nm[0].toUpperCase())}</span>`}<span class="an">${esc(nm)}</span>${s.syncing ? '<span class="spin" aria-label="Sincronizando"></span>' : '<span class="car" aria-hidden="true">▾</span>'}`;
  b.classList.add("in"); b.title = `Sesión iniciada como ${s.user.email || nm}`;
  head.innerHTML = `<b>${esc(nm)}</b><span>${esc(s.user.email || "")}</span><span>${s.syncing ? "Sincronizando…" : s.lastSync ? "Sincronizado " + ago(s.lastSync) : "Pendiente de sincronizar"}</span>`;
  login.textContent = "Tu cuenta y la nube"; login.classList.remove("amstrong");
}
function renderLogin(s = Cloud.state()) {
  const body = $("#loginBody");
  if (s.user) {
    const av = userAvatar(s.user), nm = userName(s.user);
    body.innerHTML = `<div class="lghead">${av ? `<img class="lgav" src="${esc(av)}" alt="">` : `<span class="lgav avi">${esc(nm[0].toUpperCase())}</span>`}
        <div><h3 id="loginTitle">${esc(nm)}</h3><p class="muted small">${esc(s.user.email || "")}</p></div></div>
      <p class="small" style="margin:0">Tus mazos, tu colección, tu lista de deseos y tus favoritas se guardan en la nube y te salen en todos tus dispositivos.</p>
      <p class="muted small" style="margin:0">${s.syncing ? "Sincronizando…" : s.lastSync ? "Última sincronización " + ago(s.lastSync) : "Pendiente de sincronizar"}</p>
      ${s.error ? `<p class="no small" style="margin:0">${esc(s.error)}</p>` : ""}${s.colError ? `<p class="lo small" style="margin:0">${esc(s.colError)}</p>` : ""}
      <div class="row" style="justify-content:flex-end"><button class="btn sm" data-lg="sync" ${s.syncing ? "disabled" : ""}>Sincronizar ahora</button><button class="btn sm" data-lg="out">Cerrar sesión</button><button class="btn sm primary" data-lg="close">Listo</button></div>`;
    return;
  }
  const note = $("#lgStatus") ? $("#lgStatus").innerHTML : "", pend = codePending();
  if (pend) {
    const typedCode = $("#lgCode") ? $("#lgCode").value : "";
    body.innerHTML = `<div class="lgbrand">Forja <span>EDH</span></div>
      <h3 id="loginTitle">Escribe el código</h3>
      <p class="small" style="margin:0">Te lo hemos enviado a <b>${esc(pend.email)}</b>. Si no lo ves, mira en spam o promociones.</p>
      <form class="lgmail" id="lgCodeForm"><input type="text" id="lgCode" class="lgcode" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,12}" maxlength="12" placeholder="Código" aria-label="Código del email"><button class="btn primary" ${s.ready ? "" : "disabled"}>Entrar</button></form>
      <p class="muted small" style="margin:0">Puedes leerlo en el móvil y escribirlo en el ordenador (o al revés). El enlace del mismo correo también sirve si lo abres en este navegador.</p>
      <div class="status" id="lgStatus">${note}</div>
      <div class="row lgcodeopts"><button type="button" class="btn sm" data-lg="resend">Reenviar el código</button><button type="button" class="btn sm" data-lg="back">Usar otro email</button></div>
      <div class="lgguest"><button type="button" class="btn" data-lg="guest">Continuar como invitado</button></div>`;
    $("#lgCode").value = typedCode;
    return;
  }
  const typed = $("#lgEmail") ? $("#lgEmail").value : (store.get(LAST_EMAIL) || "");
  body.innerHTML = `<div class="lgbrand">Forja <span>EDH</span></div>
    <h3 id="loginTitle">Entra en tu cuenta</h3>
    <ul class="lgperks">
      <li>Tus mazos, colección y favoritas en el móvil y en el ordenador</li>
      <li>Compartir mazos, recibir sugerencias y publicar en la comunidad</li>
      <li>Nada se pierde aunque borres el navegador</li>
    </ul>
    <button type="button" class="btn lggh" data-lg="github" ${s.ready ? "" : "disabled"}>${GH_ICON}<span>${s.ready ? "Entrar con GitHub" : "Conectando…"}</span></button>
    <div class="lgor"><span>o con tu email</span></div>
    <form class="lgmail" id="lgForm"><input type="email" id="lgEmail" required autocomplete="email" placeholder="tu@email.com" aria-label="Tu email"><button class="btn" ${s.ready ? "" : "disabled"}>Enviarme un código</button></form>
    <p class="muted small" style="margin:0">Sin contraseña: te llega un código por email y lo escribes aquí. Si ya tenías cuenta con ese email, entras en la misma, con todos tus mazos.</p>
    <div class="status" id="lgStatus">${note || (s.error ? `<span class="no">${esc(s.error)}</span>` : "")}</div>
    <div class="lgguest"><button type="button" class="btn" data-lg="guest">Continuar como invitado</button>
      <p class="muted small">Como invitado puedes usarlo todo; tus mazos y favoritas se guardan solo en este navegador. Puedes entrar cuando quieras con «Cuenta y ajustes».</p></div>`;
  $("#lgEmail").value = typed;
}
function openLogin() { renderLogin(); if (!$("#loginDlg").open) $("#loginDlg").showModal(); }
$("#acctLogin").onclick = openLogin;
// Inicio de sesión con código: se recuerda a qué email se envió (una hora), para que si la web se recarga
// mientras miras el correo (pasa en el móvil al cambiar de app) sigas en el paso del código.
const CODE_PENDING = "forja-login-codigo", LAST_EMAIL = "forja-ultimo-email";
function codePending() {
  try { const p = JSON.parse(store.get(CODE_PENDING) || "null"); return p && p.email && Date.now() - p.t < 3600_000 ? p : null; }
  catch { return null; }
}
const clearCodePending = () => { try { localStorage.removeItem(CODE_PENDING); } catch {} };
const sendErr = err => `No se pudo enviar el código: ${esc(err.message || err)}${/rate|seconds/i.test(err.message || "") ? " (el plan gratis de Supabase limita los correos: espera un poco o entra con GitHub)" : ""}`;
async function sendCode(email) {
  await Cloud.signIn(email);
  markPending(); store.set(LAST_EMAIL, email); store.set(CODE_PENDING, JSON.stringify({ email, t: Date.now() }));
}
async function submitCode() {
  const p = codePending(), inp = $("#lgCode"), st = $("#lgStatus"); if (!p || !inp) return;
  const code = inp.value.replace(/\D/g, "");
  if (code.length < 6) { st.innerHTML = '<span class="no">El código tiene al menos 6 números.</span>'; inp.focus(); return; }
  const btn = $("#lgCodeForm button"); btn.disabled = true; inp.disabled = true;
  st.innerHTML = '<span class="spin"></span><span>Comprobando…</span>';
  try { await Cloud.verifyCode(p.email, code); clearCodePending(); } // la sesión llega por onAuthStateChange
  catch (err) {
    const bad = /expired|invalid|token/i.test(err.message || "");
    st.innerHTML = `<span class="no">${bad ? "El código no es correcto o ha caducado. Usa el del último correo que te ha llegado, o pide otro." : "No se pudo comprobar el código: " + esc(err.message || err)}</span>`;
    btn.disabled = false; inp.disabled = false; inp.select();
  }
}
$("#loginDlg").addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.id === "lgCodeForm") { submitCode(); return; }
  const email = $("#lgEmail").value.trim(), st = $("#lgStatus"), btn = e.target.querySelector("button");
  btn.disabled = true; st.innerHTML = '<span class="spin"></span><span>Enviando…</span>';
  try { await sendCode(email); st.innerHTML = ""; renderLogin(); $("#lgCode").focus(); }
  catch (err) { st.innerHTML = `<span class="no">${sendErr(err)}</span>`; btn.disabled = false; }
});
// Al pegar el código (o si el móvil lo rellena solo), entra sin pulsar el botón.
$("#loginDlg").addEventListener("input", e => {
  if (e.target.id !== "lgCode" || !/^(insertFromPaste|insertReplacementText)$|^$/.test(e.inputType || "")) return;
  if (e.target.value.replace(/\D/g, "").length >= 6) submitCode();
});
$("#loginDlg").addEventListener("click", async e => {
  if (e.target === $("#loginDlg")) { $("#loginDlg").close(); return; } // clic fuera de la ventana
  const b = e.target.closest("[data-lg]"); if (!b) return;
  const a = b.dataset.lg;
  if (a === "github") {
    b.disabled = true; markPending();
    try { await Cloud.signInWithGitHub(); }
    catch (err) { b.disabled = false; $("#lgStatus").innerHTML = `<span class="no">No se pudo entrar con GitHub: ${esc(err.message || err)}</span>`; }
  } else if (a === "back") { clearCodePending(); renderLogin(); $("#lgStatus").innerHTML = ""; $("#lgEmail").focus(); }
  else if (a === "resend") {
    const p = codePending(); if (!p) { renderLogin(); return; }
    const wait = 60 - Math.floor((Date.now() - p.t) / 1000);
    if (wait > 0) { $("#lgStatus").innerHTML = `<span class="lo">Espera ${wait} s para pedir otro código (los correos tardan a veces un minuto).</span>`; return; }
    b.disabled = true; $("#lgStatus").innerHTML = '<span class="spin"></span><span>Enviando…</span>';
    try { await sendCode(p.email); $("#lgStatus").innerHTML = `<span class="ok">Código nuevo enviado. Usa el del último correo.</span>`; }
    catch (err) { $("#lgStatus").innerHTML = `<span class="no">${sendErr(err)}</span>`; }
    finally { b.disabled = false; }
  } else if (a === "guest") { store.set(GUEST, "1"); $("#loginDlg").close(); toast("Modo invitado: todo se guarda en este navegador"); }
  else if (a === "sync") Cloud.sync();
  else if (a === "out") { if (confirm("¿Cerrar sesión? Tus mazos y favoritas se quedan en este navegador, pero dejarán de sincronizarse.")) { await Cloud.signOut(); $("#loginDlg").close(); } }
  else if (a === "close") $("#loginDlg").close();
});
// Se marca al pulsar «Entrar con GitHub» o al pedir el enlace: así el aviso «Sesión iniciada» sale al volver
// del inicio de sesión, y no cada vez que se abre la web con la sesión ya guardada.
const LOGIN_PENDING = "forja-login-pendiente";
const markPending = () => { try { sessionStorage.setItem(LOGIN_PENDING, "1"); localStorage.setItem(LOGIN_PENDING, String(Date.now())); } catch {} };
function takePending() {
  try {
    const s = sessionStorage.getItem(LOGIN_PENDING), l = +localStorage.getItem(LOGIN_PENDING) || 0; // el enlace del email puede abrir otra pestaña
    sessionStorage.removeItem(LOGIN_PENDING); localStorage.removeItem(LOGIN_PENDING);
    return !!s || Date.now() - l < 3600_000;
  } catch { return false; }
}
Cloud.onState(s => {
  renderAccountBtn(s);
  if (s.user) clearCodePending();
  if ($("#loginDlg").open) renderLogin(s);
  if (s.user && takePending()) { if ($("#loginDlg").open) $("#loginDlg").close(); toast(`Sesión iniciada como ${userName(s.user)}`); }
});
renderAccountBtn();

Cloud.onState(s => {
  renderCloud(s);
  if (!$("#view-mazos").hidden) renderDecks();
  renderSavedNote();
});

const deckNotes = d => [
  ...(d.cmds.length ? [] : ["sin comandante detectado (ábrelo y elígelo en Analizar)"]),
  ...(d.unknown.length ? [`${d.unknown.length} ${d.unknown.length === 1 ? "carta no encontrada" : "cartas no encontradas"} (${d.unknown.slice(0, 5).join(", ")}${d.unknown.length > 5 ? "…" : ""})`] : []),
];

$("#decksNew").onclick = () => newDeck();

// Pegar una lista directamente en Mis mazos.
attachAC($("#pasteCmd"), { query: cmdQuery });
$("#decksPasteBtn").onclick = () => { $("#decksPaste").hidden = false; $("#decksStatus").innerHTML = ""; $("#pasteText").focus(); };
$("#pasteCancel").onclick = () => { $("#decksPaste").hidden = true; $("#pasteStatus").innerHTML = ""; };
$("#pasteSave").onclick = async () => {
  const st = $("#pasteStatus"), btn = $("#pasteSave");
  let text = $("#pasteText").value;
  if (!text.trim()) { st.innerHTML = '<span class="lo">Pega una lista primero.</span>'; $("#pasteText").focus(); return; }
  const got = await resolveLink(text, st);
  if (!got) return;
  if (got.name) { text = got.text; $("#pasteText").value = text; if (!$("#pasteName").value.trim()) $("#pasteName").value = got.name; }
  btn.disabled = true; st.innerHTML = '<span class="spin"></span><span>Buscando las cartas en Scryfall…</span>';
  try {
    const d = await buildDeck(text, [$("#pasteCmd").value.trim()].filter(Boolean));
    if (!d.cmds.length && !d.cards.size) { st.innerHTML = '<span class="no">No se ha encontrado ninguna carta. Revisa que los nombres estén en inglés.</span>'; return; }
    const name = $("#pasteName").value.trim() || d.cmds.map(c => c.name).join(" + ") || "Mazo pegado";
    if (!Decks.upsert({ name, cmds: d.cmds, cards: d.cards, prints: d.prints })) { st.innerHTML = '<span class="no">El navegador no deja guardar (¿ventana privada o sin espacio?).</span>'; return; }
    const notes = deckNotes(d);
    $("#pasteText").value = $("#pasteName").value = $("#pasteCmd").value = ""; st.innerHTML = "";
    $("#decksPaste").hidden = true; $("#decksFilter").value = ""; renderDecks();
    $("#decksStatus").innerHTML = `<span class="ok">Guardado «${esc(name)}».</span>` + (notes.length ? `<ul class="issues">${notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  } catch (e) {
    st.innerHTML = `<span class="no">No se pudo consultar Scryfall: ${esc(e.message || e)}.</span>`;
  } finally { btn.disabled = false; }
};

// Importa una copia .json de Mis mazos o listas en texto (.txt de Moxfield, Archidekt, ManaBox…), una o varias a la vez.
$("#decksImport").addEventListener("change", async e => {
  const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
  const st = $("#decksStatus"); let n = 0; const notes = [];
  for (const file of files) {
    st.innerHTML = `<span class="spin"></span><span>Importando ${esc(file.name)}…</span>`;
    try {
      const text = await file.text();
      let json = null; try { json = JSON.parse(text); } catch {}
      if (json !== null) { n += Decks.importJSON(text); continue; }
      const d = await buildDeck(text);
      const total = [...d.cards.values()].reduce((a, x) => a + x.q, 0) + d.cmds.length;
      if (!total) { notes.push(`${file.name}: no se encontró ninguna carta`); continue; }
      const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      if (!Decks.upsert({ name, cmds: d.cmds, cards: d.cards, prints: d.prints })) { notes.push(`${file.name}: el navegador no deja guardar más`); continue; }
      n++;
      notes.push(...deckNotes(d).map(x => `${file.name}: ${x}`));
    } catch (err) { notes.push(`${file.name}: ${err.message || "archivo no válido"}`); }
  }
  renderDecks();
  st.innerHTML = (n ? `<span class="ok">Importados ${n} ${n === 1 ? "mazo" : "mazos"}.</span>` : '<span class="lo">No se importó ningún mazo nuevo.</span>')
    + (notes.length ? `<ul class="issues">${notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
});
attachAC($("#cmd1"), { query: cmdQuery });
attachAC($("#cmd2"), { query: cmdQuery });
attachAC($("#addCard"), {
  query: q => `${q} legal:commander game:paper${deck.cmds.length ? " " + SF.ciQuery(A.ciUnion(deck.cmds)) : ""}`,
  onPick: (c, inp) => { addToDeck(c); inp.value = ""; syncText(); render(); toast(c.name + " añadida"); },
});

/* ---------- IA ---------- */
async function aiReady(out) {
  const st = await AI.aiStatus();
  if (!st.ok || !st.configured) {
    const code = st.mode === "local" && st.found ? "not_logged_in" : "not_configured";
    out.innerHTML = `<p class="lo">${esc(AI.errMsg({ code }))} Mientras tanto, prueba «Sugerencias rápidas» o «Generar automático».</p>`; return false;
  }
  if (st.login && !Cloud.state().user) {
    out.innerHTML = `<p class="lo">${esc(AI.errMsg({ code: "login_required" }))} <a href="#mazos">Ir a Mis mazos</a></p>`; return false;
  }
  if (st.password && !AI.getPass()) { await askPass(); if (!AI.getPass()) { out.innerHTML = '<p class="lo">Hace falta la contraseña de la IA.</p>'; return false; } }
  return true;
}
function deckBrief(s) {
  const c0 = deck.cmds.map(c => `${c.name} (${c.type}${c.sub ? " — " + c.sub : ""}): ${c.text}`).join("\n");
  const list = [...deck.cards.values()].map(e => `${e.q} ${e.c.name}`).join("\n");
  return `Comandante(s):\n${c0 || "(sin comandante)"}\nIdentidad de color: ${s.ci || "incolora"}\nEstadísticas: ${s.total} cartas, ${s.lands} tierras, ${s.ramp} ramp, ${s.draw} robo, ${s.removal} removal, ${s.counters} contrahechizos, ${s.wipes} barridos, ${s.tutors} tutores, CMC medio ${s.avgCmc.toFixed(2)}, ${s.gc.length} Game Changers, bracket estimado B${s.bracket}.\nLista:\n${list}`;
}
/* ---------- sinergia con el comandante (EDHREC) ---------- */
// Datos de EDHREC del comandante, con sus cartas ya buscadas en Scryfall (precio, legalidad, colores). null si no hay.
async function edhFor(cmds) {
  const d = await Edh.forCommanders(cmds).catch(() => null);
  if (!d) return null;
  await SF.collection([...d.cards.values()].map(x => x.name), { fuzzyLimit: 0 }).catch(() => {});
  return d;
}
const edhMap = d => (d ? d.cards : null);
// Cartas de EDHREC que encajan con el comandante y aún no están en el mazo (para la IA y para sugerir).
function synergyCards(d, cmds, has, { maxPrice = 0 } = {}) {
  if (!d) return [];
  const ci = A.ciUnion(cmds), cmdKeys = new Set(cmds.map(A.key));
  return [...d.cards.values()].map(e => ({ e, c: SF.cached(e.name) }))
    .filter(x => x.c && x.c.legal && !A.isBasic(x.c) && A.subsetCI(x.c.ci, ci) && !cmdKeys.has(A.key(x.c)) && !has(x.c) && x.e.synergy >= 0.05
      && (!maxPrice || x.c.price <= maxPrice))
    .sort((a, b) => b.e.synergy - a.e.synergy);
}
const pctTxt = v => Math.round(v * 100) + " %";
// Texto para la IA: qué cartas con sinergia faltan y cuáles del mazo casi nadie juega con este comandante.
function synergyBrief(d, cmds, cards, { prices = false, maxPrice = 0, max = 40 } = {}) {
  if (!d) return "";
  const has = c => cards.has(A.key(c));
  const top = synergyCards(d, cmds, has, { maxPrice }).slice(0, max);
  const weak = [...cards.values()].map(x => x.c).filter(c => !A.isLand(c) && !A.isBasic(c))
    .filter(c => { const e = A.edhOf(d.cards, c); return !e || e.synergy < 0 || e.inclusion < 0.03; }).slice(0, 15);
  let t = `\nDatos de EDHREC de este comandante (${d.decks ? d.decks.toLocaleString("es-ES") + " mazos" : "mazos reales"}):`;
  if (top.length) t += `\nCartas con sinergia que NO están en la lista (sinergia = cuánto más se juegan con este comandante que con otros de sus colores):\n`
    + top.map(x => `- ${x.c.name} (sinergia +${pctTxt(x.e.synergy)}, en el ${pctTxt(x.e.inclusion)} de sus mazos${prices ? `, ${x.c.price.toFixed(2)}` : ""})`).join("\n");
  if (weak.length) t += `\nCartas de la lista que casi nadie juega con este comandante o con sinergia negativa: ${weak.map(c => c.name).join(", ")}.`;
  return t;
}
const SYN_RULE = "Prioriza la sinergia con el comandante (las cartas con sinergia de EDHREC y las que potencian su texto) por encima de los staples genéricos: añade un staple solo si cubre un hueco del esqueleto que ninguna carta con sinergia cubre.";

const chipList = names => (names || []).map(n => SF.cached(String(n))).filter(c => c && (deck.cards.has(A.key(c)) || deck.cmds.some(x => x.name === c.name)))
  .map(c => `<button class="chip" data-name="${esc(c.name)}">${esc(c.name)}</button>`).join("");

let diag = null;
$("#btnOpt").onclick = async () => {
  const out = $("#aiOut");
  if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  if (!(await aiReady(out))) return;
  const s = deckStats(), btn = $("#btnOpt"); btn.disabled = true;
  out.innerHTML = thinking("Claude está leyendo cómo está montado el mazo…");
  const edh = await edhFor(deck.cmds);
  const prompt = `Lee este mazo de Commander y diagnostica cómo está montado.
${deckBrief(s)}
${synergyBrief(edh, deck.cmds, deck.cards, { max: 20 })}
Responde SOLO con JSON, con esta forma exacta:
{"comandante":"1-2 frases: qué quiere hacer este comandante y cómo se le saca partido","estilo_actual":{"nombre":"nombre corto del arquetipo (p. ej. Aristócratas, Fichas, Voltron, Control, Combo)","descripcion":"1-2 frases sobre cómo gana y juega el mazo tal como está","cartas_clave":["5-8 cartas de la lista que definen ese estilo"]},"fuera_de_estilo":["hasta 8 cartas de la lista que no encajan con el estilo ni con el comandante"],"opciones":[{"nombre":"nombre corto","descripcion":"1 frase: cómo jugaría y qué cambia respecto al actual"}]}
"opciones" son 3 estilos distintos y viables para este comandante; el primero es reforzar el estilo actual. En "fuera_de_estilo" incluye sobre todo staples genéricos sin sinergia con el comandante.`;
  try { diag = await AI.askJSON(prompt, { effort: "low", action: "optimizar" }); renderDiag(diag); }
  catch (e) { out.innerHTML = `<p class="no">${esc(AI.errMsg(e))}</p>`; }
  finally { btn.disabled = false; }
};
function renderDiag(d) {
  const out = $("#aiOut"), ea = d.estilo_actual || {};
  const opts = (Array.isArray(d.opciones) ? d.opciones : []).slice(0, 4);
  const off = chipList(d.fuera_de_estilo);
  out.innerHTML = `<div class="diag">
    <div><div class="eyebrow">El comandante</div><p>${esc(d.comandante)}</p></div>
    <div><div class="eyebrow">Cómo está montado ahora</div><p><strong>${esc(ea.nombre || "Sin estilo claro")}</strong>. ${esc(ea.descripcion)}</p>
      <div class="chips">${chipList(ea.cartas_clave)}</div>
      ${off ? `<div class="eyebrow" style="margin-top:10px">No encajan con ese plan</div><div class="chips off">${off}</div>` : ""}</div>
    <fieldset class="styles"><legend class="eyebrow">¿Cómo lo quieres jugar?</legend>
      ${opts.map((o, k) => `<label class="style"><input type="radio" name="estilo" value="${k}" ${k === 0 ? "checked" : ""}><span><strong>${esc(o.nombre)}${k === 0 ? ' <span class="tag">actual</span>' : ""}</strong><span class="muted">${esc(o.descripcion)}</span></span></label>`).join("")}
      <label class="style"><input type="radio" name="estilo" value="custom" ${opts.length ? "" : "checked"}><span><strong>A mi manera</strong><input type="text" id="customStyle" placeholder="Ej.: más control, menos combo, que sea divertido en mesa casual…"></span></label>
    </fieldset>
    <div class="row">
      <label class="f inline" for="optDepth">Cambios <select id="optDepth"><option value="8">Ligeros (6–8)</option><option value="14">Profundos (12–15)</option></select></label>
      <label class="f inline" for="optBudget" title="Lo máximo que quieres gastar sumando todas las cartas que se añadan">Presupuesto de la mejora <input type="number" id="optBudget" min="0" step="5" inputmode="decimal" placeholder="Sin límite" value="${esc(store.get("forja-opt-budget") || "")}" style="width:110px"> ${symbol()}</label>
      <button class="btn primary ai" id="btnOpt2">Proponer mejoras para este estilo</button>
    </div>
    <p class="muted small" style="margin:0">El presupuesto es lo que te gastarías en total en las cartas nuevas. Las propuestas que lo superen se descartan.</p></div>`;
  $("#customStyle").addEventListener("focus", () => { out.querySelector('input[value="custom"]').checked = true; });
  $("#btnOpt2").onclick = () => optimizeFor(d);
}
async function optimizeFor(d) {
  const out = $("#aiOut"); if (!(await aiReady(out))) return;
  const sel = out.querySelector('input[name="estilo"]:checked')?.value, ea = d.estilo_actual || {};
  const style = sel === "custom" ? { nombre: $("#customStyle").value.trim() || "el que mejor funcione con este comandante", descripcion: "" }
    : ((d.opciones || [])[+sel] || { nombre: ea.nombre || "", descripcion: ea.descripcion || "" });
  const depth = +$("#optDepth").value, s = deckStats(), tb = $("#optBracket").value;
  const budget = Math.max(0, parseFloat(String($("#optBudget").value).replace(",", ".")) || 0);
  store.set("forja-opt-budget", budget ? String(budget) : "");
  out.innerHTML = thinking(`Buscando mejoras para jugar «${style.nombre}»…`);
  const edh = await edhFor(deck.cmds);
  const prompt = `Mejora este mazo de Commander para el estilo que quiere el jugador.
${deckBrief(s)}
${await newsBrief(s.ci)}
Diagnóstico previo. El comandante: ${d.comandante || ""}
Estilo actual del mazo: ${ea.nombre || ""}. ${ea.descripcion || ""} Cartas que lo definen: ${(ea.cartas_clave || []).join(", ")}.
Estilo que quiere el jugador: ${style.nombre}. ${style.descripcion || ""}
Nivel de poder: ${tb ? "llevarlo a " + (Brk.BRIEF[tb] || "B" + tb) : "mantener el bracket actual (" + Brk.BRIEF[s.bracket] + ")"}.
${budget ? `Presupuesto de la mejora: como máximo ${budget} ${currencyName()} SUMANDO todas las cartas añadidas. Elige cartas baratas cuando haga falta; al lado de cada carta con sinergia tienes su precio aproximado.` : ""}
${synergyBrief(edh, deck.cmds, deck.cards, { prices: !!budget })}
Cómo trabajar: primero piensa qué piezas necesita ese estilo con este comandante concreto (motores, sinergias, formas de ganar) y qué cartas de la lista no lo sirven o son las más flojas. Corta primero lo que no aporta al estilo ni al comandante, empezando por los staples genéricos sin sinergia. ${SYN_RULE} Mantén el esqueleto sano (tierras 35-38, ramp ~10, robo ~10, interacción ~9, 2-3 barridos) y no rompas lo que ya funciona.
Responde SOLO con JSON, con esta forma exacta:
{"resumen":"2-3 frases: cómo jugará el mazo después de los cambios","cortes":[{"carta":"Nombre exacto en inglés","motivo":"breve, por qué no sirve a ese estilo"}],"anadidos":[{"carta":"Nombre exacto en inglés","motivo":"breve, qué aporta a ese estilo y con el comandante","categoria":"motor|sinergia|remate|ramp|robo|removal|barrido|proteccion|tierra"}]}
Reglas: entre ${depth - 2} y ${depth} cortes y el mismo número de añadidos. Los cortes deben estar en la lista. Los añadidos deben ser legales en Commander, dentro de la identidad de color ${s.ci || "incolora"}, no estar ya en la lista, y usar el nombre oficial en inglés.`;
  try {
    const r = await AI.askJSON(prompt, { action: "optimizar", onText: ({ text }) => { const m = out.querySelector(".status .msg"); const n = (text.match(/"carta"/g) || []).length; if (m && n) m.textContent = `Escribiendo propuestas… (${n})`; } });
    await renderOpt(r, s, style.nombre, { budget, edh });
  } catch (e) {
    out.innerHTML = `<p class="no">${esc(AI.errMsg(e))}</p><div class="row"><button class="btn" id="backStyle">Volver a los estilos</button></div>`;
    $("#backStyle").onclick = () => renderDiag(d);
  }
}
async function renderOpt(r, s, styleName, { budget = 0, edh = null } = {}) {
  const out = $("#aiOut");
  const cutsRaw = Array.isArray(r.cortes) ? r.cortes : [], addsRaw = Array.isArray(r.anadidos) ? r.anadidos : (r["añadidos"] || []);
  await SF.collection([...cutsRaw, ...addsRaw].map(x => String(x.carta || "")), { fuzzyLimit: 10 }).catch(() => {});
  const cuts = cutsRaw.map(x => ({ ...x, c: SF.cached(String(x.carta || "")) })).filter(x => x.c && deck.cards.has(A.key(x.c)));
  const adds = addsRaw.map(x => ({ ...x, c: SF.cached(String(x.carta || "")) }));
  const seenAdd = new Set(); // si la IA repite una carta, solo se ofrece una vez (Commander es singleton)
  const valid = adds.filter(x => x.c && x.c.legal && !deck.cards.has(A.key(x.c)) && (!deck.cmds.length || A.subsetCI(x.c.ci, s.ci))
    && !seenAdd.has(A.key(x.c)) && seenAdd.add(A.key(x.c)));
  // Presupuesto: se aceptan en el orden de la IA mientras la suma no lo supere.
  let spent = 0, overBudget = 0;
  const okAdds = valid.filter(x => { if (!budget) return true; if (spent + x.c.price > budget) { overBudget++; return false; } spent += x.c.price; return true; });
  if (!budget) spent = okAdds.reduce((n, x) => n + x.c.price, 0);
  const dropped = adds.length - valid.length;
  // Etiqueta de sinergia en cada añadido, con los datos de EDHREC.
  okAdds.forEach(x => { const e = edh && A.edhOf(edh.cards, x.c); if (e && e.synergy >= 0.05) x.syn = `sinergia +${pctTxt(e.synergy)}`; });
  out.innerHTML = `${styleName ? `<div class="eyebrow">Estilo: ${esc(styleName)}</div>` : ""}<p style="margin:0">${esc(r.resumen)}</p>
    <div class="sugg"><div><div class="eyebrow">Cortar</div>${cuts.map(x => sugHTML(x, "cut")).join("") || '<p class="muted">Sin cortes.</p>'}</div>
    <div><div class="eyebrow">Añadir</div>${okAdds.map(x => sugHTML(x, "add")).join("") || '<p class="muted">Sin añadidos válidos.</p>'}</div></div>
    <p class="small" style="margin:0">Las cartas nuevas cuestan <b>${money(spent, 2)}</b>${budget ? ` de un presupuesto de ${money(budget)}` : ""}.</p>
    ${dropped ? `<p class="muted small" style="margin:0">${dropped} propuesta(s) descartadas por no existir, no ser legales, estar ya en el mazo o salirse de la identidad de color.</p>` : ""}
    ${overBudget ? `<p class="lo small" style="margin:0">${overBudget} propuesta(s) descartadas por pasarse del presupuesto.</p>` : ""}
    <div class="row"><button class="btn primary" id="applyAll">Aplicar todo</button>${diag && styleName ? '<button class="btn" id="backStyle">Elegir otro estilo</button>' : ""}</div>`;
  $("#applyAll").onclick = () => out.querySelectorAll(".sug:not(.done) button[data-cut],.sug:not(.done) button[data-add]").forEach(b => b.click());
  if ($("#backStyle")) $("#backStyle").onclick = () => renderDiag(diag);
}
function sugHTML(x, kind) {
  const c = x.c;
  return `<div class="sug">${c.small ? `<img class="th" src="${esc(c.small)}" alt="" loading="lazy">` : '<span class="th"></span>'}<span>${nameBtn(c)} ${manaHTML(c.cost)}${x.categoria ? ` <span class="tag">${esc(x.categoria)}</span>` : ""}${x.syn ? ` <span class="tag syn">${esc(x.syn)}</span>` : ""}${kind === "add" && c.price ? ` <span class="muted small mono">${cardMoney(c)}</span>` : ""}${isPreview(c) ? ' <span class="tag new">nueva</span>' : ""}</span><button class="btn sm" data-${kind}="${esc(c.name)}">${kind === "cut" ? "Quitar" : "Añadir"}</button><span class="why">${esc(x.motivo)}</span></div>`;
}
$("#aiOut").addEventListener("click", e => {
  const b = e.target.closest("[data-cut],[data-add]"); if (!b) return;
  const c = SF.cached(b.dataset.cut || b.dataset.add); if (!c) return;
  if (b.dataset.cut) removeFromDeck(c); else addToDeck(c);
  b.closest(".sug").classList.add("done"); b.disabled = true; syncText(); render();
});

$("#btnQuick").onclick = async () => {
  const out = $("#aiOut"); if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  const s = A.analyze(deck); out.innerHTML = thinking("Buscando las cartas que mejor encajan con tu comandante…");
  let pool; try { pool = [...await SF.poolFor(s.ci)]; } catch (e) { out.innerHTML = `<p class="no">No se pudo consultar Scryfall.</p>`; return; }
  const edh = await edhFor(deck.cmds), em = edhMap(edh), words = A.synergyWords(deck.cmds);
  if (edh) pool.push(...[...edh.cards.values()].map(e => SF.cached(e.name)).filter(Boolean));
  const fit = c => A.fitScore(c, { edh: em, words });
  const why = c => { const e = em && A.edhOf(em, c); return e ? `en el ${pctTxt(e.inclusion)} de los mazos de tu comandante${e.synergy >= 0.05 ? `, sinergia +${pctTxt(e.synergy)}` : ""}` : A.matchesWords(c, words) ? "encaja con el texto de tu comandante" : `#${c.rank} en EDHREC`; };
  const inDeck = c => deck.cards.has(A.key(c)) || deck.cmds.some(x => x.name === c.name);
  const seen = new Set(), cands = pool.filter(c => { const k = A.key(c); if (seen.has(k) || inDeck(c) || !c.legal || A.isBasic(c) || !A.subsetCI(c.ci, s.ci)) return false; seen.add(k); return true; }).sort((a, b) => fit(a) - fit(b));
  const sugg = [];
  for (const [k, flag, t, lab] of [["ramp", F.RAMP, 10, "Ramp"], ["draw", F.DRAW, 10, "Robo"], ["interaction", F.REM, 9, "Removal"], ["wipes", F.WIPE, 2, "Barrido"]]) {
    const miss = t - s[k]; if (miss <= 0) continue;
    cands.filter(c => (c.flags & flag) && !A.isLand(c) && !sugg.some(x => x.c === c)).slice(0, Math.min(miss, 5))
      .forEach(c => sugg.push({ c, categoria: lab, motivo: `Te faltan ${miss} de ${lab.toLowerCase()}; ${why(c)}.` }));
  }
  // Y las cartas con más sinergia que no tienes, aunque el esqueleto esté completo.
  if (edh) synergyCards(edh, deck.cmds, inDeck).filter(x => !sugg.some(y => y.c === x.c)).slice(0, 6)
    .forEach(x => sugg.push({ c: x.c, syn: `sinergia +${pctTxt(x.e.synergy)}`, motivo: `Se juega en el ${pctTxt(x.e.inclusion)} de los mazos de tu comandante, mucho más que con otros.` }));
  const weak = [...deck.cards.values()].map(e => e.c).filter(c => !A.isLand(c) && !A.isBasic(c)).sort((a, b) => fit(b) - fit(a)).slice(0, Math.max(4, sugg.length));
  const weakWhy = c => { const e = em && A.edhOf(em, c); return em ? (e ? `Solo en el ${pctTxt(e.inclusion)} de los mazos de tu comandante${e.synergy < 0 ? ", sinergia negativa" : ""}.` : "Casi nadie la juega con tu comandante.") : `Poco jugada en Commander (${c.rank >= 99999 ? "sin ranking" : "#" + c.rank}).`; };
  out.innerHTML = `<p style="margin:0">${edh ? `Sugerencias calculadas con el esqueleto del mazo y los datos de EDHREC de tu comandante: primero lo que encaja con él, no solo lo más popular.` : "Sugerencias calculadas con el esqueleto del mazo y la popularidad de cada carta (EDHREC no tiene datos de este comandante)."}</p>
    <div class="sugg"><div><div class="eyebrow">Candidatas a cortar</div>${weak.map(c => sugHTML({ c, motivo: weakWhy(c) }, "cut")).join("")}</div>
    <div><div class="eyebrow">Añadir</div>${sugg.map(x => sugHTML(x, "add")).join("") || '<p class="muted">El esqueleto ya cumple las cifras recomendadas.</p>'}</div></div>`;
};

/* ---------- ajustar a 100 ---------- */
// Si el mazo tiene más de 100 cartas (por ejemplo, porque has añadido ideas), propone qué quitar y por qué.
// Sin IA: esqueleto, EDHREC de tu comandante, combos y coste (js/trim.js). Nada se quita hasta que lo confirmas.
let trim = null;
async function runTrim() {
  const out = $("#aiOut");
  if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  const total = A.analyze(deck).total;
  if (total <= 100) { out.innerHTML = `<p style="margin:0">El mazo tiene ${total} cartas: no sobra ninguna.${total < 100 ? ` Faltan ${100 - total}; prueba «Sugerencias rápidas».` : ""}</p>`; return; }
  $("#aiPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  out.innerHTML = thinking("Mirando qué cartas encajan menos con tu comandante…");
  const edh = await edhFor(deck.cmds);
  const r = Trim.trimPlan(deck, { edh: edhMap(edh), words: A.synergyWords(deck.cmds), combos: comboKey === A.deckToText(deck) ? comboData : null });
  trim = { list: [...r.picks.map(x => ({ ...x, on: true })), ...r.alts.map(x => ({ ...x, on: false }))], over: r.over, edh: !!edh, firstAlt: r.alts.length ? r.picks.length : -1 };
  renderTrim();
}
function renderTrim() {
  const out = $("#aiOut"); if (!trim) return;
  const sel = trim.list.filter(x => x.on).reduce((n, x) => n + x.q, 0);
  const row = (x, k) => `<label class="sug${x.on ? "" : " off"}">${x.c.small ? `<img class="th" src="${esc(x.c.small)}" alt="" loading="lazy">` : '<span class="th"></span>'}
      <span>${nameBtn(x.c)}${x.q > 1 ? ` <span class="qn">×${x.q}</span>` : ""} ${manaHTML(x.c.cost)}${x.forced ? ' <span class="tag no">obligatoria</span>' : ""}</span>
      <input type="checkbox" data-trim="${k}"${x.on ? " checked" : ""} aria-label="Quitar ${esc(x.c.name)}"><span class="why">${esc(x.motivo)}</span></label>`;
  out.innerHTML = `<p style="margin:0">Tu mazo tiene <b>${trim.over + 100}</b> cartas: sobran <b>${trim.over}</b>. Te propongo quitar estas${trim.edh ? ", mirando qué juega la gente con tu comandante (EDHREC)," : ""} sin dejar cojo el esqueleto (tierras, ramp, robo, interacción) y sin tocar las piezas de tus combos. Desmarca las que quieras conservar y marca otras de abajo.</p>
    <div class="trimlist">${trim.list.map((x, k) => k === trim.firstAlt ? `<div class="eyebrow" style="margin-top:10px">Otras que podrías quitar</div>${row(x, k)}` : row(x, k)).join("")}</div>
    <div class="trimsum"><span class="grow small ${sel === trim.over ? "ok" : "lo"}">Marcadas: ${sel} de ${trim.over}${sel > trim.over ? ` (te quedarías con ${100 - (sel - trim.over)})` : sel < trim.over ? ` (aún sobrarían ${trim.over - sel})` : " · el mazo queda en 100"}</span>
      <button class="btn primary" id="trimApply"${sel ? "" : " disabled"}>Quitar las marcadas</button></div>`;
}
$("#btnTrim").onclick = runTrim;
document.addEventListener("click", e => { if (e.target.closest("[data-trimgo]")) { e.preventDefault(); runTrim(); } });
$("#aiOut").addEventListener("change", e => {
  const cb = e.target.closest("[data-trim]"); if (!cb || !trim) return;
  trim.list[+cb.dataset.trim].on = cb.checked; renderTrim();
});
$("#aiOut").addEventListener("click", e => {
  if (e.target.closest(".trimlist .cn")) { e.preventDefault(); return; } // el nombre abre la carta, no marca la casilla
  if (!e.target.closest("#trimApply") || !trim) return;
  const gone = [];
  for (const x of trim.list.filter(y => y.on)) {
    const k = A.key(x.c), en = deck.cards.get(k); if (!en) continue;
    const q = Math.min(x.q, en.q);
    if (en.q - q <= 0) deck.cards.delete(k); else en.q -= q;
    gone.push(q > 1 ? `${q} ${x.c.name}` : x.c.name);
  }
  trim = null; syncText(); render();
  const total = A.analyze(deck).total;
  $("#aiOut").innerHTML = `<p style="margin:0" class="${total === 100 ? "ok" : "lo"}">Quitadas ${gone.length} ${gone.length === 1 ? "carta" : "cartas"}: ${esc(gone.join(", "))}. El mazo tiene ahora ${total} cartas.</p><p class="muted small" style="margin:6px 0 0">Si está en «Mis mazos», pulsa «Guardar cambios» para guardarlo (la versión anterior queda en su historial).</p>`;
});

/* ---------- mazo a presupuesto ---------- */
let swaps = [];
$("#btnBudget").onclick = () => {
  const out = $("#aiOut");
  if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  const s = A.analyze(deck), def = Math.max(10, Math.round(s.price * 0.5 / 10) * 10);
  out.innerHTML = `<div class="budget">
    <p style="margin:0">Ahora el mazo cuesta unos <b>${money(s.price)}</b>. ¿Hasta cuánto quieres gastar?</p>
    <div class="row">
      <label class="f inline" for="budgetMax">Precio máximo <input type="number" id="budgetMax" min="0" step="5" value="${def}" style="width:110px"> ${symbol()}</label>
      <button class="btn primary" id="budgetGo">Calcular cambios</button>
      <button class="btn ai" id="budgetAI">Con IA</button>
    </div>
    <p class="muted small" style="margin:0">Sin IA: cambia las cartas más caras por las más jugadas que cumplen la misma función (ramp, robo, removal…) y cuestan mucho menos. Con IA: Claude elige los cambios teniendo en cuenta la sinergia con tu comandante. Ningún cambio se aplica hasta que lo pulses.</p>
    <div id="budgetOut"></div></div>`;
  $("#budgetMax").focus();
};
const budgetTarget = () => { const v = parseFloat(String($("#budgetMax").value).replace(",", ".")); return isFinite(v) && v >= 0 ? v : null; };
async function budgetNoAI() {
  const bo = $("#budgetOut"), target = budgetTarget();
  if (target === null) { bo.innerHTML = '<p class="lo">Escribe un precio máximo.</p>'; return; }
  bo.innerHTML = thinking("Buscando alternativas baratas en tus colores…");
  const ci = A.ciUnion(deck.cmds), cap = Math.max(1, Math.round(target / 40));
  let pool;
  try {
    const base = `${SF.ciQuery(ci)} legal:commander -t:basic game:paper ${currency()}<=${cap}`, words = A.synergyWords(deck.cmds).filter(w => /^[a-z]+$/.test(w));
    pool = [...await SF.poolFor(ci), ...await SF.search(base, { pages: 3 }).catch(() => []),
      ...(words.length ? await SF.search(`${base} (${words.slice(0, 4).map(w => `t:${w} or o:${w}`).join(" or ")})`, { pages: 1 }).catch(() => []) : [])];
  } catch { bo.innerHTML = '<p class="no">No se pudo consultar Scryfall.</p>'; return; }
  const edh = await edhFor(deck.cmds);
  if (edh) pool.push(...[...edh.cards.values()].map(e => SF.cached(e.name)).filter(Boolean));
  const r = A.budgetSwaps(deck, pool, target, await getBasics().catch(() => ({})), { edh: edhMap(edh) });
  showSwaps(r, target);
}
async function budgetWithAI() {
  const bo = $("#budgetOut"), target = budgetTarget();
  if (target === null) { bo.innerHTML = '<p class="lo">Escribe un precio máximo.</p>'; return; }
  if (!(await aiReady(bo))) return;
  const s = deckStats(), btn = $("#budgetAI"); btn.disabled = true;
  bo.innerHTML = thinking("Claude está buscando alternativas baratas…");
  const edh = await edhFor(deck.cmds);
  const exp = [...deck.cards.values()].map(e => e.c).filter(c => !A.isBasic(c) && c.price >= 0.5).sort((a, b) => b.price - a.price).slice(0, 40);
  const prompt = `Abarata este mazo de Commander sin perder su plan de juego.
Precio actual: ${Math.round(s.price)}; objetivo: ${Math.round(target)} como máximo (precios en ${currencyName()}).
${deckBrief(s)}
Cartas más caras (precio por unidad): ${exp.map(c => `${c.name} (${c.price.toFixed(2)})`).join(", ")}
${synergyBrief(edh, deck.cmds, deck.cards, { prices: true, maxPrice: Math.max(1, target / 50) })}
Propón cambios uno a uno: quita una carta cara y pon otra mucho más barata que cumpla la misma función en el mazo y encaje con el comandante. Empieza por las más caras y para cuando el total baje del objetivo. No toques las tierras básicas. Para sustituir, prefiere cartas baratas con sinergia con el comandante antes que staples genéricos.
Responde SOLO con JSON, con esta forma exacta:
{"resumen":"1-2 frases sobre cómo queda el mazo","cambios":[{"quitar":"Nombre exacto en inglés","poner":"Nombre exacto en inglés","motivo":"breve: qué función cumple igual"}]}
Reglas: "quitar" debe estar en la lista. "poner" debe ser legal en Commander, estar dentro de la identidad de color ${s.ci || "incolora"}, no estar ya en la lista y costar menos de la mitad que la carta que sustituye.`;
  try {
    const r = await AI.askJSON(prompt, { effort: "medium", action: "presupuesto" });
    const raw = Array.isArray(r.cambios) ? r.cambios : [];
    await SF.collection(raw.flatMap(x => [String(x.quitar || ""), String(x.poner || "")]), { fuzzyLimit: 10 }).catch(() => {});
    const used = new Set(), list = []; let total = s.price, dropped = 0;
    for (const x of raw) {
      const o = SF.cached(String(x.quitar || "")), n = SF.cached(String(x.poner || ""));
      const ok = o && n && deck.cards.has(A.key(o)) && !used.has(A.key(o)) && n.legal && !deck.cards.has(A.key(n)) && !used.has(A.key(n))
        && (!deck.cmds.length || A.subsetCI(n.ci, s.ci)) && n.price > 0 && n.price < o.price;
      if (!ok) { dropped++; continue; }
      used.add(A.key(o)); used.add(A.key(n));
      list.push({ out: o, in: n, save: o.price - n.price, why: String(x.motivo || "") }); total -= o.price - n.price;
    }
    showSwaps({ swaps: list, from: s.price, to: total }, target, `<p style="margin:0">${esc(r.resumen || "")}</p>`
      + (dropped ? `<p class="muted small" style="margin:0">${dropped} propuesta(s) descartadas por no existir, no ser legales, salirse de tus colores o no ser más baratas.</p>` : ""));
  } catch (e) { bo.innerHTML = `<p class="no">${esc(AI.errMsg(e))}</p>`; }
  finally { btn.disabled = false; }
}
const thumb = c => c.small ? `<img class="th" src="${esc(c.small)}" alt="" loading="lazy">` : '<span class="th"></span>';
function showSwaps(r, target, intro = "") {
  swaps = r.swaps;
  const bo = $("#budgetOut");
  if (!swaps.length) {
    bo.innerHTML = intro + (r.from <= target ? `<p class="ok" style="margin:0">El mazo ya cuesta ${money(r.from)}, por debajo de ${money(target)}.</p>`
      : '<p class="lo" style="margin:0">No he encontrado alternativas baratas con la misma función. Prueba con un objetivo más alto o con la IA.</p>');
    return;
  }
  bo.innerHTML = `${intro}<p style="margin:0">${swaps.length} ${swaps.length === 1 ? "cambio" : "cambios"}: de <b>${money(r.from)}</b> a <b>${money(r.to)}</b> (objetivo ${money(target)}).${r.to > target ? ' <span class="lo">No llega al objetivo con cambios de la misma función; puedes quitar más a mano.</span>' : ""}</p>
    <div class="swaps">${swaps.map((x, i) => `<div class="swap">
      <div class="sw">${thumb(x.out)}<span class="sn">${nameBtn(x.out)}<span class="muted small mono">${cardMoney(x.out)}</span></span></div>
      <span class="arrow" aria-hidden="true">→</span>
      <div class="sw">${thumb(x.in)}<span class="sn">${nameBtn(x.in)}<span class="muted small mono">${cardMoney(x.in)}</span></span></div>
      <button class="btn sm" data-swap="${i}">Cambiar</button>
      ${x.why ? `<span class="why">${esc(x.why)}</span>` : `<span class="why">Ahorras ${money(x.save, 2)}${x.in.rank < 99999 ? ` · #${x.in.rank} en EDHREC` : ""}</span>`}</div>`).join("")}</div>
    <div class="row"><button class="btn primary" id="swapAll">Aplicar todos</button></div>`;
}
function applySwap(i) {
  const x = swaps[i]; if (!x) return false;
  if (!deck.cards.has(A.key(x.out))) return false;
  removeFromDeck(x.out); addToDeck(x.in); return true;
}
$("#aiOut").addEventListener("click", e => {
  if (e.target.closest("#budgetGo")) { budgetNoAI(); return; }
  if (e.target.closest("#budgetAI")) { budgetWithAI(); return; }
  const all = e.target.closest("#swapAll");
  const one = e.target.closest("[data-swap]");
  if (!all && !one) return;
  const btns = all ? [...$("#budgetOut").querySelectorAll("[data-swap]:not(:disabled)")] : [one];
  let n = 0;
  for (const b of btns) { if (applySwap(+b.dataset.swap)) n++; b.disabled = true; b.textContent = "Hecho"; b.closest(".swap").classList.add("done"); }
  if (all) all.disabled = true;
  syncText(); render(); if (n) toast(n === 1 ? "Cambio aplicado" : `${n} cambios aplicados`);
});
$("#aiOut").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "budgetMax") budgetNoAI(); });

/* ---------- mejorar con tu colección ---------- */
// Sin IA: cambia las cartas que peor encajan con tu comandante por cartas de tu colección que cumplen la misma función
// y encajan mejor (EDHREC, temas del comandante y popularidad). No toca las piezas de tus combos. Nada se aplica sin pulsar.
let colSwaps = [];
$("#btnColImprove").onclick = async () => {
  const out = $("#aiOut");
  if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  if (!Owned.hasCollection()) { out.innerHTML = '<p class="lo" style="margin:0">Para mejorar el mazo con tus cartas hace falta tu colección: añádela en <a href="#coleccion">Colección</a> (puedes importar la lista de ManaBox).</p>'; return; }
  const btn = $("#btnColImprove"); btn.disabled = true;
  out.innerHTML = thinking("Mirando tu colección y qué juega la gente con tu comandante…");
  try {
    const ci = A.ciUnion(deck.cmds);
    const [owned, edh] = await Promise.all([Owned.ownedCards(ci), edhFor(deck.cmds)]);
    const em = edhMap(edh), keep = new Set();
    if (comboKey === A.deckToText(deck) && comboData) for (const v of comboData.included || []) for (const c of v.cards || []) keep.add(A.key(c));
    colSwaps = A.collectionSwaps(deck, owned, { edh: em, keep });
    const inDeck = c => deck.cards.has(A.key(c)) || deck.cmds.some(x => x.name === c.name);
    const fits = owned.filter(c => !inDeck(c)).length;
    const why = c => { const e = em && A.edhOf(em, c); return e ? `en el ${pctTxt(e.inclusion)} de los mazos de tu comandante${e.synergy >= 0.05 ? `, sinergia +${pctTxt(e.synergy)}` : e.synergy < 0 ? ", sinergia negativa" : ""}` : em ? "casi nadie la juega con tu comandante" : (c.rank < 99999 ? `#${c.rank} en EDHREC` : "sin ranking en EDHREC"); };
    if (!colSwaps.length) {
      out.innerHTML = `<p style="margin:0">No tienes en tu colección ninguna carta que mejore este mazo.</p><p class="muted small" style="margin:6px 0 0">${fits ? `He mirado ${fits.toLocaleString("es-ES")} ${fits === 1 ? "carta tuya" : "cartas tuyas"} de los colores de tu comandante que no están en el mazo: ninguna cumple la misma función que una del mazo y encaja claramente mejor${edh ? " con él según EDHREC" : ""}.` : 'Ninguna carta de tu colección es de los colores de tu comandante sin estar ya en el mazo. Añade más cartas en <a href="#coleccion">Colección</a>.'}</p>`;
      return;
    }
    out.innerHTML = `<p style="margin:0">Con cartas que ya tienes, ${colSwaps.length === 1 ? "este cambio mejora" : `estos ${colSwaps.length} cambios mejoran`} el mazo: cada carta tuya cumple la misma función (ramp, robo, removal, tierra…) que la que sale y encaja mejor con tu comandante${edh ? " según lo que juega la gente con él en EDHREC" : ""}. No toco las piezas de tus combos.</p>
      <div class="swaps">${colSwaps.map((x, i) => `<div class="swap">
        <div class="sw">${thumb(x.out)}<span class="sn">${nameBtn(x.out)}<span class="muted small">${esc(why(x.out))}</span></span></div>
        <span class="arrow" aria-hidden="true">→</span>
        <div class="sw">${thumb(x.in)}<span class="sn">${nameBtn(x.in)}${x.in.gc && !x.out.gc ? ' <span class="tag no" title="Puede subir el bracket del mazo">Game Changer</span>' : ""}<span class="muted small">${esc(why(x.in))}</span></span></div>
        <button class="btn sm" data-colswap="${i}">Cambiar</button></div>`).join("")}</div>
      <div class="row"><button class="btn primary" id="colSwapAll">Aplicar todos</button></div>
      <p class="muted small" style="margin:0">Mira ${fits.toLocaleString("es-ES")} ${fits === 1 ? "carta tuya" : "cartas tuyas"} de tus colores que no están en el mazo. Nada cambia hasta que lo pulses.</p>`;
  } catch (e) { out.innerHTML = `<p class="no">No se pudo mirar tu colección: ${esc(e.message || e)}</p>`; }
  finally { btn.disabled = false; }
};
$("#aiOut").addEventListener("click", e => {
  const all = e.target.closest("#colSwapAll"), one = e.target.closest("[data-colswap]");
  if (!all && !one) return;
  const btns = all ? [...$("#aiOut").querySelectorAll("[data-colswap]:not(:disabled)")] : [one];
  let n = 0;
  for (const b of btns) {
    const x = colSwaps[+b.dataset.colswap];
    if (x && deck.cards.has(A.key(x.out))) { removeFromDeck(x.out); addToDeck(x.in); n++; }
    b.disabled = true; b.textContent = "Hecho"; b.closest(".swap").classList.add("done");
  }
  if (all) all.disabled = true;
  syncText(); render(); if (n) toast(n === 1 ? "Cambio aplicado" : `${n} cambios aplicados`);
});

function mdHTML(t) {
  const lines = esc(t).split(/\n/); let h = "", inUl = false;
  const inline = x => x.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
  for (const l of lines) {
    if (/^\s*[-*•]\s+/.test(l)) { if (!inUl) { h += "<ul>"; inUl = true; } h += `<li>${inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>`; continue; }
    if (inUl) { h += "</ul>"; inUl = false; }
    if (/^#{1,4}\s/.test(l)) h += `<h4>${inline(l.replace(/^#+\s*/, ""))}</h4>`; else if (l.trim()) h += `<p>${inline(l)}</p>`;
  }
  return h + (inUl ? "</ul>" : "");
}
/* ---------- guía del mazo (IA) ---------- */
// Una guía para compartir (sustituye a la antigua «Radiografía»). Se puede copiar o guardar con el mazo de
// Mis mazos; guardada, se ve también en el enlace compartido.
let lastGuide = "";
$("#btnGuide").onclick = async () => {
  const out = $("#aiOut"); if (!deck.cards.size) { out.innerHTML = '<p class="lo">Primero analiza un mazo.</p>'; return; }
  if (!(await aiReady(out))) return;
  const s = deckStats(), ctl = new AbortController(), d = savedDeck();
  out.innerHTML = thinking("Claude está escribiendo la guía del mazo… suele tardar entre 20 y 60 segundos.") + '<div class="row"><button class="btn sm" id="stopG">Detener</button></div><div class="md guide" id="gmd"></div><div id="gact"></div>';
  $("#stopG").onclick = () => ctl.abort();
  const prompt = `Escribe la guía de este mazo de Commander para que otra persona sepa jugarlo bien. Usa estos apartados como títulos "## " y, dentro, párrafos cortos y viñetas:
## En una frase
## Cómo gana el mazo
## Qué buscar en el mulligan
## Primeros turnos (1-3)
## Medio juego
## Cómo cerrar la partida
## Cartas clave
## Combos y sinergias
## Ojo con…
## Consejos para jugarlo
Escribe los títulos exactamente así, sin añadir nada entre paréntesis. En «Cartas clave» pon de 5 a 8 cartas, cada una con por qué importa. En «Ojo con…», las amenazas y mesas que le cuestan y cómo jugar contra ellas.
Nombra cartas concretas de la lista con su nombre en inglés. Sé claro y práctico; entre 600 y 900 palabras. No inventes cartas que no estén en la lista.

${deckBrief(s)}`;
  let text = "";
  try {
    const r = await AI.ask(prompt, { signal: ctl.signal, effort: "medium", action: "guia", onText: ({ text: t }) => { out.querySelector(".status")?.remove(); $("#gmd").innerHTML = mdHTML(t); } });
    text = r.text;
  } catch (e) {
    out.querySelector(".status")?.remove();
    if (e.code !== "cancelled") { if (e.text) $("#gmd").innerHTML = mdHTML(e.text); out.insertAdjacentHTML("afterbegin", `<p class="no">${esc(AI.errMsg(e))}</p>`); }
    text = e.text || "";
  }
  $("#stopG")?.parentElement.remove();
  if (!text.trim()) return;
  lastGuide = text;
  $("#gact").innerHTML = `<div class="row" style="margin-top:8px"><button class="btn sm" data-guide="copy">Copiar guía</button>${d ? `<button class="btn sm primary" data-guide="save">Guardar con «${esc(d.name)}»</button>` : '<span class="muted small">Guarda el mazo en Mis mazos para guardar la guía con él (y que se vea en el enlace compartido).</span>'}</div>`;
};
$("#aiOut").addEventListener("click", e => {
  const b = e.target.closest("[data-guide]"); if (!b) return;
  if (b.dataset.guide === "copy") navigator.clipboard.writeText(lastGuide).then(() => toast("Guía copiada"), () => toast("No se pudo copiar"));
  else if (b.dataset.guide === "save") { const d = savedDeck(); if (d && Decks.setGuide(d.id, lastGuide)) { toast("Guía guardada con el mazo"); b.disabled = true; b.textContent = "Guardada"; renderSavedNote(); } }
});
const guideDlg = $("#guideDlg");
function openGuide(id) {
  const d = Decks.get(id); if (!d || !d.guide) return;
  const old = d.guide.forText && d.guide.forText !== d.text;
  $("#guideBody").innerHTML = `<div class="row between"><h3 style="margin:0">Guía de «${esc(d.name)}»</h3><button class="btn sm" data-gd="close">Cerrar</button></div>
    <p class="muted small" style="margin:0">Escrita con IA el ${new Date(d.guide.at).toLocaleDateString("es-ES")}.${old ? ' <span class="lo">El mazo ha cambiado desde entonces: puedes generarla de nuevo en Analizar con «Guía del mazo».</span>' : ""}</p>
    <div class="md guide">${mdHTML(d.guide.text)}</div>
    <div class="row"><button class="btn sm" data-gd="copy">Copiar guía</button><button class="btn sm danger" data-gd="del">Borrar guía</button></div>`;
  guideDlg.dataset.deck = id; guideDlg.showModal();
}
guideDlg.addEventListener("click", e => {
  if (e.target === guideDlg) { guideDlg.close(); return; }
  const b = e.target.closest("[data-gd]"); if (!b) return;
  const d = Decks.get(guideDlg.dataset.deck);
  if (b.dataset.gd === "close") guideDlg.close();
  else if (b.dataset.gd === "copy" && d && d.guide) navigator.clipboard.writeText(d.guide.text).then(() => toast("Guía copiada"), () => toast("No se pudo copiar"));
  else if (b.dataset.gd === "del" && d && confirm("¿Borrar la guía de este mazo?")) { Decks.setGuide(d.id, ""); guideDlg.close(); renderDecks(); renderSavedNote(); toast("Guía borrada"); }
});

/* ---------- Construir ---------- */
let bCmds = [null, null];
function showCmdPreview() {
  const list = bCmds.filter(Boolean), el = $("#cmdPreview");
  if (!list.length) { el.innerHTML = '<h3>Comandante</h3><p class="muted">Busca un comandante para ver su carta y su identidad de color.</p>'; return; }
  el.innerHTML = list.map(c => `<div class="cmdprev" style="margin-bottom:14px">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.name)}">` : ""}<div><div class="row between"><h3 style="margin:0">${esc(c.name)}</h3>${manaHTML(c.cost)}</div><div class="typeline">${esc(c.type)}${c.sub ? " — " + esc(c.sub) : ""} · ${c.rank >= 99999 ? "sin ranking" : "#" + c.rank} en EDHREC</div><div class="oracle">${esc(c.text)}</div></div></div>`).join("") +
    `<div class="eyebrow">Identidad de color</div>${pipsHTML(A.ciUnion(list))}`;
}
attachAC($("#bCmd"), { query: cmdQuery, onPick: (c, inp) => { inp.value = c.name; bCmds[0] = c; showCmdPreview(); } });
attachAC($("#bCmd2"), { query: cmdQuery, onPick: (c, inp) => { inp.value = c.name; bCmds[1] = c; showCmdPreview(); } });
async function readBuilder() {
  const names = [$("#bCmd").value.trim(), $("#bCmd2").value.trim()];
  if (names.some(Boolean)) await SF.collection(names.filter(Boolean)).catch(() => {});
  bCmds = names.map(n => n ? SF.cached(n) || null : null);
  showCmdPreview();
  // Presupuesto TOTAL del mazo (comandante incluido). Para elegir cartas se usa además un tope por carta
  // holgado (unas 4 veces la media) y, al final, fitBudget() cambia las más caras hasta bajar del total.
  const budgetTotal = Math.max(0, parseFloat(String($("#bBudget").value).replace(",", ".")) || 0);
  store.set("forja-construir-presupuesto", budgetTotal ? String(budgetTotal) : "");
  const cmds = bCmds.filter(Boolean);
  const budget = budgetTotal ? Math.max(0.5, budgetTotal / Math.max(1, 100 - cmds.length) * 4) : 0;
  const ownedMode = Owned.hasCollection() ? $("#bOwned").value : "";
  Owned.setMode($("#bOwned").value);
  return { cmds, theme: $("#bTheme").value.trim(), bracket: +$("#bBracket").value, budget, budgetTotal, ownedMode };
}
let basicsCache = null;
async function getBasics() {
  if (!basicsCache) { await SF.collection(Object.values(A.BASICS)); basicsCache = Object.fromEntries(Object.entries(A.BASICS).map(([k, n]) => [k, SF.cached(n)])); }
  return basicsCache;
}
async function autoFill(o, cards, st) {
  const ci = A.ciUnion(o.cmds);
  st.innerHTML = '<span class="spin"></span><span>Buscando las cartas más jugadas en estos colores…</span>';
  const pool = [...await SF.poolFor(ci)];
  st.innerHTML = '<span class="spin"></span><span>Buscando qué se juega con este comandante (EDHREC)…</span>';
  const edh = await edhFor(o.cmds);
  if (edh) pool.push(...[...edh.cards.values()].map(e => SF.cached(e.name)).filter(Boolean));
  const words = A.synergyWords(o.cmds, o.theme).filter(w => /^[a-z]+$/.test(w));
  const boosted = new Set();
  if (words.length) {
    const q = `${SF.ciQuery(ci)} legal:commander game:paper (${words.slice(0, 4).map(w => `t:${w} or o:${w}`).join(" or ")})`;
    (await SF.search(q, { pages: 2 }).catch(() => [])).forEach(c => { pool.push(c); boosted.add(A.key(c)); });
  }
  if (o.ownedMode) {
    st.innerHTML = '<span class="spin"></span><span>Leyendo tu colección…</span>';
    pool.push(...await Owned.ownedCards(ci));
  }
  return A.fillDeck(o.cmds, cards, o.fiesta ? pool.filter(Owned.owns) : pool, await getBasics(), { ...o, boosted, edh: edhMap(edh), owns: o.ownedMode ? Owned.owns : null, ownedOnly: o.ownedMode === "only" });
}
// Si el mazo se pasa del presupuesto total, cambia las cartas más caras por otras baratas con la misma
// función (lo mismo que «A presupuesto» de Analizar, sin IA). Devuelve { swaps, from, to } o null.
async function fitBudget(o, cards) {
  if (!o.budgetTotal) return null;
  const d = { cmds: o.cmds, cards }, from = A.analyze(d).price;
  if (from <= o.budgetTotal) return { swaps: 0, from, to: from };
  const ci = A.ciUnion(o.cmds), edh = await edhFor(o.cmds);
  let pool = [...await SF.poolFor(ci)];
  if (edh) pool.push(...[...edh.cards.values()].map(e => SF.cached(e.name)).filter(Boolean));
  if (o.ownedMode) pool.push(...await Owned.ownedCards(ci));
  if (o.ownedMode === "only") pool = pool.filter(Owned.owns); // solo cambios por cartas que tienes
  const basics = await getBasics().catch(() => ({}));
  let swaps = 0;
  for (let pass = 0; pass < 3 && A.analyze(d).price > o.budgetTotal; pass++) {
    const r = A.budgetSwaps(d, pool, o.budgetTotal, basics, { edh: edhMap(edh) });
    if (!r.swaps.length) break;
    for (const sw of r.swaps) {
      cards.delete(A.key(sw.out));
      const k = A.key(sw.in), e = cards.get(k); cards.set(k, { c: sw.in, q: (e ? e.q : 0) + 1 });
      swaps++;
    }
  }
  return { swaps, from, to: A.analyze(d).price };
}
const budgetNote = (o, fb) => !fb ? "" : fb.to <= o.budgetTotal
  ? ` Cuesta unos <b>${money(fb.to)}</b> de tu presupuesto de ${money(o.budgetTotal)}${fb.swaps ? ` (se cambiaron ${fb.swaps} cartas caras por alternativas baratas; antes costaba ${money(fb.from)})` : ""}.`
  : ` <span class="lo">Cuesta unos <b>${money(fb.to)}</b>: no se ha podido bajar de ${money(o.budgetTotal)} sin perder la función de las cartas${fb.swaps ? ` (ya se cambiaron ${fb.swaps})` : ""}${(() => { const c = o.cmds.reduce((a, x) => a + (x.price || 0), 0); return c >= o.budgetTotal * 0.2 ? `; solo el comandante ya cuesta ${money(c)}` : ""; })()}. Prueba «A presupuesto» en Analizar o sube el presupuesto.</span>`;
// Resumen de la colección para el mensaje final: cuántas tienes y qué te falta.
function ownedNote(o, cards) {
  if (!o.ownedMode) return "";
  const s = Owned.summary(cards), lands = [...cards.values()].reduce((n, e) => n + (A.isLand(e.c) ? e.q : 0), 0);
  return ` <b>Usa ${s.have} cartas de tu colección</b>; ${s.missing.length ? `te faltan ${s.missing.reduce((n, m) => n + m.q, 0)} (unos ${money(s.price)}). En el panel «Tu colección» de abajo puedes pasarlas a tu lista de deseos.` : "las tienes todas."}`
    + (o.ownedMode === "only" && lands > 42 ? ` <span class="lo">Tu colección no da para más cartas de juego en estos colores, así que el resto son tierras básicas (${lands} tierras): añade cartas a mano o usa «Primero las que tengo».</span>` : "");
}
function loadBuilt(cmds, cards, note, id = null) {
  restoring = false; userDeck = true;
  deck = { cmds, cards, unknown: [], illegal: [] }; setDeckId(id); syncText(); render();
  $("#aiOut").innerHTML = note ? `<div>${note}</div>` : "";
  location.hash = "analizar";
}
const bracketRule = document.createElement("small");
bracketRule.className = "muted";
$("#bBracket").after(bracketRule);
for (const option of $("#bBracket").options) {
  option.dataset.rule = option.textContent.match(/\((.+)\)/)?.[1] || "";
  option.textContent = option.textContent.split(" (")[0];
}
function showBracketRule() {
  bracketRule.textContent = $("#bBracket").selectedOptions[0]?.dataset.rule || "";
}
$("#bBracket").addEventListener("change", showBracketRule);
showBracketRule();
$("#btnGenAuto").onclick = async () => {
  const st = $("#genStatus"), o = await readBuilder();
  if (!o.cmds.length) { st.innerHTML = '<span class="no">Elige un comandante de la lista.</span>'; return; }
  try {
    const cards = await autoFill(o, new Map(), st);
    st.innerHTML = o.budgetTotal ? '<span class="spin"></span><span>Ajustando al presupuesto…</span>' : "";
    const fb = await fitBudget(o, cards); st.innerHTML = "";
    loadBuilt(o.cmds, cards, `<p class="muted" style="margin:0">Mazo generado automáticamente con lo que más se juega con este comandante (EDHREC) y las cuotas de ramp, robo e interacción${o.theme ? `, priorizando «${esc(o.theme)}»` : ""}. Usa «Optimizar con IA» para afinar la sinergia.${budgetNote(o, fb)}${ownedNote(o, cards)}</p>`);
  } catch (e) { st.innerHTML = `<span class="no">No se pudo consultar Scryfall: ${esc(e.message || e)}</span>`; }
};
$("#btnGenAI").onclick = async () => {
  const st = $("#genStatus"), o = await readBuilder();
  if (!o.cmds.length) { st.innerHTML = '<span class="no">Elige un comandante de la lista.</span>'; return; }
  if (!(await aiReady(st))) return;
  await genAI(o, st, $("#btnGenAI"));
};
// Bulk: carta barata (las básicas siempre; sin precio conocido, también).
// Genera el mazo con Claude. `o.fiesta` (FIESTA): solo cartas de tu colección, sin proponer novedades ni de EDHREC.
// `fiesta`: { name, why } para el título del resultado.
async function genAI(o, st, btn, fiesta = null) {
  const ci = A.ciUnion(o.cmds), ctl = new AbortController();
  st.innerHTML = '<span class="spin"></span><span class="msg">Claude está pensando el mazo… suele tardar entre 30 y 90 segundos.</span><button class="btn sm" id="stopGen">Detener</button>';
  $("#stopGen").onclick = () => ctl.abort(); btn.disabled = true;
  const cmdTxt = o.cmds.map(c => `${c.name} (${c.type}${c.sub ? " — " + c.sub : ""}): ${c.text}`).join("\n");
  // Con «Mi colección», Claude recibe tus cartas de estos colores (las que mejor encajan primero).
  let ownedBrief = "";
  if (o.ownedMode) {
    const edhO = await edhFor(o.cmds), words = A.synergyWords(o.cmds, o.theme), sc = c => A.fitScore(c, { edh: edhMap(edhO), words });
    const mine = (await Owned.ownedCards(ci)).sort((a, b) => sc(a) - sc(b)).slice(0, 250);
    ownedBrief = mine.length ? (o.fiesta
      ? `COLECCIÓN: usa SOLO cartas de esta lista (más tierras básicas). Son las cartas que tiene el jugador en estos colores (las que mejor encajan primero); no hay más: ${mine.map(c => c.name).join(", ")}.`
      : o.ownedMode === "only"
      ? `COLECCIÓN: usa SOLO cartas de esta lista (más tierras básicas), que son las que tiene el jugador en estos colores: ${mine.map(c => c.name).join(", ")}.`
      : `COLECCIÓN: el jugador tiene estas cartas en estos colores; úsalas siempre que encajen y añade otras solo cuando aporten claramente más: ${mine.map(c => c.name).join(", ")}.`) : "";
  }
  const brDesc = Brk.BRIEF[o.bracket];
  const prompt = `Construye un mazo de Commander completo para:
${cmdTxt}
Identidad de color: ${ci || "incolora"}.
Tema: ${o.theme || "la estrategia más fuerte y divertida para este comandante"}.
Nivel: ${brDesc}.
${o.budgetTotal ? `Presupuesto: el mazo COMPLETO (comandante incluido) debe costar como máximo ${o.budgetTotal} ${currencyName()} en total; el comandante cuesta ${o.cmds.reduce((a, c) => a + (c.price || 0), 0).toFixed(2)}. Reparte el dinero: casi todo cartas baratas y, como mucho, unas pocas piezas clave más caras.` : ""}
${o.fiesta ? "" : await newsBrief(ci)}
${ownedBrief}
${o.fiesta ? "" : synergyBrief(await edhFor(o.cmds), o.cmds, new Map(), { max: 50, maxPrice: o.budget || 0 })}
Esqueleto: 36-37 tierras en total, unas 10 piezas de ramp, 10 de robo, 8-10 de interacción y 2-3 barridos, más sinergia y formas de ganar. ${SYN_RULE}
Responde SOLO con JSON con esta forma exacta:
{"nombre":"nombre corto del mazo","estrategia":"2-3 frases","cartas":["Sol Ring","Command Tower","..."],"basicas":{"Forest":10}}
"cartas" son las cartas no básicas, cada una una sola vez, con el nombre oficial en inglés, sin el comandante. "basicas" son las tierras básicas y cuántas de cada una. cartas + basicas deben sumar exactamente ${100 - o.cmds.length}. Todas legales en Commander y dentro de la identidad de color.`;
  try {
    const r = await AI.askJSON(prompt, { signal: ctl.signal, effort: "medium", action: "generar", onText: ({ text }) => { const m = st.querySelector(".msg"); const n = (text.match(/",/g) || []).length; if (m && n > 2) m.textContent = `Escribiendo la lista… (${n} cartas)`; } });
    st.querySelector(".msg") && (st.querySelector(".msg").textContent = "Comprobando las cartas en Scryfall…");
    const names = (Array.isArray(r.cartas) ? r.cartas : []).map(String);
    const basicsObj = r.basicas && typeof r.basicas === "object" ? r.basicas : {};
    await SF.collection([...names, ...Object.keys(basicsObj)]);
    const cards = new Map(), rejected = [], room = Brk.gate(o.bracket, o.cmds);
    for (const n of names) {
      const c = SF.cached(n);
      if (!c || !c.legal || o.cmds.some(x => x.name === c.name) || !A.subsetCI(c.ci, ci) || cards.has(A.key(c)) || (o.ownedMode === "only" && !Owned.owns(c)) || !room.fits(c)) { rejected.push(n); continue; }
      cards.set(A.key(c), { c, q: 1 }); room.add(c);
    }
    for (const [n, q] of Object.entries(basicsObj)) { const c = SF.cached(n), k = Math.max(0, Math.min(40, parseInt(q) || 0)); if (c && k && A.isBasic(c) && A.subsetCI(c.ci, ci)) cards.set(A.key(c), { c, q: k }); }
    const before = [...cards.values()].reduce((a, e) => a + e.q, 0);
    await autoFill(o, cards, st);
    const after = [...cards.values()].reduce((a, e) => a + e.q, 0);
    st.innerHTML = o.budgetTotal ? '<span class="spin"></span><span>Ajustando al presupuesto…</span>' : "";
    const fb = await fitBudget(o, cards);
    st.innerHTML = "";
    loadBuilt(o.cmds, cards, `${fiesta ? `<p class="small" style="margin:0 0 4px"><span class="tag new">🎉 Fiesta</span> La IA ha elegido a <b>${esc(fiesta.name)}</b> de tu colección${fiesta.why ? `: ${esc(fiesta.why)}` : "."} Solo lleva cartas de tu colección.</p>` : ""}<p style="margin:0"><strong class="grade" style="font-family:var(--f-display);font-weight:400;font-size:18px">${esc(r.nombre || "Mazo generado")}</strong></p><p style="margin:4px 0 0">${esc(r.estrategia)}</p>${rejected.length || after !== before ? `<p class="muted small" style="margin:6px 0 0">${rejected.length ? `Descartadas ${rejected.length} cartas que no valen o se pasan del bracket (${rejected.slice(0, 6).map(esc).join(", ")}${rejected.length > 6 ? "…" : ""}). ` : ""}${after > before ? `Completado con ${after - before} cartas automáticas para llegar a ${100 - o.cmds.length}.` : ""}</p>` : ""}${fb ? `<p class="small" style="margin:6px 0 0">${budgetNote(o, fb).trim()}</p>` : ""}${o.ownedMode ? `<p class="small" style="margin:6px 0 0">${ownedNote(o, cards).trim()}</p>` : ""}`);
  } catch (e) { st.innerHTML = e && e.code === "cancelled" ? '<span class="muted">Generación detenida.</span>' : `<span class="no">${esc(AI.errMsg(e))}</span>`; }
  finally { btn.disabled = false; }
}
// 🎉 FIESTA: la IA elige un comandante de tu colección (de los que tienen bastantes cartas baratas tuyas en sus
// colores) y le monta el mazo solo con cartas de tu colección (tu bulk), más tierras básicas.
const FIESTA_KEY = "forja-fiesta-elegidos";
$("#btnFiesta").onclick = async () => {
  const st = $("#genStatus"), btn = $("#btnFiesta");
  if (!Owned.hasCollection()) { st.innerHTML = '<span class="no">Para la fiesta hace falta tu colección: añade tus cartas en <a href="#coleccion">Colección</a>.</span>'; return; }
  if (!(await aiReady(st))) return;
  btn.disabled = true;
  try {
    st.innerHTML = '<span class="spin"></span><span>Mirando tu colección…</span>';
    const all = await Owned.ownedCards("WUBRG");
    // Comandantes tuyos con al menos 40 cartas tuyas en sus colores (con las básicas, llega para 99).
    const cands = all.filter(c => c.isCmd).map(c => ({ c, n: all.filter(x => x.name !== c.name && A.subsetCI(x.ci, c.ci)).length }))
      .filter(x => x.n >= 40).sort((a, b) => b.n - a.n).slice(0, 40);
    if (!cands.length) { st.innerHTML = `<span class="lo">Ninguno de tus comandantes tiene al menos 40 cartas tuyas en sus colores. Añade más cartas en <a href="#coleccion">Colección</a>.</span>`; return; }
    // Para que no salga siempre el mismo: los 5 últimos que eligió quedan fuera mientras haya al menos 3 más.
    const seen = (() => { try { const v = JSON.parse(store.get(FIESTA_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } })();
    const fresh = cands.filter(x => !seen.includes(x.c.name));
    if (fresh.length >= 3) cands.splice(0, cands.length, ...fresh);
    for (let i = cands.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [cands[i], cands[k]] = [cands[k], cands[i]]; } // en otro orden cada vez
    st.innerHTML = '<span class="spin"></span><span>🎉 La IA está eligiendo comandante…</span>';
    const r = await AI.askJSON(`Modo FIESTA: un jugador quiere que le sorprendas con un mazo de Commander hecho solo con las cartas de su colección (su bulk).
Elige UNO de estos comandantes de su colección: el que dé el mazo más divertido y con más personalidad (no hace falta que sea el más fuerte) con las cartas que tiene en sus colores. Entre paréntesis, cuántas cartas tiene en sus colores.
${cands.map(x => `- ${x.c.name} [${x.c.ci || "incoloro"}] (${x.n} cartas): ${String(x.c.text || "").replace(/\s+/g, " ").slice(0, 160)}`).join("\n")}
Responde SOLO con JSON: {"comandante":"nombre exacto de la lista","tema":"tema o estrategia en pocas palabras","porque":"una frase divertida en español de por qué"}`, { effort: "low", action: "fiesta" });
    const pick = cands.find(x => x.c.name === String(r.comandante || "").trim()) || cands[0];
    store.set(FIESTA_KEY, JSON.stringify([pick.c.name, ...seen.filter(n => n !== pick.c.name)].slice(0, 5)));
    $("#bCmd").value = pick.c.name; $("#bCmd2").value = ""; $("#bTheme").value = String(r.tema || "").slice(0, 120);
    const o = await readBuilder();
    Object.assign(o, { ownedMode: "only", fiesta: true, budget: 0, budgetTotal: 0 });
    await genAI(o, st, btn, { name: pick.c.name, why: String(r.porque || "").slice(0, 200) });
  } catch (e) { st.innerHTML = e && e.code === "cancelled" ? '<span class="muted">Fiesta cancelada.</span>' : `<span class="no">${esc(AI.errMsg(e))}</span>`; }
  finally { btn.disabled = false; }
};
async function renderNewCommanders() {
  const el = $("#newCmds"); el.innerHTML = thinking("Buscando comandantes nuevos…");
  const list = (await SF.newCommanders(120)).slice(0, 24);
  el.innerHTML = list.length ? list.map(c => `<div class="gc-item">${vcard(c)}<div class="meta"><span>${isPreview(c) ? '<span class="tag new">Preview</span>' : esc(c.released)}</span>${pipsHTML(c.ci)}</div><button class="btn sm" data-inspire="${esc(c.name)}">Ver mazos</button></div>`).join("") : '<p class="muted small">No se han podido cargar.</p>';
}
$("#newCmds").addEventListener("click", e => {
  const b = e.target.closest("[data-name]"); if (!b) return;
  const c = SF.cached(b.dataset.name); if (!c) return;
  bCmds = [c, null]; $("#bCmd").value = c.name; $("#bCmd2").value = ""; showCmdPreview();
  $("#bCmd").scrollIntoView({ behavior: "smooth", block: "center" });
});

/* ---------- moneda ---------- */
const curSel = $("#currency");
curSel.value = currency();
curSel.onchange = () => setCurrency(curSel.value);
function updateBudgetLabels() { $("#bBudgetSym").textContent = symbol(); }
$("#bBudget").value = store.get("forja-construir-presupuesto") || "";
updateBudgetLabels();
addEventListener("currencychange", () => {
  curSel.value = currency(); updateBudgetLabels(); render();
  if (!$("#view-mazos").hidden) { renderDecks(); if (!$("#commBox").hidden) renderCommunity(); }
});

/* ---------- contraseña de la IA ---------- */
const dlg = $("#passDlg");
function askPass() {
  return new Promise(res => {
    $("#passInput").value = AI.getPass(); dlg.showModal();
    dlg.addEventListener("close", () => { if (dlg.returnValue === "ok") AI.setPass($("#passInput").value.trim()); res(); }, { once: true });
  });
}
$("#btnPass").onclick = () => askPass();

const nameDlg = $("#nameDlg");
function askName(title, value, label = "Nombre del mazo") {
  return new Promise(res => {
    $("#nameTitle").textContent = title; $("#nameLabel").textContent = label; $("#nameInput").value = value || ""; nameDlg.returnValue = "";
    nameDlg.showModal(); $("#nameInput").select();
    // Se resuelve con el envío del formulario (inmediato) o, si se cierra con Esc, con cancel/close.
    let settled = false;
    const done = v => { if (settled) return; settled = true; res(v); };
    nameDlg.querySelector("form").addEventListener("submit", e => done(e.submitter && e.submitter.value === "ok" || !e.submitter ? $("#nameInput").value.trim() : null), { once: true });
    nameDlg.addEventListener("cancel", () => done(null), { once: true });
    nameDlg.addEventListener("close", () => done(nameDlg.returnValue === "ok" ? $("#nameInput").value.trim() : null), { once: true });
  });
}

/* ---------- navegación ---------- */
let cmdsLoaded = false;
// Una sola lista en memoria para el análisis, la colección y las pruebas.
function displayActive() {
  const section = location.hash.slice(1);
  const ready = !!deck.cards.size;
  $("#activeDeck").hidden = !ready || !["analizar","comparar","mano","simulador","coleccion"].includes(section);
  $("#playActive").hidden = !deck.cmds.length || !!deck.unknown.length || store.get("forja-deck") !== A.deckToText(deck);
  $("#activeName").textContent = (savedDeck()?.name || deck.cmds.map(c => c.name).join(" + ") || "Lista activa") +
    " · " + (lastStats?.total || 0) + " cartas";
  for (const link of $("#activeLinks").children)
    link.setAttribute("aria-current", link.hash === location.hash ? "page" : "false");
  if (section !== "mano" && section !== "simulador") return;
  const sim = section === "simulador";
  $("#testTitle").textContent = sim ? "Simulador" : "Probar mano";
  $("#testPrompt").textContent = sim ? "Elige un mazo para simular" : "Elige un mazo para robar siete";
  $("#testEmpty").hidden = ready;
  const drawRule = $("#gfDrawFirst").closest("label");
  const controls = sim ? $(".simopts") : $("#btnDraw").parentElement;
  if (drawRule.parentElement !== controls) controls.append(drawRule);
  $(".gfpanel").hidden = $("#gfLog").parentElement.hidden = !ready || sim;
  $("#simulation").parentElement.hidden = !ready || !sim;
  $(".gfcols").hidden = !ready;
}
const picker = $("#pickActive");
let pickSeq = 0;
$("#changeActive").onclick = $("#startPick").onclick = () => {
  $("#pickSaved").replaceChildren(new Option("Pegar una lista…", ""),
    ...Decks.list().map(d => new Option(d.name, d.id)));
  $("#pickList").value = $("#pickStatus").textContent = "";
  picker.showModal();
};
$("#exitPick").onclick = () => picker.close();
function pickBusy(value) {
  for (const id of ["usePick","samplePick","pickList","pickSaved"]) $("#" + id).disabled = value;
}
picker.onclose = () => { pickSeq++; pickBusy(false); };
$("#pickSaved").onchange = e => { $("#pickList").value = Decks.get(e.target.value)?.text || ""; };
$("#pickList").oninput = () => { $("#pickSaved").value = ""; };
$("#samplePick").onclick = () => {
  $("#pickSaved").value = "";
  $("#pickList").value = `Commander
1 Krenko, Mob Boss

Deck
1 Sol Ring
1 Arcane Signet
1 Goblin Chieftain
1 Goblin Warchief
1 Krenko's Command
1 Dragon Fodder
1 Goblin Matron
1 Goblin King
1 Skirk Prospector
1 Goblin Instigator
1 Lightning Bolt
1 Impact Tremors
1 Goblin Bombardment
1 Siege-Gang Commander
1 Swiftfoot Boots
1 Chaos Warp
1 Goblin Ringleader
1 Goblin Recruiter
1 Mogg War Marshal
1 Goblin Piledriver
1 Goblin War Strike
1 Goblin Trashmaster
1 Goblin Lackey
1 Goblin Rabblemaster
1 Goblin Chainwhirler
1 Goblin Grenade
1 Goblin Heelcutter
1 Goblin Cratermaker
1 Goblin Sharpshooter
1 Goblin Engineer
1 Goblin Welder
1 Goblin Bushwhacker
1 Goblin Wardriver
1 Goblin Sledder
1 Foundry Street Denizen
1 Legion Warboss
1 Battle Cry Goblin
1 Goblin Motivator
1 Goblin Arsonist
1 Goblin Fireslinger
1 Goblin War Drums
1 Goblin War Party
1 Goblin War Paint
1 Goblin Rally
1 Hordeling Outburst
1 Empty the Warrens
1 Beetleback Chief
1 Pashalik Mons
1 Shared Animosity
1 Mob Justice
1 Skullclamp
1 Herald's Horn
1 Vanquisher's Banner
1 Worn Powerstone
1 Mind Stone
1 Fire Diamond
1 Wayfarer's Bauble
1 Faithless Looting
1 Thrill of Possibility
1 Wheel of Misfortune
1 Abrade
1 Vandalblast
1 Blasphemous Act
36 Mountain`;
  $("#usePick").click();
};
$("#usePick").onclick = async () => {
  const text = $("#pickList").value.trim(), id = $("#pickSaved").value;
  const status = $("#pickStatus"), seq = ++pickSeq;
  if (!text) { status.textContent = "Selecciona un mazo o pega una lista."; return; }
  pickBusy(true);
  status.textContent = "Comprobando las cartas…";
  try {
    const parsed = A.parseList(text);
    if (parsed.cmd.length > 2 || parsed.cmd.some(c => c.qty !== 1) || parsed.main.length > 250 ||
        parsed.main.some(c => !Number.isSafeInteger(c.qty) || c.qty < 1 || c.qty > 1000)) {
      status.textContent = "Revisa las cantidades y la sección Commander."; return;
    }
    const next = await buildDeck(text, [], {fuzzyLimit:0});
    if (seq !== pickSeq || !picker.open) return;
    if (!next.cards.size || !next.cmds.length || next.unknown.length) {
      status.textContent = next.unknown.length ? "Revisa estas cartas: " + next.unknown.join(", ") : "Incluye la sección Commander y al menos una carta en Deck.";
      return;
    }
    if ((deck.cards.size || ["deckText","cmd1","cmd2"].some(k => $("#" + k).value.trim())) &&
        !confirm("¿Sustituir la lista activa de Analizar? Los cambios sin guardar se perderán.")) {
      status.textContent = "Se mantiene el mazo anterior."; return;
    }
    userDeck = true; restoring = false; deck = next; setDeckId(id || null);
    syncText(); render(); $("#aiOut").replaceChildren();
    picker.close();
    if (location.hash === "#comparar") showCompare();
    if (location.hash === "#coleccion") showCollection();
    if (location.hash === "#mano" || location.hash === "#simulador") showGoldfish();
    focusAnalysis();
  } catch { status.textContent = "No se pudo cargar la lista. Revisa la conexión y vuelve a intentarlo."; }
  finally { if (seq === pickSeq) pickBusy(false); }
};
function route() {
  if (picker.open) picker.close();
  displayActive();
  const views = ["inicio", "analizar", "construir", "guiado", "inspirarme", "buscar", "mazos", "comparar", "coleccion", "mano", "novedades", "admin", "sugerencias", "filtraciones", "ranking"];
  const h = location.hash.slice(1);
  // Enlace de un mazo compartido: #compartido/<id>
  const shared = /^compartido\/([0-9a-f-]{36})$/i.exec(h);
  $("#view-compartido").hidden = !shared;
  if (shared) {
    closeMenus();
    views.forEach(x => { $("#view-" + x).hidden = true; });
    document.querySelectorAll("nav.tabs a, .bnav [data-bview]").forEach(a => a.setAttribute("aria-current", "false"));
    showShared(shared[1]); return;
  }
  // #comunidad es la segunda pestaña de «Mis mazos». Sin pestaña (o una que no existe), Inicio.
  // #filtraciones tiene subpáginas: #filtraciones/mazos, #filtraciones/mazo/<id> y #filtraciones/set/<código>. #ranking tiene #ranking/mio.
  const v = h === "simulador" ? "mano" : h === "comunidad" ? "mazos" : /^filtraciones(\/|$)/.test(h) ? "filtraciones" : /^ranking(\/|$)/.test(h) ? "ranking" : views.includes(h) ? h : "inicio";
  views.forEach(x => { $("#view-" + x).hidden = x !== v; });
  // «Construir» cubre sus tres modos y recuerda el último que usaste.
  const tab = v === "guiado" || v === "inspirarme" ? "construir" : v;
  if (tab === "construir") { store.set("forja-construir-modo", v); $("#tabBuild").href = "#" + v; }
  $("#homeBuild").href = $("#tabBuild").getAttribute("href");
  $("#bnavBuild").href = $("#tabBuild").getAttribute("href");
  document.querySelectorAll("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.dataset.view === tab ? "page" : "false"));
  document.querySelectorAll("[data-buildmode]").forEach(a => a.setAttribute("aria-current", a.dataset.buildmode === v ? "page" : "false"));
  $("#tabMore").classList.toggle("cur", ["comparar", "mano"].includes(v));
  // Barra de abajo (móvil): la sección actual, o «Más» si estás en una de sus herramientas.
  document.querySelectorAll(".bnav [data-bview]").forEach(a => a.setAttribute("aria-current", a.dataset.bview === tab ? "page" : "false"));
  $("#bnavMore").classList.toggle("cur", !["inicio", "analizar", "construir", "mazos"].includes(tab));
  document.querySelectorAll("#homeTools a, #sheetTools a, #tabMoreMenu a").forEach(a => {
    a.setAttribute("aria-current", a.getAttribute("href") === "#" + h || (["filtraciones", "ranking"].includes(v) && a.getAttribute("href") === "#" + v) ? "page" : "false");
  });
  closeMenus();
  if (v === "inicio") renderHome();
  // En tablet, deja la pestaña actual a la vista.
  const curTab = document.querySelector(`nav.tabs a[data-view="${tab}"]`);
  if (curTab?.offsetParent && matchMedia("(max-width:980px)").matches) curTab.scrollIntoView({ block: "nearest", inline: "center" });
  $("#btnNews").setAttribute("aria-current", v === "novedades" ? "page" : "false");
  if (v === "novedades") renderNewsPage();
  $("#btnAdmin").setAttribute("aria-current", v === "admin" ? "page" : "false");
  if (v === "admin") showAdmin();
  $("#btnFeedback").setAttribute("aria-current", v === "sugerencias" ? "page" : "false");
  if (v === "sugerencias") showFeedback();
  if (v === "mano") showGoldfish();
  if (v === "comparar") showCompare();
  if (v === "coleccion") showCollection();
  if (v === "construir" && !cmdsLoaded) { cmdsLoaded = true; renderNewCommanders(); }
  if (v === "construir") { const has = Owned.hasCollection(); $("#bOwned").value = has ? Owned.getMode() : ""; $("#bOwned").disabled = !has; $("#bOwnedNote").hidden = has; }
  if (v === "guiado") {
    if (guidedPreview()) store.set("forja-editor", "guiado");
    showGuided();
  }
  if (v === "analizar" && (restoring || lastStats?.total)) store.set("forja-editor", "analizar");
  if (v === "buscar") showFinder();
  if (v === "filtraciones") showLeaks();
  if (v === "ranking") showRanking();
  if (v === "mazos") { setMazosTab(h === "comunidad" ? "comm" : "mine"); renderCloud(); }
}
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  route();
});
$(".skip").onclick = e => { e.preventDefault(); $("#main").focus(); };
// «Construir» abre el último modo que usaste en el constructor.
$("#tabBuild").href = "#" + (["construir", "inspirarme"].includes(store.get("forja-construir-modo")) ? store.get("forja-construir-modo") : "guiado");

/* ---------- Inicio y herramientas ---------- */
// Las herramientas que no son las cuatro principales: se ven en Inicio y en «Más» (la barra de abajo del móvil).
const TOOLS = [
  { href: "#buscar", ico: "search", t: "Buscador", d: "Pide cartas en español: colores, qué hacen, tipo o coste." },
  { href: "#coleccion", ico: "collection", t: "Colección", d: "Lo que tienes y tu lista de deseos." },
  { href: "#filtraciones", ico: "leak", t: "Filtraciones", d: "Cartas y mazos filtrados de lo que aún no ha salido." },
  { href: "#ranking", ico: "rank", t: "Ranking de mazos", d: "La tier list de la comunidad y la tuya." },
  { href: "#comparar", ico: "compare", t: "Comparar mazos", d: "Dos mazos frente a frente." },
  { href: "#mano", ico: "hand", t: "Probar mano", d: "Mano inicial y hasta 10.000 partidas simuladas." },
  { href: "jugar.html", ico: "play", t: "Jugar online", d: "Partidas con tus mazos contra tus amigos." },
  { href: "vidas.html", ico: "life", t: "Contador de vidas", d: "Para jugar en persona, con el móvil en la mesa." },
];
const SHEET_EXTRA = [
  { href: "#simulador", ico: "analyze", t: "Simulador", d: "Prueba el mazo solo o contra rivales." },
  { href: "#novedades", ico: "news", t: "Novedades", d: "Lo último que se ha añadido." },
  { href: "#sugerencias", ico: "chat", t: "Sugerencias y fallos", d: "Cuéntanos qué falta o qué no va." },
];
const toolHTML = x => `<a class="tool" href="${x.href}"><svg class="ico" aria-hidden="true"><use href="#i-${x.ico}"/></svg><span><b>${x.t}</b><small>${x.d}</small></span></a>`;

$("#sheetTools").innerHTML = TOOLS.concat(SHEET_EXTRA).map(toolHTML).join("");

const sheet = $("#moreSheet");
function closeSheet() { if (sheet.open) sheet.close(); }
// Se cierra al cambiar de sección (no en cada route(): el arranque lo vuelve a llamar al cargar el mazo).
window.addEventListener("hashchange", closeSheet);
$("#bnavMore").addEventListener("click", () => { sheet.showModal(); $("#bnavMore").setAttribute("aria-expanded", "true"); });
sheet.addEventListener("close", () => $("#bnavMore").setAttribute("aria-expanded", "false"));
$("#moreClose").addEventListener("click", closeSheet);
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("a")) closeSheet(); }); // fuera de la hoja, o al elegir

// «Pegar una lista» de Inicio lleva a Analizar con el cursor en la lista.
document.addEventListener("click", e => {
  const a = e.target.closest("[data-homefocus]"); if (!a) return;
  setTimeout(() => { const el = $("#" + a.dataset.homefocus); if (el) { el.focus(); el.select && el.select(); } }, 60);
});

// Comandante del día (js/daily.js): se pide una vez y se pinta en Inicio.
let daily = null, dailyAsked = false;
function loadDaily() {
  if (dailyAsked) return; dailyAsked = true;
  commanderOfDay().then(d => { daily = d; renderHome(); paintExample(); }).catch(() => {});
}
function renderDaily() {
  const el = $("#homeDaily"); if (!el) return;
  if (!daily) { el.hidden = true; return; }
  const c = daily.c;
  el.hidden = false;
  el.innerHTML = `${c.art ? `<img class="daily-art" alt="" src="${esc(c.art)}">` : ""}
    <div class="daily-body">
      <em>Comandante del día · ${esc(DAILY_KIND[daily.kind] || "")}</em>
      <h3 id="homeDailyTitle"><button class="cn" data-name="${esc(c.name)}">${esc(c.name)}</button></h3>
      ${pipsHTML(c.ci)}
      <p>${esc(daily.reason)}</p>
      ${daily.author ? `<p class="small muted daily-by">Propuesto por ${esc(daily.author)}</p>` : ""}
      <div class="row"><button class="btn primary sm" data-daily="build">Montar su mazo</button><button class="btn sm" data-inspire="${esc(c.name)}">Ver mazos</button>
        <a class="btn sm" href="https://edhrec.com/commanders/${esc(edhSlug(c.name))}" target="_blank" rel="noopener">Ver en EDHREC</a></div>
      <a class="small daily-propose" href="#sugerencias" data-propose>¿Tienes uno para otro día? Propónlo</a>
    </div>`;
}
function renderHome() {
  if ($("#view-inicio").hidden) return;
  loadDaily(); renderDaily();
  const draft = (store.get("forja-editor") === "guiado" || (!restoring && !lastStats?.total)) && guidedPreview();
  const preview = draft || (restoring && localPreview());
  const showColors = preview ? preview.ci != null : deck.cmds.length > 0;
  const stats = preview || lastStats;
  const active = stats?.total > 0;
  const name = preview ? (Decks.get(preview.deckId)?.name || preview.name)
    : savedDeck()?.name || deck.cmds.map(x => x.name).join(" + ") || "Lista sin comandante";
  const art = preview ? preview.art : active ? deck.cmds[0]?.art : (daily?.c.art || welcomeArt);
  $("#homeDaily").classList.toggle("single-art", !!art && art === daily?.c.art);
  const cover = $(".cover");
  if (cover.dataset.src !== (art || "")) {
    cover.dataset.src = art || "";
    cover.replaceChildren();
    if (art) {
      const img = new Image();
      img.alt = "";
      img.onerror = () => img.remove();
      img.src = art;
      cover.append(img);
    }
  }
  $(".workshop").classList.toggle("active", active);
  $("#homeCurrent").innerHTML = active ? `
    <em>Retomar mi mazo</em>
    <h3 class="${name.length > 18 ? "long" : ""}">${esc(name)}</h3>
    ${showColors ? pipsHTML(stats.ci) : ""}
    <p>${stats.total} de 100 cartas</p>
    <a class="btn primary" href="${draft ? "#guiado" : "#analizar"}">Continuar edición</a>` : `
    <em>Commander</em><h3>Tu primer mazo</h3>
    <p>Pega una lista o elige un comandante para empezar.</p>`;

  const list = Decks.list().slice(0, 3);
  $("#homeDecks").innerHTML = list.map(d => `
    <div class="recent-deck" data-deck="${esc(d.id)}">
      <button data-dact="open">
        <span class="recent-art" aria-hidden="true">
          <svg class="ico"><use href="#i-decks"/></svg>
          ${d.stats?.art ? `<img alt="" src="${esc(d.stats.art)}">` : ""}
        </span>
        <span class="recent-name">${esc(d.name)}</span>
      </button>
      <button data-dact="guided" title="Editar paso a paso" aria-label="Editar ${esc(d.name)} paso a paso">
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1z"/></svg>
      </button>
    </div>`).join("") || '<p class="muted">Aquí aparecerán los mazos que guardes en Mis mazos.</p>';
}
$("#homeDecks").addEventListener("error", e => {
  if (e.target.matches("img")) e.target.remove();
}, true);
$("#homeDecks").addEventListener("click", e => {
  const eb = e.target.closest("[data-dempty]"); if (eb) { emptyAction(eb); return; }
  const b = e.target.closest("[data-dact]"); if (!b) return;
  openSavedDeck(b.closest("[data-deck]").dataset.deck, b.dataset.dact);
});
Decks.onChange(() => renderHome());

/* ---------- menús de la cabecera: «Más» y tu cuenta ---------- */
// En pantallas táctiles se mantiene la navegación propia de móvil y tablet.
const railToggle = $("#railToggle");
function setRail(compact) {
  document.body.classList.toggle("compact-rail", compact);
  railToggle.setAttribute("aria-expanded", String(!compact));
  railToggle.title = compact ? "Ampliar barra lateral" : "Contraer barra lateral";
  railToggle.setAttribute("aria-label", railToggle.title);
}
document.querySelectorAll(".top .rail-label").forEach(label => {
  const link = label.parentElement;
  link.setAttribute("aria-label", label.textContent);
  if (!link.title) link.title = label.textContent;
});
setRail(store.get("forja-barra") === "compacta");
railToggle.onclick = () => {
  const compact = !document.body.classList.contains("compact-rail");
  setRail(compact);
  store.set("forja-barra", compact ? "compacta" : "abierta");
};

const MENUS = [["#tabMore", "#tabMoreMenu"], ["#btnAccount", "#acctMenu"]];
// El menú sale a la altura de su botón, también si se desplaza la barra.
function positionTools() {
  const menu = $("#tabMoreMenu");
  if (menu.hidden) return;
  const trigger = $("#tabMore").getBoundingClientRect();
  const limit = window.innerHeight - menu.offsetHeight - 10;
  menu.style.top = Math.max(10, Math.min(trigger.top, limit)) + "px";
}
window.addEventListener("resize", positionTools);
$("header.top").addEventListener("scroll", positionTools);
new ResizeObserver(positionTools).observe($("#tabMoreMenu"));

function closeMenus(except) {
  for (const [b, m] of MENUS) if (m !== except) { $(m).hidden = true; $(b).setAttribute("aria-expanded", "false"); }
}
for (const [b, m] of MENUS) {
  $(b).addEventListener("click", e => {
    e.stopPropagation();
    const open = $(m).hidden; closeMenus(m);
    $(m).hidden = !open; $(b).setAttribute("aria-expanded", String(open));
    if (open && m === "#acctMenu") renderAccountBtn();
    if (open && m === "#tabMoreMenu") positionTools();
  });
  $(b).addEventListener("keydown", e => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    if ($(m).hidden) $(b).click();
    $(m).querySelector('a, button:not([hidden]), select')?.focus();
  });
  $(m).addEventListener("keydown", e => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key) || e.target.matches("select")) return;
    e.preventDefault();
    const items = [...$(m).querySelectorAll('a, button, select')].filter(el => el.offsetWidth && !el.disabled);
    const next = items.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
    items[(next + items.length) % items.length]?.focus();
  });
  // Elegir algo del menú lo cierra (salvo la moneda, que se cambia ahí mismo).
  $(m).addEventListener("click", e => { if (e.target.closest("a, button")) closeMenus(); });
}
document.addEventListener("click", e => { if (!e.target.closest(".hmenu")) closeMenus(); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  for (const [b, m] of MENUS) if (!$(m).hidden) $(b).focus();
  closeMenus();
});
document.addEventListener("focusin", e => {
  if (!e.target.closest(".acct, .tmore")) closeMenus();
});

/* ---------- novedades ---------- */
// El aviso del botón «Novedades» cuenta las que esta persona aún no ha visto (se recuerda en su navegador).
const NEWS_SEEN = "forja-novedades-visto";
const newsSeen = () => { try { return +localStorage.getItem(NEWS_SEEN) || 0; } catch { return 0; } };
const NEWS_TAB = { "#simulador": "Simulador", "#inicio": "Inicio", "#analizar": "Analizar", "#construir": "Construir", "#guiado": "Paso a paso", "#inspirarme": "Inspirarme", "#mazos": "Mis mazos", "#comunidad": "Comunidad", "#comparar": "Comparar", "#coleccion": "Colección", "#mano": "Probar mano", "jugar.html": "Jugar", "#sugerencias": "Sugerencias", "#ranking": "Ranking" };
function updateNewsBadge() {
  const n = CHANGELOG.filter(x => x.id > newsSeen()).length, b = $("#newsBadge");
  b.hidden = !n; b.textContent = n > 9 ? "9+" : String(n);
  $("#homeBadge").textContent = n ? " · " + b.textContent : "";
  $("#btnNews").setAttribute("aria-label", n ? `Novedades (${n} sin ver)` : "Novedades");
}
function renderNewsPage() {
  const prev = newsSeen(), byDate = new Map();
  for (const x of CHANGELOG) (byDate.get(x.fecha) || byDate.set(x.fecha, []).get(x.fecha)).push(x);
  const day = f => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  $("#newsList").innerHTML = [...byDate].map(([f, xs]) => `<section class="nday"><h3>${day(f)}</h3>${xs.map(x => `
    <article class="nitem${x.id > prev ? " nuevo" : ""}">
      <div class="row"><b>${esc(x.titulo)}</b>${x.id > prev ? '<span class="gb new">Nuevo</span>' : ""}${x.ia ? '<span class="gb" title="Usa la IA: en la web publicada solo la puede usar su dueño">Con IA</span>' : ""}</div>
      <p>${esc(x.texto)}</p>
      ${x.ir ? `<a href="${esc(x.ir)}">Ir a ${esc(NEWS_TAB[x.ir] || "verlo")} →</a>` : ""}
    </article>`).join("")}</section>`).join("");
  try { localStorage.setItem(NEWS_SEEN, String(CHANGELOG[0] ? CHANGELOG[0].id : 0)); } catch {}
  updateNewsBadge();
}
updateNewsBadge();
initAdmin({ esc, toast, thinking, attachAC, buildDeck, onToday: () => { dailyAsked = false; loadDaily(); } });
initFeedback({ esc, toast, thinking, attachAC });
initBizum();

/* ---------- Bizum (botón «Apoyar») ---------- */
function initBizum() {
  if (!BIZUM && !PAYPAL) return;
  const num = String(BIZUM || "").replace(/\D/g, ""), pretty = num.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3");
  const pp = String(PAYPAL || "").replace(/[^A-Za-z0-9_.-]/g, "");
  const dlg = $("#bizumDlg");
  $("#btnBizum").hidden = false;
  $("#bizumBox").hidden = !num; $("#paypalBox").hidden = !pp;
  $("#bizumNum").textContent = pretty;
  $("#paypalLink").href = "https://paypal.me/" + encodeURIComponent(pp);
  $("#paypalName").textContent = "paypal.me/" + pp;
  $("#btnBizum").addEventListener("click", () => dlg.showModal());
  $("#bizumClose").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }); // clic fuera
  $("#bizumCopy").addEventListener("click", () => {
    const ok = () => { $("#bizumCopy").textContent = "¡Copiado!"; setTimeout(() => { $("#bizumCopy").textContent = "Copiar número"; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(num).then(ok, () => prompt("Copia el número:", num));
    else prompt("Copia el número:", num);
  });
}

/* ---------- instalar como app ---------- */
// Android y ordenadores con Chrome/Edge avisan de que se puede instalar; en iPhone/iPad hay que
// hacerlo desde el botón Compartir de Safari, así que allí el botón explica cómo.
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
if (standalone) document.documentElement.classList.add("standalone"); // para los estilos de la app instalada
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installEvt = null;
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("/sw.js").catch(() => {});
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; $("#btnInstall").hidden = false; });
addEventListener("appinstalled", () => { installEvt = null; $("#btnInstall").hidden = true; toast("Forja EDH instalada"); });
if (isIOS && !standalone) $("#btnInstall").hidden = false;
$("#btnInstall").onclick = async () => {
  if (installEvt) { installEvt.prompt(); const { outcome } = await installEvt.userChoice; installEvt = null; if (outcome === "accepted") $("#btnInstall").hidden = true; return; }
  if (isIOS) alert(["Para instalar Forja EDH en tu iPhone o iPad:", "", "1. Abre esta web en Safari.", "2. Pulsa el botón Compartir (el cuadrado con la flecha hacia arriba).", "3. Elige «Añadir a pantalla de inicio»."].join(String.fromCharCode(10)));
};

BrkCache.initBrk({ buildDeck, sharedDeck: Cloud.sharedDeck });
initShared({ esc, manaHTML, pipsHTML, toast, attachAC, thinking, buildDeck, mdHTML });
initGoldfish({ esc, toast, getDeck: () => deck });
async function openTextInAnalyze(text) {
  $("#deckText").value = text; $("#cmd1").value = ""; $("#cmd2").value = "";
  location.hash = "analizar";
  await loadFromText(text); setDeckId(null); setCmdInputs(); render(); $("#aiOut").innerHTML = "";
}
initCompare({
  esc, pipsHTML, manaHTML, thinking, buildDeck,
  currentText: () => deck.cards.size || deck.cmds.length ? A.deckToText(deck) : $("#deckText").value,
  openInAnalyze: openTextInAnalyze,
});
initInspiration({
  esc, toast, attachAC, cmdQuery, buildDeck, vcard, deckHead, deckStatsHTML, deckMissingCount,
  fromAuto: () => [$("#bCmd").value, $("#bCmd2").value],
  toAuto: names => {
    [$("#bCmd").value, $("#bCmd2").value] = [names[0] || "", names[1] || ""];
    bCmds = [SF.cached(names[0]), SF.cached(names[1])];
    showCmdPreview();
  }
});
initLeaks({
  esc, thinking, pipsHTML, toast, buildDeck, deckHead, deckStatsHTML, ago,
  // No pisar sin avisar el mazo que tienes en Analizar.
  openInAnalyze: text => {
    if (deck.cards.size && !confirm("El mazo filtrado sustituirá al que tienes en Analizar. Si quieres conservarlo, guárdalo antes en Mis mazos. ¿Seguir?")) return;
    openTextInAnalyze(text);
  },
  saveCopy: async (name, text) => {
    try {
      const built = await buildDeck(text);
      if (!Decks.upsert({ name: `${name} (filtrado)`, cmds: built.cmds, cards: built.cards, prints: built.prints })) throw new Error("el navegador no deja guardar");
      toast("Copia guardada en Mis mazos");
    } catch (err) { toast("No se pudo guardar: " + (err.message || err)); }
  },
});
initRanking({
  esc, toast, attachAC, cmdQuery, buildDeck, resolveLink, openLogin,
  // No pisar sin avisar el mazo que tienes en Analizar.
  openInAnalyze: text => {
    if (deck.cards.size && !confirm("Este mazo sustituirá al que tienes en Analizar. Si quieres conservarlo, guárdalo antes en Mis mazos. ¿Seguir?")) return;
    openTextInAnalyze(text);
  },
});
initCollection({ esc, toast, attachAC, thinking, pipsHTML, getDeck: () => deck, openArt: n => { const c = SF.cached(n); if (c) openZoom(c, { art: true }); }, onChange: () => { renderColDeck(); if (!$("#view-mazos").hidden) renderDecks(); } });

initFinder({ esc, thinking, aiReady });
initGuided({
  esc, manaHTML, pipsHTML, toast, attachAC, thinking, cmdQuery, aiReady,
  onAnalyze: (cmds, cards, id) => loadBuilt(cmds, cards, '<p class="muted" style="margin:0">Mazo montado paso a paso. Usa «Optimizar con IA» para afinar la sinergia.</p>', id),
  saveDeck: saveDeckFlow,
});

/* ---------- arranque ---------- */
(async function boot() {
  route(); render(); showCmdPreview();
  unsubscribe();
  window.addEventListener("hashchange", unsubscribe);
  Cloud.init(); // si hay sesión, trae los mazos de la nube en segundo plano
  AI.aiStatus().then(st => {
    $("#btnPass").hidden = !(st.ok && st.password);
    if (st.ok && st.mode === "local" && st.configured) $("#aiNote").textContent = "IA en modo local: usa tu cuenta de Claude a través de Claude Code en este ordenador.";
    else if (st.ok && st.configured && st.login) $("#aiNote").textContent = "La IA de esta web es privada: solo funciona con la cuenta del dueño, entrando en «Mis mazos».";
    else if (!st.ok || !st.configured) $("#aiNote").textContent = (st.mode === "local" && st.found ? AI.errMsg({ code: "not_logged_in" }) : AI.errMsg({ code: "not_configured" })) + " El análisis, las novedades y el generador automático funcionan igual.";
  });
  if (restoring) {
    $("#deckText").value = initialList;
    $("#example").hidden = true;
    if (!await loadFromText(initialList, [], { boot: true })) return;
    if ($("#deckText").value === initialList) setCmdInputs();
    render();
    if (!$("#view-mano").hidden) {
      showGoldfish();
      displayActive();
    }
    if (!$("#view-comparar").hidden) showCompare();
  }
})();

// Una lista pegada con su comandante no debe heredar el anterior.
$("#deckText").addEventListener("paste", e => {
  const text = e.clipboardData?.getData("text") || "";
  if (A.parseList(text).cmd.length) $("#cmd1").value = $("#cmd2").value = "";
});
$("#deckText").addEventListener("input", () => {
  $("#example").hidden = !!$("#deckText").value.trim() || !!lastStats?.total;
  if (!$("#deckText").value.trim()) {
    $("#cmd1").value = $("#cmd2").value = "";
  }
});
// El mazo de ejemplo es el del comandante del día (o Edgar Markov si no se ha podido elegir).
function paintExample() { $("#example").textContent = daily ? `Probar con el comandante del día: ${daily.c.name}` : "Probar con un mazo de ejemplo"; }
async function buildExample(force = false) {
  const button = $("#example"), status = $("#loadStatus");
  button.disabled = true;
  try {
    let ex = daily?.c;
    if (!ex) { await SF.collection(["Edgar Markov"]); ex = SF.cached("Edgar Markov"); }
    if (!ex) throw new Error("Comandante no disponible");
    const cards = await autoFill({ cmds: [ex], bracket: 3, budget: 0, theme: "" }, new Map(), status);
    if (force || (!$("#deckText").value.trim() && !$("#cmd1").value.trim()))
      loadBuilt([ex], cards, esc(daily?.c === ex ? `Mazo del comandante del día: ${ex.name}. ${daily.reason}` : `Mazo de ejemplo de ${ex.name}.`));
    status.textContent = "";
  } catch { status.textContent = "No se pudo preparar el ejemplo. Vuelve a intentarlo."; }
  finally { button.disabled = false; }
}
$("#example").onclick = () => buildExample();
loadDaily();
document.addEventListener("click", e => { if (e.target.closest("[data-propose]")) presetKind("comandante"); });
document.addEventListener("click", e => {
  if (!e.target.closest('[data-daily="build"]') || !daily) return;
  // No pisar sin avisar el mazo que tienes en Analizar.
  if (deck.cards.size && !confirm(`Se montará un mazo de ${daily.c.name} en Analizar en lugar del que tienes ahora. Si quieres conservarlo, guárdalo antes en Mis mazos. ¿Seguir?`)) return;
  location.hash = "#analizar"; buildExample(true);
});
