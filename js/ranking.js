// «Ranking» (Explorar): los mazos de Commander ordenados en filas S, A, B, C y D.
// - #ranking: la tabla de la comunidad, con la media de los votos de todos (se ve sin cuenta).
// - #ranking/mio: tu ranking. Arrastras cada mazo a su fila (o lo tocas y eliges) y se guarda solo.
// Los datos están en Supabase (supabase/ranking.sql): aquí nunca llegan los votos de otra persona.
import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import * as Cloud from "./cloud.js";

const $ = s => document.querySelector(s);
const TIERS = [[5, "S"], [4, "A"], [3, "B"], [2, "C"], [1, "D"]];
const letter = n => (TIERS.find(t => t[0] === n) || [])[1] || "";
// Fila que le toca a una media (1 a 5): 4,5 o más es S; 3,5 o más, A…
export const tierOf = avg => Math.min(5, Math.max(1, Math.round(+avg)));

let H = null; // utilidades de app.js: esc, toast, attachAC, cmdQuery, buildDeck, resolveLink, openLogin, openInAnalyze
const st = { decks: null, error: "", seq: 0, uid: null, dirty: false, queue: Promise.resolve(), note: "", drag: null, repaint: false, focus: "", list: "" };

const visible = () => !$("#view-ranking").hidden;
const isMine = () => location.hash === "#ranking/mio";
const front = n => String(n).split(" // ")[0]; // de las cartas de dos caras, la de delante
const fullName = d => d.cmds.map(front).join(" + ");
const dec = n => (+n).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nVotes = n => `${n} ${n === 1 ? "voto" : "votos"}`;
const errText = e => {
  const m = String((e && e.message) || e);
  return /PGRST20[25]|42P01|42883|Could not find the (function|table)/.test(m + (e && e.code))
    ? "El ranking aún no está activado: hay que ejecutar supabase/ranking.sql en el SQL Editor de Supabase." : m;
};

export function initRanking(helpers) {
  H = helpers;
  const root = $("#rankView");
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-rk]");
    if (b) {
      if (b.dataset.rk === "add") openAdd();
      else if (b.dataset.rk === "login") H.openLogin();
      else if (b.dataset.rk === "retry") load();
      return;
    }
    const tile = e.target.closest(".rktile");
    if (tile) openDeck(tile.dataset.deck);
  });
  bindDrag(root);
  bindDeckDialog();
  bindAddDialog();
  // Al entrar o salir de la cuenta cambian «Mi ranking» y lo que puedes hacer.
  Cloud.onState(s => {
    const uid = s.user ? s.user.id : null;
    if (uid === st.uid) return;
    st.uid = uid; st.note = "";
    if (st.decks) st.decks.forEach(d => { d.tier = d.pos = null; d.canDelete = false; });
    if (visible()) load();
  });
}

export function showRanking() { paint(); load(); }

/* ---------- datos ---------- */
async function load() {
  const my = ++st.seq;
  try {
    if (!(await Cloud.whenReady())) throw new Error("No hay conexión con la nube.");
    let rows;
    // Un voto dado mientras se cargaba deja la respuesta vieja: se espera a que se guarde y se pide otra vez.
    do {
      st.dirty = false;
      await st.queue;
      const { data, error } = await Cloud.raw().rpc("ranking_board");
      if (error) throw error;
      rows = data || [];
    } while (st.dirty && my === st.seq);
    if (my !== st.seq) return;
    st.error = "";
    st.decks = rows.map(r => ({ id: r.id, cmds: (r.cmds || []).map(String), hasList: r.has_list, created: r.created || "", avg: r.average === null ? null : +r.average,
      votes: +r.votes || 0, tier: r.my_tier || null, pos: r.my_pos, saved: { tier: r.my_tier || null, pos: r.my_pos }, pending: 0, canDelete: r.can_delete }));
    paint();
    // Las fotos salen de Scryfall (75 comandantes por petición). Si falla, quedan los nombres.
    const missing = st.decks.flatMap(d => d.cmds).filter(n => !SF.cached(n));
    if (missing.length) { await SF.collection(missing, { fuzzyLimit: 0 }).catch(() => {}); if (my === st.seq) paint(); }
  } catch (e) {
    if (my !== st.seq) return;
    st.error = errText(e); paint();
  }
}

