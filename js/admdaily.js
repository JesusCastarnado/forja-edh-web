// Admin → «Comandante del día»: la cola de los próximos días (lo programado y lo que elegiría la web sola),
// cambiar o quitar el de cualquier día (también el de hoy, que se ve al momento) y aceptar las propuestas
// que llegan por Sugerencias. Lo programado está en la tabla daily_commanders de Supabase (supabase/schema.sql).
import * as Cloud from "./cloud.js";
import * as SF from "./scryfall.js";
import { dayKey, addDays, autoPick, KIND } from "./daily.js";
import { CMD_PAGE } from "./feedback.js";

const $ = s => document.querySelector(s);
let H = null;
let span = 14, until = "", rows = new Map(), autos = new Map(), props = [], editing = null, err = "", seq = 0;

const today = () => dayKey();
const lastDay = () => until || addDays(today(), span - 1);
const missingTable = e => /PGRST205|42P01|daily_commanders/.test(String((e && e.message) || e) + (e && e.code));
const label = day => {
  const t = today();
  if (day === t) return "Hoy";
  if (day === addDays(t, 1)) return "Mañana";
  return new Date(day + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
};
const longDate = day => new Date(day + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
// «Comandante del día: X\nPor qué: Y» (lo que guarda Sugerencias).
const parseProp = f => { const m = /^Comandante del día:\s*(.+)\n(?:Por qué:\s*)?([\s\S]*)$/.exec(f.text || ""); return m ? { name: m[1].trim(), reason: m[2].trim() } : { name: "", reason: f.text || "" }; };
// El primer día libre a partir de mañana.
function nextFree() { let d = addDays(today(), 1); while (rows.has(d)) d = addDays(d, 1); return d; }

export function initAdmDaily(helpers) {
  H = helpers;
  const root = $("#view-admin");
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-dly]"); if (!b) return;
    const a = b.dataset.dly, day = b.dataset.day;
    if (a === "span") { span = +b.dataset.n; until = ""; load(); }
    else if (a === "reload") load();
    else if (a === "edit") { editing = { day, ...(rows.get(day) || { name: "", reason: "", author: "" }) }; render(); }
    else if (a === "cancel") { editing = null; render(); }
    else if (a === "save") saveEdit();
    else if (a === "auto" && confirm(`¿Quitar el comandante elegido para ${longDate(day)}? Ese día lo elegirá la web sola.`)) remove(day);
    else if (a === "queue" || a === "queueday") {
      const p = props.find(x => String(x.id) === b.dataset.id); if (!p) return;
      const when = a === "queue" ? nextFree() : (($(`[data-dlydate="${p.id}"]`) || {}).value || "");
      if (!when) { H.toast("Elige un día"); return; }
      if (rows.has(when) && !confirm(`El ${longDate(when)} ya tiene a ${rows.get(when).name}. ¿Sustituirlo?`)) return;
      const { name, reason } = parseProp(p);
      save({ day: when, name, reason, author: p.author || "", feedback_id: p.id });
    }
    else if (a === "dismiss" && confirm("¿Descartar esta propuesta? Seguirá en Sugerencias como «Descartada».")) dismiss(b.dataset.id);
  });
  root.addEventListener("change", e => {
    if (e.target.id === "dlyUntil") { until = e.target.value && e.target.value >= today() ? e.target.value : ""; load(); }
  });
}

export async function loadAdmDaily() { await load(); }
async function load() {
  const my = ++seq, box = $("#admDaily"); if (!box) return;
  box.innerHTML = `<h3 style="margin:0">Comandante del día</h3>${H.thinking("Cargando la cola…")}`;
  const db = Cloud.db();
  const [sch, fb] = await Promise.all([
    db.from("daily_commanders").select("day,name,reason,author,feedback_id").gte("day", today()).lte("day", addDays(lastDay(), 60)).order("day"),
    db.from("feedback").select("id,at,author,text,status").eq("page", CMD_PAGE).in("status", ["nueva", "vista"]).order("at", { ascending: true }).limit(100),
  ]);
  if (my !== seq) return;
  err = sch.error ? (missingTable(sch.error) ? "missing" : sch.error.message) : "";
  rows = new Map((sch.data || []).map(r => [r.day, r]));
  props = fb.data || [];
  render();
  // Lo que elegiría la web sola, día a día (va apareciendo).
  autos = new Map();
  for (let d = today(); d <= lastDay(); d = addDays(d, 1)) {
    if (rows.has(d)) continue;
    const p = await autoPick(d).catch(() => null);
    if (my !== seq) return;
    autos.set(d, p); if (!editing) render();
  }
}

