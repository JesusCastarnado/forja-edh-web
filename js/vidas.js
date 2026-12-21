// Contador de vidas para jugar en persona (vidas.html). El móvil va en el centro de la mesa y cada panel
// mira hacia su jugador. Toca la mitad de arriba de tu panel para sumar y la de abajo para restar; si
// mantienes pulsado, va de 10 en 10. Abajo a la derecha, el mapa de la mesa con el daño de comandante de cada rival (resta
// vidas); abajo a la izquierda, veneno e impuesto. Al tocar uno, los botones grandes lo llevan a él.
// Todo se guarda en el navegador (si recargas, sigues donde estabas) y funciona sin conexión.
import("./analytics.js").catch(() => {}); // aparte: si un bloqueador lo corta (o no hay conexión), la web carga igual
import * as SF from "./scryfall.js";

const $ = s => document.querySelector(s);
// App instalada (abierta desde el icono): para dejar hueco a la barra de la hora del iPhone.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) document.documentElement.classList.add("standalone");
// Para que funcione sin conexión, el service worker de la web también vale aquí.
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("/sw.js").catch(() => {});
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "forja-vidas";
const COLORS = ["#6b4aa0", "#2468a0", "#2f7a46", "#a03a34", "#9a7424", "#2f7d78"];
// Formas de sentarse a la mesa, para cada número de jugadores. Cada asiento: [fila, columna, columnas que ocupa,
// hacia dónde mira en grados]: 180 = el que está enfrente (arriba), 90 = lado izquierdo, −90 = lado derecho, 0 = abajo.
const T = 180, L = 90, R = -90, B = 0;
const LAYOUTS = {
  2: [
    { id: "frente", label: "Uno enfrente del otro", rows: 2, cols: 1, cells: [[1, 1, 1, T], [2, 1, 1, B]] },
    { id: "lados", label: "A los dos lados", rows: 1, cols: 2, cells: [[1, 1, 1, L], [1, 2, 1, R]] },
    { id: "juntos", label: "Juntos, del mismo lado", rows: 1, cols: 2, cells: [[1, 1, 1, B], [1, 2, 1, B]] },
  ],
  3: [
    { id: "arriba", label: "Uno enfrente y dos a los lados", rows: 2, cols: 2, cells: [[1, 1, 2, T], [2, 1, 1, L], [2, 2, 1, R]] },
    { id: "abajo", label: "Dos a los lados y uno abajo", rows: 2, cols: 2, cells: [[1, 1, 1, L], [1, 2, 1, R], [2, 1, 2, B]] },
    { id: "dosuno", label: "Dos enfrente de uno", rows: 2, cols: 2, cells: [[1, 1, 1, T], [1, 2, 1, T], [2, 1, 2, B]] },
  ],
  4: [
    { id: "lados", label: "Dos a cada lado", rows: 2, cols: 2, cells: [[1, 1, 1, L], [1, 2, 1, R], [2, 1, 1, L], [2, 2, 1, R]] },
    { id: "cruz", label: "Uno en cada lado de la mesa", rows: 3, cols: 2, cells: [[1, 1, 2, T], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 2, B]] },
    { id: "frente", label: "Dos enfrente de dos", rows: 2, cols: 2, cells: [[1, 1, 1, T], [1, 2, 1, T], [2, 1, 1, B], [2, 2, 1, B]] },
  ],
  5: [
    { id: "arriba", label: "Uno enfrente y dos a cada lado", rows: 3, cols: 2, cells: [[1, 1, 2, T], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 1, L], [3, 2, 1, R]] },
    { id: "abajo", label: "Dos a cada lado y uno abajo", rows: 3, cols: 2, cells: [[1, 1, 1, L], [1, 2, 1, R], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 2, B]] },
    { id: "cabeceras", label: "Uno enfrente, uno a cada lado y dos abajo", rows: 3, cols: 2, cells: [[1, 1, 2, T], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 1, B], [3, 2, 1, B]] },
  ],
  6: [
    { id: "lados", label: "Tres a cada lado", rows: 3, cols: 2, cells: [[1, 1, 1, L], [1, 2, 1, R], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 1, L], [3, 2, 1, R]] },
    { id: "cabeceras", label: "Uno en cada cabecera y dos a cada lado", rows: 4, cols: 2, cells: [[1, 1, 2, T], [2, 1, 1, L], [2, 2, 1, R], [3, 1, 1, L], [3, 2, 1, R], [4, 1, 2, B]] },
    { id: "frente", label: "Tres enfrente de tres", rows: 2, cols: 3, cells: [[1, 1, 1, T], [1, 2, 1, T], [1, 3, 1, T], [2, 1, 1, B], [2, 2, 1, B], [2, 3, 1, B]] },
  ],
};
const layoutOf = (n = S.n) => LAYOUTS[n].find(l => l.id === (S.layouts || {})[n]) || LAYOUTS[n][0];
// Quién se sienta en cada asiento (S.order[asiento] = jugador). Se puede cambiar arrastrando el asa «⠿».
function seats() {
  const o = Array.isArray(S.order) ? S.order.filter(i => Number.isInteger(i) && i >= 0 && i < S.n) : [];
  if (o.length !== S.n || new Set(o).size !== S.n) S.order = [...Array(S.n).keys()];
  return S.order;
}

