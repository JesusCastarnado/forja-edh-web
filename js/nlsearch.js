// Buscador en lenguaje natural: convierte una petición en español («cartas gruul que limpien artefactos»,
// «dimir que milee a toda la mesa», «ping de poco daño») en una búsqueda de Scryfall. Sin IA: un diccionario
// de colores, tipos, costes y efectos. Devuelve también qué ha entendido, para enseñarlo y poder corregirlo.
//
// toScryfall(texto) → { q, parts: [{ kind, label }], rest: [palabras que no ha entendido] }

const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* ---------- colores ---------- */
const COMBOS = {
  azorius: "wu", dimir: "ub", rakdos: "br", gruul: "rg", grull: "rg", grul: "rg", selesnya: "gw", orzhov: "wb", izzet: "ur", golgari: "bg", boros: "rw", simic: "gu",
  esper: "wub", grixis: "ubr", jund: "brg", naya: "rgw", bant: "gwu", abzan: "wbg", junk: "wbg", jeskai: "urw", sultai: "bgu", mardu: "rwb", temur: "gur",
};
const COLOR_WORDS = [
  [/\bblanc[oa]s?\b|\bwhite\b/, "w", "blanco"], [/\bazul(es)?\b|\bblue\b/, "u", "azul"], [/\bnegr[oa]s?\b|\bblack\b/, "b", "negro"],
  [/\broj[oa]s?\b|\bred\b/, "r", "rojo"], [/\bverdes?\b|\bgreen\b/, "g", "verde"],
];
const CNAME = { w: "blanco", u: "azul", b: "negro", r: "rojo", g: "verde" };

/* ---------- tipos de carta y de criatura ---------- */
const TYPES = [
  [/\bcriaturas?\b/, "t:creature", "criatura"], [/\bartefactos?\b/, "t:artifact", "artefacto"], [/\bencantamientos?\b/, "t:enchantment", "encantamiento"],
  [/\binstantane[oa]s?\b|\binstants?\b/, "t:instant", "instantáneo"], [/\bconjuros?\b|\bsorcery\b|\bsorceries\b/, "t:sorcery", "conjuro"],
  [/\bplaneswalkers?\b/, "t:planeswalker", "planeswalker"], [/\btierras?\b/, "t:land", "tierra"], [/\bequipos?\b|\bequipamientos?\b/, "t:equipment", "equipo"],
  [/\bauras?\b/, "t:aura", "aura"], [/\blegendari[oa]s?\b/, "t:legendary", "legendaria"], [/\bbatallas?\b/, "t:battle", "batalla"],
  [/\bvehiculos?\b/, "t:vehicle", "vehículo"], [/\bsagas?\b/, "t:saga", "saga"],
];
const TRIBES = [
  [/\belf[oa]s?\b|\belves\b/, "elf", "elfos"], [/\bgoblins?\b|\btrasgos?\b/, "goblin", "goblins"], [/\bzombi(e|s|es)?\b/, "zombie", "zombis"],
  [/\bvampir[oa]s?\b/, "vampire", "vampiros"], [/\bdragon(es)?\b/, "dragon", "dragones"], [/\bangel(es)?\b/, "angel", "ángeles"],
  [/\bdemonios?\b/, "demon", "demonios"], [/\bmerfolks?\b|\btritones?\b/, "merfolk", "tritones"], [/\bhuman[oa]s?\b/, "human", "humanos"],
  [/\bsoldados?\b/, "soldier", "soldados"], [/\bcaballeros?\b/, "knight", "caballeros"], [/\bmagos?\b|\bhechiceros?\b/, "wizard", "magos"],
  [/\bpiratas?\b/, "pirate", "piratas"], [/\bdinosaurios?\b/, "dinosaur", "dinosaurios"], [/\bgatos?\b/, "cat", "gatos"], [/\bperros?\b/, "dog", "perros"],
  [/\bslivers?\b/, "sliver", "slivers"], [/\bninjas?\b/, "ninja", "ninjas"], [/\bespiritus?\b/, "spirit", "espíritus"], [/\bhadas?\b/, "faerie", "hadas"],
  [/\bratas?\b/, "rat", "ratas"], [/\bardillas?\b/, "squirrel", "ardillas"], [/\bclerigos?\b/, "cleric", "clérigos"], [/\bpicaros?\b/, "rogue", "pícaros"],
  [/\bguerreros?\b/, "warrior", "guerreros"], [/\bbestias?\b/, "beast", "bestias"], [/\bhidras?\b/, "hydra", "hidras"], [/\beldrazis?\b/, "eldrazi", "eldrazi"],
  [/\bsaprolings?\b/, "saproling", "saprolings"], [/\bpajaros?\b|\baves\b/, "bird", "pájaros"], [/\bkrakens?\b|\bpulpos?\b/, "kraken", "krakens"],
];

