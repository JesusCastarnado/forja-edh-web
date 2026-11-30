// Cartas favoritas. Se guardan con la colección (js/collection.js, marca `f` en cada carta), así que viven en
// este navegador y, si has iniciado sesión, también en la nube y en todos tus dispositivos.
import * as Coll from "./collection.js";

export const onChange = cb => Coll.onChange(() => cb());
// Las más recientes primero: [{ name, at }].
export const list = () => Coll.favs().map(x => ({ name: x.n, at: x.fa || x.u || 0 }));
export const has = name => Coll.isFav(name);
export const count = () => Coll.favs().length;
// Marca o desmarca; devuelve si queda marcada.
export function toggle(name) { const on = !Coll.isFav(name); Coll.setFav(name, on); return on; }
