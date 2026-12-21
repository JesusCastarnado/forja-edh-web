// Con la web servida en local: node taller.mjs http://127.0.0.1:8123/
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.argv[2] || "http://127.0.0.1:8123/");
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  // Sin cuenta ni API externa. Lista corta y sin arte para reproducir el caso degradado.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin && !url.pathname.startsWith("/api/")) return route.continue();
    if (url.hostname === "api.scryfall.com" && url.pathname === "/cards/collection") {
      return route.fulfill({ json: { data: [
        { name: "Krenko, Mob Boss", type_line: "Legendary Creature", color_identity: ["R"] },
        { name: "Mountain", type_line: "Basic Land", color_identity: ["R"] }
      ] } });
    }
    return route.abort();
  });
  const click = selector => page.click(selector);
  const key = name => page.keyboard.press(name);
  const active = () => page.evaluate(() => document.activeElement.id);
  const visible = selector => page.waitForSelector(selector);
  const checkWidth = async label => assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, label
  );

  await page.goto(base.href);
  await visible(".paths");
  assert.equal(await page.locator("#homeCurrent a").count(), 0);
  await key("Tab");
  await key("Enter");
  assert.equal(await active(), "main");
  for (const [trigger, menu] of [["#tabMore", "#tabMoreMenu"], ["#btnAccount", "#acctMenu"]]) {
    await page.focus(trigger);
    await key("ArrowDown");
    await visible(menu);
    await key("Escape");
    assert.equal(await active(), trigger.slice(1));
    assert.equal(await page.isVisible(menu), false);
  }
  await page.setViewportSize({ width: 1920, height: 1280 });
  assert.equal(await page.locator('header a[href="#comunidad"], #sheetTools a[href="#comunidad"]').count(), 0);
  await click('header a[href="#mazos"]');
  await click('[data-mtab="comm"]');
  await visible("#commHero");
  assert.equal(await page.getAttribute('header a[href="#mazos"]', "aria-current"), "page");
  await click(".brand");
  await visible(".paths");
  const checkTools = async () => {
    await click("#tabMore");
    await visible("#tabMoreMenu");
    const trigger = await page.locator("#tabMore").boundingBox();
    const menu = await page.locator("#tabMoreMenu").boundingBox();
    assert.ok(Math.abs(menu.y - trigger.y) <= 1, "Menú junto a Herramientas");
    assert.ok(menu.x >= trigger.x + trigger.width && menu.x - trigger.x - trigger.width < 30);
    await key("Escape");
  };
  await checkTools();
  await page.focus("#railToggle");
  await key("Enter");
  await page.reload();
  await visible("body.compact-rail");
  assert.equal(await page.getAttribute("#railToggle", "aria-expanded"), "false");
  assert.ok((await page.locator("header.top").boundingBox()).width < 90);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt")));
  await visible("#btnInstall svg");
  assert.equal(await page.isVisible("#btnInstall span"), false);
  await checkTools();
  await page.setViewportSize({ width: 390, height: 844 });
  await visible(".bnav");
  assert.equal(await page.isVisible("#railToggle"), false);
  await page.setViewportSize({ width: 1024, height: 540 });
  await click("#railToggle");
  assert.equal(await page.getAttribute("#railToggle", "aria-expanded"), "true");
  await click(".paths a");
  await page.waitForFunction(() => document.activeElement.id === "deckText");
  await page.fill("#deckText", "Commander\n1 Krenko, Mob Boss\nDeck\n35 Mountain");
  await click("#btnAnalyze");
  await visible("#summary");
  assert.equal(await active(), "summary");
  await click("#activeLinks a[href='#simulador']");
  await visible("#gfSim");
  assert.equal(await page.isVisible(".gfpanel"), false);
  await click("#changeActive");
  await page.fill("#pickList", "Commander\n1 Krenko, Mob Boss\nDeck\n20 Mountain");
  page.once("dialog", dialog => dialog.dismiss());
  await click("#usePick");
  await page.waitForFunction(() => document.querySelector("#pickStatus").textContent.includes("anterior"));
  await click("#exitPick");
  assert.match(await page.inputValue("#deckText"), /35 Mountain/);
  await click("#activeLinks a[href='#comparar']");
  await visible("#cmpTextA");
  assert.match(await page.inputValue("#cmpTextA"), /35 Mountain/);
  await click("#activeLinks a[href='#analizar']");
  await click("#btnSaveDeck");
  await page.fill("#nameInput", "Goblins");
  await click('#nameDlg [value="ok"]');
  await visible("#deckSaved");
  await click(".brand");
  await visible("#homeCurrent a");
  await visible("#homeDecks .recent-art svg");
  assert.equal(await page.innerText("#homeDecks .recent-name"), "Goblins");
  await page.reload();
  await visible("#homeCurrent a");
  assert.match(await page.innerText("#homeCurrent"), /Goblins[\s\S]*36 de 100/);
  await click("#homeCurrent a");
  await visible("#summary");
  assert.match(await page.inputValue("#deckText"), /35 Mountain/);
  await click("#jumpOptimize");
  assert.equal(await active(), "aiPanel");
  await click("#btnEditGuided");
  await visible("#gBar");
  await click(".brand");
  await page.reload();
  await click("#homeCurrent a");
  await visible("#gBar");
  assert.match(await page.innerText("#gBar"), /Krenko/);
  // Altura útil tras descontar la barra del navegador o ampliar la página.
  for (const [width, height] of [[981, 540], [1024, 540], [1093, 560], [1152, 600], [1280, 620], [1366, 680]]) {
    await page.setViewportSize({ width, height });
    await page.goto(base.href + "#guiado");
    await visible("#gBar");
    const rail = await page.locator("header.top").evaluate(el => ({
      extra: el.scrollWidth - el.clientWidth,
      bottom: el.querySelector("#btnAccount").getBoundingClientRect().bottom
    }));
    assert.equal(rail.extra, 0, "Ancho de la barra a " + width);
    assert.ok(rail.bottom <= height, "Cuenta visible a " + width);
    assert.ok((await page.locator("#gStepHead").boundingBox()).width >= 450, "Espacio para cartas a " + width);
    await checkWidth("Constructor " + width);
    await click("#tabMore");
    await visible("#tabMoreMenu");
    await key("Escape");
    await page.goto(base.href + "#analizar");
    await visible("#summary");
    await page.locator(".cmdname .cn").first().evaluate(el => {
      el.textContent = "Comandante con un nombre especialmente largo";
    });
    assert.ok(await page.locator(".cmdcell").evaluate(el => el.scrollWidth <= el.clientWidth), "Nombre a " + width);
    await checkWidth("Análisis " + width);
  }
  await page.goto(base.href + "#mazos");
  await click("#decksList summary");
  await visible("#decksList .dmenu");
  await key("Escape");
  assert.equal(await page.isVisible("#decksList .dmenu"), false);
  for (const width of [390, 820, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.goto(base.href + "#inicio");
      if (width <= 980) {
        const header = await page.locator("header.top").boundingBox();
        assert.equal(header.x, 0);
        assert.equal(header.width, width);
      }
      if (width === 390) {
        await click("#bnavMore");
        await click('#sheetTools a[href="#buscar"]');
      } else {
        await click('nav.tabs > a[href="#buscar"]');
      }
      await visible("#view-buscar");
      for (const h of ["inicio","analizar","guiado","construir","buscar","mazos","comunidad","coleccion",
        "comparar","mano","simulador","novedades","sugerencias","admin"]) {
        await page.goto(base.href + "#" + h);
        await visible("#view-" + ({ comunidad: "mazos", simulador: "mano" }[h] || h));
        await checkWidth([width, colorScheme, h].join(" "));
      }
      for (const name of ["jugar", "vidas"]) {
        await page.goto(new URL(name + ".html", base).href);
        await visible(name === "jugar" ? "#deckPick" : "#sStart");
        await checkWidth(name);
      }
      await click("#sStart");
      await visible(".flife");
      await click("#hub");
      await visible("#menu");
      await key("Escape");
      assert.equal(await active(), "hub");
      await checkWidth("mesa de vidas");
      await page.evaluate(() => localStorage.removeItem("forja-vidas"));
      console.log("OK", width, colorScheme);
    }
  }
  // Una interrupción al arrancar no debe borrar el texto del mazo activo.
  await page.evaluate(() => localStorage.setItem("forja-editor", "analizar"));
  await page.route("**/cards/collection", r => r.abort());
  await page.goto(base.href);
  await click("#homeCurrent a");
  await visible("#loadStatus .no");
  assert.match(await page.inputValue("#deckText"), /35 Mountain/);
  assert.match(await page.evaluate(() => localStorage.getItem("forja-deck")), /35 Mountain/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
