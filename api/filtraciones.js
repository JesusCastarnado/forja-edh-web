// Función de Vercel: mazos de Commander filtrados (o recién revelados) enteros, para «Filtraciones → Mazos».
// Scryfall no publica filtraciones ni dice a qué mazo va cada carta, así que las listas salen de los artículos
// de Card Game Base (cardgamebase.com), que publica cada mazo filtrado completo en una tabla `mtg_deck`.
// Se leen con su API pública de WordPress (que devuelve los artículos enteros: por eso se piden solo 30) y se
// devuelven como listas en texto, con el enlace al artículo.
// GET /api/filtraciones → { decks: [{ id, name, cmds, text, newCards, images, source, site, date }] }
// `images`: { nombre de carta nueva → imagen de la carta en el artículo }. Las cartas filtradas aún no están en
// Scryfall y los artículos no escriben su texto: la imagen es lo único que hay (el texto se lee en ella).
const SITE = "https://cardgamebase.com";
const DAYS = 75; // artículos de los últimos 75 días

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ndash: "–", mdash: "—", hellip: "…" };
const decode = s => String(s || "").replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, k) => {
  if (k[0] === "#") { const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[k.toLowerCase()] ?? m;
});
const strip = s => decode(String(s || "").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

// Nombre del mazo a partir del título: «Merfolk Regiment Precon Decklist: All 100 Cards Leaked!» → «Merfolk Regiment».
export function deckName(title) {
  const t = strip(title).replace(/^(mtg|magic)\s+/i, "").split(/:\s|\s[|–—-]\s/)[0];
  const n = t.replace(/\b(full\s+)?(precons?|preconstructed|commander\s+decks?|deck\s*lists?|decklists?|spoilers?|leaks?|leaked)\b/gi, " ").replace(/\s+/g, " ").trim();
  return n || strip(title);
}
// Artículos que también traen tablas de mazos pero no son la lista tal cual (mejoras, presupuesto, rankings…).
const NOT_A_LIST = /upgrade|guide|swaps?|budget|ranked|ranking|tier|review|best\b/i;

// Las tablas `mtg_deck` de un artículo → [{ heading, cmds: [nombre], cards: [{ q, name, isNew }] }].
export function parseDecks(html) {
  const out = [], re = /<table[^>]*class="[^"]*\bmtg_deck\b[^"]*"[^>]*>([\s\S]*?)<\/table>/gi;
  let m;
  while ((m = re.exec(html))) {
    // El título más cercano antes de la tabla (para artículos con varios mazos).
    const before = html.slice(0, m.index), hs = [...before.matchAll(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/gi)];
    const heading = hs.length ? strip(hs[hs.length - 1][1]) : "";
    const deck = { heading, cmds: [], cards: [] };
    let section = "";
    // Cabeceras «Creatures (32)» en negrita y líneas «1&nbsp;<a …>Nombre</a>», en el orden en que salen.
    const tok = /<(?:span|strong|b)[^>]*>([^<]*\(\d+\)[^<]*)<\/(?:span|strong|b)>|(\d+)(?:&nbsp;|\s|\u00a0)+<a[^>]*>([\s\S]*?)<\/a>/gi;
    let t;
    while ((t = tok.exec(m[1]))) {
      if (t[1] != null) { section = strip(t[1]).replace(/\s*\(\d+\)\s*$/, "").toLowerCase(); continue; }
      const q = parseInt(t[2], 10), name = strip(t[3]);
      if (!name || !(q > 0) || q > 99) continue;
      if (/^commanders?$/.test(section)) deck.cmds.push(name);
      else {
        // Una carta nueva que el artículo pone también en su tipo: se cuenta una vez, marcada como nueva.
        const isNew = /^new cards?/.test(section), same = deck.cards.find(c => c.name.toLowerCase() === name.toLowerCase());
        if (same) { same.isNew = same.isNew || isNew; continue; }
        deck.cards.push({ q, name, isNew });
      }
    }
    if (deck.cmds.length && deck.cards.length) out.push(deck);
  }
  return out;
}

// Imágenes de cartas del artículo: { alt, url } (el `src` de verdad va en data-src; src es un marcador).
export function parseImages(html) {
  const out = [];
  for (const m of String(html || "").matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0], attr = k => { const a = new RegExp(`\\s${k}="([^"]*)"`, "i").exec(tag); return a ? decode(a[1]) : ""; };
    const url = [attr("data-src"), attr("src")].find(u => /^https:\/\//i.test(u));
    if (url) out.push({ alt: attr("alt"), url });
  }
  return out;
}
const key = s => decode(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
// La imagen de cada carta: la que tiene su nombre al principio del texto alternativo o del nombre de archivo.
export function imagesFor(names, imgs) {
  const out = {};
  for (const n of names) {
    const k = key(n); if (k.length < 3) continue;
    const hit = imgs.find(i => key(i.alt).startsWith(k)) || imgs.find(i => key(decodeURIComponent(i.url.split("/").pop() || "")).startsWith(k));
    if (hit) out[n] = hit.url;
  }
  return out;
}

export const toText = d => `Commander\n${d.cmds.map(n => `1 ${n}`).join("\n")}\n\nDeck\n${d.cards.map(c => `${c.q} ${c.name}`).join("\n")}`;

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });
  const after = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 19);
  const url = `${SITE}/wp-json/wp/v2/posts?search=decklist&after=${after}&per_page=30&orderby=date&order=desc&_fields=id,date,modified,link,title,content`;
  try {
    const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "ForjaEDH/1.0 (filtraciones)" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return res.status(502).json({ error: "Card Game Base no ha respondido bien" });
    const posts = await r.json();
    const seen = new Set(), decks = [];
    for (const p of Array.isArray(posts) ? posts : []) {
      if (NOT_A_LIST.test(strip(p.title && p.title.rendered))) continue;
      const html = (p.content && p.content.rendered) || "", found = parseDecks(html), imgs = parseImages(html);
      found.forEach((d, i) => {
        const key = d.cmds.map(n => n.toLowerCase()).sort().join("|");
        if (seen.has(key)) return; // el mismo mazo en otro artículo (se queda el más reciente)
        seen.add(key);
        const name = found.length > 1 && d.heading ? deckName(d.heading) : deckName(p.title && p.title.rendered);
        decks.push({
          id: `cgb-${p.id}-${i}`, name: name.slice(0, 80), cmds: d.cmds, text: toText(d),
          newCards: d.cards.filter(c => c.isNew).map(c => c.name),
          images: imagesFor(d.cards.filter(c => c.isNew).map(c => c.name).concat(d.cmds), imgs),
          source: p.link, site: "Card Game Base", date: p.modified || p.date,
        });
      });
    }
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({ decks });
  } catch {
    return res.status(502).json({ error: "No se pudo conectar con Card Game Base" });
  }
}