function render() {
  const box = $("#admDaily"); if (!box) return;
  const e = H.esc, t = today();
  const spanBtn = n => `<button class="btn sm" data-dly="span" data-n="${n}" aria-pressed="${!until && span === n}">${n} días</button>`;
  if (err === "missing") {
    box.innerHTML = `<h3 style="margin:0">Comandante del día</h3><p class="lo small">Falta la tabla <code>daily_commanders</code> en Supabase. Ejecuta <code>supabase/schema.sql</code> en el SQL Editor (se puede ejecutar entero otra vez: no borra nada) y pulsa Actualizar.</p><div class="row"><button class="btn sm" data-dly="reload">Actualizar</button></div>`;
    return;
  }
  const days = []; for (let d = t; d <= lastDay(); d = addDays(d, 1)) days.push(d);
  const row = d => {
    const r = rows.get(d), a = autos.get(d);
    if (editing && editing.day === d) return `<div class="dly-row editing">
      <div class="dly-date">${e(label(d))}</div>
      <div class="dly-form">
        <div class="ac"><input id="dlyName" value="${e(editing.name)}" maxlength="141" autocomplete="off" placeholder="Comandante (nombre en inglés)" aria-label="Comandante"></div>
        <input id="dlyReason" value="${e(editing.reason)}" maxlength="300" placeholder="Por qué (sale en la portada)" aria-label="Por qué">
        <input id="dlyAuthor" value="${e(editing.author || "")}" maxlength="40" placeholder="Propuesto por (opcional)" aria-label="Propuesto por">
        <div class="row"><button class="btn primary sm" data-dly="save" data-day="${d}">Guardar</button><button class="btn sm" data-dly="cancel">Cancelar</button></div>
      </div></div>`;
    const c = r ? SF.cached(r.name) : a && a.c;
    const name = r ? r.name : a ? a.c.name : "", reason = r ? r.reason : a ? a.reason : "";
    return `<div class="dly-row${r ? " set" : ""}${d === t ? " today" : ""}">
      <div class="dly-date">${e(label(d))}</div>
      ${c && c.art ? `<img class="dly-art" alt="" src="${e(c.art)}" loading="lazy">` : '<span class="dly-art"></span>'}
      <div class="dly-what">${name ? `<b>${e(name)}</b>` : `<span class="muted">${autos.has(d) ? "Sin conexión con Scryfall" : "Calculando…"}</span>`}
        <span class="tag${r ? " syn" : ""}">${r ? "Elegido" : a ? "Automático · " + e(KIND[a.kind] || "") : "Automático"}</span>
        ${reason ? `<div class="muted small">${e(reason)}</div>` : ""}${r && r.author ? `<div class="muted small">Propuesto por ${e(r.author)}</div>` : ""}</div>
      <div class="dly-act"><button class="btn sm" data-dly="edit" data-day="${d}">${r ? "Cambiar" : "Elegir"}</button>${r ? `<button class="btn sm" data-dly="auto" data-day="${d}">Automático</button>` : ""}</div>
    </div>`;
  };
  const later = [...rows.keys()].filter(d => d > lastDay()).length;
  box.innerHTML = `
    <div class="row between"><h3 style="margin:0">Comandante del día</h3>
      <span class="row"><span class="seg">${spanBtn(7)}${spanBtn(14)}${spanBtn(30)}${spanBtn(60)}</span>
        <label class="f inline small" for="dlyUntil">Hasta <input type="date" id="dlyUntil" min="${t}" value="${e(until)}"></label>
        <button class="btn sm" data-dly="reload">Actualizar</button></span></div>
    <p class="muted small" style="margin:0">Lo que verá la gente en Inicio cada día. «Elegir» o «Cambiar» fija uno para ese día (el de hoy cambia al momento); «Automático» lo devuelve a la elección de la web (novedades, populares y curiosos).${err ? ` <span class="no">${e(err)}</span>` : ""}</p>
    ${props.length ? `<div class="dly-props"><h4 class="simh" style="margin-top:4px">Propuestas pendientes (${props.length})</h4>
      ${props.map(p => { const x = parseProp(p); return `<div class="dly-prop">
        <div><b>${e(x.name || "—")}</b> <span class="muted small">· ${e(p.author || "Anónimo")} · ${new Date(p.at).toLocaleDateString("es-ES")}</span><div class="small">${e(x.reason)}</div></div>
        <div class="row"><button class="btn primary sm" data-dly="queue" data-id="${p.id}" title="El primer día libre a partir de mañana">Añadir a la cola (${e(label(nextFree()))})</button>
          <input type="date" data-dlydate="${p.id}" min="${t}" aria-label="Día para esta propuesta"><button class="btn sm" data-dly="queueday" data-id="${p.id}">Para ese día</button>
          <button class="btn sm" data-dly="dismiss" data-id="${p.id}">Descartar</button></div></div>`; }).join("")}</div>` : ""}
    <div class="dly-list">${days.map(row).join("")}</div>
    ${later ? `<p class="muted small" style="margin:0">Y ${later} día${later === 1 ? "" : "s"} más elegido${later === 1 ? "" : "s"} después del ${e(label(lastDay()))}.</p>` : ""}`;
  if (editing) {
    const inp = $("#dlyName");
    H.attachAC(inp, { query: q => `is:commander game:paper ${q}`, onPick: (c, i) => { i.value = c.name; $("#dlyReason").focus(); } });
    inp.focus();
  }
}