// Guarda tu voto (tier null = quitarlo). Se ve al momento; si el guardado falla, el mazo vuelve a donde estaba.
function vote(d, tier, pos) {
  const db = Cloud.db(), uid = Cloud.state().user?.id;
  if (!db) { H.openLogin(); return; }
  const next = { tier, pos: tier ? pos : null };
  Object.assign(d, next); d.pending++;
  st.dirty = true; st.note = "Guardando…";
  st.queue = st.queue.then(async () => {
    let error;
    try {
      const t = db.from("ranking_votes");
      ({ error } = await (tier ? t.upsert({ deck_id: d.id, user_id: uid, tier, pos }) : t.delete().eq("deck_id", d.id).eq("user_id", uid)));
    } catch (e) { error = e; }
    d.pending--;
    if (!error) d.saved = next;
    else if (!d.pending) Object.assign(d, d.saved);
    st.note = error ? `No se ha guardado el cambio de ${fullName(d)}: ${errText(error)}` : "Guardado.";
    if (error) { paint(); if (!$("#rkNote")) H.toast(st.note); } else { const n = $("#rkNote"); if (n) n.textContent = st.note; }
  });
  paint();
}

/* ---------- pintar ---------- */
const artOf = d => d.cmds.map(n => { const c = SF.cached(n); return c && c.art ? `<img src="${H.esc(c.art)}" alt="" draggable="false">` : "<i></i>"; }).join("");
function tileHTML(d, mine) {
  const name = fullName(d), info = d.votes ? `media ${dec(d.avg)} con ${nVotes(d.votes)}` : "sin votos";
  return `<button type="button" class="rktile" data-deck="${H.esc(d.id)}" title="${H.esc(name)}" aria-label="${H.esc(name)}${mine ? "" : `, ${info}`}">
    <span class="rkart">${artOf(d)}</span><span class="rkname">${H.esc(name)}</span>${!mine && d.votes ? `<span class="rkscore"><b>${dec(d.avg)}</b> ${nVotes(d.votes)}</span>` : ""}</button>`;
}
const byNew = (a, b) => String(b.created).localeCompare(String(a.created)) || fullName(a).localeCompare(fullName(b));

