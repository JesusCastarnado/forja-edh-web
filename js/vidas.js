// Contador de vidas para jugar en persona (vidas.html). El móvil va en el centro de la mesa y cada panel
// mira hacia su jugador. Toca la mitad de arriba de tu panel para sumar y la de abajo para restar; si
// mantienes pulsado, va de 10 en 10. Con «⋯» llevas veneno, daño de comandante (resta vidas) e impuesto.
// Todo se guarda en el navegador (si recargas, sigues donde estabas) y funciona sin conexión.
import * as SF from "./scryfall.js";

const $ = s => document.querySelector(s);
// App instalada (abierta desde el icono): para dejar hueco a la barra de la hora del iPhone.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) document.documentElement.classList.add("standalone");
// Para que funcione sin conexión, el service worker de la web también vale aquí.
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("/sw.js").catch(() => {});
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "forja-vidas";
const COLORS = ["#6b4aa0", "#2468a0", "#2f7a46", "#a03a34", "#9a7424", "#2f7d78"];
// Dónde va cada panel y hacia dónde mira (grados): arriba 180, columna izquierda 90, derecha −90, abajo 0.
const LAYOUTS = {
  2: { rows: 2, cols: 1, cells: [[1, 1, 1, 180], [2, 1, 1, 0]] },
  3: { rows: 2, cols: 2, cells: [[1, 1, 2, 180], [2, 1, 1, 90], [2, 2, 1, -90]] },
  4: { rows: 2, cols: 2, cells: [[1, 1, 1, 90], [1, 2, 1, -90], [2, 1, 1, 90], [2, 2, 1, -90]] },
  5: { rows: 3, cols: 2, cells: [[1, 1, 2, 180], [2, 1, 1, 90], [2, 2, 1, -90], [3, 1, 1, 90], [3, 2, 1, -90]] },
  6: { rows: 3, cols: 2, cells: [[1, 1, 1, 90], [1, 2, 1, -90], [2, 1, 1, 90], [2, 2, 1, -90], [3, 1, 1, 90], [3, 2, 1, -90]] },
};

/* ---------- estado ---------- */
const blank = (i, start) => ({ name: `Jugador ${i + 1}`, color: COLORS[i % COLORS.length], art: "", cmdName: "", life: start, poison: 0, tax: 0, cmd: {} });
let S = load() || { n: 4, start: 40, players: [0, 1, 2, 3].map(i => blank(i, 40)), started: false };
function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && Array.isArray(v.players) && v.players.length ? v : null; } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
const isDead = (p, i) => p.life <= 0 || p.poison >= 10 || Object.entries(p.cmd).some(([j, v]) => +j !== i && v >= 21);

