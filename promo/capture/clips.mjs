// Portfolio video clips of the real 3D shelf, for each clip in clips-scenes.js.
//   node capture/clips.mjs [clip ...]        (no names: every clip)
// Rendered at 3840x2160, one app step a frame, and made into out/clips/<clip>.mp4: 1080p and 4K, 60 fps.
// Uses the same served-from-disk app and stepped clock as capture.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../..");
const CACHE = path.join(here, "cache");
const OUT = path.resolve(here, "../out/clips");
const RAW = path.resolve(here, "../out/raw/clips");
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
await page.addScriptTag({ path: path.join(here, "clips-scenes.js") });
await page.evaluate((d) => { window.__albums = d.albums; window.__games = d.games; window.__books = d.books; },
    { albums: read("albums.json"), games: read("stills/games.json"), books: read("stills/books.json") });

const tick = (n) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__tick(); }, n);
async function settle(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { await tick(4); await page.waitForTimeout(100); }
    await page.evaluate(() => document.fonts.ready);
}
await settle(2500);

const all = await page.evaluate(() => Object.keys(window.CLIPS));
const names = process.argv.slice(2).length ? process.argv.slice(2) : all;
fs.mkdirSync(OUT, { recursive: true });
for (const name of names) {
    if (!all.includes(name)) { console.error("No clip called", name); continue; }
    const frames = await page.evaluate((n) => { window.__clip = window.CLIPS[n].setup(); return window.__clip.frames; }, name);
    // Covers, models and wood load on real time: wait, with the clip's first frame in place
    await page.evaluate(() => window.__clip.at(-1)); // the camera only: nothing happens before frame 0
    await settle(4000);
    const dir = path.join(RAW, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    for (let f = 0; f < frames; f++) {
        await page.evaluate((f) => { window.__clip.at(f); window.__tick(); }, f);
        await page.screenshot({ path: path.join(dir, String(f).padStart(4, "0") + ".jpg"), type: "jpeg", quality: 95 });
        if (f % 60 === 0) console.log(name, f, "/", frames, ((Date.now() - t0) / 1000).toFixed(0) + "s");
    }
    await page.evaluate((n) => window.CLIPS[n].after && window.CLIPS[n].after(), name);
    const enc = (scale, file) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "60", "-i", path.join(dir, "%04d.jpg"),
        "-vf", "scale=" + scale + ":flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file]);
    enc("1920:1080", path.join(OUT, name + ".mp4"));
    enc("3840:2160", path.join(OUT, name + "-4k.mp4"));
    console.log("saved", "out/clips/" + name + ".mp4", "(+ -4k)", frames, "frames");
}
await browser.close();
