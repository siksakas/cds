// Records the app's real 3D shelf, frame by frame, for each take in takes.js.
//   node capture/capture.mjs <take> [--from N] [--to N] [--still N]
// Frames go to public/frames/<take>/NNNN.jpg (1920x1080). The app's files are served straight
// from the project folder, untouched: shelf3d.js only gets a few lines added in memory so the
// camera and the clock can be driven from here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../..");
const CACHE = path.join(here, "cache");
const OUT = path.resolve(here, "../public/frames");
const ORIGIN = "http://cds.local";

const args = process.argv.slice(2);
const takeName = args[0];
const opt = (name, dflt) => {
    const i = args.indexOf("--" + name);
    return i >= 0 ? Number(args[i + 1]) : dflt;
};

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".svg": "image/svg+xml" };

function patchShelf3d(src) {
    const hook = "controls.update();\n    renderer.render(scene, camera);";
    if (!src.includes(hook)) throw new Error("shelf3d.js render loop changed: update the patch in capture.mjs");
    src = src.replace(hook, "if (window.__camHook) window.__camHook(); else controls.update();\n    renderer.render(scene, camera);");
    src += `
window.__cap = {
    THREE, scene, camera, controls, renderer, sun, world, canvas, models,
    get cases() { return cases; }, get things() { return things; }, get piles() { return piles; }, get frameBox() { return frameBox; },
    get shelfLength() { return shelfLength; },
    setHover(i) { hovered = i == null ? null : cases[i]; },
    setHoverThing(i) { hoveredThing = i == null ? null : things[i]; },
    aimCamera,
};`;
    return src;
}

const browser = await chromium.launch({
    headless: true,
    channel: "chromium",
    executablePath: process.env.CHROME_PATH || (process.env.HOME + "/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("[page error]", e.message));
page.on("console", (m) => { if (m.type() === "error") console.error("[console]", m.text().slice(0, 200)); });

await page.route(ORIGIN + "/**", async (route) => {
    const url = new URL(route.request().url());
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    let file = rel.startsWith("__cache/") ? path.join(CACHE, rel.slice(8)) : path.join(APP, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    let body = fs.readFileSync(file);
    if (rel === "shelf3d.js") body = patchShelf3d(body.toString());
    if (rel === "index.html") body = body.toString(); // served as is
    return route.fulfill({ status: 200, body, headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*" } });
});
// The app's sign-in and sharing talk to Firebase: not needed for the video
await page.route(/firebase|googleapis\.com\/identitytoolkit|firestore/, (r) => r.abort());

await page.addInitScript({ path: path.join(here, "harness.js") });
await page.goto(ORIGIN + "/index.html");
await page.waitForFunction(() => window.__cap && window.drawShelf3d, null, { timeout: 60000 });
const albums = JSON.parse(fs.readFileSync(path.join(CACHE, "albums.json"), "utf8"));
// TAKES=takes-build.js picks another file of takes (default: the captioned promo's takes.js)
await page.addScriptTag({ path: path.join(here, process.env.TAKES || "takes.js") });
await page.evaluate((a) => { window.__albums = a; }, albums);

// Let models, covers, the room light and fonts load (the clock is stopped meanwhile)
async function settle(ms) {
    await page.waitForTimeout(ms);
    await page.evaluate(() => document.fonts.ready);
}
await settle(2500);

const take = await page.evaluate((name) => {
    const t = window.TAKES[name];
    if (!t) return null;
    return { frames: t.frames };
}, takeName);
if (!take) {
    console.error("No take called", takeName);
    process.exit(1);
}

// Set the take up, then wait for everything it uses to load
await page.evaluate((name) => window.TAKES[name].setup(), takeName);
await settle(4000);
await page.evaluate((name) => window.TAKES[name].ready && window.TAKES[name].ready(), takeName);
await settle(1500);

// PROBE=1: print what the take's probe() returns (for looking at the scene) and stop
if (process.env.PROBE) {
    console.log(JSON.stringify(await page.evaluate((name) => window.TAKES[name].probe(), takeName), null, 1));
    await browser.close();
    process.exit(0);
}

const dir = path.join(OUT, takeName);
fs.mkdirSync(dir, { recursive: true });
const still = opt("still", -1);
const from = still >= 0 ? 0 : opt("from", 0);
const to = still >= 0 ? still : opt("to", take.frames - 1);
const t0 = Date.now();
for (let f = 0; f <= to; f++) {
    // Two app steps (60 Hz) per video frame (30 fps): the app's own easing runs at its real speed
    const data = await page.evaluate((args) => {
        const t = window.TAKES[args.name];
        for (let s = 0; s < 2; s++) {
            const sub = args.f + s / 2;
            t.at(args.f, sub);
            window.__tick();
        }
        if (!args.save) return null;
        return window.__cap.renderer.domElement.toDataURL("image/jpeg", 0.95);
    }, { name: takeName, f, save: f >= from && (still < 0 || f === still) });
    if (data) {
        fs.writeFileSync(path.join(dir, String(f).padStart(4, "0") + ".jpg"), Buffer.from(data.split(",")[1], "base64"));
        if (f % 30 === 0) console.log(takeName, f, "/", to, ((Date.now() - t0) / 1000).toFixed(0) + "s");
    }
}
await browser.close();