/* ---------- estado ---------- */
const blank = (i, start) => ({ name: `Jugador ${i + 1}`, color: COLORS[i % COLORS.length], art: "", cmdName: "", two: false, life: start, poison: 0, tax: 0, cmd: {} });
let S = load() || { n: 4, start: 40, players: [0, 1, 2, 3].map(i => blank(i, 40)), started: false };
function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && Array.isArray(v.players) && v.players.length ? v : null; } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
// El daño de comandante se guarda por comandante: p.cmd["3"] es el del jugador 3 y p.cmd["3b"] el de su segundo
// comandante (partner o fondo). Solo cuenta el de los jugadores que siguen en la partida.
const isDead = (p, i) => p.life <= 0 || p.poison >= 10 || Object.entries(p.cmd).some(([k, v]) => { const j = parseInt(k, 10); return j !== i && j < S.n && v >= 21; });
// Juega con dos comandantes (partner, fondo…): marcado al preparar la partida o con «A + B» en el comandante.
const twoCmd = p => !!(p.two || (p.cmdName || "").includes(" + "));
// Nombre corto de un comandante del jugador q (b = el segundo): «Jugador 2» o, con partners, «Jugador 2 (Kraum)».
function cmdLabel(q, b) {
  const s = S.players[q]; if (!twoCmd(s)) return s.name;
  const nm = (s.cmdName || "").split(" + ").map(x => x.trim()).filter(Boolean)[b ? 1 : 0];
  return `${s.name} (${nm ? nm.split(",")[0] : b ? "comandante 2" : "comandante 1"})`;
}