/* ---------- efectos (lo que hace la carta) ---------- */
// Cada efecto: patrón en el texto en español → trozo de búsqueda de Scryfall (texto de reglas en inglés).
const EFFECTS = [
  // Barridos según lo que limpian
  { re: /\b(limpi|destru|barr|arras|reviente|revent|cargu?e?|quit)\w*\b[^.]{0,25}\bartefactos?\b|\bbarridos? de artefactos\b/, q: 'o:/(destroy|exile) (all|each)[^.]*artifact/', label: "limpia artefactos", eat: /\bartefactos?\b/ },
  { re: /\b(limpi|destru|barr|arras|quit)\w*\b[^.]{0,25}\bencantamientos?\b/, q: 'o:/(destroy|exile) (all|each)[^.]*enchantment/', label: "limpia encantamientos", eat: /\bencantamientos?\b/ },
  { re: /\b(limpi|destru|barr|arras|mat)\w*\b[^.]{0,25}\b(todas las criaturas|las criaturas|criaturas)\b|\bwrath\b/, q: '(o:/(destroy|exile) (all|each)[^.]*creature/ or o:/all creatures get -/ or o:/damage to each creature/)', label: "limpia criaturas", eat: /\bcriaturas?\b/ },
  { re: /\b(limpi|destru|barr|arras)\w*\b[^.]{0,15}\b(la )?mesa\b|\bbarridos?\b|\bboard ?wipes?\b|\bwipes?\b/, q: '(o:/(destroy|exile|return) (all|each) (creatures|nonland permanents|permanents|other creatures)/ or o:/all creatures get -/ or o:/damage to each creature/)', label: "barrido" },
  { re: /\b(limpi|exili|vaci)\w*\b[^.]{0,20}\bcementerios?\b|\bodio al cementerio\b/, q: 'o:/exile (all|each|target player.s|all cards from)[^.]*graveyard/', label: "limpia cementerios", eat: /\bcementerios?\b/ },
  // Mill (molienda)
  { re: /\b(mil|mill|muel|mol)\w*\b[^.]{0,40}\b(toda la mesa|todos|cada oponente|cada jugador|todos los oponentes|los oponentes|la mesa)\b/, q: "o:/(each opponent|each player|each other player) mills?/", label: "mill a todos los oponentes", eat: /\b(toda la mesa|todos los oponentes|los oponentes|cada oponente|cada jugador|la mesa|todos)\b/ },
  { re: /\b(mil|mill|muel|mol)\w*\b[^.]{0,30}\b(un oponente|oponente|un jugador|objetivo)\b/, q: "o:/target (player|opponent) mills?/", label: "mill a un oponente", eat: /\b(un oponente|oponente|un jugador|objetivo)\b/ },
  { re: /\b(milea|milee|milen|mileen|milear|mileo|mill|mills|milling|muela|muelan|moler|molienda|muele)\b/, q: "o:/mills? /", label: "mill" },
  // Daño
  { re: /\bping\w*\b|\bpoco dano\b|\b1 (punto )?de dano\b|\bun (punto )?de dano\b/, q: "o:/deals? [12] damage to (any target|each opponent|target (player|opponent|creature|planeswalker)|each creature)/", label: "ping (1–2 de daño)", eat: /\b(con )?poco dano\b|\bdano\b/ },
  { re: /\bdano a (todos|cada oponente|todos los oponentes|la mesa)\b|\bquema a todos\b/, q: "o:/damage to each (opponent|player)/", label: "daño a cada oponente", eat: /\b(dano a )?(todos los oponentes|cada oponente|la mesa|todos)\b/ },
  { re: /\bdrena\w*\b|\bpierden? vidas?\b|\bdrain\b/, q: "o:/(each opponent|target player|target opponent) loses \\d+ life/", label: "drenar vidas", eat: /\b(vidas?|a cada oponente|cada oponente|a todos los oponentes|a todos)\b/g },
  { re: /\bburn\b|\bquema\w*\b|\bhace dano\b|\bhagan dano\b/, q: "o:/deals? (\\d+|x) damage/", label: "hace daño" },
  // Cartas
  { re: /\brob[ae]\w*\b|\brobo\b|\bcard draw\b|\broben\b/, q: "o:/draws? (a|two|three|four|x|\\w+) cards?/", label: "robo de cartas" },
  { re: /\btutor\w*\b|\bbusca(r|n)? (una|cualquier) carta\b/, q: "o:/search your library for (a|an|up to \\w+) (card|creature|instant|sorcery|artifact|enchantment|planeswalker)/", label: "tutor" },
  { re: /\bcontrahechiz\w*\b|\bcontrarrest\w*\b|\bcounterspells?\b/, q: "o:/counter target/", label: "contrahechizo" },
  { re: /\bdescart\w*\b[^.]{0,20}\b(oponentes?|rivales?)\b|\bque descarten\b/, q: "o:/(each opponent|target (player|opponent)) discards/", label: "descarte al rival", eat: /\b(oponentes?|rivales?)\b/ },
  { re: /\bwheel\b|\bdescart\w* (la|su|tu) mano y rob\w*\b/, q: "o:/discards? (their|your) hand/ o:/draws?/", label: "wheel (descartar la mano y robar)" },
  // Maná
  { re: /\bbusca\w* (de )?tierras?\b|\btierras? (al|en el) campo\b|\bsaca\w* tierras?\b/, q: "o:/search your library for [^.]*lands?/", label: "busca tierras", eat: /\btierras?\b/ },
  { re: /\bramp\b|\bacelera\w*\b|\bmana extra\b|\bbusca\w* tierras?\b|\btierras? adicional\w*\b|\bpiedras? de mana\b/, q: "(o:/search your library for [^.]*lands?[^.]*battlefield/ or o:/add \\{/ or o:/additional land/)", label: "ramp", eat: /\btierras?\b/ },
  { re: /\btesoros?\b|\btreasures?\b/, q: "o:/create [^.]*treasure/", label: "crea tesoros" },
  // Criaturas y fichas
  { re: /\bfichas?\b|\btokens?\b|\bcrea\w* criaturas\b/, q: "o:/create [^.]*token/", label: "crea fichas", eat: /\bcriaturas\b/ },
  { re: /\breanim\w*\b|\bresucit\w*\b|\bdel cementerio al campo\b|\bdevuelv\w* [^.]{0,20}cementerio al campo\b/, q: "o:/return [^.]*from (your|a|their|any) graveyards? to the battlefield/", label: "reanimar", eat: /\bcementerio\b|\bcampo\b/ },
  { re: /\brecuper\w*\b[^.]{0,25}\bcementerio\b|\bdel cementerio a la mano\b/, q: "o:/return [^.]*from your graveyard to your hand/", label: "recuperar del cementerio", eat: /\bcementerio\b|\bmano\b/ },
  { re: /\bblink\b|\bparpade\w*\b|\bexili\w* y (la |lo )?devuelv\w*\b/, q: "o:/exile [^.]*return (it|that card|them|those cards) to the battlefield/", label: "parpadeo (blink)" },
  { re: /\bsacrific\w*\b|\baristocrat\w*\b/, q: "o:sacrifice", label: "sacrificar" },
  { re: /\bcuando (una criatura |algo )?muer\w*\b|\bal morir\b/, q: "o:/whenever [^.]*dies/", label: "cuando muere" },
  { re: /\bcontadores? \+1\/\+1\b|\b\+1\/\+1\b/, q: 'o:"+1/+1 counter"', label: "contadores +1/+1" },
  { re: /\bprolifer\w*\b/, q: "o:proliferate", label: "proliferar" },
  { re: /\bcombate adicional\b|\bcombates extra\b|\bdoble combate\b/, q: 'o:"additional combat"', label: "combate adicional" },
  { re: /\btoma\w* el control\b|\brobar el control\b|\bganar el control\b|\broba\w* criaturas\b/, q: 'o:"gain control"', label: "robar el control" },
  { re: /\bcopi\w*\b[^.]{0,15}\bhechizos?\b/, q: "o:/copy target (instant|sorcery|spell)/", label: "copiar hechizos", eat: /\bhechizos?\b/ },
  { re: /\bclon\w*\b|\bcopi\w*\b[^.]{0,15}\bcriaturas?\b/, q: "o:/(copy of|enter as a copy)/", label: "clonar", eat: /\bcriaturas?\b/ },
  { re: /\benderez\w*\b|\buntap\b/, q: "o:untap", label: "enderezar" },
  { re: /\bduplic\w*\b|\bdobl[ae]\w*\b/, q: "o:/(double|twice that many)/", label: "duplicar" },
  { re: /\bcuando entra\w*\b|\bal entrar\b|\betb\b/, q: "o:/when [^.]* enters/", label: "al entrar" },
  { re: /\bquit\w* (una )?criatura\b|\bremoval\b|\bdestru\w* (una )?criatura\b|\bexili\w* (una )?criatura\b|\belimin\w*\b/, q: "o:/(destroy|exile) target (creature|permanent|nonland permanent)/", label: "removal", eat: /\bcriaturas?\b/ },
  // Vida y protección
  { re: /\bgan\w* vidas?\b|\blifegain\b|\bvinculo vital\b|\blifelink\b/, q: "(o:/gains? [^.]*life/ or keyword:lifelink)", label: "ganar vida" },
  { re: /\bproteg\w*\b|\bindestructibles?\b|\bantimaleficio\b|\bhexproof\b/, q: "o:/(hexproof|indestructible|protection from|phases? out)/", label: "protección" },
  { re: /\bvuel[ae]n?\b|\bvoladoras?\b|\bflying\b/, q: "keyword:flying", label: "vuela" },
  { re: /\bprisa\b|\bhaste\b/, q: "keyword:haste", label: "prisa" },
  { re: /\barroll\w*\b|\btrample\b/, q: "keyword:trample", label: "arrollar" },
  { re: /\btoque mortal\b|\bdeathtouch\b/, q: "keyword:deathtouch", label: "toque mortal" },
];

