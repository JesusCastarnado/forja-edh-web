// «Comandante del día»: uno nuevo cada día, el mismo para todos ese día (se elige a partir de la fecha).
// Prioridad: comandantes recién salidos (últimas expansiones); algunos días, uno de los más jugados
// o uno curioso de la lista de abajo. Se guarda el del día en el navegador para no repetir consultas.
import * as SF from "./scryfall.js";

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

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayNum = key => Math.floor(Date.parse(key + "T12:00:00Z") / 864e5);
// Barajado fijo a partir de la fecha, para no recorrer las listas siempre en el mismo orden.
const hash = n => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; return (x * 2246822519) >>> 0; };
const fmtDate = iso => { const [y, m, d] = iso.split("-"); return `${+d}/${+m}/${y}`; };

// Comandantes nuevos y ya a la venta (con legalidad): los más jugados de las últimas expansiones.
async function fresh(today) {
  // not:reprint: solo cartas que se estrenan (no las reediciones antiguas que vienen en la colección nueva).
  const list = await SF.search(`is:commander legal:commander game:paper not:reprint date>=${SF.isoDaysAgo(60)}`, { order: "edhrec" });
  return list.filter(c => c.legal && c.isCmd && c.released && c.released <= today).sort((a, b) => a.rank - b.rank).slice(0, 12);
}
async function popular() {
  const list = await SF.search("is:commander legal:commander game:paper", { order: "edhrec" }).catch(() => []);
  return list.filter(c => c.isCmd).slice(0, 60);
}

// Devuelve { c, kind: "nuevo" | "popular" | "curioso", reason, day } o null si no hay conexión con Scryfall.
export async function commanderOfDay(now = new Date()) {
  const day = dayKey(now), n = dayNum(day);
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  if (saved && saved.day === day) {
    await SF.collection([saved.name]).catch(() => {});
    const c = SF.cached(saved.name);
    if (c) return { ...saved, c };
  }
  const isoToday = new Date(now.getTime() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  // Tres de cada cuatro días, uno recién salido (si hay); el cuarto, uno popular o uno curioso, alternando.
  // Cada lista se recorre en orden, día a día, para que no se repita hasta haber pasado por todos.
  const week = Math.floor(n / 4), slot = n % 4;
  const fresher = slot !== 3 ? await fresh(isoToday).catch(() => []) : [];
  let pick = null;
  const popPick = async i => {
    const pop = await popular();
    if (pop.length) { const c = pop[i % pop.length]; pick = { c, kind: "popular", reason: "Uno de los comandantes más populares en EDHREC ahora mismo." }; }
  };
  if (fresher.length) {
    const c = fresher[(week * 3 + slot) % fresher.length];
    pick = { c, kind: "nuevo", reason: `Recién salido en ${c.set}${c.released ? ` (${fmtDate(c.released)})` : ""}.` };
  } else if (slot !== 3) await popPick(n);           // sin novedades: uno popular cada día
  else if (week % 2 === 0) await popPick(hash(week)); // día de «popular»
  if (!pick) {
    const start = Math.floor(week / 2);
    for (let k = 0; k < FUN.length && !pick; k++) {
      const [name, why] = FUN[(start + k) % FUN.length];
      await SF.collection([name]).catch(() => {});
      const c = SF.cached(name);
      if (c && c.legal) pick = { c, kind: "curioso", reason: why };
    }
  }
  if (!pick) return null;
  const out = { day, name: pick.c.name, kind: pick.kind, reason: pick.reason };
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch {}
  return { ...out, c: pick.c };
}

export const KIND = { nuevo: "Novedad", popular: "Lo más jugado", curioso: "Curioso" };
