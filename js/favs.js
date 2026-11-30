// Cartas favoritas: se guardan en este navegador (localStorage), por nombre, con la fecha en que se marcaron.
const KEY = "forja-favoritas";
const listeners = new Set();
export const onChange = cb => listeners.add(cb);

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(x => x && typeof x.name === "string") : []; }
  catch { return []; }
}
function write(all) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; }
  listeners.forEach(cb => { try { cb(); } catch {} });
  return true;
}
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// Las más recientes primero.
export const list = () => read().sort((a, b) => (b.at || 0) - (a.at || 0));
export const has = name => read().some(x => norm(x.name) === norm(name));
export const count = () => read().length;
// Marca o desmarca; devuelve si queda marcada.
export function toggle(name) {
  const all = read(), i = all.findIndex(x => norm(x.name) === norm(name));
  if (i >= 0) { all.splice(i, 1); write(all); return false; }
  all.push({ name: String(name), at: Date.now() }); write(all); return true;
}
