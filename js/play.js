// «Jugar»: partidas de Commander online, como una mesa de verdad: no aplica las reglas, cada jugador
// mueve sus cartas (robar, jugar, girar, cementerio, exilio…) y los demás lo ven al momento.
// Red: js/playnet.js (Supabase Realtime). Cada navegador manda solo el estado PÚBLICO de su mesa.
import("./analytics.js").catch(() => {}); // aparte: si un bloqueador lo corta (o no hay conexión), la web carga igual
import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import * as Decks from "./decks.js";
import * as Cloud from "./cloud.js";
import * as Net from "./playnet.js";
import { resolve as resolveCombat, num } from "./combat.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
// Un id por pestaña (sessionStorage): sobrevive a recargar, y dos pestañas son dos jugadores distintos.
let freshTab = false;
const tabId = () => { try { let i = sessionStorage.getItem("forja-play-id"); if (!i) { freshTab = true; i = rid(); sessionStorage.setItem("forja-play-id", i); } return i; } catch { return rid(); } };
const ME = { id: tabId(), name: store.get("forja-autor") || "" };
const ZN = { lib: "la biblioteca", hand: "la mano", bf: "el campo", gy: "el cementerio", ex: "el exilio", cz: "la zona de mando" };
const PUBLIC = new Set(["bf", "gy", "ex", "cz"]);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ===================== estado ===================== */
let chosen = null;        // mazo elegido: { name, text, cmds:[nombres], art }
let lobbyNet = null, rooms = [];
let net = null, room = null; // room: { code, name, max, priv }
let people = [];          // conectados a la sala (Presence)
let R = { v: 0, started: false };  // estado común de la sala (lo manda el anfitrión o quien pasa el turno)
const pubs = new Map();   // id → estado público de cada jugador
let G = null;             // mi partida (privada)
let logs = [];
let dragging = false, pendingRender = false;
// Entrar a mitad de partida: solicitudes que recibe el anfitrión (id → { name, deck }) y la mía.
const reqs = new Map();
let myReq = null, myReqTimer = null, reqNote = "";

// La mesa se vuelve a pintar con cada cambio (tuyo o de otro jugador). En estas zonas, si el HTML es el
// mismo no se toca: así las imágenes de las cartas no se crean de nuevo cada vez (en el móvil tardaban en
// salir, porque el navegador volvía a cargarlas y dibujarlas).
{
  const d = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  for (const s of ["#bf", "#hand", "#zones", "#cmdz", "#lifeBox", "#opps", "#ppList", "#mySeatName", "#stackBox"]) {
    Object.defineProperty($(s), "innerHTML", { configurable: true, get() { return d.get.call(this); }, set(h) { if (this._h === h) return; this._h = h; d.set.call(this, h); } });
  }
}

/* ===================== arranque ===================== */
// App instalada (abierta desde el icono): para los estilos que dejan hueco a la barra de la hora del iPhone.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) document.documentElement.classList.add("standalone");
init();
async function init() {
  cleanSaves();
  $("#myName").value = ME.name;
  $("#myName").addEventListener("input", e => { ME.name = e.target.value.trim().slice(0, 24); store.set("forja-autor", ME.name); trackMe(); });
  chosen = (() => { try { return JSON.parse(store.get("forja-play-deck") || "null"); } catch { return null; } })();
  renderDeckPick();
  Decks.onChange(renderDeckPick);
  bindLobby(); bindTable();
  const ok = await Net.connect().catch(() => false);
  if (!ME.name) { ME.name = Cloud.defaultAuthor() || ""; $("#myName").value = ME.name; }
  renderDeckPick(); // la nube puede haber traído mazos
  if (!ok) { status("No se puede conectar con el servidor de partidas (Supabase). Revisa la conexión y recarga.", true); $("#roomList").innerHTML = ""; return; }
  lobbyNet = Net.lobby(ME.id, list => { rooms = list; renderRooms(); },
    st => status(st === "ok" ? "" : "Conexión perdida con el servidor de partidas; reintentando…", st !== "ok"));
  const m = /sala=([A-Za-z0-9]{6})/.exec(location.hash);
  if (m) joinRoom(m[1].toUpperCase());
}
function status(msg, bad) { const p = $("#netStatus"); p.hidden = !msg; p.textContent = msg; p.classList.toggle("bad", !!bad); }

/* ===================== elegir mazo ===================== */
function deckFromSaved(d) {
  return { id: d.id, name: d.name, text: d.text, cmds: d.cmds || [], art: (d.stats && d.stats.art) || "" };
}
function renderDeckPick() {
  const list = Decks.list();
  const html = (list.length ? list.map(d => {
    const on = chosen && chosen.id === d.id;
    return `<button class="pdeck${on ? " on" : ""}" data-pick="${esc(d.id)}">
      <span class="art" style="${d.stats && d.stats.art ? `background-image:url('${esc(d.stats.art)}')` : ""}"></span>
      <span class="nm">${esc(d.name)}</span><span class="cm">${esc((d.cmds || []).join(" + "))}</span></button>`;
  }).join("") : '<p class="muted small">Aún no tienes mazos guardados. Guarda uno en <a href="index.html#mazos">Mis mazos</a> o pega una lista aquí abajo.</p>')
    + (chosen && !chosen.id ? `<button class="pdeck on"><span class="art"></span><span class="nm">${esc(chosen.name)}</span><span class="cm">Lista pegada</span></button>` : "");
  $("#deckPick").innerHTML = html; $("#deckPick2").innerHTML = html; $("#deckPick3").innerHTML = html;
  $("#deckHint").textContent = chosen ? `Jugarás con «${chosen.name}».` : "Elige uno de «Mis mazos» o pega una lista.";
  $("#joinHint").textContent = chosen ? `Jugarás con «${chosen.name}».` : "Elige un mazo.";
  $("#joinSend").disabled = !chosen;
}
function choose(d) {
  chosen = d; store.set("forja-play-deck", JSON.stringify(d)); renderDeckPick(); trackMe();
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-pick]"); if (!b) return;
  if (R.started && G) return;
  const d = Decks.get(b.dataset.pick); if (d) choose(deckFromSaved(d));
});

/* ===================== vestíbulo ===================== */
function bindLobby() {
  const pasted = $("#pasteText");
  if (location.hash === "#activo") {
    const text = store.get("forja-deck") || "";
    const parsed = A.parseList(text);
    if (parsed.cmd.length && parsed.main.length) {
      pasted.value = text;
      pasted.closest("details").open = true;
      $("#pasteUse").textContent = "Usar mazo activo";
      pasted.addEventListener("input", () => { $("#pasteUse").textContent = "Usar esta lista"; }, {once:true});
    }
  } else if (!chosen && !Decks.list().length) pasted.closest("details").open = true;
  $("#pasteUse").addEventListener("click", () => {
    const text = $("#pasteText").value.trim(); if (!text) return;
    const p = A.parseList(text), cmd = $("#pasteCmd").value.trim();
    const cmds = p.cmd.length ? p.cmd.map(e => e.name) : (cmd ? [cmd] : []);
    if (!cmds.length) { alert("Falta el comandante: escríbelo en su casilla o pon la sección «Commander» en la lista."); return; }
    choose({ id: "", name: cmds.join(" + "), text, cmds, art: "" });
  });
  $("#roomCreate").addEventListener("click", () => {
    if (!needBasics()) return;
    const code = Net.newCode();
    joinRoom(code, { name: $("#roomName").value.trim().slice(0, 40) || `Sala de ${ME.name}`, max: +$("#roomMax").value, priv: $("#roomPriv").checked, host: true });
  });
  $("#joinBtn").addEventListener("click", () => {
    const c = $("#joinCode").value.trim().toUpperCase();
    if (!Net.validCode(c)) { alert("El código son 6 letras o números."); return; }
    if (needBasics()) joinRoom(c);
  });
  $("#roomList").addEventListener("click", e => {
    const b = e.target.closest("[data-join]"); if (b && needBasics()) joinRoom(b.dataset.join);
  });
  $("#leaveRoom").addEventListener("click", leaveRoom);
  $("#copyLink").addEventListener("click", () => {
    const url = location.origin + location.pathname + "#sala=" + room.code;
    navigator.clipboard.writeText(url).then(() => { $("#copyLink").textContent = "¡Copiado!"; setTimeout(() => $("#copyLink").textContent = "Copiar enlace", 1500); }, () => prompt("Copia el enlace:", url));
  });
  $("#startGame").addEventListener("click", startAsHost);
}
function needBasics() {
  if (!ME.name) { $("#myName").focus(); alert("Escribe tu nombre arriba para que te reconozcan."); return false; }
  if (!lobbyNet) { alert("Aún no hay conexión con el servidor de partidas."); return false; }
  return true;
}
function renderRooms() {
  const list = rooms.filter(r => !r.priv).sort((a, b) => (a.started - b.started) || (b.at - a.at));
  $("#roomList").innerHTML = list.length ? list.map(r => `<div class="proom">
      <div><b>${esc(r.name)}</b><span class="muted small"> · ${esc(r.host)}</span><br>
      <span class="small muted">${r.players}/${r.max} jugadores${r.started ? " · en partida" : ""}</span></div>
      <button class="btn sm${r.started || r.players >= r.max ? "" : " primary"}" data-join="${esc(r.code)}">${r.started ? "Mirar" : r.players >= r.max ? "Llena" : "Unirme"}</button></div>`).join("")
    : '<p class="muted small">No hay salas abiertas. ¡Crea una y pásale el código a tus amigos!</p>';
}

/* ===================== sala ===================== */
const host = () => { const p = [...people].sort((a, b) => a.joined - b.joined || String(a.id).localeCompare(b.id)); return p[0] || null; };
const amHost = () => { const h = host(); return !!h && h.id === ME.id; };
const meta = () => ({ id: ME.id, name: ME.name || "Jugador", joined: joinedAt, deck: chosen ? chosen.name : "", art: chosen ? chosen.art : "", hasDeck: !!chosen, room: room ? { name: room.name, max: room.max, priv: room.priv, started: !!R.started } : null });
let joinedAt = 0;
function trackMe() { if (net) net.track(meta()); }

function joinRoom(code, opts = {}) {
  if (net) leaveRoom(true);
  room = { code, name: opts.name || "Sala", max: opts.max || 4, priv: !!opts.priv };
  joinedAt = opts.host ? Date.now() - 1 : Date.now();
  pubs.clear(); people = [];
  // Pestaña nueva (cerraste la anterior): recupera quién eras en esta sala para volver a tu mesa.
  const prev = store.get("forja-play-me-" + code);
  if (freshTab && prev && prev !== ME.id && store.get(saveKey(code, prev))) { ME.id = prev; try { sessionStorage.setItem("forja-play-id", prev); } catch {} }
  freshTab = false; store.set("forja-play-me-" + code, ME.id);
  const saved = loadSaved(code);
  R = (saved && saved.R) || { v: 0, started: false };
  G = saved && saved.G; logs = (saved && saved.logs) || [];
  net = Net.room(code, ME.id, {
    onPeople: list => { people = list; adoptRoomInfo(); announce(); onPeopleChange(); },
    onMsg,
    onStatus: st => { if (st === "ok") { net.send("hello", { from: ME.id }); if (G) sendPub(true); } },
  });
  net.track(meta());
  history.replaceState(null, "", "#sala=" + code);
  showView("room"); renderRoom();
  if (R.started) onRoomState(); // volver a una partida empezada (recargar la página)
}
function leaveRoom(silent) {
  if (net) { if (G && R.started) addLog(`${ME.name} sale de la partida`, true); net.close(); }
  if (lobbyNet) lobbyNet.untrack();
  net = null; room = null; people = []; R = { v: 0, started: false }; G = null; pubs.clear();
  reqs.clear(); myReq = null; reqNote = ""; clearTimeout(myReqTimer); $("#reqBox").hidden = true;
  hist = []; cut = false;
  if (silent !== true) { history.replaceState(null, "", location.pathname); showView("lobby"); }
}
// El nombre y tamaño de la sala los decide quien la creó (va en su Presence).
function adoptRoomInfo() {
  const h = host(); if (h && h.room && h.id !== ME.id) room = { ...room, ...h.room };
}
// El anfitrión anuncia la sala en el vestíbulo (si no es privada).
function announce() {
  if (!lobbyNet || !room) return;
  if (amHost() && !room.priv) lobbyNet.track({ code: room.code, name: room.name, host: ME.name, players: people.filter(p => p.hasDeck).length || people.length, max: room.max, started: !!R.started, at: joinedAt });
  else lobbyNet.untrack();
}
function onPeopleChange() {
  if (!R.started) {
    // Si la partida ya empezó (lo dice el anfitrión), quien llega mira y puede pedir entrar: no se le echa.
    if (room.started) { renderRoom(); return; }
    // ¿Sala llena? Se va el último en llegar.
    const players = [...people].sort((a, b) => a.joined - b.joined);
    const idx = players.findIndex(p => p.id === ME.id);
    if (idx >= room.max) { alert("La sala está llena."); leaveRoom(); return; }
    renderRoom();
  } else render();
}
function renderRoom() {
  if (!room) return;
  $("#roomTitle").textContent = room.name; $("#roomCode").textContent = room.code;
  const h = host();
  $("#playerList").innerHTML = [...people].sort((a, b) => a.joined - b.joined).map(p => `<div class="pplayer">
      <span class="art" style="${p.art ? `background-image:url('${esc(p.art)}')` : ""}"></span>
      <div><b>${esc(p.name)}</b>${h && p.id === h.id ? ' <span class="tag">Anfitrión</span>' : ""}${p.id === ME.id ? ' <span class="tag">Tú</span>' : ""}<br>
      <span class="small ${p.hasDeck ? "muted" : "bad"}">${p.hasDeck ? esc(p.deck) : "Sin mazo elegido"}</span></div></div>`).join("") || '<p class="muted small">Conectando…</p>';
  const me = amHost(), ready = people.filter(p => p.hasDeck).length;
  $("#startGame").hidden = !me; $("#lifeWrap").hidden = !me;
  $("#startHint").textContent = me
    ? (ready ? `Cuando estéis todos, empieza. Jugarán ${ready} (quien no tenga mazo mirará).` : "Elige un mazo para poder empezar.")
    : "Esperando a que el anfitrión empiece la partida…";
  $("#startGame").disabled = !ready;
}
function startAsHost() {
  const players = people.filter(p => p.hasDeck).map(p => p.id);
  if (!players.length) return;
  R = { v: R.v + 1, started: true, gid: rid().slice(0, 8), order: shuffle(players), turn: 0, turnNo: 1, life: +$("#startLife").value || 40 };
  net.send("room", { R });
  onRoomState();
}

/* ===================== mensajes ===================== */
function onMsg(k, m) {
  if (k === "hello") {
    if (G) sendPub(true);
    if (amHost() && R.v) net.send("room", { R });
    // Quien llega a mitad de partida (o se reconecta) recibe del anfitrión lo último del registro.
    if (amHost() && m.from && logs.length) net.send("logs", { to: m.from, logs: logs.slice(-60) });
    return;
  }
  if (k === "logs") { if (m.to === ME.id && Array.isArray(m.logs)) mergeLogs(m.logs); return; }
  if (k === "combat") { if (m.by === activeId()) onCombat(m); return; }
  if (k === "joinreq") {
    if (amHost() && R.started && m.from && !(R.order || []).includes(m.from)) {
      reqs.set(m.from, { name: String(m.name || "Alguien").slice(0, 24), deck: String(m.deck || "").slice(0, 80) });
      renderReqs();
    }
    return;
  }
  if (k === "joinres") {
    if (m.to !== ME.id) return;
    myReq = null; clearTimeout(myReqTimer);
    if (!m.ok) { reqNote = m.full ? "La partida ya está llena. Puedes seguir mirando." : "El anfitrión no te ha dejado entrar. Puedes seguir mirando."; setTimeout(() => { reqNote = ""; renderReqs(); }, 7000); }
    render(); return;
  }
  if (k === "give" || k === "ret") { if (m.g && m.g.to === ME.id) receiveCard(k, m.g); return; }
  if (k === "gack") { if (m.to === ME.id && G && G.out) { const n = G.out.length; G.out = G.out.filter(p => p.k !== m.key); if (G.out.length !== n) save(); } return; }
  if (k === "room") { if (m.R && m.R.v > R.v) { R = m.R; onRoomState(); } return; }
  if (k === "pub") { if (m.p && m.p.id && m.p.id !== ME.id) { pubs.set(m.p.id, m.p); resolveNames(m.p); scheduleRender(); } return; }
  if (k === "log") {
    if (!m.e || typeof m.e.text !== "string") return;
    logs.push(m.e); if (logs.length > 300) logs.shift(); renderLog();
    if (cardsOf(m.e).length && m.e.from !== ME.id) showReveal(m.e);
    if (m.e.ping) addPing(m.e); clearTimeout(onMsg.st); onMsg.st = setTimeout(save, 500); return; }
}
let lastTurnSeen = "";
function onRoomState() {
  announce(); save();
  if (amHost() && room && !!(room.started) !== !!R.started) { room.started = !!R.started; trackMe(); }
  if (!R.started) { renderRoom(); return; }
  if (!G || G.gid !== R.gid) {
    G = null;
    if (R.order.includes(ME.id) && chosen) { startGame(); return; }
  }
  showView("table");
  // Me dieron por eliminado mientras estaba desconectado: lo ves al volver (y puedes reincorporarte).
  if (G && !G.dead && (R.out || []).includes(ME.id)) { G.dead = "te dieron por eliminado mientras estabas desconectado"; endSeen = ""; save(); sendPub(true); }
  const key = R.gid + ":" + R.turnNo;
  if (key !== lastTurnSeen) {
    const first = !lastTurnSeen; lastTurnSeen = key;
    if (!first && G && activeId() === ME.id && G.mull.phase === "done") myTurnStarts();
    // Lo que era «hasta el final del turno» ya no cuenta: que los demás vean la fuerza/resistencia nueva.
    else if (G && G.bf.some(b => b.ep || b.et)) sendPub();
  }
  render();
}
const activeId = () => R.order ? R.order[R.turn % R.order.length] : null;
const nameOf = id => id === ME.id ? ME.name : ((pubs.get(id) || people.find(p => p.id === id) || {}).name || "Alguien");

