// Records the screen-recording promo: the real app, UI and all, driven by real mouse and
// keyboard input, one frame at a time.
//   node capture/user.mjs <take> [--to N] [--still N] [--every N]
// Frames: public/frames/<take>/NNNN.jpg (a 1680x1050 window at 2x, so 3360x2100).
// Cursor: public/frames/<take>/cursor.json, the pointer's place (CSS px) and button, per frame.
// The cursor isn't in the screenshots: the video draws it (UserPromo.tsx), from cursor.json.
//
// The app's files are served untouched, apart from a few lines added in memory to shelf3d.js
// so this script can see where the cases are. The iTunes search answers with a saved copy of
// a real search for "city pop" (cache/user/city_pop.json), so every run is the same.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../..");
const CACHE = path.join(here, "cache");
const OUT = path.resolve(here, "../public/frames");
const ORIGIN = "http://cds.local";
export const W = 1680, H = 1050, DPR = 2;
const W78 = W * 0.9;

const args = process.argv.slice(2);
const takeName = args[0];
const opt = (name, dflt) => {
    const i = args.indexOf("--" + name);
    return i >= 0 ? Number(args[i + 1]) : dflt;
};

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

function patchShelf3d(src) {
    src += `
// Added by the promo's capture script (in memory only)
// Files still loading, by URL (ones that started before this ran are covered by waiting for the
// app's own loading bar to go)
const __pending = new Set();
const __mgr = THREE.DefaultLoadingManager, __start = __mgr.itemStart.bind(__mgr), __end = __mgr.itemEnd.bind(__mgr);
__mgr.itemStart = function (u) { __pending.add(u); __start(u); };
__mgr.itemEnd = function (u) { __pending.delete(u); __end(u); };
window.__cap = {
    pending() { return __pending.size; },
    // The whole shelf's box on screen (CSS px)
    shelfBox() {
        const r = canvas.getBoundingClientRect();
        const box = new THREE.Box3();
        for (const c of cases) if (c) box.expandByObject(c.group);
        for (const t of things) if (t && t.group) box.expandByObject(t.group);
        const xs = [], ys = [];
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
            const v = new THREE.Vector3(x, y, z).project(camera);
            xs.push(r.left + (v.x + 1) / 2 * r.width); ys.push(r.top + (1 - v.y) / 2 * r.height);
        }
        return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    },
    // Where each case is on screen (CSS px), by its place in \`owned\`: a point on it that
    // nothing else covers (checked with a ray from the camera), as near its middle as can be
    caseSpots() {
        const r = canvas.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        const toScreen = (v) => ({ x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height });
        return cases.map(function (c) {
            if (!c) return null;
            c.group.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(c.group);
            const corners = [];
            for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z).project(camera));
            const xs = corners.map((v) => v.x), ys = corners.map((v) => v.y);
            const mid = box.getCenter(new THREE.Vector3()).project(camera);
            let best = null;
            for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
                const ndc = new THREE.Vector2(Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 12, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 12);
                ray.setFromCamera(ndc, camera);
                const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.visible && h.object.isMesh);
                if (!hit) continue;
                let o = hit.object;
                while (o && o !== c.group) o = o.parent;
                if (!o) continue;
                const d = (ndc.x - mid.x) ** 2 + (ndc.y - mid.y) ** 2;
                if (!best || d < best.d) best = { d, ndc };
            }
            if (!best) return null;
            return Object.assign({ index: c.index }, toScreen(best.ndc));
        });
    },
};`;
    return src;
}

// ---------- The records ----------

const PICKS = [
    ["4:00A.M.", "Taeko Onuki", 1978, "imgs/4AM.jpg"], ["A Letter", "BUMJIN", 2021, "imgs/letter.jpeg"],
    ["Dive", "ziproom", 2024, "imgs/dive.jpeg"], ["Wishful Thinking", "grentperez", 2022, "imgs/wishful.jpeg"],
    ["Why I Love You", "grentperez", 2025, "imgs/love.png"], ["m.i.a.?", "yuni", 2025, "imgs/yuni.jpg"],
    ["both of us", "bixby", 2025, "imgs/bixby.jpg"],
].map(([title, artist, year, cover]) => ({ title, artist, year, cover }));
const ALBUMS = JSON.parse(fs.readFileSync(path.join(CACHE, "albums.json"), "utf8"));
const CITY_POP = JSON.parse(fs.readFileSync(path.join(CACHE, "user/city_pop_local.json"), "utf8"));
// The six bought in the session, as the store makes them (music.js searchAlbums)
const BUY = [1, 7, 10, 13, 16, 19];
const BOUGHT = BUY.map((i) => {
    const a = CITY_POP.results[i];
    return { id: a.collectionId, title: a.collectionName, artist: a.artistName, year: Number(a.releaseDate.slice(0, 4)), genre: a.primaryGenreName, cover: a.artworkUrl100.replace("100x100bb", "600x600bb") };
});
const key = (r) => r.title + "|" + r.artist;

