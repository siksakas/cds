// Quick look at the real UI states, without the stepped clock
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const APP = path.resolve("../..");
const CACHE = path.resolve("cache");
const ORIGIN = "http://cds.local";
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".ico": "image/x-icon" };
const OUT = "/private/tmp/claude-501/s/651076154042/scratchpad/explore";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.HOME + "/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => console.error("[page error]", e.message));
await page.route(ORIGIN + "/**", async (route) => {
  let rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, "") || "index.html";
  const file = rel.startsWith("__cache/") ? path.join(CACHE, rel.slice(8)) : path.join(APP, rel);
  if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
  route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*" } });
});
await page.route(/itunes\.apple\.com\/search/, (r) => r.fulfill({ status: 200, body: fs.readFileSync("cache/user/city_pop_local.json"), headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }));
await page.route(/firebase|googleapis\.com\/identitytoolkit|firestore/, (r) => r.abort());
await page.addInitScript(() => { localStorage.setItem("dig_owned", "[]"); localStorage.setItem("dig_layout", JSON.stringify({ shelves: [{ piles: [] }], things: [], frame: { type: "wall", wood: "white" } })); });
await page.goto(ORIGIN + "/index.html");
await page.waitForTimeout(5000);
const shot = (n) => page.screenshot({ path: OUT + "/" + n + ".jpg", quality: 70 });
await shot("01-home");
await page.click("#record-store"); await page.waitForTimeout(1200); await shot("02-store");
await page.fill("#search-input", "city pop"); await page.press("#search-input", "Enter"); await page.waitForTimeout(2500); await shot("03-results");
const btns = await page.$$("#results button");
console.log("result buttons", btns.length);
for (const i of [1, 2, 7, 10, 12, 15]) { await page.locator("#results button").nth(i).click(); await page.waitForTimeout(400); }
await page.waitForTimeout(800); await shot("04-basket");
await page.click("#checkout"); await page.waitForTimeout(400); await shot("05-checkout-mid"); await page.waitForTimeout(4000); await shot("06-home-cds");
await page.click("#edit-shelf"); await page.waitForTimeout(1200); await shot("07-edit");
console.log(await page.evaluate(() => JSON.stringify({ owned: owned.length, piles: layout.shelves.map(s => s.piles.map(p => p.style + ":" + p.records.length)), panelH: document.getElementById("edit-actions").getBoundingClientRect().toJSON(), pileBtn: document.querySelector('[data-pile=leaning]').getBoundingClientRect().toJSON() })));
await browser.close();
