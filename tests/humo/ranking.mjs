// Ranking de mazos. Ejecutar con node ranking.mjs desde tests/humo. Sin cuentas ni llamadas externas:
// Supabase y Scryfall están simulados aquí mismo.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", json: "application/json" };
const CMDS = ["Kratos, God of War", "Kratos, Stoic Father", "Edgar Markov", "Tymna the Weaver", "Thrasios, Triton Hero", "Krenko, Mob Boss"];
const card = name => ({ object: "card", name, type_line: CMDS.includes(name) ? "Legendary Creature — Test" : "Artifact", oracle_text: "", cmc: 3, color_identity: ["R"], legalities: { commander: "legal" },
  image_uris: { art_crop: "https://cards.scryfall.io/x.svg", normal: "https://cards.scryfall.io/x.svg", small: "https://cards.scryfall.io/x.svg" } });
// Sustituye a supabase-js: guarda todo en window.__db y deja fallar o retrasar los guardados.
const SUPA = `export function createClient() {
  const db = window.__db, wait = ms => new Promise(r => setTimeout(r, ms));
  const uid = () => db.user && db.user.id;
  const board = () => db.decks.map(d => { const v = db.votes.filter(x => x.deck_id === d.id), m = v.find(x => x.user_id === uid());
    return { id: d.id, cmds: d.cmds, has_list: !!d.text, created: d.created, average: v.length ? v.reduce((a, x) => a + x.tier, 0) / v.length : null, votes: v.length,
      my_tier: m ? m.tier : null, my_pos: m ? m.pos : null, can_delete: !!uid() && d.added_by === uid() && !v.some(x => x.user_id !== uid()) }; });
  const rpc = async (fn, a = {}) => {
    db.calls.push(fn);
    if (db.missing && fn.startsWith("ranking")) return { data: null, error: { code: "PGRST202", message: "Could not find the function public." + fn } };
    if (fn === "ranking_board") return { data: board(), error: null };
    if (fn === "ranking_deck_list") return { data: db.decks.find(d => d.id === a.p_id).text, error: null };
    if (fn === "ranking_delete") { db.decks = db.decks.filter(d => d.id !== a.p_id); return { data: null, error: null }; }
    if (fn === "ranking_add") {
      const key = JSON.stringify([...a.p_cmds].sort()), old = db.decks.find(d => JSON.stringify([...d.cmds].sort()) === key);
      if (old) { const s = !!a.p_text && !old.text; if (s) old.text = a.p_text; return { data: [{ id: old.id, existed: true, list_saved: s }], error: null }; }
      const d = { id: "n" + db.decks.length, cmds: a.p_cmds, text: a.p_text || "", created: "2026-12-31", added_by: uid() }; db.decks.push(d);
      return { data: [{ id: d.id, existed: false, list_saved: !!a.p_text }], error: null };
    }
    return { data: false, error: null };
  };
  const write = async fn => { await wait(db.delay || 0); if (db.fail) return { error: { message: "sin red" } }; fn(); db.writes++; return { error: null }; };
  const from = t => {
    if (t !== "ranking_votes") { const q = new Proxy(() => {}, { get: (_, k) => k === "then" ? r => r({ data: [], error: null }) : () => q }); return q; }
    return { upsert: v => write(() => { db.votes = db.votes.filter(x => !(x.deck_id === v.deck_id && x.user_id === v.user_id)); db.votes.push({ ...v }); }),
      delete: () => ({ eq: (_, id) => ({ eq: (_, u) => write(() => { db.votes = db.votes.filter(x => !(x.deck_id === id && x.user_id === u)); }) }) }) };
  };
  return { rpc, from, auth: { getSession: async () => ({ data: { session: db.user ? { user: db.user, access_token: "x" } : null } }), onAuthStateChange() {}, signOut: async () => {} } };
}`;
const seed = user => ({ user: user ? { id: "yo", email: "yo@example.invalid", user_metadata: {} } : null, calls: [], writes: 0,
  decks: [{ id: "d1", cmds: ["Kratos, God of War"], text: "Commander\n1 Kratos, God of War\n\nDeck\n1 Sol Ring", created: "2026-12-01" }, { id: "d2", cmds: ["Edgar Markov"], text: "", created: "2026-12-02" },
    { id: "d3", cmds: ["Thrasios, Triton Hero", "Tymna the Weaver"], text: "", created: "2026-12-03" }],
  votes: [["d1", "a", 5], ["d1", "b", 4], ["d2", "a", 2], ["d2", "b", 1], ["d2", "c", 1]].map(([deck_id, user_id, tier]) => ({ deck_id, user_id, tier, pos: 0 })) });