// The grown shelf, later on: the six from the session, the app's own picks, and more
function fullShelf(type, wood) {
    const owned = BOUGHT.concat(PICKS, ALBUMS).slice(0, 37);
    const k = owned.map(key);
    const take = (n) => k.splice(0, n);
    return {
        owned,
        layout: {
            shelves: [
                { piles: [{ style: "stacked", records: take(3) }, { style: "leaning", records: take(3) }, { style: "upright", records: take(8) }], dividers: 1 },
                { piles: [{ style: "upright", records: take(7) }, { style: "leaning", records: take(4) }, { style: "stacked", records: take(3) }], dividers: 1 },
                { piles: [{ style: "leaning", records: take(5) }, { style: "upright", records: take(4) }], dividers: 1 },
            ],
            things: [
                { kind: "discman", shelf: 0 },
                { kind: "digicam", shelf: 1, variant: 1 },
                { kind: "polaroid", shelf: 1, photo: "imgs/dive.jpeg", caption: "home" },
                { kind: "digicam", shelf: 2, variant: 0 },
            ],
            frame: { type, wood },
        },
    };
}
const EMPTY = { owned: [], layout: { shelves: [{ piles: [] }], things: [], frame: { type: "wall", wood: "white" } } };

// ---------- Moving the pointer ----------

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // in-out cubic, like a hand
const lerp = (a, b, t) => a + (b - a) * t;

// A script is a list of steps, each at a frame:
//   move(f, dur, target)   glide the pointer to target ({x,y}, a CSS selector, or an async fn)
//   click(f, opts)         press and release where the pointer is (opts.shift holds Shift)
//   key(f, k) / type(f, text, every)
//   run(f, fn)             anything else, e.g. wait for the search results
//   drag(f, dur, dx, dy, opts)  press, move by (dx, dy) over dur frames, release
function script() {
    const steps = [];
    const s = {
        steps,
        move: (at, dur, target, curve) => (steps.push({ at, kind: "move", dur, target, curve }), s),
        click: (at, o = {}) => (steps.push({ at, kind: "click", ...o }), s),
        key: (at, k) => (steps.push({ at, kind: "key", k }), s),
        type: (at, text, every = 3) => ([...text].forEach((ch, i) => steps.push({ at: at + i * every, kind: "char", ch })), s),
        run: (at, fn) => (steps.push({ at, kind: "run", fn }), s),
        drag: (at, dur, dx, dy, o = {}) => (steps.push({ at, kind: "drag", dur, dx, dy, ...o }), s),
    };
    return s;
}

// ---------- The takes ----------

