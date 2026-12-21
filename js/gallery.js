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
  container.innerHTML = `<details id="insFilters" open><summary>Filtros y orden</summary><form class="panel ins-filters">
    <label class="f">Fuente<select id="insSource"><option value="">Todas</option><option>Forja</option><option>Archidekt</option><option>EDHREC</option><option>Moxfield</option></select></label>
    <button class="btn" type="button" aria-haspopup="dialog" aria-controls="insTagDialog" id="insTheme">Temáticas</button>
    <label class="f">Bracket<select id="insBracket"><option value="">Todos</option>${[1,2,3,4,5].map(b => `<option value="${b}">B${b}</option>`).join("")}</select></label>
    <label class="f">Moneda<select id="insCurrency"><option value="usd">USD</option><option value="eur">EUR</option></select></label>
    <label class="f">Desde<input id="insMin" type="number" min="0" placeholder="0"></label>
    <label class="f">Hasta<input id="insBudget" type="number" min="0" placeholder="Sin límite"></label>
    <label class="f">Nombre o autor<input id="insFilter" type="search" placeholder="Nombre o autor…"></label>
    <label class="f">Ordenar por<select id="insSort"><option value="best">Recomendados</option><option value="views">Más vistos</option><option value="cheap">Más baratos</option><option value="new">Más recientes</option></select></label>
    <button type="reset" class="btn sm">Limpiar filtros</button>
    </form>
    <p class="muted small" id="insWhy"></p></details>
    <div class="row" id="insTags"></div>
    <dialog id="insTagDialog" aria-labelledby="insTagHeading">
      <div class="row between"><b id="insTagHeading">Temáticas</b><button class="btn sm" id="insTagClear">Limpiar</button></div>
      <input type="search" id="insTagSearch" aria-label="Buscar temática" placeholder="Buscar temática…">
      <div id="insTagOptions"></div><p id="insNoTags" class="muted small" hidden>Sin temáticas coincidentes.</p>
      <div class="small muted">El mazo debe incluir</div>
      <div class="seg"><button class="btn" id="insTagAny">Cualquiera</button><button class="btn" id="insTagAll">Todas</button></div>
      <div class="row between"><span id="insTagMatches" class="muted small" role="status"></span><button class="btn primary" id="insTagDone">Listo</button></div>
    </dialog>
    <div class="row between"><b id="insCount" role="status"></b><span id="insNetwork" class="small muted">Buscando en Forja…</span></div>
    <div class="row between"><span class="small muted" role="status" id="insArch"></span><button class="btn sm" hidden id="insMore">Cargar más de Archidekt</button></div>
    <div class="row" id="insPrices" hidden><span class="small" role="status" id="insBreakdown"></span><button class="btn sm" id="insPending" type="button">Ver pendientes</button></div>
    <div class="decks" id="insResults"></div>
    <div class="row" id="insPages"><button class="btn sm" id="insPrev">Anterior</button><span id="insPage"></span><button class="btn sm" id="insNext">Siguiente</button></div>`;
  $("Filters").open = !matchMedia("(max-width: 680px)").matches;
  $("Currency").value = currency();
  const form = container.querySelector("form");
  form.onsubmit = e => e.preventDefault();
  let pendingOnly = false;
  $("Pending").onclick = () => { pendingOnly = !pendingOnly; page = 0; render(); };
  form.oninput = () => { pendingOnly = false; page = 0; render(); };
  form.onreset = () => queueMicrotask(() => { if (active) { $("Currency").value = currency(); pendingOnly = false; selectedTags.clear(); requireAll = false; updateTags(); } });
  function add(items) {
    if (!active) return;
    for (const item of items) rows.set(item.id, item);
    const counts = new Map();
    for (const d of rows.values()) for (const tag of d.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    for (const tag of selectedTags) if (!counts.has(tag)) selectedTags.delete(tag);
    const tags = [...counts.keys()].sort((a,b) => counts.get(b) - counts.get(a) || a.localeCompare(b,"es"));
    $("TagOptions").innerHTML = tags.map(t => `<label><input type="checkbox" value="${esc(t)}" ${selectedTags.has(t) ? "checked" : ""}>${esc(t)}<small>${counts.get(t)}</small></label>`).join("");
    filterTags();
    render();
  }
  function filterTags() {
    const term = norm($("TagSearch").value);
    let shown = 0;
    for (const label of $("TagOptions").children) {
      label.hidden = !norm(label.firstElementChild.value).includes(term);
      if (!label.hidden) shown++;
    }
    $("NoTags").hidden = !!shown;
  }
  function updateTags() {
    for (const input of $("TagOptions").querySelectorAll("input")) input.checked = selectedTags.has(input.value);
    $("TagSearch").value = "";
    filterTags();
    page = 0;
    render();
  }
  const selectedTags = new Set(), dialog = $("TagDialog");
  let requireAll = false;
  $("Theme").onclick = () => {
    const box = $("Theme").getBoundingClientRect();
    dialog.showModal();
    const x = Math.max(12, Math.min(box.left, innerWidth - dialog.offsetWidth - 12));
    const y = Math.max(12, Math.min(box.bottom + 8, innerHeight - dialog.offsetHeight - 12));
    dialog.style.setProperty("--tx", x + "px");
    dialog.style.setProperty("--ty", y + "px");
    $("TagSearch").focus({preventScroll:true});
  };
  dialog.onclick = ev => {
    if (ev.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) dialog.close();
  };
  $("TagDone").onclick = () => dialog.close();
  $("TagSearch").oninput = filterTags;
  $("TagOptions").onchange = ev => {
    const input = ev.target;
    if (input.checked) selectedTags.add(input.value); else selectedTags.delete(input.value);
    page = 0; render();
  };
  $("TagAny").onclick = () => { requireAll = false; page = 0; render(); };
  $("TagAll").onclick = () => { requireAll = true; page = 0; render(); };
  $("TagClear").onclick = () => { selectedTags.clear(); updateTags(); };
  $("Tags").onclick = ev => {
    const b = ev.target.closest("[data-remove-tag]");
    if (b) { selectedTags.delete(b.dataset.removeTag); updateTags(); $("Theme").focus({preventScroll:true}); }
  };
  function render() {
    $("Filters").hidden = $("Count").hidden = !rows.size;
    const cur = $("Currency").value, min = $("Min").value, max = $("Budget").value;
    const source = $("Source").value, tags = [...selectedTags], br = +$("Bracket").value;
    const q = norm($("Filter").value), order = $("Sort").value;
    const price = d => number(d.stats?.[cur] ?? (cur === "usd" && d.source === "Forja" ? d.stats?.price : null));
    const bracket = d => (d.share_id && peek(d)) || d.stats?.bracket;
    const recent = (a,b) => b.date - a.date;
    const recommend = (a,b) => (a.missing ?? Infinity) - (b.missing ?? Infinity) || grade(b) - grade(a) || (b.views || 0) - (a.views || 0) || recent(a,b);
    const candidates = [...rows.values()].filter(d => (!source || d.source === source)
      && (!tags.length || tags[requireAll ? "every" : "some"](t => d.tags.includes(t))) && (!br || bracket(d) === br)
      && (!q || norm(d.name + " " + (d.author || "")).includes(q)));
    const limited = !!(min || max);
    const pending = candidates.filter(d => price(d) == null);
    const matches = limited ? candidates.filter(d => price(d) != null &&
      (!min || price(d) >= +min) && (!max || price(d) <= +max)) : candidates;
    if (!limited || !pending.length) pendingOnly = false;
    const filtered = pendingOnly ? pending : matches;
    $("Prices").hidden = !limited || !candidates.length;
    $("Breakdown").textContent = cur.toUpperCase() + " · Dentro del rango: " + matches.length +
      " · Fuera: " + (candidates.length - matches.length - pending.length) + " · Precio pendiente: " + pending.length;
    $("Pending").hidden = !pending.length;
    $("Pending").textContent = pendingOnly ? "Volver al presupuesto" : "Ver pendientes";
    $("Pending").setAttribute("aria-pressed", String(pendingOnly));
    filtered.sort(order === "views" ? (a,b) => (b.views ?? -1) - (a.views ?? -1) || recent(a,b) : order === "new" ? recent : order === "cheap" ? (a,b) => (price(a) ?? Infinity) - (price(b) ?? Infinity) || recent(a,b) : recommend);
    $("Theme").textContent = "Temáticas" + (tags.length ? " · " + tags.length : "") + " ▾";
    $("Theme").classList.toggle("picked", !!tags.length);
    $("TagAny").setAttribute("aria-pressed", !requireAll);
    $("TagAll").setAttribute("aria-pressed", requireAll);
    $("TagMatches").textContent = filtered.length + (filtered.length === 1 ? " resultado" : " resultados");
    $("Tags").hidden = !tags.length;
    $("Tags").innerHTML = tags.map(t => `<button class="btn sm" data-remove-tag="${esc(t)}" aria-label="Quitar ${esc(t)}">${esc(t)} ×</button>`).join("") +
      (tags.length > 1 ? `<small class="muted">${requireAll ? "Todas las elegidas" : "Cualquiera de las elegidas"}</small>` : "");
    const pages = Math.ceil(filtered.length / pageSize);
    page = Math.min(page, Math.max(0, pages - 1));
    visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
    $("Count").textContent = filtered.length.toLocaleString("es-ES") + " de " + rows.size.toLocaleString("es-ES") + " mazos";
    $("Why").textContent = (order === "best" ? "Prioridad a las listas con menos cartas pendientes conocidas, luego a la nota, las visitas y la fecha. " : "") +
      (cur === "eur" ? "El índice de EDHREC solo aporta precios en dólares. " : "") +
      (min || max ? "Se excluyen precios desconocidos. " : "") +
      ([...rows.values()].some(d => d.archId) ? "Los filtros se aplican a los mazos cargados. Abre cada lista de Archidekt para calcular su precio." : "");
    $("Pages").hidden = pages <= 1;
    $("Page").textContent = (page + 1) + " / " + pages;
    $("Prev").disabled = page === 0;
    $("Next").disabled = page + 1 >= pages;
    $("Results").innerHTML = visible.map((d,i) => {
      const cost = price(d), b = bracket(d);
      return `<article class="deckcard">${H.deckHead(d.name, names, d.art ? { ...art, art: d.art } : art)}
        <div class="dbody"><div class="small muted">${d.source}${d.archId ? " · " + d.views.toLocaleString("es-ES") + " visitas" : ""}${d.author ? " · " + esc(d.author) : ""}${d.date ? " · " + new Date(d.date).toLocaleDateString("es-ES") : ""}</div>
        <div class="row"><b>${b ? "B" + esc(String(b)) : "Sin bracket"}</b> · ${cost == null ? (d.archId ? "Precio al abrir" : "Sin precio en " + cur.toUpperCase()) : cost.toLocaleString("es-ES") + " " + (cur === "eur" ? "€" : "$")}${grade(d) < 0 ? "" : " · Nota " + esc(d.stats.grade)}</div>
        <div class="row">${d.tags.slice(0,4).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
        ${d.missing == null ? "" : "<small>Te faltan " + d.missing + " sin contar básicas</small>"}
        <div class="row">${d.url ? `<a class="btn sm" target="_blank" rel="noopener noreferrer" href="${d.url}">Ver en EDHREC ↗</a><button class="btn sm" data-paste>Pegar lista</button>` :
          `<button class="btn primary sm" data-list="${i}">Ver lista visual</button>${d.archId ? `<a class="small" href="https://archidekt.com/decks/${d.archId}/" target="_blank" rel="noopener noreferrer">Original ↗</a>` : ""}`}</div></div></article>`;
    }).join("") || `<p class="muted">${limited && pending.length ? "Hay mazos sin precio en esta moneda. Consulta los pendientes o cambia de moneda." : rows.size ? "Ningún mazo coincide con estos filtros." : ""}</p>`;
  }
  function turn(n) { page += n; render(); $("Count").scrollIntoView({ block: "center" }); }
  $("Prev").onclick = () => turn(-1);
  $("Next").onclick = () => turn(1);
  $("Results").onclick = e => {
    if (e.target.closest("[data-paste]")) return onPaste();
    const button = e.target.closest("[data-list]");
    if (button) open(visible[button.dataset.list]);
  };
  let next = 1, loading = false;
  const controller = new AbortController();
  async function loadPublic() {
    if (!active || loading || !next) return;
    if (names.length !== 1) {
      $("Arch").textContent = "La búsqueda de Archidekt admite un solo comandante.";
      return;
    }
    loading = true;
    $("More").hidden = true;
    $("Arch").textContent = "Buscando en Archidekt…";
    try {
      const query = new URLSearchParams({ commander: names[0].split(" // ")[0], page: String(next) });
      const response = await fetch("/api/archidekt?" + query, { signal: controller.signal });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!active) return;
      const batch = [];
      for (const d of data.results) {
        if (!Number.isSafeInteger(d.id) || d.id < 1 || d.private || d.unlisted || (d.size != null && d.size !== 100) ||
            (d.deckFormat != null && d.deckFormat !== 3) || rows.has("arch-" + d.id)) continue;
        const tags = (d.tags || []).map(t => t.name).filter(t => typeof t === "string" && t.length <= 60);
        const normalized = tags.flatMap(t => { const known = tagsOf(t); return known.length ? known : [t]; });
        batch.push({ id: "arch-" + d.id, archId: d.id, name: d.name || "Mazo de Archidekt", author: d.owner?.username,
          art: /^https:\/\/storage\.googleapis\.com\/archidekt-card-images\/[a-zA-Z0-9_./-]+$/.test(d.featured) ? d.featured : null,
          source: "Archidekt", date: Date.parse(d.updatedAt) || 0, views: number(d.viewCount) || 0,
          tags: [...new Set([...tagsOf(d.name), ...normalized])],
          stats: { bracket: [1,2,3,4,5].includes(d.edhBracket) ? d.edhBracket : null } });
      }
      next = data.next && next < 999 ? next + 1 : 0;
      add(batch);
      const n = [...rows.values()].filter(d => d.archId).length;
      $("Arch").textContent = n ? n + " de Archidekt" : "Sin mazos completos de Archidekt en las páginas cargadas.";
      $("More").textContent = "Cargar más de Archidekt";
    } catch {
      if (!active) return;
      $("Arch").textContent = "No se pudo consultar Archidekt.";
      $("More").textContent = "Reintentar";
    } finally {
      loading = false;
      if (active) $("More").hidden = !next;
    }
  }
  $("More").onclick = loadPublic;
  loadPublic();
  add([...saved.values()]);
  return {
    stop() { active = false; controller.abort(); },
    analyzed(d, s, missing) {
      if (!active) return;
      d.stats = { ...d.stats, usd: s.usd || null, eur: s.eur || null, grade: s.grade, bracket: d.stats.bracket || s.bracket };
      d.missing = missing;
      render();
    },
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
        $("Network").textContent = batch.length ? batch.length + " de Forja" : "";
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
