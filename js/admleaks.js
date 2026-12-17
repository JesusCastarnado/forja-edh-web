// Admin → «Mazos filtrados»: añadir (pegando la lista o un enlace de Archidekt) y quitar los mazos completos
// que salen en Filtraciones → Mazos. Están en la tabla leaked_decks de Supabase (supabase/schema.sql).
import * as Cloud from "./cloud.js";
import * as A from "./analysis.js";
import * as Ex from "./exchange.js";
import * as SF from "./scryfall.js";
import { leakedDecks, forgetLeakedDecks } from "./leaks.js";

const $ = s => document.querySelector(s);
let H = null; // utilidades de app.js: esc, toast, thinking, buildDeck
let rows = [], err = "", busy = false;
const missingTable = e => /PGRST205|42P01|leaked_decks/.test(String((e && e.message) || e) + (e && e.code));

export function initAdmLeaks(helpers) {
  H = helpers;
  const root = $("#view-admin");
  root.addEventListener("submit", e => { if (e.target.id === "lkAddForm") { e.preventDefault(); add(); } });
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-alk]"); if (!b) return;
    const r = rows.find(x => String(x.id) === b.dataset.id);
    if (b.dataset.alk === "del" && r && confirm(`¿Quitar «${r.name}» de Filtraciones? No se puede deshacer.`)) remove(r.id);
  });
}

export async function loadAdmLeaks() {
  const box = $("#admLeaks"); if (!box) return;
  box.innerHTML = `<h3 style="margin:0">Mazos filtrados</h3>${H.thinking("Cargando…")}`;
  const { data, error } = await Cloud.db().from("leaked_decks").select("id,name,set_name,cmds,source,note,added").order("added", { ascending: false }).limit(200);
  rows = data || []; err = error ? (missingTable(error) ? "missing" : error.message) : "";
  render();
  // Sugerencias para «Colección»: las que aún no han salido.
  SF.upcomingSets().then(sets => { const dl = $("#lkSets"); if (dl) dl.innerHTML = sets.map(s => `<option value="${H.esc(s.name)}"></option>`).join(""); }).catch(() => {});
}

function render() {
  const e = H.esc, box = $("#admLeaks"); if (!box) return;
  if (err === "missing") { box.innerHTML = '<h3 style="margin:0">Mazos filtrados</h3><p class="lo">Falta la tabla <code>leaked_decks</code>: ejecuta <code>supabase/schema.sql</code> en el editor SQL de Supabase.</p>'; return; }
  box.innerHTML = `<div class="row between"><h3 style="margin:0">Mazos filtrados</h3><a class="small" href="#filtraciones/mazos">Ver en Filtraciones</a></div>
    <p class="muted small" style="margin:0">Los mazos completos que salen en Filtraciones → Mazos. Pega la lista (como en Analizar, con el comandante) o el enlace de un mazo público de Archidekt.</p>
    ${err ? `<p class="no">No se pudieron leer: ${e(err)}</p>` : ""}
    <form class="lkadd" id="lkAddForm" autocomplete="off">
      <label class="f">Nombre del mazo<input type="text" id="lkName" maxlength="80" placeholder="Si lo dejas vacío, el del comandante"></label>
      <label class="f">Colección<input type="text" id="lkSetName" maxlength="80" list="lkSets" placeholder="Ej.: Nauctis Commander"><datalist id="lkSets"></datalist></label>
      <label class="f">Fuente (enlace)<input type="url" id="lkSource" maxlength="300" placeholder="https://…"></label>
      <label class="f">Nota<input type="text" id="lkNote" maxlength="300" placeholder="Opcional: «sin confirmar», «lista oficial»…"></label>
      <label class="f lkwide">Lista o enlace de Archidekt<textarea id="lkText" rows="6" spellcheck="false" placeholder="1 Nombre del comandante&#10;&#10;1 Sol Ring&#10;…"></textarea></label>
      <div class="row lkwide"><button class="btn primary" ${busy ? "disabled" : ""}>Añadir mazo filtrado</button><span class="status" id="lkAddStatus"></span></div>
    </form>
    ${rows.map(r => `<div class="lkrow"><div style="min-width:0"><a href="#filtraciones/mazo/${e(r.id)}"><b>${e(r.name)}</b></a>
      <div class="muted small">${e((r.cmds || []).join(" + ") || "Sin comandante")}${r.set_name ? " · " + e(r.set_name) : ""} · ${e(new Date(r.added).toLocaleDateString("es-ES"))}</div></div>
      <button class="btn sm danger" data-alk="del" data-id="${e(r.id)}">Quitar</button></div>`).join("") || '<p class="muted small" style="margin:0">Aún no has añadido ninguno.</p>'}`;
}

async function add() {
  const status = $("#lkAddStatus"), say = h => { status.innerHTML = h; };
  let text = $("#lkText").value.trim(), name = $("#lkName").value.trim();
  const source = $("#lkSource").value.trim(), setName = $("#lkSetName").value.trim(), note = $("#lkNote").value.trim();
  if (!text) { say('<span class="no">Pega la lista del mazo.</span>'); return; }
  const btn = $("#lkAddForm button"); btn.disabled = busy = true;
  say('<span class="spin"></span><span>Buscando las cartas…</span>');
  try {
    const link = Ex.deckLink(text);
    if (link && link.site === "moxfield") throw new Error(Ex.MOXFIELD_HELP);
    if (link) { const r = await Ex.fromArchidekt(link.id); text = r.text; if (!name) name = r.name; }
    const deck = await H.buildDeck(text);
    if (!deck.cmds.length) throw new Error("No encuentro el comandante. Ponlo en un bloque «Commander» o como última línea, separado por una línea en blanco.");
    const s = A.analyze(deck);
    const row = {
      name: (name || deck.cmds.map(c => c.name).join(" + ")).slice(0, 80), set_name: setName.slice(0, 80),
      cmds: deck.cmds.map(c => c.name), text: text.slice(0, 20000), source: /^https?:\/\//i.test(source) ? source.slice(0, 300) : "", note: note.slice(0, 300),
      stats: { total: s.total, price: Math.round(s.usd), usd: Math.round(s.usd), eur: Math.round(s.eur), bracket: s.bracket, grade: s.grade, ci: s.ci, art: deck.cmds[0].art || "" },
    };
    const { error } = await Cloud.db().from("leaked_decks").insert(row);
    if (error) throw new Error(missingTable(error) ? "Falta la tabla leaked_decks: ejecuta supabase/schema.sql en Supabase." : error.message);
    forgetLeakedDecks();
    H.toast(`«${row.name}» ya sale en Filtraciones` + (deck.unknown.length ? ` (${deck.unknown.length} sin encontrar en Scryfall)` : ""));
    busy = false; await loadAdmLeaks(); await leakedDecks(true);
  } catch (e) {
    btn.disabled = busy = false; say(`<span class="no">${H.esc(e.message || e)}</span>`);
  }
}

async function remove(id) {
  const { error } = await Cloud.db().from("leaked_decks").delete().eq("id", id);
  if (error) { H.toast("No se pudo quitar: " + error.message); return; }
  forgetLeakedDecks(); H.toast("Mazo quitado de Filtraciones"); loadAdmLeaks();
}