/* ===================== preparar la partida ===================== */
function renderSetup() {
  $("#sPlayers").innerHTML = [2, 3, 4, 5, 6].map(n => `<button class="btn sm" data-n="${n}" aria-pressed="${S.n === n}">${n}</button>`).join("");
  $("#sLife").innerHTML = [20, 30, 40].map(v => `<button class="btn sm" data-life="${v}" aria-pressed="${S.start === v}">${v}</button>`).join("");
  // Formas de mesa: un dibujo del móvil con cada asiento; la flecha señala dónde se sienta cada jugador.
  const cur = layoutOf();
  $("#sLayout").innerHTML = LAYOUTS[S.n].map(l => `<button type="button" class="lclay" data-lay="${l.id}" role="radio" aria-checked="${l === cur}" title="${esc(l.label)}">
      <span class="mini" style="grid-template-rows:repeat(${l.rows},1fr);grid-template-columns:repeat(${l.cols},1fr)">${l.cells.map(([r, c, s, rot]) =>
        `<i style="grid-row:${r};grid-column:${c} / span ${s}"><b style="transform:rotate(${rot}deg)">▼</b></i>`).join("")}</span>
      <small>${esc(l.label)}</small>${tight(l) ? '<em class="lcwarn">Pequeño en esta pantalla</em>' : ""}</button>`).join("");
  const decks = savedDecks();
  $("#sNames").innerHTML = S.players.slice(0, S.n).map((p, i) => `<div class="lcp" data-i="${i}">
      <button class="lcdot" data-color="${i}" style="background:${esc(p.color)}" title="Cambiar color" aria-label="Cambiar el color de ${esc(p.name)}"></button>
      <input type="text" class="lcname" data-name="${i}" value="${esc(p.name)}" maxlength="20" aria-label="Nombre del jugador ${i + 1}">
      <div class="lccmd"><input type="text" data-cmd="${i}" value="${esc(p.cmdName)}" placeholder="Comandante (opcional)" autocomplete="off" aria-label="Comandante del jugador ${i + 1}">
        <ul class="lcac" data-ac="${i}" hidden></ul>
        <label class="lctwo"><input type="checkbox" data-two="${i}"${twoCmd(p) ? " checked" : ""}> Dos comandantes (partner, fondo…)</label></div>
      ${decks.length ? `<select data-deck="${i}" aria-label="Elegir uno de tus mazos"><option value="">Mis mazos…</option>${decks.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select>` : ""}
      ${p.art ? `<span class="lcart" style="background-image:url('${esc(p.art)}')" title="${esc(p.cmdName)}"></span>` : ""}
    </div>`).join("");
  const going = S.started && S.players.slice(0, S.n).some(p => p.life !== S.start || p.poison || p.tax);
  $("#sStart").textContent = going ? "Seguir con la partida" : "Empezar · " + S.n + " jugadores · " + S.start + " vidas";
  $("#sResume").hidden = !going;
  $("#sResume").textContent = going ? "Hay una partida a medias: «Seguir» la retoma con las mismas vidas; para empezar de cero, usa «Reiniciar vidas» en el menú de la mesa." : "";
}
// Una forma de mesa en la que algún panel saldría muy estrecho en esta pantalla (p. ej. tres enfrente de tres en
// un móvil): se avisa al elegirla. Mide con la pantalla en vertical, como se deja el móvil en la mesa.
function tight(l) {
  const W = Math.min(innerWidth, innerHeight), H = Math.max(innerWidth, innerHeight);
  return Math.min(W / l.cols, H / l.rows) < 150;
}
// Los mazos guardados en «Mis mazos» (en este navegador), para poner su comandante de un toque.
function savedDecks() {
  try { const all = JSON.parse(localStorage.getItem("forja-mazos") || "[]"); return Array.isArray(all) ? all.filter(d => d && d.id && (d.cmds || []).length).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 30) : []; }
  catch { return []; }
}
function setPlayers(n) {
  for (let i = S.players.length; i < n; i++) S.players.push(blank(i, S.start));
  S.n = n; S.order = null; save(); renderSetup();
}
$("#setup").addEventListener("click", e => {
  const n = e.target.closest("[data-n]"), l = e.target.closest("[data-life]"), c = e.target.closest("[data-color]"), pick = e.target.closest("[data-pickcmd]"), lay = e.target.closest("[data-lay]");
  if (lay) { S.layouts = { ...(S.layouts || {}), [S.n]: lay.dataset.lay }; save(); renderSetup(); return; }
  if (n) setPlayers(+n.dataset.n);
  else if (l) { const v = +l.dataset.life; S.players.forEach(p => { if (p.life === S.start) p.life = v; }); S.start = v; save(); renderSetup(); }
  else if (c) { const p = S.players[+c.dataset.color], k = COLORS.indexOf(p.color); p.color = COLORS[(k + 1) % COLORS.length]; save(); renderSetup(); }
  else if (pick) { const i = +pick.dataset.i, p = S.players[i]; p.cmdName = pick.dataset.pickcmd; p.art = pick.dataset.art || ""; save(); renderSetup(); }
});
$("#setup").addEventListener("change", e => {
  const two = e.target.closest("[data-two]");
  if (two) { const p = S.players[+two.dataset.two]; p.two = two.checked; if (!two.checked && p.cmdName.includes(" + ")) p.cmdName = p.cmdName.split(" + ")[0]; save(); renderSetup(); return; }
  const d = e.target.closest("[data-deck]"); if (!d || !d.value) return;
  const deck = savedDecks().find(x => x.id === d.value), p = S.players[+d.dataset.deck];
  if (deck) { p.cmdName = deck.cmds.join(" + "); p.two = deck.cmds.length > 1; p.art = (deck.stats && deck.stats.art) || ""; save(); renderSetup(); }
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
  const lay = layoutOf(), grid = $("#grid"), order = seats();
  grid.style.gridTemplateRows = `repeat(${lay.rows}, minmax(0, 1fr))`;
  grid.style.gridTemplateColumns = `repeat(${lay.cols}, minmax(0, 1fr))`;
  grid.innerHTML = lay.cells.map(([r, c, span, rot], k) => { const i = order[k];
    return `<section class="lccell" style="grid-row:${r};grid-column:${c} / span ${span}" data-rot="${rot}" data-seat="${k}">
      <div class="face" data-p="${i}" style="--pc:${esc(S.players[i].color)}"></div></section>`; }).join("");
  for (let i = 0; i < S.n; i++) renderFace(i);
  fit();
}
// Cada panel se gira hacia su jugador; los de lado intercambian ancho y alto para ocupar toda la celda.
function fit() {
  const g = $("#grid"), lay = layoutOf(), ar = g.clientWidth / Math.max(1, g.clientHeight); // proporción de la pantalla
  document.querySelectorAll(".lccell").forEach(cell => {
    const f = cell.firstElementChild, rot = +cell.dataset.rot, w = cell.clientWidth, h = cell.clientHeight, side = Math.abs(rot) === 90;
    const fw = side ? h : w, fh = side ? w : h;
    f.style.width = fw + "px"; f.style.height = fh + "px";
    f.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
    // Mapa de la mesa (daño de comandante): una miniatura de la pantalla, con la misma proporción. Visto desde el
    // panel, los de lado lo ven girado, igual que ven el móvil. Va en la esquina, a un lado del número: puede ocupar
    // hasta ~1/3 del ancho y, si cabe, hasta 6/10 del alto (así las casillas no se quedan diminutas con 5 o 6).
    const bwPer = side ? 1 / ar : ar; // ancho / alto del mapa visto desde el panel
    const mapBox = maxH => { let bh = Math.min(fh * 0.6, 150, maxH), bw = bh * bwPer; if (bw > fw * 0.36) { bw = fw * 0.36; bh = bw / bwPer; } return [bw, bh]; };
    // Veneno e impuesto: su tamaño va con el alto del panel (no con las casillas del mapa), para que se puedan tocar
    // (en un panel muy estrecho, algo más pequeños, para que quepan al lado del mapa).
    const sizes = ([bw]) => { const cf = Math.max(12, Math.min(22, fh * 0.075, (fw - bw - 32) / 3.4)); return [cf, cf * 3.4 + 8, cf * 2.2 * 2 + 3 + 8]; };
    // El número y el nombre van en el hueco que dejan el veneno, el mapa y el asa, así nunca se montan encima:
    // - entre las dos columnas (veneno a la izquierda, mapa a la derecha);
    // - entre el asa (arriba) y ellos (abajo), con el mapa a un tercio del alto como mucho;
    // - o arriba, desde el borde, apartándose del asa solo a los lados (a los dos, porque el asa puede pasar
    //   a la otra esquina): en paneles anchos y bajos (los de los lados con 5 o 6) deja el número mucho más grande.
    // Gana lo que deje el número más grande (como lo calcula el CSS de .flife con dos cifras).
    const gs = Math.max(32, Math.min(44, fh * 0.16)) + 12;
    const big = ([t, r, b, l]) => { const w = fw - r - l, h = fh - t - b; return w > 0 && h > 0 ? Math.min(h * 0.54, w * 0.86 / 1.24) : 0; };
    const boxC = mapBox(Infinity), [, cwC] = sizes(boxC), cols = [0, Math.max(boxC[0] + 16, gs), 0, Math.max(cwC + 8, gs)];
    const boxR = mapBox(fh * 0.34), [, , chR] = sizes(boxR), bottom = Math.max(boxR[1] + 8, chR) + 8;
    const rows = [gs, 0, bottom, 0], mid = [0, gs, bottom, gs];
    const best = [[cols, boxC], [rows, boxR], [mid, boxR]].reduce((a, c) => (big(c[0]) > big(a[0]) ? c : a));
    const [ins, box] = best, [bw, bh] = box, [cf] = sizes(box);
    f.style.setProperty("--cf", cf + "px");
    ["--it", "--ir", "--ib", "--il"].forEach((k, n) => f.style.setProperty(k, ins[n] + "px"));
    const mw = side ? bh : bw, mh = side ? bw : bh, cellMin = Math.min(mw / lay.cols, mh / lay.rows);
    f.style.setProperty("--bw", bw + "px"); f.style.setProperty("--bh", bh + "px");
    f.style.setProperty("--mw", mw + "px"); f.style.setProperty("--mh", mh + "px");
    f.style.setProperty("--mf", Math.max(10, Math.min(22, cellMin * 0.5)) + "px");
    // Si las casillas quedan demasiado pequeñas para el dedo (pasa en los paneles de lado con 5 o 6 jugadores, o con
    // un rival con dos comandantes, que parte su casilla en dos), el mapa pequeño solo se mira: al tocarlo se abre
    // en grande dentro del panel para elegir la casilla.
    const i = +f.dataset.p, halves = S.players.slice(0, S.n).some((q, j) => j !== i && twoCmd(q));
    f.classList.toggle("mapzoom", (halves ? cellMin / 2 : cellMin) < 24);
    let zh = Math.min(fh - 48, 420), zw = zh * bwPer; // mapa grande: casi todo el panel, debajo del título
    if (zw > fw - 16) { zw = fw - 16; zh = zw / bwPer; }
    const zmw = side ? zh : zw, zmh = side ? zw : zh;
    f.style.setProperty("--zbw", zw + "px"); f.style.setProperty("--zbh", zh + "px");
    f.style.setProperty("--zmw", zmw + "px"); f.style.setProperty("--zmh", zmh + "px");
    f.style.setProperty("--zf", Math.max(14, Math.min(34, Math.min(zmw / lay.cols, zmh / lay.rows) * 0.4)) + "px");
  });
  placeHub(); gripsClear();
}
// El botón del menú va en el centro de la pantalla; si ahí tapa un número, un nombre, el mapa o el veneno de alguien
// (pasa con dos paneles uno al lado del otro), se sube o se baja por la raya entre paneles hasta un sitio libre.
// Se prueban puntos de todas las rayas entre paneles, del más cercano al centro al más lejano; si en ninguna raya hay
// hueco (pasa en el iPhone con la barra de Safari, que deja la pantalla más baja), cualquier punto libre de la mesa.
function placeHub() {
  const hub = $("#hub"), t = $("#table").getBoundingClientRect(), m = 4, half = hub.offsetWidth / 2;
  const parts = [...document.querySelectorAll(".flife, .fname, .fmap, .fcount")].map(el => el.getBoundingClientRect());
  const free = (x, y) => x - half >= t.left && y - half >= t.top && x + half <= t.right && y + half <= t.bottom
    && !parts.some(p => p.right > x - half - m && p.left < x + half + m && p.bottom > y - half - m && p.top < y + half + m);
  const cells = [...document.querySelectorAll(".lccell")].map(c => c.getBoundingClientRect()), seams = [], step = 8;
  for (const a of cells) for (const b of cells) {
    // b justo a la derecha de a (raya vertical) o justo debajo (raya horizontal), en el tramo que comparten
    if (Math.abs(b.left - a.right) < 12) for (let y = Math.max(a.top, b.top); y <= Math.min(a.bottom, b.bottom); y += step) seams.push([(a.right + b.left) / 2, y]);
    if (Math.abs(b.top - a.bottom) < 12) for (let x = Math.max(a.left, b.left); x <= Math.min(a.right, b.right); x += step) seams.push([x, (a.bottom + b.top) / 2]);
  }
  const cx = t.left + t.width / 2, cy = t.top + t.height / 2, near = (p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy);
  const grid = [];
  for (let y = t.top + half; y <= t.bottom - half; y += step) for (let x = t.left + half; x <= t.right - half; x += step) grid.push([x, y]);
  const spot = [[cx, cy], ...seams.sort(near), ...grid.sort(near)].find(([x, y]) => free(x, y));
  const [x, y] = spot || [cx, cy]; // si no hay sitio libre, en el centro
  hub.style.left = ((x - t.left) / t.width * 100).toFixed(2) + "%"; hub.style.top = ((y - t.top) / t.height * 100).toFixed(2) + "%";
}
// El asa ⠿ va arriba a la izquierda de cada panel; si ahí la tapa el botón central del menú, pasa a la derecha.
function gripsClear() {
  const hub = $("#hub").getBoundingClientRect(), m = 8;
  document.querySelectorAll(".face").forEach(f => {
    f.classList.remove("gripr");
    const g = f.querySelector(".fgrip"); if (!g) return;
    const r = g.getBoundingClientRect();
    const hit = r.right > hub.left - m && r.left < hub.right + m && r.bottom > hub.top - m && r.top < hub.bottom + m;
    f.classList.toggle("gripr", hit);
  });
}
addEventListener("resize", () => { if (!$("#table").hidden) fit(); });

// Qué llevan ahora los botones grandes de cada panel: las vidas (sin modo), el daño de comandante de un rival
// (mode[i] = "cmd:3" o "cmd:3b"), el veneno ("poison") o el impuesto de comandante ("tax").
const mode = {}, modeTimers = {};
function modeInfo(i) {
  const p = S.players[i], m = mode[i];
  if (m === "poison") return { title: "☠ Veneno", value: p.poison, lethal: p.poison >= 10, color: "#3f8f3a", what: "un contador de veneno" };
  if (m === "tax") return { title: "Impuesto de comandante", value: "+" + p.tax * 2, lethal: false, color: "#9a7424", what: "un lanzamiento del comandante",
    sub: p.tax === 1 ? "lanzado 1 vez" : `lanzado ${p.tax} veces` };
  if (m && m.startsWith("cmd:")) {
    const k = m.slice(4), q = parseInt(k, 10), v = p.cmd[k] || 0, src = S.players[q], who = esc(src ? cmdLabel(q, k.endsWith("b")) : "");
    if (src) return { title: `⚔ Daño de ${who}`, value: v, lethal: v >= 21, color: src.color, what: `daño de comandante de ${who}` };
  }
  return null;
}
function renderFace(i) {
  const f = document.querySelector(`.face[data-p="${i}"]`); if (!f) return;
  const p = S.players[i], dead = isDead(p, i), mi = modeInfo(i);
  f.classList.toggle("dead", dead);
  f.classList.toggle("cmdmode", !!mi);
  if (mi) f.style.setProperty("--sc", mi.color); else f.style.removeProperty("--sc");
  const what = mi ? mi.what : "una vida";
  f.innerHTML = `${p.art ? `<div class="fart" style="background-image:url('${esc(p.art)}')"></div>` : ""}
    <button class="tap up" data-tap="${i}" data-d="1" aria-label="Sumar ${what} a ${esc(p.name)}"><span aria-hidden="true">+</span></button>
    <button class="tap down" data-tap="${i}" data-d="-1" aria-label="Quitar ${what} a ${esc(p.name)}"><span aria-hidden="true">−</span></button>
    <div class="finfo">
      ${mi ? `<div class="fname">${mi.title}<small>${esc(p.name)} · ${p.life} vidas${mi.sub ? " · " + mi.sub : ""}</small></div>
      <div class="flife${mi.lethal ? " lethal" : ""}" style="--dg:${digits(mi.value)}" aria-live="polite">${mi.value}</div>`
      : `<div class="fname">${esc(p.name)}${p.cmdName ? `<small>${esc(p.cmdName)}</small>` : ""}</div>
      <div class="flife" style="--dg:${digits(p.life)}" aria-live="polite">${p.life}</div>`}
      <div class="fdelta" data-delta="${i}"></div>
      ${dead ? '<div class="fdead">Eliminado</div>' : ""}
    </div>
    <button class="fgrip" data-grip="${i}" title="Mantén pulsado y arrastra a otro sitio" aria-label="Cambiar de sitio a ${esc(p.name)}: mantén pulsado y arrastra">${GRIP}</button>
    ${countersHTML(i)}
    ${mapHTML(i)}
    ${zoom[i] ? `<div class="fpick" data-pickclose="${i}"><div class="fpicktitle">¿De quién es el daño? <small>(toca fuera para cerrar)</small></div>${mapHTML(i)}</div>` : ""}`;
}
const zoom = {}; // zoom[i]: el mapa del panel de i está abierto en grande
// Cifras del número grande (mínimo 2): con más cifras, la letra baja para que quepa a lo ancho.
const digits = v => Math.max(2, String(v).length);
// Veneno e impuesto de comandante (abajo a la izquierda): al tocarlos, los botones grandes los suman o restan.
function countersHTML(i) {
  const p = S.players[i];
  return `<div class="fcount">
    <button class="mc ct${mode[i] === "poison" ? " sel" : ""}${p.poison >= 10 ? " lethal" : ""}" data-cm="${i}" data-from="poison" style="--qc:#3f8f3a"
      aria-label="Veneno: ${p.poison}"><small>☠</small><b>${p.poison}</b></button>
    <button class="mc ct${mode[i] === "tax" ? " sel" : ""}" data-cm="${i}" data-from="tax" style="--qc:#9a7424"
      aria-label="Impuesto de comandante: +${p.tax * 2}"><small>Imp.</small><b>+${p.tax * 2}</b></button>
  </div>`;
}
// Mapa de la mesa en pequeño (abajo a la derecha): cada casilla es un asiento y enseña el daño de comandante que te
// ha hecho quien se sienta ahí; la tuya dice «Tú». Toca una casilla para llevar ese daño con los botones grandes.
function mapHTML(i) {
  const lay = layoutOf(), order = seats(), me = order.indexOf(i), rot = lay.cells[me][3], p = S.players[i];
  const cells = lay.cells.map(([r, c, span], k) => {
    const q = order[k], pos = `grid-row:${r};grid-column:${c} / span ${span}`;
    if (q === i) return `<button class="mc me" data-cm="${i}" data-from="" style="${pos}" aria-label="Volver a las vidas"><b>Tú</b></button>`;
    const src = S.players[q];
    const one = (k, style) => { const v = p.cmd[k] || 0;
      return `<button class="mc${mode[i] === "cmd:" + k ? " sel" : ""}${v >= 21 ? " lethal" : ""}" data-cm="${i}" data-from="cmd:${k}" style="${style}"
        aria-label="Daño de comandante de ${esc(cmdLabel(q, k.endsWith("b")))}: ${v}"><b>${v}</b></button>`; };
    if (!twoCmd(src)) return one(String(q), `${pos};--qc:${esc(src.color)}`);
    // Con dos comandantes, la casilla se parte en dos (una por comandante), una al lado de la otra vistas desde el panel.
    return `<div class="mc2" style="${pos};--qc:${esc(src.color)};flex-direction:${Math.abs(rot) === 90 ? "column" : "row"}">${one(String(q), "")}${one(q + "b", "")}</div>`;
  }).join("");
  return `<div class="fmap"><div class="fmapin" style="transform:translate(-50%,-50%) rotate(${-rot}deg);grid-template-rows:repeat(${lay.rows},1fr);grid-template-columns:repeat(${lay.cols},1fr);--tr:${rot}deg">${cells}</div></div>`;
}
// Tocar la misma casilla otra vez, «Tú» o 10 s sin tocar nada: vuelve a las vidas.
function setMode(i, m) {
  clearTimeout(modeTimers[i]);
  if (m == null || mode[i] === m) delete mode[i]; else mode[i] = m;
  deltas[i] = 0;
  if (mode[i] != null) modeTimers[i] = setTimeout(() => setMode(i, null), 10000);
  renderFace(i);
}

/* ---------- cambiar de sitio: arrastrar el asa «⠿» ---------- */
// Mantén pulsado el asa de seis puntos de un panel y suéltalo sobre otro: los dos jugadores se cambian de sitio
// (con sus vidas, contadores y colores; solo cambia dónde se ven).
const GRIP = '<svg viewBox="0 0 12 18" width="12" height="18" aria-hidden="true" fill="currentColor"><circle cx="3" cy="3" r="1.7"/><circle cx="9" cy="3" r="1.7"/><circle cx="3" cy="9" r="1.7"/><circle cx="9" cy="9" r="1.7"/><circle cx="3" cy="15" r="1.7"/><circle cx="9" cy="15" r="1.7"/></svg>';
let drag = null;
const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest(".lccell"); };
function dragStart() {
  if (!drag || drag.on) return;
  drag.on = true;
  const p = S.players[drag.player], g = document.createElement("div");
  g.className = "lcghost"; g.style.setProperty("--pc", p.color); g.innerHTML = `${GRIP}<span>${esc(p.name)}</span>`;
  document.body.append(g); drag.ghost = g;
  drag.cell.classList.add("lifted");
  if (navigator.vibrate) navigator.vibrate(15);
  dragMove(drag.x, drag.y);
}
function dragMove(x, y) {
  drag.x = x; drag.y = y;
  if (!drag.on) { if (Math.hypot(x - drag.x0, y - drag.y0) > 8) dragStart(); return; }
  drag.ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`;
  const over = cellAt(x, y);
  document.querySelectorAll(".lccell.dropto").forEach(c => { if (c !== over) c.classList.remove("dropto"); });
  if (over && over !== drag.cell) over.classList.add("dropto");
}
function dragEnd(drop) {
  if (!drag) return;
  const d = drag; drag = null;
  clearTimeout(d.timer);
  if (d.ghost) d.ghost.remove();
  document.querySelectorAll(".lccell.lifted, .lccell.dropto").forEach(c => c.classList.remove("lifted", "dropto"));
  if (!d.on || !drop) return;
  const over = cellAt(d.x, d.y); if (!over || over === d.cell) return;
  const a = +d.cell.dataset.seat, b = +over.dataset.seat, o = seats();
  [o[a], o[b]] = [o[b], o[a]]; save(); renderTable();
}
$("#grid").addEventListener("pointerdown", e => {
  const g = e.target.closest("[data-grip]"); if (!g) return;
  e.preventDefault(); e.stopPropagation();
  drag = { player: +g.dataset.grip, cell: g.closest(".lccell"), x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false, ghost: null, timer: setTimeout(dragStart, 250) };
}, true);
addEventListener("pointermove", e => { if (drag) { e.preventDefault(); dragMove(e.clientX, e.clientY); } }, { passive: false });
addEventListener("pointerup", () => dragEnd(true));
addEventListener("pointercancel", () => dragEnd(false));

/* ---------- historial y deshacer ---------- */
// Cada cambio guarda cómo estaba el jugador antes. Los toques seguidos al mismo contador del mismo jugador (con menos
// de 4 s entre uno y otro) cuentan como un solo cambio, así «Deshacer» quita la ráfaga entera. Se guardan los 60 últimos.
const snap = i => { const p = S.players[i]; return { i, life: p.life, poison: p.poison, tax: p.tax, cmd: { ...p.cmd } }; };
function logStart(i, key) {
  if (!Array.isArray(S.log)) S.log = [];
  const last = S.log[S.log.length - 1], now = Date.now();
  if (last && !last.all && last.i === i && last.key === key && now - last.t < 4000) return last;
  const e = { i, key, t: now, snap: [snap(i)] };
  S.log.push(e); if (S.log.length > 60) S.log.shift();
  return e;
}
function logEnd(e) {
  const b = e.snap[0], p = S.players[e.i], k = e.key, ck = k.slice(4); e.t = Date.now();
  e.txt = `${p.name}: ` + (k === "life" ? `vidas ${b.life} → ${p.life}`
    : k === "poison" ? `veneno ${b.poison} → ${p.poison}`
    : k === "tax" ? `impuesto +${b.tax * 2} → +${p.tax * 2}`
    : `daño de ${cmdLabel(parseInt(ck, 10), ck.endsWith("b"))} ${b.cmd[ck] || 0} → ${p.cmd[ck] || 0} (vidas ${b.life} → ${p.life})`);
}
function undo() {
  const e = (S.log || []).pop(); if (!e) return null;
  e.snap.forEach(s => { const p = S.players[s.i]; if (p) Object.assign(p, { life: s.life, poison: s.poison, tax: s.tax, cmd: { ...s.cmd } }); });
  save(); renderTable();
  return e;
}
function renderLog() {
  const log = (S.log || []).slice(-8).reverse();
  $("#undo").disabled = !log.length;
  $("#undo").textContent = log.length ? "↶ Deshacer" : "↶ Deshacer (nada que deshacer)";
  $("#log").innerHTML = log.map((e, k) => `<li${k ? "" : ' class="next"'}>${esc(e.txt)}</li>`).join("");
  $("#log").hidden = !log.length;
}

/* ---------- tocar y mantener ---------- */
const deltas = {}, deltaTimers = {};
function change(i, d) {
  const p = S.players[i], m = mode[i];
  let shown = d; // lo que cambia el número grande
  if (m === "poison" || m === "tax") { // de uno en uno, también al mantener pulsado
    const k = m, old = p[k], now = Math.max(0, old + Math.sign(d)); if (now === old) return;
    const e = logStart(i, m); p[k] = now; logEnd(e); shown = (now - old) * (k === "tax" ? 2 : 1);
  } else if (m != null) { // daño de comandante: también resta (o devuelve) vidas
    const k = m.slice(4), old = p.cmd[k] || 0, now = Math.max(0, old + d); shown = now - old;
    if (!shown) return;
    const e = logStart(i, m); p.cmd[k] = now; p.life -= shown; logEnd(e);
  } else { const e = logStart(i, "life"); p.life += d; logEnd(e); }
  if (m != null) { clearTimeout(modeTimers[i]); modeTimers[i] = setTimeout(() => setMode(i, null), 10000); }
  save();
  deltas[i] = (deltas[i] || 0) + shown;
  renderFace(i);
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
  const cm = e.target.closest("[data-cm]"), pick = e.target.closest("[data-pickclose]"), map = e.target.closest(".fmap");
  if (cm) { const i = +cm.dataset.cm; if (pick) delete zoom[i]; setMode(i, cm.dataset.from || null); return; }
  if (pick) { delete zoom[+pick.dataset.pickclose]; renderFace(+pick.dataset.pickclose); return; }
  // Mapa con casillas demasiado pequeñas: se abre en grande.
  const f = map && map.closest(".face.mapzoom"); if (f) { zoom[+f.dataset.p] = true; renderFace(+f.dataset.p); }
});

/* ---------- menú central ---------- */
function openMenu() { $("#menu").hidden = false; $("#roll").textContent = ""; renderLog(); $('#menu [data-m="close"]').focus({ preventScroll: true }); }
function closeMenu() { $("#menu").hidden = true; $("#hub").focus({ preventScroll: true }); }
document.addEventListener("keydown", e => {
  if (!$("#menu").hidden && e.key === "Escape") closeMenu();
});
$("#hub").addEventListener("click", openMenu);
$("#menu").addEventListener("click", e => {
  if (e.target === $("#menu")) { closeMenu(); return; }
  const b = e.target.closest("[data-m]"); if (!b) return;
  const a = b.dataset.m, rnd = n => 1 + Math.floor(Math.random() * n);
  if (a === "close") closeMenu();
  else if (a === "undo") { const e = undo(); $("#roll").textContent = e ? `Deshecho: ${e.txt}` : ""; renderLog(); }
  else if (a === "d6") $("#roll").textContent = `Dado de 6: ${rnd(6)}`;
  else if (a === "d20") $("#roll").textContent = `Dado de 20: ${rnd(20)}`;
  else if (a === "coin") $("#roll").textContent = `Moneda: ${Math.random() < 0.5 ? "cara" : "cruz"}`;
  else if (a === "reset") {
    if (!confirm(`¿Reiniciar? Todos vuelven a ${S.start} vidas, sin veneno, daño de comandante ni impuesto. Se puede deshacer.`)) return;
    if (!Array.isArray(S.log)) S.log = [];
    S.log.push({ all: true, key: "reset", t: Date.now(), txt: "Reiniciar vidas", snap: S.players.map((_, k) => snap(k)) });
    S.players.forEach(p => { p.life = S.start; p.poison = 0; p.tax = 0; p.cmd = {}; });
    Object.keys(mode).forEach(k => { clearTimeout(modeTimers[k]); delete mode[k]; });
    save(); closeMenu(); renderTable();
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