function paint() {
  if (st.drag) { st.repaint = true; return; } // no se toca la página a mitad de un arrastre
  const mine = isMine(), user = Cloud.state().user, all = st.decks || [], root = $("#rankView");
  const tier = d => (mine ? d.tier : d.votes ? tierOf(d.avg) : null);
  const order = mine ? (a, b) => a.pos - b.pos || fullName(a).localeCompare(fullName(b)) : (a, b) => b.avg - a.avg || b.votes - a.votes || fullName(a).localeCompare(fullName(b));
  const rest = all.filter(d => !tier(d)).sort(byNew);
  const tiles = xs => xs.map(d => tileHTML(d, mine)).join("");
  const board = () => `<div class="rkboard${mine ? " rkmine" : ""}">
      <div class="rkrows">${TIERS.map(([n, l]) => `<section class="rkrow" data-drop="${n}" style="--tier:var(--rk${l})" aria-label="Fila ${l}"><h3>${l}</h3><div class="rktiles">${tiles(all.filter(d => tier(d) === n).sort(order))}</div></section>`).join("")}</div>
      ${mine || rest.length ? `<section class="rkpool" data-drop="0" aria-label="${mine ? "Sin clasificar" : "Sin votos"}"><h3>${mine ? "Sin clasificar" : "Todavía sin votos"}</h3><div class="rktiles">${tiles(rest)}</div>
        ${mine && !rest.length ? '<p class="muted small">Los has clasificado todos. Arrastra aquí un mazo para quitarle tu voto.</p>' : ""}</section>` : ""}
    </div>`;
  const touch = matchMedia("(pointer:coarse)").matches;
  const body = st.error ? `<div class="empty"><div><b>No se ha podido cargar el ranking</b><p>${H.esc(st.error)}</p></div><div class="row"><button class="btn sm" data-rk="retry">Volver a intentarlo</button></div></div>`
    : mine && Cloud.state().ready && !user ? '<div class="empty"><div><b>Entra para hacer tu ranking</b><p>Con tu cuenta puedes clasificar los mazos y tu voto cuenta en la tabla de la comunidad.</p></div><div class="row"><button class="btn primary" data-rk="login">Entrar</button></div></div>'
    : !st.decks ? '<div class="status"><span class="spin"></span><span>Cargando el ranking…</span></div>'
    : !all.length ? '<div class="empty"><div><b>Todavía no hay mazos en el ranking</b><p>Agrega el primero: solo tienes que elegir su comandante.</p></div><div class="row"><button class="btn primary" data-rk="add">Agregar mazo</button></div></div>'
    : (mine ? `<p class="rkhelp">Has clasificado ${all.length - rest.length} de ${all.length}. <span id="rkNote" role="status">${H.esc(st.note)}</span></p>` : "") + board();
  root.innerHTML = `<div class="hero"><h2>Ranking de mazos</h2><p>${mine ? `${touch ? "Mantén pulsado un mazo y arrástralo a su fila, o tócalo para elegirla." : "Arrastra cada mazo a su fila, o púlsalo para elegirla."} Tu voto cuenta en la media.` : "La media de los votos de todos decide la fila de cada mazo."}</p></div>
    <div class="row between rkbar"><div class="seg" role="tablist" aria-label="Ranking">
      <a class="btn" role="tab" href="#ranking" data-rktab="comm" aria-selected="${!mine}">Comunidad</a><a class="btn" role="tab" href="#ranking/mio" data-rktab="mine" aria-selected="${mine}">Mi ranking</a></div>
      <button type="button" class="btn primary" data-rk="add">Agregar mazo</button></div>${body}`;
  if (st.focus && !document.querySelector("dialog[open]")) {
    const t = root.querySelector(`.rktile[data-deck="${CSS.escape(st.focus)}"]`);
    if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: "nearest" }); st.focus = ""; }
  }
}

