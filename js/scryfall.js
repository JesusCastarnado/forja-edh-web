// Capa de acceso a Scryfall (https://scryfall.com/docs/api).
// Límites de Scryfall (https://scryfall.com/docs/api/rate-limits): 2 por segundo en /cards/search, /named y /collection
// y 10 por segundo en lo demás. Si se pasan, corta 30 segundos. Todas las peticiones pasan por throttle().
import { currency } from "./currency.js";
const API = "https://api.scryfall.com";
let nextSlot = 0;
async function throttle(gap) {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + gap;
  if (wait) await new Promise(r => setTimeout(r, wait));
}

async function sf(path, { body, signal, retry = true } = {}) {
  await throttle(/\/cards\//.test(path) ? 520 : 110);
  const r = await fetch(path.startsWith("http") ? path : API + path, {
    method: body ? "POST" : "GET",
    headers: body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (r.status === 404) return null;
  if (r.status === 429) {
    nextSlot = Math.max(nextSlot, Date.now() + 31_000); // nadie pide nada hasta que Scryfall vuelva a dejar
    if (retry) return sf(path, { body, signal, retry: false });
    throw new Error("Scryfall está saturado. Espera medio minuto y vuelve a probar");
  }
  if (!r.ok) throw new Error(`Scryfall respondió ${r.status}`);
  return r.json();
}

export const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

export const F = { RAMP: 1, DRAW: 2, REM: 4, WIPE: 8, TUTOR: 16, COUNTER: 32 };

// Etiquetas aproximadas a partir del texto de reglas.
export function tagFlags(c) {
  const t = c.text.toLowerCase(), tl = (c.type + " " + c.sub).toLowerCase();
  const land = /\bland\b/.test(tl), creature = /creature/.test(tl);
  let f = 0;
  if (!land && ((!creature && /add (\{|one mana|two mana|three mana|x mana|an amount of|that much|mana of any)/.test(t))
    || (creature && /(^|\n)\{t\}: add/.test(t))
    || (/search your library for (a|up to \w+|two) (basic )?(land|forest|plains|island|swamp|mountain)/.test(t) && /battlefield/.test(t)))) f |= F.RAMP;
  if (/draws? (a|two|three|four|x|that many|\w+) cards?/.test(t) || /draw cards equal/.test(t)) f |= F.DRAW;
  if (/(destroy|exile) target (creature|artifact|enchantment|planeswalker|permanent|nonland)/.test(t)
    || /deals? (\d+|x) damage to (any target|target creature)/.test(t)
    || /return target (nonland )?(creature|permanent).{0,40}owner's hand/.test(t)
    || /target (creature|player|opponent) sacrifices/.test(t) || /target creature gets -\d+\/-\d+/.test(t)) f |= F.REM;
  if (/(destroy|exile) all (creatures|nonland|permanents|other creatures|artifacts|enchantments)/.test(t)
    || /all creatures get -/.test(t) || /each creature deals/.test(t) || /return all (nonland|creatures)/.test(t)) f |= F.WIPE;
  if (!land && /search your library for (a|an|up to \w+) (card|creature|instant|sorcery|artifact|enchantment|planeswalker)/.test(t)) f |= F.TUTOR;
  if (/counter target (spell|noncreature|creature spell|activated)/.test(t)) f |= F.COUNTER;
  return f;
}

export function toCard(o) {
  const faces = o.card_faces || null, f0 = faces ? faces[0] : {};
  const typeLine = (faces ? f0.type_line : o.type_line) || o.type_line || "";
  const [type, sub = ""] = typeLine.split(" — ");
  const text = faces ? faces.map(f => f.oracle_text || "").join("\n") : (o.oracle_text || "");
  const img = o.image_uris || f0.image_uris || {};
  const backImg = faces && faces[1] && faces[1].image_uris ? faces[1].image_uris.normal : "";
  const p = o.prices || {};
  const c = {
    name: o.name, cost: o.mana_cost || f0.mana_cost || "", cmc: o.cmc || 0, type, sub,
    ci: (o.color_identity || []).join(""), rank: o.edhrec_rank || 99999,
    // Los dos precios por separado (nunca se mezclan); `price` da el de la moneda elegida.
    usd: parseFloat(p.usd || p.usd_foil || p.usd_etched || "0") || 0,
    eur: parseFloat(p.eur || p.eur_foil || p.eur_etched || "0") || 0,
    get price() { return currency() === "eur" ? this.eur : this.usd; },
    text, img: img.normal || "", small: img.small || "", art: img.art_crop || "", back: backImg,
    gc: !!o.game_changer, legal: (o.legalities || {}).commander === "legal",
    released: o.released_at || "", previewed: (o.preview && o.preview.previewed_at) || "", set: o.set_name || "", uri: o.scryfall_uri || "",
    isCmd: (/Legendary/.test(typeLine) && /Creature/.test(typeLine)) || /can be your commander/i.test(text),
  };
  c.flags = tagFlags(c);
  // Para el combate de «Jugar»: fuerza, resistencia, lealtad y tipo de cada cara, y palabras clave en minúsculas.
  const face = f => ({ pow: f.power ?? null, tou: f.toughness ?? null, loy: f.loyalty ?? null, type: f.type_line || "" });
  c.pt = faces ? faces.map(face) : [face(o)];
  c.kw = (o.keywords || []).map(k => String(k).toLowerCase());
  // Fichas (y emblemas) que crea la carta, según Scryfall: [{ id, name }]. Sirven para «Fichas del mazo».
  c.oid = o.oracle_id || (faces && f0.oracle_id) || "";
  c.tokens = (o.all_parts || []).filter(p => p.component === "token" && p.id !== o.id).map(p => ({ id: p.id, name: p.name }));
  return c;
}

const cache = new Map();
const misses = new Set(); // nombres que Scryfall no conoce (cartas filtradas, erratas): no se vuelven a buscar en esta visita
export function remember(c) {
  cache.set(norm(c.name), c);
  if (c.name.includes(" // ")) { const f = norm(c.name.split(" // ")[0]); if (!cache.has(f)) cache.set(f, c); }
  return c;
}
export const cached = n => cache.get(norm(n)) || cache.get(norm(String(n).split(/\s+\/\/?\s+/)[0]));

// Busca muchas cartas por nombre: /cards/collection (75 por petición) y, para las que falten, búsqueda difusa.
export async function collection(names, { fuzzyLimit = 15 } = {}) {
  const want = [...new Set(names.map(n => String(n).trim()).filter(Boolean))];
  const missing = want.filter(n => !cached(n) && !misses.has(norm(n)));
  for (let i = 0; i < missing.length; i += 75) {
    const chunk = missing.slice(i, i + 75);
    const r = await sf("/cards/collection", { body: { identifiers: chunk.map(name => ({ name })) } });
    (r && r.data || []).forEach(o => remember(toCard(o)));
  }
  // Cartas de dos caras, de aventura o «prepare» escritas con las dos («Velvetwing Butterflies // Gaze in Wonder»,
  // como las exporta ManaBox): Scryfall no siempre las encuentra así por nombre, pero sí por la primera cara.
  // `cached` ya busca por la primera cara, así que basta con pedirlas por ella.
  const halves = [...new Set(want.filter(n => !cached(n) && !misses.has(norm(n)) && /\s\/\/?\s/.test(n)).map(n => n.split(/\s+\/\/?\s+/)[0].trim()))];
  for (let i = 0; i < halves.length; i += 75) {
    const r = await sf("/cards/collection", { body: { identifiers: halves.slice(i, i + 75).map(name => ({ name })) } });
    (r && r.data || []).forEach(o => remember(toCard(o)));
  }
  let fuzzyLeft = fuzzyLimit;
  for (const n of want) {
    if (cached(n) || misses.has(norm(n)) || fuzzyLeft <= 0) continue;
    fuzzyLeft--;
    const o = await sf("/cards/named?fuzzy=" + encodeURIComponent(n));
    if (o && o.object === "card") { const c = remember(toCard(o)); cache.set(norm(n), c); } else misses.add(norm(n));
  }
  const found = new Map(), notFound = [];
  for (const n of want) { const c = cached(n); if (c) found.set(norm(n), c); else notFound.push(n); }
  return { found, notFound };
}

// Cartas concretas por su id de Scryfall (75 por petición). No se guardan en la caché por nombre: hay fichas
// distintas con el mismo nombre (p. ej. «Soldier» 1/1 blanca y 1/2 roja).
const byIdCache = new Map();
export async function byIds(ids) {
  const want = [...new Set(ids)].filter(Boolean), missing = want.filter(id => !byIdCache.has(id));
  for (let i = 0; i < missing.length; i += 75) {
    const r = await sf("/cards/collection", { body: { identifiers: missing.slice(i, i + 75).map(id => ({ id })) } });
    (r && r.data || []).forEach(o => byIdCache.set(o.id, toCard(o)));
  }
  return want.map(id => byIdCache.get(id)).filter(Boolean);
}

// Fichas que crean estas cartas, sin repetir (dos cartas que crean un Treasure → un solo Treasure).
// → [{ t: la ficha, by: [nombres de las cartas que la crean] }], ordenadas por cuántas cartas la crean.
export async function tokensOf(cards) {
  const ids = new Map(); // id de la ficha → cartas que la crean
  for (const c of cards) for (const t of (c && c.tokens) || []) { if (!ids.has(t.id)) ids.set(t.id, new Set()); ids.get(t.id).add(c.name); }
  await byIds([...ids.keys()]);
  const byKind = new Map(); // misma ficha en otra edición → se juntan (por oracle_id)
  for (const [id, set] of ids) {
    const t = byIdCache.get(id); if (!t) continue;
    const k = t.oid || norm(t.name) + "|" + t.text;
    if (!byKind.has(k)) byKind.set(k, { t, by: new Set() });
    set.forEach(n => byKind.get(k).by.add(n));
  }
  return [...byKind.values()].map(x => ({ t: x.t, by: [...x.by].sort() })).sort((a, b) => b.by.length - a.by.length || a.t.name.localeCompare(b.t.name));
}

export async function search(q, { order = "edhrec", dir = "", pages = 1, signal } = {}) {
  let url = `/cards/search?q=${encodeURIComponent(q)}&order=${order}&unique=cards${dir ? "&dir=" + dir : ""}`;
  const out = [];
  for (let p = 0; p < pages && url; p++) {
    const r = await sf(url, { signal });
    if (!r) break;
    r.data.forEach(o => out.push(remember(toCard(o))));
    url = r.has_more ? r.next_page : null;
  }
  return out;
}

export const ciQuery = ci => `id<=${ci ? ci.toLowerCase() : "c"}`;
export const searchURL = q => "https://scryfall.com/search?q=" + encodeURIComponent(q) + "&order=released&dir=desc";
export function isoDaysAgo(days) { const d = new Date(Date.now() - days * 864e5); return d.toISOString().slice(0, 10); }

const poolCache = new Map();
// Las ~700 cartas más jugadas en una identidad de color (para el generador y las sugerencias rápidas).
export function poolFor(ci) {
  if (!poolCache.has(ci)) {
    const p = search(`${ciQuery(ci)} legal:commander -t:basic game:paper`, { pages: 4 });
    // Si falla, se olvida para que el siguiente intento vuelva a consultar Scryfall.
    p.catch(() => { if (poolCache.get(ci) === p) poolCache.delete(ci); });
    poolCache.set(ci, p);
  }
  return poolCache.get(ci);
}
const newsCache = new Map();
// Cartas nuevas (no reimpresiones) de los últimos `days` días, incluidas las previews aún sin legalidad.
export function newsFor(ci, days = 150) {
  const key = ci + "|" + days;
  if (!newsCache.has(key)) newsCache.set(key, search(`${ciQuery(ci)} date>=${isoDaysAgo(days)} -t:basic game:paper not:reprint`, { order: "released", dir: "desc", pages: 2 }).catch(() => []));
  return newsCache.get(key);
}
// Comandantes nuevos (no reimpresiones) de los últimos `days` días, previews incluidas, con los que se
// conocieron hace menos primero. Scryfall solo ordena por fecha de salida, y eso dejaba arriba la expansión
// que sale más tarde aunque se filtrara hace meses (y las filtraciones de esta semana quedaban fuera):
// se piden varias páginas y se ordenan aquí por la fecha de la preview (o la de salida si no la tiene).
export function newCommanders(days = 120) {
  const known = c => c.previewed || c.released;
  return search(`is:commander not:reprint date>=${isoDaysAgo(days)} game:paper`, { order: "released", dir: "desc", pages: 3 })
    .then(list => list.sort((a, b) => known(b).localeCompare(known(a)) || b.released.localeCompare(a.released)))
    .catch(() => []);
}

// ---------- Filtraciones ----------
// Cuándo se conoció una carta: la fecha de su preview o, si no la tiene, la de salida.
export const knownAt = c => c.previewed || c.released;
const byKnown = list => list.sort((a, b) => knownAt(b).localeCompare(knownAt(a)) || b.released.localeCompare(a.released) || a.name.localeCompare(b.name));
let leakCache = null;
// Cartas nuevas (no reimpresiones) de las colecciones que aún no han salido, las filtradas hace menos primero.
export function leakedCards() {
  if (!leakCache) {
    leakCache = search(`date>${isoDaysAgo(0)} game:paper not:reprint`, { order: "released", dir: "desc", pages: 6 }).then(byKnown);
    leakCache.catch(() => { leakCache = null; });
  }
  return leakCache;
}
let setsCache = null;
// Colecciones que aún no han salido, la más cercana primero: [{ code, name, type, released, count, icon }].
export function upcomingSets() {
  if (!setsCache) {
    const today = isoDaysAgo(0);
    setsCache = sf("/sets").then(r => (r && r.data || [])
      .filter(s => s.released_at && s.released_at > today && !s.digital && s.card_count > 0)
      .map(s => ({ code: s.code, name: s.name, type: s.set_type, released: s.released_at, count: s.card_count, icon: s.icon_svg_uri || "" }))
      .sort((a, b) => a.released.localeCompare(b.released) || a.name.localeCompare(b.name)));
    setsCache.catch(() => { setsCache = null; });
  }
  return setsCache;
}
const setCards = new Map();
// Todas las cartas reveladas de una colección (reimpresiones incluidas), por número de colección.
export function cardsOfSet(code) {
  if (!setCards.has(code)) {
    const p = search(`e:${code}`, { order: "set", pages: 4 });
    p.catch(() => { if (setCards.get(code) === p) setCards.delete(code); });
    setCards.set(code, p);
  }
  return setCards.get(code);
}

/* ---------- impresiones (el arte concreto que tiene cada uno) ---------- */
// Una impresión se guarda como { s: código de la colección, n: número de coleccionista, f: foil }.
// Sus imágenes y precios se piden a Scryfall y se recuerdan aquí, por «set/número».
const printCache = new Map(), printTried = new Set();
const pkey = p => `${String(p.s).toLowerCase()}/${String(p.n).toLowerCase()}`;
function toPrint(o) {
  const faces = o.card_faces || null, img = o.image_uris || (faces && faces[0].image_uris) || {}, pr = o.prices || {};
  const finishes = o.finishes || [];
  return {
    s: o.set, n: o.collector_number, setName: o.set_name || "", year: (o.released_at || "").slice(0, 4),
    img: img.normal || "", small: img.small || "", art: img.art_crop || "",
    back: faces && faces[1] && faces[1].image_uris ? faces[1].image_uris.normal : "",
    foil: finishes.includes("foil") || finishes.includes("etched"), nonfoil: finishes.includes("nonfoil"),
    usd: parseFloat(pr.usd) || 0, usdF: parseFloat(pr.usd_foil || pr.usd_etched) || 0,
    eur: parseFloat(pr.eur) || 0, eurF: parseFloat(pr.eur_foil || pr.eur_etched) || 0,
  };
}
const keep = x => { printCache.set(pkey(x), x); return x; };
// Todas las impresiones en papel de una carta, de la más nueva a la más antigua.
export async function printings(name) {
  let url = `/cards/search?q=${encodeURIComponent(`!"${name}" game:paper`)}&unique=prints&order=released&dir=desc`;
  const out = [];
  for (let p = 0; p < 4 && url; p++) {
    const r = await sf(url);
    if (!r) break;
    r.data.forEach(o => out.push(keep(toPrint(o))));
    url = r.has_more ? r.next_page : null;
  }
  return out;
}
// Lo que se sabe de una impresión (imágenes y precios), o null si aún no se ha pedido.
export const printInfo = p => (p && p.s && p.n ? printCache.get(pkey(p)) || null : null);
// Pide de golpe las impresiones que aún no se conocen (75 por petición). Devuelve true si ha llegado alguna.
export async function loadPrints(list) {
  const want = [...new Map(list.filter(p => p && p.s && p.n).map(p => [pkey(p), p])).values()].filter(p => !printCache.has(pkey(p)) && !printTried.has(pkey(p)));
  want.forEach(p => printTried.add(pkey(p)));
  let got = false;
  for (let i = 0; i < want.length; i += 75) {
    const r = await sf("/cards/collection", { body: { identifiers: want.slice(i, i + 75).map(p => ({ set: String(p.s), collector_number: String(p.n) })) } });
    (r && r.data || []).forEach(o => { keep(toPrint(o)); got = true; });
  }
  return got;
}
// Imagen de una impresión: la conocida o, si aún no ha llegado, la que sirve Scryfall por set y número.
export function printImg(p, back = false) {
  const x = printInfo(p);
  if (x) return back ? x.back : x.img;
  return `${API}/cards/${encodeURIComponent(String(p.s).toLowerCase())}/${encodeURIComponent(String(p.n).toLowerCase())}?format=image&version=normal${back ? "&face=back" : ""}`;
}
// Precio de una impresión (foil o no) en la moneda elegida, o null si no se sabe.
export function printPrice(p) {
  const x = printInfo(p); if (!x) return null;
  const eur = currency() === "eur", v = p.f ? (eur ? x.eurF : x.usdF) : (eur ? x.eur : x.usd);
  return v || null;
}
