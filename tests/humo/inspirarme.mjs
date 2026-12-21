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
          export async function communityDecks() { return [{ share_id:"test", name:"Trasgos", author:"Forja", cmds:["Krenko, Mob Boss"], stats:{usd:50,total:100} }]; }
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
    await p.fill("#insBudget", "30");
    assert.equal(await p.locator("[data-list]:visible").count(), 0);
    await p.fill("#insBudget", "60");
    await p.click("[data-list]");
    await p.waitForSelector("#insEdit");
    assert.match(await p.innerText("#insViewer"), /Trasgos/);
    await p.click("#insBack");
    assert.equal(await p.inputValue("#insBudget"), "60");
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
    await p.close();
    console.log("Inspirarme OK", width);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
