import * as Cloud from "./cloud.js";
import { CHANGELOG } from "./changelog.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export function draft(date) {
  // Resumen editorial de las entregas públicas del día. Añade posteriores novedades del mismo día.
  if (date === "2026-12-21") {
    const more = CHANGELOG.filter(x => x.fecha === date && x.id > 103 && !x.ia && !x.internal && x.ir !== "#admin");
    const text = `¡Hola!

¿Tienes comandante, pero aún no sabes cómo montar el mazo? En Construir → Inspirarme ya puedes ver listas de Forja y Archidekt, explorar las cartas por tipo y guardar una copia para adaptarla a tu estilo.

Prueba a combinar dos temáticas, como Vampiros y Agresivo. Puedes pedir que el mazo incluya las dos o cualquiera de ellas, y afinar por bracket y presupuesto. En Archidekt, el precio se calcula al abrir la lista.

https://forjaedh.com/#inspirarme

También hemos renovado Mi colección. Ahora puedes alternar entre galería y lista, ajustar las copias y filtrar por tipo o identidad de color. Encontrarás tus Deseos en una pestaña propia.

https://forjaedh.com/#coleccion

¡Nos vemos en la mesa!
Forja EDH`;
    return {subject:"Encuentra mazos para tu comandante y estrena la galería de Forja EDH",
      content:text.replace("¡Nos vemos en la mesa!", () => more.map(x => x.titulo + "\n" + x.texto + "\nhttps://forjaedh.com/" + (x.ir || "#novedades") + "\n\n").join("") + "¡Nos vemos en la mesa!")};
  }
  const entries = CHANGELOG.filter(x => x.fecha === date && !x.ia && !x.internal && x.ir !== "#admin");
  const lines = entries.map(x => x.titulo + "\n" + x.texto + "\nhttps://forjaedh.com/" + (x.ir || "#novedades"));
  const day = date.split("-").reverse().join("/");
  return {subject:"Novedades de Forja EDH · " + day, content:lines.length ?
    "¡Hola!\n\nEstas son las novedades del " + day + " en Forja EDH.\n\n" + lines.join("\n\n") + "\n\n¡Nos vemos en la mesa!\nForja EDH" : ""};
}