const centre = async (page, sel) => {
    const b = await page.locator(sel).first().boundingBox();
    if (!b) throw new Error("not on screen: " + sel);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
// Case number `i` (its place in `owned`: the order they were bought, which is the order they
// stand in)
const caseAt = (i, dy = 0) => async (page) => {
    const spot = (await page.evaluate(() => window.__cap.caseSpots()))[i];
    if (!spot) throw new Error("no case " + i);
    return { x: spot.x, y: spot.y + dy };
};
// Search results scroll inside the add card. Bring each row into view before aiming.
const resultRow = (i) => async (page) => {
    const selector = `#results > *:nth-child(${i + 1})`;
    await page.locator(selector).evaluate((row) => row.scrollIntoView({ block: "nearest" }));
    return centre(page, selector);
};

const TAKES = {
    // The whole session: empty shelf → record store → search "city pop" → select six CDs →
    // add → they drop onto the shelf → edit: split three off leaning, lay three flat
    "u-session": {
        frames: 760,
        start: EMPTY,
        pointer: { x: 900, y: 640 },
        script(s) {
            s.move(14, 26, "#record-store");
            s.click(46);
            // The search card opens
            s.move(72, 22, "#search-input");
            s.click(96);
            s.type(104, "city pop", 4);
            s.key(140, "Enter");
            s.run(141, async (page) => { await page.waitForFunction(() => document.querySelectorAll("#results > *").length >= 20, null, { polling: 50 }); await waitImages(page); });
            // Select six, faster and faster
            // (each click lets go 3 frames after it presses, before the pointer moves on)
            const gaps = [30, 24, 20, 17, 15, 14];
            let f = 160;
            BUY.forEach((i, n) => {
                const d = gaps[n] - 7;
                s.move(f, d, resultRow(i));
                s.click(f + d + 1);
                f += gaps[n];
            });
            f += 12;
            s.move(f, 22, "#checkout");
            s.click(f + 26);
            const home = f + 26;
            // They drop onto the shelf. Then rest a moment, and go into edit mode
            s.move(home + 70, 26, "#edit-shelf");
            s.click(home + 100);
            const edit = home + 100;
            // Split the right three off into a leaning pile: click the 4th, shift-click the 6th
            s.move(edit + 30, 22, caseAt(3));
            s.click(edit + 56);
            s.move(edit + 64, 14, caseAt(5));
            s.click(edit + 82, { shift: true });
            s.move(edit + 96, 26, '[data-pile="leaning"]');
            s.click(edit + 126);
            // Lay the left three flat: click the 1st, shift-click the 3rd, Stacked
            s.move(edit + 170, 24, caseAt(0));
            s.click(edit + 198);
            s.move(edit + 206, 14, caseAt(2));
            s.click(edit + 224, { shift: true });
            s.move(edit + 236, 24, '[data-pile="stacked"]');
            s.click(edit + 264);
            s.move(edit + 290, 30, { x: 1240, y: 900 });
        },
    },
    // Later: the full shelf on a steel rack. Zoomed in at its left end, then shift-dragged
    // (which slides the view) along to the right end
    "u-pan": {
        frames: 210,
        start: fullShelf("rack", "walnut"),
        pointer: { x: 1200, y: 640 },
        async before(page) {
            const b = await page.evaluate(() => window.__cap.shelfBox());
            // Zoom in towards the top of the left end
            await page.mouse.move(b.left + (b.right - b.left) * 0.08, b.top + (b.bottom - b.top) * 0.25);
            for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -100); await page.evaluate(() => window.__settle(6)); }
            await page.evaluate(() => window.__settle(120));
            // Slide far enough that the right end comes in to about 9/10 of the way across
            const z = await page.evaluate(() => window.__cap.shelfBox());
            this.dx = -Math.max(300, z.right - W78);
            this.zoomed = z;
            await page.mouse.move(1300, 620);
        },
        script(s) {
            s.drag(12, 180, this.dx, 40, { shift: true });
            s.run(0, async () => console.log("pan: zoomed box", JSON.stringify(this.zoomed), "drag", this.dx));
        },
    },
};

// The variants: the same turn, the shelf built six ways
const VARIANTS = [
    ["wall", "white"], ["cubby", "walnut"], ["mesh", "white"], ["wall", "cherry"], ["cubby", "oak"], ["rack", "walnut"], ["wall", "ebony"],
];
VARIANTS.forEach(([type, wood], n) => {
    TAKES["u-var" + n] = {
        frames: 330,
        start: fullShelf(type, wood),
        pointer: { x: 560, y: 880 },
        script(s) {
            // Grab an empty spot and turn the shelf slowly towards you
            s.drag(0, 330, 150, -6, { curve: (t) => t });
        },
    };
});

async function waitImages(page) {
    try {
        await page.waitForFunction(() => [...document.images].every((i) => { if (i.complete || i.loading !== "lazy") return i.complete; const r = i.getBoundingClientRect(); return r.width === 0 || r.right < 0 || r.left > innerWidth || r.bottom < 0 || r.top > innerHeight || getComputedStyle(i).visibility === "hidden"; }), null, { timeout: 30000, polling: 50 });
    } catch (e) {
        console.error("images not loaded:", await page.evaluate(() => [...document.images].filter((i) => !i.complete).map((i) => i.src.slice(0, 80) + " " + i.loading)));
        throw e;
    }
}

