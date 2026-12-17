// Colección y lista de deseos. Viven en este navegador (localStorage) y, con sesión, también en la nube
// (tabla `collections` de supabase/schema.sql), sincronizadas carta a carta: gana el cambio más reciente.
import { norm } from "./scryfall.js";
import { isBasic } from "./analysis.js";

const KEY = "forja-coleccion";
// items: { clave: { n: nombre, q: copias, w: en la lista de deseos, f: favorita, fa: cuándo se marcó favorita,
//          p: impresión que tienes { s: colección, n: número, f: foil } (opcional), u: última modificación en ms } }
// Una carta con q = 0, w = false y f = false se queda como «borrada» para que el borrado también se sincronice.
// Las favoritas viven aquí para viajar a la nube con la colección (misma tabla `collections`, sin SQL nuevo).
let items = load();
const listeners = new Set();
export const onChange = cb => listeners.add(cb);

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}
function persist(source = "local") {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  listeners.forEach(cb => { try { cb(source); } catch {} });
}
const isBasicName = name => isBasic({ name: String(name) });
const touch = (name, f) => {
  const k = norm(name), it = items[k] ? { ...items[k] } : { n: String(name), q: 0, w: false };
  it.n = String(name); f(it); it.u = Date.now(); items[k] = it;
};

export const qty = name => (items[norm(name)] || {}).q || 0;
// Las tierras básicas cuentan siempre como tuyas.
export const owns = name => isBasicName(name) || qty(name) > 0;
export const wished = name => !!(items[norm(name)] || {}).w;
export const owned = () => Object.values(items).filter(x => x.q > 0);
export const wishlist = () => Object.values(items).filter(x => x.w);
export const isEmpty = () => !owned().length;

export function setQty(name, q) { touch(name, it => { it.q = Math.max(0, Math.min(9999, Math.round(+q || 0))); if (it.q > 0) it.w = false; }); persist(); }
export const add = (name, n = 1) => setQty(name, qty(name) + n);
export function setWish(name, on) { touch(name, it => { it.w = !!on; }); persist(); }
// Varias cartas de golpe: list = [{ name, qty }], mode = "add" (sumar) o "set" (poner esa cantidad).
// `print` (opcional): la impresión que traía la lista (set y número), que pasa a ser el arte de la carta.
export function bulk(list, mode = "add") {
  for (const { name, qty: n, print } of list) touch(name, it => { it.q = Math.max(0, Math.min(9999, mode === "set" ? n : it.q + n)); if (it.q > 0) it.w = false; if (print) it.p = cleanPrint(print); });
  persist();
}
export function addWishes(names) { for (const n of names) if (!owns(n)) touch(n, it => { it.w = true; }); persist(); }
export function clearOwned() { for (const it of owned()) touch(it.n, x => { x.q = 0; }); persist(); }

// Arte (impresión) con el que tienes la carta: { s, n, f } o null.
const cleanPrint = p => (p && p.s && p.n ? { s: String(p.s).toLowerCase().slice(0, 8), n: String(p.n).slice(0, 12), f: !!p.f } : null);
export const print = name => cleanPrint((items[norm(name)] || {}).p);
export function setPrint(name, p) { touch(name, it => { const c = cleanPrint(p); if (c) it.p = c; else delete it.p; }); persist(); }

// Favoritas (las más recientes primero).
export const isFav = name => !!(items[norm(name)] || {}).f;
export const favs = () => Object.values(items).filter(x => x.f).sort((a, b) => (b.fa || 0) - (a.fa || 0));
export function setFav(name, on) { touch(name, it => { it.f = !!on; it.fa = on ? Date.now() : 0; }); persist(); }
// Las favoritas de antes (se guardaban aparte, en «forja-favoritas») pasan aquí una sola vez.
function migrateFavs() {
  try {
    const old = JSON.parse(localStorage.getItem("forja-favoritas") || "null");
    if (!Array.isArray(old)) return;
    for (const x of old) if (x && typeof x.name === "string") touch(x.name, it => { it.f = true; it.fa = +x.at || Date.now(); });
    localStorage.removeItem("forja-favoritas");
    persist();
  } catch {}
}

// Para la sincronización (cloud.js).
export const _raw = () => items;
// Mezcla lo que hay en la nube. Devuelve { changed: cambió algo aquí, push: hay que subir lo de aquí }.
export function merge(remote) {
  remote = remote && typeof remote === "object" ? remote : {};
  let changed = false, push = false;
  const out = { ...items };
  for (const [k, r] of Object.entries(remote)) {
    if (!r || typeof r !== "object") continue;
    const l = out[k];
    if (!l || (+r.u || 0) > (+l.u || 0)) { out[k] = { n: String(r.n || k), q: Math.max(0, +r.q || 0), w: !!r.w, f: !!r.f, fa: +r.fa || 0, u: +r.u || 0 }; const p = cleanPrint(r.p); if (p) out[k].p = p; changed = true; }
    else if ((+l.u || 0) > (+r.u || 0)) push = true;
  }
  for (const k of Object.keys(out)) if (!remote[k]) push = true;
  items = out;
  if (changed) persist("sync");
  return { changed, push };
}

// Al cargar (al final, cuando ya existe todo lo de arriba).
migrateFavs();