/* ===================== preparar la partida ===================== */
function renderSetup() {
  $("#sPlayers").innerHTML = [2, 3, 4, 5, 6].map(n => `<button class="btn sm" data-n="${n}" aria-pressed="${S.n === n}">${n}</button>`).join("");
  $("#sLife").innerHTML = [20, 30, 40].map(v => `<button class="btn sm" data-life="${v}" aria-pressed="${S.start === v}">${v}</button>`).join("");
  const decks = savedDecks();
  $("#sNames").innerHTML = S.players.slice(0, S.n).map((p, i) => `<div class="lcp" data-i="${i}">
      <button class="lcdot" data-color="${i}" style="background:${esc(p.color)}" title="Cambiar color" aria-label="Cambiar el color de ${esc(p.name)}"></button>
      <input type="text" class="lcname" data-name="${i}" value="${esc(p.name)}" maxlength="20" aria-label="Nombre del jugador ${i + 1}">
      <div class="lccmd"><input type="text" data-cmd="${i}" value="${esc(p.cmdName)}" placeholder="Comandante (opcional)" autocomplete="off" aria-label="Comandante del jugador ${i + 1}">
        <ul class="lcac" data-ac="${i}" hidden></ul></div>
      ${decks.length ? `<select data-deck="${i}" aria-label="Elegir uno de tus mazos"><option value="">Mis mazos…</option>${decks.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select>` : ""}
      ${p.art ? `<span class="lcart" style="background-image:url('${esc(p.art)}')" title="${esc(p.cmdName)}"></span>` : ""}
    </div>`).join("");
  const going = S.started && S.players.slice(0, S.n).some(p => p.life !== S.start || p.poison || p.tax);
  $("#sStart").textContent = going ? "Seguir con la partida" : "Empezar";
  $("#sResume").hidden = !going;
  $("#sResume").textContent = going ? "Hay una partida a medias: «Seguir» la retoma con las mismas vidas; para empezar de cero, usa «Reiniciar vidas» en el menú de la mesa." : "";
}
// Los mazos guardados en «Mis mazos» (en este navegador), para poner su comandante de un toque.
function savedDecks() {
  try { const all = JSON.parse(localStorage.getItem("forja-mazos") || "[]"); return Array.isArray(all) ? all.filter(d => d && d.id && (d.cmds || []).length).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 30) : []; }
  catch { return []; }
}
function setPlayers(n) {
  for (let i = S.players.length; i < n; i++) S.players.push(blank(i, S.start));
  S.n = n; save(); renderSetup();
}
$("#setup").addEventListener("click", e => {
  const n = e.target.closest("[data-n]"), l = e.target.closest("[data-life]"), c = e.target.closest("[data-color]"), pick = e.target.closest("[data-pickcmd]");
  if (n) setPlayers(+n.dataset.n);
  else if (l) { const v = +l.dataset.life; S.players.forEach(p => { if (p.life === S.start) p.life = v; }); S.start = v; save(); renderSetup(); }
  else if (c) { const p = S.players[+c.dataset.color], k = COLORS.indexOf(p.color); p.color = COLORS[(k + 1) % COLORS.length]; save(); renderSetup(); }
  else if (pick) { const i = +pick.dataset.i, p = S.players[i]; p.cmdName = pick.dataset.pickcmd; p.art = pick.dataset.art || ""; save(); renderSetup(); }
});
$("#setup").addEventListener("change", e => {
  const d = e.target.closest("[data-deck]"); if (!d || !d.value) return;
  const deck = savedDecks().find(x => x.id === d.value), p = S.players[+d.dataset.deck];
  if (deck) { p.cmdName = deck.cmds.join(" + "); p.art = (deck.stats && deck.stats.art) || ""; save(); renderSetup(); }
});
let acTimer = null, acSeq = 0;
$("#setup").addEventListener("input", e => {
  const nm = e.target.closest("[data-name]");
  if (nm) { S.players[+nm.dataset.name].name = nm.value.trim().slice(0, 20) || `Jugador ${+nm.dataset.name + 1}`; save(); return; }
  const cm = e.target.closest("[data-cmd]"); if (!cm) return;
  const i = +cm.dataset.cmd, q = cm.value.trim(), ul = $(`[data-ac="${i}"]`);
  S.players[i].cmdName = q; if (!q) S.players[i].art = ""; save();
  clearTimeout(acTimer);
  if (q.length < 2) { ul.hidden = true; return; }
  acTimer = setTimeout(async () => {
    const my = ++acSeq;
    const res = await SF.search(`is:commander game:paper ${q}`).catch(() => []);
    if (my !== acSeq) return;
    ul.innerHTML = res.slice(0, 6).map(c => `<li><button type="button" data-pickcmd="${esc(c.name)}" data-art="${esc(c.art)}" data-i="${i}">${c.art ? `<img src="${esc(c.art)}" alt="">` : ""}${esc(c.name)}</button></li>`).join("");
    ul.hidden = !res.length;
  }, 300);
});
$("#sStart").addEventListener("click", () => { S.started = true; save(); showTable(); });

/* ===================== mesa ===================== */
function showTable() {
  $("#setup").hidden = true; $("#table").hidden = false; document.body.classList.add("lcplaying");
  renderTable(); keepAwake();
}
function showSetup() {
  $("#table").hidden = true; $("#setup").hidden = false; document.body.classList.remove("lcplaying");
  closeMenu(); renderSetup();
}
function renderTable() {
  const L = LAYOUTS[S.n], grid = $("#grid");
  grid.style.gridTemplateRows = `repeat(${L.rows}, minmax(0, 1fr))`;
  grid.style.gridTemplateColumns = `repeat(${L.cols}, minmax(0, 1fr))`;
  grid.innerHTML = L.cells.map(([r, c, span, rot], i) => `<section class="lccell" style="grid-row:${r};grid-column:${c} / span ${span}" data-rot="${rot}">
      <div class="face" data-p="${i}" style="--pc:${esc(S.players[i].color)}"></div></section>`).join("");
  for (let i = 0; i < S.n; i++) renderFace(i);
  fit();
}
// Cada panel se gira hacia su jugador; los de lado intercambian ancho y alto para ocupar toda la celda.
function fit() {
  document.querySelectorAll(".lccell").forEach(cell => {
    const f = cell.firstElementChild, rot = +cell.dataset.rot, w = cell.clientWidth, h = cell.clientHeight, side = Math.abs(rot) === 90;
    f.style.width = (side ? h : w) + "px"; f.style.height = (side ? w : h) + "px";
    f.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
  });
}
addEventListener("resize", () => { if (!$("#table").hidden) fit(); });