const browser = await chromium.launch(), errors = [];
async function open({ width = 1366, user = true, hash = "#ranking", touch = false, db = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block", hasTouch: touch, isMobile: touch }), p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror", e => errors.push(e.message));
  await p.addInitScript(d => { window.__db = d; }, { ...seed(user), ...db });
  await p.route("**/*", async r => {
    const u = new URL(r.request().url());
    if (u.hostname === "cdn.jsdelivr.net") return r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: SUPA });
    if (u.hostname === "cards.scryfall.io") return r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="626" height="457"><rect width="626" height="457" fill="#865"/></svg>' });
    if (u.pathname === "/cards/collection") {
      const ids = r.request().postDataJSON().identifiers.map(x => x.name), known = [...CMDS, "Sol Ring", "Mountain"];
      return r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { data: ids.map(n => known.find(k => k.toLowerCase() === n.toLowerCase())).filter(Boolean).map(card) } });
    }
    if (u.pathname === "/cards/search") {
      const q = u.searchParams.get("q").replace(/is:commander|game:paper|[!"]/g, "").trim().toLowerCase(), hit = CMDS.filter(n => n.toLowerCase().includes(q));
      return r.fulfill({ status: hit.length ? 200 : 404, headers: { "access-control-allow-origin": "*" }, json: hit.length ? { data: hit.map(card) } : { object: "error", status: 404 } });
    }
    if (u.hostname !== "forja.test") return r.abort();
    try {
      const file = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      return r.fulfill({ contentType: TYPES[file.split(".").pop()] || "text/plain", body: await readFile(fileURLToPath(new URL(file, root))) });
    } catch { return r.fulfill({ status: 404, body: "" }); }
  });
  await p.goto("http://forja.test/" + hash);
  return p;
}
const row = (p, t) => p.locator(`[data-drop="${t}"] .rktile`).evaluateAll(xs => xs.map(x => x.dataset.deck));
const votes = p => p.evaluate(() => __db.votes.filter(v => v.user_id === "yo").sort((a, b) => a.pos - b.pos).map(v => [v.deck_id, v.tier]));
const saved = (p, n) => p.waitForFunction(k => __db.writes >= k, n);
async function drag(p, id, to, { x = 0.9, drop = true } = {}) {
  const a = await p.locator(`.rktile[data-deck="${id}"]`).boundingBox(), b = await p.locator(to).boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2, { steps: 3 });
  await p.mouse.move(b.x + b.width * x, b.y + b.height / 2, { steps: 12 });
  if (drop) await p.mouse.up();
}
const step = m => console.log("✓", m);