/* ---------- arrastrar ---------- */
// Con ratón, en cuanto se mueve. Con el dedo hay que mantener pulsado: así se puede deslizar la página encima de las fotos.
const HOLD = 220;
function bindDrag(root) {
  let press = null, justDragged = false;
  const drop = () => { if (press) clearTimeout(press.timer); press = null; };
  root.addEventListener("pointerdown", e => {
    const el = e.target.closest(".rkmine .rktile");
    if (!el || e.button !== 0 || !e.isPrimary || st.drag) return;
    drop(); justDragged = false;
    press = { el, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse" };
    if (press.touch) press.timer = setTimeout(() => { const p = press; press = null; if (p) startDrag(p); }, HOLD);
  });
  document.addEventListener("pointermove", e => {
    if (st.drag) { if (e.isPrimary) moveDrag(e.clientX, e.clientY); return; }
    if (!press) return;
    const far = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (press.touch) { if (far > 10) drop(); }
    else if (far > 5) { const p = press; press = null; startDrag(p); moveDrag(e.clientX, e.clientY); }
  });
  const end = ok => e => { if (!e.isPrimary) return; drop(); if (st.drag) { justDragged = true; setTimeout(() => { justDragged = false; }, 60); endDrag(ok); } };
  document.addEventListener("pointerup", end(true));
  document.addEventListener("pointercancel", end(false));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && st.drag) { e.preventDefault(); endDrag(false); } });
  document.addEventListener("touchmove", e => { if (st.drag) e.preventDefault(); }, { passive: false });
  root.addEventListener("contextmenu", e => { if (st.drag || (press && press.touch)) e.preventDefault(); });
  root.addEventListener("click", e => { if (justDragged && e.target.closest(".rktile")) { e.preventDefault(); e.stopImmediatePropagation(); justDragged = false; } }, true);
  addEventListener("hashchange", () => { drop(); if (st.drag) endDrag(false); });
}
function startDrag({ el, x, y }) {
  if (!el.isConnected) return;
  const r = el.getBoundingClientRect(), ghost = el.cloneNode(true), hole = el.cloneNode(true);
  ghost.classList.add("rkghost"); ghost.style.width = r.width + "px"; ghost.setAttribute("aria-hidden", "true");
  hole.classList.add("rkhole");
  el.before(hole); el.classList.add("rksrc"); // la original se queda (oculta) para que el dedo no pierda su elemento
  document.body.append(ghost); document.body.classList.add("rkdragging");
  st.drag = { el, ghost, hole, dx: x - r.left, dy: y - r.top, x, y, raf: 0 };
  moveDrag(x, y);
  const tick = () => { if (!st.drag) return; autoScroll(); st.drag.raf = requestAnimationFrame(tick); };
  st.drag.raf = requestAnimationFrame(tick);
}
function moveDrag(x, y) {
  const g = st.drag; g.x = x; g.y = y;
  g.ghost.style.transform = `translate(${x - g.dx}px,${y - g.dy}px) rotate(2deg)`;
  const under = document.elementFromPoint(x, y), zone = under && under.closest(".rkmine [data-drop]");
  document.querySelectorAll(".rkover").forEach(z => { if (z !== zone) z.classList.remove("rkover"); });
  if (!zone) { if (g.hole.nextElementSibling !== g.el) g.el.before(g.hole); return; } // fuera de la tabla: vuelve a su sitio
  zone.classList.add("rkover");
  const box = zone.querySelector(".rktiles"), others = [...box.children].filter(t => t !== g.hole && t !== g.el);
  const next = others.find(t => { const r = t.getBoundingClientRect(); return y < r.top || (y <= r.bottom && x < r.left + r.width / 2); }) || null;
  const now = others.find(t => g.hole.parentNode === box && g.hole.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
  if (g.hole.parentNode !== box || now !== next) box.insertBefore(g.hole, next);
}
// Cerca del borde de arriba o de abajo, la página se desplaza sola. Los mazos sin clasificar están pegados a la
// pantalla: encima de ellos no se desplaza y, si están abajo, el borde es donde empiezan.
function autoScroll() {
  const { x, y, hole } = st.drag, r = $(".rkmine .rkpool").getBoundingClientRect();
  if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return;
  const below = r.left <= hole.closest(".rkboard").getBoundingClientRect().left + 1;
  const top = 110 - y, bottom = y - (Math.min(innerHeight, below ? r.top : innerHeight) - 60);
  const by = top > 0 ? -Math.min(16, top / 5) : bottom > 0 ? Math.min(16, bottom / 5) : 0;
  if (!by) return;
  const was = scrollY; scrollBy(0, by);
  if (scrollY !== was) moveDrag(x, y);
}
function endDrag(ok) {
  const { el, ghost, hole, raf } = st.drag;
  cancelAnimationFrame(raf);
  const find = t => t && st.decks.find(d => d.id === t.dataset.deck), d = find(el), zone = hole.closest("[data-drop]");
  const around = [...hole.parentNode.children].filter(t => t !== el), i = around.indexOf(hole), a = find(around[i - 1]), b = find(around[i + 1]);
  const same = hole.nextElementSibling === el || hole.previousElementSibling === el, tier = +zone.dataset.drop || null;
  ghost.remove(); hole.remove(); el.classList.remove("rksrc");
  document.body.classList.remove("rkdragging");
  document.querySelectorAll(".rkover").forEach(z => z.classList.remove("rkover"));
  st.drag = null;
  if (ok && d && !same && (tier || d.tier)) vote(d, tier, a && b ? (a.pos + b.pos) / 2 : a ? a.pos + 1 : b ? b.pos - 1 : 0);
  else if (st.repaint) paint();
  st.repaint = false;
}

/* ---------- ficha de un mazo ---------- */
function openDeck(id) { st.list = ""; paintDeck(id); if (!$("#rkDeck").open) $("#rkDeck").showModal(); }
function paintDeck(id) {
  const d = (st.decks || []).find(x => x.id === id), dlg = $("#rkDeck"); if (!d) { dlg.close(); return; }
  const user = Cloud.state().user;
  dlg.dataset.deck = id;
  dlg.innerHTML = `<div class="form"><div class="rkhead">${artOf(d)}</div>
    <div><h3 id="rkDeckName">${H.esc(fullName(d))}</h3><p class="muted">${d.votes ? `Fila ${letter(tierOf(d.avg))} en la comunidad, con una media de ${dec(d.avg)} y ${nVotes(d.votes)}.` : "Nadie lo ha votado todavía."}</p></div>
    ${user ? `<p class="rkyour">${d.tier ? `Tu voto: fila ${letter(d.tier)}.` : "¿En qué fila lo pones?"}</p><div class="rkpick" role="group" aria-label="Tu voto">${TIERS.map(([n, l]) => `<button type="button" data-tier="${n}" style="--tier:var(--rk${l})" aria-pressed="${d.tier === n}" aria-label="Fila ${l}">${l}</button>`).join("")}</div>`
      : '<div class="row"><button type="button" class="btn primary" data-rk="login">Entrar para votar</button></div>'}
    ${st.list ? `<pre class="rklist" tabindex="0" aria-label="Decklist">${H.esc(st.list)}</pre><div class="row"><button type="button" class="btn sm" data-rk="copy">Copiar lista</button><button type="button" class="btn sm" data-rk="analyze">Abrir en Analizar</button></div>` : ""}
    <div class="row between"><div class="row">${d.hasList && !st.list ? '<button type="button" class="btn sm" data-rk="list">Ver decklist</button>' : ""}${user && d.tier ? '<button type="button" class="btn sm" data-tier="0">Quitar mi voto</button>' : ""}${d.canDelete ? '<button type="button" class="btn sm danger" data-rk="del">Quitar del ranking</button>' : ""}</div>
      <button type="button" class="btn sm" data-rk="close">Cerrar</button></div></div>`;
}
function bindDeckDialog() {
  const dlg = $("#rkDeck");
  dlg.addEventListener("click", async e => {
    if (e.target === dlg) { dlg.close(); return; } // clic fuera
    const d = (st.decks || []).find(x => x.id === dlg.dataset.deck), t = e.target.closest("[data-tier]"), b = e.target.closest("[data-rk]");
    if (!d) { dlg.close(); return; }
    if (t) {
      const tier = +t.dataset.tier || null;
      dlg.close(); st.focus = d.id;
      if (tier === d.tier) { paint(); return; }
      vote(d, tier, 1 + Math.max(-1, ...st.decks.filter(x => x.tier === tier && x !== d).map(x => x.pos)));
      if (!isMine()) load(); // la media de la tabla cambia con tu voto
      return;
    }
    if (!b) return;
    const act = b.dataset.rk;
    if (act === "close") dlg.close();
    else if (act === "login") { dlg.close(); H.openLogin(); }
    else if (act === "copy") navigator.clipboard.writeText(st.list).then(() => H.toast("Lista copiada"), () => H.toast("Selecciónala y cópiala"));
    else if (act === "analyze") { const text = st.list; dlg.close(); H.openInAnalyze(text); }
    else if (act === "list") {
      b.disabled = true;
      const { data, error } = await Cloud.raw().rpc("ranking_deck_list", { p_id: d.id });
      if (error || !data) { b.disabled = false; H.toast("No se pudo abrir la decklist" + (error ? ": " + errText(error) : "")); return; }
      if (dlg.open && dlg.dataset.deck === d.id) { st.list = data; paintDeck(d.id); dlg.querySelector(".rklist")?.focus(); }
    } else if (act === "del") {
      if (!confirm(`¿Quitar «${fullName(d)}» del ranking? Se borran también sus votos.`)) return;
      b.disabled = true;
      await st.queue;
      const { error } = await Cloud.raw().rpc("ranking_delete", { p_id: d.id });
      if (error) { b.disabled = false; H.toast("No se pudo quitar: " + errText(error)); return; }
      dlg.close(); H.toast("Mazo quitado del ranking"); load();
    }
  });
}

/* ---------- agregar mazo ---------- */
function openAdd() {
  if (!Cloud.state().user) { H.openLogin(); return; }
  $("#rkForm").reset(); $("#rkStatus").innerHTML = "";
  $("#rkAdd").showModal(); $("#rkCmd").focus();
}
function bindAddDialog() {
  const dlg = $("#rkAdd");
  H.attachAC($("#rkCmd"), { query: H.cmdQuery });
  H.attachAC($("#rkPair"), { query: H.cmdQuery });
  dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest("[data-rkcancel]")) dlg.close(); });
  $("#rkForm").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $("#rkSend"), out = $("#rkStatus"); btn.disabled = true;
    try { await add(out); }
    catch (err) { out.innerHTML = `<span class="no">${H.esc(errText(err))}</span>`; }
    finally { btn.disabled = false; }
  });
}
// Las cartas que Scryfall admite como comandante: también vehículos, planeswalkers y trasfondos.
async function canLead(c) { return c.isCmd || (await SF.search(`is:commander !"${c.name}"`)).length > 0; }
async function add(out) {
  const names = [$("#rkCmd").value, $("#rkPair").value].map(v => v.trim()).filter(Boolean);
  let text = $("#rkList").value.trim(), cmds = [];
  out.innerHTML = '<span class="spin"></span><span>Comprobando las cartas…</span>';
  if (names.length) {
    const { notFound } = await SF.collection(names, { fuzzyLimit: 0 });
    if (notFound.length) throw new Error(`No encuentro «${notFound[0]}». Escribe parte del nombre y elígelo en la lista que sale.`);
    cmds = names.map(n => SF.cached(n));
  }
  if (text) {
    const got = await H.resolveLink(text, out); if (!got) return;
    const own = await H.buildDeck(got.text), same = own.cmds.map(c => c.name).sort().join("|") === cmds.map(c => c.name).sort().join("|");
    if (!cmds.length) cmds = own.cmds;
    else if (A.parseList(got.text).cmd.length && own.cmds.length && !same) throw new Error(`La decklist es de ${own.cmds.map(c => c.name).join(" + ")}. Cambia el comandante o la lista.`);
    const deck = cmds.length && !same ? await H.buildDeck(got.text, cmds.map(c => c.name)) : own;
    if (cmds.length && !deck.cards.size) throw new Error("No he encontrado cartas en la decklist. Revisa que los nombres estén en inglés, o déjala vacía.");
    text = A.deckToText(deck);
  }
  if (!cmds.length) throw new Error(text ? "La lista no dice quién es el comandante. Elígelo arriba." : "Elige un comandante.");
  for (const c of cmds) if (!(await canLead(c))) throw new Error(`${c.name} no puede ser comandante.`);
  const { data, error } = await Cloud.raw().rpc("ranking_add", { p_cmds: cmds.map(c => c.name), p_text: text });
  if (error) throw error;
  const r = (Array.isArray(data) ? data[0] : data) || {}, name = cmds.map(c => front(c.name)).join(" + ");
  $("#rkAdd").close(); out.innerHTML = "";
  H.toast(!r.existed ? `${name} ya está en el ranking` : r.list_saved ? `${name} ya estaba: se ha guardado la decklist` : text ? `${name} ya estaba, con otra decklist` : `${name} ya estaba en el ranking`);
  st.focus = r.id || "";
  if (isMine()) load(); else location.hash = "#ranking/mio"; // para clasificarlo
}