/* ---------- coste, precio, fuerza ---------- */
function costs(t, add) {
  let m;
  if ((m = /\b(?:por|de|coste|cuest\w*|cmc|mv)\s*(\d+)\s*(?:mana\w*\s*)?o menos\b|\bmenos de (\d+) manas?\b|\bhasta (\d+) manas?\b/.exec(t))) {
    const n = +(m[1] || m[2] || m[3]); const max = m[2] ? n - 1 : n; add("cost", `mv<=${max}`, `coste ${max} o menos`); return m[0];
  }
  if ((m = /\b(?:coste|cuesta\w*|cmc|mv|de)\s*(\d+)\s*(?:o mas)\b/.exec(t))) { add("cost", `mv>=${m[1]}`, `coste ${m[1]} o más`); return m[0]; }
  if ((m = /\b(?:coste|cuesta\w*|cmc|mv)\s*(\d+)\b|\bde (\d+) manas?\b/.exec(t))) { const n = m[1] || m[2]; add("cost", `mv=${n}`, `coste ${n}`); return m[0]; }
  if ((m = /\bbarat[oa]s?\b|\bde coste bajo\b|\bcoste bajo\b/.exec(t))) { add("cost", "mv<=3", "baratas (coste 3 o menos)"); return m[0]; }
  return "";
}
function money(t, add) {
  const m = /\b(?:menos de|por menos de|hasta|maximo|max)\s*(\d+(?:[.,]\d+)?)\s*(€|euros?|eur|\$|dolares?|usd|pavos)\b/.exec(t);
  if (!m) return "";
  const v = m[1].replace(",", "."), eur = /€|eur/.test(m[2]);
  add("price", `${eur ? "eur" : "usd"}<=${v}`, `hasta ${v} ${eur ? "€" : "$"}`);
  return m[0];
}

