// Bracket de los mazos guardados, de la comunidad y filtrados. En vez del que se guardó con el mazo (puede ser de
// unas reglas antiguas y no contaba los combos), se calcula con las reglas de ahora y se recuerda en el navegador.
import * as A from "./analysis.js";
import * as Combos from "./combos.js";
import { RULES } from "./brackets.js";

const KEY = "forja-brackets", MAX = 400;
let H = null; // { buildDeck, sharedDeck }
let saved = new Map(); // clave del mazo → bracket
try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); if (v.rules === RULES && Array.isArray(v.list)) saved = new Map(v.list); } catch {}
const session = new Map(), queue = new Map();
let busy = false;

export const initBrk = helpers => { H = helpers; };
const hash = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + t.length.toString(36); };
const keyOf = d => d.text ? hash(d.text) : `c${String(d.share_id || "").replace(/[^\w-]/g, "")}_${+d.updated || 0}`;
function put(k, b) {
  saved.delete(k); saved.set(k, b);
  try { localStorage.setItem(KEY, JSON.stringify({ rules: RULES, list: [...saved].slice(-MAX) })); } catch {}
}
export const remember = (text, b) => put(hash(text), b);
// El bracket si ya se sabe; si no, undefined.
export const peek = d => { const k = keyOf(d); return saved.get(k) ?? session.get(k); };
// «B3», o un hueco que se rellena solo en cuanto se calcula.
export function brkHTML(d) {
  const k = keyOf(d), b = peek(d);
  if (b) return `B${b}`;
  if (!queue.has(k)) { queue.set(k, d); if (!busy) { busy = true; setTimeout(work, 50); } }
  return `<span data-brk="${k}" title="Calculando con las reglas actuales">…</span>`;
}
async function work() {
  for (const [k, d] of queue) { // lo que se añada mientras tanto también se recorre
    let label = "–";
    try {
      const text = d.text || ((await H.sharedDeck(d.share_id)) || {}).text;
      if (text) {
        const deck = await H.buildDeck(text), combos = await Combos.findCombos(deck).catch(() => null);
        const b = A.analyze(deck, { combos }).bracket;
        // Sin los combos el bracket puede quedarse corto: no se guarda, para volver a probar otro día.
        if (combos && !deck.unknown.length) put(k, b); else session.set(k, b);
        label = "B" + b;
      }
    } catch {}
    queue.delete(k);
    document.querySelectorAll(`[data-brk="${k}"]`).forEach(el => { el.textContent = label; el.removeAttribute("title"); });
  }
  busy = false;
}
// Bracket de un mazo ya abierto: se pinta sin combos y se corrige al llegar los de Commander Spellbook.
export async function refine(el, deck) {
  const combos = await Combos.findCombos(deck).catch(() => null);
  if (combos && el && el.isConnected) el.textContent = "B" + A.analyze(deck, { combos }).bracket;
}