function renderFace(i, { keepExtra = false } = {}) {
  const f = document.querySelector(`.face[data-p="${i}"]`); if (!f) return;
  const p = S.players[i], dead = isDead(p, i), extraOpen = keepExtra && f.querySelector(".fextra:not([hidden])");
  const marks = [p.poison ? `☠ ${p.poison}` : "", p.tax ? `impuesto +${p.tax * 2}` : "",
    ...Object.entries(p.cmd).filter(([, v]) => v).map(([j, v]) => `⚔ ${v} de ${esc(S.players[j] ? S.players[j].name : "?")}`)].filter(Boolean);
  f.classList.toggle("dead", dead);
  f.innerHTML = `${p.art ? `<div class="fart" style="background-image:url('${esc(p.art)}')"></div>` : ""}
    <button class="tap up" data-tap="${i}" data-d="1" aria-label="Sumar una vida a ${esc(p.name)}"><span aria-hidden="true">+</span></button>
    <button class="tap down" data-tap="${i}" data-d="-1" aria-label="Quitar una vida a ${esc(p.name)}"><span aria-hidden="true">−</span></button>
    <div class="finfo">
      <div class="fname">${esc(p.name)}${p.cmdName ? `<small>${esc(p.cmdName)}</small>` : ""}</div>
      <div class="flife" aria-live="polite">${p.life}</div>
      <div class="fdelta" data-delta="${i}"></div>
      ${dead ? '<div class="fdead">Eliminado</div>' : ""}
      ${marks.length ? `<div class="fmarks">${marks.join(" · ")}</div>` : ""}
    </div>
    <button class="fmore" data-more="${i}" aria-label="Veneno, daño de comandante e impuesto de ${esc(p.name)}">⋯</button>
    <div class="fextra" data-extra="${i}"${extraOpen ? "" : " hidden"}>${extraHTML(i)}</div>`;
}
// Contadores extra del jugador: veneno, impuesto y daño que le ha hecho el comandante de cada rival.
function extraHTML(i) {
  const p = S.players[i];
  const row = (label, k, v, show = v) => `<div class="xrow"><span>${label}</span><button data-x="${k}" data-d="-1" aria-label="Menos">−</button><b>${show}</b><button data-x="${k}" data-d="1" aria-label="Más">+</button></div>`;
  return `<div class="xbox">
    ${row("☠ Veneno", "poison", p.poison)}
    ${row("Impuesto de comandante", "tax", p.tax, p.tax ? "+" + p.tax * 2 : "0")}
    <div class="xsub">Daño de comandante que has recibido (también resta vidas)</div>
    ${S.players.slice(0, S.n).map((q, j) => j === i ? "" : row(`⚔ ${esc(q.name)}`, "cmd:" + j, p.cmd[j] || 0)).join("")}
    <button class="xclose" data-xclose="${i}">Listo</button></div>`;
}