// ---------- Recording ----------

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const take = TAKES[takeName];
    if (!take) {
        console.error("No take called", takeName, "— takes:", Object.keys(TAKES).join(", "));
        process.exit(1);
    }
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME_PATH || (process.env.HOME + "/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
        args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--hide-scrollbars"],
    });
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    page.on("pageerror", (e) => console.error("[page error]", e.message));
    page.on("console", (m) => { if (m.type() === "error") console.error("[console]", m.text().slice(0, 200)); });

    await page.route(ORIGIN + "/**", async (route) => {
        const url = new URL(route.request().url());
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
        let file = rel.startsWith("__cache/") ? path.join(CACHE, rel.slice(8)) : path.join(APP, rel);
        // The store asks for a cover at 600px: the saved copies are that size already
        if (!fs.existsSync(file) && rel.startsWith("__cache/user/covers/")) file = file.replace(/-\d+x\d+bb/, "-600x600bb");
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
        let body = fs.readFileSync(file);
        if (rel === "shelf3d.js") body = patchShelf3d(body.toString());
        return route.fulfill({ status: 200, body, headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*" } });
    });
    await page.route(/itunes\.apple\.com\/search/, (r) => r.fulfill({ status: 200, body: fs.readFileSync(path.join(CACHE, "user/city_pop_local.json")), headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }));
    await page.route(/firebase|googleapis\.com\/identitytoolkit|firestore/, (r) => r.abort());

    await page.addInitScript(({ owned, layout }) => {
        localStorage.clear();
        localStorage.setItem("dig_owned", JSON.stringify(owned));
        localStorage.setItem("dig_layout", JSON.stringify(layout));
        localStorage.setItem("dig_shadows", "on");
    }, take.start);
    await page.addInitScript({ path: path.join(here, "user-harness.js") });
    await page.goto(ORIGIN + "/index.html");
    await page.waitForFunction(() => window.__cap && window.drawShelf3d, null, { timeout: 60000, polling: 50 });
    // Let models, covers, the room light and fonts load, then let the page settle in
    const idle = async () => {
        await page.waitForFunction(() => window.__cap.pending() === 0, null, { timeout: 60000, polling: 50 });
        await waitImages(page);
    };
    await page.waitForFunction(() => !document.getElementById("shelf-loading"), null, { timeout: 60000, polling: 50 });
    await idle();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.__settle(120));
    await page.mouse.move(take.pointer.x, take.pointer.y);
    if (take.before) await take.before(page);
    await idle();

    const s = script();
    take.script(s);
    const steps = s.steps.sort((a, b) => a.at - b.at);

    const dir = path.join(OUT, takeName);
    fs.mkdirSync(dir, { recursive: true });
    const still = opt("still", -1);
    const every = opt("every", 1);
    const to = still >= 0 ? still : opt("to", take.frames - 1);
    const cursor = [];
    let pos = { ...take.pointer };
    let down = false;
    const moves = []; // moves under way
    const shift = { on: false };
    const t0 = Date.now();

    for (let f = 0; f <= to; f++) {
        for (const st of steps.filter((x) => x.at === f)) {
            if (st.kind === "move") {
                const target = typeof st.target === "string" ? await centre(page, st.target) : typeof st.target === "function" ? await st.target(page) : st.target;
                moves.push({ from: { ...pos }, to: target, at: f, dur: st.dur, curve: st.curve || ease });
            } else if (st.kind === "click") {
                if (st.shift) { await page.keyboard.down("Shift"); shift.on = true; }
                await page.mouse.down();
                down = true;
                st.release = f + 3;
                steps.push({ at: f + 3, kind: "release", shift: st.shift });
            } else if (st.kind === "release") {
                await page.mouse.up();
                down = false;
                if (st.shift) { await page.keyboard.up("Shift"); shift.on = false; }
            } else if (st.kind === "key") {
                await page.keyboard.press(st.k);
            } else if (st.kind === "char") {
                await page.keyboard.type(st.ch);
            } else if (st.kind === "run") {
                await st.fn(page);
            } else if (st.kind === "drag") {
                if (st.shift) { await page.keyboard.down("Shift"); shift.on = true; }
                await page.mouse.down();
                down = true;
                moves.push({ from: { ...pos }, to: { x: pos.x + st.dx, y: pos.y + st.dy }, at: f, dur: st.dur, curve: st.curve || ease, endDrag: { shift: st.shift } });
            }
        }
        // The pointer, along any move under way
        for (const m of moves.slice()) {
            const t = Math.min(1, (f - m.at + 1) / m.dur);
            const e = m.curve(t);
            pos = { x: lerp(m.from.x, m.to.x, e), y: lerp(m.from.y, m.to.y, e) };
            await page.mouse.move(pos.x, pos.y);
            if (t >= 1) {
                moves.splice(moves.indexOf(m), 1);
                if (m.endDrag) {
                    await page.mouse.up();
                    down = false;
                    if (m.endDrag.shift) { await page.keyboard.up("Shift"); shift.on = false; }
                }
            }
        }
        // Two app steps (60 Hz) per video frame (30 fps)
        await page.evaluate(() => { window.__tick(); window.__tick(); });
        await idle();
        const sb = await page.evaluate(() => (document.body.classList.contains("at-home") ? window.__cap.shelfBox() : null));
        const shelf = sb && isFinite(sb.left) ? [sb.left, sb.top, sb.right, sb.bottom].map((v) => +v.toFixed(1)) : null;
        cursor.push({ f, x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), down, shift: shift.on, shelf });
        if ((still < 0 && f % every === 0) || f === still) {
            await page.screenshot({ path: path.join(dir, String(f).padStart(4, "0") + ".jpg"), type: "jpeg", quality: 90 });
            if (f % 30 === 0) console.log(takeName, f, "/", to, ((Date.now() - t0) / 1000).toFixed(0) + "s");
        }
    }
    if (still < 0) fs.writeFileSync(path.join(dir, "cursor.json"), JSON.stringify({ w: W, h: H, frames: cursor }));
    await browser.close();
}
