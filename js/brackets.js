// Brackets de Commander: las reglas oficiales en un solo sitio. Cuando Wizards las cambie, se tocan aquí
// (y en el texto de api/claude.js) y se sube RULES: los brackets guardados se vuelven a calcular solos.
// Fuente: https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
// La lista de Game Changers la trae Scryfall (c.gc); sus categorías no, así que la de maná rápido va aquí.
import { norm } from "./scryfall.js";

export const RULES = "2026-12-14";
export const RULES_URL = "https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026";
export const BRK = { 1: "Exhibition", 2: "Battlecruiser", 3: "Clash", 4: "High-Power", 5: "Unlimited" };
// Lo que se espera de cada bracket. gc: máximo de Game Changers; fast: cuántos pueden ser maná rápido.
export const LIMITS = {
  1: { gc: 0, fast: 0, turns: 1, combos: false, mld: false, setup: 9 },
  2: { gc: 0, fast: 0, turns: 1, combos: false, mld: false, setup: 8 },
  3: { gc: 3, fast: 0, turns: 1, combos: false, mld: false, setup: 7 },
  4: { gc: 6, fast: 3, turns: Infinity, combos: true, mld: false, setup: 5 },
  5: { gc: Infinity, fast: Infinity, turns: Infinity, combos: true, mld: true, setup: 0 },
};
// Para los prompts de la IA.
export const BRIEF = {
  2: "B2 Battlecruiser: sin Game Changers, sin combos de dos cartas, como mucho una carta de turno extra y sin destrucción masiva de tierras; partidas largas, unos 8 turnos antes de que alguien pierda",
  3: "B3 Clash: como máximo 3 Game Changers y ninguno de maná rápido permanente, sin combos de dos cartas (ni siquiera tarde), como mucho una carta de turno extra y sin destrucción masiva de tierras; unos 7 turnos antes de que alguien pierda",
  4: "B4 High-Power: como máximo 6 Game Changers, de los que como mucho 3 son maná rápido permanente; combos de dos cartas y turnos extra permitidos; sin destrucción masiva de tierras; unos 5 turnos antes de que alguien pierda",
  5: "B5 Unlimited (incluye cEDH): sin ninguna restricción, el mazo más fuerte posible",
};

const set = s => new Set(s.split("|").map(norm));
// Categoría «Permanent Fast Mana» de la lista oficial de Game Changers (Sol Ring no cuenta).
const FAST = set("Ancient Tomb|Chrome Mox|Gaea's Cradle|Gemstone Caverns|Grim Monolith|Lion's Eye Diamond|Mana Vault|Mishra's Workshop|Mox Amber|Mox Diamond|Mox Opal|Serra's Sanctum");
// Destrucción o bloqueo masivo de tierras. No hay lista oficial: son las más claras y jugadas.
const MLD = set("Armageddon|Ravages of War|Catastrophe|Cataclysm|Jokulhaups|Obliterate|Decree of Annihilation|Devastation|Ruination|Sunder|Wildfire|Destructive Force|Burning of Xinye|Impending Disaster|Fall of the Thran|Tectonic Break|Epicenter|Global Ruin|Boom // Bust|Apocalypse|Worldfire|Worldslayer|Death Cloud|Keldon Firebombers|Thoughts of Ruin|Bend or Break|Balancing Act|Restore Balance|Realm Razer|Bearer of the Heavens|Myojin of Infinite Rage|Soulscour|Blood Moon|Magus of the Moon|Harbinger of the Seas|Winter Moon|Back to Basics|Contamination|Infernal Darkness|Ritual of Subdual|Naked Singularity|Reality Twist|Winter Orb|Static Orb|Stasis|Hokori, Dust Drinker|Rising Waters|Mana Breach|Overburden|Storm Cauldron|Mana Vortex|Land Equilibrium|Boil|Choke|Tsunami|Flashfires|Acid Rain|Boiling Seas");
// Dan el turno extra a un rival: no cuentan.
const NOT_MINE = set("Emrakul, the Promised End|Perch Protection");

