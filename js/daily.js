// «Comandante del día»: uno nuevo cada día, el mismo para todos ese día (se elige a partir de la fecha).
// Primero, el que haya programado el administrador para ese día (tabla daily_commanders de Supabase, desde Admin).
// Si no hay ninguno: comandantes recién salidos (últimas expansiones) y, algunos días, uno de los más jugados
// o uno curioso de la lista de abajo. Se guarda el del día en el navegador para no repetir consultas.
import * as SF from "./scryfall.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const KEY = "forja-comandante-dia";

// Comandantes curiosos o divertidos, con el porqué en una frase.
const FUN = [
  ["Zedruu the Greathearted", "Regala sus permanentes (a veces, los peores) a los rivales y roba cartas por ello."],
  ["Phelddagrif", "Un hipopótamo morado que vuela y reparte regalos para que la mesa le deje en paz."],
  ["Gonti, Lord of Luxury", "Te pasas la partida jugando las cartas de tus rivales."],
  ["Grenzo, Dungeon Warden", "Saca criaturas del fondo de tu biblioteca: nunca sabes qué va a salir."],
  ["Kynaios and Tiro of Meletis", "Todos roban y bajan tierras: el rey del «group hug»."],
  ["The Gitrog Monster", "Una rana que se come tus tierras y te hace robar sin parar."],
  ["Yennett, Cryptic Sovereign", "Solo le gustan los hechizos de coste impar, y los lanza gratis."],
  ["Obeka, Brute Chronologist", "Termina el turno cuando a ella le conviene."],
  ["Kenrith, the Returned King", "Un poco de todo para todos: vidas, cartas, contadores y criaturas."],
  ["Gluntch, the Bestower", "Reparte regalos cada turno y aprovecha los que se quedan sobre la mesa."],
  ["Okaun, Eye of Chaos", "Gana o pierde lanzando monedas al aire."],
  ["Ruhan of the Fomori", "Ataca cada turno a un rival al azar, le guste a quien le guste."],
  ["Phenax, God of Deception", "Tus criaturas dejan sin cartas en la biblioteca a los rivales."],
  ["Tergrid, God of Fright", "Se queda con todo lo que los rivales descartan o sacrifican."],
  ["Atla Palani, Nest Tender", "Huevos que, al romperse, sacan cualquier criatura de tu mazo."],
  ["Yidris, Maelstrom Wielder", "Cascada en todos los hechizos: cada carta trae otra gratis."],
  ["Marchesa, the Black Rose", "Política y criaturas que vuelven del cementerio una y otra vez."],
  ["Rakdos, the Showstopper", "Monedas al aire: cada criatura se salva o muere según salga."],
];

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (key, n) => { const d = new Date(key + "T12:00:00"); d.setDate(d.getDate() + n); return dayKey(d); };
const dayNum = key => Math.floor(Date.parse(key + "T12:00:00Z") / 864e5);
const hash = n => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; return (x * 2246822519) >>> 0; };
const fmtDate = iso => { const [y, m, d] = iso.split("-"); return `${+d}/${+m}/${y}`; };

// Lo programado en Admin entre dos días (incluidos): Map día → { day, name, reason, author, feedback_id }.
// Si la tabla aún no existe o no hay conexión, un Map vacío (y la web elige sola).
export async function scheduled(from, to = from) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return new Map();
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/daily_commanders?select=day,name,reason,author,feedback_id&day=gte.${from}&day=lte.${to}&order=day`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, signal: ctl.signal });
    if (!r.ok) return new Map();
    return new Map((await r.json()).map(x => [x.day, x]));
  } catch { return new Map(); } finally { clearTimeout(t); }
}

// Listas para elegir sola (se piden una vez por visita).
let freshP = null, popP = null;
// Comandantes nuevos y ya a la venta (con legalidad): los más jugados de las últimas expansiones.
function fresh() {
  // not:reprint: solo cartas que se estrenan (no las reediciones antiguas que vienen en la colección nueva).
  return freshP ||= SF.search(`is:commander legal:commander game:paper not:reprint date>=${SF.isoDaysAgo(60)}`, { order: "edhrec" })
    .then(list => list.filter(c => c.legal && c.isCmd && c.released).sort((a, b) => a.rank - b.rank).slice(0, 12)).catch(() => (freshP = null, []));
}
function popular() {
  return popP ||= SF.search("is:commander legal:commander game:paper", { order: "edhrec" })
    .then(list => list.filter(c => c.isCmd).slice(0, 60)).catch(() => (popP = null, []));
}

// El que elegiría la web sola para un día: { c, kind: "nuevo" | "popular" | "curioso", reason } o null.
// Tres de cada cuatro días, uno recién salido (si hay); el cuarto, uno popular o uno curioso, alternando.
// Cada lista se recorre en orden, día a día, para que no se repita hasta haber pasado por todos.
export async function autoPick(day) {
  const n = dayNum(day), week = Math.floor(n / 4), slot = n % 4;
  const fresher = slot !== 3 ? (await fresh()).filter(c => c.released <= day) : [];
  if (fresher.length) {
    const c = fresher[(week * 3 + slot) % fresher.length];
    return { c, kind: "nuevo", reason: `Recién salido en ${c.set}${c.released ? ` (${fmtDate(c.released)})` : ""}.` };
  }
  if (slot !== 3 || week % 2 === 0) {
    const pop = await popular();
    if (pop.length) return { c: pop[(slot !== 3 ? n : hash(week)) % pop.length], kind: "popular", reason: "Uno de los comandantes más populares en EDHREC ahora mismo." };
  }
  const start = Math.floor(week / 2);
  for (let k = 0; k < FUN.length; k++) {
    const [name, why] = FUN[(start + k) % FUN.length];
    await SF.collection([name]).catch(() => {});
    const c = SF.cached(name);
    if (c && c.legal) return { c, kind: "curioso", reason: why };
  }
  return null;
}

// Un día programado, con su carta buscada en Scryfall (null si no se encuentra).
export async function fromScheduled(row) {
  await SF.collection([row.name]).catch(() => {});
  const c = SF.cached(row.name);
  return c ? { c, kind: "elegido", reason: row.reason || "Elegido por Forja EDH.", author: row.author || "" } : null;
}

// Devuelve { c, kind, reason, author?, day } o null si no hay conexión con Scryfall.
export async function commanderOfDay(now = new Date()) {
  const day = dayKey(now);
  // Lo programado manda siempre (así un cambio en Admin se ve al momento, aunque ya hubiera uno guardado).
  const row = (await scheduled(day)).get(day);
  let pick = row ? await fromScheduled(row) : null;
  if (!pick) {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
    if (saved && saved.day === day && saved.kind !== "elegido") {
      await SF.collection([saved.name]).catch(() => {});
      const c = SF.cached(saved.name);
      if (c) return { ...saved, c };
    }
    pick = await autoPick(day);
  }
  if (!pick) return null;
  const out = { day, name: pick.c.name, kind: pick.kind, reason: pick.reason, author: pick.author || "" };
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch {}
  return { ...out, c: pick.c };
}

export const KIND = { nuevo: "Novedad", popular: "Lo más jugado", curioso: "Curioso", elegido: "Elegido" };
