// Test de humo: abre cada página de la web en un Chrome sin pantalla y comprueba que su JavaScript arranca.
// Falla si salta un error de JavaScript (un import que no se resuelve, un error de sintaxis, una excepción al
// arrancar…) o si la página no llega a pintar lo que pinta su JS. No prueba funciones: solo que la web no está rota.
//
//   cd tests/humo && npm install && npx playwright install chromium && node humo.mjs
//
// Sirve los archivos de la repo con un servidor estático mínimo (como Vercel, sin /api: esas llamadas dan 404 y se
// ignoran, igual que lo que falle al pedir algo a Scryfall o a Supabase).
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

// Cada página y lo que su JavaScript pinta al arrancar (si no aparece, el JS no ha arrancado).
const PAGES = [
  { path: "/index.html", name: "Web (index.html)", ready: async p => /sin ver/.test((await p.getAttribute("#btnNews", "aria-label")) || "") },
  { path: "/jugar.html", name: "Jugar (jugar.html)", ready: async p => (await p.locator("#deckPick").innerHTML()).trim().length > 0 },
  { path: "/vidas.html", name: "Contador de vidas (vidas.html)", ready: async p => (await p.locator("#sPlayers button").count()) >= 5 },
];
// Errores de la consola que sí cuentan: los de JavaScript. Los de red («Failed to load resource») no.
const JS_ERROR = /Uncaught|SyntaxError|TypeError|ReferenceError|Failed to resolve module|is not defined|Cannot use import/i;

function serve() {
  const server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = normalize(join(ROOT, p));
      if (!file.startsWith(ROOT) || p.startsWith("/api/")) throw new Error("no");
      if (!(await stat(file)).isFile()) throw new Error("no");
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end("no encontrado"); }
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok(server)));
}

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
let failed = 0;
for (const pg of PAGES) {
  const ctx = await browser.newContext({ serviceWorkers: "block" }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e && e.message || e)));
  page.on("console", m => { if (m.type() === "error" && JS_ERROR.test(m.text())) errors.push(m.text()); });
  let ok = false;
  try {
    await page.goto(base + pg.path, { waitUntil: "load", timeout: 30000 });
    for (let t = 0; t < 40 && !ok; t++) { ok = await pg.ready(page).catch(() => false); if (!ok) await page.waitForTimeout(250); }
    await page.waitForTimeout(1500); // errores que salten justo después de arrancar
  } catch (e) { errors.push("No se pudo abrir: " + e.message); }
  if (ok && !errors.length) console.log(`✓ ${pg.name}`);
  else {
    failed++;
    console.log(`✗ ${pg.name}${ok ? "" : " — su JavaScript no ha llegado a arrancar"}`);
    [...new Set(errors)].forEach(e => console.log("    " + e.split("\n")[0]));
  }
  await ctx.close();
}
await browser.close();
server.close();
if (failed) { console.log(`\n${failed} ${failed === 1 ? "página rota" : "páginas rotas"}.`); process.exit(1); }
console.log("\nTodas las páginas cargan sin errores de JavaScript.");