try {
  for (const width of [390, 820, 1366]) {
    const p = await open({ width, user: false });
    await p.waitForSelector(".rktile");
    assert.deepEqual([await row(p, 5), await row(p, 1), await row(p, 0)], [["d1"], ["d2"], ["d3"]]); // 4,5 → S; 1,33 → D; sin votos aparte
    assert.match(await p.innerText('.rktile[data-deck="d1"]'), /4,5\s+2 votos/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desplazamiento lateral a " + width);
    await p.click('.rktile[data-deck="d1"]');
    assert.equal(await p.locator("#rkDeck [data-tier]").count(), 0); // sin cuenta no se vota
    await p.click('#rkDeck [data-rk="list"]');
    await p.waitForFunction(() => /Sol Ring/.test(document.querySelector("#rkDeck").textContent));
    await p.click('#rkDeck [data-rk="close"]');
    await p.click('[data-rk="add"]');
    await p.waitForSelector("#loginDlg[open]");
    await p.context().close();
  }
  step("sin cuenta: se ve la tabla con su media y la decklist; para participar pide entrar");

  let p = await open({ hash: "#ranking/mio" });
  await p.waitForSelector('[data-drop="0"] .rktile');
  assert.equal((await row(p, 0)).length, 3);
  await drag(p, "d1", '[data-drop="5"]'); await saved(p, 1);
  await drag(p, "d2", '[data-drop="5"]'); await saved(p, 2);
  assert.deepEqual(await row(p, 5), ["d1", "d2"]);
  await drag(p, "d2", '.rktile[data-deck="d1"]', { x: 0.1 }); await saved(p, 3);
  assert.deepEqual(await votes(p), [["d2", 5], ["d1", 5]]);
  await drag(p, "d2", '[data-drop="0"]'); await saved(p, 4);
  assert.deepEqual(await votes(p), [["d1", 5]]);
  await drag(p, "d1", '[data-drop="3"]', { drop: false }); await p.keyboard.press("Escape"); await p.mouse.up();
  assert.deepEqual(await row(p, 5), ["d1"]); assert.equal(await p.locator("#rkDeck[open]").count(), 0);
  assert.equal(await p.evaluate(() => __db.writes), 4);
  step("arrastrar a una fila, reordenar, quitar y cancelar con Esc");

  await p.reload(); await p.waitForSelector(".rktile"); // la simulación vuelve a empezar: solo se mira que cargue
  await p.focus('.rktile[data-deck="d2"]'); await p.keyboard.press("Enter");
  await p.click('#rkDeck [data-tier="4"]'); await saved(p, 1);
  assert.deepEqual(await votes(p), [["d2", 4]]);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.deck), "d2");
  await p.evaluate(() => { __db.fail = true; });
  await drag(p, "d2", '[data-drop="1"]');
  await p.waitForFunction(() => document.querySelector('[data-drop="4"] [data-deck="d2"]'));
  assert.match(await p.innerText("#rankView"), /No se ha guardado/);
  await p.evaluate(() => { __db.fail = false; __db.delay = 600; });
  await drag(p, "d1", '[data-drop="1"]');
  await p.click('[data-rktab="comm"]');
  await p.waitForFunction(() => /3 votos/.test(document.querySelector('.rktile[data-deck="d1"]')?.textContent)); // (5+4+1)/3
  assert.deepEqual(await row(p, 3), ["d1"]);
  step("teclado, guardado que falla y tabla al día tras un voto lento");
  await p.context().close();

  p = await open({ width: 390, touch: true, hash: "#ranking/mio" });
  await p.waitForSelector('[data-drop="0"] .rktile');
  const cdp = await p.context().newCDPSession(p), t = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const mid = async s => { const b = await p.locator(s).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  let [x, y] = await mid('.rktile[data-deck="d1"]');
  await t("touchStart", x, y); for (let i = 1; i <= 8; i++) await t("touchMove", x, y - i * 20); await t("touchEnd");
  await p.waitForTimeout(400);
  assert.equal((await row(p, 0)).length, 3); assert.ok(await p.evaluate(() => scrollY > 0), "deslizar encima de una foto desplaza la página");
  await p.evaluate(() => scrollTo(0, 0));
  [x, y] = await mid('.rktile[data-deck="d1"]'); const [tx, ty] = await mid('[data-drop="4"]');
  await t("touchStart", x, y); await p.waitForTimeout(350);
  for (let i = 1; i <= 10; i++) await t("touchMove", x + (tx - x) * i / 10, y + (ty - y) * i / 10);
  await t("touchEnd"); await saved(p, 1);
  assert.deepEqual(await votes(p), [["d1", 4]]);
  await p.tap('.rktile[data-deck="d2"]'); await p.tap('#rkDeck [data-tier="2"]'); await saved(p, 2);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  step("móvil: deslizar no arrastra, mantener pulsado sí, y tocar para elegir fila");
  await p.context().close();

  p = await open();
  await p.waitForSelector(".rktile");
  const fill = async (cmd, list = "", pair = "") => {
    if (!await p.locator("#rkAdd[open]").count()) await p.click('[data-rk="add"]');
    await p.fill("#rkCmd", cmd); await p.fill("#rkPair", pair); await p.fill("#rkList", list); await p.keyboard.press("Escape").catch(() => {});
    if (!await p.locator("#rkAdd[open]").count()) { await p.click('[data-rk="add"]'); await p.fill("#rkCmd", cmd); await p.fill("#rkPair", pair); await p.fill("#rkList", list); }
    await p.click("#rkSend");
  };
  await fill("Sharkane"); await p.waitForFunction(() => /No encuentro «Sharkane»/.test(document.querySelector("#rkStatus").textContent));
  await fill("Sol Ring"); await p.waitForFunction(() => /no puede ser comandante/.test(document.querySelector("#rkStatus").textContent));
  await fill("Krenko, Mob Boss", "Commander\n1 Edgar Markov\n\nDeck\n1 Sol Ring"); await p.waitForFunction(() => /La decklist es de Edgar Markov/.test(document.querySelector("#rkStatus").textContent));
  assert.equal(await p.evaluate(() => __db.decks.length), 3);
  await p.fill("#rkList", ""); await p.fill("#rkCmd", ""); await p.type("#rkCmd", "krenko"); await p.click("#rkAdd .ac li");
  assert.equal(await p.inputValue("#rkCmd"), "Krenko, Mob Boss");
  await p.click("#rkSend");
  await p.waitForSelector('[data-drop="0"] .rktile[data-deck="n3"]'); // te lleva a tu ranking con el mazo sin clasificar
  assert.equal(await p.evaluate(() => location.hash), "#ranking/mio");
  await fill("Edgar Markov", "1 Sol Ring\n98 Mountain");
  await p.waitForFunction(() => __db.decks.find(d => d.id === "d2").text.startsWith("Commander\n1 Edgar Markov"));
  assert.equal(await p.evaluate(() => __db.decks.length), 4);
  p.on("dialog", d => d.accept());
  await p.click('.rktile[data-deck="n3"]'); await p.click('#rkDeck [data-rk="del"]');
  await p.waitForFunction(() => !document.querySelector('.rktile[data-deck="n3"]'));
  step("agregar: comandante mal escrito, carta que no vale, lista de otro, repetido con decklist y quitar");
  await p.context().close();

  p = await open({ db: { missing: true } });
  await p.waitForFunction(() => /supabase\/ranking\.sql/.test(document.querySelector("#rankView").textContent));
  await p.context().close();
  p = await open({ db: { decks: [], votes: [] } });
  await p.waitForFunction(() => /Todavía no hay mazos/.test(document.querySelector("#rankView").textContent));
  await p.context().close();
  step("base de datos sin activar y ranking vacío");
  assert.deepEqual(errors, []);
  console.log("\nRanking correcto.");
} finally { await browser.close(); }