const front = c => norm(String(c.name).split(" // ")[0]);
const inSet = (s, c) => s.has(norm(c.name)) || s.has(front(c));
export const isFastMana = c => !!c.gc && inSet(FAST, c);
export const isMLD = c => inSet(MLD, c);
// Cartas de turno extra. Los planeswalkers que lo dan con su habilidad final no cuentan (Wizards pone a Ral Zarek de ejemplo).
export const isExtraTurn = c => /\btakes? (an|one|two|three|x|that many) extra turns?\b/i.test(c.text || "") && !/Planeswalker/.test(c.type || "") && !inSet(NOT_MINE, c);
// Combos de dos cartas que ganan o son infinitos. Si además piden otra pieza («un sacrificador»), ya no son de dos.
export const isTwoCard = v => v.cards.length <= 2 && !v.needs && v.produces.some(p => /infinite|win the game|lose the game/i.test(p));

// cards: cartas del mazo con los comandantes; combos: los completos del mazo (o null si no se han buscado).
// → { bracket, fast, turns, mld, two, why: [{ b, text, cards }], down }: por qué no puede ser menos de B`b`
// y (down) qué quitar para bajar al bracket anterior.
// B1 depende de la intención (un mazo temático sin buscar potencia), así que lo mínimo que se estima es B2.
export function classify(cards, combos = null) {
  const gc = cards.filter(c => c.gc), fast = gc.filter(isFastMana), turns = cards.filter(isExtraTurn), mld = cards.filter(isMLD);
  const two = (combos || []).filter(isTwoCard), why = [], names = a => a.map(c => c.name);
  const least = (test) => [2, 3, 4, 5].find(b => test(LIMITS[b]));
  const add = (b, text, list) => { if (b > 2) why.push({ b, text, cards: list }); };
  add(least(l => gc.length <= l.gc), `${gc.length} Game ${gc.length === 1 ? "Changer" : "Changers"}`, names(gc));
  add(least(l => fast.length <= l.fast), `${fast.length} Game ${fast.length === 1 ? "Changer" : "Changers"} de maná rápido`, names(fast));
  add(least(l => l.combos || !two.length), two.length === 1 ? "Un combo de dos cartas" : `${two.length} combos de dos cartas`, two.map(v => v.cards.map(c => c.name).join(" + ")));
  add(least(l => turns.length <= l.turns), `${turns.length} cartas de turno extra`, names(turns));
  add(least(l => l.mld || !mld.length), "Destrucción o bloqueo masivo de tierras", names(mld));
  why.sort((a, b) => b.b - a.b);
  const bracket = why.length ? why[0].b : 2, l = LIMITS[bracket - 1], down = [];
  if (bracket > 2) {
    const of = fast.length - l.fast, og = gc.length - l.gc - Math.max(0, of); // los de maná rápido que se quitan también son Game Changers
    if (of > 0) down.push(`quita ${of} de maná rápido`);
    if (og > 0) down.push(`quita ${og} Game ${og === 1 ? "Changer" : "Changers"}${of > 0 ? " más" : ""}`);
    if (two.length && !l.combos) down.push(two.length === 1 ? "rompe el combo de dos cartas" : "rompe los combos de dos cartas");
    if (turns.length > l.turns) down.push("deja como mucho una carta de turno extra");
    if (mld.length && !l.mld) down.push("quita la destrucción o bloqueo masivo de tierras");
  }
  return { bracket, fast, turns, mld, two, why, down };
}

// Para montar mazos: dice si una carta cabe en el bracket con las que ya hay. `add` la cuenta.
export function gate(bracket, cards = []) {
  const l = LIMITS[bracket] || LIMITS[3], n = { gc: 0, fast: 0, turns: 0 };
  const add = c => { if (c.gc) n.gc++; if (isFastMana(c)) n.fast++; if (isExtraTurn(c)) n.turns++; };
  cards.forEach(add);
  return { add, fits: c => !(c.gc && n.gc >= l.gc) && !(isFastMana(c) && n.fast >= l.fast) && !(isExtraTurn(c) && n.turns >= l.turns) && (l.mld || !isMLD(c)) };
}
