// Ejecutar con node inspirarme.mjs desde tests/humo. Sin cuentas ni llamadas externas.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch();
const root = new URL("../../", import.meta.url);
const errors = [];
try {
  for (const width of [390, 1366]) {
    const p = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: "block",
      permissions: ["clipboard-read", "clipboard-write"] });
    p.setDefaultTimeout(5500);
    p.on("pageerror", e => errors.push(e.message));
    const cmd = "Krenko, Mob Boss", pair = "Rograkh, Son of Rohgahh";
    await p.route("**/*", async r => {
      const u = new URL(r.request().url());
      if (u.hostname === "api.scryfall.com" && u.pathname === "/cards/collection")
        return r.fulfill({ json: { data: [cmd, pair, "Mountain", "Sol Ring"].map((name, i) =>
          ({ name, type_line: i < 2 ? "Legendary Creature" : i === 2 ? "Basic Land" : "Artifact", color_identity: ["R"] })) } });
      if (u.pathname === "/js/cloud.js") {
        const original = await readFile(new URL("js/cloud.js", root), "utf8");
        return r.fulfill({ contentType: "text/javascript", body: original
          .replace("export async function communityDecks", "async function unusedCommunity")
          .replace("export async function sharedDeck", "async function unusedShared") + `
          export async function communityDecks(q, offset, limit) {
            if (limit !== 100) throw Error("Tamaño de página");
            if (!offset) return Array.from({length:100}, (_,i) => ({share_id:"deck"+i, name:"Otra lista",cmds:["Otro"]}));
            return [{ share_id:"test", name:"Trasgos", author:"Forja", cmds:["Krenko, Mob Boss"], stats:{usd:50,total:100} }]; }
          export async function sharedDeck() { return { text:"Commander\\n1 Krenko, Mob Boss\\n\\nDeck\\n99 Mountain" }; }` });
      }
      if (u.hostname !== "localhost") return r.abort();
      if (u.pathname === "/api/edhrec" && u.searchParams.has("medio"))
        return r.fulfill({ json: { commander: [cmd], cards: [["Mountain", 98], ["Sol Ring", 1]] } });
      if (!/\.(js|html|css)$/.test(u.pathname)) return r.abort();
      const f = new URL("." + u.pathname, root);
      if (!f.href.startsWith(root.href)) return r.abort();
      return r.fulfill({ body: await readFile(fileURLToPath(f)), contentType: u.pathname.endsWith(".js") ? "text/javascript" : u.pathname.endsWith(".css") ? "text/css" : "text/html" });
    });
    const check = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await p.goto("http://localhost/index.html#construir");
    await p.fill("#bCmd", cmd);
    await p.click("#view-construir [data-buildmode=inspirarme]");
    await p.waitForSelector("#insAvg");
    await check();
    await p.waitForSelector("#insFilters");
    if (width < 681) await p.click("#insFilters summary");
    await p.fill("#insBudget", "30");
    assert.equal(await p.locator("[data-list]:visible").count(), 0);
    await p.fill("#insBudget", "60");
    await p.click("[data-list]");
    await p.waitForSelector("#insEdit");
    assert.match(await p.innerText("#insViewer"), /Trasgos/);
    await p.click("#insBack");
    assert.equal(await p.inputValue("#insBudget"), "60");
    const index = { header: cmd + " Decks", table: Array.from({length: 35}, (_, i) =>
      ({urlhash: "deck_test_" + i, tags: [i === 34 ? "Aggro" : "Tokens"], price: i === 0 ? null : i*10, bracket: i === 34 ? 4 : 3})) };
    index.table.push(index.table[0]);
    await p.setInputFiles("#insFiles", [
      { name:"decks.json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(index)) },
      { name:"Tokens Aggro.txt", mimeType:"text/plain", buffer:Buffer.from("Commander\n1 " + cmd + "\nDeck\n98 Mountain\n1 Sol Ring") }
    ]);
    await p.waitForFunction(() => document.querySelector("#insFileStatus").textContent.includes("leídas"));
    await p.click("#insGallery button[type=reset]");
    await p.selectOption("#insSource", "EDHREC");
    assert.equal(await p.innerText("#insCount"), "35 de 37 mazos");
    await p.click("#insNext");
    assert.equal(await p.innerText("#insPage"), "2 / 3");
    await p.click("#insTheme");
    await p.fill("#insTagSearch", "agg");
    await p.check('#insTagOptions input[value="Aggro"]');
    await p.fill("#insTagSearch", "");
    await p.check('#insTagOptions input[value="Tokens"]');
    assert.equal(await p.innerText("#insTagMatches"), "35 resultados");
    await p.click("#insTagAll");
    assert.equal(await p.innerText("#insTagMatches"), "0 resultados");
    await p.click("#insTagDone");
    await p.click('[data-remove-tag="Tokens"]');
    await p.selectOption("#insBracket", "4");
    await p.fill("#insMin", "330");
    await p.fill("#insBudget", "350");
    assert.equal(await p.innerText("#insCount"), "1 de 37 mazos");
    assert.equal(await p.getAttribute("#insResults a","href"), "https://edhrec.com/deckpreview/deck_test_34");
    await p.selectOption("#insCurrency", "eur");
    assert.equal(await p.innerText("#insCount"), "0 de 37 mazos");
    assert.match(await p.innerText("#insBreakdown"), /Precio pendiente: 1/);
    await p.click("#insPending");
    assert.equal(await p.innerText("#insCount"), "1 de 37 mazos");
    assert.equal(await p.inputValue("#insBudget"), "350");
    await p.click("#insPending");
    assert.equal(await p.innerText("#insCount"), "0 de 37 mazos");
    await p.click("#insGallery button[type=reset]");
    await p.selectOption("#insSource", "Moxfield");
    await p.click("#insTheme");
    await p.check('#insTagOptions input[value="Tokens"]');
    await p.check('#insTagOptions input[value="Aggro"]');
    await p.click("#insTagAll");
    assert.equal(await p.innerText("#insTagMatches"), "1 resultado");
    await p.keyboard.press("Escape");
    await check();
    await p.click("[data-list]");
    await p.waitForSelector("#insEdit");
    assert.match(await p.innerText("#insViewer"), /100\/100/);
    await p.click("#insBack");
    await p.locator("#insForm").getByRole("button", { name: "Ver mazos" }).click();
    if (width < 681) await p.click("#insFilters summary");
    await p.selectOption("#insSource", "EDHREC");
    await p.waitForFunction(() => document.querySelector("#insCount").textContent === "35 de 37 mazos");
    await p.click("#insAvg");
    await p.waitForSelector("#insSave");
    await check();
    assert.match(await p.innerText("#insViewer"), /100\/100/);
    await p.click("#insCopy");
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /98 Mountain/);
    await p.click("#insSave");
    const saved = await p.evaluate(() => JSON.parse(localStorage["forja-mazos"]));
    assert.match(saved[0].text, /98 Mountain/);
    await p.click("#insBack");
    await p.click("#insShow");
    await p.fill("#insText", "1 Carta desconocida\n3 Mountain");
    await p.click("#insPaste");
    await p.waitForSelector("#insCopy");
    assert.equal(await p.locator("#insSave").count(), 0);
    await p.click("#insBack");
    await p.fill("#insText", "Commander\n1 " + cmd + "\n1 " + pair + "\n\nDeck\n3 Mountain\n4 Mountain");
    await p.click("#insPaste");
    await p.waitForSelector("#insEdit");
    await p.evaluate(cmds => localStorage["forja-guiado"] = JSON.stringify({ cmds, cards: [["Mountain", 2]] }), [cmd, pair]);
    p.once("dialog", d => d.dismiss());
    await p.click("#insEdit");
    assert.equal(await p.evaluate(() => JSON.parse(localStorage["forja-guiado"]).cards[0][1]), 2);
    p.once("dialog", d => d.accept());
    await p.click("#insEdit");
    await p.waitForURL("**/index.html#guiado");
    const draft = await p.evaluate(() => JSON.parse(localStorage["forja-guiado"]));
    assert.deepEqual(draft.cmds, [cmd, pair]);
    assert.deepEqual(draft.cards, [["Mountain", 7]]);
    assert.equal(draft.deckId, null);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage["forja-mazos"])), saved);
    // Cambio de comandante sin archivos ni listas de Forja. Respuesta simulada de Archidekt.
    await p.route("**/api/archidekt?*", route => {
      const q = new URL(route.request().url()).searchParams;
      if (q.has("commander")) {
        assert.equal(q.get("commander"), pair);
        return route.fulfill({ json: { next: false, results: [
          { id: 888, name: "Archidekt test", owner: {username: "Prueba"}, edhBracket: 3, tags: [{name:"Aggro"}], viewCount: 128 },
          { id: 999, private: true, name: "Privado" }
        ] } });
      }
      assert.equal(q.get("id"), "888");
      return route.fulfill({ json: {
        categories: [{name:"Maybeboard",includedInDeck:false}],
        cards:[[pair,1,["Commander"]],["Mountain",99,["Land"]],["Sol Ring",1,["Maybeboard","Artifact"]]]
          .map(([name,quantity,categories])=>({card:{oracleCard:{name}},quantity,categories}))
      } });
    });
    await p.goto("http://localhost/index.html#inspirarme");
    await p.fill("#insCmd", pair);
    await p.locator("#insForm").getByRole("button", { name: "Ver mazos" }).click();
    await p.waitForSelector("#insResults [data-list]");
    assert.equal(await p.innerText("#insCount"), "1 de 1 mazos");
    assert.match(await p.innerText("#insResults"), /Archidekt test/);
    await p.click("#insResults [data-list]");
    await p.waitForSelector("#insEdit");
    assert.match(await p.innerText("#insViewer"), /100\/100/);
    assert.doesNotMatch(await p.innerText("#insViewer"), /Sol Ring/);
    // Biblioteca sin conexión y sin iniciar sesión.
    await p.goto("http://localhost/index.html#coleccion");
    await p.click("#colManage");
    await p.fill("#colText", "3 Mountain\n1 Sol Ring");
    await p.click("#colImport");
    await p.waitForSelector("#colImportStatus .ok");
    await p.click("#colManage");
    assert.equal(await p.innerText("#colCount"), "2");
    await p.fill("#colFilter", "mountain");
    p.once("dialog", d => d.dismiss());
    await p.click("#colList [data-cdel]");
    assert.equal(await p.innerText("#colList .qty b"), "3");
    await p.click("#colList [data-cq$='|1']");
    assert.equal(await p.innerText("#colList .qty b"), "4");
    await p.fill("#colFilter", "");
    await p.selectOption("#colType", "Tierras");
    assert.equal(await p.locator("#colList article").count(), 1);
    await p.click("#colColors [data-color=W]");
    assert.equal(await p.locator("#colList article").count(), 0);
    await p.click("#colColors [data-color=W]");
    await p.click("#colRowsBtn");
    await check();
    await p.click("#colWishes");
    await p.click("#colAddToggle");
    await p.waitForSelector("#wishAdd");
    await p.click("#colMine");
    assert.equal(await p.locator("#colList article").count(), 2);
    await p.reload();
    await p.waitForSelector("#colList.card-rows article");
    assert.equal(await p.innerText("#colCount"), "2");
    await p.click("#colGridBtn");
    await check();
    await p.close();
    console.log("Inspirarme OK", width);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
