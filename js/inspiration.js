import * as SF from "./scryfall.js";
import * as A from "./analysis.js";
import * as Cloud from "./cloud.js";
import * as Decks from "./decks.js";
import { slugOf } from "./edhrec.js";
import { exportText } from "./exchange.js";
import { guidedNames, editInGuided } from "./guided.js";
import { refine, peek } from "./brkcache.js";
import { money, currency, symbol } from "./currency.js";

const $ = id => document.getElementById("ins" + id);
const key = names => names.map(SF.norm).sort().join("|");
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
  let searchId = 0, seq = 0, selected = [], scroll = 0, trigger, current;
  const status = text => { $("Status").textContent = text; };
  window.addEventListener("hashchange", () => { if (location.hash !== "#inspirarme") { seq++; status(""); } });
  function reset() {
    searchId++;
    seq++;
    selected = [];
    $("Sources").replaceChildren();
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
    reset();
    if (names[0]) search();
  }
  for (const i of inputs) {
    i.addEventListener("input", reset);
    H.attachAC(i, { query: H.cmdQuery, onPick: c => { i.value = c.name; reset(); search(); } });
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
      const slug = selected.map(slugOf).sort().join("-");
      const title = selected.join(" + ");
      const art = { art: cards[0].art, ci: A.ciUnion(cards) };
      $("Sources").innerHTML = `<h2>Mazos con ${esc(title)}</h2>
        <div class="decks">
          <article class="deckcard">${H.deckHead("EDHREC", selected, art)}
            <div class="dbody"><p>Explora listas de jugadores y copia la que quieras probar.</p>
            <div class="row">${link("https://edhrec.com/decks/" + slug, "Ver mazos en EDHREC")}
            <button class="btn sm" id="insAvg">Ver mazo medio</button></div>
            <small class="muted">El mazo medio combina datos de muchas listas.</small></div></article>
          <article class="deckcard">${H.deckHead("Moxfield", selected, art)}
            <div class="dbody"><p>Busca por comandante en Moxfield. Exporta el mazo y pega la lista aquí.</p>
            <div class="row">${link("https://moxfield.com/decks/public", "Buscar en Moxfield")}
            <button class="btn sm" id="insName">Copiar nombre</button>
            <button class="btn sm primary" id="insShow">Pegar lista</button></div></div></article>
        </div>`;
      $("Avg").onclick = () => openDeck("Mazo medio de " + title, () => average(slug, selected), "EDHREC", selected);
      $("Show").onclick = () => { $("Import").open = true; $("Text").focus(); };
      $("Name").onclick = () => copy(title);
      status("");
      $("Gallery").innerHTML = "<p>Buscando mazos públicos de Forja…</p>";
      const rows = await Cloud.communityDecks(selected[0], 0, 30);
      if (id !== searchId) return;
      const matches = [...new Map(rows.filter(d => key(d.cmds || []) === key(selected)).map(d => [d.share_id, d])).values()];
      $("Gallery").innerHTML = `<h3>Comunidad de Forja</h3>` + (matches.length ? `<div class="row"><label class="f">Nombre o autor<input id="insFilter" type="search"></label><label class="f">Precio máximo (${symbol()})<input id="insBudget" type="number" min="0"></label><label class="f">Bracket<select id="insBracket"><option value="">Todos</option>${[1,2,3,4,5].map(b => `<option>B${b}</option>`).join("")}</select></label></div><p id="insCount" class="muted small" role="status"></p><div class="decks">${matches.map((d, i) =>
        `<article class="deckcard">${H.deckHead(d.name, selected, art)}
        <div class="dbody">${H.deckStatsHTML(d)}<p>Por ${esc(d.author || "Anónimo")}</p>
        <button class="btn primary sm" data-list="${i}">Ver lista visual</button></div></article>`).join("")}</div>`
        : "<p class='muted'>No se encontraron mazos de Forja para esta selección.</p>");
      if (matches.length) {
        const cur = currency();
        const filter = () => {
          const q = SF.norm($("Filter").value), budget = $("Budget").value, bracket = $("Bracket").value;
          let count = 0;
          $("Gallery").querySelectorAll(".deckcard").forEach((el, i) => {
            const d = matches[i], price = d.stats?.[cur];
            el.hidden = !SF.norm(d.name + " " + d.author).includes(q)
              || (budget !== "" && (price == null || price > +budget))
              || (!!bracket && "B" + peek(d) !== bracket);
            if (!el.hidden) count++;
          });
          $("Count").textContent = count + " de " + matches.length + " mazos";
        };
        $("Gallery").oninput = filter;
        const observer = new MutationObserver(filter);
        $("Gallery").querySelectorAll("[data-brk]").forEach(el => observer.observe(el, { childList: true }));
        filter();
      }
      $("Gallery").onclick = e => {
        const b = e.target.closest("[data-list]");
        if (!b) return;
        const d = matches[b.dataset.list];
        openDeck(d.name, async () => (await Cloud.sharedDeck(d.share_id))?.text, "Forja · " + (d.author || "Anónimo"), selected);
      };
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
  async function openDeck(name, load, source, fallback) {
    const id = ++seq;
    trigger = document.activeElement;
    scroll = window.scrollY;
    status("Cargando la lista…");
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
      $("Back").onclick = () => { browse(); trigger?.focus({ preventScroll: true }); window.scrollTo(0, scroll); };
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
    } catch (e) { if (id === seq) status(e.message || "No se pudo cargar la lista."); }
  }
}