/* ---------- tocar y mantener ---------- */
const deltas = {}, deltaTimers = {};
function change(i, d) {
  const p = S.players[i]; p.life += d; save();
  deltas[i] = (deltas[i] || 0) + d;
  renderFace(i, { keepExtra: true });
  const el = document.querySelector(`[data-delta="${i}"]`);
  if (el) { el.textContent = (deltas[i] > 0 ? "+" : "") + deltas[i]; el.classList.add("on"); }
  clearTimeout(deltaTimers[i]);
  deltaTimers[i] = setTimeout(() => { deltas[i] = 0; const e2 = document.querySelector(`[data-delta="${i}"]`); if (e2) e2.classList.remove("on"); }, 1800);
  if (navigator.vibrate) navigator.vibrate(8);
}
let hold = null;
$("#grid").addEventListener("pointerdown", e => {
  const t = e.target.closest("[data-tap]"); if (!t) return;
  e.preventDefault();
  const i = +t.dataset.tap, d = +t.dataset.d;
  t.classList.add("pressed");
  // Mantener pulsado: de 10 en 10 (a los 0,45 s y luego cada 0,35 s). Un toque corto: de 1 en 1.
  hold = { t, i, d, big: false, timer: setTimeout(function rep() { hold.big = true; change(i, d * 10); hold.timer = setTimeout(rep, 350); }, 450) };
});
const endHold = e => {
  if (!hold) return;
  clearTimeout(hold.timer); hold.t.classList.remove("pressed");
  if (!hold.big && e.type === "pointerup") change(hold.i, hold.d);
  hold = null;
};
addEventListener("pointerup", endHold); addEventListener("pointercancel", endHold);
$("#grid").addEventListener("contextmenu", e => e.preventDefault()); // la pulsación larga no abre el menú del navegador
$("#grid").addEventListener("click", e => {
  const m = e.target.closest("[data-more]"), x = e.target.closest("[data-x]"), cl = e.target.closest("[data-xclose]");
  if (m) { const box = document.querySelector(`[data-extra="${m.dataset.more}"]`); box.hidden = !box.hidden; return; }
  if (cl) { document.querySelector(`[data-extra="${cl.dataset.xclose}"]`).hidden = true; return; }
  if (!x) return;
  const i = +x.closest("[data-extra]").dataset.extra, p = S.players[i], d = +x.dataset.d, k = x.dataset.x;
  if (k === "poison") p.poison = Math.max(0, p.poison + d);
  else if (k === "tax") p.tax = Math.max(0, p.tax + d);
  else if (k.startsWith("cmd:")) {
    const j = k.slice(4), now = Math.max(0, (p.cmd[j] || 0) + d);
    if (now !== (p.cmd[j] || 0)) { p.life -= now - (p.cmd[j] || 0); p.cmd[j] = now; } // el daño de comandante también quita vidas
  }
  save(); renderFace(i, { keepExtra: true });
});

/* ---------- menú central ---------- */
function openMenu() { $("#menu").hidden = false; $("#roll").textContent = ""; }
function closeMenu() { $("#menu").hidden = true; }
$("#hub").addEventListener("click", openMenu);
$("#menu").addEventListener("click", e => {
  if (e.target === $("#menu")) { closeMenu(); return; }
  const b = e.target.closest("[data-m]"); if (!b) return;
  const a = b.dataset.m, rnd = n => 1 + Math.floor(Math.random() * n);
  if (a === "close") closeMenu();
  else if (a === "d6") $("#roll").textContent = `Dado de 6: ${rnd(6)}`;
  else if (a === "d20") $("#roll").textContent = `Dado de 20: ${rnd(20)}`;
  else if (a === "coin") $("#roll").textContent = `Moneda: ${Math.random() < 0.5 ? "cara" : "cruz"}`;
  else if (a === "reset") {
    if (!confirm(`¿Reiniciar? Todos vuelven a ${S.start} vidas, sin veneno, daño de comandante ni impuesto.`)) return;
    S.players.forEach(p => { p.life = S.start; p.poison = 0; p.tax = 0; p.cmd = {}; }); save(); closeMenu(); renderTable();
  } else if (a === "setup") showSetup();
  else if (a === "first") { closeMenu(); pickFirst(); }
});
// ¿Quién empieza? Se iluminan los paneles por turnos, cada vez más despacio, hasta pararse en uno.
function pickFirst() {
  const faces = [...document.querySelectorAll(".face")], win = Math.floor(Math.random() * S.n);
  const steps = S.n * 3 + win; let k = 0;
  const tick = () => {
    faces.forEach(f => f.classList.remove("pick"));
    faces[k % S.n].classList.add("pick");
    if (k >= steps) { faces[win].classList.add("chosen"); setTimeout(() => faces.forEach(f => f.classList.remove("pick", "chosen")), 2600); return; }
    k++; setTimeout(tick, 70 + k * 12);
  };
  tick();
}

/* ---------- pantalla encendida ---------- */
// Que el móvil no se apague mientras se juega (donde el navegador lo permite).
let lock = null;
async function keepAwake() {
  try { if ("wakeLock" in navigator && !lock && document.visibilityState === "visible") { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !$("#table").hidden) keepAwake(); });

// Al abrir: si había una partida empezada, se sigue en la mesa; si no, a preparar la partida.
if (S.started) showTable(); else showSetup();