export function mountMail(root) {
  root.innerHTML = `<details><summary style="cursor:pointer"><b>Correo de novedades</b></summary>
    <p class="muted small">Solo recibirán el correo las cuentas verificadas que se hayan suscrito. Los códigos de acceso no cambian.</p>
    <div class="row"><label class="f">Fecha de las novedades<input type="date" id="mailDate"></label>
    <button class="btn sm" id="mailDraft">Preparar resumen</button></div>
    <label class="f">Asunto<input id="mailSubject" maxlength="150"></label>
    <label class="f">Contenido<textarea id="mailContent" rows="11" maxlength="10000"></textarea></label>
    <details><summary>Vista previa del correo</summary><h4 id="mailTitle"></h4>
    <div style="white-space:pre-wrap;overflow-wrap:anywhere" id="mailPreview"></div>
    <p class="small muted">Se incluirá un enlace personal de baja.</p></details>
    <p id="mailStats" role="status"></p>
    <div class="row"><button class="btn sm" id="mailReview">Revisar destinatarios</button>
    <button class="btn sm" id="mailTest" disabled>Enviarme una prueba</button>
    <button class="btn primary" id="mailSend" disabled>Enviar a suscriptores</button>
    <button class="btn" id="mailPause" hidden>Pausar</button></div>
    <p id="mailStatus" role="status" class="small"></p></details>`;
  const el = key => root.querySelector("#mail"+key);
  const owner = Cloud.state().user?.id;
  const draftKey = "forja-mail-draft-" + owner;
  function saveDraft() {
    try { sessionStorage.setItem(draftKey, JSON.stringify({date:el("Date").value,...values()})); } catch {}
  }
  let busy = false, stop = false, checked, edited = false;
  const values = () => ({subject:el("Subject").value.trim(),content:el("Content").value.trim()});
  function controls() {
    for (const id of ["Subject","Content","Date","Draft","Review"]) el(id).disabled = busy;
    el("Test").disabled = busy || !checked?.ready;
    const count = checked?.total ? checked.waiting : checked?.eligible;
    el("Send").disabled = busy || !checked?.ready || !count;
    el("Send").textContent = checked?.total && count ? "Continuar con " + count : "Enviar a suscriptores";
  }
  function preview() {
    checked = null; controls();
    el("Title").textContent = values().subject;
    el("Preview").textContent = values().content;
    el("Stats").textContent = el("Status").textContent = "";
  }
  function prepare() {
    if (!el("Date").value || (edited && !confirm("¿Sustituir el borrador por las novedades de esta fecha?"))) return;
    const d = draft(el("Date").value);
    el("Subject").value = d.subject; el("Content").value = d.content;
    edited = false; preview();
    if (!d.content) el("Status").textContent = "No hay novedades públicas para ese día.";
  }
  el("Date").value = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid"}).format(new Date());
  el("Draft").onclick = () => { prepare(); saveDraft(); };
  el("Subject").oninput = el("Content").oninput = () => { edited = true; preview(); saveDraft(); };
  prepare();
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey));
    if (saved && saved.date === el("Date").value) {
      el("Subject").value = saved.subject; el("Content").value = saved.content; edited = true; preview();
    }
  } catch {}
  function stats(s) {
    el("Stats").textContent = "Remitente: " + (checked?.from || "sin configurar") + " · Suscripciones activas: " + s.eligible +
      (s.total ? " · Aceptados por el servidor: " + s.sent + " · Pendientes: " + s.waiting + " · Bajas: " + s.skipped + " · Por verificar: " + s.uncertain : "");
  }
  // Un envío se identifica por su asunto y contenido: si ya se usaron y no queda nadie pendiente,
  // «Enviar» se queda sin destinatarios (no repite entregas ni añade suscripciones posteriores).
  function used(s) {
    if (!s.total || s.waiting) return "";
    const doubtful = s.uncertain ? " y " + s.uncertain + " por verificar" : "";
    return "Este asunto y contenido ya se usaron en un envío (" + s.sent + " aceptados" + doubtful +
      "), así que no se repite a nadie. Para un envío nuevo a las " + s.eligible + " suscripciones activas, cambia el asunto o el contenido y vuelve a revisar.";
  }
  async function request(action,expected) {
    const token = await Cloud.accessToken();
    if (!token || Cloud.state().user?.id !== owner) throw Error("Inicia sesión de nuevo.");
    const r = await fetch("/api/novedades",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify({action,...values(),expected})});
    const result = await r.json();
    if (!r.ok) throw Error(result.error || "No se pudo completar la operación.");
    return result;
  }
  async function run(action) {
    if (busy) return;
    if (!values().subject || !values().content) { el("Status").textContent="Escribe el asunto y el contenido."; return; }
    busy = true; stop = false; controls(); el("Status").textContent="Comprobando…";
    try {
      if (action === "review") {
        checked = await request(action); stats(checked);
        el("Status").textContent = !checked.ready ? "Falta configurar el servidor de correo." : used(checked) || "Puedes enviarte una prueba antes de publicar.";
      } else if (action === "test") {
        await request("test"); el("Status").textContent="Prueba aceptada para tu cuenta de administrador.";
      } else {
        const count = checked.total ? checked.waiting : checked.eligible;
        if (!confirm("Enviar «"+values().subject+"» desde "+checked.from+" a "+count+" suscriptores. ¿Confirmas el envío?")) {
          el("Status").textContent="Envío cancelado."; return;
        }
        saveDraft();
        let s = await request("start",count);
        el("Pause").hidden = false; el("Status").textContent="Enviando. Mantén esta pantalla abierta.";
        while (s.waiting && !stop && root.isConnected && location.hash === "#admin") {
          s = await request("next"); stats(s);
          if (s.waiting) await new Promise(resolve=>setTimeout(resolve,1000));
        }
        Object.assign(checked,s); stats(s);
        el("Status").textContent=s.waiting ? "En pausa. Conserva el mismo asunto y contenido para continuar." : "Proceso terminado. Revisa los totales.";
      }
    } catch (e) { checked = null; el("Status").textContent=e.message || "Error de conexión. Revisa el estado antes de continuar."; }
    finally { busy = false; el("Pause").hidden = true; controls(); }
  }
  el("Review").onclick=()=>run("review");
  el("Test").onclick=()=>run("test");
  el("Send").onclick=()=>run("send");
  el("Pause").onclick=()=>{ stop=true; };
}

export async function preference(box) {
  const db = Cloud.db();
  if (!db) return;
  const {data,error} = await db.rpc("forja_news_preference",{opt:null});
  if (error || !box.isConnected) return;
  box.innerHTML = '<label class="chk"><input type="checkbox"> Recibir por correo las novedades de Forja EDH</label><small role="status"></small>';
  const input = box.querySelector("input"), status = box.querySelector("small");
  input.checked = !!data;
  input.onchange = async () => {
    input.disabled = true;
    const r = await db.rpc("forja_news_preference",{opt:input.checked});
    input.checked = r.error ? !input.checked : !!r.data;
    status.textContent = r.error ? "No se pudo guardar." : input.checked ? "Suscripción activada." : "Suscripción cancelada.";
    input.disabled = false;
  };
}

export function unsubscribe() {
  const code = /^#baja-correo\/([0-9a-f-]{36})$/i.exec(location.hash)?.[1];
  if (!code) return;
  const dialog = document.createElement("dialog");
  dialog.className="panel";
  dialog.innerHTML='<h3>Dejar de recibir novedades</h3><p role="status">Seguirás recibiendo los códigos de acceso.</p><div class="row"><button class="btn primary">Confirmar baja</button><button class="btn">Cerrar</button></div>';
  document.body.append(dialog); dialog.showModal();
  dialog.onclose=()=>{ dialog.remove(); history.replaceState(null,"",location.pathname+"#inicio"); };
  dialog.querySelector("button:last-child").onclick=()=>dialog.close();
  const button=dialog.querySelector("button");
  button.onclick=async()=>{
    button.disabled=true;
    try {
      const r=await fetch(SUPABASE_URL+"/rest/v1/rpc/forja_news_stop",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:JSON.stringify({code})});
      if (!r.ok) throw Error();
      dialog.querySelector("p").textContent="Baja procesada. Puedes cerrar esta ventana."; button.hidden=true;
    } catch { button.disabled=false; dialog.querySelector("p").textContent="No se pudo confirmar. Vuelve a intentarlo."; }
  };
}
