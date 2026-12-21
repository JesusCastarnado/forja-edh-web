// Las fichas de EDHREC contienen metadatos. Solo una lista completa se puede editar.
import * as A from "./analysis.js";
import { norm } from "./scryfall.js";
import { currency } from "./currency.js";
import { peek } from "./brkcache.js";

// Solo en memoria de esta pestaña. Volver a un comandante no obliga a releer sus archivos.
const imported = new Map();
const themes = [
  ["Aggro", /\b(aggro|agro|agresivo)\b/], ["Tokens", /\b(tokens?|fichas)\b/],
  ["Vampiros", /\b(vampires?|vampiros?)\b/], ["Combo", /\bcombos?\b/],
  ["Aristócratas", /aristocrat/], ["Ganar vidas", /lifegain|life gain|ganar vidas/],
  ["Control", /\bcontrol\b/], ["Voltron", /voltron/], ["Trasgos", /goblins?|trasgos?/],
  ["Sacrificio", /sacrifice|sacrificio/], ["Cementerio", /graveyard|cementerio|reanimat/]
];
const tagsOf = title => themes.filter(([, re]) => re.test(norm(title))).map(([label]) => label);
const grade = d => ["D", "C", "C+", "B", "B+", "A", "A+"].indexOf(d.stats?.grade);
const same = names => names.map(norm).sort().join("|");
const $ = id => document.getElementById("ins" + id);
const number = n => Number.isFinite(n) && n >= 0 ? n : null;

export function readIndex(json, names) {
  if (!Array.isArray(json?.table)) throw Error("Falta la tabla de mazos de EDHREC.");
  const heading = typeof json.header === "string" ? norm(json.header).replace(/[^a-z0-9 ]/g, "") : "";
  if (heading && !/^(decks|decklists)$/.test(heading) && !names.every(n => heading.includes(norm(n.split(" // ")[0]).replace(/[^a-z0-9 ]/g, ""))))
    throw Error("El encabezado del índice no coincide con el comandante seleccionado.");
  const rows = [];
  for (const r of json.table) {
    if (typeof r?.urlhash !== "string" || !/^[\w-]{8,80}$/.test(r.urlhash)) continue;
    const tags = Array.isArray(r.tags) ? r.tags.filter(t => typeof t === "string" && t.length <= 70) : [];
    const labels = [...new Set(tags.flatMap(t => { const found = tagsOf(t); return found.length ? found : [t]; }))];
    const date = Date.parse(r.savedate) || 0;
    rows.push({ id: "edh-" + r.urlhash, source: "EDHREC", tags: labels, date,
      name: (labels.slice(0, 2).join(" · ") || names.join(" + ")) + " · " + r.urlhash.slice(0, 6),
      stats: { usd: number(r.price), bracket: [1,2,3,4,5].includes(r.bracket) ? r.bracket : null },
      url: "https://edhrec.com/deckpreview/" + r.urlhash });
  }
  if (!rows.length) throw Error("El índice no contiene fichas válidas.");
  return rows;
}

