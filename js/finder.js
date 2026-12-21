// «Buscador»: buscar cartas pidiéndolas en español (js/nlsearch.js las traduce a una búsqueda de Scryfall).
// Es independiente de cualquier mazo. Al abrir una carta (su ficha) se puede marcar como favorita o añadir a un mazo.
import * as SF from "./scryfall.js";
import * as AI from "./ai.js";
import * as Favs from "./favs.js";
import { toScryfall, EXAMPLES } from "./nlsearch.js";
import { cardMoney } from "./currency.js";

const $ = s => document.querySelector(s);
let H = null; // utilidades de app.js: esc, thinking, aiReady
const st = { tab: "res", list: [], shown: 40, q: "", text: "", seq: 0, aiNote: "" };

export function initFinder(helpers) {
  H = helpers;
  // Solo 4 ejemplos a la vista; el resto tras «Más ejemplos».
  const chip = (x, i) => `<button type="button" class="sfchip${i >= 4 ? " extra" : ""}" data-sfex="${H.esc(x)}"${i >= 4 ? " hidden" : ""}>${H.esc(x)}</button>`;
  $("#sfEx").innerHTML = `<span class="sfextitle">Prueba:</span>${EXAMPLES.map(chip).join("")}<button type="button" class="sfmore" id="sfExMore">Más ejemplos</button>`;
  $("#showExamples").onclick = () => {
    $("#sfEx").hidden = false; $("#showExamples").hidden = true;
    $("#sfEx").querySelector("button")?.focus();
  };
  $("#sfEx").addEventListener("click", e => {
    if (e.target.closest("#sfExMore")) { const open = $("#sfEx").classList.toggle("all"); $("#sfEx").querySelectorAll(".extra").forEach(b => { b.hidden = !open; }); $("#sfExMore").textContent = open ? "Menos" : "Más ejemplos"; return; }
    const b = e.target.closest("[data-sfex]"); if (b) { $("#sfQ").value = b.dataset.sfex; runText(b.dataset.sfex); }
  });
  $("#sfForm").addEventListener("submit", e => { e.preventDefault(); runText($("#sfQ").value); });
  $("#sfSort").addEventListener("change", () => { if (st.q) runQuery(st.q); });
  $("#sfLegal").addEventListener("change", () => { if (st.q) runQuery(st.q); });
  $("#sfAI").addEventListener("click", refineAI);
  $("#sfMore").addEventListener("click", () => { st.shown += 40; paint(); });
  $("#sfTabRes").addEventListener("click", () => setTab("res"));
  $("#sfTabFav").addEventListener("click", () => setTab("fav"));
  $("#sfUnd").addEventListener("submit", e => { e.preventDefault(); const v = $("#sfRaw").value.trim(); if (v) { st.aiNote = ""; runQuery(v, { manual: true }); } });
  // Al marcar o quitar una favorita (desde la ficha), se actualiza el contador y las estrellas.
  Favs.onChange(() => { renderFavCount(); if (!$("#view-buscar").hidden) { if (st.tab === "fav") showFavs(); else paint(); } });
  renderFavCount();
}
export function showFinder() {
  renderFavCount();
  if (!st.text && !st.list.length) $("#sfQ").focus({ preventScroll: true });
}

function setTab(t) {
  st.tab = t;
  $("#sfTabRes").setAttribute("aria-selected", String(t === "res"));
  $("#sfTabFav").setAttribute("aria-selected", String(t === "fav"));
  $("#sfUnd").hidden = t === "fav" || !st.q;
  if (t === "fav") showFavs(); else paint();
}
function renderFavCount() { const n = Favs.count(); $("#sfFavN").textContent = n ? `(${n})` : ""; }