async function saveEdit() {
  const name = $("#dlyName").value.trim(), reason = $("#dlyReason").value.trim(), author = $("#dlyAuthor").value.trim();
  if (name.length < 2) { H.toast("Escribe el comandante"); $("#dlyName").focus(); return; }
  await save({ day: editing.day, name, reason, author, feedback_id: editing.feedback_id || null });
}
async function save({ day, name, reason, author, feedback_id = null }) {
  await SF.collection([name]).catch(() => {});
  const c = SF.cached(name);
  if (!c) { H.toast(`No encuentro «${name}» en Scryfall`); return; }
  if (!c.isCmd && !confirm(`${c.name} no parece poder ser comandante. ¿Guardarlo igualmente?`)) return;
  const { error } = await Cloud.db().from("daily_commanders").upsert({ day, name: c.name, reason: reason.slice(0, 300), author: author.slice(0, 40), feedback_id, updated: new Date().toISOString() });
  if (error) { H.toast("No se pudo guardar: " + error.message); return; }
  if (feedback_id) await Cloud.db().from("feedback").update({ status: "hecha", reply: `¡Gracias! ${c.name} saldrá como comandante del día el ${longDate(day)}.` }).eq("id", feedback_id);
  editing = null;
  H.toast(`${c.name}: ${label(day).toLowerCase() === "hoy" ? "ya es el comandante de hoy" : "programado para el " + longDate(day)}`);
  if (day === today()) H.onToday && H.onToday();
  load();
}
async function remove(day) {
  const { error } = await Cloud.db().from("daily_commanders").delete().eq("day", day);
  if (error) { H.toast("No se pudo: " + error.message); return; }
  H.toast(`${label(day)}: vuelve a elegirlo la web`);
  if (day === today()) H.onToday && H.onToday();
  load();
}
async function dismiss(id) {
  const { error } = await Cloud.db().from("feedback").update({ status: "descartada" }).eq("id", id);
  if (error) { H.toast("No se pudo: " + error.message); return; }
  load();
}
