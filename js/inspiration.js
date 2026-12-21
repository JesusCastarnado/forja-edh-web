import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import * as Cloud from "./cloud.js";
import * as Decks from "./decks.js";
import { slugOf } from "./edhrec.js";
import { exportText, fromArchidekt } from "./exchange.js";
import { guidedNames, editInGuided } from "./guided.js";
import { createGallery } from "./gallery.js";
import { refine } from "./brkcache.js";
import { money } from "./currency.js";

const $ = id => document.getElementById("ins" + id);

const link = (url, label) => `<a class="btn sm" href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;

async function average(slug, names) {
  const r = await fetch("/api/edhrec?medio=1&c=" + slug);
  if (!r.ok) throw new Error("No hay mazo medio disponible. Puedes pegar una lista.");
  const j = await r.json(), d = j.deck || j;
  const rows = Array.isArray(d.cards) ? d.cards : Object.values(d.cards || {}).flat();
  if (!rows.length) throw new Error("EDHREC no ha enviado cartas.");
  return ["Commander", ...names.map(n => "1 " + n), "", "Deck",
    ...rows.map(([n, q]) => (+q || 1) + " " + n)].join("\n");
}

export function initInspiration(H) {
  const { esc, toast, vcard } = H;
  const inputs = [$("Cmd"), $("Pair")];
  const namesOf = () => inputs.map(i => i.value.trim()).filter(Boolean);
  let gallery, searchId = 0, seq = 0, selected = [], scroll = 0, trigger, current;
  const status = text => { $("Status").textContent = text; };
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#inspirarme") { seq++; status(""); }
    else if (current) browse();
  });
  function pairField(show) {
    $("PairField").hidden = !show;
    $("AddPair").hidden = show;
    $("AddPair").setAttribute("aria-expanded", show);
  }
  $("AddPair").onclick = () => { pairField(true); $("Pair").focus(); };
  $("Thumb").onerror = () => { $("Thumb").hidden = true; };
  function reset() {
    $("Thumb").hidden = true;
    gallery?.stop();
    searchId++;
    seq++;
    selected = [];
    $("Sources").replaceChildren();
    $("Import").hidden = false;
    $("Gallery").oninput = $("Gallery").onclick = null;
    $("Gallery").replaceChildren();
    status("");
  }
  function browse() {
    seq++;
    current = null;
    $("Viewer").hidden = true;
    $("Viewer").replaceChildren();
    $("Browse").hidden = false;
    status("");
  }
  function preset(names) {
    browse();
    inputs.forEach((i, k) => { i.value = names[k] || ""; });
    pairField(!!names[1]);
    reset();
    if (names[0]) search();
  }
  const dismiss = [];
  for (const i of inputs) {
    i.addEventListener("input", reset);
    dismiss.push(H.attachAC(i, { query: H.cmdQuery, onPick: c => { i.value = c.name; search(); } }));
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-inspire], [data-buildmode]");
    if (!b) return;
    if (b.dataset.inspire) {
      preset([b.dataset.inspire]);
      location.hash = "inspirarme";
    } else if (b.dataset.buildmode === "inspirarme") {
      const names = location.hash === "#guiado" ? guidedNames() : H.fromAuto();
      if (location.hash !== "#inspirarme" && names[0]) preset(names);
      else if (current) browse();
    } else if (location.hash === "#inspirarme" && b.dataset.buildmode === "construir") {
      H.toAuto(current ? current.deck.cmds.map(c => c.name) : namesOf());
    }
  });
  $("Form").onsubmit = e => { e.preventDefault(); search(); };
  async function search() {
    dismiss.forEach(close => close());
    reset();
    const id = searchId, names = namesOf();
    if (!names.length) return;
    status("Buscando comandante…");
    try {
      await SF.collection(names, { fuzzyLimit: 0 });
      if (id !== searchId) return;
      const cards = names.map(SF.cached);
      if (cards.some(c => !c) || new Set(cards).size !== names.length) throw new Error("Revisa los nombres y elige una carta de las sugerencias.");
      selected = cards.map(c => c.name);
      if (cards[0].art) { $("Thumb").hidden = false; $("Thumb").src = cards[0].art; }
      const slug = selected.map(slugOf).sort().join("-");
      const title = selected.join(" + ");
      const art = { art: cards[0].art, ci: A.ciUnion(cards) };
      $("Sources").innerHTML = `<div class="row between"><h2>Mazos con ${esc(title)}</h2><button class="btn sm" id="insChange">Cambiar</button></div>
        <div class="row">
        <button class="btn sm" id="insShow">Pegar lista</button>
        <button class="btn sm" id="insAvg">Mazo medio de EDHREC</button></div>
        <details class="ins-help"><summary>Otras fuentes e importación</summary>
        <div class="row">${link("https://edhrec.com/decks/" + slug, "Mazos en EDHREC")}${link("https://moxfield.com/decks/public", "Buscar en Moxfield")}
        <button id="insFilesBtn" class="btn sm">Añadir archivos</button>
        <input hidden type="file" id="insFiles" accept=".json,.txt" multiple>
        </div>
          <p>Los mazos públicos de Forja y Archidekt aparecen automáticamente. Los archivos se conservan por comandante hasta recargar o cerrar la pestaña. Cada índice nuevo sustituye al anterior.</p>
          <p><b>EDHREC</b> · Abre el índice de este comandante y guarda el archivo JSON con Ctrl+S. Selecciónalo en «Añadir archivos». Cada ficha enlaza a su mazo original. Para editarlo, copia y pega su lista.</p>
          <div class="row">${link("https://json.edhrec.com/pages/decks/" + slug + ".json", "Abrir índice JSON")}${link("https://edhrec.com/decks/" + slug, "Ver en EDHREC")}</div>
          <p><b>Moxfield</b> · Selecciona una o varias listas .txt exportadas con Commander y Deck. Si falta Commander se usa el del buscador. Incluye la temática en el nombre del archivo, por ejemplo «Aggro Tokens.txt».</p>
          <div class="row">${link("https://moxfield.com/decks/public", "Buscar en Moxfield")}<button class="btn sm" id="insName">Copiar nombre</button></div>
        </details><p class="small muted" role="status" id="insFileStatus"></p>`;
      $("Import").hidden = !$("Import").open;
      const showPaste = () => { $("Import").hidden = false; $("Import").open = true; $("Text").focus(); };
      $("Avg").onclick = () => openDeck("Mazo medio de " + title, () => average(slug, selected), "EDHREC", selected);
      $("Change").onclick = () => { $("Cmd").focus(); $("Cmd").select(); $("Form").scrollIntoView({block:"center"}); };
      $("Show").onclick = showPaste;
      $("Name").onclick = () => copy(title);
      status("");
      const group = selected;
      gallery = createGallery(H, group, art, d => openDeck(d.name,
        async () => d.archId ? (await fromArchidekt(d.archId)).text : d.text || (await Cloud.sharedDeck(d.share_id))?.text,
        d.source + (d.author ? " · " + d.author : ""), group, d), showPaste);
      $("FilesBtn").onclick = () => $("Files").click();
      $("Files").onchange = async e => {
        const files = Array.from(e.target.files), btn = $("FilesBtn");
        e.target.value = "";
        btn.disabled = true;
        $("FileStatus").textContent = "Leyendo archivos…";
        try { await gallery.files(files); } finally { btn.disabled = false; }
      };
      gallery.community(Cloud.communityDecks);
      if (location.hash === "#inspirarme" && matchMedia("(max-width:680px)").matches) {
        $("Sources").scrollIntoView({ block: "start" });
      }
    } catch (e) {
      if (id !== searchId) return;
      if (selected.length) $("Gallery").textContent = "La comunidad de Forja no está disponible. Puedes usar las demás fuentes.";
      else status(e.message);
    }
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast("Copiado"); }
    catch { window.prompt("Copia el texto", text); }
  }
  $("Paste").onclick = () => openDeck("Lista importada", () => $("Text").value.trim(), "Importación manual", namesOf());
  async function openDeck(name, load, source, fallback, item) {
    const id = ++seq;
    trigger = document.activeElement;
    scroll = window.scrollY;
    status("Cargando la lista…");
    const action = item && trigger?.matches("[data-list]") ? trigger : null;
    if (action) { action.disabled = true; action.textContent = "Cargando…"; }
    try {
      const text = await load();
      if (id !== seq || location.hash !== "#inspirarme") return;
      if (!text || /^https?:\/\//i.test(text)) throw new Error("Necesitas la lista de cartas, no el enlace. Pega el texto exportado.");
      const parsed = A.parseList(text);
      if (parsed.cmd.length > 2 || !parsed.main.length || parsed.cmd.some(c => c.qty !== 1) || parsed.main.some(c => !Number.isSafeInteger(c.qty) || c.qty < 1 || c.qty > 1000)) throw new Error("Revisa la lista y la sección Commander.");
      const deck = await H.buildDeck(text, parsed.cmd.length ? [] : fallback, { fuzzyLimit: 0 });
      if (id !== seq || location.hash !== "#inspirarme") return;
      if (!deck.cmds.length || deck.cmds.length < (parsed.cmd.length || fallback.length))
        throw new Error("Indica el comandante en el buscador o en la sección Commander de la lista.");
      if (!deck.cards.size) throw new Error("No se reconocieron las cartas. Comprueba el texto y la conexión.");
      const s = A.analyze(deck), missing = H.deckMissingCount(exportText(deck, "moxfield"));
      if (item?.archId && (!parsed.cmd.length || !deck.cmds.some(c => SF.norm(c.name) === SF.norm(fallback[0]))))
        throw new Error("Archidekt ha devuelto otro comandante. Prueba otra lista.");
      if (item?.archId && !deck.unknown.length) gallery.analyzed(item, s, missing);
      const entries = [...deck.cards.values()].sort((a, b) => a.c.cmc - b.c.cmc || a.c.name.localeCompare(b.c.name));
      const group = (title, items, cls = "") => !items.length ? "" : `<div class="vgroup">
        <h4>${title} · ${items.reduce((n, x) => n + x.q, 0)}</h4><div class="grid-cards ${cls}">
        ${items.map(({ c, q }) => `<div class="gc-item">${vcard(c, q > 1 ? '<span class="qb">' + q + '</span>' : "")}
        <div class="meta"><span>${esc(c.name)}</span></div></div>`).join("")}</div></div>`;
      const incomplete = deck.unknown.length > 0;
      current = { name, deck, text: incomplete ? text : exportText(deck, "moxfield") };
      $("Viewer").innerHTML = `<button class="btn sm" id="insBack">← Volver a los mazos</button>
        <div class="panel"><div class="eyebrow">${esc(source)}</div><h2>${esc(name)}</h2>
        <p>${esc(deck.cmds.map(c => c.name).join(" + "))} · ${s.total}/100 cartas${incomplete ? " reconocidas" : ` · Bracket estimado <b id="insRating">B${s.bracket}</b>` + (s.price ? " · " + money(s.price) : "")}
        ${missing === null || incomplete ? "" : " · Te faltan " + missing + " sin contar básicas"}</p>
        ${incomplete ? `<p class="lo">Sin reconocer: ${esc(deck.unknown.join(", "))}. Corrige la lista antes de guardarla o editarla.</p>` : ""}
        <div class="row">${incomplete ? "" : '<button class="btn primary" id="insEdit">Editar paso a paso</button><button class="btn" id="insSave">Guardar una copia</button>'}
        <button class="btn" id="insCopy">${incomplete ? "Copiar original" : "Copiar lista"}</button></div></div>
        ${group("Comandante", deck.cmds.map(c => ({ c, q: 1 })), "ins-cmd")}
        ${A.ORDER.map(g => group(g, entries.filter(x => A.groupOf(x.c) === g))).join("")}`;
      status("");
      $("Browse").hidden = true;
      $("Viewer").hidden = false;
      $("Back").onclick = () => { browse();
        const target = trigger?.isConnected ? trigger : $("Pending")?.offsetWidth ? $("Pending") : $("Count");
        if (target) { if (target === $("Count")) target.tabIndex = -1; target.focus({preventScroll:true}); }
        window.scrollTo(0, scroll); };
      $("Back").focus({ preventScroll: true });
      window.scrollTo(0, 0);
      $("Copy").onclick = () => copy(current.text);
      if (!incomplete) {
        refine($("Rating"), deck);
        $("Edit").onclick = () => editInGuided(deck.cmds, deck.cards, null, true);
        $("Save").onclick = () => {
          const saved = Decks.upsert({ name: name + " (copia)", cmds: deck.cmds, cards: deck.cards });
          if (saved) { $("Save").disabled = true; $("Save").textContent = "Guardada en Mis mazos"; }
          else toast("No se pudo guardar la copia");
        };
      }
    } catch (e) {
      if (id === seq) { status(e.message || "No se pudo cargar la lista."); $("Status").scrollIntoView({ block: "nearest" }); }
    } finally {
      if (action) { action.disabled = false; action.textContent = "Ver lista visual"; }
    }
  }
}
