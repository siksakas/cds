// Portfolio stills of the real 3D shelf, for each scene in stills-scenes.js.
//   node capture/stills.mjs [scene ...]        (no names: every scene)
// PNGs go to out/stills/<scene>-<shot>.png at 3840x2160 (1920x1080 at 2x).
// Uses the same served-from-disk app and stepped clock as capture.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../..");
const CACHE = path.join(here, "cache");
const OUT = path.resolve(here, "../out/stills");
const ORIGIN = "http://cds.local";
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".svg": "image/svg+xml" };

function patchShelf3d(src) {
    const hook = "controls.update();\n    renderer.render(scene, camera);";
    if (!src.includes(hook)) throw new Error("shelf3d.js render loop changed: update the patch in stills.mjs");
    src = src.replace(hook, "if (window.__camHook) window.__camHook(); else controls.update();\n    renderer.render(scene, camera);");
    src += `
window.__cap = {
    THREE, scene, camera, controls, renderer, sun, world, canvas, models,
    get cases() { return cases; }, get things() { return things; }, get piles() { return piles; }, get frameBox() { return frameBox; },
    get doors() { return doors; }, get shelfLength() { return shelfLength; },
    setHover(i) { hovered = i == null ? null : cases[i]; },
    setHoverThing(i) { hoveredThing = i == null ? null : things[i]; },
    aimCamera,
};`;
    return src;
}

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || (process.env.HOME + "/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => console.error("[page error]", e.message));
page.on("console", (m) => { if (m.type() === "error" || m.text().startsWith("[stills]")) console.error("[console]", m.text().slice(0, 300)); });

await page.route(ORIGIN + "/**", async (route) => {
    const url = new URL(route.request().url());
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    const file = rel.startsWith("__cache/") ? path.join(CACHE, rel.slice(8)) : path.join(APP, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    let body = fs.readFileSync(file);
    if (rel === "shelf3d.js") body = patchShelf3d(body.toString());
    return route.fulfill({ status: 200, body, headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*" } });
});
await page.route(/firebase|googleapis\.com\/identitytoolkit|firestore/, (r) => r.abort());

await page.addInitScript({ path: path.join(here, "harness.js") });
await page.goto(ORIGIN + "/index.html");
await page.waitForFunction(() => window.__cap && window.drawShelf3d, null, { timeout: 60000 });
const read = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f), "utf8"));
await page.addScriptTag({ path: path.join(here, "stills-scenes.js") });
await page.evaluate((d) => { window.__albums = d.albums; window.__games = d.games; window.__books = d.books; },
    { albums: read("albums.json"), games: read("stills/games.json"), books: read("stills/books.json") });

const tick = (n) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__tick(); }, n);
// Models, covers and fonts load on real time; keep the stepped clock moving meanwhile
async function settle(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { await tick(4); await page.waitForTimeout(100); }
    await page.evaluate(() => document.fonts.ready);
}
await settle(2500);

// PROBE=file.js: run that file's code in the page, print what it returns, and stop
if (process.env.PROBE) {
    console.log(await page.evaluate(fs.readFileSync(process.env.PROBE, "utf8")));
    await browser.close();
    process.exit(0);
}
const all = await page.evaluate(() => Object.keys(window.SCENES));
const names = process.argv.slice(2).length ? process.argv.slice(2) : all;
fs.mkdirSync(OUT, { recursive: true });
for (const name of names) {
    if (!all.includes(name)) { console.error("No scene called", name); continue; }
    const shots = await page.evaluate((n) => { const list = window.SCENES[n].setup(); window.__shots = list; return list.map((s) => ({ name: s.name, tick: s.tick, wait: s.wait, ui: s.ui, skip: s.skip })); }, name);
    await settle(3500);
    let at = 0;
    for (const [i, shot] of shots.entries()) {
        // shot: { name, tick (ticks after setup), ui (true: the whole page, menus and all) }
        await page.evaluate((i) => window.__beforeShot(window.__shots[i]), i);
        if (shot.wait) await settle(shot.wait);
        if (shot.skip) continue; // a change only, no picture
        const goal = shot.tick || 0;
        if (goal > at) { await tick(goal - at); at = goal; }
        const file = path.join(OUT, name + "-" + shot.name + ".png");
        await tick(2);
        if (shot.ui) await page.waitForTimeout(400);
        await tick(1);
        await page.screenshot({ path: file });
        console.log("saved", path.relative(path.resolve(here, ".."), file));
    }
}
await browser.close();