export function createGallery(H, names, art, open, onPaste) {
  const { esc } = H, rows = new Map(), pageSize = 12;
  let page = 0, visible = [], active = true;
  const group = same(names), container = $("Gallery");
  const saved = imported.get(group) || new Map();
  function remember(items) {
    for (const item of items) saved.set(item.id, item);
    imported.set(group, saved);
    add(items);
  }
  container.innerHTML = `<form class="panel ins-filters">
    <label class="f">Fuente<select id="insSource"><option value="">Todas</option><option>Forja</option><option>EDHREC</option><option>Moxfield</option></select></label>
    <label class="f">Temática<select id="insTheme"><option value="">Todas</option></select></label>
    <label class="f">Bracket<select id="insBracket"><option value="">Todos</option>${[1,2,3,4,5].map(b => `<option value="${b}">B${b}</option>`).join("")}</select></label>
    <label class="f">Moneda<select id="insCurrency"><option value="usd">USD</option><option value="eur">EUR</option></select></label>
    <label class="f">Desde<input id="insMin" type="number" min="0" placeholder="0"></label>
    <label class="f">Hasta<input id="insBudget" type="number" min="0" placeholder="Sin límite"></label>
    <label class="f">Nombre o autor<input id="insFilter" type="search"></label>
    <label class="f">Ordenar por<select id="insSort"><option value="best">Recomendados por Forja</option><option value="cheap">Más baratos</option><option value="new">Más recientes</option></select></label>
    <button type="reset" class="btn sm">Limpiar filtros</button>
    </form>
    <p class="muted small" id="insWhy"></p>
    <div class="row between"><b id="insCount" role="status"></b><span id="insNetwork" class="small muted">Buscando en Forja…</span></div>
    <div class="decks" id="insResults"></div>
    <div class="row" id="insPages"><button class="btn sm" id="insPrev">Anterior</button><span id="insPage"></span><button class="btn sm" id="insNext">Siguiente</button></div>`;
  $("Currency").value = currency();
  const form = container.querySelector("form");
  form.onsubmit = e => e.preventDefault();
  form.oninput = () => { page = 0; render(); };
  form.onreset = () => queueMicrotask(() => { if (active) { $("Currency").value = currency(); page = 0; render(); } });
  function add(items) {
    if (!active) return;
    for (const item of items) rows.set(item.id, item);
    const chosen = $("Theme").value;
    const tags = [...new Set([...rows.values()].flatMap(d => d.tags))].sort((a,b) => a.localeCompare(b, "es"));
    $("Theme").replaceChildren(new Option("Todas", ""), ...tags.map(t => new Option(t, t)));
    if (tags.includes(chosen)) $("Theme").value = chosen;
    render();
  }
  function render() {
    const cur = $("Currency").value, min = $("Min").value, max = $("Budget").value;
    const source = $("Source").value, theme = $("Theme").value, br = +$("Bracket").value;
    const q = norm($("Filter").value), order = $("Sort").value;
    const price = d => number(d.stats?.[cur] ?? (cur === "usd" && d.source === "Forja" ? d.stats?.price : null));
    const bracket = d => (d.share_id && peek(d)) || d.stats?.bracket;
    const recent = (a,b) => b.date - a.date;
    const recommend = (a,b) => (a.missing ?? Infinity) - (b.missing ?? Infinity) || grade(b) - grade(a) || recent(a,b);
    const filtered = [...rows.values()].filter(d => (!source || d.source === source)
      && (!theme || d.tags.includes(theme)) && (!br || bracket(d) === br)
      && (!q || norm(d.name + " " + (d.author || "")).includes(q))
      && ((!min && !max) || (price(d) != null && (!min || price(d) >= +min) && (!max || price(d) <= +max))));
    filtered.sort(order === "new" ? recent : order === "cheap" ? (a,b) => (price(a) ?? Infinity) - (price(b) ?? Infinity) || recent(a,b) : recommend);
    const pages = Math.ceil(filtered.length / pageSize);
    page = Math.min(page, Math.max(0, pages - 1));
    visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
    $("Count").textContent = filtered.length.toLocaleString("es-ES") + " de " + rows.size.toLocaleString("es-ES") + " mazos";
    $("Why").textContent = (order === "best" ? "Prioridad a las listas con menos cartas pendientes conocidas, luego a la nota de Forja y a la fecha. " : "") +
      (cur === "eur" ? "El índice de EDHREC solo aporta precios en dólares. " : "") +
      (min || max ? "Se excluyen precios desconocidos." : "");
    $("Pages").hidden = pages <= 1;
    $("Page").textContent = (page + 1) + " / " + pages;
    $("Prev").disabled = page === 0;
    $("Next").disabled = page + 1 >= pages;
    $("Results").innerHTML = visible.map((d,i) => {
      const cost = price(d), b = bracket(d);
      return `<article class="deckcard">${H.deckHead(d.name, names, art)}
        <div class="dbody"><div class="small muted">${d.source}${d.author ? " · " + esc(d.author) : ""}${d.date ? " · " + new Date(d.date).toLocaleDateString("es-ES") : ""}</div>
        <div class="row"><b>${b ? "B" + esc(String(b)) : "Sin bracket"}</b> · ${cost == null ? "Sin precio en " + cur.toUpperCase() : cost.toLocaleString("es-ES") + " " + (cur === "eur" ? "€" : "$")}${grade(d) < 0 ? "" : " · Nota " + esc(d.stats.grade)}</div>
        <div class="row">${d.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
        ${d.missing == null ? "" : "<small>Te faltan " + d.missing + " sin contar básicas</small>"}
        <div class="row">${d.url ? `<a class="btn sm" target="_blank" rel="noopener noreferrer" href="${d.url}">Ver en EDHREC ↗</a><button class="btn sm" data-paste>Pegar lista</button>` :
          `<button class="btn primary sm" data-list="${i}">Ver lista visual</button>`}</div></div></article>`;
    }).join("") || `<p class="muted">${rows.size ? "Ningún mazo coincide con estos filtros." : "Aún no hay mazos aquí. Añade un índice de EDHREC o listas de Moxfield."}</p>`;
  }
  function turn(n) { page += n; render(); $("Count").scrollIntoView({ block: "center" }); }
  $("Prev").onclick = () => turn(-1);
  $("Next").onclick = () => turn(1);
  $("Results").onclick = e => {
    if (e.target.closest("[data-paste]")) return onPaste();
    const button = e.target.closest("[data-list]");
    if (button) open(visible[button.dataset.list]);
  };
  add([...saved.values()]);
  return {
    stop() { active = false; },
    async community(fetchPage) {
      try {
        const batch = [], seen = new Set();
        for (let offset = 0; active; offset += 100) {
          const list = await fetchPage(names[0], offset, 100);
          if (!active) return;
          const before = seen.size;
          for (const d of list) {
            if (seen.has(d.share_id)) continue;
            seen.add(d.share_id);
            if (same(d.cmds || []) === same(names)) batch.push({ ...d, id: "forja-" + d.share_id,
              source: "Forja", tags: tagsOf(d.name), date: Date.parse(d.published_at) || +d.updated || 0 });
          }
          if (list.length < 100 || before === seen.size) break;
        }
        add(batch);
        $("Network").textContent = batch.length + " de Forja";
      } catch { if (active) $("Network").textContent = "Forja no disponible. Puedes importar archivos."; }
    },
    async files(files) {
      let count = 0;
      const errors = [];
      for (const f of files) {
        if (!active) return;
        try {
          if (f.size > 64 * 1024 * 1024) throw Error("Supera 64 MB.");
          const text = (await f.text()).trim();
          if (!active) return;
          if (/\.json$/i.test(f.name)) {
            const items = readIndex(JSON.parse(text), names);
            for (const [id, item] of saved) {
              if (item.source === "EDHREC") { saved.delete(id); rows.delete(id); }
            }
            remember(items); count += items.length;
          } else {
            if (!/\.txt$/i.test(f.name) || text.length > 40000) throw Error("Usa una lista .txt.");
            const parsed = A.parseList(text);
            if (parsed.cmd.some(c => c.qty !== 1) || parsed.main.some(c => !Number.isSafeInteger(c.qty) || c.qty < 1 || c.qty > 1000) || !parsed.main.length || parsed.main.length > 250 || (parsed.cmd.length && same(parsed.cmd.map(c => c.name)) !== same(names)))
              throw Error("Revisa la lista y el comandante.");
            const deck = await H.buildDeck(text, parsed.cmd.length ? [] : names, { fuzzyLimit: 0 });
            if (!active) return;
            if (deck.unknown.length || !deck.cards.size || same(deck.cmds.map(c => c.name)) !== same(names)) throw Error("Hay cartas sin reconocer o falta el comandante.");
            const s = A.analyze(deck), name = f.name.replace(/\.txt$/i, "");
            const id = "txt-" + A.deckToText(deck);
            for (const cur of ["usd", "eur"]) if (!s[cur]) s[cur] = null;
            remember([{ id, source: "Moxfield", name, text, stats: { usd: s.usd, eur: s.eur, bracket: s.bracket, grade: s.grade }, date: f.lastModified,
              tags: tagsOf(name), missing: H.deckMissingCount(A.deckToText(deck)) }]);
            count++;
          }
        } catch (e) { errors.push(f.name + ": " + e.message); }
      }
      if (active) $("FileStatus").textContent = [count + " fichas leídas. Se agrupan las repetidas.", ...errors].join(" ");
    }
  };
}