/* ===================== registro y chat ===================== */
// `cards`: nombres de cartas que se enseñan (salen en miniatura en el registro y en un aviso a los demás).
// `ping`: { o: dueño, i?: carta } que se señala (sale resaltado unos segundos en la mesa de todos).
function addLog(text, chat = false, cards = null, ping = null) {
  const e = { at: Date.now(), from: ME.id, who: ME.name, text, chat };
  if (!chat && !restoring && !text.startsWith("deshace")) lastAct = text; // para «Deshacer: …»
  if (cards && cards.length) e.cards = cards.slice(0, 20);
  if (ping) { e.ping = ping; addPing(e); }
  logs.push(e); if (logs.length > 300) logs.shift();
  if (net) net.send("log", { e });
  save();
  renderLog();
}
// Junta el registro recibido con el mío, sin repetir entradas y por orden de hora.
const logKey = e => `${e.at}|${e.from}|${e.text}`;
function mergeLogs(list) {
  const seen = new Set(logs.map(logKey));
  const add = list.filter(e => e && typeof e.text === "string" && typeof e.at === "number" && !seen.has(logKey(e)));
  if (!add.length) return;
  logs = [...logs, ...add].sort((a, b) => a.at - b.at).slice(-300);
  save(); renderLog();
}
// Pestañas del registro: todo, solo lo que pasa en la mesa o solo el chat.
let logTab = "all";
function renderLog() {
  const box = $("#logList"); if (!box) return;
  document.querySelectorAll("#logTabs [data-lt]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.lt === logTab)));
  $("#chatForm").hidden = logTab === "log";
  const list = logs.filter(e => logTab === "all" || (logTab === "chat") === !!e.chat).slice(-150);
  if (!list.length) { box.innerHTML = `<p class="muted">${logTab === "chat" ? "Nadie ha escrito todavía." : "Todavía no ha pasado nada."}</p>`; return; }
  const hhmm = t => new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  box.innerHTML = list.map(e => `<p class="${e.chat ? "lchat" : ""}"><time>${hhmm(e.at)}</time><b>${esc(e.who)}</b>${e.chat ? ": " : " "}${esc(e.text)}${shownCards(e, "lcards")}</p>`).join("");
  box.scrollTop = box.scrollHeight;
}
const cardsOf = e => (Array.isArray(e && e.cards) ? e.cards.filter(n => typeof n === "string").slice(0, 20) : []);
const shownCards = (e, cls, size) => { const c = cardsOf(e); return c.length ? `<span class="${cls}">${c.map(n => `<span class="lc"${zoomAttr(n)}>${cardImg(n, null, size)}</span>`).join("")}</span>` : ""; };
// Aviso con las cartas que acaba de enseñar otro jugador (se cierra solo).
let revealing = null, revealTimer = null;
function showReveal(e) {
  revealing = e; renderReveal();
  clearTimeout(revealTimer); revealTimer = setTimeout(() => { revealing = null; renderReveal(); }, 15000);
}
function renderReveal() {
  const box = $("#revealBox");
  if (!revealing || $("#tableView").hidden) { box.hidden = true; return; }
  box.innerHTML = `<p><span class="grow"><b>${esc(revealing.who)}</b> ${esc(revealing.text)}</span><button class="btn sm" data-rclose>Cerrar</button></p>${shownCards(revealing, "rcards", "img")}`;
  box.hidden = false;
}
/* ===================== combate ===================== */
// Ayuda para el combate. Quien tiene el turno declara atacantes (tecla K o clic derecho) y a quién atacan
// (un jugador o uno de sus planeswalkers); los atacados declaran bloqueadores (también con K). El daño lo
// propone el atacante o un atacado y se aplica cuando lo aceptan los demás implicados (arrollar, vínculo vital, toque mortal, dañar primero, doble daño, infectar, comandante…).
// Cada uno publica su parte (pub.atk / pub.blk) y aplica el resultado en su propia mesa.
// Los contadores de una criatura cuentan como +1/+1; los de un planeswalker, como lealtad.
const cid = () => (R.gid || "") + ":" + R.turnNo;
const myAtk = () => (G && G.atk && G.atk.cid === cid() ? G.atk.list : []);
const myBlk = () => (G && G.blk && G.blk.cid === cid() ? G.blk : null);
const canAttack = () => !!(G && !G.dead && R.started && activeId() === ME.id && G.mull.phase === "done");
const fakeEv = (x, y) => ({ clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} });
// El ataque en curso es siempre el de quien tiene el turno.
function curAttack() {
  const by = activeId();
  if (by === ME.id) return { by, list: myAtk() };
  const p = pubs.get(by), a = p && p.atk;
  return { by, list: a && a.cid === cid() && Array.isArray(a.list) ? a.list : [] };
}
function blocksOf(id) {
  if (id === ME.id) return myBlk() || { list: [], done: false };
  const p = pubs.get(id), b = p && p.blk;
  return b && b.cid === cid() && Array.isArray(b.list) ? { list: b.list, done: !!b.done } : { list: [], done: false };
}
// Fuerza, resistencia, lealtad y habilidades de una carta del campo (mía o de otro).
// cnt: contadores (+1/+1 en criaturas, lealtad en planeswalkers); pm/tm: cambios a mano de fuerza/resistencia;
// kx: contadores de habilidad que le has puesto (arrollar, toque mortal…).
// `gk`: habilidades que le dan los equipos y auras que lleva (aparte de los contadores de habilidad `kx`).
// `tk`: los datos guardados de una ficha (sustituyen a buscarla en Scryfall por su nombre).
function statsOf(n, tf, f, cnt, cmd, pm = 0, tm = 0, kx = [], gk = [], tk = null) {
  const extra = { pm: pm || 0, tm: tm || 0, kx: kx || [], gk: gk || [] };
  if (f || !n) return { name: "una carta boca abajo", type: "Creature", isCr: true, isPw: false, pow: 2 + extra.pm, tou: 2 + extra.tm, base: [2, 2], loy: 0, kw: [...new Set([...extra.kx, ...extra.gk])], cmd: false, ...extra };
  const c = tk || SF.cached(n), face = c && c.pt ? (c.pt[tf ? 1 : 0] || c.pt[0]) : null;
  const type = (face && face.type) || (c && c.type) || "";
  const isPw = /Planeswalker/.test(type), isCr = /Creature/.test(type) || !!(face && face.pow != null);
  const plus = isCr ? (cnt || 0) : 0, bp = face ? num(face.pow) : 0, bt = face ? num(face.tou) : 0;
  return { name: faceName(n, tf), type, isCr, isPw, pow: bp + plus + extra.pm, tou: bt + plus + extra.tm, base: [bp, bt], loy: isPw ? (cnt || 0) : 0,
    kw: [...new Set([...((c && c.kw) || []), ...extra.kx, ...extra.gk])], cmd: !!cmd, ...extra };
}
// Equipos y auras: lo que dan a la criatura, sacado de su texto de reglas (en inglés, de Scryfall), p. ej.
// «Equipped creature gets +2/+2 and has trample» o «Enchanted creature gets +1/+1 and has flying».
// Si el bono depende de algo («for each…», «equal to…») no se suma solo: `vary` avisa para ajustarlo a mano.
const attachKind = n => { const c = n && SF.cached(n); return !c ? null : /\bEquipment\b/.test(c.sub) ? "eq" : /\bAura\b/.test(c.sub) ? "aura" : null; };
const effCache = new Map();
function effectOf(n) {
  if (effCache.has(n)) return effCache.get(n);
  const c = SF.cached(n), e = { p: 0, t: 0, kw: [], lines: [], vary: false };
  if (!c) return e;
  for (const raw of String(c.text || "").split(/\n|\.\s+(?=[A-Z])/)) {
    const s = raw.trim().replace(/\.$/, "");
    if (!/^(equipped|enchanted) creature\b/i.test(s)) continue;
    e.lines.push(s + ".");
    const m = /\bgets ([+-]\d+)\/([+-]\d+)/i.exec(s);
    if (m) { if (/for each|equal to|where x/i.test(s)) e.vary = true; else { e.p += +m[1]; e.t += +m[2]; } }
    else if (/\bgets [+-]?x\/[+-]?x/i.test(s)) e.vary = true;
    const h = /\bhas ([^.]+?)(?=\.|$| as long| for as| until| if )/i.exec(s);
    if (h) h[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map(x => x.trim().toLowerCase()).forEach(k => { if (KW_ES[k] && !e.kw.includes(k)) e.kw.push(k); });
  }
  effCache.set(n, e);
  return e;
}
// Lo que suman a una carta mía los equipos y auras que tiene anexados.
function attachBonus(i) {
  const out = { p: 0, t: 0, kw: [], list: [] };
  if (!G) return out;
  for (const a of G.bf) if (a.at === i) {
    const e = a.f ? { p: 0, t: 0, kw: [], lines: [], vary: false } : effectOf(G.cards[a.i].n);
    out.p += e.p; out.t += e.t; e.kw.forEach(k => { if (!out.kw.includes(k)) out.kw.push(k); }); out.list.push({ a, e });
  }
  return out;
}
// Lo que publican los demás ya viene calculado (P/T, habilidades); si no (versión anterior), se calcula aquí.
function pubStats(b) {
  if (b.P === undefined) return statsOf(b.n, b.tf, b.f, b.c, b.cmd);
  const kx = Array.isArray(b.kx) ? b.kx : [], gk = Array.isArray(b.gk) ? b.gk.filter(k => KW_ES[k]) : [];
  return { gk, name: b.f ? "una carta boca abajo" : faceName(b.n || "?", b.tf), type: b.bt ? "Battle" : b.pw ? "Planeswalker" : b.P != null ? "Creature" : "",
    isCr: b.P != null, isPw: !!b.pw, pow: num(b.P), tou: num(b.T), base: [num(b.P) - (b.c || 0) - (b.pm || 0), num(b.T) - (b.c || 0) - (b.tm || 0)],
    loy: b.pw ? (b.c || 0) : 0, kw: Array.isArray(b.k) ? b.k : [], cmd: !!b.cmd, pm: b.pm || 0, tm: b.tm || 0, kx };
}
// «Hasta el final del turno» (ep/et) solo cuenta en el turno en que se puso (b.ek = ese turno).
const eotOn = b => b.ek === cid();
const ownStats = i => { const b = G && bfOf(i), c = G && G.cards[i]; if (!b || !c) return null; const e = eotOn(b), ab = attachBonus(i);
  return statsOf(c.n, b.tf, b.f, b.c, c.cmd, (b.pm || 0) + (e ? b.ep || 0 : 0) + ab.p, (b.tm || 0) + (e ? b.et || 0 : 0) + ab.t, b.kx, ab.kw, c.tk); };
function cardInfo(owner, i) {
  if (owner === ME.id) return ownStats(i);
  const p = pubs.get(owner), b = p && p.bf.find(x => x.i === i);
  return b ? pubStats(b) : null;
}
const cardEl = (owner, i) => owner === ME.id ? document.querySelector(`#bf .pc[data-i="${CSS.escape(i)}"]`) : document.querySelector(`#opps .pc[data-oid="${CSS.escape(owner)}"][data-oi="${CSS.escape(i)}"]`);
// A quién se puede atacar: cada rival vivo y sus planeswalkers (y batallas).
function attackTargets() {
  const out = [];
  for (const id of R.order || []) {
    if (id === ME.id || isDead(id)) continue;
    out.push({ p: id, pw: null, label: nameOf(id) });
    ((pubs.get(id) || {}).bf || []).forEach(b => { const s = pubStats(b); if (s.isPw || /Battle/.test(s.type)) out.push({ p: id, pw: b.i, label: `${s.name} (de ${nameOf(id)})` }); });
  }
  return out;
}
const targetLabel = a => a.pw ? `${(cardInfo(a.to, a.pw) || { name: "un planeswalker" }).name} (de ${nameOf(a.to)})` : nameOf(a.to);
const attackersAgainst = id => { const A = curAttack(); return A.by === id ? [] : A.list.filter(a => a.to === id); };
// Texto de la tecla K para una carta mía (vacío si ahora no hace nada).
function combatLabel(i) {
  if (!G || G.dead) return "";
  const b = bfOf(i); if (!b) return "";
  if (canAttack()) {
    if (myAtk().some(a => a.i === i)) return "Quitar del ataque";
    const s = cardInfo(ME.id, i);
    return s && s.isCr && attackTargets().length ? "Atacar…" : "";
  }
  if (attackersAgainst(ME.id).length) {
    const blk = myBlk();
    if (blk && blk.list.some(x => x.i === i)) return "Dejar de bloquear";
    const s = cardInfo(ME.id, i);
    return s && s.isCr ? "Bloquear…" : "";
  }
  return "";
}
function combatKey(i) {
  const el = cardEl(ME.id, i), r = el ? el.getBoundingClientRect() : { right: innerWidth / 2, top: innerHeight / 2 };
  const ev = fakeEv(r.right, r.top);
  const lbl = combatLabel(i);
  if (lbl === "Quitar del ataque") return unattack(i);
  if (lbl === "Dejar de bloquear") return unblock(i);
  if (lbl === "Atacar…") {
    const ts = attackTargets();
    if (ts.length === 1) return attack(i, ts[0]);
    return menu(ev, ts.map(t => [`Atacar a ${t.label}`, () => attack(i, t)]));
  }
  if (lbl === "Bloquear…") {
    if (bfOf(i).t) return menu(ev, [["Las criaturas giradas no pueden bloquear", () => {}]]);
    const me = cardInfo(ME.id, i), by = curAttack().by;
    menu(ev, attackersAgainst(ME.id).map(a => {
      const s = cardInfo(by, a.i) || { name: "?", kw: [] }, warn = blockWarn(s, me);
      return [`Bloquear a ${s.name} (${s.pow}/${s.tou})${a.pw ? ` que ataca a ${targetLabel(a)}` : ""} · ${blockPreview(i, a.i)}${warn ? ` · ⚠ ${warn}` : ""}`, () => block(i, a.i)];
    }));
  }
}
function blockWarn(att, blk) {
  if (att.kw.includes("flying") && !blk.kw.includes("flying") && !blk.kw.includes("reach")) return "vuela";
  if (att.kw.includes("menace")) return "amenaza (hacen falta 2)";
  return "";
}
function attack(i, t, quiet) {
  const b = bfOf(i); if (!b) return;
  if (!G.atk || G.atk.cid !== cid()) G.atk = { cid: cid(), list: [] };
  G.atk.list = G.atk.list.filter(a => a.i !== i);
  const s = cardInfo(ME.id, i), tapped = !s.kw.includes("vigilance") && !b.t;
  if (tapped) b.t = true; // atacar gira la criatura (salvo vigilancia)
  G.atk.list.push({ i, to: t.p, pw: t.pw || null, tapped });
  if (!quiet) addLog(`ataca a ${t.label} con ${s.name} (${s.pow}/${s.tou})`);
  changed();
}
function attackAll(t) {
  const list = G.bf.filter(b => !b.t && !myAtk().some(a => a.i === b.i) && (cardInfo(ME.id, b.i) || {}).isCr);
  if (!list.length) return;
  list.forEach(b => attack(b.i, t, true));
  addLog(`ataca a ${t.label} con ${list.map(b => cardInfo(ME.id, b.i).name).join(", ")}`);
}
function unattack(i) {
  const a = myAtk().find(x => x.i === i); if (!a) return;
  G.atk.list = G.atk.list.filter(x => x.i !== i);
  const b = bfOf(i); if (b && a.tapped) b.t = false;
  addLog(`retira del ataque a ${(cardInfo(ME.id, i) || { name: "una criatura" }).name}`); changed();
}
function cancelAttack() {
  myAtk().forEach(a => { const b = bfOf(a.i); if (b && a.tapped) b.t = false; });
  G.atk = null; addLog("cancela el ataque"); changed();
}
function block(i, a) {
  if (!G.blk || G.blk.cid !== cid()) G.blk = { cid: cid(), list: [], done: false };
  G.blk.list = G.blk.list.filter(x => x.i !== i);
  G.blk.list.push({ i, a }); G.blk.done = false;
  const att = cardInfo(curAttack().by, a) || { name: "un atacante" };
  addLog(`bloquea a ${att.name} con ${cardInfo(ME.id, i).name}`); changed();
}
function unblock(i) {
  const blk = myBlk(); if (!blk) return;
  blk.list = blk.list.filter(x => x.i !== i); blk.done = false;
  addLog(`deja de bloquear con ${(cardInfo(ME.id, i) || { name: "una criatura" }).name}`); changed();
}
function blocksDone() {
  if (!G.blk || G.blk.cid !== cid()) G.blk = { cid: cid(), list: [], done: false };
  G.blk.done = !G.blk.done;
  if (G.blk.done) addLog(G.blk.list.length ? "ya ha declarado sus bloqueos" : "no bloquea");
  changed();
}
// Aviso de combate (para todos) y marcas en las cartas que atacan y bloquean. El daño se calcula en directo.
function renderCombat() {
  const box = $("#combatBox"), A = curAttack();
  document.querySelectorAll(".pc.atk, .pc.blk").forEach(el => el.classList.remove("atk", "blk"));
  if (!R.started || !A.list.length) {
    combatP = combatR = null; rejectNote = ""; box.hidden = true;
    ["#combatDlg", "#acceptDlg"].forEach(d => { if ($(d).open) $(d).close(); });
    return;
  }
  const mine = A.by === ME.id, defs = defenders(), f = buildFight(), r = resolveCombat(f);
  const rows = A.list.map(a => {
    const s = cardInfo(A.by, a.i) || { name: "?", pow: 0, tou: 0 };
    const bl = blocksOf(a.to).list.filter(b => b.a === a.i).map(b => (cardInfo(a.to, b.i) || { name: "?" }).name);
    const el = cardEl(A.by, a.i); if (el) el.classList.add("atk");
    blocksOf(a.to).list.filter(b => b.a === a.i).forEach(b => { const e2 = cardEl(a.to, b.i); if (e2) e2.classList.add("blk"); });
    const ln = r.lines.find(l => l.key === A.by + "|" + a.i);
    return `<li><b>${esc(s.name)}</b> <span class="muted">${s.pow}/${s.tou}</span> → ${esc(targetLabel(a))}${bl.length ? ` <span class="cbblk">bloqueado por ${esc(bl.join(", "))}</span>` : ""}${ln ? `<br><span class="small muted">${lineText(f, ln)}</span>` : ""}</li>`;
  }).join("");
  const waiting = defs.filter(d => !isDead(d) && !blocksOf(d).done).map(nameOf);
  const amDef = defs.includes(ME.id) && G && !G.dead, blk = myBlk(), L = liveProp(), res = resultItems(r);
  let foot = "";
  if (L && L.by === ME.id) foot = `<p class="small">Esperando a que acepten el daño: ${esc(L.pend.map(x => nameOf(x) + (online(x) ? "" : " (desconectado)")).join(", "))}</p><div class="row"><button class="btn sm" data-cb="withdraw">Retirar propuesta</button></div>`;
  else if (L && L.pend.includes(ME.id)) foot = `<p class="small"><b>${esc(nameOf(L.by))}</b> propone resolver el daño.</p><div class="row"><button class="btn sm primary" data-cb="review">Ver y aceptar</button></div>`;
  else if (L && L.need.includes(ME.id)) foot = `<p class="small">Has aceptado el daño. Esperando a: ${esc(L.pend.map(nameOf).join(", ") || nameOf(A.by))}</p>`;
  else if (mine || amDef) foot = `<div class="row">${mine ? '<button class="btn sm" data-cb="cancel">Cancelar ataque</button>' : ""}${mine || (pubs.get(A.by) || {}).cv ? `<button class="btn sm${mine || (blk && blk.done) ? " primary" : ""}" data-cb="resolve">Resolver daño</button>` : ""}</div>`;
  box.innerHTML = `<p><b>⚔ ${mine ? "Atacas" : `${esc(nameOf(A.by))} ataca`}</b></p>
    <div class="cblive"><span class="eyebrow">Si se resuelve ahora</span>${res.length ? `<ul>${res.join("")}</ul>` : '<p class="small muted">Nadie recibe daño.</p>'}${r.dies.length ? `<p class="small">Mueren: ${esc(r.dies.map(k => fightName(f, k)).join(", "))}</p>` : ""}</div>
    <ul>${rows}</ul>
    <p class="small muted">${waiting.length ? `Esperando bloqueos de: ${esc(waiting.join(", "))}` : "Bloqueos declarados."}</p>
    ${amDef && !L ? `<p class="small">Para bloquear: ${touchUI() ? "mantén pulsada una criatura tuya y elige «Bloquear…»" : "ratón sobre una criatura tuya y <kbd>K</kbd> (o clic derecho → Bloquear)"}.</p>
      <div class="row"><button class="btn sm${blk && blk.done ? "" : " primary"}" data-cb="done">${blk && blk.done ? "Cambiar bloqueos" : blk && blk.list.length ? "Bloqueos listos" : "No bloqueo"}</button></div>` : ""}
    ${rejectNote ? `<p class="small no">${esc(rejectNote)}</p>` : ""}${foot}`;
  box.hidden = false;
  // La ventana de resolver, al día si cambia algo (un bloqueo, un truco…).
  if ($("#combatDlg").open && fight && fightSig !== combatSig()) { fightSig = combatSig(); fight = buildFight(edits); renderResolve(); }
  renderAccept(L);
  setTimeout(combatTick);
}
// Los jugadores atacados (o con un planeswalker atacado).
const defenders = () => [...new Set(curAttack().list.map(a => a.to))];
// El combate tal como está, para calcularlo: igual en la pantalla de todos. `ed`: fuerza y resistencia
// corregidas a mano (clave → { pow, tou }). `extra`: un bloqueo de prueba { i, a } mío.
function buildFight(ed = {}, extra = null) {
  const A = curAttack(), fix = c => { const e = ed[c.key]; if (e) for (const k of ["pow", "tou"]) if (e[k] != null) c[k] = Math.max(0, Math.min(99, parseInt(e[k], 10) || 0)); return c; };
  return A.list.map(a => {
    const s = cardInfo(A.by, a.i); if (!s) return null;
    let bl = blocksOf(a.to).list;
    if (extra && a.to === ME.id) { bl = bl.filter(b => b.i !== extra.i); if (extra.a === a.i) bl = [...bl, extra]; }
    return fix({
      key: A.by + "|" + a.i, owner: A.by, name: s.name, pow: s.pow, tou: s.tou, kw: s.kw, cmd: s.cmd,
      target: { p: a.to, pw: a.pw ? a.to + "|" + a.pw : null }, tlabel: targetLabel(a),
      blockers: bl.filter(b => b.a === a.i).map(b => {
        const key = a.to + "|" + b.i, t = cardInfo(a.to, b.i);
        // Si ya no está en el campo, ni hace daño ni muere (pero el atacante sigue bloqueado).
        return t ? fix({ key, owner: a.to, name: t.name, pow: t.pow, tou: t.tou, kw: t.kw }) : { key, owner: a.to, name: "una criatura que ya no está", pow: 0, tou: 0, kw: ["indestructible"] };
      }),
    });
  }).filter(Boolean);
}
function fightName(f, k) {
  for (const a of f) { if (a.key === k) return a.name; const b = a.blockers.find(x => x.key === k); if (b) return b.name; }
  const [o, i] = k.split("|"); return (cardInfo(o, i) || { name: "?" }).name;
}
// «pasan 5 a Ana · muere X» de un atacante.
function lineText(f, ln) {
  const a = f.find(x => x.key === ln.key); if (!a) return "";
  const bits = [ln.toTarget ? `${a.blockers.length ? "pasan " : ""}${ln.toTarget} a ${esc(a.tlabel)}` : a.blockers.length ? "no pasa daño" : "no hace daño"];
  if (ln.dies.length) bits.push(`muere${ln.dies.length > 1 ? "n" : ""} ${esc(ln.dies.map(k => fightName(f, k)).join(", "))}`);
  return bits.join(" · ");
}
// Lo que le pasa a cada jugador, con las vidas que le quedarían y aviso si lo mata.
function resultItems(r) {
  const res = [], by = curAttack().by;
  for (const [id, v] of Object.entries(r.players)) {
    const bits = [], p = id === ME.id ? G : pubs.get(id);
    if (v.life) bits.push(`−${v.life} vidas`);
    if (v.poison) bits.push(`+${v.poison} veneno`);
    const cd = Object.values(v.cmd).reduce((s, n) => s + n, 0); if (cd) bits.push(`${cd} de daño de comandante`);
    if (v.gain) bits.push(`+${v.gain} vidas por vínculo vital`);
    if (!bits.length) continue;
    const left = p ? p.life - v.life + v.gain : null;
    const dead = p && (left <= 0 || (p.poison || 0) + v.poison >= 10 || (cd && ((p.cmdDmg || {})[by] || 0) + cd >= 21));
    res.push(`<li><b>${esc(id === ME.id ? "Tú" : nameOf(id))}</b>: ${bits.join(", ")}${p && left !== p.life ? ` <span class="muted">(${p.life} → ${left})</span>` : ""}${dead ? ' <b class="no">⚠ letal</b>' : ""}</li>`);
  }
  for (const [k, n] of Object.entries(r.pw)) { const [o, i] = k.split("|"); res.push(`<li><b>${esc((cardInfo(o, i) || { name: "?" }).name)}</b>: −${n} lealtad</li>`); }
  return res;
}
// En el menú de bloquear: cuánto daño recibirías en total con ese bloqueo y qué moriría en él.
function blockPreview(i, a) {
  const f = buildFight({}, { i, a }), r = resolveCombat(f), me = r.players[ME.id] || { life: 0, poison: 0 };
  const ln = r.lines.find(l => l.key === curAttack().by + "|" + a), dies = ln ? ln.dies.map(k => fightName(f, k)) : [];
  return `recibes ${me.life} en total${me.poison ? ` y ${me.poison} de veneno` : ""}${dies.length ? `, muere${dies.length > 1 ? "n" : ""} ${dies.join(", ")}` : ""}`;
}

/* El daño se propone y se acepta. Quien lo propone publica (pub.cp) una clave, las correcciones hechas a mano y
   las criaturas que no mueren; los demás implicados contestan (pub.cr). Cada uno reconstruye el combate con
   buildFight; `sig` es su huella: si algo cambia después de proponerlo, la propuesta ya no vale. Cuando han
   aceptado todos, lo aplica el atacante (mensaje «combat»). `cv`: esa versión de la web sabe aceptar. */
var combatP = null, combatR = null, rejectNote = "", propSeen = "";
function combatSig() {
  const A = curAttack(), st = (o, i) => { const s = cardInfo(o, i); return s ? [s.pow, s.tou, s.kw.filter(k => KW_ES[k]).sort()] : 0; };
  const t = JSON.stringify([A.by, A.list.map(a => [a.i, a.to, a.pw || 0, st(A.by, a.i), blocksOf(a.to).list.filter(b => b.a === a.i).map(b => [b.i, st(a.to, b.i)])])]);
  let h = 5381; for (let k = 0; k < t.length; k++) h = ((h * 33) ^ t.charCodeAt(k)) >>> 0;
  return h.toString(36) + "." + t.length.toString(36);
}
const propOf = id => { const p = id === ME.id ? combatP : (pubs.get(id) || {}).cp; return p && typeof p.k === "string" && p.cid === cid() && p.sig === combatSig() ? p : null; };
const respOf = (id, k) => { const r = id === ME.id ? combatR : (pubs.get(id) || {}).cr; return r && r.k === k ? (r.ok ? "ok" : "no") : ""; };
const online = id => id === ME.id || people.some(p => p.id === id);
const canAnswer = id => id === ME.id || (online(id) && !!(pubs.get(id) || {}).cv);
const fighters = () => [...new Set([curAttack().by, ...defenders().filter(d => !isDead(d))])];
// La propuesta en curso (si hay dos, manda la del atacante): { by, p, need: quién tiene que aceptar, pend: quién falta }.
function liveProp() {
  const A = curAttack(), all = fighters();
  for (const by of all) {
    const p = online(by) && propOf(by); if (!p) continue;
    const need = all.filter(x => x !== by && (x === A.by || (Array.isArray(p.need) && p.need.includes(x)))); // el atacante, siempre: lo aplica él
    if (need.some(x => respOf(x, p.k) === "no")) continue;
    return { by, p, need, pend: need.filter(x => respOf(x, p.k) !== "ok") };
  }
  return null;
}
const pubNow = () => { sendPub(true); render(); };
function propose() {
  if (!fight || !G || liveProp() || !fighters().includes(ME.id)) return;
  if (curAttack().by !== ME.id) { // proponer el daño da por hechos tus bloqueos
    if (!G.blk || G.blk.cid !== cid()) G.blk = { cid: cid(), list: [], done: true };
    G.blk.done = true;
  }
  combatP = { k: rid(), cid: cid(), sig: combatSig(), ed: edits, sp: [...spared],
    need: fighters().filter(x => x !== ME.id && canAnswer(x)) }; // queda fijo: si uno se desconecta un momento, se le espera
  rejectNote = ""; fight = null; $("#combatDlg").close();
  const L = liveProp();
  if (L && L.pend.length) addLog("propone resolver el daño del combate");
  save(); pubNow();
}
function answer(ok) {
  const L = liveProp(); $("#acceptDlg").close();
  if (!L || !L.pend.includes(ME.id)) return;
  combatR = { k: L.p.k, ok };
  if (ok) combatP = null;
  addLog(`${ok ? "acepta" : "no acepta"} el daño que propone ${nameOf(L.by)}`);
  pubNow();
}
// Lo que pasa solo: retirar mi propuesta si la rechazan o ya no vale, y aplicarla si soy el atacante y está aceptada.
function combatTick() {
  if (!G || !curAttack().list.length) return;
  if (combatP) {
    const no = fighters().find(x => x !== ME.id && respOf(x, combatP.k) === "no");
    if (no || !propOf(ME.id)) { rejectNote = no ? `${nameOf(no)} no ha aceptado el daño.` : "El combate ha cambiado: vuelve a proponer el daño."; combatP = null; pubNow(); return; }
  }
  const L = liveProp();
  if (L && curAttack().by === ME.id && !L.pend.length) applyCombat(buildFight(L.p.ed || {}), new Set(Array.isArray(L.p.sp) ? L.p.sp : []));
}
// La ventana de aceptar: sale sola una vez por propuesta; después queda el botón «Ver y aceptar» del aviso.
function renderAccept(L) {
  const d = $("#acceptDlg");
  if (!L || !L.pend.includes(ME.id)) { if (d.open) d.close(); return; }
  const ed = L.p.ed || {}, sp = new Set(Array.isArray(L.p.sp) ? L.p.sp : []), f = buildFight(ed), r = resolveCombat(f);
  const dies = r.dies.filter(k => !sp.has(k)), saved = r.dies.filter(k => sp.has(k)), res = resultItems(r), names = l => esc(l.map(k => fightName(f, k)).join(", "));
  const pt = c => `${c.pow}/${c.tou}${ed[c.key] ? ' <span class="tag">corregida</span>' : ""}`;
  $("#acTitle").textContent = `${nameOf(L.by)} propone este daño`;
  $("#acBody").innerHTML = `${res.length ? `<ul>${res.join("")}</ul>` : '<p class="small muted">Nadie recibe daño.</p>'}${dies.length ? `<p class="small">Mueren: ${names(dies)}</p>` : ""}${saved.length ? `<p class="small muted">No mueren (lo ha marcado ${esc(nameOf(L.by))}): ${names(saved)}</p>` : ""}` + "<h4>Detalle</h4>"
    + f.map(a => `<div class="cbrow"><div><b>${esc(a.name)}</b> ${pt(a)} ${kwChips(a.kw)}${a.cmd ? ' <span class="tag">comandante</span>' : ""}<br><span class="small muted">→ ${esc(a.tlabel)}</span></div>
      ${a.blockers.length ? a.blockers.map(b => `<div class="cbblkrow small">bloqueado por <b>${esc(b.name)}</b> ${pt(b)} ${kwChips(b.kw)}</div>`).join("") : '<div class="cbblkrow small muted">sin bloquear</div>'}</div>`).join("");
  if (propSeen !== L.p.k) { propSeen = L.p.k; if ($("#combatDlg").open) $("#combatDlg").close(); if (!d.open) d.showModal(); }
}

// Resolver: quien lo propone revisa (y puede corregir) fuerza y resistencia.
let fight = null, fightSig = "", edits = {}, spared = new Set();
function openResolve() {
  if (!G || !curAttack().list.length || !fighters().includes(ME.id)) return;
  spared = new Set(); edits = {}; fightSig = combatSig(); fight = buildFight();
  renderResolve(); $("#combatDlg").showModal();
}
// Habilidades que entiende la mesa (para el combate y para los contadores de habilidad), con su abreviatura en la carta.
const KW_ES = { flying: "vuela", "first strike": "dañar primero", "double strike": "doble daño", deathtouch: "toque mortal", lifelink: "vínculo vital", trample: "arrollar", vigilance: "vigilancia", menace: "amenaza", reach: "alcance", indestructible: "indestructible", hexproof: "antimaleficio", haste: "prisa", infect: "infectar" };
const KW_AB = { flying: "VU", "first strike": "DP", "double strike": "DD", deathtouch: "TM", lifelink: "VV", trample: "AR", vigilance: "VI", menace: "AM", reach: "AL", indestructible: "IN", hexproof: "AN", haste: "PR", infect: "IF" };
const kwChips = kw => kw.filter(k => KW_ES[k]).map(k => `<span class="tag">${KW_ES[k]}</span>`).join(" ");
const ptIn = (c, f) => `<input type="number" class="ptin" min="0" max="99" value="${c[f]}" data-ck="${esc(c.key)}" data-cf="${f}" aria-label="${f === "pow" ? "Fuerza" : "Resistencia"} de ${esc(c.name)}">`;
function renderResolve() {
  const r = resolveCombat(fight), nameK = k => fightName(fight, k);
  const rows = fight.map(a => `<div class="cbrow"><div><b>${esc(a.name)}</b> ${ptIn(a, "pow")}/${ptIn(a, "tou")} ${kwChips(a.kw)}${a.cmd ? ' <span class="tag">comandante</span>' : ""}<br><span class="small muted">→ ${esc(a.tlabel)}</span></div>
      ${a.blockers.length ? a.blockers.map(b => `<div class="cbblkrow small">bloqueado por <b>${esc(b.name)}</b> ${ptIn(b, "pow")}/${ptIn(b, "tou")} ${kwChips(b.kw)}</div>`).join("") : '<div class="cbblkrow small muted">sin bloquear</div>'}</div>`).join("");
  const res = resultItems(r);
  const dies = r.dies.map(k => `<label class="cbdie"><input type="checkbox" data-die="${esc(k)}"${spared.has(k) ? "" : " checked"}> ${esc(nameK(k))} ${k.startsWith(ME.id + "|") ? "(tuya)" : `(de ${esc(nameOf(k.split("|")[0]))})`}</label>`).join("");
  $("#cbApply").textContent = fighters().some(x => x !== ME.id && (x === curAttack().by || canAnswer(x))) ? "Proponer daño" : "Aplicar daño";
  $("#cbBody").innerHTML = `${rows}<h4>Resultado</h4>${res.length ? `<ul>${res.join("")}</ul>` : '<p class="small muted">Nadie recibe daño.</p>'}
    ${dies ? `<p class="small">Van al cementerio (desmarca las que no deban morir):</p><div class="cbdies">${dies}</div>` : ""}`;
}
$("#cbBody").addEventListener("input", e => {
  const inp = e.target.closest("[data-ck]");
  if (inp && fight) {
    const v = Math.max(0, Math.min(99, parseInt(inp.value, 10) || 0));
    for (const a of fight) for (const c of [a, ...a.blockers]) if (c.key === inp.dataset.ck) { c[inp.dataset.cf] = v; edits[c.key] = { pow: c.pow, tou: c.tou }; }
    const keep = document.activeElement && document.activeElement.dataset ? [document.activeElement.dataset.ck, document.activeElement.dataset.cf] : null;
    renderResolve();
    if (keep && keep[0]) { const el = $(`#cbBody [data-ck="${CSS.escape(keep[0])}"][data-cf="${keep[1]}"]`); if (el) { el.focus(); el.select && el.select(); } }
  }
  const d = e.target.closest("[data-die]");
  if (d) { if (d.checked) spared.delete(d.dataset.die); else spared.add(d.dataset.die); }
});
$("#cbApply").addEventListener("click", propose);
$("#acOk").addEventListener("click", () => answer(true));
$("#acNo").addEventListener("click", () => answer(false));
// Aplicar (lo hace el navegador del atacante): manda a cada uno su parte.
function applyCombat(f, sp) {
  const r = resolveCombat(f), dies = r.dies.filter(k => !sp.has(k));
  const per = {}, P = id => (per[id] ||= { life: 0, poison: 0, cmd: 0, gain: 0, pw: {}, dies: [] });
  for (const [id, v] of Object.entries(r.players)) if (id !== ME.id) Object.assign(P(id), { life: v.life, poison: v.poison, cmd: v.cmd[ME.id] || 0, gain: v.gain });
  for (const [k, n] of Object.entries(r.pw)) { const [o, i] = k.split("|"); P(o).pw[i] = n; }
  const myDies = [];
  for (const k of dies) { const [o, i] = k.split("|"); if (o === ME.id) myDies.push(i); else P(o).dies.push(i); }
  net.send("combat", { cid: cid(), by: ME.id, per });
  const gain = (r.players[ME.id] || {}).gain || 0;
  if (gain) G.life += gain;
  const dead = myDies.map(i => (cardInfo(ME.id, i) || { name: "?" }).name);
  myDies.forEach(i => move(i, "gy", { quiet: true }));
  const sum = Object.entries(per).map(([id, d]) => `${nameOf(id)} ${d.life ? `−${d.life}` : "0"}${d.poison ? ` (+${d.poison} veneno)` : ""}`).join(", ");
  addLog(`resuelve el combate: ${sum || "sin daño a jugadores"}${gain ? `; gana ${gain} vidas` : ""}${dead.length ? `; mueren ${dead.join(", ")}` : ""}`);
  G.atk = null; fight = null; combatP = combatR = null;
  noUndo(); checkDeath(); changed();
}
// Resultado del combate que me toca (soy defensor): lo aplico en mi mesa.
function onCombat(m) {
  if (!G || m.cid !== cid() || !m.per) return;
  const d = m.per[ME.id];
  G.blk = null; combatP = combatR = null;
  if (!d) { changed(); return; }
  const n = v => Math.max(0, Math.min(999, parseInt(v, 10) || 0));
  const bits = [];
  if (n(d.life)) { G.life -= n(d.life); bits.push(`pierde ${n(d.life)} vidas`); }
  if (n(d.poison)) { G.poison += n(d.poison); bits.push(`recibe ${n(d.poison)} de veneno`); }
  if (n(d.cmd)) { G.cmdDmg[m.by] = (G.cmdDmg[m.by] || 0) + n(d.cmd); bits.push(`${G.cmdDmg[m.by]} de daño de comandante de ${nameOf(m.by)}`); }
  if (n(d.gain)) { G.life += n(d.gain); bits.push(`gana ${n(d.gain)} vidas`); }
  for (const [i, v] of Object.entries(d.pw || {})) {
    const b = bfOf(i); if (!b) continue;
    b.c = (b.c || 0) - n(v); bits.push(`${G.cards[i].n} pierde ${n(v)} de lealtad`);
    if (b.c <= 0) { bits.push(`${G.cards[i].n} va al cementerio`); move(i, "gy", { quiet: true }); }
  }
  for (const i of d.dies || []) if (bfOf(i)) { bits.push(`muere ${cardInfo(ME.id, i).name}`); move(i, "gy", { quiet: true }); }
  if (bits.length) addLog(bits.join(", ") + (bits.some(b => b.includes("vidas")) ? ` (vidas ${G.life})` : ""));
  noUndo(); checkDeath(); changed();
}
$("#combatBox").addEventListener("click", e => {
  const b = e.target.closest("[data-cb]"); if (!b || !G) return;
  if (b.dataset.cb === "resolve") openResolve();
  else if (b.dataset.cb === "cancel") cancelAttack();
  else if (b.dataset.cb === "done") blocksDone();
  else if (b.dataset.cb === "withdraw") { combatP = null; addLog("retira su propuesta de daño"); pubNow(); }
  else if (b.dataset.cb === "review") { propSeen = ""; renderCombat(); }
});

/* ===================== señalar ===================== */
// Señalar una carta del campo (tuya o de otro) o a un jugador: se resalta 5 s en la mesa de todos.
let pings = [], pingTimer = null;
function ping(o, i) {
  if (!net || !R.started) return;
  let what;
  if (i) {
    const own = o === ME.id, b = own ? (G && bfOf(i)) : ((pubs.get(o) || { bf: [] }).bf.find(x => x.i === i));
    if (!b) return;
    const n = own ? (b.f ? "una carta boca abajo" : faceName(G.cards[i].n, b.tf)) : (b.f ? "una carta boca abajo" : b.n);
    what = own ? `su ${n}` : `${n} de ${nameOf(o)}`;
  } else what = o === ME.id ? "su propia mesa" : `a ${nameOf(o)}`;
  addLog(`señala ${what}`, false, null, i ? { o, i } : { o });
}
function addPing(e) {
  const p = e.ping; if (!p || typeof p.o !== "string") return;
  pings = pings.filter(x => !(x.o === p.o && x.i === p.i));
  pings.push({ o: p.o, i: typeof p.i === "string" ? p.i : null, until: Date.now() + 5000 });
  applyPings();
  clearTimeout(pingTimer); pingTimer = setTimeout(applyPings, 5100);
}
function applyPings() {
  const now = Date.now(); pings = pings.filter(p => p.until > now);
  document.querySelectorAll(".ping").forEach(el => el.classList.remove("ping"));
  for (const p of pings) {
    const o = CSS.escape(p.o), sel = !p.i ? `[data-seat="${o}"]`
      : p.o === ME.id ? `#bf .pc[data-i="${CSS.escape(p.i)}"]` : `#opps .pc[data-oid="${o}"][data-oi="${CSS.escape(p.i)}"]`;
    document.querySelectorAll(sel).forEach(el => el.classList.add("ping"));
  }
  if (pings.length) { clearTimeout(pingTimer); pingTimer = setTimeout(applyPings, Math.max(100, Math.min(...pings.map(p => p.until)) - now + 50)); }
}
$("#revealBox").addEventListener("click", e => { if (e.target.closest("[data-rclose]")) { revealing = null; renderReveal(); } });

/* ===================== mi partida ===================== */
// Cada jugador guarda su mesa aparte (dos pestañas del mismo navegador son dos jugadores).
const saveKey = (code, id = ME.id) => "forja-play-g-" + code + ":" + id;
function loadSaved(code) { try { const s = JSON.parse(store.get(saveKey(code)) || "null"); return s && s.R ? s : null; } catch { return null; } }
function save() { if (room && R.started) store.set(saveKey(room.code), JSON.stringify({ at: Date.now(), R, G, logs: logs.slice(-80) })); }
// Borra las mesas guardadas de partidas de hace más de una semana (si no, se acumulan en el navegador).
function cleanSaves() {
  try {
    const WEEK = 7 * 864e5, now = Date.now(), keys = [];
    for (let k = 0; k < localStorage.length; k++) keys.push(localStorage.key(k));
    for (const key of keys.filter(k => k && k.startsWith("forja-play-g-"))) {
      let s = null; try { s = JSON.parse(localStorage.getItem(key)); } catch {}
      if (!s || typeof s !== "object") localStorage.removeItem(key);
      else if (!s.at) { s.at = now; localStorage.setItem(key, JSON.stringify(s)); } // guardadas antes de tener fecha: cuentan desde hoy
      else if (now - s.at > WEEK) localStorage.removeItem(key);
    }
    const left = keys.filter(k => k && k.startsWith("forja-play-g-") && localStorage.getItem(k) != null);
    for (const key of keys.filter(k => k && k.startsWith("forja-play-me-"))) {
      const code = key.slice("forja-play-me-".length);
      if (!left.some(k => k.startsWith("forja-play-g-" + code + ":"))) localStorage.removeItem(key);
    }
  } catch {}
}

async function startGame() {
  showView("table");
  $("#bf").innerHTML = '<p class="muted bfmsg">Barajando tu mazo y buscando las cartas…</p>';
  const p = A.parseList(chosen.text);
  let cmdNames = p.cmd.map(e => e.name); if (!cmdNames.length) cmdNames = chosen.cmds || [];
  const isCmd = n => cmdNames.some(c => SF.norm(c) === SF.norm(n));
  const main = p.main.filter(e => !isCmd(e.name));
  await SF.collection([...cmdNames, ...main.map(e => e.name)], { fuzzyLimit: 25 }).catch(() => {});
  G = { gid: R.gid, life: R.life || 40, poison: 0, cmdDmg: {}, tax: {}, lib: [], hand: [], bf: [], gy: [], ex: [], cz: [], cards: {}, n: 0, mull: { count: 0, phase: "decide" }, deck: chosen.name };
  const add = (name, extra = {}) => { const c = SF.cached(name); const i = "c" + (++G.n); G.cards[i] = { n: c ? c.name : name, ...extra }; return i; };
  cmdNames.forEach(n => G.cz.push(add(n, { cmd: 1 })));
  main.forEach(e => { for (let k = 0; k < e.qty; k++) G.lib.push(add(e.name)); });
  shuffle(G.lib);
  G.hand = G.lib.splice(0, 7);
  preloadImgs([...G.hand, ...G.cz, ...G.lib].map(i => G.cards[i].n));
  lastTurnSeen = R.gid + ":" + R.turnNo;
  addLog(`se sienta con «${chosen.name}» (${G.lib.length + G.hand.length + G.cz.length} cartas)`);
  changed();
}

// Cualquier cambio en mi mesa: guardar, mandar a los demás y pintar.
function changed() { record(); save(); sendPub(); render(); }

/* ===================== deshacer ===================== */
// Historial de mi mesa: una copia después de cada acción (las que llegan juntas, en menos de 400 ms, cuentan
// como una). Deshacer vuelve a la copia anterior. No se puede deshacer más allá de barajar, buscar o mirar la
// biblioteca (sería hacer trampas con lo que has visto), del mulligan ni del daño que te hacen en combate.
const UNDO_MAX = 30;
let hist = [], cut = false, restoring = false, lastAct = "";
const noUndo = () => { cut = true; };
function record() {
  if (restoring || !G) return;
  if (G.mull.phase !== "done") { hist = []; return; }
  const s = JSON.stringify(G), now = Date.now(), top = hist[hist.length - 1];
  if (cut) { hist = [{ s, at: now, label: "" }]; cut = false; }
  else if (top && top.s === s) return;
  else if (top && now - top.at < 400 && hist.length > 1) { top.s = s; top.at = now; }
  else { hist.push({ s, at: now, label: lastAct }); if (hist.length > UNDO_MAX + 1) hist.shift(); }
  renderUndo();
}
function undo() {
  if (!G || hist.length < 2) return;
  const gone = hist.pop(), prev = hist[hist.length - 1];
  restoring = true;
  try { G = JSON.parse(prev.s); } finally { restoring = false; }
  prev.at = 0; // la siguiente acción no se junta con esta
  addLog(`deshace: ${gone.label || "su última acción"}`);
  restoring = true; try { save(); sendPub(); render(); } finally { restoring = false; }
  renderUndo();
}
function renderUndo() {
  const b = $("#undoBtn"); if (!b) return;
  b.hidden = !G; b.disabled = hist.length < 2;
  b.title = hist.length < 2 ? "Nada que deshacer" : `Deshacer: ${hist[hist.length - 1].label || "la última acción"} (Ctrl+Z)`;
  const q = $("#qUndo"); if (q) { q.hidden = !G; q.disabled = b.disabled; }
}
let pubTimer = null, pubHold = false;
const pubAsked = new Set(); // cartas ya pedidas antes de publicar (una que no exista no se pide otra vez)
function sendPub(now) {
  if (!net || !G) return;
  clearTimeout(pubTimer);
  const go = () => {
    if (!net || !G || pubHold) return;
    // Al recargar, las cartas del campo aún no se han pedido a Scryfall: sin ellas se publicaría la mesa sin
    // fuerza, resistencia ni habilidades (y el combate de los demás saldría mal). Se piden una vez y se publica después.
    const miss = [...new Set(G.bf.filter(b => !b.f).map(b => G.cards[b.i]).filter(c => c && c.n && !c.tok && !SF.cached(c.n) && !pubAsked.has(c.n)).map(c => c.n))];
    if (!miss.length) { net.send("pub", { p: myPub() }); return; }
    miss.forEach(n => pubAsked.add(n)); pubHold = true;
    Promise.race([SF.collection(miss, { fuzzyLimit: 10 }).catch(() => {}), new Promise(r => setTimeout(r, 5000))]).then(() => { pubHold = false; sendPub(true); scheduleRender(); });
  };
  if (now) go(); else pubTimer = setTimeout(go, 90);
}
function myPub() {
  const C = i => G.cards[i] || { n: "?" };
  return {
    id: ME.id, name: ME.name, deck: G.deck, life: G.life, poison: G.poison, cmdDmg: G.cmdDmg,
    lib: G.lib.length, hand: G.hand.length,
    // Jugando con la de arriba revelada: todos la ven (y cambia sola al robar o barajar).
    top: G.topRev && G.lib[0] ? { n: C(G.lib[0]).n, u: C(G.lib[0]).u || null, s: img(C(G.lib[0]).n) || null } : undefined,
    ready: G.mull.phase === "done", mull: G.mull.count || 0, dead: G.dead || null, art: myArt(), mat: myMat(),
    bf: G.bf.map(b => {
      const s = ownStats(b.i) || {};
      // P/T y habilidades ya calculados, para que los demás los vean igual (y el combate los use).
      // `s`: la imagen pequeña, para que los demás la pinten sin tener que buscar la carta en Scryfall.
      return { i: b.i, n: b.f ? null : C(b.i).n, u: b.f ? null : faceU(C(b.i), b), s: b.f || faceU(C(b.i), b) ? undefined : img(C(b.i).n) || undefined, x: +b.x.toFixed(3), y: +b.y.toFixed(3), t: b.t ? 1 : 0, f: b.f ? 1 : 0, c: b.c || 0, tf: b.tf ? 1 : 0, cmd: C(b.i).cmd ? 1 : 0,
        P: s.isCr ? s.pow : null, T: s.isCr ? s.tou : null, pm: s.pm || 0, tm: s.tm || 0, k: (s.kw || []).filter(k => KW_ES[k]), kx: b.kx || [], pw: s.isPw ? 1 : 0, bt: /Battle/.test(s.type || "") ? 1 : 0,
        lb: b.lb && b.lb.length ? b.lb : undefined,
        // Anexada a (equipos y auras) y habilidades que le dan las suyas.
        a: b.at && bfOf(b.at) ? b.at : undefined, gk: s.gk && s.gk.length ? s.gk : undefined,
        o: C(b.i).own || undefined }; // de quién es, si no es mía (me han dado el control)
    }),
    // La pila (mis habilidades), monarca / iniciativa (cuándo los tomé) y mis contadores de jugador.
    stk: G.stk || [], mon: G.mon || 0, ini: G.ini || 0, pc: G.pc || {},
    // Combate: mis atacantes (si es mi turno) y mis bloqueos, del turno actual.
    atk: G.atk && G.atk.cid === cid() ? G.atk : null,
    blk: G.blk && G.blk.cid === cid() ? G.blk : null,
    cv: 1, cp: combatP || undefined, cr: combatR || undefined, // daño propuesto y mi respuesta
    gy: G.gy.map(i => C(i).n), ex: G.ex.map(i => C(i).n),
    cz: G.cz.map(i => ({ n: C(i).n, tax: (G.tax[i] || 0) * 2 })),
  };
}

const where = i => {
  for (const z of ["lib", "hand", "gy", "ex", "cz"]) if (G[z].includes(i)) return z;
  return G.bf.some(b => b.i === i) ? "bf" : null;
};
function take(i) {
  for (const z of ["lib", "hand", "gy", "ex", "cz"]) { const k = G[z].indexOf(i); if (k >= 0) { G[z].splice(k, 1); return z; } }
  const k = G.bf.findIndex(b => b.i === i); if (k >= 0) { G.bf.splice(k, 1); return "bf"; }
  return null;
}
// Mueve una carta mía a otra zona. opts: { x, y, bottom, faceDown, quiet }
function move(i, to, opts = {}) {
  const c = G.cards[i]; if (!c) return;
  const prevBf = G.bf.find(b => b.i === i);
  const from = take(i);
  if (!from) return;
  // Si sale del campo una carta con equipos o auras: los equipos se quedan en el campo, sueltos; las auras,
  // al cementerio (como en las reglas). Lo que daban deja de contar solo.
  const auras = [];
  if (from === "bf" && prevBf && to !== "bf") for (const a of G.bf) if (a.at === i) {
    delete a.at;
    if (attachKind(G.cards[a.i].n) === "aura") auras.push(a.i); else { a.x = prevBf.x; a.y = prevBf.y; }
  }
  const auraGone = () => { for (const a of auras) { addLog(`pone ${G.cards[a].n} en el cementerio (estaba anexada a ${c.n})`); move(a, "gy", { quiet: true, force: true }); } };
  if (c.tok && to !== "bf") { delete G.cards[i]; if (!opts.quiet) addLog(`retira la ficha ${c.n}`); auraGone(); changed(); return; }
  // Una carta prestada (es de otro jugador) que sale de mi campo: va a la zona de su dueño, no a la mía.
  if (from === "bf" && c.own && c.own !== ME.id && to !== "bf") {
    const nm = prevBf && prevBf.f ? "una carta boca abajo" : c.n;
    noUndo(); returnCard(i, to, opts);
    const dest = { hand: "a la mano", gy: "al cementerio", ex: "al exilio", lib: "a la biblioteca", cz: "a la zona de mando" }[to] || `a ${ZN[to]}`;
    if (!opts.quiet) addLog(`manda ${nm} ${dest} de ${nameOf(c.own)} (es suya)`);
    auraGone(); changed(); return;
  }
  // El comandante que iría al cementerio o al exilio vuelve a la zona de mando.
  if (c.cmd && (to === "gy" || to === "ex") && !opts.force) to = "cz";
  if (to === "bf") {
    const pos = opts.x != null ? { x: opts.x, y: opts.y } : freeSpot(c);
    // Los planeswalkers entran con su lealtad inicial como contadores.
    const sc = SF.cached(c.n), loy = !opts.faceDown && sc && sc.pt && /Planeswalker/.test(sc.pt[0].type) ? num(sc.pt[0].loy) : 0;
    G.bf.push({ i, x: pos.x, y: pos.y, t: false, f: !!opts.faceDown, c: loy });
    if (from === "cz") G.tax[i] = (G.tax[i] || 0) + 1;
  } else if (to === "lib") { opts.bottom ? G.lib.push(i) : G.lib.unshift(i); }
  else G[to].push(i);
  if (!opts.quiet) {
    const visible = (PUBLIC.has(from) || PUBLIC.has(to)) && !(prevBf && prevBf.f) && !opts.faceDown;
    const nm = visible ? c.n : "una carta";
    let msg;
    if (from === "hand" && to === "bf") msg = opts.faceDown ? "juega una carta boca abajo" : `juega ${nm}`;
    else if (from === "cz" && to === "bf") msg = `lanza ${nm} desde la zona de mando${G.tax[i] > 1 ? ` (impuesto +${(G.tax[i] - 1) * 2})` : ""}`;
    else if (from === "lib" && to === "hand") msg = "roba una carta";
    else if (from === "lib" && to === "bf") msg = `juega ${nm} desde arriba de su biblioteca`;
    else if (from === "lib" && to === "gy") msg = `muele ${nm}`;
    else if (from === "hand" && to === "gy") msg = `descarta ${nm}`;
    else if (to === "lib") msg = `pone ${nm} ${opts.bottom ? "debajo" : "encima"} de su biblioteca`;
    else msg = `mueve ${nm} de ${ZN[from]} a ${ZN[to]}`;
    addLog(msg);
  }
  auraGone();
  changed();
}
/* ===================== equipos y auras ===================== */
// «Equipar a…» / «Anexar a…»: la carta va detrás de la criatura y le suma lo que dice su texto.
const attVerb = i => (attachKind(G.cards[i].n) === "aura" ? "anexa" : "equipa");
function attach(i, host) {
  const b = bfOf(i), h = bfOf(host); if (!b || !h || i === host) return;
  if (h.at) return; // no se anexa a algo que ya está anexado
  for (const a of G.bf) if (a.at === i) delete a.at; // lo que llevase esta carta, suelto
  b.at = host;
  const e = effectOf(G.cards[i].n), what = [e.p || e.t ? `${e.p >= 0 ? "+" : ""}${e.p}/${e.t >= 0 ? "+" : ""}${e.t}` : "", ...e.kw.map(k => KW_ES[k])].filter(Boolean).join(", ");
  addLog(`${attVerb(i)} ${G.cards[i].n} a ${nameOrHidden(host, h)}${what ? ` (${what})` : ""}`); changed();
}
function detach(i, quiet) {
  const b = bfOf(i); if (!b || !b.at) return;
  const h = bfOf(b.at); delete b.at;
  const p = freeSpot(G.cards[i]); b.x = p.x; b.y = p.y;
  if (!quiet) addLog(`quita ${G.cards[i].n} de ${h ? nameOrHidden(h.i, h) : "su criatura"}`);
  changed();
}
/* ===================== pasar una carta a otro jugador ===================== */
// «Dar el control a…» (o arrastrar la carta al panel de otro jugador): la carta sale de tu campo y entra
// en el suyo, tal como estaba (girada, contadores, etiquetas…). Sigue siendo tuya: si sale de su campo,
// vuelve a tu mano, cementerio, exilio o biblioteca (y tu comandante, a tu zona de mando).
// Cada mesa es de su dueño, así que va por mensaje: quien la manda la reenvía hasta que el otro dice
// que la tiene (G.out), y quien la recibe no la mete dos veces (G.inK).
const giveTargets = () => (R.order || []).filter(id => id !== ME.id && !isDead(id));
function giveMenu(i) {
  const ts = giveTargets(), c = G.cards[i];
  const items = ts.length ? ts.map(id => [`${c.own === id ? "Devolvérsela a" : "Darle el control a"} ${nameOf(id)}`, () => giveCard(i, id)]) : [["No hay más jugadores en la partida", () => {}]];
  menu(fakeEv(innerWidth / 2 - 130, Math.max(60, innerHeight / 4)), items);
}
function giveCard(i, to) {
  const b = bfOf(i), c = G.cards[i]; if (!b || !c || to === ME.id || !giveTargets().includes(to)) return;
  noUndo();
  // Lo que lleva anexado se queda en tu campo, suelto; y si ella va anexada a algo, deja de estarlo.
  for (const a of G.bf) if (a.at === i) { delete a.at; a.x = b.x; a.y = b.y; }
  const st = { t: b.t ? 1 : 0, f: b.f ? 1 : 0, c: b.c || 0, tf: b.tf ? 1 : 0, kx: b.kx || [], pm: b.pm || 0, tm: b.tm || 0, lb: b.lb || [] };
  const own = c.own || ME.id, nm = nameOrHidden(i, b);
  take(i); delete G.cards[i];
  queueOut({ kind: "give", to, card: { n: c.n, u: c.u || null, tok: c.tok ? 1 : 0, cmd: c.cmd ? 1 : 0, tk: c.tk || null }, own, oi: c.oi || i, st });
  addLog(own === to ? `le devuelve ${nm} a ${nameOf(to)}` : `le da el control de ${nm} a ${nameOf(to)}`, false, b.f ? null : [c.n]);
  changed();
}
// Una carta prestada sale del campo de quien la tiene: vuelve a su dueño, a la zona que toque.
function returnCard(i, zone, opts) {
  const c = G.cards[i];
  queueOut({ kind: "ret", to: c.own, card: { n: c.n, u: c.u || null, cmd: c.cmd ? 1 : 0 }, oi: c.oi || null, zone, bottom: !!opts.bottom });
  delete G.cards[i];
}
function queueOut(p) {
  G.out = [...(G.out || []), { ...p, k: rid(), from: ME.id, at: Date.now() }];
  flushOut();
}
function flushOut() {
  if (!net || !G || !G.out || !G.out.length) return;
  for (const p of G.out) if (people.some(x => x.id === p.to)) net.send(p.kind, { g: p });
}
function receiveCard(kind, g) {
  if (!G || typeof g.k !== "string" || !g.card || typeof g.card.n !== "string") return; // sin mesa aún: lo reenviará
  const ack = () => net && net.send("gack", { to: g.from, key: g.k });
  G.inK = G.inK || [];
  if (G.inK.includes(g.k)) { ack(); return; }
  noUndo();
  const card = { n: g.card.n.slice(0, 200), ...(g.card.u && /^https:\/\/cards\.scryfall\.io\//.test(g.card.u) ? { u: g.card.u } : {}), ...(g.card.tok ? { tok: 1 } : {}), ...(g.card.cmd ? { cmd: 1 } : {}) };
  // Fuerza/resistencia y tipo de una ficha (solo textos cortos y números).
  const tk = g.card.tk, s = v => (v == null ? null : String(v).slice(0, 12));
  if (tk && Array.isArray(tk.pt)) card.tk = { pt: tk.pt.slice(0, 2).map(f => ({ pow: s(f && f.pow), tou: s(f && f.tou), loy: s(f && f.loy), type: String((f && f.type) || "").slice(0, 120) })),
    type: String(tk.type || "").slice(0, 120), kw: Array.isArray(tk.kw) ? tk.kw.filter(k => KW_ES[k]) : [] };
  if (kind === "give") {
    // Si es mía (me la devuelven), con su id de antes; si no, una nueva que recuerda quién es su dueño.
    const mine = g.own === ME.id, i = mine && g.oi && !G.cards[g.oi] ? g.oi : "c" + (++G.n);
    G.cards[i] = mine ? card : { ...card, own: String(g.own), oi: String(g.oi || "") };
    placeGiven(i, g);
  } else {
    // Vuelve una carta mía: a la zona que diga (el comandante al cementerio o al exilio → zona de mando).
    const i = g.oi && !G.cards[g.oi] ? g.oi : "c" + (++G.n);
    G.cards[i] = card;
    let z = ["hand", "gy", "ex", "lib"].includes(g.zone) || (g.zone === "cz" && card.cmd) ? g.zone : "gy";
    if (card.cmd && (z === "gy" || z === "ex")) z = "cz";
    if (z === "lib") { g.bottom ? G.lib.push(i) : G.lib.unshift(i); } else G[z].push(i);
    addLog(`recupera ${z === "hand" || z === "lib" ? "una carta suya" : card.n} en ${ZN[z]}`);
  }
  G.inK = [...G.inK, g.k].slice(-200);
  ack(); changed();
}
function placeGiven(i, g) {
  const s = g.st || {}, pos = freeSpot(G.cards[i]);
  G.bf.push({ i, x: pos.x, y: pos.y, t: !!s.t, f: !!s.f, c: +s.c || 0, tf: !!s.tf, kx: Array.isArray(s.kx) ? s.kx.filter(k => KW_ES[k]) : [], pm: +s.pm || 0, tm: +s.tm || 0,
    lb: Array.isArray(s.lb) ? s.lb.slice(0, 4).map(l => ({ t: String(l && l.t || "").slice(0, 20), c: lblCol(l && l.c)[0] })) : [] });
}
// Criaturas mías a las que se puede anexar (no la propia carta ni las que ya van anexadas a algo).
const attachTargets = i => G.bf.filter(x => x.i !== i && !x.at && (ownStats(x.i) || {}).isCr);
function attachMenu(i) {
  const ts = attachTargets(i), verb = attVerb(i) === "anexa" ? "Anexar a" : "Equipar a";
  const items = ts.length ? ts.map(x => [`${verb} ${nameOrHidden(x.i, x)}`, () => attach(i, x.i)]) : [["No tienes criaturas en el campo", () => {}]];
  menu(fakeEv(innerWidth / 2 - 130, Math.max(60, innerHeight / 4)), items);
}
// El campo en tres filas: criaturas arriba, el resto en medio y las tierras abajo.
const ROW_Y = [0.02, 0.34, 0.64];
function rowOf(n, tk) { const sc = tk || SF.cached(n); if (sc && A.isLand(sc)) return 2; return sc && /Creature/.test(sc.type) ? 0 : 1; }
// Medidas reales de tu campo: ancho de una carta (en fracción del campo) y dónde empieza cada fila
// (la de arriba, a la derecha de tus vidas).
function bfGeom() {
  const bf = $("#bf"), R = bf && bf.getBoundingClientRect();
  if (!R || !R.width) return { cw: 0.075, x0: [0.15, 0.02, 0.02] };
  const probe = document.createElement("div"); probe.className = "pc"; probe.style.visibility = "hidden"; bf.appendChild(probe);
  const w = probe.offsetWidth; probe.remove();
  const lb = $("#lifeBox").getBoundingClientRect(), top = lb.width ? Math.max(0.02, (lb.right - R.left) / R.width + 0.01) : 0.15;
  return { cw: Math.min(0.3, (w + 6) / R.width), x0: [Math.min(0.5, top), 0.02, 0.02] };
}
// Hueco para una carta nueva: el primero libre de su fila, de izquierda a derecha.
function freeSpot(c) {
  const r = rowOf(c.n, c.tk), g = bfGeom(), y = ROW_Y[r];
  for (let x = g.x0[r]; x <= 1 - g.cw + 0.001; x += g.cw)
    if (!G.bf.some(b => !(b.at && bfOf(b.at)) && Math.abs(b.x - x) < g.cw * 0.8 && Math.abs(b.y - y) < 0.15)) return { x, y };
  return { x: g.x0[r] + Math.random() * Math.max(0, 1 - g.cw - g.x0[r]), y: Math.min(0.66, y + 0.05) }; // fila llena
}
// «Ordenar mi campo»: cada carta a su fila, una al lado de otra (se solapan si no caben).
// Las tierras iguales quedan juntas.
function arrangeField() {
  if (!G || !G.bf.length) return;
  const g = bfGeom(), rows = [[], [], []];
  for (const b of G.bf) if (!(b.at && bfOf(b.at))) rows[rowOf(G.cards[b.i].n, G.cards[b.i].tk)].push(b); // los anexados van con su criatura
  rows.forEach((arr, r) => {
    if (r === 2) arr.sort((a, b) => G.cards[a.i].n.localeCompare(G.cards[b.i].n));
    const step = arr.length > 1 ? Math.min(g.cw, (1 - g.x0[r] - g.cw * 0.9) / (arr.length - 1)) : 0;
    arr.forEach((b, k) => { b.x = +(g.x0[r] + k * step).toFixed(3); b.y = ROW_Y[r]; });
  });
  addLog("ordena su campo"); changed();
}
function draw(n = 1) {
  let k = 0;
  for (; k < n && G.lib.length; k++) G.hand.push(G.lib.shift());
  if (!k) { addLog("intenta robar con la biblioteca vacía"); return; }
  addLog(k === 1 ? "roba una carta" : `roba ${k} cartas`); changed();
}
// Aviso de que te toca: dos notas hechas aquí mismo (sin archivo de sonido) y, en el móvil que pueda, una
// vibración. Los navegadores solo dejan sonar después de tocar la página: el primer toque o tecla lo activa
// (y lo reactiva si el móvil lo paró al cambiar de app). Se silencia en ☰ y se recuerda.
const SND_KEY = "forja-sonido-turno";
const turnSoundOn = () => store.get(SND_KEY) !== "0";
var audioCtx = null;
function wakeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { audioCtx ||= new AC(); if (audioCtx.state !== "running") audioCtx.resume().catch(() => {}); } catch {}
}
function turnChime() {
  if (!turnSoundOn()) return;
  if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
  if (!audioCtx || audioCtx.state !== "running") return;
  [[659.25, 0], [987.77, 0.16]].forEach(([hz, d]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + d;
    o.type = "triangle"; o.frequency.value = hz;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.65);
  });
}
function renderSound() { const b = $("#sndBtn"), on = turnSoundOn(); b.setAttribute("aria-pressed", String(on)); $("#sndTxt").textContent = on ? "Sonido de tu turno: sí" : "Sonido de tu turno: no"; }
function myTurnStarts() {
  if ((R.order || []).length > 1) turnChime();
  G.bf.forEach(b => { b.t = false; });
  addLog("empieza su turno y endereza sus permanentes");
  changed();
}

/* ===================== mulligan ===================== */
// Pantalla completa: tu mano inicial con «Me la quedo» y «Mulligan». Al quedártela, si los demás siguen
// decidiendo, una pantalla de espera con cómo va cada uno («decidiendo», «mulligan 1», «se la quedó»).
// Se puede pasar a la mesa sin esperar; al estar todos listos se quita sola.
let waitOff = ""; // partida (gid) en la que ya no se enseña la espera
const mullChip = (name, st, ok) => `<span class="mchip${ok ? " ok" : ""}"><i></i><b>${esc(name)}</b> ${esc(st)}</span>`;
function mullChips() {
  return (R.order || []).filter(id => id !== ME.id && !isDead(id) && people.some(p => p.id === id)).map(id => {
    const p = pubs.get(id);
    const st = !p ? "preparando su mesa…" : p.ready ? (p.mull ? `se quedó tras ${p.mull} ${p.mull === 1 ? "mulligan" : "mulligans"}` : "se la quedó") : (p.mull ? `mulligan ${p.mull}` : "decidiendo");
    return { html: mullChip(nameOf(id), st, !!(p && p.ready)), ready: !!(p && p.ready) };
  });
}
function renderMull() {
  const box = $("#mull");
  if (!G) { box.hidden = true; return; }
  const chips = mullChips(), row = chips.length ? `<div class="mchips">${chips.map(c => c.html).join("")}</div>` : "";
  const m = G.mull;
  if (m.phase === "done") {
    // Solo al empezar la partida: alguien que entra a mitad no detiene a los demás.
    if (waitOff === R.gid || chips.every(c => c.ready) || R.turnNo > 1 || G.bf.length) { waitOff = R.gid; box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<div class="mbox">${row}<span class="eyebrow">Mulligan</span><h2>Mano aceptada</h2>
      <span class="mspin" aria-hidden="true"></span><p class="muted">Esperando a los demás jugadores</p>
      <button class="linkbtn" id="mSkip">Ver la mesa mientras tanto</button></div>`;
    return;
  }
  box.hidden = false;
  const need = Math.max(0, m.count - 1) - (m.bottomed || 0), bottom = m.phase === "bottom";
  box.innerHTML = `<div class="mbox">${row}
    <span class="eyebrow">Mulligan${m.count ? ` ${m.count}` : ""}</span>
    <h2>${bottom ? `Pon ${need} ${need === 1 ? "carta" : "cartas"} debajo` : "Tu mano inicial"}</h2>
    <div class="mhand">${G.hand.map(i => `<button class="mcard" data-mi="${i}" ${bottom ? "" : "tabindex='-1'"}${zoomAttr(G.cards[i].n, G.cards[i].u)}>${cardImg(G.cards[i].n, G.cards[i].u, "img")}</button>`).join("")}</div>
    ${bottom ? "" : `<div class="mbtns"><button class="btn primary" id="mKeep">✓ Me la quedo</button><button class="btn" id="mMull">↻ Mulligan</button></div>`}
    <p class="muted small">${bottom ? "Toca las cartas que van al fondo de tu biblioteca." : m.count === 1 ? "El primer mulligan es gratis: si te la quedas, no pones ninguna carta debajo." : m.count ? `Si te la quedas, pones ${m.count - 1} ${m.count - 1 === 1 ? "carta" : "cartas"} debajo de tu biblioteca.` : "El mulligan baraja tu mano en la biblioteca y robas 7 nuevas. El primero es gratis."}</p>
  </div>`;
}
function bindMull() {
  $("#mull").addEventListener("click", e => {
    if (!G) return;
    if (e.target.closest("#mSkip")) { waitOff = R.gid; renderMull(); return; }
    if (e.target.closest("#mMull")) {
      G.lib.push(...G.hand); G.hand = []; shuffle(G.lib); G.hand = G.lib.splice(0, 7); G.mull.count++;
      addLog(`hace mulligan (${G.mull.count})`); changed(); return;
    }
    if (e.target.closest("#mKeep")) {
      if (G.mull.count > 1) { G.mull.phase = "bottom"; G.mull.bottomed = 0; }
      else { G.mull.phase = "done"; addLog(`se queda la mano${G.mull.count ? " tras un mulligan" : ""}`); }
      changed(); return;
    }
    const c = e.target.closest("[data-mi]");
    if (c && G.mull.phase === "bottom") {
      const i = c.dataset.mi; G.hand.splice(G.hand.indexOf(i), 1); G.lib.push(i); G.mull.bottomed++;
      if (G.mull.bottomed >= G.mull.count - 1) { G.mull.phase = "done"; addLog(`se queda ${G.hand.length} cartas tras ${G.mull.count} mulligans`); }
      changed();
    }
  });
}

/* ===================== tu mano a pantalla completa ===================== */
// Se abre con «MANO n». Arriba, filtros (todas, tierras, criaturas, hechizos, otras) y cómo agrupar
// (por tipo o por valor de maná). A la izquierda, la carta que tocas en grande con sus acciones.
const HV_CATS = [["all", "Todas"], ["land", "Tierras"], ["cre", "Criaturas"], ["spell", "Hechizos"], ["other", "Otras"]];
const HV_TITLES = { land: "Tierras", cre: "Criaturas", spell: "Instantáneos y conjuros", other: "Artefactos, encantamientos y otras" };
const HV_KEY = "forja-mano-agrupar";
let hvFilter = "all", hvSel = null;
const hvGroup = () => (store.get(HV_KEY) === "mv" ? "mv" : "type");
function catOf(n) {
  const c = SF.cached(n); if (!c) return "other";
  return A.isLand(c) ? "land" : /Creature/.test(c.type) ? "cre" : /Instant|Sorcery/.test(c.type) ? "spell" : "other";
}
const mvOf = n => { const c = SF.cached(n); return c ? Math.round(c.cmc || 0) : 0; };
function openHand() { if (!G) return; hvSel = null; hvFilter = "all"; $("#handView").hidden = false; hideZoom(); renderHand(); }
function closeHand() { $("#handView").hidden = true; hvSel = null; }
function renderHand() {
  const v = $("#handView");
  if (!G) { v.hidden = true; return; }
  if (v.hidden) return;
  const ids = G.hand, nm = i => G.cards[i].n;
  if (hvSel && !ids.includes(hvSel)) hvSel = null;
  const cnt = k => (k === "all" ? ids.length : ids.filter(i => catOf(nm(i)) === k).length);
  if (hvFilter !== "all" && !cnt(hvFilter)) hvFilter = "all";
  const shown = ids.filter(i => hvFilter === "all" || catOf(nm(i)) === hvFilter)
    .sort((a, b) => mvOf(nm(a)) - mvOf(nm(b)) || nm(a).localeCompare(nm(b)));
  let groups;
  if (hvGroup() === "mv") {
    const by = new Map();
    for (const i of shown) { const k = catOf(nm(i)) === "land" ? -1 : Math.min(7, mvOf(nm(i))); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
    groups = [...by.keys()].sort((a, b) => a - b).map(k => [k < 0 ? "Tierras" : k === 7 ? "Valor de maná 7 o más" : `Valor de maná ${k}`, by.get(k)]);
  } else groups = ["land", "cre", "spell", "other"].map(k => [HV_TITLES[k], shown.filter(i => catOf(nm(i)) === k)]).filter(g => g[1].length);
  const sel = hvSel && G.cards[hvSel];
  const acts = hvSel ? cardActs(hvSel).filter(Boolean) : [];
  v.innerHTML = `<div class="hvhead">
      <div class="hvtitle"><h2>Tu mano</h2><span>${ids.length} ${ids.length === 1 ? "carta" : "cartas"}</span></div>
      <div class="hvtabs" role="tablist">${HV_CATS.map(([k, l]) => `<button class="hvtab" role="tab" data-hvf="${k}" aria-selected="${hvFilter === k}"${cnt(k) || k === "all" ? "" : " disabled"}>${l} <b>${cnt(k)}</b></button>`).join("")}</div>
      <div class="seg hvseg" role="group" aria-label="Agrupar"><button class="btn sm" data-hvg="type" aria-pressed="${hvGroup() === "type"}">Tipo</button><button class="btn sm" data-hvg="mv" aria-pressed="${hvGroup() === "mv"}">Valor de maná</button></div>
      <button class="hvx" data-hvclose aria-label="Cerrar la mano">×</button>
    </div>
    <div class="hvbody">
      <div class="hvsel">${sel ? `<div class="hvcard"><div class="pc">${cardImg(sel.n, sel.u, "img")}</div></div>
        <div class="hvacts">${acts.map((a, k) => `<button class="btn${k === 0 ? " primary" : ""}" data-hva="${k}">${esc(typeof a.label === "function" ? a.label() : a.label)}</button>`).join("")}</div>`
        : `<p class="muted">${ids.length ? "Toca una carta para verla en grande y actuar sobre ella." : "No tienes cartas en la mano."}</p>`}</div>
      <div class="hvgroups">${groups.map(([t, list]) => `<section><h3>${esc(t)} <b>${list.length}</b></h3><div class="hvgrid">${list.map(i => `<button class="hvc${i === hvSel ? " on" : ""}" data-hvi="${i}"${zoomAttr(nm(i), G.cards[i].u)}>${costBadge(nm(i))}<span class="pc">${cardImg(nm(i), G.cards[i].u)}</span></button>`).join("")}</div></section>`).join("")}</div>
    </div>`;
  v._acts = acts;
}
function bindHand() {
  const v = $("#handView");
  v.addEventListener("click", e => {
    if (e.target.closest("[data-hvclose]")) { closeHand(); return; }
    const f = e.target.closest("[data-hvf]"); if (f) { hvFilter = f.dataset.hvf; renderHand(); return; }
    const g = e.target.closest("[data-hvg]"); if (g) { store.set(HV_KEY, g.dataset.hvg); renderHand(); return; }
    const c = e.target.closest("[data-hvi]"); if (c) { hvSel = c.dataset.hvi === hvSel ? null : c.dataset.hvi; renderHand(); return; }
    const a = e.target.closest("[data-hva]"); if (a && hvSel && G) { const act = v._acts[+a.dataset.hva], i = hvSel; hvSel = null; if (act) act.run(i); renderHand(); }
  });
  // Doble toque en una carta: al campo.
  v.addEventListener("dblclick", e => { const c = e.target.closest("[data-hvi]"); if (c && G) { hvSel = null; move(c.dataset.hvi, "bf"); } });
  addEventListener("keydown", e => { if (e.key === "Escape" && !v.hidden && !document.querySelector("dialog[open]")) closeHand(); });
}

/* ===================== coste de maná (mano) ===================== */
// «{2}{G}{G}» → un círculo con el genérico y uno por cada símbolo de color. Las tierras no llevan.
function costBadge(name) {
  const c = SF.cached(name); if (!c || !c.cost) return "";
  const syms = String(c.cost).split(" // ")[0].match(/\{[^}]+\}/g) || [];
  if (!syms.length) return "";
  let generic = 0, x = "";
  const out = [];
  for (const s of syms) {
    const v = s.slice(1, -1).toUpperCase();
    if (/^\d+$/.test(v)) generic += +v;
    else if (v === "X") x += "X";
    else { const col = (v.match(/[WUBRGC]/) || ["C"])[0]; out.push(`<span class="mc mc${col}">${col === "C" ? "◇" : col}</span>`); }
  }
  const lead = (x ? `<span class="mc mcN">${x}</span>` : "") + (generic ? `<span class="mc mcN">${generic}</span>` : "");
  return `<span class="mcost" aria-hidden="true">${lead}${out.join("")}</span>`;
}

/* ===================== imágenes ===================== */
const waiting = new Set(); let resolveTimer = null;
function img(name, size) {
  const c = name && SF.cached(name);
  if (c) return size === "img" ? (c.img || c.small) : (c.small || c.img);
  if (name) { waiting.add(name); clearTimeout(resolveTimer); resolveTimer = setTimeout(flushNames, 150); }
  return "";
}
async function flushNames() {
  const names = [...waiting]; waiting.clear(); if (!names.length) return;
  await SF.collection(names, { fuzzyLimit: 10 }).catch(() => {});
  preloadImgs(names);
  scheduleRender();
}
// Pide ya las imágenes pequeñas de estas cartas (la mano y el comandante primero), para que al robarlas
// o jugarlas salgan al momento en vez de cargarse entonces.
const preloaded = new Set();
function preloadImgs(names) {
  for (const n of names) {
    const c = n && SF.cached(n), u = c && c.small;
    if (!u || preloaded.has(u)) continue;
    preloaded.add(u); const im = new Image(); im.decoding = "async"; im.src = u;
  }
}
function resolveNames(p) {
  [...p.bf.map(b => b.u ? null : b.n), ...p.gy.slice(-1), ...p.ex.slice(-1), ...p.cz.map(c => c.n)].forEach(n => { if (n && !SF.cached(n)) waiting.add(n); });
  if (waiting.size) { clearTimeout(resolveTimer); resolveTimer = setTimeout(flushNames, 150); }
}
function cardImg(name, u, size) {
  const src = u || img(name, size);
  // Sin loading="lazy": en la mesa las cartas se ven siempre (Safari las retrasaba). Los visores
  // grandes (biblioteca, cementerio) lo ponen ellos.
  return src ? `<img src="${esc(src)}" alt="${esc(name)}" draggable="false">` : `<span class="pname-ph">${esc(name || "?")}</span>`;
}
const zoomAttr = (name, u) => name ? ` data-zoom="${esc(name)}"${u ? ` data-zu="${esc(u)}"` : ""}` : "";
// Cartas de dos caras: imagen de la cara de atrás (vacía si la carta solo tiene una).
const backOf = n => { const c = n && SF.cached(n); return (c && c.back) || ""; };
// Imagen de la cara que está a la vista: la de atrás si en el campo está transformada (b.tf).
const faceU = (c, b) => (b && b.tf && backOf(c.n)) || c.u || null;
const faceName = (n, back) => { const p = String(n).split(" // "); return back && p[1] ? p[1] : p[0]; };

/* ===================== pintar ===================== */
function showView(v) {
  $("#lobbyView").hidden = v !== "lobby"; $("#roomView").hidden = v !== "room"; $("#tableView").hidden = v !== "table";
  document.body.classList.toggle("intable", v === "table");
  if (v === "lobby") { renderDeckPick(); renderRooms(); }
}
let renderTimer = null;
function scheduleRender() { if (dragging) { pendingRender = true; return; } clearTimeout(renderTimer); renderTimer = setTimeout(render, 30); }
function render() {
  if (dragging) { pendingRender = true; return; }
  if (!R.started || $("#tableView").hidden) return;
  $("#tCode").textContent = room ? room.code : "";
  const act = activeId();
  const spect = people.filter(p => !(R.order || []).includes(p.id));
  $("#turnInfo").innerHTML = `Turno ${R.turnNo} · <b>${esc(act === ME.id ? "Tu turno" : nameOf(act))}</b>${spect.length ? ` <span class="muted small">· Mirando: ${spect.map(p => esc(p.name)).join(", ")}</span>` : ""}`;
  $("#passTurn").hidden = act !== ME.id || !G;
  ["#untapAll", "#diceBtn", "#tokenBtn", "#arrangeBtn", "#pcBtn"].forEach(s => $(s).hidden = !G);
  $("#concede").hidden = !G || !!G.dead;
  renderUndo();
  const ids = (R.order || []).filter(id => id !== ME.id);
  $("#seats").dataset.n = Math.min(4, ids.length + (G ? 1 : 0)) || 1;
  $("#attackBtn").hidden = !canAttack();
  renderOpps(ids); renderMine(); placeLife(); applyFocus(); renderMull(); renderHand(); renderStack(); renderPtDlg(); renderLblDlg(); renderPcDlg(); renderLog(); renderEnd(); renderJoin(); renderReveal(); renderCombat(); applyPings(); fixTokens();
  if (zoomEl && !zoomEl.isConnected) hideZoom();
}
// Móvil: un panel ocupa la pantalla (el tuyo, o el del rival que toques) y los demás van en miniatura
// en una barra a la derecha. Tocar una miniatura la pone en grande y el panel grande pasa a la barra.
// Dos formas de móvil: en vertical (pantalla estrecha y alta; en un móvil de verdad sale el aviso de girarlo)
// y en horizontal (pantalla baja), que es la mesa pensada para el móvil.
function mobMQ() { return (mobMQ.q ||= matchMedia("(max-width:760px) and (min-height:521px)")); }
function phoneMQ() { return (phoneMQ.q ||= matchMedia("(orientation:landscape) and (max-height:520px)")); }
const phone = () => phoneMQ().matches;
const touchUI = () => mobMQ().matches || phone();
var focusId = null, focusAct = null, bigId = null; // focusId null = tu panel; bigId = el panel que se ve en grande
function applyFocus() {
  const seats = $("#seats"), all = [...seats.querySelectorAll(".seat[data-seat]")].filter(x => !x.hidden);
  const act = R ? activeId() : null;
  if (act !== focusAct) { if (act === ME.id) focusId = null; focusAct = act; } // al empezar tu turno vuelves a tu campo
  if (focusId && !all.some(x => x.dataset.seat === focusId)) focusId = null;
  const big = focusId || (G ? ME.id : all[0] && all[0].dataset.seat), mob = touchUI() && all.length > 1;
  bigId = big;
  seats.classList.toggle("mob", mob);
  seats.style.setProperty("--r", Math.max(1, all.length - 1));
  for (const x of all) {
    const isBig = x.dataset.seat === big;
    x.classList.toggle("big", mob && isBig); x.classList.toggle("mini", mob && !isBig);
    if (mob && !isBig) x.title = x.id === "mySeat" ? "Volver a tu campo" : `Ver el campo de ${nameOf(x.dataset.seat)}`; else x.removeAttribute("title");
  }
  renderPlayers();
}
// Móvil en horizontal: lista de jugadores a la izquierda (color, nombre, vidas). Tocar uno enseña su campo
// en grande; «»» la pliega para ver el campo entero.
const PCOL = ["#e2725b", "#4f8fd6", "#3fb68b", "#e0a94a", "#b07fd6", "#5bc0c0"];
let ppOpen = true;
function renderPlayers() {
  const order = R.order || [], act = activeId();
  $("#ppList").innerHTML = order.map((id, k) => {
    const me = id === ME.id, p = me ? G : pubs.get(id), on = me || people.some(x => x.id === id);
    const life = p ? p.life : "–", poison = p && p.poison;
    return `<button class="pprow${id === bigId ? " on" : ""}${id === act ? " act" : ""}${isDead(id) ? " dead" : ""}${on ? "" : " off"}" data-pp="${esc(id)}"${me || isDead(id) ? "" : ' data-drop="give"'} style="--pc:${PCOL[k % PCOL.length]}" title="${me ? "Tu campo" : `Ver el campo de ${esc(nameOf(id))}`}">
      <i class="ppc"></i><span class="ppn">${esc(nameOf(id))}${me ? "<small>Tú</small>" : ""}</span>${markHtml(id)}${poison ? `<span class="ppx" title="Veneno">☠${poison}</span>` : ""}${id === act ? '<span class="ppt" title="Es su turno"></span>' : ""}<b class="ppl${typeof life === "number" && life <= 0 ? " bad" : ""}">${life}</b></button>`;
  }).join("");
  $("#ppanel").classList.toggle("fold", !ppOpen);
  $("#ppFold").textContent = ppOpen ? "«" : "»";
  $("#ppFold").setAttribute("aria-expanded", String(ppOpen));
  $("#ppFold").title = ppOpen ? "Ocultar la lista de jugadores" : "Ver la lista de jugadores";
}
// Tus vidas: en el móvil en horizontal van en la barra de arriba; si no, en tu panel.
function placeLife() {
  const home = phone() ? $("#barLife") : $("#mySeat"), box = $("#lifeBox");
  if (box.parentElement !== home) home.append(box);
}
// Móvil: tocar una carta la enseña en grande a la derecha (como el zoom del ratón); el siguiente toque la quita.
function peek(el) {
  const c = el.dataset.zoom && SF.cached(el.dataset.zoom), src = el.dataset.zu || (c && c.img);
  if (!src) return;
  const z = $("#pzoom"); z.querySelector("img").src = src; z.classList.remove("left"); z.classList.add("peek"); z.hidden = false;
}
// Fondo de cada panel: el arte del comandante (por defecto) o un tapete. Se guarda en el navegador
// y va en la mesa pública, para que los demás vean el tuyo.
const MATS = [["arte", "Arte del comandante"], ["bosque", "Bosque"], ["mar", "Mar"], ["lava", "Lava"], ["noche", "Noche"], ["arena", "Arena"], ["liso", "Liso"]];
const MAT_KEY = "forja-tapete";
function myMat() { const m = store.get(MAT_KEY); return MATS.some(x => x[0] === m) ? m : "arte"; }
function matClass(m) { return m && m !== "arte" && MATS.some(x => x[0] === m) ? " mat mat-" + m : ""; }
function renderMatPick() {
  const cur = myMat();
  $("#bgPick").innerHTML = MATS.map(([k, label]) => `<button type="button" class="tdbg${matClass(k)}${k === "arte" ? " art" : ""}" role="radio" aria-checked="${k === cur}" data-mat="${k}" title="${label}"${k === "arte" && myArt() ? ` style="background-image:url('${esc(myArt())}')"` : ""}><span>${label}</span></button>`).join("");
}
// Arte del comandante para el fondo de cada panel (como un tapete).
const artOf = name => { const c = name && SF.cached(name); return (c && c.art) || ""; };
const bgStyle = url => url ? ` style="background-image:url('${esc(url)}')"` : "";
// Posición de cada panel en la rejilla: los rivales arriba y tú abajo a la izquierda (como en una mesa de cuatro).
const seatOrder = k => (k < 2 ? k : k + 2);
// Fuerza/resistencia en la carta (abajo a la derecha). En las mías, clic: +1; clic derecho: −1.
// Verde si está por encima de lo impreso; rojo si está por debajo.
function ptHtml(s, own) {
  if (!s || !s.isCr) return "";
  const cls = (v, base) => (v > base ? " hi" : v < base ? " lo" : "");
  const box = (k, v, base, what) => `<b class="ptv${cls(v, base)}"${own ? ` data-pt="${k}" title="${what}: clic +1, clic derecho −1"` : ` title="${what}"`}>${v}</b>`;
  return `<span class="ptb">${box("p", s.pow, s.base[0], "Fuerza")}${box("t", s.tou, s.base[1], "Resistencia")}</span>`;
}
// Contadores de habilidad que se le han puesto (a la izquierda, en columna).
// (en azul, las que dan sus equipos y auras)
const kwxHtml = s => { const kx = (s && s.kx || []).filter(k => KW_AB[k]), gk = (s && s.gk || []).filter(k => KW_AB[k] && !kx.includes(k));
  return kx.length || gk.length ? `<span class="kwx">${kx.map(k => `<i title="Contador de ${KW_ES[k]}">${KW_AB[k]}</i>`).join("")}${gk.map(k => `<i class="g" title="${KW_ES[k]} (por un equipo o aura)">${KW_AB[k]}</i>`).join("")}</span>` : ""; };
// Equipos y auras se dibujan detrás de su criatura, asomando por debajo (cada uno un poco más abajo).
// → [{ b, x, y, k (0 = no va anexada; 1, 2… su puesto), n (cuántas lleva esta carta) }] en orden de dibujo.
function attLayout(list, hostOf) {
  const byI = new Map(list.map(b => [b.i, b])), cnt = {};
  const isAtt = b => { const h = hostOf(b); return !!h && h !== b.i && byI.has(h) && !hostOf(byI.get(h)); };
  const att = list.filter(isAtt).map(b => { const h = byI.get(hostOf(b)); cnt[h.i] = (cnt[h.i] || 0) + 1; return { b, x: h.x, y: h.y, k: cnt[h.i], n: 0 }; });
  att.sort((p, q) => q.k - p.k); // las más bajas primero: así cada una asoma por debajo de la anterior
  return [...att, ...list.filter(b => !isAtt(b)).map(b => ({ b, x: b.x, y: b.y, k: 0, n: cnt[b.i] || 0 }))];
}
const attStyle = L => `left:${L.x * 100}%;top:${L.y * 100}%${L.k ? `;--k:${L.k}` : ""}`;
// Carta de otro jugador que controla quien la tiene en su campo: «de Ana» (o «tuya»).
const ctlChip = own => own && typeof own === "string" ? `<span class="ctl" title="${own === ME.id ? "Es tuya: le diste el control" : `Es de ${esc(nameOf(own))}: te dio el control`}">${own === ME.id ? "tuya" : `de ${esc(nameOf(own))}`}</span>` : "";
const attChip = n => n ? `<span class="attn" title="${n} ${n === 1 ? "equipo o aura" : "equipos o auras"}">⛓${n > 1 ? n : ""}</span>` : "";
// Etiquetas de una carta (texto corto con color), abajo a la izquierda. Las ven todos.
const LBL_COLS = [["w", "#f4f1ea", "Blanco"], ["u", "#5b9cf0", "Azul"], ["b", "#3d3540", "Negro"], ["r", "#e2574c", "Rojo"], ["g", "#46c07a", "Verde"], ["s", "#9aa0a6", "Gris"], ["y", "#f2c230", "Amarillo"]];
const lblCol = k => (LBL_COLS.find(x => x[0] === k) || LBL_COLS[5]);
const lblHtml = lb => Array.isArray(lb) && lb.length ? `<span class="lbls">${lb.slice(0, 4).map(l => `<i class="lb-${lblCol(l && l.c)[0]}" title="${esc(l && l.t)}">${esc(String((l && l.t) || "").slice(0, 20))}</i>`).join("")}</span>` : "";
const cardOnBoard = (L, owner) => { const b = L.b, s = pubStats(b);
  return `<div class="pc${b.t ? " tap" : ""}${b.f ? " down" : ""}${L.k ? " att" : ""}" data-oid="${esc(owner)}" data-oi="${esc(b.i)}" style="${attStyle(L)}"${zoomAttr(b.n, b.u)}>${attChip(L.n)}${ctlChip(b.o)}${b.f ? "" : cardImg(b.n, b.u || (typeof b.s === "string" && /^https:\/\/cards\.scryfall\.io\//.test(b.s) ? b.s : null))}${b.c ? `<span class="badge">${b.c > 0 ? "+" : ""}${b.c}</span>` : ""}${kwxHtml(s)}${lblHtml(b.lb)}${ptHtml(s, false)}</div>`; };
function renderOpps(ids) {
  $("#opps").innerHTML = ids.map((id, k) => {
    const p = pubs.get(id), on = people.some(x => x.id === id), order = `order:${seatOrder(k)}`;
    const acts = on ? "" : offActs(id);
    if (!p) return `<section class="seat${on ? "" : " off"}${isDead(id) ? " dead" : ""}" data-seat="${esc(id)}" style="${order}"><span class="sname">${esc(nameOf(id))}</span>${acts || `<p class="muted bfmsg">${on ? "Preparando su mesa…" : "Desconectado"}</p>`}</section>`;
    const myDmg = (p.cmdDmg || {})[ME.id] || 0;
    const tags = (isDead(id) ? `<span class="tag bad">Eliminado</span>` : p.ready ? "" : '<span class="tag">Mulligan…</span>') + (on ? "" : '<span class="tag bad">Desconectado</span>');
    const n = Math.min(p.hand, 12), mid = (n - 1) / 2;
    const backs = [...Array(n)].map((_, j) => { const off = j - mid; return `<div class="hc ob" style="--r:${(off * 3).toFixed(1)}deg;--dy:${(off * off * 0.5).toFixed(1)}px;z-index:${j + 1}"><div class="pc back"></div></div>`; }).join("");
    const tile = (z, label) => { const last = p[z][p[z].length - 1];
      return `<div class="zone" data-ozone="${z}" data-oid="${esc(id)}" title="Ver ${z === "gy" ? "su cementerio" : "su exilio"}"><span class="zpill">${label} <b>${p[z].length}</b> <span class="zcar">▾</span></span><div class="ztile">${last ? `<div class="pc"${zoomAttr(last)}>${cardImg(last)}</div>` : ""}</div></div>`; };
    return `<section class="seat${activeId() === id ? " active" : ""}${on ? "" : " off"}${isDead(id) ? " dead" : ""}" data-seat="${esc(id)}"${isDead(id) ? "" : ' data-drop="give"'} style="${order}">
      <div class="seatbg${matClass(p.mat)}"${matClass(p.mat) ? "" : bgStyle(p.art || artOf(p.cz[0] && p.cz[0].n))}></div>${acts}
      <div class="obf">${attLayout(p.bf, b => b.a).map(L => cardOnBoard(L, id)).join("")}</div>
      <div class="life olife"><span class="lnum${p.life <= 0 ? " bad" : ""}" title="Vidas">${p.life}</span>
        ${p.poison ? `<span class="ltag" title="Veneno">☠ ${p.poison}</span>` : ""}${myDmg ? `<span class="ltag" title="Daño que le ha hecho tu comandante">⚔ ${myDmg}</span>` : ""}</div>
      <span class="sname">${esc(p.name)} ${markHtml(id)}${tags}</span>
      <div class="seatbottom">
        <div class="phand ohandf" style="--n:${Math.max(n, 1)}" title="${p.hand} ${p.hand === 1 ? "carta" : "cartas"} en la mano">${backs}<span class="zpill hpill">✋ <b>${p.hand}</b></span></div>
        <div class="ztiles">
          <div class="zone${p.top ? " toprev" : ""}" title="${p.top ? `Juega con la de arriba revelada: ${esc(p.top.n)}` : "Biblioteca"}">${p.top ? '<span class="trcancel ro">👁 Revelada</span>' : ""}<span class="zpill">BIB <b>${p.lib}</b></span><div class="ztile">${!p.lib ? "" : p.top && typeof p.top.n === "string" ? `<div class="pc"${zoomAttr(p.top.n, p.top.u)}>${cardImg(p.top.n, p.top.u || (typeof p.top.s === "string" && /^https:\/\/cards\.scryfall\.io\//.test(p.top.s) ? p.top.s : null))}</div>` : '<div class="pc back"></div>'}</div></div>
          ${tile("gy", "CEM")}${tile("ex", "EXILIO")}
          <div class="zone" title="Zona de mando"><span class="zpill">CMD</span><div class="ztile czt">${p.cz.map(c => `<div class="pc"${zoomAttr(c.n)}>${cardImg(c.n)}${c.tax ? `<span class="badge">+${c.tax}</span>` : ""}</div>`).join("")}</div></div>
        </div>
      </div></section>`;
  }).join("");
}
// Rival desconectado: el anfitrión puede saltar su turno o darlo por eliminado para que la partida no se quede parada.
function offActs(id) {
  if (!amHost() || isDead(id)) return "";
  const active = activeId() === id;
  return `<div class="offacts"><p class="small">Se ha desconectado${active ? " en su turno" : ""}.</p><div class="row">
    ${active ? `<button class="btn sm primary" data-skip="${esc(id)}">Saltar su turno</button>` : ""}
    <button class="btn sm" data-out="${esc(id)}" title="Si vuelve, puede reincorporarse">Darlo por eliminado</button></div></div>`;
}
let lifeOpen = false;
function myArt() {
  if (!G) return "";
  const i = Object.keys(G.cards).find(k => G.cards[k].cmd);
  return i ? artOf(G.cards[i].n) : "";
}
function renderMine() {
  const seat = $("#mySeat");
  seat.hidden = !G;
  if (!G) { $("#bf").innerHTML = ""; $("#hand").innerHTML = ""; $("#zones").innerHTML = ""; $("#lifeBox").innerHTML = ""; $("#cmdz").innerHTML = ""; return; }
  seat.classList.toggle("active", activeId() === ME.id);
  seat.dataset.seat = ME.id;
  seat.classList.toggle("dead", !!G.dead);
  const ids = (R.order || []).filter(id => id !== ME.id);
  seat.style.order = String(Math.min(2, ids.length));
  const art = myArt(), mat = myMat(); $("#myBg").className = "seatbg" + matClass(mat); $("#myBg").style.backgroundImage = art && mat === "arte" ? `url('${art}')` : "";
  $("#mySeatName").innerHTML = `${esc(ME.name || "Tú")} <span class="tag">Tú</span>${markHtml(ME.id)}${G.dead ? ' <span class="tag bad">Eliminado</span>' : ""}`;
  $("#bf").innerHTML = attLayout(G.bf, b => b.at).map(L => {
    const b = L.b, c = G.cards[b.i], u = faceU(c, b);
    return `<div class="pc own${b.t ? " tap" : ""}${b.f ? " down" : ""}${L.k ? " att" : ""}" data-i="${b.i}" data-z="bf" style="${attStyle(L)}"${zoomAttr(c.n, u)}>${attChip(L.n)}${b.f ? "" : cardImg(c.n, u)}${b.c ? `<span class="badge">${b.c > 0 ? "+" : ""}${b.c}</span>` : ""}${c.tok ? '<span class="tokb">Ficha</span>' : ""}${ctlChip(c.own)}${kwxHtml(ownStats(b.i))}${lblHtml(b.lb)}${ptHtml(ownStats(b.i), true)}</div>`;
  }).join("") || '<p class="muted bfmsg">Tu campo de batalla: arrastra aquí las cartas de tu mano.</p>';
  // Mano en abanico: cada carta un poco girada y más baja cuanto más lejos del centro, con su coste encima.
  const n = G.hand.length, mid = (n - 1) / 2, step = Math.min(4, 36 / Math.max(n, 1));
  $("#hand").innerHTML = G.hand.map((i, k) => {
    const c = G.cards[i], off = k - mid;
    return `<div class="hc" style="--r:${(off * step).toFixed(2)}deg;--dy:${(off * off * step * 0.2).toFixed(1)}px;z-index:${k + 1}">${costBadge(c.n)}<div class="pc own" data-i="${i}" data-z="hand"${zoomAttr(c.n, c.u)}>${cardImg(c.n, c.u)}</div></div>`;
  }).join("") + `<button type="button" class="zpill hpill" title="Ver tu mano en grande, por tipo o por valor de maná">MANO <b>${n}</b></button>`;
  $("#hand").style.setProperty("--n", Math.max(n, 1));
  const top = z => G[z].length ? G[z][G[z].length - 1] : null, gt = top("gy"), et = top("ex");
  const pill = (z, label, count, title) => `<button class="zpill" data-zmenu="${z}" title="${title}">${label}${count != null ? ` <b>${count}</b>` : ""} <span class="zcar">▾</span></button>`;
  const topCard = (i, z) => i ? `<div class="pc own" data-i="${i}" data-z="${z}"${zoomAttr(G.cards[i].n)}>${cardImg(G.cards[i].n)}</div>` : "";
  $("#zones").innerHTML = `
    <div class="zone${G.topRev ? " toprev" : ""}" data-drop="lib" data-zone="lib" title="${G.topRev ? "La de arriba está revelada: arrástrala al campo para jugarla · " : ""}Pulsa para robar · clic derecho: más opciones">${G.topRev ? '<button type="button" class="trcancel" data-toprev-off title="Dejar de jugar con la de arriba revelada">👁 Revelada · Cancelar</button>' : ""}${pill("lib", "BIB", G.lib.length, "Biblioteca: robar, barajar, buscar…")}<div class="ztile">${!G.lib.length ? "" : G.topRev ? `<div class="pc own" data-i="${G.lib[0]}" data-z="lib"${zoomAttr(G.cards[G.lib[0]].n, G.cards[G.lib[0]].u)}>${cardImg(G.cards[G.lib[0]].n, G.cards[G.lib[0]].u)}</div>` : `<div class="pc back" data-i="${G.lib[0]}" data-z="lib"></div>`}</div></div>
    <div class="zone" data-drop="gy" data-zone="gy" title="Pulsa para verlo">${pill("gy", "CEM", G.gy.length, "Ver tu cementerio")}<div class="ztile">${topCard(gt, "gy")}</div></div>
    <div class="zone" data-drop="ex" data-zone="ex" title="Pulsa para verlo">${pill("ex", "EXILIO", G.ex.length, "Ver tu exilio")}<div class="ztile">${topCard(et, "ex")}</div></div>`;
  const tax = G.cz.reduce((a, i) => a + (G.tax[i] || 0), 0);
  $("#cmdz").innerHTML = `${pill("cz", "CMD", null, "Zona de mando: lanzar tu comandante")}<div class="ztile czt">${G.cz.map(i => `<div class="pc own" data-i="${i}" data-z="cz"${zoomAttr(G.cards[i].n)} title="Doble clic para lanzarlo">${cardImg(G.cards[i].n)}${G.tax[i] ? `<span class="badge">+${G.tax[i] * 2}</span>` : ""}</div>`).join("")}</div>`;
  $("#cmdz").title = tax ? "Impuesto de comandante acumulado" : "";
  // Vidas arriba a la izquierda; la flecha despliega veneno y daño de comandante.
  const extra = G.poison || Object.values(G.cmdDmg).some(Boolean);
  $("#lifeBox").innerHTML = `
    <div class="lrow"><button class="lbtn" data-life="-1" aria-label="Quitar una vida">−</button><span class="lnum${G.life <= 0 ? " bad" : ""}">${G.life}</span><button class="lbtn" data-life="1" aria-label="Sumar una vida">+</button>
      <button class="lbtn lmore${extra ? " on" : ""}" data-lmore title="Veneno y daño de comandante" aria-expanded="${lifeOpen}">${lifeOpen ? "▴" : "▾"}</button></div>
    <div class="ldetail"${lifeOpen ? "" : " hidden"}>
      <div class="lsub"><span>☠ Veneno</span><button class="linkbtn" data-poison="-1">−</button><b class="${G.poison >= 10 ? "bad" : ""}">${G.poison}</b><button class="linkbtn" data-poison="1">+</button></div>
      ${ids.map(id => { const d = G.cmdDmg[id] || 0; return `<div class="lsub" title="Daño que te ha hecho el comandante de ${esc(nameOf(id))}"><span>⚔ ${esc(nameOf(id))}</span><button class="linkbtn" data-cdmg="${esc(id)}" data-d="-1">−</button><b class="${d >= 21 ? "bad" : ""}">${d}</b><button class="linkbtn" data-cdmg="${esc(id)}" data-d="1">+</button></div>`; }).join("")}
    </div>`;
}

/* ===================== interacción con la mesa ===================== */
function bindTable() {
  bindMull(); bindHand(); bindPtDlg(); bindLblDlg(); bindStack(); bindPcDlg();
  setInterval(flushOut, 2500); // cartas pasadas a otro jugador que aún no han llegado: se reenvían
  // Menú ☰ de la partida (panel a la derecha). Se cierra al elegir algo, al tocar fuera o con Esc.
  const drawer = $("#tdrawer");
  const openDrawer = on => { drawer.hidden = !on; $("#menuBtn").setAttribute("aria-expanded", String(on)); if (on) { renderMatPick(); renderSound(); } };
  $("#menuBtn").addEventListener("click", () => openDrawer(drawer.hidden));
  $("#tdClose").addEventListener("click", () => openDrawer(false));
  drawer.addEventListener("click", e => {
    const m = e.target.closest("[data-mat]");
    if (m) { store.set(MAT_KEY, m.dataset.mat); renderMatPick(); renderMine(); sendPub(true); return; }
    if (e.target.closest("#sndBtn")) { store.set(SND_KEY, turnSoundOn() ? "0" : "1"); renderSound(); turnChime(); return; } // al activarlo, suena para probarlo
    if (e.target.closest(".tdi, .tdq")) openDrawer(false);
  });
  ["pointerup", "keydown"].forEach(t => document.addEventListener(t, wakeAudio, true));
  $("#qUndo").addEventListener("click", undo);
  $("#logTabs").addEventListener("click", e => { const b = e.target.closest("[data-lt]"); if (b) { logTab = b.dataset.lt; renderLog(); if (logTab === "chat" && !touchUI()) $("#chatIn").focus(); } });
  $("#qLog").addEventListener("click", () => $("#logToggle").click());
  // El registro: en escritorio se ve al lado y «nolog» lo oculta; en el móvil es al revés (se abre encima).
  $("#logClose").addEventListener("click", () => $("#tgrid").classList.toggle("nolog", !touchUI()));
  // Lista de jugadores (móvil en horizontal)
  $("#ppList").addEventListener("click", e => {
    const r = e.target.closest("[data-pp]"); if (!r) return;
    focusId = r.dataset.pp === ME.id ? null : r.dataset.pp; hideZoom(); applyFocus();
  });
  $("#ppFold").addEventListener("click", () => { ppOpen = !ppOpen; renderPlayers(); });
  phoneMQ().addEventListener("change", () => { hideZoom(); closeSheet(); render(); });
  // El siguiente toque quita la carta enseñada en grande.
  document.addEventListener("pointerdown", e => { if (!$("#pzoom").hidden && $("#pzoom").classList.contains("peek") && !e.target.closest("#pzoom")) hideZoom(); }, true);
  document.addEventListener("pointerdown", e => { if (!drawer.hidden && !e.target.closest("#tdrawer, #menuBtn")) openDrawer(false); });
  addEventListener("keydown", e => { if (e.key === "Escape" && !drawer.hidden) openDrawer(false); });
  $("#arrangeBtn").addEventListener("click", arrangeField);
  mobMQ().addEventListener("change", () => applyFocus());
  // Tocar una miniatura de la barra (móvil): ese panel pasa a ser el grande. Se coge antes que nada,
  // para que el toque no abra menús ni mueva cartas del panel pequeño.
  const pickMini = e => {
    const m = touchUI() && e.target.closest("#seats.mob .seat.mini"); if (!m) return;
    e.preventDefault(); e.stopPropagation();
    if (e.type !== "click") return;
    focusId = m.id === "mySeat" ? null : m.dataset.seat; hideZoom(); applyFocus();
  };
  ["click", "contextmenu", "dblclick"].forEach(t => $("#seats").addEventListener(t, pickMini, true));
  $("#passTurn").addEventListener("click", () => {
    if (activeId() !== ME.id) return;
    passTurn();
  });
  $("#untapAll").addEventListener("click", () => { G.bf.forEach(b => b.t = false); addLog("endereza sus permanentes"); changed(); });
  $("#diceBtn").addEventListener("click", e => menu(e, [
    ["Tirar un d6", () => addLog(`tira un d6: ${1 + Math.floor(Math.random() * 6)}`)],
    ["Tirar un d20", () => addLog(`tira un d20: ${1 + Math.floor(Math.random() * 20)}`)],
    ["Lanzar una moneda", () => addLog(`lanza una moneda: ${Math.random() < 0.5 ? "cara" : "cruz"}`)],
  ]));
  $("#tokenBtn").addEventListener("click", async () => {
    $("#tokenDlg").showModal(); $("#tokenQ").focus();
    // Antes de buscar, las fichas que crean las cartas de tu mazo (según Scryfall).
    if ($("#tokenQ").value.trim() || !G) return;
    $("#tokenGrid").innerHTML = '<p class="muted small">Buscando las fichas de tu mazo…</p>';
    const mine = await SF.tokensOf(Object.values(G.cards).filter(c => !c.tok).map(c => SF.cached(c.n)).filter(Boolean)).catch(() => []);
    if ($("#tokenQ").value.trim()) return; // mientras tanto ha buscado otra
    $("#tokenGrid").innerHTML = mine.length
      ? `<p class="muted small" style="grid-column:1/-1;margin:0">Fichas de tu mazo (o busca otra arriba):</p>` + mine.map(x => (tokCards.set(x.t.img || x.t.small, x.t), x)).map(x => `<button class="pvcard" data-tok="${esc(x.t.name)}" data-tu="${esc(x.t.img || x.t.small)}" title="La crean: ${esc(x.by.join(", "))}"><img src="${esc(x.t.small)}" alt="${esc(x.t.name)}"><span>${esc(x.t.name)}</span></button>`).join("")
      : '<p class="muted small">Ninguna carta de tu mazo crea fichas. Busca una arriba (en inglés).</p>';
  });
  $("#tokenForm").addEventListener("submit", async e => {
    e.preventDefault(); const q = $("#tokenQ").value.trim(); if (!q) return;
    $("#tokenGrid").innerHTML = '<p class="muted small">Buscando…</p>';
    const nq = SF.norm(q), rank = c => (SF.norm(c.name) === nq ? 0 : SF.norm(c.name).startsWith(nq) ? 1 : c.name.includes(" // ") ? 3 : 2);
    const list = (await SF.search(`t:token ${q}`, { order: "name", pages: 1 }).catch(() => [])).sort((x, y) => rank(x) - rank(y));
    list.slice(0, 40).forEach(c => tokCards.set(c.img || c.small, c));
    $("#tokenGrid").innerHTML = list.slice(0, 40).map(c => `<button class="pvcard" data-tok="${esc(c.name)}" data-tu="${esc(c.img || c.small)}"><img src="${esc(c.small)}" alt="${esc(c.name)}"><span>${esc(c.name)}</span></button>`).join("") || '<p class="muted small">No hay fichas con ese nombre (escríbelo en inglés).</p>';
  });
  $("#tokenGrid").addEventListener("click", e => {
    const b = e.target.closest("[data-tok]"); if (!b || !G) return;
    createToken(b.dataset.tok, b.dataset.tu); $("#tokenDlg").close();
  });
  document.querySelectorAll("dialog [data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
  $("#logToggle").addEventListener("click", () => $("#tgrid").classList.toggle("nolog"));
  $("#concede").addEventListener("click", concede);
  $("#undoBtn").addEventListener("click", undo);
  $("#attackBtn").addEventListener("click", e => {
    if (!canAttack()) return;
    const ts = attackTargets();
    menu(e, [...ts.map(t => [`Todas mis criaturas enderezadas → ${t.label}`, () => attackAll(t)]), null,
      ["Una a una: ratón sobre la criatura y tecla K", () => {}]]);
  });
  $("#askJoin").addEventListener("click", () => { renderDeckPick(); $("#joinDlg").showModal(); });
  $("#joinSend").addEventListener("click", sendJoinReq);
  $("#reqBox").addEventListener("click", e => { const b = e.target.closest("[data-req]"); if (b) answerReq(b.dataset.req, b.dataset.ok === "1"); });
  $("#leaveGame").addEventListener("click", () => {
    if (G && !confirm("¿Salir de la partida? Si vuelves a entrar con el mismo código, recuperas tu mesa.")) return;
    leaveRoom();
  });
  $("#chatForm").addEventListener("submit", e => { e.preventDefault(); const t = $("#chatIn").value.trim(); if (t) addLog(t, true); $("#chatIn").value = ""; });

  $("#lifeBox").addEventListener("click", e => {
    if (!G) return;
    if (e.target.closest("[data-lmore]")) { lifeOpen = !lifeOpen; renderMine(); return; }
    const l = e.target.closest("[data-life]"), p = e.target.closest("[data-poison]"), cd = e.target.closest("[data-cdmg]");
    if (l) { G.life += +l.dataset.life; lastAct = `cambia sus vidas a ${G.life}`; lifeLog(); checkDeath(); changed(); }
    if (p) { G.poison = Math.max(0, G.poison + +p.dataset.poison); addLog(`tiene ${G.poison} contadores de veneno`); checkDeath(); changed(); }
    if (cd) {
      const id = cd.dataset.cdmg, d = +cd.dataset.d, now = Math.max(0, (G.cmdDmg[id] || 0) + d);
      if (now !== (G.cmdDmg[id] || 0)) { G.cmdDmg[id] = now; G.life -= d; addLog(`recibe daño de comandante de ${nameOf(id)}: ${now} en total (vidas ${G.life})`); checkDeath(); changed(); }
    }
  });

  // Ver cementerio/exilio de un rival.
  $("#opps").addEventListener("click", e => {
    const oc = phone() && !justDragged && e.target.closest(".pc[data-oi]");
    if (oc) { peek(oc); return; }
    const sk = e.target.closest("[data-skip]"), out = e.target.closest("[data-out]");
    if (sk) { skipTurn(sk.dataset.skip); return; }
    if (out) { markOut(out.dataset.out); return; }
    const b = e.target.closest("[data-ozone]"); if (!b) return;
    const p = pubs.get(b.dataset.oid); if (!p) return;
    viewer(`${b.dataset.ozone === "gy" ? "Cementerio" : "Exilio"} de ${p.name}`, [...p[b.dataset.ozone]].reverse().map(n => ({ n })), null);
  });

  // Zonas: clic en la biblioteca roba; en cementerio/exilio abre el visor.
  // Etiquetas de las zonas (BIB, CEM, EXILIO, CMD): abren su menú.
  document.addEventListener("click", e => {
    const p = e.target.closest("[data-zmenu]"); if (!p || !G) return;
    e.preventDefault(); e.stopPropagation();
    const z = p.dataset.zmenu;
    if (z === "lib") libMenu(e);
    else if (z === "gy" || z === "ex") openZone(z);
    else if (z === "cz") menu(e, G.cz.length ? G.cz.map(i => [`Lanzar ${G.cards[i].n}${G.tax[i] ? ` (impuesto +${G.tax[i] * 2})` : ""}`, () => move(i, "bf")]) : [["Tu comandante está en el campo", () => {}]]);
  }, true);
  $("#zones").addEventListener("click", e => {
    if (!G || e.defaultPrevented || justDragged) return; // tras una pulsación larga no roba
    if (e.target.closest("[data-toprev-off]")) { setTopRev(false); return; } // «Cancelar» la de arriba revelada
    const z = e.target.closest("[data-zone]"); if (!z) return;
    if (z.dataset.zone === "lib") draw(1);
    else if (z.dataset.zone === "gy" || z.dataset.zone === "ex") openZone(z.dataset.zone);
  });

  // Clic en una carta del campo: girar/enderezar.
  $("#bf").addEventListener("click", e => {
    if (justDragged) return;
    // Clic en el cuadro de fuerza o de resistencia: +1 (no gira la carta).
    const pt = e.target.closest("[data-pt]");
    if (pt && G) { const el = pt.closest(".pc[data-i]"); if (el) bumpPT(el.dataset.i, pt.dataset.pt, 1); return; }
    const el = e.target.closest(".pc[data-i]"); if (!el || !G) return;
    const b = G.bf.find(x => x.i === el.dataset.i); if (!b) return;
    // Móvil en horizontal: tocar la enseña en grande; para girarla, mantenla pulsada (o el menú de la carta).
    if (phone()) { if (!b.f) peek(el); return; }
    b.t = !b.t; addLog(`${b.t ? "gira" : "endereza"} ${b.f ? "una carta boca abajo" : G.cards[b.i].n}`); changed();
  });
  // Móvil: tocar una carta de la mano abre su ficha (en grande, con «Al campo» y lo demás).
  $("#hand").addEventListener("click", e => {
    // «MANO n»: tu mano a pantalla completa.
    if (e.target.closest(".hpill")) { if (G && G.hand.length) openHand(); return; }
    if (!touchUI() || !G || justDragged) return;
    const el = e.target.closest(".pc[data-i]"); if (el) ownSheet(el.dataset.i);
  });
  $("#hand").addEventListener("dblclick", e => { const el = e.target.closest(".pc[data-i]"); if (el && G) move(el.dataset.i, "bf"); });
  $("#cmdz").addEventListener("dblclick", e => { const el = e.target.closest('.pc[data-z="cz"]'); if (el && G) move(el.dataset.i, "bf"); });

  // Menú contextual (clic derecho o pulsación larga).
  document.addEventListener("contextmenu", e => {
    if ($("#tableView").hidden) return;
    if (Date.now() - lpAt < 1500) { e.preventDefault(); return; }
    // Clic derecho en el cuadro de fuerza o de resistencia de una carta mía: −1.
    const pt = e.target.closest("#bf [data-pt]");
    if (pt && G) { e.preventDefault(); const el = pt.closest(".pc[data-i]"); if (el) bumpPT(el.dataset.i, pt.dataset.pt, -1); return; }
    // Cartas y paneles de los demás: señalar (también para quien solo mira).
    const oc = e.target.closest("#opps .pc[data-oi]"), os = e.target.closest("#opps [data-seat]");
    if (oc && touchUI()) { e.preventDefault(); oppSheet(oc); return; }
    if (oc) { e.preventDefault(); menu(e, [["Señalar esta carta", () => ping(oc.dataset.oid, oc.dataset.oi), "S"], [`Señalar a ${nameOf(oc.dataset.oid)}`, () => ping(oc.dataset.oid)]]); return; }
    if (os && !e.target.closest("[data-ozone], button")) { e.preventDefault(); menu(e, [[`Señalar a ${nameOf(os.dataset.seat)}`, () => ping(os.dataset.seat)]]); return; }
    if (!G) return;
    const el = e.target.closest(".pc[data-i]"), z = e.target.closest("[data-zone]");
    if (el && el.dataset.i && el.dataset.z !== "lib") { e.preventDefault(); if (touchUI()) ownSheet(el.dataset.i); else cardMenu(e, el.dataset.i); return; }
    if (z && z.dataset.zone === "lib") { e.preventDefault(); libMenu(e); return; }
    if (z && (z.dataset.zone === "gy" || z.dataset.zone === "ex")) { e.preventDefault(); openZone(z.dataset.zone); }
  });
  // (el clic que llega al soltar una pulsación larga no cierra el menú que acaba de abrir)
  document.addEventListener("click", e => { if (!e.target.closest("#cmenu") && Date.now() - lpAt > 600) hideMenu(); });
  addEventListener("keydown", e => { if (e.key === "Escape") { hideMenu(); closeSheet(); } });
  addEventListener("keydown", onKey);
  $("#keysBtn").addEventListener("click", () => $("#keysDlg").showModal());
  // La carta que tienes debajo del ratón (para los atajos de teclado).
  document.addEventListener("pointerover", e => { const el = e.target.closest(".pc.own[data-i]"); if (el) hoverI = el.dataset.i; const oc = e.target.closest("#opps .pc[data-oi]"); if (oc) hoverO = { o: oc.dataset.oid, i: oc.dataset.oi }; });
  document.addEventListener("pointerout", e => {
    const el = e.target.closest(".pc.own[data-i]"); if (el && (!e.relatedTarget || !el.contains(e.relatedTarget))) hoverI = null;
    const oc = e.target.closest("#opps .pc[data-oi]"); if (oc && (!e.relatedTarget || !oc.contains(e.relatedTarget))) hoverO = null;
  });

  bindDrag(); bindZoom(); bindLongPress();
}
/* ===================== atajos de teclado ===================== */
let hoverI = null, hoverO = null; // carta mía / de otro jugador bajo el ratón
const keyName = e => (e.key === "Delete" || e.key === "Backspace" ? "Supr" : e.key === "=" || e.key === "+" ? "+" : e.key === "-" || e.key === "_" ? "-" : e.key.length === 1 ? e.key.toUpperCase() : e.key);
// Atajos sin carta: con el ratón en cualquier sitio de la mesa.
const TABLE_KEYS = {
  R: () => draw(1),
  B: () => { noUndo(); shuffle(G.lib); addLog("baraja su biblioteca"); changed(); },
  V: () => { noUndo(); addLog("busca en su biblioteca"); openZone("lib"); }, // ver / buscar en la biblioteca (al cerrar se baraja)
  E: () => $("#untapAll").click(),
  P: () => { if (activeId() === ME.id) $("#passTurn").click(); },
  " ": () => { if (activeId() === ME.id) $("#passTurn").click(); },
  F: () => $("#tokenBtn").click(),
  D: () => addLog(`tira un d6: ${1 + Math.floor(Math.random() * 6)}`),
  L: () => $("#logToggle").click(),
  O: () => arrangeField(),
  "?": () => $("#keysDlg").showModal(),
};
function onKey(e) {
  if ($("#tableView").hidden || !G) return;
  // Ctrl+Z (o Cmd+Z): deshacer, salvo mientras escribes.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target.closest && e.target.closest("input, textarea, [contenteditable]")) && !document.querySelector("dialog[open]")) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
  if (document.querySelector("dialog[open]") || !$("#mull").hidden || !$("#endBox").hidden) return;
  const k = keyName(e);
  if (e.repeat && k === " ") { e.preventDefault(); return; } // mantener pulsado no pasa varios turnos
  if (k === " " && e.target.closest && e.target.closest("button")) e.target.blur();
  if (hoverI && G.cards[hoverI] && where(hoverI)) {
    const act = cardActs(hoverI).find(a => a && a.key === k);
    if (act) {
      e.preventDefault(); hideMenu();
      const i = hoverI;
      if (!["G", "+", "-", "N", "C", "T", "S", "K", "H"].includes(k)) hoverI = null; // la carta se va: el siguiente atajo no debe moverla otra vez
      act.run(i); return;
    }
  }
  if (k === "S" && hoverO) { e.preventDefault(); hideMenu(); ping(hoverO.o, hoverO.i); return; }
  const t = TABLE_KEYS[k];
  if (t) { e.preventDefault(); hideMenu(); t(); }
}
/* ===================== derrota y victoria ===================== */
// Pierdes con 0 vidas o menos, 10 contadores de veneno o 21 de daño de un mismo comandante.
// También cuenta como eliminado quien el anfitrión dio por eliminado al desconectarse (R.out).
const isDead = id => (R.out || []).includes(id) || (id === ME.id ? !!(G && G.dead) : !!(pubs.get(id) || {}).dead);
function deathReason() {
  if (G.life <= 0) return "sin vidas";
  if (G.poison >= 10) return "10 contadores de veneno";
  const id = Object.keys(G.cmdDmg).find(k => G.cmdDmg[k] >= 21);
  return id ? `21 de daño del comandante de ${nameOf(id)}` : "";
}
let endSeen = "", endKey = "";
function checkDeath() {
  if (!G || G.dead) return;
  const why = deathReason(); if (!why) return;
  G.dead = why; endSeen = "";
  addLog(`ha perdido la partida (${why})`);
  if (activeId() === ME.id) setTimeout(passTurn, 50); // si era su turno, pasa al siguiente
}
function revive() {
  if (!G || !G.dead) return;
  const wasOut = (R.out || []).includes(ME.id);
  G.dead = null; G.life = Math.max(G.life, 1); G.poison = Math.min(G.poison, 9);
  Object.keys(G.cmdDmg).forEach(k => { G.cmdDmg[k] = Math.min(G.cmdDmg[k], 20); });
  addLog(`vuelve a la partida${wasOut ? "" : " (había sido un error)"} con ${G.life} vidas`);
  changed();
  if (wasOut) { R = { ...R, v: R.v + 1, out: R.out.filter(x => x !== ME.id) }; net.send("room", { R }); onRoomState(); }
}
// Te rindes: quedas eliminado como si hubieras perdido (y puedes volver con «Ha sido un error»).
function concede() {
  if (!G || G.dead || !confirm("¿Rendirte? Quedas eliminado y la partida sigue sin ti.")) return;
  G.dead = "te has rendido"; endSeen = "";
  addLog("se rinde");
  changed();
  if (activeId() === ME.id) setTimeout(passTurn, 50);
}
// Siguiente turno: el del siguiente jugador que siga vivo.
function nextTurn() {
  const n = R.order.length; let t = R.turn + 1;
  for (let k = 0; k < n - 1 && isDead(R.order[t % n]); k++) t++;
  R = { ...R, v: R.v + 1, turn: t, turnNo: R.turnNo + 1 };
}
function passTurn() {
  nextTurn();
  addLog(`pasa el turno a ${nameOf(activeId())}`);
  net.send("room", { R }); onRoomState();
}
// El anfitrión pasa el turno de un jugador desconectado (si no, la partida se queda parada).
function skipTurn(id) {
  if (!amHost() || activeId() !== id || people.some(p => p.id === id)) return;
  const who = nameOf(id);
  nextTurn();
  addLog(`salta el turno de ${who} (desconectado) y se lo pasa a ${nameOf(activeId())}`);
  net.send("room", { R }); onRoomState();
}
/* ===================== entrar a mitad de partida ===================== */
const gameOver = () => { const o = R.order || []; return o.length > 1 && o.filter(id => !isDead(id)).length <= 1; };
const tableFull = () => (R.order || []).length >= ((room && room.max) || 4);
// Quien mira (sin mesa) puede pedir entrar mientras la partida siga y quede sitio.
const canAskJoin = () => !!(net && R.started && !G && !(R.order || []).includes(ME.id) && !gameOver() && !tableFull());
function sendJoinReq() {
  if (!canAskJoin() || !chosen) return;
  $("#joinDlg").close();
  if (amHost()) { addPlayer(ME.id, ME.name); return; } // el anfitrión que miraba se sienta sin pedir permiso
  myReq = Date.now();
  net.send("joinreq", { from: ME.id, name: ME.name || "Jugador", deck: chosen.name });
  addLog(`pide entrar en la partida con «${chosen.name}»`);
  // Si nadie responde (p. ej. el anfitrión recargó la página), se puede volver a pedir.
  clearTimeout(myReqTimer); myReqTimer = setTimeout(() => { myReq = null; render(); }, 30000);
  render();
}
// Sienta a un jugador nuevo: juega después del último de la ronda (el turno actual no cambia).
function addPlayer(id, name) {
  const n = R.order.length;
  R = { ...R, v: R.v + 1, turn: R.turn % n, order: [...R.order, id] };
  addLog(id === ME.id ? "se sienta en la partida" : `deja entrar a ${name} en la partida`);
  net.send("room", { R }); onRoomState();
}
function answerReq(id, ok) {
  const q = reqs.get(id); reqs.delete(id); renderReqs();
  if (!q || !amHost() || (R.order || []).includes(id)) return;
  if (ok && (tableFull() || gameOver())) { net.send("joinres", { to: id, ok: false, full: true }); return; }
  net.send("joinres", { to: id, ok });
  if (ok) addPlayer(id, q.name);
  else addLog(`no deja entrar a ${q.name}`);
}
function renderReqs() {
  const box = $("#reqBox");
  // Solo las de quien sigue conectado y aún no juega.
  for (const id of [...reqs.keys()]) if (!people.some(p => p.id === id) || (R.order || []).includes(id) || !amHost()) reqs.delete(id);
  const html = [...reqs].map(([id, q]) => `<div class="req"><p><b>${esc(q.name)}</b> quiere entrar en la partida${q.deck ? ` con «${esc(q.deck)}»` : ""}.</p>
      <div class="row"><button class="btn sm" data-req="${esc(id)}" data-ok="0">Rechazar</button><button class="btn sm primary" data-req="${esc(id)}" data-ok="1">Dejarle entrar</button></div></div>`).join("")
    + (reqNote ? `<div class="req"><p>${esc(reqNote)}</p></div>` : "");
  box.innerHTML = html; box.hidden = !html;
}
function renderJoin() {
  const b = $("#askJoin");
  b.hidden = !canAskJoin();
  b.disabled = !!myReq;
  b.textContent = myReq ? "Esperando al anfitrión…" : "Pedir entrar";
  renderReqs();
}
// El anfitrión da por eliminado a un jugador desconectado (si no vuelve, la partida puede terminar).
function markOut(id) {
  if (!amHost() || isDead(id) || people.some(p => p.id === id)) return;
  const who = nameOf(id);
  if (!confirm(`¿Dar por eliminado a ${who}? Si vuelve a entrar, podrá reincorporarse.`)) return;
  const wasActive = activeId() === id;
  R = { ...R, v: R.v + 1, out: [...(R.out || []), id] };
  if (wasActive) nextTurn();
  addLog(`da por eliminado a ${who} (desconectado)${wasActive ? ` y pasa el turno a ${nameOf(activeId())}` : ""}`);
  net.send("room", { R }); onRoomState();
}
// Cartel de «Has perdido» (solo para ti) o de «X gana la partida» (para todos).
function renderEnd() {
  const box = $("#endBox"), order = R.order || [];
  const alive = order.filter(id => !isDead(id));
  let key = "", html = "";
  if (order.length > 1 && alive.length === 1) {
    const w = alive[0];
    key = "win:" + w;
    html = `<div class="ebox win"><div class="etrophy">🏆</div><h2>${w === ME.id ? "¡Has ganado!" : `${esc(nameOf(w))} gana la partida`}</h2>
      <p class="muted">${w === ME.id ? "Eres el último en pie." : "Es el último jugador en pie."}</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-end="close">Ver la mesa</button>${G && G.dead ? '<button class="btn" data-end="revive">Ha sido un error: volver</button>' : ""}</div></div>`;
  } else if (G && G.dead) {
    key = "dead:" + G.dead;
    html = `<div class="ebox"><div class="etrophy">💀</div><h2>Has perdido</h2><p class="muted">${esc(G.dead[0].toUpperCase() + G.dead.slice(1))}. Puedes seguir mirando la partida.</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-end="close">Seguir mirando</button><button class="btn" data-end="revive">Ha sido un error: volver</button></div></div>`;
  }
  endKey = key;
  if (!key) { box.hidden = true; endSeen = ""; return; }
  if (endSeen === key) { box.hidden = true; return; }
  box.innerHTML = html; box.hidden = false;
}
$("#endBox").addEventListener("click", e => {
  const b = e.target.closest("[data-end]"); if (!b) return;
  if (b.dataset.end === "revive") { endSeen = ""; revive(); return; }
  endSeen = endKey; $("#endBox").hidden = true;
});
function lifeLog() { clearTimeout(lifeLog.t); lifeLog.t = setTimeout(() => G && addLog(`tiene ${G.life} vidas`), 900); }

// Fichas que se han enseñado en la ventana «Crear ficha» (por su imagen): de ahí salen su fuerza,
// resistencia, tipo y habilidades, que se guardan en la propia ficha (`tk`). Buscarlas por nombre no
// vale: hay muchas con el mismo («Soldier» 1/1 blanca y 1/2 roja), y las de tu mazo ni se guardan así.
const tokCards = new Map();
const tokStats = c => c && c.pt ? { pt: c.pt, type: c.type || "", kw: c.kw || [] } : null;
// Fichas sin esos datos (creadas antes de guardarlos): la dirección de su imagen lleva su id de Scryfall,
// así que se piden una vez por id y se guardan.
const tkAsked = new Set();
function fixTokens() {
  if (!G) return;
  const want = new Map(); // id de Scryfall → [ids de mis fichas]
  for (const [i, c] of Object.entries(G.cards)) {
    if (!c.tok || c.tk || !c.u) continue;
    const m = /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:jpg|png)/i.exec(c.u);
    if (!m || tkAsked.has(m[1])) continue;
    tkAsked.add(m[1]); if (!want.has(m[1])) want.set(m[1], []); want.get(m[1]).push(i);
  }
  if (!want.size) return;
  SF.byIds([...want.keys()]).then(list => {
    let n = 0;
    for (const [id, mine] of want) {
      const card = list.find(c => String(c.img || c.small || "").includes(id)), tk = tokStats(card);
      if (tk) for (const i of mine) if (G && G.cards[i]) { G.cards[i].tk = tk; n++; }
    }
    if (n) { save(); sendPub(); render(); }
  }).catch(() => {});
}
function createToken(name, u, copy) {
  const src = tokCards.get(u) || SF.cached(name);
  const i = "t" + (++G.n); G.cards[i] = { n: name, u, tok: 1 };
  const tk = tokStats(src); if (tk) G.cards[i].tk = tk;
  const pos = freeSpot(G.cards[i]); G.bf.push({ i, x: pos.x, y: pos.y, t: false, f: false, c: 0 });
  addLog(copy ? `crea una copia de ${name}` : `crea una ficha: ${name}`); changed();
}

/* ===================== fuerza/resistencia a mano y contadores de habilidad ===================== */
// b.pm / b.tm: lo que has sumado o restado a mano a la fuerza / resistencia (aparte de los contadores +1/+1).
// b.kx: contadores de habilidad (arrollar, toque mortal…). Todo vale para el combate y lo ven los demás.
const ptLogT = {};
function bumpPT(i, which, d) {
  const b = bfOf(i); if (!b) return;
  const k = which === "p" ? "pm" : "tm";
  b[k] = (b[k] || 0) + d;
  const s = ownStats(i);
  lastAct = `pone ${s.name} en ${s.pow}/${s.tou}`;
  changed();
  // Una sola línea en el registro aunque se pulse varias veces seguidas.
  clearTimeout(ptLogT[i]); ptLogT[i] = setTimeout(() => { const s2 = ownStats(i); if (s2) addLog(`pone ${s2.name} en ${s2.pow}/${s2.tou}`); }, 900);
}
function toggleKw(i, k) {
  const b = bfOf(i); if (!b) return;
  const on = (b.kx || []).includes(k);
  b.kx = on ? b.kx.filter(x => x !== k) : [...(b.kx || []), k];
  addLog(`${on ? "quita" : "pone"} un contador de ${KW_ES[k]} ${on ? "de" : "a"} ${ownStats(i).name}`); changed();
}
function ptKey(i) { const s = ownStats(i); if (s && s.isCr) ptDialog(i); else kwKey(i); }
function kwKey(i) { const el = cardEl(ME.id, i), r = el ? el.getBoundingClientRect() : { right: innerWidth / 2, top: innerHeight / 2 }; kwMenu(i, r.right, r.top); }
// Solo los contadores de habilidad (la fuerza y la resistencia van en su ventana).
function kwMenu(i, x, y) {
  const b = bfOf(i); if (!b) return;
  const s = ownStats(i), again = f => () => { f(); if (bfOf(i)) kwMenu(i, x, y); };
  menu(fakeEv(x, y), Object.keys(KW_ES).map(k => {
    const has = (b.kx || []).includes(k), printed = !has && s.kw.includes(k);
    return [`${has ? "✓ " : ""}Contador de ${KW_ES[k]} · ${KW_AB[k]}${printed ? " (ya la tiene)" : ""}`, again(() => toggleKw(i, k))];
  }));
}

/* ===================== fuerza/resistencia en su ventana ===================== */
// La impresa, los contadores +1/+1, otras bonificaciones (equipos, auras…) y «hasta el final del turno»
// (se va sola al pasar el turno). Cada fila con − y +; el total arriba en grande.
function ptDialog(i) { const d = $("#ptDlg"); d.dataset.i = i; renderPtDlg(); if (!d.open) d.showModal(); }
function renderPtDlg() {
  const d = $("#ptDlg"); if (!d.open && !d.dataset.i) return;
  const i = d.dataset.i, b = G && i && bfOf(i);
  if (!b) { if (d.open) d.close(); return; }
  const s = ownStats(i), e = eotOn(b);
  const step = (f, v, what) => `<span class="ptstep"><button type="button" class="lbtn" data-ptf="${f}" data-d="-1" aria-label="${what} −1">−</button><b>${v}</b><button type="button" class="lbtn" data-ptf="${f}" data-d="1" aria-label="${what} +1">+</button></span>`;
  $("#ptTitle").textContent = s.name;
  $("#ptBody").innerHTML = `<div class="ptbig"><b class="${s.pow > s.base[0] ? "hi" : s.pow < s.base[0] ? "lo" : ""}">${s.pow}</b><span>/</span><b class="${s.tou > s.base[1] ? "hi" : s.tou < s.base[1] ? "lo" : ""}">${s.tou}</b></div>
    <div class="ptrow"><span>Impresa</span><b class="ptfix">${s.base[0]} / ${s.base[1]}</b></div>
    <div class="ptrow"><span>Contadores +1/+1</span>${step("c", b.c || 0, "Contadores +1/+1")}</div>
    <div class="ptrow"><span>Otras bonificaciones</span><span class="ptpair">${step("pm", b.pm || 0, "Fuerza")}<i>/</i>${step("tm", b.tm || 0, "Resistencia")}</span></div>
    <div class="ptrow eot"><span>Hasta el final del turno</span><span class="ptpair">${step("ep", e ? b.ep || 0 : 0, "Fuerza hasta el final del turno")}<i>/</i>${step("et", e ? b.et || 0 : 0, "Resistencia hasta el final del turno")}</span></div>
    ${attRows(i)}`;
}
// Equipos y auras de la carta: cuánto suman en total y, de cada uno, su texto y lo que da.
const sgn = v => (v >= 0 ? "+" : "") + v;
function attRows(i) {
  const ab = attachBonus(i); if (!ab.list.length) return "";
  return `<div class="ptatt"><div class="ptrow"><span>Equipos y auras</span><b class="ptfix">${sgn(ab.p)} / ${sgn(ab.t)}</b></div>
    ${ab.list.map(({ a, e }) => { const gives = [e.p || e.t ? `${sgn(e.p)}/${sgn(e.t)}` : "", ...e.kw.map(k => KW_ES[k])].filter(Boolean).join(", ");
      return `<div class="ptattrow"><div class="ptatttxt"><b>${esc(G.cards[a.i].n)}</b>${gives ? `<span class="ptgives">${esc(gives)}</span>` : ""}
        ${e.lines.map(l => `<small>${esc(l)}</small>`).join("")}
        ${e.vary ? '<small class="warn">Su bono depende de la partida: súmalo tú en «Otras bonificaciones».</small>' : ""}
        ${!e.lines.length ? '<small class="muted">Su texto no da fuerza/resistencia ni habilidades que la web sepa sumar.</small>' : ""}</div>
        <button type="button" class="btn sm" data-ptdet="${esc(a.i)}">Quitar</button></div>`; }).join("")}</div>`;
}
function adjPT(i, f, d) {
  const b = bfOf(i); if (!b) return;
  if ((f === "ep" || f === "et") && !eotOn(b)) { b.ep = 0; b.et = 0; b.ek = cid(); }
  b[f] = (b[f] || 0) + d;
  const s = ownStats(i);
  lastAct = f === "c" ? `pone ${b.c} contadores en ${s.name}` : `pone ${s.name} en ${s.pow}/${s.tou}`;
  changed();
  clearTimeout(ptLogT[i]); ptLogT[i] = setTimeout(() => { const s2 = ownStats(i), b2 = bfOf(i); if (s2) addLog(`pone ${s2.name} en ${s2.pow}/${s2.tou}${b2 && b2.c ? ` (${b2.c} ${b2.c === 1 ? "contador" : "contadores"} +1/+1)` : ""}`); }, 900);
}
function bindPtDlg() {
  const d = $("#ptDlg");
  $("#ptBody").addEventListener("click", e => {
    if (!G) return;
    const b = e.target.closest("[data-ptf]"); if (b) { adjPT(d.dataset.i, b.dataset.ptf, +b.dataset.d); return; }
    const x = e.target.closest("[data-ptdet]"); if (x) detach(x.dataset.ptdet);
  });
  $("#ptReset").addEventListener("click", () => {
    const b = G && bfOf(d.dataset.i); if (!b) return;
    b.c = 0; b.pm = 0; b.tm = 0; b.ep = 0; b.et = 0;
    const s = ownStats(d.dataset.i); addLog(`devuelve ${s.name} a su fuerza/resistencia impresa (${s.pow}/${s.tou})`); changed();
  });
  $("#ptKw").addEventListener("click", () => { const i = d.dataset.i; d.close(); if (G && bfOf(i)) kwKey(i); });
  d.addEventListener("close", () => { d.dataset.i = ""; });
}

/* ===================== etiquetas de carta ===================== */
const LBL_MAX = 4;
let lblColor = "y";
function lblDialog(i) { const d = $("#lblDlg"); d.dataset.i = i; $("#lblText").value = ""; renderLblDlg(); if (!d.open) d.showModal(); if (!touchUI()) $("#lblText").focus(); }
function renderLblDlg() {
  const d = $("#lblDlg"); if (!d.dataset.i) return;
  const b = G && bfOf(d.dataset.i); if (!b) { if (d.open) d.close(); return; }
  const lb = b.lb || [];
  $("#lblUsed").textContent = `${lb.length} / ${LBL_MAX} usadas`;
  $("#lblCur").innerHTML = lb.length ? lb.map((l, k) => `<span class="lblchip lb-${lblCol(l.c)[0]}">${esc(l.t)}<button type="button" data-lbdel="${k}" aria-label="Quitar la etiqueta ${esc(l.t)}">×</button></span>`).join("")
    : '<p class="muted small">Aún no hay etiquetas. Añade una abajo: la verán todos sobre la carta.</p>';
  $("#lblCols").innerHTML = LBL_COLS.map(([k, , name]) => `<button type="button" class="lblcol lb-${k}" role="radio" aria-checked="${k === lblColor}" data-lbc="${k}" aria-label="${name}" title="${name}"></button>`).join("");
  $("#lblAdd").disabled = lb.length >= LBL_MAX; $("#lblText").disabled = lb.length >= LBL_MAX;
}
function bindLblDlg() {
  const d = $("#lblDlg");
  $("#lblCols").addEventListener("click", e => { const c = e.target.closest("[data-lbc]"); if (c) { lblColor = c.dataset.lbc; renderLblDlg(); } });
  $("#lblCur").addEventListener("click", e => {
    const x = e.target.closest("[data-lbdel]"); const b = G && bfOf(d.dataset.i); if (!x || !b) return;
    const [gone] = b.lb.splice(+x.dataset.lbdel, 1); addLog(`quita la etiqueta «${gone.t}» de ${nameOrHidden(b.i, b)}`); changed();
  });
  $("#lblForm").addEventListener("submit", e => {
    e.preventDefault();
    const b = G && bfOf(d.dataset.i), t = $("#lblText").value.trim().slice(0, 20); if (!b || !t) return;
    b.lb = [...(b.lb || []), { t, c: lblColor }].slice(0, LBL_MAX); $("#lblText").value = "";
    addLog(`pone la etiqueta «${t}» en ${nameOrHidden(b.i, b)}`); changed();
  });
  d.addEventListener("close", () => { d.dataset.i = ""; });
}

/* ===================== la pila ===================== */
// Cada jugador publica las habilidades que pone; la pila es todas juntas por orden de llegada (la última,
// arriba). La de arriba la resuelve quien la puso; cualquiera puede quitar las suyas.
function stackAll() {
  const out = [];
  if (G) (G.stk || []).forEach(x => out.push({ ...x, o: ME.id }));
  for (const [id, p] of pubs) if (id !== ME.id && Array.isArray(p.stk)) p.stk.forEach(x => x && out.push({ ...x, o: id }));
  return out.sort((a, b) => a.at - b.at);
}
function toStack(i) {
  const b = bfOf(i), c = G.cards[i]; if (!b) return;
  const n = b.f ? null : faceName(c.n, b.tf);
  G.stk = [...(G.stk || []), { k: rid(), at: Date.now(), n: n || "una carta boca abajo", u: b.f ? null : faceU(c, b) || null }];
  addLog(`pone en la pila una habilidad de ${n || "una carta boca abajo"}`, false, n ? [c.n] : null); changed();
}
function renderStack() {
  const box = $("#stackBox"), all = stackAll();
  box.hidden = !all.length || !R.started;
  if (box.hidden) return;
  const top = all[all.length - 1];
  box.innerHTML = `<div class="stkhead"><span class="eyebrow">La pila</span><b>${all.length}</b></div>
    ${top.o === ME.id ? `<button class="btn sm primary stkres" data-stres="${esc(top.k)}">Resolver</button>` : `<p class="muted small stkwait">La resuelve ${esc(nameOf(top.o))}</p>`}
    <ol class="stklist">${[...all].reverse().map((x, k) => `<li class="${k === 0 ? "top" : ""}">
      <span class="stkimg"${zoomAttr(x.n !== "una carta boca abajo" ? x.n : "", x.u)}>${x.u || SF.cached(x.n) ? cardImg(x.n, x.u) : ""}</span>
      <span class="stktxt"><b>${esc(x.n)}</b><small>Habilidad · ${x.o === ME.id ? "tuya" : esc(nameOf(x.o))}</small></span>
      ${x.o === ME.id ? `<button class="x" data-stdel="${esc(x.k)}" aria-label="Quitar de la pila" title="Quitar de la pila">×</button>` : ""}</li>`).join("")}</ol>`;
}
function bindStack() {
  $("#stackBox").addEventListener("click", e => {
    if (!G) return;
    const r = e.target.closest("[data-stres]"), d = e.target.closest("[data-stdel]"), k = (r || d) && (r || d).dataset[r ? "stres" : "stdel"];
    if (!k) return;
    const x = (G.stk || []).find(s => s.k === k); if (!x) return;
    G.stk = G.stk.filter(s => s.k !== k);
    addLog(r ? `resuelve la habilidad de ${x.n}` : `quita de la pila la habilidad de ${x.n}`); changed();
  });
}

/* ===================== monarca, iniciativa y contadores del jugador ===================== */
// Monarca e iniciativa: solo uno los tiene; «Tomar» guarda la hora y lo tiene quien lo tomó el último.
const PC_LIST = [["exp", "★", "Contadores de experiencia", "sus contadores de experiencia"], ["ene", "⚡", "Contadores de energía", "sus contadores de energía"],
  ["rad", "☢", "Contadores de radiación", "sus contadores de radiación"], ["vel", "➤", "Velocidad", "su velocidad"]];
function holderOf(key) {
  let best = null, at = 0;
  if (G && G[key] > at) { best = ME.id; at = G[key]; }
  for (const [id, p] of pubs) if (id !== ME.id && !isDead(id) && (p[key] || 0) > at) { best = id; at = p[key]; }
  return best;
}
// Marcas de un jugador para la lista y los paneles: corona, iniciativa y contadores que no son 0.
function markHtml(id) {
  const p = id === ME.id ? G : pubs.get(id); if (!p) return "";
  const pc = p.pc || {};
  const rev = id === ME.id ? !!(G && G.topRev) : !!p.top;
  return (rev ? '<span class="pmark rev" title="Juega con la carta de arriba de su biblioteca revelada">👁</span>' : "")
    + (holderOf("mon") === id ? '<span class="pmark mon" title="Monarca">♛</span>' : "") + (holderOf("ini") === id ? '<span class="pmark ini" title="Tiene la iniciativa">⚑</span>' : "")
    + PC_LIST.filter(([k]) => pc[k]).map(([k, ic, label]) => `<span class="pmark" title="${label}: ${pc[k]}">${ic}${pc[k]}</span>`).join("");
}
function renderPcDlg() {
  const d = $("#pcDlg"); if (!d.open || !G) return;
  $("#pcWho").textContent = ME.name || "Tú";
  const take = (key, ic, label, hint) => { const h = holderOf(key), mine = h === ME.id;
    return `<div class="pcrow"><span class="pcic ${key}">${ic}</span><span class="pclbl">${label}<small>${mine ? "La tienes tú" : h ? `La tiene ${esc(nameOf(h))}` : hint}</small></span>
      <button class="btn sm${mine ? "" : " take"}" data-pctake="${key}">${mine ? "Dejarla" : "Tomar"}</button></div>`; };
  const pc = G.pc || {};
  $("#pcBody").innerHTML = take("mon", "♛", "Monarca", "Nadie es monarca") + take("ini", "⚑", "Iniciativa", "Nadie la tiene")
    + PC_LIST.map(([k, ic, label]) => `<div class="pcrow"><span class="pcic">${ic}</span><span class="pclbl">${label}</span>
      <span class="pcstep"><button class="lbtn bad" data-pck="${k}" data-d="-1" aria-label="${label} −1"${pc[k] ? "" : " disabled"}>−</button><b>${pc[k] || 0}</b><button class="lbtn good" data-pck="${k}" data-d="1" aria-label="${label} +1">+</button></span></div>`).join("");
}
function bindPcDlg() {
  $("#pcBtn").addEventListener("click", () => { if (!G) return; $("#pcDlg").showModal(); renderPcDlg(); });
  $("#pcBody").addEventListener("click", e => {
    if (!G) return;
    const t = e.target.closest("[data-pctake]");
    if (t) {
      const key = t.dataset.pctake, mine = holderOf(key) === ME.id;
      G[key] = mine ? 0 : Date.now();
      addLog(mine ? (key === "mon" ? "deja de ser monarca" : "deja la iniciativa") : (key === "mon" ? "se convierte en monarca" : "toma la iniciativa"));
      changed(); renderPcDlg(); return;
    }
    const k = e.target.closest("[data-pck]"); if (!k) return;
    const key = k.dataset.pck, what = PC_LIST.find(x => x[0] === key)[3];
    G.pc = { ...(G.pc || {}) }; G.pc[key] = Math.max(0, (G.pc[key] || 0) + +k.dataset.d);
    lastAct = `pone ${what} en ${G.pc[key]}`; changed(); renderPcDlg();
    clearTimeout(bindPcDlg.t); bindPcDlg.t = setTimeout(() => G && addLog(`pone ${what} en ${G.pc[key] || 0}`), 900);
  });
}

// Acciones sobre una carta mía. `key`: su atajo de teclado (con el ratón encima de la carta).
// `when(z, c, b)`: si se puede en la zona donde está (b = la carta en el campo, si está ahí).
const bfOf = i => G.bf.find(x => x.i === i);
const nameOrHidden = (i, b) => (b && b.f ? "una carta boca abajo" : G.cards[i].n);
const CARD_ACTS = [
  { key: "J", label: "Al campo", when: z => z !== "bf", run: i => move(i, "bf") },
  { key: "", label: "Al campo boca abajo", when: z => z === "hand", run: i => move(i, "bf", { faceDown: true }) },
  { key: "G", label: b => (b.t ? "Enderezar" : "Girar"), when: (z, c, b) => !!b, run: i => { const b = bfOf(i); b.t = !b.t; addLog(`${b.t ? "gira" : "endereza"} ${nameOrHidden(i, b)}`); changed(); } },
  { key: "", label: b => { const eq = attVerb(b.i) === "equipa"; return b.at && bfOf(b.at) ? (eq ? "Equipar a otra criatura…" : "Anexar a otra criatura…") : (eq ? "Equipar a…" : "Anexar a…"); },
    when: (z, c, b) => !!b && !b.f && !!attachKind(c.n), run: i => attachMenu(i) },
  { key: "", label: b => { const h = bfOf(b.at); return `${attVerb(b.i) === "equipa" ? "Desequipar" : "Quitar"} de ${h ? nameOrHidden(h.i, h) : "su criatura"}`; },
    when: (z, c, b) => !!b && !!b.at && !!bfOf(b.at), run: i => detach(i) },
  { key: "+", label: "+1 contador", when: (z, c, b) => !!b, run: i => { const b = bfOf(i); b.c = (b.c || 0) + 1; addLog(`pone un contador en ${nameOrHidden(i, b)} (${b.c})`); changed(); } },
  { key: "-", label: "−1 contador", when: (z, c, b) => !!b, run: i => { const b = bfOf(i); b.c = (b.c || 0) - 1; addLog(`quita un contador de ${nameOrHidden(i, b)} (${b.c})`); changed(); } },
  { key: "H", label: "Fuerza/resistencia…", when: (z, c, b) => !!b && ownStats(c.i).isCr, run: i => ptDialog(i) },
  { key: "", label: "Contadores de habilidad…", when: (z, c, b) => !!b, run: i => kwKey(i) },
  { key: "", label: b => (b.lb && b.lb.length ? `Etiquetas (${b.lb.length})…` : "Añadir etiqueta…"), when: (z, c, b) => !!b, run: i => lblDialog(i) },
  { key: "", label: "Poner una habilidad en la pila", when: (z, c, b) => !!b, run: i => toStack(i) },
  { key: "", label: b => { const c = G.cards[b.i]; return c.own && c.own !== ME.id && giveTargets().length === 1 ? `Devolvérsela a ${nameOf(c.own)}` : "Darle el control a…"; },
    when: (z, c, b) => !!b && giveTargets().length > 0, run: i => { const t = giveTargets(), c = G.cards[i]; if (t.length === 1 && c.own === t[0]) giveCard(i, t[0]); else giveMenu(i); } },
  { key: "N", label: b => (b.f ? "Poner boca arriba" : "Poner boca abajo"), when: (z, c, b) => !!b, run: i => { const b = bfOf(i); b.f = !b.f; addLog(b.f ? `pone ${G.cards[i].n} boca abajo` : `pone boca arriba ${G.cards[i].n}`); changed(); } },
  { key: "T", label: b => (b.tf ? "Volver a la cara de delante" : "Transformar"), when: (z, c, b) => !!b && !b.f && !!backOf(c.n),
    run: i => { const b = bfOf(i), n = G.cards[i].n; b.tf = !b.tf; addLog(b.tf ? `transforma ${faceName(n)} en ${faceName(n, true)}` : `vuelve ${faceName(n, true)} a su cara de delante (${faceName(n)})`); changed(); } },
  { key: "S", label: "Señalar", when: (z, c, b) => !!b, run: i => ping(ME.id, i) },
  { key: "K", label: b => combatLabel(b.i), when: (z, c, b) => !!b && !!combatLabel(c.i), run: i => combatKey(i) },
  { key: "C", label: "Copiar (crea una ficha igual)", when: (z, c, b) => !(b && b.f), run: i => { const c = G.cards[i], b = bfOf(i); createToken(faceName(c.n, b && b.tf), faceU(c, b) || img(c.n, "img"), true); } },
  null,
  { key: "M", label: "A la mano", when: z => z !== "hand", run: i => move(i, "hand") },
  { key: "Supr", label: "Al cementerio", when: z => z !== "gy", run: i => move(i, "gy", { force: true }) },
  { key: "X", label: "Al exilio", when: z => z !== "ex", run: i => move(i, "ex", { force: true }) },
  { key: "A", label: "Encima de la biblioteca", when: () => true, run: i => move(i, "lib") },
  { key: "Z", label: "Debajo de la biblioteca", when: () => true, run: i => move(i, "lib", { bottom: true }) },
  { key: "", label: "A la zona de mando", when: (z, c) => c.cmd && z !== "cz", run: i => move(i, "cz") },
  { key: "", label: "Quitar un impuesto", when: (z, c) => c.cmd && z === "cz" && G.tax[c.i], run: i => { G.tax[i]--; changed(); } },
  { key: "", label: "Enseñar a los demás", when: z => z === "hand", run: i => addLog(`enseña ${G.cards[i].n} de su mano`, false, [G.cards[i].n]) },
  { key: "", label: "Enseñar toda la mano", when: z => z === "hand", run: () => addLog(`enseña su mano (${G.hand.length} ${G.hand.length === 1 ? "carta" : "cartas"})`, false, G.hand.map(i => G.cards[i].n)) },
];
function cardActs(i) {
  const z = where(i), c = { ...G.cards[i], i }, b = bfOf(i);
  return CARD_ACTS.filter(a => !a || a.when(z, c, b));
}
function cardMenu(e, i) {
  const b = bfOf(i);
  const items = cardActs(i).map(a => a && [typeof a.label === "function" ? a.label(b) : a.label, () => a.run(i), a.key]);
  menu(e, items.filter((x, k, arr) => x || (k > 0 && arr[k - 1] && k < arr.length - 1)));
}
// «Jugar con la de arriba revelada» (Future Sight, Courser of Kruphix…): la carta de arriba de tu biblioteca
// se ve boca arriba, para ti y para todos, hasta que pulsas «Cancelar». Se puede arrastrar al campo.
function setTopRev(on) {
  if (!G || !!G.topRev === !!on) return;
  G.topRev = !!on;
  const top = G.lib[0] && G.cards[G.lib[0]].n;
  addLog(on ? `juega con la carta de arriba de su biblioteca revelada${top ? `: ${top}` : ""}` : "deja de jugar con la carta de arriba revelada", false, on && top ? [top] : null);
  changed();
}
function libMenu(e) {
  const ask = (q, def) => { const n = parseInt(prompt(q, def), 10); return n > 0 ? Math.min(n, 99) : 0; };
  menu(e, [
    ...(G.topRev
      ? [["Jugar la de arriba (revelada)", () => { if (G.lib[0]) move(G.lib[0], "bf"); }], ["Cancelar: dejar de revelar la de arriba", () => setTopRev(false)]]
      : [["Jugar con la de arriba revelada", () => setTopRev(true)]]),
    null,
    ["Robar una", () => draw(1)],
    ["Robar X…", () => { const n = ask("¿Cuántas cartas robas?", "2"); if (n) draw(n); }],
    ["Barajar", () => { noUndo(); shuffle(G.lib); addLog("baraja su biblioteca"); changed(); }],
    null,
    ["Buscar en la biblioteca", () => { noUndo(); addLog("busca en su biblioteca"); openZone("lib"); }],
    // Adivinar, escrutar y mirar usan la misma ventana: cada carta, encima, debajo, al cementerio…
    ["Adivinar X…", () => { const n = Math.min(ask("¿Cuántas adivinas?", "1"), G.lib.length); if (n) { noUndo(); addLog(`adivina ${n}`); openScry(n); } }],
    ["Escrutar X…", () => { const n = Math.min(ask("¿Cuántas escrutas?", "1"), G.lib.length); if (n) { noUndo(); addLog(`escruta ${n}`); openScry(n); } }],
    ["Mirar las X de arriba…", () => { const n = Math.min(ask("¿Cuántas miras?", "3"), G.lib.length); if (n) { noUndo(); addLog(`mira las ${n} cartas de arriba de su biblioteca`); openScry(n); } }],
    null,
    ["Moler X…", () => { const n = ask("¿Cuántas mueles?", "1"); for (let k = 0; k < n && G.lib.length; k++) move(G.lib[0], "gy"); }],
    ["Revelar la de arriba", () => { if (G.lib[0]) addLog(`revela la carta de arriba de su biblioteca: ${G.cards[G.lib[0]].n}`, false, [G.cards[G.lib[0]].n]); }],
    ["Exiliar la de arriba", () => { if (G.lib[0]) move(G.lib[0], "ex"); }],
    // Manifestar: la de arriba al campo boca abajo (una criatura 2/2).
    ["Manifestar", () => { if (G.lib[0]) { addLog("manifiesta la carta de arriba de su biblioteca"); move(G.lib[0], "bf", { faceDown: true, quiet: true }); } }],
  ]);
}
// Visor de una zona propia (con acciones) o ajena (solo mirar).
function openZone(z, topN) {
  const ids = z === "lib" ? (topN ? G.lib.slice(0, topN) : [...G.lib]) : [...G[z]].reverse();
  const title = z === "lib" ? (topN ? `Las ${topN} de arriba de tu biblioteca` : "Tu biblioteca") : z === "gy" ? "Tu cementerio" : "Tu exilio";
  viewer(title, ids.map(i => ({ n: G.cards[i].n, i })), z, z === "lib" && !topN ? "Al cerrar se baraja la biblioteca." : (topN ? "Pulsa una carta para moverla; las demás se quedan arriba en este orden." : ""));
}
// Texto por el que se filtra cada carta del visor: nombre, tipo y subtipos (en inglés, como en Scryfall).
const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const filterText = n => { const c = SF.cached(n); return fold([n, c && c.type, c && c.sub].filter(Boolean).join(" ")); };
// Palabras en español que se buscan como su tipo en inglés.
const ES_TYPES = { criatura: "creature", criaturas: "creature", tierra: "land", tierras: "land", instantaneo: "instant", instantaneos: "instant", conjuro: "sorcery", conjuros: "sorcery", artefacto: "artifact", artefactos: "artifact", encantamiento: "enchantment", encantamientos: "enchantment", legendaria: "legendary", legendario: "legendary", basica: "basic", equipo: "equipment", aura: "aura", batalla: "battle" };
function applyFilter() {
  const words = fold($("#vFilter").value).split(/\s+/).filter(Boolean).map(w => ES_TYPES[w] || w);
  let shown = 0;
  $("#vGrid").querySelectorAll(".pvcard").forEach(b => { const ok = words.every(w => b.dataset.f.includes(w)); b.hidden = !ok; if (ok) shown++; });
  $("#vNone").hidden = !words.length || shown > 0;
}
function viewer(title, list, zone, note = "") {
  const dlg = $("#viewer");
  $("#vTitle").textContent = title; $("#vNote").textContent = note;
  $("#vGrid").innerHTML = list.length ? list.map(c => `<button class="pvcard" data-f="${esc(filterText(c.n))}"${c.i ? ` data-vi="${c.i}"` : ""}${zoomAttr(c.n)}>${cardImg(c.n).replace("<img ", '<img loading="lazy" ')}<span>${esc(c.n)}</span></button>`).join("") : '<p class="muted small">No hay cartas.</p>';
  const f = $("#vFilter"); f.value = ""; f.hidden = list.length < 6; $("#vNone").hidden = true;
  scry = null; $("#vFoot").hidden = true;
  dlg.dataset.zone = zone || ""; dlg.dataset.shuffle = note.startsWith("Al cerrar") ? "1" : "";
  if (!dlg.open) dlg.showModal();
  if (!f.hidden) f.focus();
}
$("#vFilter").addEventListener("input", applyFilter);

/* ===================== mirar las X de arriba ===================== */
// Ordenas las cartas (la primera queda arriba del todo) y eliges a dónde va cada una; nada cambia hasta «Hecho».
let scry = null; // { ids: [en el orden elegido], dest: { id: "top" | "bottom" | "gy" | "ex" | "hand" } }
const SCRY_DEST = [["top", "Encima"], ["bottom", "Debajo"], ["gy", "Cementerio"], ["ex", "Exilio"], ["hand", "Mano"]];
function openScry(n) {
  const ids = G.lib.slice(0, n);
  viewer(`Las ${n} de arriba de tu biblioteca`, [], "lib", "");
  scry = { ids, dest: Object.fromEntries(ids.map(i => [i, "top"])) };
  $("#vFilter").hidden = true;
  $("#vNote").textContent = "Ordénalas con las flechas (la primera queda arriba del todo) y elige a dónde va cada una. Si cierras sin pulsar «Hecho», se quedan como estaban.";
  renderScry();
}
function renderScry() {
  if (!scry) return;
  const { ids, dest } = scry;
  const tops = ids.filter(i => dest[i] === "top"), bots = ids.filter(i => dest[i] === "bottom");
  $("#vGrid").innerHTML = ids.map((i, k) => {
    const d = dest[i], pos = d === "top" ? `${tops.indexOf(i) + 1}.º arriba` : d === "bottom" ? `${bots.indexOf(i) + 1}.º debajo` : SCRY_DEST.find(x => x[0] === d)[1];
    return `<div class="scard${d === "top" ? "" : " away"}"${zoomAttr(G.cards[i].n)}>${cardImg(G.cards[i].n)}
      <span class="pos">${esc(pos)}</span>
      <div class="sctrl"><button class="linkbtn" data-smv="${k}" data-d="-1" ${k ? "" : "disabled"} aria-label="Mover a la izquierda">◀</button>
        <select data-sd="${i}">${SCRY_DEST.map(([v, l]) => `<option value="${v}"${v === d ? " selected" : ""}>${l}</option>`).join("")}</select>
        <button class="linkbtn" data-smv="${k}" data-d="1" ${k < ids.length - 1 ? "" : "disabled"} aria-label="Mover a la derecha">▶</button></div></div>`;
  }).join("");
  const cnt = d => ids.filter(i => dest[i] === d).length;
  $("#vSum").textContent = SCRY_DEST.map(([v, l]) => cnt(v) ? `${l}: ${cnt(v)}` : "").filter(Boolean).join(" · ");
  $("#vFoot").hidden = false;
}
$("#vGrid").addEventListener("click", e => {
  const b = e.target.closest("[data-smv]"); if (!b || !scry) return;
  const k = +b.dataset.smv, j = k + +b.dataset.d, a = scry.ids;
  if (j < 0 || j >= a.length) return;
  [a[k], a[j]] = [a[j], a[k]]; renderScry();
});
$("#vGrid").addEventListener("change", e => {
  const s = e.target.closest("[data-sd]"); if (!s || !scry) return;
  scry.dest[s.dataset.sd] = s.value; renderScry();
});
$("#scryDone").addEventListener("click", () => {
  const s = scry; scry = null; $("#viewer").close();
  if (!s || !G) return;
  // Solo las que siguen en la biblioteca (por si algo cambió mientras mirabas).
  const ids = s.ids.filter(i => G.lib.includes(i));
  const by = d => ids.filter(i => s.dest[i] === d);
  const tops = by("top"), bots = by("bottom");
  // A otras zonas, con su entrada en el registro (el cementerio y el exilio son públicos).
  for (const d of ["gy", "ex", "hand"]) by(d).forEach(i => move(i, d, { force: true, quiet: true }));
  G.lib = [...tops, ...G.lib.filter(i => !tops.includes(i) && !bots.includes(i)), ...bots];
  const nm = i => G.cards[i].n, parts = [];
  if (tops.length) parts.push(`deja ${tops.length} encima`);
  if (bots.length) parts.push(`pone ${bots.length} debajo`);
  if (by("gy").length) parts.push(`manda al cementerio ${by("gy").map(nm).join(", ")}`);
  if (by("ex").length) parts.push(`exilia ${by("ex").map(nm).join(", ")}`);
  if (by("hand").length) parts.push(`se pone ${by("hand").length} en la mano`);
  addLog(!parts.length ? "deja las cartas como estaban" : parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} y${parts[parts.length - 1]}`);
  changed();
});
$("#viewer").addEventListener("close", () => {
  const d = $("#viewer");
  if (d.dataset.shuffle && G) { noUndo(); shuffle(G.lib); addLog("baraja su biblioteca"); changed(); }
  d.dataset.shuffle = "";
});
$("#vGrid").addEventListener("click", e => {
  const b = e.target.closest("[data-vi]"); if (!b || !G) return;
  const i = b.dataset.vi, from = where(i);
  const after = () => { b.remove(); };
  const items = [["A la mano", () => { move(i, "hand"); after(); }], ["Al campo", () => { move(i, "bf"); after(); }]];
  if (from !== "gy") items.push(["Al cementerio", () => { move(i, "gy", { force: true }); after(); }]);
  if (from !== "ex") items.push(["Al exilio", () => { move(i, "ex", { force: true }); after(); }]);
  if (from !== "lib") items.push(["Encima de la biblioteca", () => { move(i, "lib"); after(); }]);
  items.push(["Debajo de la biblioteca", () => { move(i, "lib", { bottom: true }); after(); }]);
  menu(e, items, $("#viewer"));
});

/* ===================== menú ===================== */
let menuHost = null;
function menu(e, items, inside) {
  e.preventDefault(); e.stopPropagation();
  const m = $("#cmenu");
  if (inside && m.parentElement !== inside) inside.appendChild(m);
  if (!inside && m.parentElement !== document.body) document.body.appendChild(m);
  menuHost = items;
  m.innerHTML = items.map((it, k) => it ? `<button data-mk="${k}"><span>${esc(it[0])}</span>${it[2] ? `<kbd>${esc(it[2])}</kbd>` : ""}</button>` : "<hr>").join("");
  m.hidden = false;
  const r = m.getBoundingClientRect(), x = Math.min(e.clientX, innerWidth - r.width - 8), y = Math.min(e.clientY, innerHeight - r.height - 8);
  m.style.left = Math.max(8, x) + "px"; m.style.top = Math.max(8, y) + "px";
}
function hideMenu() { $("#cmenu").hidden = true; }
$("#cmenu").addEventListener("click", e => {
  const b = e.target.closest("[data-mk]"); if (!b) return;
  e.stopPropagation(); hideMenu();
  const it = menuHost && menuHost[+b.dataset.mk]; if (it) it[1]();
});

/* ===================== arrastrar ===================== */
let justDragged = false;
function bindDrag() {
  let st = null;
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !G || $("#tableView").hidden || e.target.closest("[data-pt]")) return; // los cuadros de P/T no arrastran
    const el = e.target.closest(".pc[data-i]"); if (!el || !el.dataset.i || !el.closest("#zones, #hand, #bf, #cmdz")) return;
    const r = el.getBoundingClientRect();
    st = { el, i: el.dataset.i, z: el.dataset.z, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, on: false, ghost: null };
  });
  document.addEventListener("pointermove", e => {
    if (!st) return;
    if (sheetOpen()) { st = null; return; } // la pulsación larga abrió la ficha: no arrastra
    if (!st.on) {
      if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) < 6) return;
      st.on = true; dragging = true; hideZoom();
      const g = st.el.cloneNode(true); g.className = "pc ghost" + (st.el.classList.contains("tap") ? " tap" : "");
      Object.assign(g.style, { width: st.w + "px", height: st.h + "px", left: "0", top: "0" });
      document.body.appendChild(g); st.ghost = g; st.el.style.opacity = ".25";
    }
    st.ghost.style.transform = `translate(${e.clientX - st.dx}px, ${e.clientY - st.dy}px)${st.el.classList.contains("tap") ? " rotate(90deg)" : ""}`;
    document.querySelectorAll(".dropover").forEach(x => x.classList.remove("dropover"));
    const t = dropAt(e); if (t) t.classList.add("dropover");
  });
  const end = e => {
    if (!st) return;
    const s = st; st = null;
    if (!s.on) return;
    s.ghost.remove(); s.el.style.opacity = "";
    document.querySelectorAll(".dropover").forEach(x => x.classList.remove("dropover"));
    dragging = false; justDragged = true; setTimeout(() => { justDragged = false; }, 50);
    const t = e.type === "pointerup" ? dropAt(e) : null;
    if (t) {
      const to = t.dataset.drop;
      // Soltada en el panel (o en la fila de la lista) de otro jugador: le das el control (solo cartas del campo).
      if (to === "give") { if (s.z === "bf") giveCard(s.i, t.dataset.seat || t.dataset.pp); }
      else if (s.z === "lib" && to === "hand") draw(1);
      else if (to === "bf") {
        const r = $("#bf").getBoundingClientRect();
        const bw = Math.min(s.w, s.h) / r.width, bh = Math.max(s.w, s.h) / r.height; // tamaño de una carta del campo (aprox.)
        const x = Math.max(0, Math.min(1 - Math.min(bw, 0.06), (e.clientX - s.dx - r.left) / r.width)), y = Math.max(0, Math.min(1 - Math.min(bh, 0.36), (e.clientY - s.dy - r.top) / r.height));
        const b = G.bf.find(q => q.i === s.i);
        // Un equipo o aura soltado encima de una criatura tuya: se le anexa.
        const under = document.elementFromPoint(e.clientX, e.clientY), pc = under && under.closest("#bf .pc[data-i]");
        const onto = pc && pc.dataset.i !== s.i && attachKind(G.cards[s.i].n) && attachTargets(s.i).some(t => t.i === pc.dataset.i) ? pc.dataset.i : null;
        if (onto) { if (b && b.at === onto) render(); else { if (!b) move(s.i, "bf", { x, y }); attach(s.i, onto); } }
        else if (b) { if (b.at) { delete b.at; addLog(`quita ${G.cards[b.i].n} de su criatura`); } b.x = x; b.y = y; lastAct = `recoloca ${nameOrHidden(b.i, b)}`; changed(); }
        else move(s.i, "bf", { x, y });
      } else if (to !== s.z) move(s.i, to);
    }
    if (pendingRender) { pendingRender = false; }
    render();
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
}
function dropAt(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  return el && el.closest("[data-drop]");
}

/* ===================== zoom al pasar el ratón ===================== */
function bindZoom() {
  const z = $("#pzoom");
  document.addEventListener("pointerover", e => {
    if (dragging || e.pointerType === "touch") return;
    const el = e.target.closest("[data-zoom]"); if (!el) return;
    zoomEl = el;
    const c = SF.cached(el.dataset.zoom), src = el.dataset.zu || (c && c.img);
    if (!src) return;
    z.querySelector("img").src = src; z.hidden = false;
    z.classList.toggle("left", e.clientX > innerWidth / 2);
  });
  document.addEventListener("pointerout", e => { if (e.target.closest("[data-zoom]")) hideZoom(); });
}
let zoomEl = null;
function hideZoom() { zoomEl = null; $("#pzoom").hidden = true; $("#pzoom").classList.remove("peek"); }

// Móvil (sin ratón no hay zoom): la carta en grande, para poder leerla, con sus acciones en botones.
function cardSheet(cardHtml, items) {
  let el = $("#csheet");
  if (!el) {
    el = document.createElement("div"); el.id = "csheet"; el.className = "csheet"; el.hidden = true; document.body.appendChild(el);
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-cs]");
      if (b) { const it = el._items[+b.dataset.cs]; closeSheet(); if (it) setTimeout(it[1]); return; } // después del clic: si abre un menú, que no lo cierre este mismo clic
      if (e.target === el || e.target.closest("[data-csclose]")) closeSheet();
    });
    el.addEventListener("contextmenu", e => e.preventDefault());
  }
  el._items = items;
  el.innerHTML = `<div class="csbox" role="dialog" aria-label="Carta"><div class="cscard">${cardHtml}</div>
    <div class="csacts">${items.map((x, k) => x ? `<button class="btn${k === 0 ? " primary" : ""}" data-cs="${k}">${esc(x[0])}</button>` : "").join("")}<button class="btn" data-csclose>Cerrar</button></div></div>`;
  el.hidden = false; hideMenu();
}
const sheetOpen = () => { const el = $("#csheet"); return !!el && !el.hidden; };
function oppSheet(oc) {
  cardSheet(`<div class="pc">${cardImg(oc.dataset.zoom, oc.dataset.zu, "img")}</div>`, [["Señalar esta carta", () => ping(oc.dataset.oid, oc.dataset.oi)], [`Señalar a ${nameOf(oc.dataset.oid)}`, () => ping(oc.dataset.oid)]]);
}
// Pulsación larga en pantallas táctiles. Safari del iPhone no la convierte en «clic derecho», así que se
// detecta aquí: en una carta del campo (tuya o de otro) abre su ficha; en el cuadro de fuerza o
// resistencia de una tuya, resta 1 (un toque suma 1, como el clic).
var lpAt = 0; // cuándo saltó la última pulsación larga (Android manda además «clic derecho»: no repetir)
function bindLongPress() {
  let t = null, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(t); t = null; };
  const swallowClick = () => { justDragged = true; setTimeout(() => { justDragged = false; }, 450); };
  document.addEventListener("pointerdown", e => {
    cancel();
    if (e.pointerType !== "touch" || $("#tableView").hidden || sheetOpen()) return;
    const pt = e.target.closest("#bf [data-pt]"), own = e.target.closest("#bf .pc[data-i]"), opp = e.target.closest("#opps .seat:not(.mini) .pc[data-oi]");
    const lib = !own && !opp && G && e.target.closest('#zones [data-zone="lib"]');
    if (!own && !opp && !lib) return;
    x0 = e.clientX; y0 = e.clientY;
    t = setTimeout(() => {
      t = null; swallowClick(); lpAt = Date.now();
      if (navigator.vibrate) navigator.vibrate(15);
      if (lib) libMenu(fakeEv(x0, y0)); // biblioteca: robar, adivinar, escrutar, moler, manifestar…
      else if (pt && G) bumpPT(own.dataset.i, pt.dataset.pt, -1);
      else if (own && G) ownSheet(own.dataset.i);
      else if (opp) oppSheet(opp);
    }, 450);
  });
  document.addEventListener("pointermove", e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 8) cancel(); });
  ["pointerup", "pointercancel"].forEach(ev => document.addEventListener(ev, cancel));
}
function closeSheet() { const el = $("#csheet"); if (el) el.hidden = true; }
function ownSheet(i) {
  const b = bfOf(i), c = G.cards[i];
  const items = cardActs(i).filter(Boolean).map(a => [typeof a.label === "function" ? a.label(b) : a.label, () => a.run(i)]);
  cardSheet(`<div class="pc">${b && b.f ? "" : cardImg(c.n, faceU(c, b), "img")}</div>`, items);
}

// Si la pestaña se cierra, al menos se guarda la mesa (la recuperas entrando de nuevo en la sala).
addEventListener("pagehide", save);