// Palabras que no aportan (para saber qué no se ha entendido).
const STOP = new Set(("que de del la las el los un una unos unas y o en con para por a al se le les su sus mi mis tu tus mazo mazos carta cartas " +
  "busco buscar quiero dame dime algo alguna algunas alguno algunos color colores hagan haga hace hacen sea sean tenga tengan " +
  "me te nos muy mas menos todo toda bien buena buenas bueno buenos mejor mejores commander edh rollo tipo cosa cosas ej ejemplo " +
  "puedo poder meter jugar juego deck lista crear crea creen cree buscan busque sirva sirvan funcione funcionen").split(" "));
const listES = a => a.length > 1 ? a.slice(0, -1).join(", ") + " y " + a[a.length - 1] : a.join("");

export function toScryfall(text) {
  // Ojo: no se quitan «:», comillas ni barras, para respetar lo que venga en sintaxis de Scryfall.
  let t = " " + fold(text).replace(/[¿?¡!,;()]/g, " ").replace(/\s+/g, " ") + " ";
  const parts = [], q = [];
  const add = (kind, frag, label) => { q.push(frag); parts.push({ kind, label, q: frag }); };
  const cut = s => { if (s) t = t.replace(s, " "); };

  // Lo que ya venga en sintaxis de Scryfall (o:…, t:…, id<=…) se respeta tal cual.
  t = t.replace(/\s([a-z]+(?::|<=|>=|=|<|>)(?:"[^"]*"|\/[^/]*\/|\S+))/g, (all, frag) => { add("raw", frag, frag); return " "; });

  // Colores: gremios y clanes primero, luego colores sueltos. Identidad de color: lo que cabe en un mazo de esos colores.
  let ci = "";
  for (const [w, cs] of Object.entries(COMBOS)) { const re = new RegExp(`\\b${w}\\b`); if (re.test(t)) { ci += cs; parts.push({ kind: "color", label: `${w[0].toUpperCase() + w.slice(1)} (${listES([...cs].map(c => CNAME[c]))})` }); t = t.replace(re, " "); } }
  const mono = /\bmono\s?-?\s?/.test(t);
  for (const [re, c, name] of COLOR_WORDS) if (re.test(t)) { if (!ci.includes(c)) { ci += c; parts.push({ kind: "color", label: name }); } t = t.replace(re, " "); }
  if (/\b(cinco|5) colores\b|\bwubrg\b/.test(t)) { ci = "wubrg"; parts.push({ kind: "color", label: "cinco colores" }); t = t.replace(/\b(cinco|5) colores\b|\bwubrg\b/, " "); }
  if (/\bincolor[oa]s?\b/.test(t)) { ci = ci || "c"; parts.push({ kind: "color", label: "incoloras" }); t = t.replace(/\bincolor[oa]s?\b/, " "); }
  if (ci) q.unshift(ci === "c" ? "id:c" : `id<=${[...new Set(ci)].join("")}`);
  if (mono && ci && ci !== "c") { q.push(`c=${[...new Set(ci)].join("")}`); t = t.replace(/\bmono\s?-?\s?/, " "); }

  cut(money(t, add));
  cut(costs(t, add));
  // Efectos (antes que los tipos: «limpia artefactos» es un efecto, no el tipo artefacto).
  for (const e of EFFECTS) {
    const m = e.re.exec(t); if (!m) continue;
    if (parts.some(p => p.kind === "effect" && p.q === e.q)) continue;
    // Un barrido concreto (de artefactos, de criaturas…) ya incluye el genérico.
    if (e.label === "barrido" && parts.some(p => p.kind === "effect" && /^limpia/.test(p.label))) { t = t.replace(m[0], " "); continue; }
    if (e.label === "mill" && parts.some(p => p.kind === "effect" && /^mill/.test(p.label))) { t = t.replace(m[0], " "); continue; }
    add("effect", e.q, e.label);
    t = t.replace(m[0], " ");
    if (e.eat) t = t.replace(e.eat, " ");
  }
  for (const [re, frag, label] of TYPES) if (re.test(t)) { add("type", frag, label); t = t.replace(re, " "); }
  for (const [re, ty, label] of TRIBES) if (re.test(t)) { add("tribe", `(t:${ty} or o:${ty})`, label); t = t.replace(re, " "); }
  const fz = /\bfuerza (\d+) o mas\b/.exec(t); if (fz) { add("stat", `pow>=${fz[1]}`, `fuerza ${fz[1]} o más`); t = t.replace(fz[0], " "); }

  const rest = t.split(" ").map(w => w.trim()).filter(w => w && w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
  // Si no ha entendido nada, se busca por el nombre con las palabras que haya.
  if (!q.length && rest.length) { q.push(rest.join(" ")); parts.push({ kind: "name", label: `nombre: «${rest.join(" ")}»` }); }
  return { q: q.join(" "), parts, rest: q.length && parts.some(p => p.kind !== "name") ? rest : [] };
}

// Ejemplos para la página (también sirven de pruebas).
export const EXAMPLES = [
  "Gruul que limpie artefactos",
  "Dimir que milee a toda la mesa",
  "Ping de poco daño en rojo",
  "Robo de cartas en azul por 2 o menos",
  "Barridos baratos en blanco",
  "Tutores negros",
  "Ramp verde que busca tierras",
  "Fichas de zombis en negro",
  "Reanimar criaturas en Golgari",
  "Contrahechizos de coste 2",
  "Crear tesoros en Izzet",
  "Drenar vidas a cada oponente en Orzhov",
];