/* ---------- buscar ---------- */
function runText(text) {
  text = String(text || "").trim(); if (!text) return;
  st.text = text; st.aiNote = "";
  const r = toScryfall(text);
  st.parsed = r;
  runQuery(r.q);
}
async function runQuery(q, { manual = false } = {}) {
  const my = ++st.seq;
  st.q = q; st.shown = 40;
  if (st.tab !== "res") setTab("res");
  renderUnderstood(manual);
  $("#sfGrid").innerHTML = ""; $("#sfMore").hidden = true; $("#sfCount").textContent = "";
  $("#sfStatus").innerHTML = H.thinking("Buscando en Scryfall…");
  const order = $("#sfSort").value, full = `${q}${$("#sfLegal").checked ? " legal:commander game:paper" : ""}`;
  try {
    const list = await SF.search(full, { order, dir: order === "released" ? "desc" : order === "usd" || order === "cmc" ? "asc" : "", pages: 1 });
    if (my !== st.seq) return;
    st.list = list; $("#sfStatus").innerHTML = "";
    paint();
  } catch (e) {
    if (my !== st.seq) return;
    st.list = [];
    $("#sfStatus").innerHTML = `<span class="no">No se pudo buscar: ${H.esc(e.message || e)}. Si has editado la búsqueda de Scryfall, revisa la sintaxis.</span>`;
  }
}
// Qué se ha entendido (en pastillas) y la búsqueda de Scryfall, que se puede editar.
function renderUnderstood(manual) {
  const r = st.parsed, box = $("#sfUnd");
  const KIND = { color: "Colores", effect: "Hace", type: "Tipo", tribe: "Tribu", cost: "Coste", price: "Precio", stat: "Fuerza", raw: "Scryfall", name: "Nombre" };
  const chips = !manual && r ? r.parts.map(p => `<span class="sfpart k-${p.kind}"><span>${KIND[p.kind] || ""}</span>${H.esc(p.label)}</span>`).join("") : "";
  box.innerHTML = `${st.aiNote ? `<p class="sfai">✦ ${H.esc(st.aiNote)}</p>` : ""}
    ${chips ? `<div class="sfparts"><span class="eyebrow">He entendido</span>${chips}</div>` : ""}
    ${!manual && r && r.rest.length ? `<p class="muted small" style="margin:0">No he entendido: «${H.esc(r.rest.join(" "))}». Prueba a decirlo de otra forma, o pulsa «Afinar con IA».</p>` : ""}
    <details class="sfraw"${manual ? " open" : ""}><summary>Búsqueda de Scryfall (para afinarla a mano)</summary>
      <form class="row" style="margin-top:6px"><input type="text" id="sfRaw" value="${H.esc(st.q)}" spellcheck="false" aria-label="Búsqueda de Scryfall">
        <button class="btn sm">Buscar así</button>
        <a class="btn sm" target="_blank" rel="noopener" href="${H.esc(SF.searchURL(st.q + ($("#sfLegal").checked ? " legal:commander" : "")))}">Ver en Scryfall</a></form></details>`;
  box.hidden = false;
}
function tile(c) {
  const e = H.esc, fav = Favs.has(c.name);
  return `<div class="gcard sfc">
    <button class="vcard" data-name="${e(c.name)}" aria-label="Ver ${e(c.name)}">${c.img ? `<img src="${e(c.img)}" alt="" loading="lazy">` : `<span class="noimg">${e(c.name)}</span>`}${fav ? '<span class="sfstar" title="En favoritas">★</span>' : ""}</button>
    <div class="gmeta"><button class="cn" data-name="${e(c.name)}">${e(c.name)}</button>
      <div class="gbadges"><span class="gb" title="Puesto en EDHREC (lo jugada que es en Commander)">${c.rank >= 99999 ? "sin ranking" : "#" + c.rank}</span><span class="gb">${cardMoney(c)}</span>${c.gc ? '<span class="gb gc">GC</span>' : ""}</div></div></div>`;
}
function paint() {
  if (st.tab !== "res") return;
  const grid = $("#sfGrid"), list = st.list;
  $("#sfEx").hidden = !!st.q;
  $("#showExamples").hidden = !st.q;
  $("#sfUnd").hidden = !st.q;
  if (!st.q) { grid.innerHTML = '<p class="muted">Escribe qué buscas o pulsa uno de los ejemplos.</p>'; $("#sfCount").textContent = ""; $("#sfMore").hidden = true; return; }
  $("#sfCount").textContent = list.length ? `${list.length >= 175 ? "Las 175 primeras" : list.length + (list.length === 1 ? " carta" : " cartas")}` : "";
  grid.innerHTML = list.slice(0, st.shown).map(tile).join("")
    || '<p class="muted">Ninguna carta cumple todo eso. Prueba a quitar alguna condición, quitar «Solo legales en Commander» o pulsa «Afinar con IA».</p>';
  $("#sfMore").hidden = list.length <= st.shown;
}

/* ---------- favoritas ---------- */
async function showFavs() {
  const grid = $("#sfGrid"), favs = Favs.list();
  $("#sfUnd").hidden = true; $("#sfMore").hidden = true;
  $("#sfCount").textContent = favs.length ? `${favs.length} ${favs.length === 1 ? "favorita" : "favoritas"}` : "";
  if (!favs.length) { grid.innerHTML = '<p class="muted">Aún no tienes favoritas. Abre una carta y pulsa «☆ Favorita» para guardarla aquí. Si has iniciado sesión, se guardan también en la nube.</p>'; return; }
  const missing = favs.map(f => f.name).filter(n => !SF.cached(n));
  if (missing.length) { grid.innerHTML = H.thinking("Cargando tus favoritas…"); await SF.collection(missing, { fuzzyLimit: 5 }).catch(() => {}); if (st.tab !== "fav") return; }
  grid.innerHTML = favs.map(f => SF.cached(f.name)).filter(Boolean).map(tile).join("");
}

/* ---------- afinar con IA ---------- */
async function refineAI() {
  const text = ($("#sfQ").value || st.text || "").trim();
  const box = $("#sfStatus");
  if (!text) { $("#sfQ").focus(); return; }
  if (!(await H.aiReady(box))) return;
  const auto = toScryfall(text);
  box.innerHTML = H.thinking("Claude está entendiendo la petición…");
  const prompt = `Eres experto en Magic: The Gathering y en la sintaxis de búsqueda de Scryfall (https://scryfall.com/docs/syntax).
Convierte esta petición de un jugador de Commander en UNA búsqueda de Scryfall que encuentre exactamente lo que pide.
Petición: «${text}»
Interpretación automática (puede estar mal o incompleta): ${auto.q || "(ninguna)"}
Reglas: usa id<= para los colores (cartas que caben en un mazo de esos colores; Gruul = rg, Dimir = ub, etc.); describe lo que hace la carta con o:"…" u o:/regex/ sobre el texto de reglas en inglés; usa t:, mv, pow, keyword: cuando toque. No añadas legal:commander ni game:paper (ya se añaden). No uses order:.
Responde SOLO con JSON: {"query":"la búsqueda de Scryfall","explicacion":"1 frase en español: qué vas a buscar"}`;
  try {
    const r = await AI.askJSON(prompt, { effort: "low", action: "buscador" });
    const q = String(r.query || "").trim();
    if (!q) throw new Error("La IA no ha devuelto ninguna búsqueda.");
    st.text = text; st.parsed = null; st.aiNote = String(r.explicacion || "Búsqueda escrita por la IA.");
    runQuery(q, { manual: true });
  } catch (e) { box.innerHTML = `<span class="no">${H.esc(AI.errMsg(e))}</span>`; }
}
