// Your shelf at home, in 3D, drawn with three.js (https://threejs.org).
// Clear plastic CD cases stand spine-out on white wall shelves, upright, leaning, stacked
// or in a wire rack.
// Drag to turn the view, scroll to zoom, and point at a case to lift it.
//
// shelf.js decides what's on the shelf and calls drawShelf3d() whenever that changes.
// It also owns `editing` and `picked`, which this file reads to slide picked cases forward.
//
// The look follows tinycd (https://www.tinycd.app/).
// Lighting: "St Fagans Interior" HDRI by Poly Haven (https://polyhaven.com/a/st_fagans_interior), CC0.
// "Discman D150" model by mittelwerk (https://sketchfab.com/3d-models/discman-d150-6914d1e81eeb4377b61af0e5321ede5b), CC-BY-4.0.
// "Digital Camera" model by xxseany (https://sketchfab.com/3d-models/digital-camera-1fc28e2367594229a9f1f2e586a8cff3), CC-BY-4.0.
// "Werlisa PX2310" model by eyesCloud3D (https://sketchfab.com/3d-models/werlisa-px2310-f57eb07d05c4435393a2039c882e6f31), CC-BY-4.0.
// "Super Nintendo Game Console" model by Laser Design (https://sketchfab.com/3d-models/super-nintendo-game-console-1a6e9379d2de450c84523846668ef082), CC-BY-NC-4.0.
// Headphones, alarm clock and toy cars (models/headphones.glb, alarm_clock.glb, car_*.glb): made with
// Meshy (https://www.meshy.ai) from reference photos, cleaned up in Blender.

import * as THREE from "three";
import { showCase, showMagazine, drawCase } from "./case-view.js";
import { updateDiscman } from "./discman.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { makeFrame, dividerXs, onPartsLoaded, BOARD as DIVIDER_T } from "./frames.js";
import { buildReplay, createReplay } from "./replay.js";

const canvas = document.getElementById("shelf3d");
const listEl = document.getElementById("shelf");

// ---------- Loading ----------

// Until the first batch of files (the room photo, the shelf parts, the models) is in, a little
// bar under the shelf says so. Every three.js loader reports to DefaultLoadingManager. Covers
// that load later (when you buy a CD) report there too, so the bar is only used the first time.
const loadingEl = document.getElementById("shelf-loading");
const loadingBar = loadingEl && loadingEl.querySelector(".shelf-loading-bar span");
function doneLoading() {
    if (!loadingEl || loadingEl.classList.contains("done")) return;
    loadingEl.classList.add("done");
    startIntro();
    setTimeout(function () { loadingEl.remove(); }, 400);
}
THREE.DefaultLoadingManager.onProgress = function (url, loaded, total) {
    if (loadingBar) loadingBar.style.transform = "scaleX(" + loaded / total + ")";
};
THREE.DefaultLoadingManager.onLoad = doneLoading;
setTimeout(doneLoading, 20000); // a file that never answers shouldn't leave the bar up forever

// ---------- Sizes, in centimetres ----------

const CASE_W = 1.15;    // how thick a case is (the width of its spine)
const CASE_H = 12.5;    // how tall
const CASE_D = 14.2;    // how deep, from spine to back
const CASE_GAP = 0.05;  // space between cases

const SHELF_H = 2.6;    // thickness of the shelf
const SHELF_D = 19;     // depth of the shelf
const LIP_H = 4.2;      // the low lip along the back of the shelf
const LIP_D = 1.2;
const ROW_GAP = 27;     // from one shelf to the one below

const LIFT = 3.2;       // how far a case rises when you point at it
const DROP = 22;        // how high a newly bought case falls from
const DROP_WAIT = 100;  // ms after closing the card before the first new case falls
const DROP_EACH = 160;  // ms between one new case falling and the next
const DROP_DECAY = 0.88;

// shelf.js: a thing you've just added comes onto the shelf. A magazine or pile falls onto it,
// like a new CD; anything else (the discman, say) slides back into place from in front.
const SLIDE_IN = 8;        // how far in front of the shelf a new thing starts
const SLIDE_IN_EASE = 0.08; // how much of the way back it slides each frame (slower than a pull)
const THING_DROP = 10;     // how high a new magazine or pile falls from (lower than a new CD)
const thingsToBringIn = new WeakSet();
window.bringThingIn = function (thing) {
    thingsToBringIn.add(thing);
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Renderer, scene and camera ----------

const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    logarithmicDepthBuffer: true, // stops thin layers (cover under plastic) flickering through each other
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; // softer, more photo-like colours
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // this kind uses sun.shadow.radius to blur the edges

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff); // the same white as the card around it

const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 2000);

// Drag to turn the camera around the shelf, scroll to zoom, right-drag to slide the view
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; // keeps gliding a little after you let go
controls.zoomToCursor = true;
controls.zoomSpeed = 8.5; // how far each turn of the wheel goes
controls.screenSpacePanning = true;

// ---------- Light ----------

// Reflections and most of the light come from an "environment": a photo of a real room
// wrapped around the scene. A simple built-in studio is used until the photo loads.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
new RGBELoader().load(
    "https://cdn.jsdelivr.net/gh/pmndrs/drei-assets@master/hdri/st_fagans_interior_1k.hdr",
    function (photo) {
        scene.environment = pmrem.fromEquirectangular(photo).texture;
    }
);

// One soft light from above, only there to cast shadows onto the shelf
const sun = new THREE.DirectionalLight(0xffffff, 0.45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 8;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);

// Shadows can be turned off (the menu's Shadows button, or the ` key); remembered between visits
let shadowsOn = localStorage.getItem("dig_shadows") !== "off";
const shadowsButton = document.getElementById("toggle-shadows");
function showShadows() {
    sun.castShadow = shadowsOn;
    shelfShadow.visible = shadowsOn;
    shadowsButton.setAttribute("aria-pressed", String(shadowsOn));
}
window.toggleShadows = function () {
    shadowsOn = !shadowsOn;
    localStorage.setItem("dig_shadows", shadowsOn ? "on" : "off");
    showShadows();
};
shadowsButton.addEventListener("click", window.toggleShadows);

// The room's background, white or black (in the Display menu); remembered between visits
let darkOn = localStorage.getItem("dig_background") === "black";
const darkButton = document.getElementById("toggle-dark");
function showBackground() {
    scene.background.set(darkOn ? 0x000000 : 0xffffff);
    document.body.classList.toggle("dark-room", darkOn);
    darkButton.setAttribute("aria-pressed", String(darkOn));
}
darkButton.addEventListener("click", function () {
    darkOn = !darkOn;
    localStorage.setItem("dig_background", darkOn ? "black" : "white");
    showBackground();
});
showBackground();

// The Display button opens and closes its menu; clicking elsewhere or Escape closes it
const displayButton = document.getElementById("display");
const displayMenu = document.getElementById("display-menu");
function setDisplayOpen(open) {
    displayMenu.hidden = !open;
    displayButton.setAttribute("aria-expanded", String(open));
}
displayButton.addEventListener("click", function () {
    setDisplayOpen(displayMenu.hidden);
});
document.addEventListener("pointerdown", function (event) {
    if (!displayMenu.hidden && !event.target.closest("#display-group")) setDisplayOpen(false);
});
document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !displayMenu.hidden) {
        setDisplayOpen(false);
        displayButton.focus();
    }
});

// Everything on the shelf goes in here, so it can all be cleared at once
const world = new THREE.Group();
scene.add(world);

// ---------- Materials (what each surface is made of) ----------

// Clear plastic, for the front and back of each case: see-through, with shiny reflections
const clearPlastic = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.14,
    transparent: true,
    opacity: 0.15,
    depthWrite: false, // so the cover behind it still shows
});

// The edges of the plastic: pale grey-green, like thick clear plastic seen end-on
const plasticEdge = new THREE.MeshPhysicalMaterial({
    color: 0xd3dbd7,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
});

// A box has 6 faces: right, left (the clear front and back of the case), then the 4 edges
const plasticFaces = [clearPlastic, clearPlastic, plasticEdge, plasticEdge, plasticEdge, plasticEdge];

const blackPlastic = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.5 }); // the tray inside
const hingePlastic = new THREE.MeshStandardMaterial({ color: 0x060607, roughness: 0.4 });  // the hinge strip
const silver = new THREE.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 1, roughness: 0.18 }); // the disc
const shelfShadow = new THREE.ShadowMaterial({ color: 0x3a2e20, opacity: 0.32, depthWrite: false });
showShadows();

// Printed paper (the cover booklet, spine and back card), with a picture on it
function paper(picture) {
    picture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: picture, color: 0xc8c8ca, roughness: 0.7 });
}

const textureLoader = new THREE.TextureLoader();

function coverMaterial(record) {
    return paper(textureLoader.load(record.cover));
}

// Shorten text with "…" until it fits in `width` pixels
function fit(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    while (text.length > 1 && ctx.measureText(text + "…").width > width) {
        text = text.slice(0, -1);
    }
    return text + "…";
}

const FONT = "-apple-system, 'Helvetica Neue', Arial, sans-serif";

// The spine: a strip from the middle of the cover, darkened, with the title and artist
// written down it. It's drawn on a canvas, which then becomes the spine's picture.
function spineMaterial(record) {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 1280;
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);

    function draw(cover) {
        ctx.fillStyle = "#2b2b30";
        ctx.fillRect(0, 0, c.width, c.height);
        if (cover) {
            const strip = cover.width * 0.08;
            ctx.drawImage(cover, (cover.width - strip) / 2, 0, strip, cover.height, 0, 0, c.width, c.height);
            ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
            ctx.fillRect(0, 0, c.width, c.height);
        }
        // Turn the canvas on its side so the text runs from top to bottom
        ctx.save();
        ctx.translate(c.width / 2, 70);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = "#fff";
        ctx.textBaseline = "middle";
        ctx.font = "bold 40px " + FONT;
        const title = fit(ctx, record.title, 700);
        ctx.fillText(title, 0, 0);
        const titleWidth = ctx.measureText(title).width + 36;
        ctx.font = "34px " + FONT;
        ctx.globalAlpha = 0.8;
        ctx.fillText(fit(ctx, record.artist, c.height - 140 - titleWidth), titleWidth, 0);
        ctx.restore();
        picture.needsUpdate = true; // tell three.js the canvas changed
    }

    draw(null); // plain grey with the text, until the cover loads
    const cover = new Image();
    cover.crossOrigin = "anonymous";
    cover.onload = function () {
        draw(cover);
    };
    cover.src = record.cover;
    return paper(picture);
}

// The card behind the clear back: the cover's average colour, with the tracklist on it
function backCardMaterial(record) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 890; // the same shape as the card
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);
    let colour = "rgb(28, 28, 32)";
    let tracks = [];

    function draw() {
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "bold 44px " + FONT;
        ctx.fillText(fit(ctx, record.title, c.width - 160), c.width / 2, 70);
        ctx.font = "30px " + FONT;
        ctx.fillText(fit(ctx, record.artist, c.width - 160), c.width / 2, 126);
        // Up to 16 tracks, one per line
        ctx.font = "24px " + FONT;
        for (let i = 0; i < tracks.length && i < 16; i++) {
            ctx.fillText(fit(ctx, (i + 1) + ". " + tracks[i].title, c.width - 240), c.width / 2, 210 + i * 38);
        }
        picture.needsUpdate = true;
    }

    draw();

    // The average colour: shrink the cover down to 1 pixel and read that pixel
    const cover = new Image();
    cover.crossOrigin = "anonymous";
    cover.onload = function () {
        const tiny = document.createElement("canvas");
        tiny.width = 1;
        tiny.height = 1;
        const tinyCtx = tiny.getContext("2d");
        tinyCtx.drawImage(cover, 0, 0, 1, 1);
        const pixel = tinyCtx.getImageData(0, 0, 1, 1).data; // [red, green, blue, alpha]
        // Darkened, so the white text stands out
        colour = "rgb(" + pixel[0] * 0.45 + ", " + pixel[1] * 0.45 + ", " + pixel[2] * 0.45 + ")";
        draw();
    };
    cover.src = record.cover;

    if (record.id) {
        albumTracks(record.id)
            .then(function (list) {
                tracks = list;
                draw();
            })
            .catch(function () {
                // No tracklist: the card just shows the title and artist
            });
    }

    return paper(picture);
}

// ---------- Building a case and a shelf ----------

// A case's cover, spine and back card, made once per record and kept. The shelf is built again
// after every change (moving, restyling, splitting), and making these again each time would
// show every case black until its pictures had loaded again.
const looksMade = new Map();
function caseLooks(record) {
    const key = recordKey(record) + "|" + record.cover;
    let looks = looksMade.get(key);
    if (!looks) {
        looks = { cover: coverMaterial(record), spine: spineMaterial(record), backCard: backCardMaterial(record) };
        looksMade.set(key, looks);
    }
    return looks;
}

// A case is made of layers, from front to back: a clear lid, the cover booklet lying on a
// black tray (with the hinge strip down the spine side), and a clear back.
// It stands with its spine facing you (+z) and its front cover facing right (+x).
const LID_W = 0.16;                     // thickness of the clear lid and back
const TRAY_W = CASE_W - LID_W * 2;      // the tray fills the space between them
const BOOKLET = 12;                     // a CD booklet is 12 cm square
const HINGE_W = 1.45;
const TRAY_H = BOOKLET + 0.15;
const TRAY_D = HINGE_W + BOOKLET + 0.37;
const trayZ = CASE_D / 2 - TRAY_D / 2;  // the tray sits against the spine end
const bookletZ = CASE_D / 2 - HINGE_W - 0.12 - BOOKLET / 2; // 0.12: a gap where the disc shows

function makeCase(record, parts) {
    if (record.kind === "game") return makeGameCase(record, parts); // games.js: a game in a pile
    const group = new THREE.Group();
    const middle = CASE_H / 2;   // halfway up the case
    const front = TRAY_W / 2;    // the front of the tray, where the booklet lies

    const tray = new THREE.Mesh(new THREE.BoxGeometry(TRAY_W, TRAY_H, TRAY_D), blackPlastic);
    tray.position.set(0, middle, trayZ);

    // Only the disc's silver edge peeks out beside the hinge
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 5.9, 0.01, 64), silver);
    disc.rotation.z = Math.PI / 2;
    disc.position.set(front + 0.009, middle, bookletZ + 0.5);

    const looks = caseLooks(record);
    const booklet = new THREE.Mesh(new THREE.PlaneGeometry(BOOKLET, BOOKLET), looks.cover);
    booklet.rotation.y = Math.PI / 2; // face right
    booklet.position.set(front + 0.02, middle, bookletZ);

    const hinge = new THREE.Mesh(new THREE.PlaneGeometry(HINGE_W, TRAY_H), hingePlastic);
    hinge.rotation.y = Math.PI / 2;
    hinge.position.set(front + 0.02, middle, CASE_D / 2 - 0.15 - HINGE_W / 2);

    const spine = new THREE.Mesh(new THREE.PlaneGeometry(TRAY_W, TRAY_H - 0.2), looks.spine);
    spine.position.set(0, middle, CASE_D / 2 + 0.02);

    const backCard = new THREE.Mesh(new THREE.PlaneGeometry(TRAY_D, TRAY_H), looks.backCard);
    backCard.rotation.y = -Math.PI / 2; // face left
    backCard.position.set(-front - 0.02, middle, trayZ);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(LID_W, CASE_H, CASE_D), plasticFaces);
    lid.position.set(CASE_W / 2 - LID_W / 2, middle, 0);

    const back = new THREE.Mesh(new THREE.BoxGeometry(LID_W, CASE_H, CASE_D), plasticFaces);
    back.position.set(-CASE_W / 2 + LID_W / 2, middle, 0);

    for (const part of [tray, booklet, hinge, spine, backCard]) {
        part.castShadow = true;
        part.receiveShadow = true;
    }
    group.add(tray, disc, booklet, hinge, spine, backCard, lid, back);
    if (parts) Object.assign(parts, { cover: booklet, backCard, lid, disc, hinge });
    return group;
}

// ---------- Building a book ----------

// Books come in different sizes. Each book's size is worked out from its id, so the same
// book is always the same size: thick or thin, tall or short.
// Google's cover pictures are small, so books are drawn a bit smaller than real life to keep
// them from looking blurry. Real sizes are below; BOOK_SCALE shrinks them all.
const BOOK_SCALE = 0.75;
function bookSize(book) {
    let n = 0;
    for (const ch of String(book.id)) n = (n * 31 + ch.charCodeAt(0)) % 100000;
    return {
        w: BOOK_SCALE * (1.8 + (n % 17) / 10),          // 1.8 to 3.4 cm thick
        h: BOOK_SCALE * (18.5 + ((n >> 3) % 23) / 10),  // 18.5 to 20.7 cm tall
        d: BOOK_SCALE * (13 + ((n >> 6) % 15) / 10),    // 13 to 14.4 cm deep
        hue: n % 360,
    };
}

const pagesMaterial = new THREE.MeshStandardMaterial({ color: 0xefe7d4, roughness: 0.95 });

// Each book's cover picture, loaded once. Google's pictures can't be painted in 3D straight
// from Google, so they come through the image proxy in book.js (corsCover).
// Resolves to an Image, or null if there's no cover.
const bookCovers = {};
function loadBookCover(book) {
    if (!bookCovers[book.id]) {
        bookCovers[book.id] = new Promise(function (resolve) {
            if (!book.cover) return resolve(null);
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = function () {
                resolve(img.width > 10 ? img : null);
            };
            img.onerror = function () {
                resolve(null);
            };
            img.src = corsCover(book.cover);
        });
    }
    return bookCovers[book.id];
}

// A canvas that becomes a picture on the book. `draw(ctx, cover)` paints it, first with no
// cover (a plain cloth colour), then again once the cover has loaded.
function bookSurface(book, width, height, draw) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);
    function paint(cover) {
        draw(ctx, cover);
        picture.needsUpdate = true;
    }
    paint(null);
    loadBookCover(book).then(function (cover) {
        if (cover) paint(cover);
    });
    return paper(picture);
}

function clothColour(book, light) {
    return "hsl(" + bookSize(book).hue + ", 28%, " + light + "%)";
}

// The front: the cover picture, or the title and author printed on cloth
function bookFrontMaterial(book) {
    return bookSurface(book, 512, 740, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        if (cover) {
            ctx.drawImage(cover, 0, 0, w, h);
            return;
        }
        ctx.fillStyle = clothColour(book, 30);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "bold 46px " + FONT;
        // The title, wrapped onto up to 4 lines
        const words = book.title.split(" ");
        let line = "", y = 150, lines = 0;
        for (const word of words) {
            const next = line ? line + " " + word : word;
            if (ctx.measureText(next).width > w - 90 && line) {
                ctx.fillText(line, w / 2, y);
                y += 58;
                line = word;
                if (++lines === 3) break;
            } else {
                line = next;
            }
        }
        if (lines < 4) ctx.fillText(fit(ctx, line, w - 90), w / 2, y);
        ctx.font = "30px " + FONT;
        ctx.fillText(fit(ctx, book.author, w - 90), w / 2, h - 120);
    });
}

// The spine: a strip from the cover (or plain cloth), with the title and author down it
function bookSpineMaterial(book, size) {
    const width = Math.round(96 * size.w / CASE_W * 0.55);
    return bookSurface(book, width, 1280, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        ctx.fillStyle = clothColour(book, 26);
        ctx.fillRect(0, 0, w, h);
        if (cover) {
            const strip = cover.width * 0.06;
            ctx.drawImage(cover, 0, 0, strip, cover.height, 0, 0, w, h);
            ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
            ctx.fillRect(0, 0, w, h);
        }
        ctx.save();
        ctx.translate(w / 2, 80);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = "#fff";
        ctx.textBaseline = "middle";
        ctx.font = "bold " + Math.min(54, w * 0.42) + "px " + FONT;
        const title = fit(ctx, book.title, 760);
        ctx.fillText(title, 0, 0);
        const titleWidth = ctx.measureText(title).width + 40;
        ctx.font = Math.min(42, w * 0.32) + "px " + FONT;
        ctx.globalAlpha = 0.8;
        ctx.fillText(fit(ctx, book.author, h - 160 - titleWidth), titleWidth, 0);
        ctx.restore();
    });
}

// The back: the cover's colour, darkened, with the title and author
function bookBackMaterial(book) {
    return bookSurface(book, 512, 740, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        let colour = clothColour(book, 24);
        if (cover) {
            const tiny = document.createElement("canvas");
            tiny.width = tiny.height = 1;
            const t = tiny.getContext("2d");
            t.drawImage(cover, 0, 0, 1, 1);
            const px = t.getImageData(0, 0, 1, 1).data;
            colour = "rgb(" + px[0] * 0.45 + ", " + px[1] * 0.45 + ", " + px[2] * 0.45 + ")";
        }
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "bold 34px " + FONT;
        ctx.fillText(fit(ctx, book.title, w - 90), w / 2, 90);
        ctx.font = "24px " + FONT;
        ctx.fillText(fit(ctx, book.author, w - 90), w / 2, 140);
        if (book.year) ctx.fillText(String(book.year), w / 2, h - 90);
    });
}

// A hardback: a block of cream pages inside a slightly bigger cover (front, back and spine
// boards). Like a case, it stands with its spine facing you (+z) and its front facing right (+x).
const BOARD = 0.18; // thickness of the cover boards
function makeBook(book) {
    const size = bookSize(book);
    const group = new THREE.Group();
    const middle = size.h / 2;
    const edge = new THREE.MeshStandardMaterial({ color: clothColour(book, 22), roughness: 0.8 });

    // A box has 6 faces: right, left, top, bottom, front (+z), back (-z)
    const frontBoard = new THREE.Mesh(
        new THREE.BoxGeometry(BOARD, size.h, size.d),
        [bookFrontMaterial(book), edge, edge, edge, edge, edge]
    );
    frontBoard.position.set(size.w / 2 - BOARD / 2, middle, 0);

    const backBoard = new THREE.Mesh(
        new THREE.BoxGeometry(BOARD, size.h, size.d),
        [edge, bookBackMaterial(book), edge, edge, edge, edge]
    );
    backBoard.position.set(-size.w / 2 + BOARD / 2, middle, 0);

    const spine = new THREE.Mesh(
        new THREE.BoxGeometry(size.w, size.h, BOARD),
        [edge, edge, edge, edge, bookSpineMaterial(book, size), edge]
    );
    spine.position.set(0, middle, size.d / 2 - BOARD / 2);

    // The pages sit a little inside the cover on the top, bottom and open side
    const pages = new THREE.Mesh(
        new THREE.BoxGeometry(size.w - BOARD * 2, size.h - 0.5, size.d - BOARD - 0.3),
        pagesMaterial
    );
    pages.position.set(0, middle, -BOARD / 2 - 0.15);

    for (const part of [frontBoard, backBoard, spine, pages]) {
        part.castShadow = true;
        part.receiveShadow = true;
    }
    group.add(frontBoard, backBoard, spine, pages);
    group.userData.width = size.w;
    group.userData.depth = size.d;
    return group;
}

// ---------- Building a game case ----------

// A DVD-style game case: a block of coloured plastic (red for Switch, blue for PlayStation...,
// see GAME_PLATFORMS in games.js) with the printed sleeve showing through its clear front,
// spine and back. Real cases are 19 x 13.5 x 1.4 cm; they're drawn at GAME_SCALE (90%) so they
// don't tower over the CDs. Like a CD case, it stands with its spine facing you (+z) and its
// front cover facing right (+x).
const GAME_SCALE = 0.9;
const GAME_W = GAME_SCALE * 1.4;  // thickness (the spine's width)
const GAME_H = GAME_SCALE * 19;   // height
const GAME_D = GAME_SCALE * 13.5; // depth, from spine to back
const GAME_RIM = 0.15; // the bare plastic showing round the sleeve

// Each game's box art, loaded once. IGDB lets its pictures be painted in 3D straight away.
// Resolves to an Image, or null if there's none.
const gameCovers = {};
function loadGameCover(game) {
    if (!gameCovers[game.id]) {
        gameCovers[game.id] = new Promise(function (resolve) {
            if (!game.cover) return resolve(null);
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = function () {
                resolve(img);
            };
            img.onerror = function () {
                resolve(null);
            };
            img.src = game.cover;
        });
    }
    return gameCovers[game.id];
}

// Is a plastic colour light (the white Wii case), so writing on it should be dark?
function isLight(colour) {
    const c = new THREE.Color(colour);
    return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.6;
}

// The printed sleeve, glossy from the clear plastic over it. Like a book's surfaces, `draw`
// paints it first with no cover, then again once the box art has loaded.
const gameLooks = {};
function gameSurface(game, width, height, draw) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.anisotropy = 4;
    function paint(cover) {
        draw(ctx, cover);
        picture.needsUpdate = true;
    }
    paint(null);
    loadGameCover(game).then(function (cover) {
        if (cover) paint(cover);
    });
    return new THREE.MeshPhysicalMaterial({
        map: picture, color: 0xd4d4d6, roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.12,
    });
}

// The average colour of the box art, darkened: the back and spine are printed in it
function coverShade(cover, dark) {
    const tiny = document.createElement("canvas");
    tiny.width = tiny.height = 1;
    const t = tiny.getContext("2d");
    t.drawImage(cover, 0, 0, 1, 1);
    const px = t.getImageData(0, 0, 1, 1).data;
    return "rgb(" + px[0] * dark + ", " + px[1] * dark + ", " + px[2] * dark + ")";
}

// The front: the box art, or the title on the plastic's colour until it loads
function gameFrontMaterial(game, platform) {
    return gameSurface(game, 528, 748, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        if (cover) {
            ctx.drawImage(cover, 0, 0, w, h);
            return;
        }
        ctx.fillStyle = "#26262b";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.textAlign = "center";
        ctx.font = "bold 40px " + FONT;
        ctx.fillText(fit(ctx, game.title, w - 80), w / 2, h / 2);
    });
}

// The spine: a band in the console's colour with its name at the top, then the title down
// the rest, on a strip of the box art
function gameSpineMaterial(game, platform) {
    return gameSurface(game, 96, 1300, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        const band = 190;
        ctx.fillStyle = cover ? coverShade(cover, 0.5) : "#26262b";
        ctx.fillRect(0, 0, w, h);
        if (cover) {
            const strip = cover.width * 0.06;
            ctx.drawImage(cover, 0, 0, strip, cover.height, 0, band, w, h - band);
            ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
            ctx.fillRect(0, band, w, h - band);
        }
        ctx.fillStyle = platform.colour;
        ctx.fillRect(0, 0, w, band);

        ctx.save();
        ctx.translate(w / 2, 0);
        ctx.rotate(Math.PI / 2);
        ctx.textBaseline = "middle";
        // The console's name, in the band
        ctx.fillStyle = isLight(platform.colour) ? "#222" : "#fff";
        ctx.font = "bold 34px " + FONT;
        ctx.fillText(fit(ctx, platform.spine || platform.name, band - 40), 20, 0);
        // The title, down the rest
        ctx.fillStyle = "#fff";
        ctx.font = "bold 46px " + FONT;
        ctx.fillText(fit(ctx, game.title, h - band - 80), band + 40, 0);
        ctx.restore();
    });
}

// The back: the box art faded into its own colour, with the title, studio and year
function gameBackMaterial(game, platform) {
    return gameSurface(game, 528, 748, function (ctx, cover) {
        const w = ctx.canvas.width, h = ctx.canvas.height;
        ctx.fillStyle = cover ? coverShade(cover, 0.4) : "#26262b";
        ctx.fillRect(0, 0, w, h);
        if (cover) {
            // A screenshot-sized picture of the cover, like the shots on a real back
            ctx.globalAlpha = 0.55;
            ctx.drawImage(cover, 0, cover.height * 0.25, cover.width, cover.height * 0.4, 50, 230, w - 100, 260);
            ctx.globalAlpha = 1;
        }
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "bold 36px " + FONT;
        ctx.fillText(fit(ctx, game.title, w - 80), w / 2, 90);
        ctx.font = "24px " + FONT;
        ctx.fillText(fit(ctx, [game.studio, game.year].filter(Boolean).join(", "), w - 80), w / 2, 145);
        ctx.fillStyle = platform.colour;
        ctx.fillRect(0, h - 70, w, 70);
        ctx.fillStyle = isLight(platform.colour) ? "#222" : "#fff";
        ctx.font = "bold 26px " + FONT;
        ctx.fillText(platform.name, w / 2, h - 52);
    });
}

function makeGameCase(game, parts) {
    const platform = gamePlatform(game); // games.js
    const key = game.id + "|" + platform.name;
    if (!gameLooks[key]) {
        gameLooks[key] = {
            plastic: new THREE.MeshStandardMaterial({ color: platform.colour, roughness: 0.45 }),
            front: gameFrontMaterial(game, platform),
            spine: gameSpineMaterial(game, platform),
            back: gameBackMaterial(game, platform),
        };
    }
    const looks = gameLooks[key];
    const group = new THREE.Group();
    const middle = GAME_H / 2;

    const body = new THREE.Mesh(new THREE.BoxGeometry(GAME_W, GAME_H, GAME_D), looks.plastic);
    body.position.y = middle;

    const front = new THREE.Mesh(new THREE.PlaneGeometry(GAME_D - GAME_RIM * 2, GAME_H - GAME_RIM * 2), looks.front);
    front.rotation.y = Math.PI / 2; // face right
    front.position.set(GAME_W / 2 + 0.01, middle, 0);

    const back = new THREE.Mesh(new THREE.PlaneGeometry(GAME_D - GAME_RIM * 2, GAME_H - GAME_RIM * 2), looks.back);
    back.rotation.y = -Math.PI / 2; // face left
    back.position.set(-GAME_W / 2 - 0.01, middle, 0);

    const spine = new THREE.Mesh(new THREE.PlaneGeometry(GAME_W - GAME_RIM, GAME_H - GAME_RIM * 2), looks.spine);
    spine.position.set(0, middle, GAME_D / 2 + 0.01);

    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body, front, back, spine);
    if (parts) Object.assign(parts, { cover: front, backCard: back });
    group.userData.width = GAME_W;
    group.userData.depth = GAME_D;
    return group;
}

// ---------- Things you can put on a shelf (THINGS in shelf.js) ----------

let discman = null;

// The models load in the background. Until one is ready, the shelf is drawn without it;
// once it's ready, the shelf is drawn again.
const models = {}; // each model, by its file, once it has loaded

// Every model file to load, with how wide it is (a magazine or pile has none: it's made
// from cover pictures instead)
const modelFiles = [];
for (const kind of THINGS) {
    if (kind.model) modelFiles.push({ file: kind.model, size: kind.size, turn: kind.turn || 0 });
    for (const m of kind.models || []) modelFiles.push({ file: m.file, size: m.size || kind.size, turn: m.turn || 0 });
}

// The models are compressed with meshopt (gltf-transform optimize --compress meshopt), so the
// loader needs its decoder. shelf_parts.glb (frames.js) isn't: its parts are used without their
// node transforms, which meshopt's quantizing relies on.
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

for (const { file, size: realSize, turn } of modelFiles) {
    gltfLoader.load(file, function (gltf) {
        const model = gltf.scene;
        model.rotation.y = turn;

        // Shrink it to real size: a model's own units are usually much bigger than our centimetres
        let box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        model.scale.setScalar(realSize / Math.max(size.x, size.z));

        // Move it so it sits on y = 0, centred on its spot
        box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= box.min.y;

        model.traverse(function (part) {
            if (part.isMesh) {
                part.castShadow = true;
                part.receiveShadow = true;
            }
        });

        models[file] = model;
        drawShelf3d(shelfItems(), []);
    });
}

// ---------- The alarm clock's screen ----------
// The model's screen is part of its picture and always says 10:58, so a live one goes just in
// front of it, inside its frame: digits drawn like an LCD's, in the clock's city (clock.js).

const LCD = { left: -3.74, right: 1.21, bottom: 2.26, top: 4.25, z: 0.49 }; // on the model, in cm
const LCD_INK = "#14201d";
const LCD_SCALE = 160; // px per cm
const lcdShape = new THREE.PlaneGeometry(LCD.right - LCD.left, LCD.top - LCD.bottom);
const lcds = new Map(); // one screen per time zone, so redrawing the shelf reuses them
let lcdMinute = 0; // the minute they're showing

// Which of a digit's 7 bars are lit: top, top right, bottom right, bottom, bottom left, top left, middle
const LCD_DIGITS = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];

function drawLcdDigit(ctx, digit, x, y, w, h) {
    const t = w * 0.25, g = t * 0.1; // how thick a bar is, and the gap between bars
    const mid = h / 2;
    const across = function (cy) { // a bar lying down, pointed at both ends
        return [[g + t / 2, cy], [g + t, cy - t / 2], [w - g - t, cy - t / 2], [w - g - t / 2, cy], [w - g - t, cy + t / 2], [g + t, cy + t / 2]];
    };
    const down = function (cx, from, to) { // one standing up
        return [[cx, from + g], [cx + t / 2, from + g + t / 2], [cx + t / 2, to - g - t / 2], [cx, to - g], [cx - t / 2, to - g - t / 2], [cx - t / 2, from + g + t / 2]];
    };
    const l = t / 2, r = w - t / 2, top = t / 2, bottom = h - t / 2;
    const bars = [across(top), down(r, top, mid), down(r, mid, bottom), across(bottom), down(l, mid, bottom), down(l, top, mid), across(mid)];
    bars.forEach(function (bar, n) {
        // Bars that are off still show, very faintly, like on a real one
        ctx.globalAlpha = digit !== null && LCD_DIGITS[digit][n] === "1" ? 1 : 0.05;
        ctx.beginPath();
        for (const [px, py] of bar) ctx.lineTo(x + px, y + py);
        ctx.fill();
    });
    ctx.globalAlpha = 1;
}

function drawLcd(lcd) {
    const ctx = lcd.ctx, w = ctx.canvas.width, h = ctx.canvas.height;
    const time = timeIn(lcd.zone); // clock.js
    ctx.fillStyle = "#a5c6bb";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = LCD_INK;
    const y = h * 0.11, dw = w * 0.155, dh = h * 0.78;
    const hour = Number(time.hour);
    drawLcdDigit(ctx, hour > 9 ? 1 : null, w * 0.045, y, dw, dh);
    drawLcdDigit(ctx, hour % 10, w * 0.235, y, dw, dh);
    drawLcdDigit(ctx, Number(time.minute[0]), w * 0.48, y, dw, dh);
    drawLcdDigit(ctx, Number(time.minute[1]), w * 0.67, y, dw, dh);
    for (const dot of [0.33, 0.67]) {
        ctx.beginPath();
        ctx.arc(w * 0.435, h * dot, h * 0.045, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.font = "bold " + h * 0.15 + "px " + FONT;
    ctx.textBaseline = "top";
    ctx.fillText(time.dayPeriod, w * 0.845, y);
    lcd.picture.needsUpdate = true;
}

function makeLcd(zone) {
    let lcd = lcds.get(zone);
    if (!lcd) {
        const c = document.createElement("canvas");
        c.width = Math.round((LCD.right - LCD.left) * LCD_SCALE);
        c.height = Math.round((LCD.top - LCD.bottom) * LCD_SCALE);
        const picture = new THREE.CanvasTexture(c);
        picture.colorSpace = THREE.SRGBColorSpace;
        picture.anisotropy = 8; // stays sharp seen from the side
        lcd = { zone: zone, ctx: c.getContext("2d"), picture: picture, material: new THREE.MeshStandardMaterial({ map: picture, roughness: 0.5 }) };
        lcds.set(zone, lcd);
        drawLcd(lcd);
    }
    const screen = new THREE.Mesh(lcdShape, lcd.material);
    screen.position.set((LCD.left + LCD.right) / 2, (LCD.bottom + LCD.top) / 2, LCD.z);
    screen.receiveShadow = true;
    return screen;
}

// Called every frame: when the minute changes, so do the screens
function tickLcds() {
    const minute = Math.floor(Date.now() / 60000);
    if (minute === lcdMinute) return;
    lcdMinute = minute;
    for (const lcd of lcds.values()) drawLcd(lcd);
}

// Magazines: a thin block of white pages with a cover picture on one side
const MAGAZINE_W = 17.5; // a bit smaller than a real one (19.5), so it doesn't tower over the CDs
const MAGAZINE_H = MAGAZINE_W * (4 / 3); // magazines are about 3 wide to 4 tall
const MAGAZINE_THICK = 0.8;
const PILE_MAGAZINE_THICK = 0.4; // magazines in a pile are thinner, so the pile stays low
const MAGAZINE_LEAN = 0.12; // radians, about 7°
const pagesWhite = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.9 });

// Each cover picture, by its file, so changing covers doesn't load the same picture again
const coverMaterials = {};
function magazineCover(n) {
    const file = MAGAZINES[n].cover;
    if (!coverMaterials[file]) coverMaterials[file] = paper(textureLoader.load(corsCover(file)));
    return coverMaterials[file];
}

// No magazine comes with a picture of its spine or back, so both are made from the cover.
// A real cover wraps round the spine, so the spine is the cover's left edge, stretched across.
// The back is the cover blurred right out and darkened: just its colours, like a back page.
// Until the cover has loaded they're plain pages. By the cover's file, like coverMaterials.
const SPINE_STRIP = 0.04; // how much of the cover's left edge the spine is made from
const edgeMaterials = {};
function magazineEdges(n) {
    const file = MAGAZINES[n].cover;
    if (edgeMaterials[file]) return edgeMaterials[file];

    function canvas(width, height) {
        const c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#f2f0ea"; // pages, until the cover loads
        ctx.fillRect(0, 0, width, height);
        return c;
    }
    // The spine runs up a standing magazine, but along one lying in a pile
    const upright = canvas(4, 128), along = canvas(128, 4), back = canvas(96, 128);
    const textures = [upright, along, back].map(function (c) {
        return new THREE.CanvasTexture(c);
    });
    const edges = { spine: paper(textures[0]), spineAlong: paper(textures[1]), back: paper(textures[2]) };
    edgeMaterials[file] = edges;

    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = function () {
        const w = image.naturalWidth, h = image.naturalHeight;
        const strip = Math.max(1, Math.round(w * SPINE_STRIP));
        upright.getContext("2d").drawImage(image, 0, 0, strip, h, 0, 0, upright.width, upright.height);
        // Turned a quarter, so the cover's top runs to the left
        const ctx = along.getContext("2d");
        ctx.save();
        ctx.translate(0, along.height);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(image, 0, 0, strip, h, 0, 0, along.height, along.width);
        ctx.restore();
        // Shrunk to a few pixels and stretched back out, which blurs it the same in every browser
        const tiny = document.createElement("canvas");
        tiny.width = 6;
        tiny.height = 8;
        tiny.getContext("2d").drawImage(image, 0, 0, tiny.width, tiny.height);
        const bctx = back.getContext("2d");
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = "high";
        bctx.drawImage(tiny, 0, 0, back.width, back.height);
        bctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        bctx.fillRect(0, 0, back.width, back.height);
        for (const t of textures) t.needsUpdate = true;
    };
    image.src = corsCover(file);
    return edges;
}

// A magazine standing on the shelf with its bottom edge just in front of the lip, tipped
// back as if against a wall, showing cover number n (from MAGAZINES)
function makeMagazine(n) {
    // A box has 6 faces: right, left, top, bottom, front (facing you), back
    // (the spine down its left side, like the cover's left edge)
    const edges = magazineEdges(n);
    const faces = [pagesWhite, edges.spine, pagesWhite, pagesWhite, magazineCover(n), edges.back];
    const magazine = new THREE.Mesh(new THREE.BoxGeometry(MAGAZINE_W, MAGAZINE_H, MAGAZINE_THICK), faces);
    magazine.position.set(0, MAGAZINE_H / 2, MAGAZINE_THICK / 2); // standing on its bottom edge
    magazine.castShadow = true;
    magazine.receiveShadow = true;

    const pivot = new THREE.Group(); // the bottom edge, where it stands
    pivot.position.z = -SHELF_D / 2 + LIP_D;
    pivot.rotation.x = -MAGAZINE_LEAN; // tip the top back
    pivot.add(magazine);
    return pivot;
}

// A pile of all your magazines lying flat, sideways, against the lip, with cover number
// `top` on top and the others under it
const PILE_MOST = 10; // the most magazines in a pile, so lots of covers don't make a tower
function makeMagazinePile(top) {
    const order = []; // bottom to top
    for (let n = 0; n < MAGAZINES.length && order.length < PILE_MOST - 1; n++) {
        if (n !== top) order.push(n);
    }
    order.push(top);

    const pile = new THREE.Group();
    order.forEach(function (n, k) {
        // Lying flat, the cover is the top face: right, left, top, bottom, front, back.
        // Turned long side along the shelf, its left side (the spine) faces you.
        const edges = magazineEdges(n);
        const faces = [pagesWhite, edges.spineAlong, magazineCover(n), edges.back, pagesWhite, pagesWhite];
        const magazine = new THREE.Mesh(new THREE.BoxGeometry(MAGAZINE_W, PILE_MAGAZINE_THICK, MAGAZINE_H), faces);
        magazine.rotation.y = Math.PI / 2 + wobble(n + 3) * 0.1; // long side along the shelf, a little crooked
        magazine.position.set(wobble(n + 11) * 0.8, k * PILE_MAGAZINE_THICK + PILE_MAGAZINE_THICK / 2, 0);
        magazine.castShadow = true;
        magazine.receiveShadow = true;
        pile.add(magazine);
    });
    pile.position.z = -SHELF_D / 2 + LIP_D + MAGAZINE_W / 2; // its back edge against the lip
    return pile;
}

// ---------- Polaroids ----------

// Lean a flat thing (standing on its bottom edge at y = 0, its back at z = 0) back against
// the top edge of the shelf's lip. Its foot stands out from the lip just far enough that it
// tips back onto that edge instead of into the lip. Its holder stays at the front-back middle
// of the shelf.
function leanOnLip(part, lean) {
    const pivot = new THREE.Group();
    pivot.position.z = -SHELF_D / 2 + LIP_D + LIP_H * Math.tan(lean) + 0.05;
    pivot.rotation.x = -lean;
    pivot.add(part);
    return pivot;
}

// Marker handwriting, for Polaroid captions. It comes from Google Fonts
// (index.html); until it's in, the computer's own handwriting font stands in.
const MARKER = "'Permanent Marker', 'Marker Felt', 'Bradley Hand', 'Segoe Print', cursive";
const markerReady = document.fonts ? document.fonts.load("40px 'Permanent Marker'") : Promise.resolve();
// Paint a canvas now, and again once the marker font has loaded
function withMarker(draw) {
    draw();
    markerReady.then(draw).catch(function () {});
}

// A Polaroid: a white frame with your photo in it and a caption written underneath
const POLAROID_W = 8.8;
const POLAROID_H = 10.7;
const POLAROID_THICK = 0.12;
const polaroidWhite = new THREE.MeshStandardMaterial({ color: 0xe9e7e1, roughness: 0.6 });
const polaroidMaterials = new Map(); // by photo and caption, so redrawing the shelf reuses them
function polaroidMaterial(photo, caption) {
    const key = (photo || "") + "|" + (caption || "");
    if (polaroidMaterials.has(key)) return polaroidMaterials.get(key);
    const scale = 80; // px per cm
    const c = document.createElement("canvas");
    c.width = POLAROID_W * scale;
    c.height = POLAROID_H * scale;
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);
    picture.colorSpace = THREE.SRGBColorSpace;
    const margin = 0.6 * scale;
    const size = c.width - margin * 2; // the photo is square
    let img = null;

    function draw() {
        ctx.fillStyle = "#f6f4ee";
        ctx.fillRect(0, 0, c.width, c.height);
        if (img) {
            ctx.drawImage(img, margin, margin, size, size);
        } else {
            // No photo yet: still developing
            const dark = ctx.createLinearGradient(0, margin, 0, margin + size);
            dark.addColorStop(0, "#3a3b40");
            dark.addColorStop(1, "#202125");
            ctx.fillStyle = dark;
            ctx.fillRect(margin, margin, size, size);
            ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = "32px " + FONT;
            ctx.fillText("no photo yet", c.width / 2, margin + size / 2);
        }
        ctx.strokeStyle = "rgba(0, 0, 0, 0.18)";
        ctx.lineWidth = 3;
        ctx.strokeRect(margin, margin, size, size);
        if (caption) {
            ctx.save();
            ctx.translate(c.width / 2, margin + size + (c.height - margin - size) / 2);
            ctx.rotate(-0.03);
            ctx.fillStyle = "#1d1d22";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = "52px " + MARKER;
            ctx.fillText(fit(ctx, caption, c.width - margin * 2), 0, 0);
            ctx.restore();
        }
        picture.needsUpdate = true;
    }

    withMarker(draw);
    if (photo) {
        const loading = new Image();
        loading.onload = function () {
            img = loading;
            draw();
        };
        loading.src = photo;
    }
    const material = new THREE.MeshStandardMaterial({ map: picture, color: 0xe2e2e2, roughness: 0.45 });
    polaroidMaterials.set(key, material);
    return material;
}

function makePolaroid(photo, caption) {
    // A box has 6 faces: right, left, top, bottom, front (facing you), back
    const faces = [polaroidWhite, polaroidWhite, polaroidWhite, polaroidWhite, polaroidMaterial(photo, caption), polaroidWhite];
    const polaroid = new THREE.Mesh(new THREE.BoxGeometry(POLAROID_W, POLAROID_H, POLAROID_THICK), faces);
    polaroid.position.set(0, POLAROID_H / 2, POLAROID_THICK / 2);
    polaroid.castShadow = true;
    polaroid.receiveShadow = true;
    return leanOnLip(polaroid, 0.16);
}

// ---------- Dividers: a labelled board between sections ----------

// A thin board standing like a CD, back against the lip, a little taller than the cases and
// reaching out past their spines, with its label printed up the part that sticks out
const LABEL_T = 0.3;                                 // how thick the board is
const LABEL_H = CASE_H + 0.4;                        // how tall: just over the cases
const LABEL_R = 0.8;                                 // how round its corners are
const LABEL_BACK = -SHELF_D / 2 + LIP_D + 0.4;       // its back, against the lip, like the cases
const LABEL_FRONT = SHELF_D / 2 + 0.4;               // its front, just over the shelf's edge
const LABEL_D = LABEL_FRONT - LABEL_BACK;
const LABEL_TAB = LABEL_FRONT - (LABEL_BACK + CASE_D); // how far it sticks out past the spines
const SLOT_GAP = 0.25;                               // space each side of a divider slotted into a pile
const labelEdge = new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.8 });
const labelMaterials = new Map(); // by label and side, so redrawing the shelf reuses them

// One side of the board: plain card with the label running bottom to top along the front strip.
// On the right side (+x) the front is the canvas's left; on the left side, its right.
function labelMaterial(label, right) {
    const key = (right ? "R|" : "L|") + label;
    if (labelMaterials.has(key)) return labelMaterials.get(key);
    const scale = 60; // px per cm
    const c = document.createElement("canvas");
    c.width = Math.round(LABEL_D * scale);
    c.height = Math.round(LABEL_H * scale);
    const ctx = c.getContext("2d");
    const picture = new THREE.CanvasTexture(c);
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.anisotropy = 8;
    const text = label || "";

    // Painted now, and again once the marker font is in (see withMarker)
    function draw() {
        ctx.fillStyle = "#e9e4da";
        ctx.fillRect(0, 0, c.width, c.height);
        // A faint fleck, like pressed card
        for (let k = 0; k < 900; k++) {
            ctx.fillStyle = "rgba(90, 80, 60, " + (0.04 + (wobble(k + 5) + 0.5) * 0.06) + ")";
            ctx.fillRect((wobble(k) + 0.5) * c.width, (wobble(k + 1000) + 0.5) * c.height, 2, 2);
        }
        if (text) {
            const strip = LABEL_TAB * scale; // the part that sticks out
            const room = c.height - 1.4 * scale; // margin at the bottom and top
            // Written in marker, like a Polaroid's caption: shrink a long label to fit up the
            // board (but not below a readable size)
            let size = strip * 0.5;
            ctx.font = size + "px " + MARKER;
            const wide = ctx.measureText(text).width;
            if (wide > room) {
                size = Math.max(strip * 0.3, size * room / wide * 0.98);
                ctx.font = size + "px " + MARKER;
            }
            ctx.save();
            ctx.translate(right ? strip * 0.5 : c.width - strip * 0.5, c.height - 0.7 * scale);
            ctx.rotate(-Math.PI / 2 + 0.02); // reads bottom to top, a touch crooked, by hand
            ctx.fillStyle = "#1d1d22";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(fit(ctx, text, room), 0, 0);
            ctx.restore();
        }
        picture.needsUpdate = true;
    }
    withMarker(draw);
    const material = new THREE.MeshStandardMaterial({ map: picture, color: 0xffffff, roughness: 0.85 });
    labelMaterials.set(key, material);
    return material;
}

// The board's shape, side on: a rectangle with rounded corners, made thick. Built once and
// shared. Each flat side gets its own picture (the label strip is at the front on both), and
// the edges are dark, like the core of the card.
let labelGeometry = null;
function labelBoardGeometry() {
    if (labelGeometry) return labelGeometry;
    const r = LABEL_R, b = LABEL_BACK, f = LABEL_FRONT, h = LABEL_H;
    const shape = new THREE.Shape(); // across: back to front (z); up: y
    shape.moveTo(b + r, 0);
    shape.lineTo(f - r, 0);
    shape.quadraticCurveTo(f, 0, f, r);
    shape.lineTo(f, h - r);
    shape.quadraticCurveTo(f, h, f - r, h);
    shape.lineTo(b + r, h);
    shape.quadraticCurveTo(b, h, b, h - r);
    shape.lineTo(b, r);
    shape.quadraticCurveTo(b, 0, b + r, 0);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: LABEL_T, bevelEnabled: false, curveSegments: 6 });
    // Made in x-y and pushed out along z: turn it so the shape's x runs along z (front to back)
    // and its thickness along x, centred
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(LABEL_T / 2, 0, 0);
    // The flat sides are the first group: one side's triangles, then the other's. Split them so
    // each gets its own material, and map each picture so its left edge is the front (+x side)
    // or its right edge is (-x side), with up the right way on both.
    const caps = geometry.groups[0];
    const sides = geometry.groups[1];
    const half = caps.count / 2;
    const pos = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv;
    const firstRight = normal.getX(caps.start) > 0;
    geometry.clearGroups();
    geometry.addGroup(caps.start, half, firstRight ? 0 : 1);
    geometry.addGroup(caps.start + half, half, firstRight ? 1 : 0);
    geometry.addGroup(sides.start, sides.count, 2);
    for (let i = caps.start; i < caps.start + caps.count; i++) {
        const z = pos.getZ(i);
        const u = normal.getX(i) > 0 ? (f - z) / LABEL_D : (z - b) / LABEL_D;
        uv.setXY(i, u, pos.getY(i) / h);
    }
    uv.needsUpdate = true;
    labelGeometry = geometry;
    return geometry;
}

function makeLabelDivider(label) {
    const board = new THREE.Mesh(labelBoardGeometry(), [labelMaterial(label, true), labelMaterial(label, false), labelEdge]);
    board.castShadow = true;
    board.receiveShadow = true;
    return board;
}

// Put divider `thing` on shelf `row` at `splitX` (on the shelf, where `left`s are counted). If
// that's in the middle of a row of CDs, the pile splits there. Everything on that shelf from
// splitX on slides right to make room for it.
function slotDivider(thing, row, splitX) {
    // Everything keeps where it is now, so only what's past the divider moves
    for (const p of piles) p.pile.x = p.left - shelfMin;
    for (const t of things) if (t.thing !== thing) t.thing.x = t.left - shelfMin;
    const shelf = layout.shelves[row];
    for (const info of piles) {
        if (info.row !== row || !ROW_STYLES.includes(info.pile.style)) continue;
        if (splitX <= info.left + 0.01 || splitX >= info.left + info.width - 0.01) continue;
        const k = info.parts.findIndex(function (c) {
            return c.restX - c.size.w / 2 >= splitX - 0.01;
        });
        if (k <= 0) continue;
        const keys = info.pile.records;
        // The CDs after the divider become a pile of their own; a leaning pile keeps its lean
        // there, and the CDs before it stand up straight
        const rest = { style: info.pile.style, records: keys.slice(k), x: splitX - shelfMin };
        info.pile.records = keys.slice(0, k);
        if (info.pile.style === "leaning") info.pile.style = "upright";
        shelf.piles.splice(shelf.piles.indexOf(info.pile) + 1, 0, rest);
        break;
    }
    const shift = LABEL_T + SLOT_GAP * 2;
    for (const pile of shelf.piles) {
        if (pile.x + shelfMin >= splitX - 0.01) pile.x += shift;
    }
    for (const other of layout.things) {
        if (other === thing || other.shelf !== row || typeof other.x !== "number") continue;
        if (other.x + shelfMin >= splitX - 0.01) other.x += shift;
    }
    thing.shelf = row;
    thing.x = splitX + SLOT_GAP - shelfMin;
    sortPiles(shelf);
}

// Where a divider dropped with its middle at `mid` goes, as a spot for slotDivider. Among a
// row of CDs: between the two cases it's nearest. Near a pile (within DIVIDER_SNAP): snug
// against whichever end of it is nearest. Otherwise null, and it stays where it was dropped.
const DIVIDER_SNAP = 6; // cm
function splitAt(row, mid) {
    let best = null;
    let bestGap = DIVIDER_SNAP;
    for (const info of piles) {
        if (info.row !== row) continue;
        const left = info.left, right = info.left + info.width;
        if (mid > left && mid < right && ROW_STYLES.includes(info.pile.style)) {
            // The gap between two CDs (or an end of the pile) nearest where it was dropped
            let spot = right;
            for (const c of info.parts) {
                const edge = c === info.parts[0] ? left : c.restX - c.size.w / 2;
                if (Math.abs(mid - edge) < Math.abs(mid - spot)) spot = edge;
            }
            return spot;
        }
        if (Math.abs(mid - left) < bestGap) {
            bestGap = Math.abs(mid - left);
            best = left;
        }
        if (Math.abs(mid - right) < bestGap) {
            bestGap = Math.abs(mid - right);
            best = right;
        }
    }
    return best;
}

// shelf.js: a new divider with CDs picked goes just before the first of them, the leftmost on
// the highest shelf
window.slotDividerBeforePicked = function (thing) {
    let first = null;
    for (const c of cases) {
        if (!c || !picked.includes(c.index)) continue;
        if (!first || c.pile.row < first.pile.row || (c.pile.row === first.pile.row && c.restX < first.restX)) first = c;
    }
    if (!first) return;
    slotDivider(thing, first.pile.row, first.restX - first.size.w / 2);
    keepShelfLength();
    renderShelf([]); // shelf.js: saves and draws again
};

// ---------- Putting your records on the shelf ----------
//
// shelf.js keeps `layout`: shelves, top to bottom, each with piles of records, left to right.
// A pile is "upright" (standing in a row), "leaning" (a row with the last one leaning on the
// rest), "stacked" (lying flat, one on top of the other) or "racked" (in a wire rack, tipped back).

const PILE_GAP = 2.5;           // space between piles on a shelf
const SPARE_ROOM = 1;           // the shelf is this many times as long as what's on it (plus its ends)
const SHELF_END = 4;            // cm: space between each end of the shelf and the first (or last) thing on it
const BASE_LENGTH = 60;         // cm: a shelf that fits itself to what's on it is never shorter than this,
                                // so a new or nearly empty one still looks like a real shelf with room to fill
const LEAN = 0.3;               // how far a leaning case tips over (radians, about 17°)
const THING_GAP = 0.5;          // space between the CDs and a thing next to them
const STACK_GAP = 0.02;
const FLAT_STYLES = ["stacked", "fanned"]; // piles whose cases lie flat, so a gadget can sit on top

// Can this thing rest on top of a stack of CDs or a magazine pile? The 3D models can
// (discman, digicam, headphones, toy cars...); magazines, books, Polaroids and the rest can't.
function canPerch(thing) {
    return Boolean(modelFile(thing)); // shelf.js
}         // a hair between stacked cases, so they don't flicker into each other

// Each case sits in a "holder" that the animation moves around (lift, pull, drop). Inside it,
// the case itself is turned and placed for its pile's style.
// Every case on the shelf, by its position in shelfItems(), with how far it's lifted,
// pulled out and still to drop.
let cases = [];
let things = []; // every thing on the shelf, with how far it's lifted and pulled out
let shelves = [];  // the planks, top to bottom, so the chosen one can be lit up while editing
let piles = [];    // every pile drawn: its shelf, where it starts, how wide, and its cases (for moving it)
let shelfLength = 0;
let shelfMin = 0, shelfMax = 0; // how far along the shelf piles and things can go (firstX, lastX)
let shelfRows = 0;
let shelfFrame = "wall"; // the kind of frame last drawn, so a new kind re-aims the camera
let frameBox = null;     // what the frame fills, for aiming the camera
let tallest = CASE_H;

// How far a case or thing that was drawn at `old` is from its new resting spot, so it can start
// where it was on screen and slide the rest of the way (after a split, a restyle, or anything
// that pushes it along). Its lift is kept separately, so that's left out.
function slideFrom(old, x, y) {
    if (reduceMotion) return { x: 0, y: 0 };
    return { x: old.group.position.x - x, y: old.group.position.y - (old.lift || 0) - (old.drop || 0) - y };
}
const SLIDE_EASE = 0.14; // how much of the way it slides each frame

// ---------- Changing a pile's style smoothly ----------

// When a pile changes style (R), each case turns and moves from how it lay to how it lies now,
// rising a little on the way so it doesn't cut through its neighbours. They go one after another.
const STYLE_TIME = 0.28;  // seconds for one case (and a rack) to get there
const STYLE_STAGGER = 0.015; // seconds between one case starting and the next
const STYLE_ARC = 1.2;    // cm a case rises at the middle of its move
const RACK_SLIDE = 9;     // cm out in front of the shelf a rack slides in from, and out to

function easeInOut(t) {
    t = Math.max(0, Math.min(1, t));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const morphM = new THREE.Matrix4(), morphInv = new THREE.Matrix4();

// Where `part` is relative to `holder`, as { p, q, s }
function poseIn(holder, part) {
    holder.updateMatrixWorld(true);
    morphInv.copy(holder.matrixWorld).invert();
    morphM.multiplyMatrices(morphInv, part.matrixWorld);
    const pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
    morphM.decompose(pose.p, pose.q, pose.s);
    return pose;
}

// Start case `c` (just put in `holder`) moving from where it lay in its old holder, if that
// was any different. k is its place in its pile, for the stagger.
function startMorph(old, holder, c, k) {
    if (reduceMotion || !old.c) return null;
    // Still on its way from before? Start from where it is now
    const from = poseIn(old.group, old.c);
    const to = poseIn(holder, c);
    if (from.p.distanceTo(to.p) < 0.05 && Math.abs(from.q.dot(to.q)) > 0.9995) return null;
    // Where its parent (the holder, or a pivot in it) is relative to the holder, to turn a pose in
    // the holder back into c's own position and rotation
    morphInv.copy(holder.matrixWorld).invert();
    const parentInv = new THREE.Matrix4().multiplyMatrices(morphInv, c.parent.matrixWorld).invert();
    return {
        from: from, to: to, parentInv: parentInv,
        rest: { p: c.position.clone(), q: c.quaternion.clone(), s: c.scale.clone() },
        start: performance.now() + Math.min(k * STYLE_STAGGER, 0.15) * 1000,
    };
}

const stepP = new THREE.Vector3(), stepQ = new THREE.Quaternion(), stepS = new THREE.Vector3();
function stepMorph(entry, now) {
    const m = entry.morph, c = entry.c;
    const t = (now - m.start) / (STYLE_TIME * 1000);
    if (t >= 1) {
        c.position.copy(m.rest.p);
        c.quaternion.copy(m.rest.q);
        c.scale.copy(m.rest.s);
        entry.morph = null;
        return;
    }
    const e = easeInOut(t);
    stepP.lerpVectors(m.from.p, m.to.p, e);
    stepP.y += Math.sin(Math.PI * e) * STYLE_ARC;
    stepQ.slerpQuaternions(m.from.q, m.to.q, e);
    stepS.lerpVectors(m.from.s, m.to.s, e);
    morphM.compose(stepP, stepQ, stepS).premultiply(m.parentInv);
    morphM.decompose(c.position, c.quaternion, c.scale);
}

// Racks sliding out, after their pile left them: { rack, start, from }
let leavingRacks = [];

// How far out in front a rack sliding in is right now (0 once it's in)
function rackOffset(info) {
    if (!info.rackSlide) return info.rack ? info.rack.position.z : 0;
    return RACK_SLIDE * (1 - easeInOut((performance.now() - info.rackSlide.start) / (STYLE_TIME * 1000)));
}

// A rack fades by itself: give it its own copy of the metal while it does
function fadeable(rack) {
    rack.traverse(function (part) {
        if (part.isMesh && part.material === rackMetal) {
            part.material = rackMetal.clone();
            part.material.transparent = true;
        }
    });
}
function setFade(rack, opacity) {
    rack.traverse(function (part) {
        if (part.isMesh && part.material !== rackMetal) {
            part.material.opacity = opacity;
            part.material.depthWrite = opacity > 0.99;
        }
    });
}
function unfade(rack) {
    rack.traverse(function (part) {
        if (part.isMesh && part.material !== rackMetal) {
            part.material.dispose();
            part.material = rackMetal;
        }
    });
}

// A "racked" pile stands in a black wire rack, tipped back so the spines look up at you a
// little. The rack is built to fit the pile (makeRack): a frame at each end and one about every
// RACK_BAY cases, joined by rails, so it grows and shrinks with what's in it.
const RACK_TILT = 0.28;  // how far back the cases tip (radians, about 16°)
const RACK_BED = 0.9;    // how high the bed the cases stand on is, at the back
const RACK_WIRE = 0.18;  // the wire's radius
const RACK_END = 0.8;    // from each end of the rack to the first (or last) case
const RACK_BAY = 10;     // about this many cases between one frame and the next
const RACK_BACK = 7;     // how far up the backs of the cases the back rail reaches
const RACK_LIP = 1;      // how far the front lip rises in front of the spines
const RACK_SIDE = 6;     // how far up the sides of the end cases the mesh panels at the ends reach
const MESH_WIRE = 0.08;  // the mesh panels' thinner wire

const rackMetal = new THREE.MeshStandardMaterial({ color: 0x161616, metalness: 0.5, roughness: 0.45 });
const rodGeometry = new THREE.CylinderGeometry(RACK_WIRE, RACK_WIRE, 1, 10); // 1 cm, stretched to fit
const meshRodGeometry = new THREE.CylinderGeometry(MESH_WIRE, MESH_WIRE, 1, 6);
const jointGeometry = new THREE.SphereGeometry(RACK_WIRE, 10, 8);
const UP = new THREE.Vector3(0, 1, 0);

// A rack `width` wide, with its left end at x = 0 and the shelf top at y = 0. The cases' backs
// rest against `backZ` (see the racked pile in drawShelf3d). Its wires only touch the outsides of
// the cases, so a frame can go anywhere along it. Clicks go through it to the cases.
function makeRack(width, count, backZ) {
    const rack = new THREE.Group();
    const a = RACK_TILT, w = RACK_WIRE;
    const zb = backZ + CASE_H * Math.sin(a); // the cases' bottom back edge
    // Points beside a case, as [y, z]: up its back (u), forward along its bottom (v), and out
    // from its back (nb) and from its bottom (nd), so the wire sits just outside the case
    const u = [Math.cos(a), -Math.sin(a)], v = [Math.sin(a), Math.cos(a)];
    const nb = [-Math.sin(a), -Math.cos(a)], nd = [-Math.cos(a), Math.sin(a)];
    function at(up, along, outBack, outBottom) {
        return [
            RACK_BED + up * u[0] + along * v[0] + outBack * nb[0] + outBottom * nd[0],
            zb + up * u[1] + along * v[1] + outBack * nb[1] + outBottom * nd[1],
        ];
    }
    const corner = at(0, 0, w, w);
    const backTop = at(RACK_BACK, 0, w, 0);
    const bedMid = at(0, CASE_D * 0.45, 0, w);
    // The bed runs to just past the spines, where a little lip stands up in front of them (parallel
    // to the spines, so it never goes into a case) to stop them sliding off
    const front = CASE_D + w + 0.05;
    const bedFront = at(0, front, 0, w);
    const lipTop = at(RACK_LIP, front, 0, w);
    const footFront = [w, bedFront[1]];
    const footBack = [w, backTop[1]];
    // Each frame: a loop along the floor, up the front, back along the bed and up behind the cases
    const loop = [footBack, footFront, bedFront, lipTop, bedFront, corner, backTop, footBack];

    function rod(from, to, thin) {
        const a3 = new THREE.Vector3(from[0], from[1], from[2]);
        const b3 = new THREE.Vector3(to[0], to[1], to[2]);
        const m = new THREE.Mesh(thin ? meshRodGeometry : rodGeometry, rackMetal);
        m.position.copy(a3).add(b3).multiplyScalar(0.5);
        m.scale.y = a3.distanceTo(b3);
        m.quaternion.setFromUnitVectors(UP, b3.sub(a3).normalize());
        add(m);
    }
    function joint(x, p) {
        const m = new THREE.Mesh(jointGeometry, rackMetal);
        m.position.set(x, p[0], p[1]);
        add(m);
    }
    function add(m) {
        m.castShadow = m.receiveShadow = true;
        m.raycast = function () {};
        rack.add(m);
    }

    const bays = Math.max(1, Math.round(count / RACK_BAY));
    for (let i = 0; i <= bays; i++) {
        const x = w + (width - w * 2) * i / bays;
        for (let k = 0; k < loop.length - 1; k++) {
            rod([x, loop[k][0], loop[k][1]], [x, loop[k + 1][0], loop[k + 1][1]]);
            joint(x, loop[k]);
        }
    }
    // Rails from one end to the other
    for (const p of [footBack, footFront, lipTop, bedMid, corner, backTop]) {
        rod([w, p[0], p[1]], [width - w, p[0], p[1]]);
    }
    // A wire mesh panel at each end, beside the end cases (lying the way they're tipped), so
    // they can't fall out sideways: rows running front to back, and columns running up
    for (const x of [w, width - w]) {
        for (let up = RACK_SIDE / 4; up <= RACK_SIDE + 0.01; up += RACK_SIDE / 4) {
            const from = at(up, 0, w, 0), to = at(up, front, 0, 0);
            rod([x, from[0], from[1]], [x, to[0], to[1]], true);
        }
        for (let k = 1; k <= 4; k++) {
            const along = front * k / 4;
            const from = at(0, along, 0, w), to = at(RACK_SIDE, along, 0, 0);
            rod([x, from[0], from[1]], [x, to[0], to[1]], true);
        }
    }
    return rack;
}

// How tall a racked case stands: its front top corner, tipped back
const RACKED_H = RACK_BED + CASE_D * Math.sin(RACK_TILT) + CASE_H * Math.cos(RACK_TILT);

// The new poses: a slanted row (all tipped over together), face out (covers toward you,
// each one in front of and a bit right of the one before) and a fan (a stack, each case
// turned a little further round than the one below)
const SLANT = 0.26;      // how far a slanted row tips over (radians, about 15°)
const FACE_LEAN = 0.12;  // how far back a face-out case leans, toward the wall
const FACE_SHOW = 0.42;  // how much of each face-out cover the next one leaves showing
const FAN_TURN = 0.16;   // how far round each case in a fan turns from the one below
const FAN_SPREAD = 1;    // ...but a whole fan turns no further than this, end to end
const FRONT_Z = SHELF_D / 2 - 1.2; // as far forward as anything stands (clear of a glass door)
const BACK_Z = -SHELF_D / 2 + LIP_D + 0.4; // everything is pushed back against the lip

// The styles that are a row of cases standing side by side, which a divider can split
// and which a run taken out of the middle leaves in pieces
const ROW_STYLES = ["upright", "leaning", "racked"];

// How big a case is: a CD's jewel case, or a game's case (games.js keys start "game|")
function caseSize(key) {
    return String(key).startsWith("game|")
        ? { w: GAME_W, h: GAME_H, d: GAME_D }
        : { w: CASE_W, h: CASE_H, d: CASE_D };
}

// A pile's shape: how wide it is along the shelf, how tall, and for each case (in `keys`
// order) a spot: where its holder goes (x, from the pile's left edge), whether it lies flat,
// and place(c, index), which turns and moves the case inside its holder and gives back what
// goes in the holder (the case, or something holding it). The holder stands at the shelf
// top, with the case's back against the lip (its depth from the back, see put in drawShelf3d).
function pileShape(style, keys) {
    const sizes = keys.map(caseSize);
    const n = sizes.length;
    const spots = [];
    let width = 0, height = 0;
    const most = function (f) {
        return sizes.reduce(function (m, s) { return Math.max(m, f(s)); }, 0);
    };

    if (style === "stacked") {
        // Lying flat, cover up, spine still facing you: turn the case a quarter turn
        // so its thickness points up, then lift each one onto the one below
        width = most(function (s) { return s.h; });
        let y = 0;
        sizes.forEach(function (s) {
            const bottom = y;
            spots.push({ x: width / 2, flat: true, place: function (c, index) {
                c.rotation.z = Math.PI / 2;
                c.rotation.y = wobble(index + 1) * 0.12;
                c.position.set(s.h / 2 + wobble(index + 7) * 0.6, bottom + s.w / 2, 0);
                return c;
            } });
            y += s.w + STACK_GAP;
        });
        height = y;
    } else if (style === "fanned") {
        // A stack turned into a fan: each case lies on the one below, turned a little further
        // round its middle, so the spines splay out like a hand of cards
        const turn = n > 1 ? Math.min(FAN_TURN, FAN_SPREAD / (n - 1)) : 0;
        const angles = sizes.map(function (s, k) { return (k - (n - 1) / 2) * turn; });
        let half = 0, deep = 0; // the widest it reaches either side, and front to back
        sizes.forEach(function (s, k) {
            const a = Math.abs(angles[k]);
            half = Math.max(half, s.h / 2 * Math.cos(a) + s.d / 2 * Math.sin(a));
            deep = Math.max(deep, s.h / 2 * Math.sin(a) + s.d / 2 * Math.cos(a));
        });
        width = half * 2;
        let y = 0;
        sizes.forEach(function (s, k) {
            const bottom = y;
            spots.push({ x: width / 2, flat: true, place: function (c, index) {
                const pivot = new THREE.Group();
                pivot.position.z = deep - s.d / 2; // the fan's middle, clear of the lip
                pivot.rotation.y = angles[k] + wobble(index + 3) * 0.05;
                c.rotation.z = Math.PI / 2;
                c.position.set(s.h / 2, bottom + s.w / 2, 0);
                pivot.add(c);
                return pivot;
            } });
            y += s.w + STACK_GAP;
        });
        height = y;
    } else if (style === "slanted") {
        // The whole row tipped over together, like books that have slumped: each case stands
        // on its bottom-left edge, tipped toward the left, resting on the one before.
        // Tipped by SLANT, a case of thickness w moves the next one's foot w / cos(SLANT) along.
        const feet = [];
        let foot = 0, left = Infinity, right = -Infinity;
        sizes.forEach(function (s) {
            feet.push(foot);
            left = Math.min(left, foot - s.h * Math.sin(SLANT)); // its top-left corner
            right = Math.max(right, foot + s.w * Math.cos(SLANT)); // its bottom-right corner
            foot += s.w / Math.cos(SLANT);
        });
        width = right - left;
        sizes.forEach(function (s, k) {
            spots.push({ x: feet[k] - left, flat: false, place: function (c) {
                const pivot = new THREE.Group();
                pivot.rotation.z = SLANT; // tip the top to the left
                c.position.x = s.w / 2;
                pivot.add(c);
                return pivot;
            } });
        });
        height = most(function (s) { return s.h * Math.cos(SLANT) + s.w * Math.sin(SLANT); });
    } else if (style === "display") {
        // Face out: turned so the front cover faces you, leaning back a little. Each one stands
        // in front of the one before and a bit to its right, leaving FACE_SHOW of it showing.
        let x = 0;
        const lefts = [];
        sizes.forEach(function (s) {
            lefts.push(x);
            width = Math.max(width, x + s.d);
            x += s.d * FACE_SHOW;
        });
        // Each a case's thickness in front of the last, squeezed up if that runs off the front
        const first = BACK_Z + 0.15 + most(function (s) { return s.w / 2 + s.h * Math.sin(FACE_LEAN); });
        const room = FRONT_Z - most(function (s) { return s.w / 2; }) - first;
        const step = n > 1 ? Math.min(most(function (s) { return s.w; }) + 0.15, room / (n - 1)) : 0;
        sizes.forEach(function (s, k) {
            spots.push({ x: lefts[k] + s.d / 2, flat: false, place: function (c) {
                const pivot = new THREE.Group();
                pivot.position.z = first + k * step - (BACK_Z + s.d / 2); // the holder sits at BACK_Z + d / 2
                pivot.rotation.x = -FACE_LEAN; // the top tips back, toward the wall
                c.rotation.y = -Math.PI / 2; // the cover (its right side) toward you
                pivot.add(c);
                return pivot;
            } });
        });
        height = most(function (s) { return s.h * Math.cos(FACE_LEAN); });
    } else if (style === "racked") {
        // In a wire rack, each case tipped back on its bottom back edge, so its back
        // rests on the rack's back rail and its bottom on the sloping bed
        let x = RACK_END;
        sizes.forEach(function (s) {
            spots.push({ x: x + s.w / 2, flat: false, place: function (c) {
                const pivot = new THREE.Group();
                pivot.position.set(0, RACK_BED, -s.d / 2 + s.h * Math.sin(RACK_TILT));
                pivot.rotation.x = -RACK_TILT; // the top tips back, toward the wall
                c.position.z = s.d / 2;
                pivot.add(c);
                return pivot;
            } });
            x += s.w + CASE_GAP;
        });
        width = x - CASE_GAP + RACK_END;
        height = most(function (s) { return RACK_BED + s.d * Math.sin(RACK_TILT) + s.h * Math.cos(RACK_TILT); });
    } else {
        // Standing in a row. In a leaning pile, the last one leans on the others.
        const leans = style === "leaning" && n > 1;
        let x = 0;
        sizes.forEach(function (s, k) {
            if (leans && k === n - 1) {
                // It stands on its bottom-left edge, tipped toward the row, with its
                // top-left corner resting on the side of the last upright one.
                // So: a pivot at that bottom edge, tipped over, with the case beside it.
                const foot = x - CASE_GAP + s.h * Math.sin(LEAN); // where the bottom edge sits
                spots.push({ x: foot, flat: false, place: function (c) {
                    const pivot = new THREE.Group();
                    pivot.rotation.z = LEAN; // tip the top toward the row (to the left)
                    c.position.x = s.w / 2;
                    pivot.add(c);
                    return pivot;
                } });
                width = x + s.h * Math.sin(LEAN) + s.w * Math.cos(LEAN);
            } else {
                spots.push({ x: x + s.w / 2, flat: false, place: function (c) { return c; } });
                x += s.w + CASE_GAP;
                width = x - CASE_GAP;
            }
        });
        height = most(function (s) { return s.h; });
    }
    return { width: width, height: height, spots: spots };
}

// How wide a pile of the cases in `keys` is along the shelf
function pileWidth(style, keys) {
    return pileShape(style, keys).width;
}

// Where each pile on shelf `row` starts (its left edge). A pile you've moved remembers its spot
// in pile.x, counted from `min`, and stays exactly there, even on top of another pile, but before
// `max`. The others (new CDs, and piles never moved) each go in the first open space from the
// left that's wide enough: clear of the dividers, of everything you've moved (piles and things),
// and of the piles placed before them.
function placePiles(piles, min, max, walls, row) {
    const taken = (walls || []).slice();
    const lefts = [];
    // Piles you've moved stay put, so they're in the way of the rest
    piles.forEach(function (pile, p) {
        if (typeof pile.x !== "number") return;
        const width = pileWidth(pile.style, pile.records);
        lefts[p] = Math.max(min, Math.min(min + pile.x, max - width));
        taken.push([lefts[p] - PILE_GAP, lefts[p] + width + PILE_GAP]);
    });
    // ...and so are the things you've moved
    for (const thing of layout.things) {
        if (thing.shelf !== row || typeof thing.x !== "number") continue;
        const width = kindOf(thing).size;
        const left = Math.max(min, Math.min(min + thing.x, max - width));
        taken.push([left - PILE_GAP, left + width + PILE_GAP]);
    }
    piles.forEach(function (pile, p) {
        if (typeof pile.x === "number") return;
        const width = pileWidth(pile.style, pile.records);
        lefts[p] = firstOpening(min, width, taken);
        taken.push([lefts[p] - PILE_GAP, lefts[p] + width + PILE_GAP]);
    });
    return lefts;
}
// The first place from `left` onwards where something `width` wide misses every span in `taken`
function firstOpening(left, width, taken) {
    let moved = true;
    while (moved) {
        moved = false;
        for (const span of taken) {
            if (left < span[1] - 0.001 && left + width > span[0] + 0.001) {
                left = span[1];
                moved = true;
            }
        }
    }
    return left;
}

// The bookcase's dividers on a shelf, as [left, right] spans that piles and things placed in
// a row skip over (ones you've moved stay where you put them)
function dividerWalls(row, length) {
    const shelf = layout.shelves[row];
    if (frameType() !== "cubby" || !shelf || !shelf.dividers) return [];
    return dividerXs(shelf.dividers, length).map(function (x) {
        return [x - DIVIDER_T / 2 - 0.4, x + DIVIDER_T / 2 + 0.4];
    });
}
// Move `left` right until something `width` wide starting there misses every wall
function pastWalls(left, width, walls) {
    for (const wall of walls || []) {
        if (left < wall[1] && left + width > wall[0]) left = wall[1];
    }
    return left;
}

// Where things you've moved sit on shelf `row`, as walls (with a THING_GAP either side) for
// pastWalls, so a thing that lines up after the CDs goes past them instead of into them.
// `origin` is where thing.x counts from. Added to `walls` and sorted left to right.
function movedThingWalls(row, origin, walls) {
    const out = (walls || []).slice();
    for (const thing of layout.things) {
        if (thing.shelf !== row || typeof thing.x !== "number") continue;
        const width = thingWidths.get(thing) || kindOf(thing).size;
        const left = origin + thing.x;
        out.push([left - THING_GAP, left + width + THING_GAP]);
    }
    return out.sort(function (a, b) { return a[0] - b[0]; });
}
function frameType() {
    return (layout.frame && layout.frame.type) || "wall";
}
function frameWood() {
    const id = layout.frame && layout.frame.wood;
    return WOODS.find(function (w) { return w.id === id; }) || WOODS[0]; // WOODS is in shelf.js
}

// A small, steady wobble for each case in a stack, so it looks put down by hand.
// The same case always gets the same wobble.
function wobble(n) {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x) - 0.5; // -0.5 to 0.5
}

// How much room shelf `row` takes up: its piles and things side by side, or wherever the ones
// you've moved (and the piles that go in the first open space) reach, if that's further
function rowNeeded(shelf, row) {
    let x = 0;
    for (const pile of shelf.piles) {
        x += pileWidth(pile.style, pile.records) + PILE_GAP;
    }
    for (const thing of layout.things) {
        if (thing.shelf !== row) continue;
        x += kindOf(thing).size + PILE_GAP;
    }
    // Piles that go in the first open space can end up past what you've moved, so make
    // room for wherever they land too (and for unmoved things, which go after the CDs)
    const lefts = placePiles(shelf.piles, 0, Infinity, [], row);
    let end = 0;
    shelf.piles.forEach(function (pile, p) {
        end = Math.max(end, lefts[p] + pileWidth(pile.style, pile.records) + PILE_GAP);
    });
    for (const thing of layout.things) {
        if (thing.shelf === row && typeof thing.x === "number") end = Math.max(end, thing.x + kindOf(thing).size + PILE_GAP);
    }
    for (const thing of layout.things) {
        if (thing.shelf === row && typeof thing.x !== "number") end += kindOf(thing).size + PILE_GAP;
    }
    return Math.max(x, end);
}

// The shelf grows with your fullest shelf: just long enough for everything on it side by
// side. Anything moved past the end is kept on the shelf (see placePiles and the things).
// `bare`: without the BASE_LENGTH minimum, just what everything needs.
function neededLength(bare) {
    let fullest = 0;
    layout.shelves.forEach(function (shelf, row) {
        fullest = Math.max(fullest, rowNeeded(shelf, row));
    });
    let length = Math.max(bare ? 0 : BASE_LENGTH, fullest * SPARE_ROOM + 8);
    // In a bookcase, nothing (unmoved) stands across a divider, so space beside them goes
    // to waste: grow until everything fits in the compartments
    layout.shelves.forEach(function (shelf, row) {
        if (frameType() !== "cubby" || !shelf.dividers) return;
        while (length < 2000 && !fitsBetweenDividers(row, length)) length += 2;
    });
    return length;
}

// Which shelf new CDs (`pile`, not on any shelf yet) go on: the top one if they fit there
// without the shelves getting longer, or else the first one below with room. If none has
// room, the top one, which then grows (see drawShelf3d).
function shelfForNew(pile) {
    for (let row = 0; row < layout.shelves.length; row++) {
        const shelf = layout.shelves[row];
        shelf.piles.push(pile); // try it there
        const fits = rowHasRoom(row);
        shelf.piles.pop();
        if (fits) return row;
    }
    return 0;
}
window.shelfForNew = shelfForNew; // for shelf.js's tidyLayout

// The same for a new thing (a book you've bought): the top shelf, or the first one below with room
window.shelfForNewThing = function (thing) {
    layout.things.push(thing);
    let found = 0;
    for (let row = 0; row < layout.shelves.length; row++) {
        thing.shelf = row; // try it there
        if (rowHasRoom(row)) {
            found = row;
            break;
        }
    }
    layout.things.pop();
    return found;
};

// shelf.js: a thing you add goes on shelf `start` if there's room for it there, or else on the
// next shelf down that has room (round to the top if need be). No room anywhere: `start`.
window.shelfWithRoomFrom = function (thing, start) {
    const n = layout.shelves.length;
    let found = start;
    for (let i = 0; i < n; i++) {
        const row = (start + i) % n;
        thing.shelf = row; // try it there
        if (rowHasRoom(row)) {
            found = row;
            break;
        }
    }
    thing.shelf = found;
    return found;
};

// Does everything on shelf `row` fit without the shelves getting longer? A shelf you've set the
// width of is measured the way Fit measures (rowTight), so a shelf Fit made exactly full counts
// as full, not over. One that fits itself to what's on it is measured the way it sizes itself.
function rowHasRoom(row) {
    const sized = typeof layout.width === "number";
    const length = sized ? layout.width : neededLength();
    if (frameType() === "cubby") {
        const shelf = layout.shelves[row];
        return rowNeeded(shelf, row) * SPARE_ROOM + 8 <= length + 0.001 && (!shelf.dividers || fitsBetweenDividers(row, length));
    }
    if (sized) return rowTight(row) <= length + 0.001;
    return rowNeeded(layout.shelves[row], row) * SPARE_ROOM + 8 <= length + 0.001;
}

// How wide each thing really is, as last measured on the shelf (kindOf(thing).size is a guess)
const thingWidths = new WeakMap();

// The Fit button's length: from the shelf's left end, past the right side of whatever reaches
// furthest right, with the same space (SHELF_END) after it as before the first pile.
// No BASE_LENGTH here: Fit means just long enough. Counted as if the shelf were endless, so
// nothing is held back by the shelf's current (maybe too short) length.
function tightLength() {
    if (frameType() === "cubby") return neededLength(); // dividers move with the length
    let longest = 0;
    layout.shelves.forEach(function (shelf, row) {
        longest = Math.max(longest, rowTight(row));
    });
    return longest;
}

// How long shelf `row` alone has to be, measured the way tightLength measures
function rowTight(row) {
    const shelf = layout.shelves[row];
    let furthest = 0;
    const lefts = placePiles(shelf.piles, 0, Infinity, [], row);
    let end = null; // where the CDs end, as the unmoved things line up after them
    shelf.piles.forEach(function (pile, p) {
        const right = lefts[p] + pileWidth(pile.style, pile.records);
        end = end === null ? right : Math.max(end, right);
    });
    if (end !== null) furthest = Math.max(furthest, end);
    for (const thing of layout.things) {
        if (thing.shelf !== row) continue;
        const width = thingWidths.get(thing) || kindOf(thing).size;
        let left;
        if (typeof thing.x === "number") {
            left = Math.max(0, thing.x);
        } else {
            left = pastWalls(end === null ? 0 : end + THING_GAP, width, movedThingWalls(row, 0));
            end = left + width;
        }
        furthest = Math.max(furthest, left + width);
    }
    return furthest + SHELF_END * 2;
}

// Would shelf `row`'s piles and things, placed in a row, fit on a shelf `length` long?
function fitsBetweenDividers(row, length) {
    const walls = dividerWalls(row, length);
    const lastX = length / 2 - 4;
    let x = -length / 2 + 4;
    for (const pile of layout.shelves[row].piles) {
        const width = pileWidth(pile.style, pile.records);
        x = pastWalls(x, width, walls) + width + PILE_GAP;
    }
    for (const thing of layout.things) {
        if (thing.shelf !== row) continue;
        x = pastWalls(x, kindOf(thing).size, walls) + kindOf(thing).size + PILE_GAP;
    }
    return x - PILE_GAP <= lastX;
}

// ---------- Sliding glass doors ----------
// A shelf can have a door of reeded (ribbed) glass: shelf.door in the layout is "left" or
// "right", the half of the shelf it covers. It runs in a thin track along the front edge, and
// clicking it slides it across to the other half. What's behind it shows through blurred and
// rippled by the ribs. While you're editing it goes faint and lets clicks through, so what's
// behind it can still be picked.

const DOOR_THICK = 0.5;   // how thick the glass is
const DOOR_TRACK = 0.45;  // how tall the track is, top and bottom
const DOOR_RIB = 0.8;     // cm from one rib to the next
const DOOR_EASE = 0.1;    // how much of the way it slides each frame
// How far the shelf above reaches down, for each kind of frame, so the door stops under it
const DOOR_HEADROOM = { wall: SHELF_H, cubby: 1.8, mesh: 1.8, rack: 4.4 };

// How far forward the door runs. Usually just inside the shelf's front edge; on a bookcase,
// on the front of the frame instead, so it slides past the dividers rather than through them.
function doorZ() {
    if (frameType() === "cubby") return SHELF_D / 2 + DOOR_THICK / 2 + 0.35;
    return SHELF_D / 2 - 0.4 - DOOR_THICK / 2;
}

// The ribs, as a normal map: each rib is a little half-cylinder, so its surface turns from
// facing left, to facing you, to facing right, then the next rib starts
function ribNormals() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 4;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(c.width, c.height);
    for (let x = 0; x < c.width; x++) {
        const a = ((x + 0.5) / c.width - 0.5) * Math.PI;
        for (let y = 0; y < c.height; y++) {
            const i = (y * c.width + x) * 4;
            img.data[i] = (Math.sin(a) * 0.5 + 0.5) * 255;
            img.data[i + 1] = 128;
            img.data[i + 2] = (Math.cos(a) * 0.5 + 0.5) * 255;
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

// Real glass: light passes through it (transmission), blurred a little (roughness) and bent
// by the ribs (the normal map)
const reededGlass = new THREE.MeshPhysicalMaterial({
    color: 0xf3f6f5,
    transmission: 1,
    roughness: 0.2,
    thickness: 0.8,
    ior: 1.5,
    normalMap: ribNormals(),
    normalScale: new THREE.Vector2(1.4, 1.4),
    clearcoat: 0.6,
    clearcoatRoughness: 0.1,
});
// While editing: barely there, and see-through to clicks (isClear skips transparent things)
const faintGlass = new THREE.MeshStandardMaterial({
    color: 0xdfe6e4, roughness: 0.1, transparent: true, opacity: 0.18, depthWrite: false,
});
const doorMetal = new THREE.MeshStandardMaterial({ color: 0xb4b7ba, metalness: 0.8, roughness: 0.35 });

let doors = []; // each door drawn: its shelf, its sliding panel, and where it is and is going

function doorSize(length) {
    const headroom = DOOR_HEADROOM[frameType()] || SHELF_H;
    return { w: length / 2, h: ROW_GAP - headroom - DOOR_TRACK * 2 - 0.3 };
}

// Where the middle of the door is when it covers that half of the shelf
function doorX(side, length) {
    const w = doorSize(length).w;
    return side === "left" ? -length / 2 + w / 2 : length / 2 - w / 2;
}

// The tracks along the shelf's front and the glass panel in them, for shelf `row`
function makeDoor(row, length) {
    const size = doorSize(length);
    const DOOR_Z = doorZ();
    const group = new THREE.Group();
    group.position.y = -row * ROW_GAP;

    // A track below and above, the length of the shelf. Clicks go through them.
    for (const y of [DOOR_TRACK / 2, DOOR_TRACK * 1.5 + size.h]) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(length, DOOR_TRACK, DOOR_THICK + 0.5), doorMetal);
        track.position.set(0, y, DOOR_Z);
        track.castShadow = true;
        track.raycast = function () {};
        group.add(track);
    }

    // The panel: the glass, with a thin metal edge down each side to hold it by
    const panel = new THREE.Group();
    panel.userData.door = row; // so a click on it knows which door
    reededGlass.normalMap.repeat.set(size.w / DOOR_RIB, 1);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(size.w, size.h, DOOR_THICK), reededGlass);
    glass.position.set(0, DOOR_TRACK + size.h / 2, DOOR_Z);
    panel.add(glass);
    for (const s of [-1, 1]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.35, size.h, DOOR_THICK + 0.1), doorMetal);
        edge.position.set(s * (size.w / 2 - 0.175), DOOR_TRACK + size.h / 2, DOOR_Z);
        edge.castShadow = true;
        panel.add(edge);
    }
    group.add(panel);
    return { group: group, panel: panel, glass: glass, height: DOOR_TRACK * 2 + size.h };
}

// Slide shelf `row`'s door across to the other half (a click on it does this), and remember it
function slideDoor(row) {
    const shelf = layout.shelves[row];
    if (!shelf || !shelf.door) return;
    shelf.door = shelf.door === "left" ? "right" : "left";
    saveLayout(); // shelf.js
    if (window.showPicked) showPicked(); // the edit menu's door buttons
    for (const d of doors) {
        if (d.row === row) d.goal = doorX(shelf.door, d.length);
    }
}

let keepView = false; // set by drop(): the shelf may grow, but the camera stays where it is
let shelfFrameModel;
const replay = createReplay(function () {
    setChoosingCD(false);
    hovered = hoveredThing = null;
    hideTip();
    return buildReplay(shelfFrameModel, piles, things, {
        drop: DROP, stagger: DROP_EACH, dropDecay: DROP_DECAY, slideEase: SLIDE_EASE,
        rowSpace: ROW_GAP - SHELF_H, hasTop: frameType() === "cubby", reduced: reduceMotion,
    });
}, frameView);

function drawShelf3d(items, justBought) {
    replay.finish();
    fitCanvas();
    world.clear();
    const before = cases; // so a case that's still there keeps how far it's lifted and pulled out
    const thingsBefore = things; // ...and so it and things can slide from where they were
    const pilesBefore = piles; // ...and so a rack can slide in or out when a pile changes style
    cases = [];
    things = [];
    shelves = [];
    piles = [];

    // Which record each key stands for
    const byKey = {};
    for (let i = 0; i < items.length; i++) byKey[recordKey(items[i])] = i;

    const rows = layout.shelves.length;
    // You can set it in the edit menu (layout.width), even shorter than what's on it
    const needed = neededLength();
    // New CDs never land off the end: a shelf you've set the width of grows to fit them
    // (only as far as they need: not up to BASE_LENGTH, which is for shelves you haven't sized).
    // Only the shelves they landed on count, so a full shelf above doesn't make it grow when
    // they went on one below with room.
    let bare = 0;
    if (justBought.length && typeof layout.width === "number") {
        if (frameType() === "cubby") {
            bare = neededLength(true);
        } else {
            const newKeys = justBought.map(recordKey);
            layout.shelves.forEach(function (shelf, row) {
                const got = shelf.piles.some(function (pile) {
                    return pile.records.some(function (k) {
                        return newKeys.includes(k);
                    });
                });
                if (got) bare = Math.max(bare, rowTight(row));
            });
        }
    }
    if (bare > layout.width) {
        layout.width = Math.ceil(bare / WIDTH_STEP) * WIDTH_STEP;
        saveLayout(); // shelf.js
    }
    const length = typeof layout.width === "number" ? layout.width : needed;
    window.shelfSize = { length: length, needed: needed, tight: tightLength }; // so shelf.js can show and step the width
    const firstX = -length / 2 + SHELF_END; // where the first pile starts
    const lastX = length / 2 - SHELF_END;   // piles and things you move stay between firstX and this
    shelfMin = firstX;
    shelfMax = lastX;
    const backZ = BACK_Z;
    const restZ = backZ + CASE_D / 2; // where things stand front to back (a case works out its own)

    let newOnes = 0;
    tallest = CASE_H;
    const rowEnds = []; // where the CDs on each shelf end

    // Put a case on the shelf. `place(c)` turns and moves the case inside its holder, and
    // gives back what goes in the holder: the case, or something holding it.
    function put(pileInfo, index, shelfY, x, flat, place) {
        const record = items[index];
        const size = caseSize(recordKey(record));
        const restZ = backZ + size.d / 2; // its back against the lip
        const holder = new THREE.Group();
        const c = makeCase(record);
        c.userData.index = index; // so a click on any part knows which one it is
        holder.add(place(c));
        holder.position.set(x, shelfY, restZ);
        world.add(holder);
        // Where it sits at rest, for picking it out by its spine on screen (nearestCase)
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(holder);

        // New ones appear up in the air and fall into place one after another.
        let drop = 0, dropAt = 0;
        if (justBought.includes(record) && !reduceMotion) {
            drop = DROP;
            dropAt = performance.now() + DROP_WAIT + newOnes * DROP_EACH;
            holder.visible = false;
            newOnes++;
        }
        const old = before[index] && recordKey(before[index].record) === recordKey(record) ? before[index] : null;
        // Drawn again while still falling (a model finished loading, say): keep falling
        if (old && old.drop > 0.01 && !drop) {
            drop = old.drop;
            dropAt = old.dropAt;
            holder.visible = performance.now() >= dropAt;
        }
        // Was it somewhere else? Then it starts there and slides over (see slideFrom)
        const slide = old && !drop ? slideFrom(old, x, shelfY) : { x: 0, y: 0 };
        // Its pile changed shape (upright to stacked, say)? Then it turns and moves from how it
        // lay before, the cases one after another, left to right
        const morph = old && !drop ? startMorph(old, holder, c, pileInfo.parts.length) : null;
        cases[index] = {
            group: holder, c: c, index: index, record: record, size: size, pile: pileInfo, flat: flat,
            restX: x, restY: shelfY, restZ: restZ, box: box,
            lift: old ? old.lift : 0, pull: old ? old.pull : 0, drop: drop, dropAt: dropAt,
            slideX: slide.x, slideY: slide.y, morph: morph,
        };
        pileInfo.parts.push(cases[index]);
    }

    // The frame: planks, posts, sides, dividers (frames.js), in the kind and wood you chose
    const walls = layout.shelves.map(function (shelf, row) {
        return dividerWalls(row, length);
    });
    const frame = makeFrame({
        type: frameType(),
        woodColor: frameWood().color, painted: !!frameWood().painted,
        length: length, rows: rows, rowGap: ROW_GAP,
        depth: SHELF_D, lipD: LIP_D, lipH: LIP_H, shelfH: SHELF_H,
        dividers: layout.shelves.map(function (shelf, row) {
            return frameType() === "cubby" ? dividerXs(shelf.dividers || 0, length) : [];
        }),
        shadowMaterial: shelfShadow,
    });
    world.add(frame.group);
    shelfFrameModel = frame;
    frameBox = frame.box;

    layout.shelves.forEach(function (shelf, row) {
        const shelfY = -row * ROW_GAP;
        const plank = frame.rows[row];
        plank.userData.shelf = row;
        plank.traverse(function (part) {
            part.userData.shelf = row; // so a click on the plank or its lip knows which shelf
        });
        shelves.push(plank);

        const lefts = placePiles(shelf.piles, firstX, lastX, walls[row], row);
        let x = firstX;
        let furthest = firstX;
        shelf.piles.forEach(function (pile, p) {
            const indexes = pile.records.map(function (key) {
                return byKey[key];
            });
            const count = indexes.length;
            x = lefts[p];
            const shape = pileShape(pile.style, pile.records);
            const pileInfo = { row: row, pile: pile, left: x, width: shape.width, height: shape.height, min: firstX, max: lastX, parts: [] };
            piles.push(pileInfo);

            if (pile.style === "racked") {
                // The rack is built to fit the pile
                const rack = makeRack(shape.width, count, backZ);
                rack.position.set(x, shelfY, 0);
                world.add(rack);
                pileInfo.rack = rack;
                // Just turned into a racked pile? The rack slides in under it
                const was = pilesBefore.find(function (b) { return b.pile === pile; });
                const sliding = was && was.rack && was.rackSlide;
                if (sliding) pileInfo.rackSlide = sliding; // still on its way in: carry on
                else if (was && !was.rack && !reduceMotion) pileInfo.rackSlide = { start: performance.now() };
                if (pileInfo.rackSlide) fadeable(rack);
            }
            indexes.forEach(function (index, k) {
                const spot = shape.spots[k];
                put(pileInfo, index, shelfY, x + spot.x, spot.flat, function (c) {
                    return spot.place(c, index);
                });
            });
            if (row === 0) tallest = Math.max(tallest, shape.height);
            x += shape.width + PILE_GAP;
            furthest = Math.max(furthest, x); // piles can overlap, so the last one isn't always furthest right
        });
        rowEnds[row] = furthest;
    });

    // A pile that came out of its rack leaves the rack behind for a moment: it slides out and away
    for (const b of pilesBefore) {
        if (!b.rack) continue;
        const now = piles.find(function (p) { return p.pile === b.pile; });
        if (now && now.rack) continue;
        if (reduceMotion) continue;
        fadeable(b.rack);
        leavingRacks.push({ rack: b.rack, start: performance.now(), from: rackOffset(b) });
    }
    for (const l of leavingRacks) world.add(l.rack);

    // Tops you can put a gadget on: CDs lying flat (stacked or fanned), and magazine piles
    // (added below, once they're placed). Each is { row, left, right, top }, top above the plank.
    const tops = [];
    for (const p of piles) {
        if (FLAT_STYLES.includes(p.pile.style)) tops.push({ row: p.row, left: p.left, right: p.left + p.width, top: p.height });
    }

    // Things go where you've moved them (thing.x, from firstX, like a pile's x), or else in a
    // row just right of the CDs on their shelf (shelf.js keeps which shelf in layout.things)
    // Gadgets go last, so the magazine piles they might rest on are already placed
    // Things you've moved, as walls the others line up past (see movedThingWalls)
    const thingWalls = layout.shelves.map(function (shelf, row) {
        return movedThingWalls(row, firstX, walls[row]);
    });
    const order = layout.things.map(function (thing, t) { return t; });
    order.sort(function (a, b) { return canPerch(layout.things[a]) - canPerch(layout.things[b]); });
    order.forEach(function (t) {
        const thing = layout.things[t];
        const row = thing.shelf;

        // Like a case, it sits in a holder that the animation moves (lift and pull)
        const holder = new THREE.Group();
        holder.userData.thing = t; // so a click on any part knows which thing it is
        let z = restZ;
        if (thing.kind === "magazine") {
            // Magazines and piles place themselves against the back (see makeMagazine),
            // so their holder stays at the front-back middle of the shelf
            holder.add(makeMagazine(thing.cover));
            z = 0;
            if (row === 0) tallest = Math.max(tallest, MAGAZINE_H); // so the camera fits it in
        } else if (thing.kind === "pile") {
            holder.add(makeMagazinePile(thing.cover));
            z = 0;
        } else if (thing.kind === "book") {
            // Standing spine out, like a case, pushed back against the lip
            const book = makeBook(thing.book);
            z = backZ + book.userData.depth / 2;
            holder.add(book);
            if (row === 0) tallest = Math.max(tallest, bookSize(thing.book).h);
        } else if (thing.kind === "game") {
            // Standing spine out too, against the lip
            holder.add(makeGameCase(thing.game));
            z = backZ + GAME_D / 2;
            if (row === 0) tallest = Math.max(tallest, GAME_H);
        } else if (thing.kind === "polaroid") {
            holder.add(makePolaroid(thing.photo, thing.caption));
            z = 0;
        } else if (thing.kind === "label") {
            holder.add(makeLabelDivider(thing.label));
            z = 0;
            if (row === 0) tallest = Math.max(tallest, LABEL_H);
        } else {
            const model = models[modelFile(thing)];
            if (!model) return; // not loaded yet
            holder.add(model.clone()); // a copy, so there can be more than one of it
            if (thing.kind === "clock") holder.add(makeLcd(clockZone(thing)));
            holder.rotation.y = -0.25; // turned a little, as if put down by hand
        }
        // Measure how far it really reaches left and right (with its turn, and things like an
        // open lid), and put its left edge just after the CDs. rowEnds already has a pile gap
        // after the last pile: take that back, and leave only a small THING_GAP instead.
        holder.position.set(0, -row * ROW_GAP, z);
        const box = new THREE.Box3().setFromObject(holder);
        const width = box.max.x - box.min.x;
        thingWidths.set(thing, width); // for tightLength
        let left = pastWalls(rowEnds[row] - PILE_GAP + THING_GAP, width, thingWalls[row]);
        if (typeof thing.x === "number") left = firstX + thing.x;
        else rowEnds[row] = left + width + PILE_GAP; // the next unmoved thing goes after this one
        left = Math.max(firstX, Math.min(left, lastX - width));
        holder.position.x = left - box.min.x;
        // A gadget whose middle is over a stack of CDs or a magazine pile rests on top of it
        let y = -row * ROW_GAP;
        if (canPerch(thing)) {
            const middle = left + width / 2;
            let top = 0;
            for (const s of tops) {
                if (s.row === row && middle > s.left && middle < s.right) top = Math.max(top, s.top);
            }
            y += top;
            if (row === 0) tallest = Math.max(tallest, top + box.max.y - box.min.y);
        } else if (thing.kind === "pile") {
            tops.push({ row: row, left: left, right: left + width, top: box.max.y + row * ROW_GAP });
        }
        holder.position.y = y;
        world.add(holder);
        const old = thingsBefore.find(function (e) {
            return e.thing === thing;
        });
        // Just added? A magazine or pile starts up in the air and falls into place; anything
        // else starts in front of the shelf and slides back. Drawn again on the way: keep going.
        let drop = old && old.drop > 0.01 ? old.drop : 0;
        let enter = old && old.enter > 0.01 ? old.enter : 0;
        if (thingsToBringIn.has(thing)) {
            thingsToBringIn.delete(thing);
            if (!reduceMotion) {
                if (thing.kind === "magazine" || thing.kind === "pile") drop = THING_DROP;
                else enter = SLIDE_IN;
            }
        }
        const slide = old && !drop ? slideFrom(old, holder.position.x, y) : { x: 0, y: 0 };
        const entry = {
            group: holder, index: t, thing: thing, row: row,
            restX: holder.position.x, restY: y, restZ: z, lift: old ? old.lift : 0, pull: old ? old.pull : 0,
            drop: drop, enter: enter, slideX: slide.x, slideY: slide.y,
            left: left, width: width, min: firstX, max: lastX,
            box: new THREE.Box3().setFromObject(holder),
        };
        entry.parts = [entry]; // moved like a pile of one
        things.push(entry);
    });

    discman = things.find(t => t.thing.kind === "discman");

    // Glass doors, on the shelves that have one. A door that was already there keeps
    // where it is (it may be sliding), unless the shelf changed length.
    const doorsBefore = doors;
    doors = [];
    layout.shelves.forEach(function (shelf, row) {
        if (shelf.door !== "left" && shelf.door !== "right") return;
        const door = makeDoor(row, length);
        world.add(door.group);
        const goal = doorX(shelf.door, length);
        const old = doorsBefore.find(function (d) {
            return d.row === row && d.length === length;
        });
        doors.push({ row: row, length: length, panel: door.panel, glass: door.glass, x: old ? old.x : goal, goal: goal });
        door.panel.position.x = old ? old.x : goal;
        if (row === 0) tallest = Math.max(tallest, door.height);
    });

    document.getElementById("replay-shelf").hidden = !piles.length && !things.length;

    // Only re-aim the camera when the shelves change size, so adding or removing
    // a case doesn't jump the view around
    if (length !== shelfLength || rows !== shelfRows || frameType() !== shelfFrame) {
        shelfLength = length;
        shelfRows = rows;
        shelfFrame = frameType();
        if (!keepView) aimCamera();
    }
    keepView = false;
}
window.drawShelf3d = drawShelf3d; // so shelf.js can call it
// The frame's Blender parts load in the background: draw again once they're in
onPartsLoaded(function () {
    if (layout) drawShelf3d(shelfItems(), []);
});

// ---------- Aiming the camera ----------

// The camera never jumps. A new view (the shelves change size, the window is resized) or a
// turn of the scroll wheel becomes a goal, and the camera glides there: it swings round the
// shelf, closes in or backs off, and slides along, all at once. It speeds up gently and
// slows to a stop, and if the goal moves on the way (the width slider), it follows without
// a jerk. Grabbing the view yourself stops a glide where it is.
const CAMERA_GLIDE = 0.22; // seconds, roughly how long a glide takes to get most of the way
const ZOOM_GLIDE = 0.14; // the same for the scroll wheel: quicker, but still with some weight
let aimedOnce = false;
let cameraGoal = null; // { position, target, maxDistance, glide }, or null when it's still
let cameraSpeed = { x: 0, y: 0, z: 0, radius: 0, phi: 0, theta: 0 };
let wheelFrom = null; // where the camera was before this frame's scroll-wheel zoom
let lastCameraTime = performance.now();

// Opening your shelf starts with the camera up close, then pulls back to take it all in, the
// way a shared one does when it arrives. It waits up close until the files are in (or
// INTRO_WAIT is up), so the move isn't lost behind the loading.
const INTRO_WAIT = 1500; // ms
let introWaiting = true;
function startIntro() {
    introWaiting = false;
}
setTimeout(startIntro, INTRO_WAIT);

// OrbitControls zooms the whole step as soon as the wheel turns. Just before it does,
// remember where the camera is, and put it where it's going (so quick turns add up)...
canvas.addEventListener("wheel", function () {
    if (reduceMotion || !controls.enabled) return;
    if (!wheelFrom) {
        wheelFrom = { position: camera.position.clone(), target: controls.target.clone() };
        if (cameraGoal) {
            camera.position.copy(cameraGoal.position);
            controls.target.copy(cameraGoal.target);
        }
    }
}, { capture: true, passive: true });

controls.addEventListener("start", function () {
    if (wheelFrom) return; // the wheel's own zoom glides
    cameraGoal = null;
    cameraSpeed = { x: 0, y: 0, z: 0, radius: 0, phi: 0, theta: 0 };
});

// One step of a spring that's just stiff enough not to overshoot (it eases in and out)
function springTo(from, to, key, dt) {
    const omega = 2 / cameraGoal.glide;
    const x = omega * dt;
    const ease = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = from - to;
    const temp = (cameraSpeed[key] + omega * change) * dt;
    cameraSpeed[key] = (cameraSpeed[key] - omega * temp) * ease;
    return to + (change + temp) * ease;
}

function moveCamera() {
    const now = performance.now();
    const dt = Math.min(now - lastCameraTime, 34) / 1000; // a long pause counts as one normal frame
    lastCameraTime = now;

    // ...then, here, take the step it zoomed as the goal and glide there from where it was
    if (wheelFrom) {
        cameraGoal = {
            position: camera.position.clone(), target: controls.target.clone(),
            maxDistance: cameraGoal ? cameraGoal.maxDistance : controls.maxDistance,
            glide: ZOOM_GLIDE,
        };
        camera.position.copy(wheelFrom.position);
        controls.target.copy(wheelFrom.target);
        wheelFrom = null;
    }
    if (!cameraGoal || (introWaiting && !visiting)) return;

    // Swing round the target rather than cutting straight across, so turning from a
    // side view back to the front keeps its distance from the shelf on the way
    const target = controls.target;
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    const to = new THREE.Spherical().setFromVector3(cameraGoal.position.clone().sub(cameraGoal.target));
    let turn = to.theta - from.theta;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // the short way round
    target.set(
        springTo(target.x, cameraGoal.target.x, "x", dt),
        springTo(target.y, cameraGoal.target.y, "y", dt),
        springTo(target.z, cameraGoal.target.z, "z", dt)
    );
    from.radius = springTo(from.radius, to.radius, "radius", dt);
    from.phi = springTo(from.phi, to.phi, "phi", dt);
    from.theta = springTo(from.theta, from.theta + turn, "theta", dt);
    camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(from));
    camera.lookAt(target);

    if (camera.position.distanceTo(cameraGoal.position) < 0.005 && target.distanceTo(cameraGoal.target) < 0.005) {
        camera.position.copy(cameraGoal.position);
        target.copy(cameraGoal.target);
        controls.maxDistance = cameraGoal.maxDistance;
        cameraGoal = null;
        cameraSpeed = { x: 0, y: 0, z: 0, radius: 0, phi: 0, theta: 0 };
    }
}

// Look at the shelves from the front-right, a little above, and back off until they fit
const VIEW = new THREE.Vector3(0.62, 0.26, 1).normalize();

function aimCamera() {
    // A box around all the shelves, tall enough for a lifted case
    const box = new THREE.Box3(
        new THREE.Vector3(-shelfLength / 2, -(shelfRows - 1) * ROW_GAP - SHELF_H, -SHELF_D / 2),
        new THREE.Vector3(shelfLength / 2, tallest + LIFT, SHELF_D / 2)
    );
    if (frameBox) box.union(frameBox);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;

    // How far away the camera must be to fit a ball that size, up-down and side to side
    const upDownAngle = THREE.MathUtils.degToRad(camera.fov);
    // Side to side, only the space beside the text counts
    const width = canvas.clientWidth || 1;
    const spaceAspect = Math.max(width - textSpace(), width * 0.4) / (canvas.clientHeight || 1);
    const sideAngle = 2 * Math.atan(Math.tan(upDownAngle / 2) * spaceAspect);
    const narrowest = Math.min(upDownAngle, sideAngle);
    const fit = function (size) { return size / Math.sin(narrowest / 2); };
    const distance = fit(radius);

    // The first view is where the camera starts; after that it glides to each new one
    const position = center.clone().addScaledVector(VIEW, distance);
    controls.minDistance = 2;
    const first = !aimedOnce;
    aimedOnce = true;
    if (first || reduceMotion) {
        camera.position.copy(position);
        controls.target.copy(center);
        controls.maxDistance = distance * 3;
        controls.update();
    }
    if (first && !reduceMotion && !visiting) {
        // Your own shelf: start on the top shelf, as near as an empty one would be seen from
        const near = Math.min(fit(Math.hypot(BASE_LENGTH, CASE_H + LIFT + SHELF_H, SHELF_D) / 2), distance * 0.6);
        controls.target.set(0, (CASE_H + LIFT - SHELF_H) / 2, 0);
        camera.position.copy(controls.target).addScaledVector(VIEW, near);
        controls.update();
    }
    if (!reduceMotion && !(first && visiting)) {
        cameraGoal = { position: position, target: center, maxDistance: distance * 3, glide: CAMERA_GLIDE };
        // Let it be as far out as it is now until it gets there, or the limit would snap it in
        controls.maxDistance = Math.max(controls.maxDistance, distance * 3);
    }

    // Put the shadow light above and to the left, and make its shadow cover the whole shelf
    sun.position.set(center.x - radius, center.y + radius * 2, center.z + radius);
    sun.target.position.copy(center);
    sun.shadow.camera.left = -radius * 1.3;
    sun.shadow.camera.right = radius * 1.3;
    sun.shadow.camera.top = radius * 1.3;
    sun.shadow.camera.bottom = -radius * 1.3;
    sun.shadow.camera.far = radius * 6;
    sun.shadow.camera.updateProjectionMatrix();
}

// Only the personal shelf has a menu down the left side.
const TEXT_SPACE = 390; // px, from the left of the canvas to the right edge of the text
const homeInfo = document.querySelector(".home-info");
let viewSlide = null;

function textSpace() {
    return !visiting && window.innerWidth > 760 ? TEXT_SPACE : 0;
}

// Centre the view between the heading and playback controls. Change only the
// projection, so starting and stopping replay preserves the user's orbit and zoom.
function frameView(animate = false) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    const left = replay.active ? 0 : textSpace();
    const top = visiting ? Math.min(homeInfo.getBoundingClientRect().bottom, height / 2) : 0;
    const bottom = replay.active ? height + 10 - document.getElementById("replay-controls").getBoundingClientRect().top : 0;
    const room = Math.max(height * 0.4, height - top - bottom);
    const original = Math.min(width - textSpace(), height);
    const zoom = Math.min(width - left, room) / original;
    const x = -left / 2, y = (bottom - top) / 2;
    viewSlide = null;
    if (animate && !reduceMotion && camera.view) {
        // Ease the shelf back beside the menu when the replay ends.
        const start = performance.now(), fromZoom = camera.zoom;
        const { offsetX, offsetY } = camera.view;
        viewSlide = function (now) {
            const t = THREE.MathUtils.clamp((now - start) / 340, 0, 1);
            const mix = (a, b) => THREE.MathUtils.lerp(a, b, t * t * (3 - 2 * t));
            camera.zoom = mix(fromZoom, zoom);
            camera.setViewOffset(width, height, mix(offsetX, x), mix(offsetY, y), width, height);
            if (t === 1) viewSlide = null;
        };
    } else {
        camera.zoom = zoom;
        camera.setViewOffset(width, height, x, y, width, height);
    }
}

// Make the drawing match the canvas's size on the page
function fitCanvas() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return; // not on screen yet
    renderer.setSize(width, height, false);
    frameView();
}

window.addEventListener("resize", function () {
    fitCanvas();
    if (shelfLength) aimCamera();
});

// ---------- Animating, every frame ----------

let hovered = null; // the case the pointer is over
let hoveredThing = null; // the thing the pointer is over

renderer.setAnimationLoop(function () {
    if (drawCase(renderer, scene.environment, drawShelf)) return;
    drawShelf();
});

function drawShelf() {
    const now = performance.now();
    if (replay.active) replay.tick(now);
    else animateContents(now);
    const cover = discman && discRecord && caseLooks(discRecord).cover;
    const seconds = cover && !reduceMotion ? discElapsed + audio.currentTime : 0;
    updateDiscman(discman?.group, cover, seconds, renderer, scene.environment, now);
    if (viewSlide) viewSlide(now);

    tickLcds();
    moveCamera();
    controls.update();
    renderer.render(scene, camera);
    frameHovered();
}

function animateContents(now) {
    for (const c of cases) {
        if (!c) continue;
        const held = dragging && dragging.moved && dragging.parts.includes(c);
        // Where this case wants to be. A case lying in a stack slides out a little when you
        // point at it, instead of lifting into the one above.
        // Picking whole piles: pointing at one case lifts its whole pile
        const pointed = c === hovered || (editing && pickMode === "pile" && hovered && c.pile === hovered.pile);
        let liftGoal = pointed && !c.flat ? LIFT : 0;
        if (held) liftGoal = 1.2; // what you're moving is held up a little
        const pullGoal = pointed && c.flat ? 3 : 0;

        // Move a fifth of the way there each frame: quick at first, then slowing down
        if (reduceMotion) {
            c.lift = liftGoal;
            c.pull = pullGoal;
        } else {
            c.lift += (liftGoal - c.lift) * 0.2;
            c.pull += (pullGoal - c.pull) * 0.2;
            if (now >= c.dropAt) {
                c.group.visible = true;
                c.drop *= DROP_DECAY;
            }
        }

        c.slideX -= c.slideX * SLIDE_EASE;
        c.slideY -= c.slideY * SLIDE_EASE;
        c.group.position.x = c.restX + c.slideX + (held ? dragging.dx : 0);
        c.group.position.y = c.restY + c.slideY + c.lift + c.drop + (held ? dragging.dy : 0);
        c.group.position.z = c.restZ + c.pull;
        if (c.morph) stepMorph(c, now);
    }

    // A rack goes where its pile goes when the pile slides along or is carried as a whole
    // (not when a case is lifted, pulled out or carried off on its own)
    for (const p of piles) {
        const c = p.rack && p.parts[0];
        if (!c) continue;
        const carried = dragging && dragging.moved && p.parts.every(function (part) {
            return dragging.parts.includes(part);
        });
        p.rack.position.x = p.left + c.slideX + (carried ? dragging.dx : 0);
        p.rack.position.y = c.restY + c.slideY + (carried ? dragging.dy : 0);
        if (p.rackSlide) {
            // Sliding in: from out in front, faint, back to the wall, solid
            const e = easeInOut((now - p.rackSlide.start) / (STYLE_TIME * 1000));
            p.rack.position.z = rackOffset(p);
            setFade(p.rack, e);
            if (e >= 1) {
                p.rackSlide = null;
                p.rack.position.z = 0;
                unfade(p.rack);
            }
        }
    }
    // Racks left behind slide out toward you and fade away
    for (let i = leavingRacks.length - 1; i >= 0; i--) {
        const l = leavingRacks[i];
        const e = easeInOut((now - l.start) / (STYLE_TIME * 1000));
        l.rack.position.z = l.from + (RACK_SLIDE - l.from) * e;
        setFade(l.rack, 1 - e);
        if (e >= 1) {
            world.remove(l.rack);
            l.rack.traverse(function (part) { if (part.isMesh && part.material !== rackMetal) part.material.dispose(); });
            leavingRacks.splice(i, 1);
        }
    }

    // Things move the same way: up when you point at them. Picking one doesn't move it,
    // and in edit mode magazines (or piles of them) stay down even when you point at them.
    for (const t of things) {
        const held = dragging && dragging.moved && dragging.parts.includes(t);
        const isMagazine = t.thing.kind === "magazine" || t.thing.kind === "pile";
        let liftGoal = t === hoveredThing && !(editing && isMagazine) ? 1.5 : 0;
        if (held) liftGoal = 1.2;
        const pullGoal = 0;
        if (reduceMotion) {
            t.lift = liftGoal;
            t.pull = pullGoal;
        } else {
            t.lift += (liftGoal - t.lift) * 0.2;
            t.pull += (pullGoal - t.pull) * 0.2;
            t.drop *= 0.88;
            t.enter -= t.enter * SLIDE_IN_EASE;
        }
        t.slideX -= t.slideX * SLIDE_EASE;
        t.slideY -= t.slideY * SLIDE_EASE;
        t.group.position.x = t.restX + t.slideX + (held ? dragging.dx : 0);
        t.group.position.y = t.restY + t.slideY + t.lift + t.drop + (held ? dragging.dy : 0);
        t.group.position.z = t.restZ + t.pull + t.enter;
    }

    // Doors glide to the half they're going to, and go faint while editing
    for (const d of doors) {
        d.x += (d.goal - d.x) * (reduceMotion ? 1 : DOOR_EASE);
        if (Math.abs(d.goal - d.x) < 0.01) d.x = d.goal;
        d.panel.position.x = d.x;
        d.glass.material = editing ? faintGlass : reededGlass;
    }
}

// ---------- Pointing and clicking ----------
//
// Cases are thin, so finding the one under the pointer is forgiving: the clear plastic is
// looked through (it's see-through, and a picked case pulled out in front would otherwise
// block its neighbours), and if the pointer isn't right on a case, the nearest spine on
// screen within FORGIVE pixels counts.

const raycaster = new THREE.Raycaster();
const FORGIVE = 18; // px

// Point the raycaster from the camera through the pointer
function aim(event) {
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    ), camera);
}

// Did the ray hit see-through plastic?
function isClear(hit) {
    const m = hit.object.material;
    const material = Array.isArray(m) ? m[hit.face ? hit.face.materialIndex : 0] : m;
    return Boolean(material && material.transparent);
}

// What a part belongs to: { case }, { thing } or { shelf }, or null
function ownerOf(object) {
    for (let o = object; o; o = o.parent) {
        if (o.userData.index !== undefined) return cases[o.userData.index] ? { case: cases[o.userData.index] } : null;
        if (o.userData.thing !== undefined) {
            for (const t of things) {
                if (t.index === o.userData.thing) return { thing: t };
            }
            return null;
        }
        if (o.userData.shelf !== undefined) return { shelf: o.userData.shelf };
        if (o.userData.door !== undefined) return { door: o.userData.door };
    }
    return null;
}

// A point in the scene, in page pixels
const scratch = new THREE.Vector3();
function toScreen(x, y, z, rect) {
    scratch.set(x, y, z).project(camera);
    return { x: rect.left + (scratch.x + 1) / 2 * rect.width, y: rect.top + (1 - scratch.y) / 2 * rect.height };
}

// Where an entry (case or thing) is on screen now: the box around the front of it
function frontOnScreen(entry, rect) {
    const b = entry.box, g = entry.group.position;
    const ox = g.x - entry.restX, oy = g.y - entry.restY, oz = g.z - entry.restZ;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const x of [b.min.x, b.max.x]) {
        for (const y of [b.min.y, b.max.y]) {
            const p = toScreen(x + ox, y + oy, b.max.z + oz, rect);
            left = Math.min(left, p.x);
            right = Math.max(right, p.x);
            top = Math.min(top, p.y);
            bottom = Math.max(bottom, p.y);
        }
    }
    return { left: left, right: right, top: top, bottom: bottom };
}

// The case whose spine is nearest the pointer on screen, if one is within FORGIVE pixels
function nearestCase(event) {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX, py = event.clientY;
    let best = null, bestGap = FORGIVE, bestOff = Infinity;
    for (const c of cases) {
        if (!c || !c.box) continue;
        const r = frontOnScreen(c, rect);
        const gap = Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom));
        const off = Math.abs(px - (r.left + r.right) / 2); // inside several? the most centred wins
        if (gap < bestGap || (gap === bestGap && off < bestOff)) {
            best = c;
            bestGap = gap;
            bestOff = off;
        }
    }
    return best;
}

// What's under the pointer: { case }, { thing }, { shelf } or null
function whatsAt(event) {
    if (replay.active) return null;
    aim(event);
    const hits = raycaster.intersectObjects(world.children, true);
    let shelf = null;
    for (const hit of hits) {
        if (isClear(hit)) continue;
        const owner = ownerOf(hit.object);
        if (!owner) continue;
        if (owner.door !== undefined && editing) continue; // while editing, doors let clicks through
        if (owner.shelf !== undefined) {
            shelf = owner.shelf;
            break;
        }
        return owner;
    }
    const c = nearestCase(event);
    if (c) return { case: c };
    return shelf === null ? null : { shelf: shelf };
}

// While you're dragging to turn the view, cases don't lift
let turning = false;
controls.addEventListener("start", function () {
    turning = true;
    hovered = null;
    hoveredThing = null;
    hideTip();
});
controls.addEventListener("end", function () {
    turning = false;
});

// ---------- A label by the pointer ----------
// Says what you're pointing at, and what pressing or dragging it will do.

const roomEl = canvas.parentElement;
const tip = document.createElement("div");
tip.className = "shelf-tip";
tip.setAttribute("aria-hidden", "true"); // the hidden list of buttons already says all this
roomEl.appendChild(tip);

// `hint` is a smaller line under the title, or a list of them
function showTip(event, title, hint) {
    const rect = roomEl.getBoundingClientRect();
    tip.innerHTML = "";
    const name = document.createElement("strong");
    name.textContent = title;
    tip.appendChild(name);
    for (const line of [].concat(hint || [])) {
        const small = document.createElement("small");
        small.textContent = line;
        tip.appendChild(small);
    }
    tip.style.left = event.clientX - rect.left + "px";
    tip.style.top = event.clientY - rect.top + "px";
    tip.classList.add("show");
}

function hideTip() {
    tip.classList.remove("show");
}

function describe(event, what) {
    if (what && what.case) {
        const c = what.case;
        const name = c.record.title + " · " + (isGame(c.record) ? gameLine(c.record) : c.record.artist || c.record.author || "");
        if (!editing) {
            const play = choosingCD && !isGame(c.record);
            return showTip(event, name, play ? "Click to play on the Discman" : "Click for a closer look");
        }
        const n = picked.length + pickedThings.length;
        if (pickMode === "pile") {
            const count = c.pile.parts.length;
            const pileName = count > 1 ? "Pile of " + count : name;
            if (picked.includes(c.index)) {
                return showTip(event, pileName, n > count ? "Drag to move the " + n + " picked · click to unpick" : "Drag to move it · click to unpick");
            }
            return showTip(event, pileName, "Click to pick the pile · drag to move it");
        }
        if (picked.includes(c.index)) {
            return showTip(event, name, n > 1 ? "Drag to move the " + n + " picked · click to unpick" : "Drag to move it · click to unpick");
        }
        return showTip(event, name, "Click to pick · drag to move its pile");
    }
    if (what && what.door !== undefined) return showTip(event, "Glass door", "Click to slide it across");
    if (!editing && discman && what?.thing === discman) {
        return showTip(event, "Discman", choosingCD ? "Click to cancel" : "Click to choose a CD");
    }
    if (what && what.thing && !editing) {
        const thing = what.thing.thing;
        if (thing.kind === "clock" && clockCity(thing)) {
            // On someone else's shelf: their time zone, and how far it is from yours (clock.js)
            return showTip(event, clockCity(thing) + " · " + timeText(thing.zone), visiting ? [zoneName(thing.zone), zoneDifference(thing.zone)] : null);
        }
        return showTip(event, thingName(thing));
    }
    if (what && what.thing && editing) {
        const n = picked.length + pickedThings.length;
        const picked1 = pickedThings.includes(what.thing.index);
        return showTip(event, thingName(what.thing.thing), picked1 && n > 1 ? "Drag to move the " + n + " picked" : "Click to pick · drag to move");
    }
    hideTip();
}

// ---------- Corner brackets around what you're pointing at ----------
// Four corners, like a camera's focus frame, drawn over the canvas around the hovered case
// (its whole pile when picking whole piles) or thing. They follow it every frame, so they
// rise with it, and glide from one thing to the next.

const frameEl = document.createElement("div");
frameEl.className = "shelf-frame";
frameEl.setAttribute("aria-hidden", "true");
for (const corner of ["tl", "tr", "bl", "br"]) {
    const span = document.createElement("span");
    span.className = corner;
    frameEl.appendChild(span);
}
roomEl.appendChild(frameEl);

const FRAME_PAD = 5; // px of space between the thing and its corners
let frameNow = null;  // where the frame is drawn: { left, top, right, bottom } in room pixels

// The corners of every part of an entry (case or thing), in its holder's own space, so the
// frame hugs the real shape (a leaning case, a tipped magazine, a model) instead of a loose
// box around it. Worked out the first time it's needed, then kept.
function hullOf(entry) {
    if (entry.hull) return entry.hull;
    const holder = entry.group;
    holder.updateMatrixWorld(true);
    const toHolder = holder.matrixWorld.clone().invert();
    const points = [];
    holder.traverse(function (part) {
        if (!part.isMesh || !part.geometry) return;
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        const b = part.geometry.boundingBox;
        for (const x of [b.min.x, b.max.x]) {
            for (const y of [b.min.y, b.max.y]) {
                for (const z of [b.min.z, b.max.z]) {
                    points.push(new THREE.Vector3(x, y, z).applyMatrix4(part.matrixWorld).applyMatrix4(toHolder));
                }
            }
        }
    });
    entry.hull = points;
    return points;
}

// Where an entry is on screen now, added to `out` (page pixels)
function boxOnScreen(entry, rect, out) {
    const matrix = entry.group.matrixWorld; // up to date: the frame is drawn just after rendering
    for (const point of hullOf(entry)) {
        scratch.copy(point).applyMatrix4(matrix).project(camera);
        const x = rect.left + (scratch.x + 1) / 2 * rect.width;
        const y = rect.top + (1 - scratch.y) / 2 * rect.height;
        out.left = Math.min(out.left, x);
        out.right = Math.max(out.right, x);
        out.top = Math.min(out.top, y);
        out.bottom = Math.max(out.bottom, y);
    }
    return out;
}

function frameHovered() {
    let entries = [];
    if (!dragging && !marquee) {
        if (hovered) entries = editing && pickMode === "pile" ? hovered.pile.parts : [hovered];
        else if (hoveredThing) entries = [hoveredThing];
        else if (choosingCD && discman && !turning) entries = [discman];
    }
    if (entries.length === 0) {
        frameEl.classList.remove("show");
        frameNow = null; // next time, it starts right where it's needed instead of gliding in
        return;
    }
    const rect = canvas.getBoundingClientRect();
    const room = roomEl.getBoundingClientRect();
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (const e of entries) boxOnScreen(e, rect, box);
    if (box.left === Infinity) return;
    const goal = {
        left: box.left - room.left - FRAME_PAD, right: box.right - room.left + FRAME_PAD,
        top: box.top - room.top - FRAME_PAD, bottom: box.bottom - room.top + FRAME_PAD,
    };
    if (!frameNow || reduceMotion) frameNow = goal;
    else for (const k in goal) frameNow[k] += (goal[k] - frameNow[k]) * 0.35;
    frameEl.style.transform = "translate(" + frameNow.left + "px, " + frameNow.top + "px)";
    frameEl.style.width = frameNow.right - frameNow.left + "px";
    frameEl.style.height = frameNow.bottom - frameNow.top + "px";
    frameEl.classList.add("show");
}

// ---------- Moving piles and things ----------
//
// While editing, press on a case or a thing and drag to move it: sideways along the shelf, or
// up and down onto another shelf. Pressing an unpicked case moves its whole pile. Pressing a
// picked one moves everything picked: the picked CDs come out of their piles and become one
// pile where you let go. A press that doesn't move is still a click, which picks it.
// Cmd/ctrl-dragging on an empty spot draws a box: everything in it gets picked.
// Shift-dragging anywhere slides the view instead.
//
// shelf.js keeps where everything is, in pile.x and thing.x (from shelfMin) and thing.shelf.

let dragging = null; // { entry, pile, parts, z, start, left, right, row, minRow, maxRow, dx, dy, delta, from, moved }
let marquee = null;  // { from, add, el }

// Where the pointer is, on a wall across the shelves at depth z
const wall = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
function pointOnWall(event, z) {
    aim(event);
    wall.constant = -z;
    return raycaster.ray.intersectPlane(wall, new THREE.Vector3());
}

function rowOf(entry) {
    return entry.thing ? entry.row : entry.pile.row;
}

// Everything picked: the picked cases and the picked things
function pickedParts() {
    const parts = [];
    for (const c of cases) {
        if (c && picked.includes(c.index)) parts.push(c);
    }
    for (const t of things) {
        if (pickedThings.includes(t.index)) parts.push(t);
    }
    return parts;
}

function startDrag(entry, event) {
    const isPicked = entry.thing ? pickedThings.includes(entry.index) : picked.includes(entry.index);
    let parts, pile = null;
    if (isPicked) parts = pickedParts();
    else if (entry.thing) parts = [entry];
    else {
        pile = entry.pile;
        parts = pile.parts;
    }
    let left = Infinity, right = -Infinity, minRow = Infinity, maxRow = -Infinity;
    for (const p of parts) {
        const l = p.thing ? p.left : p.box.min.x;
        const r = p.thing ? p.left + p.width : p.box.max.x;
        left = Math.min(left, l);
        right = Math.max(right, r);
        minRow = Math.min(minRow, rowOf(p));
        maxRow = Math.max(maxRow, rowOf(p));
    }
    if (pile) {
        left = pile.left;
        right = pile.left + pile.width;
    }
    const start = pointOnWall(event, entry.restZ);
    if (!start) return false;
    dragging = {
        entry: entry, pile: pile, parts: parts, z: entry.restZ, start: start,
        left: left, right: right, row: rowOf(entry), minRow: minRow, maxRow: maxRow,
        dx: 0, dy: 0, delta: 0, from: { x: event.clientX, y: event.clientY }, moved: false,
    };
    return true;
}

function clamp(n, low, high) {
    return Math.max(low, Math.min(n, high));
}

function dragTo(event) {
    const d = dragging;
    if (Math.abs(event.clientX - d.from.x) + Math.abs(event.clientY - d.from.y) > 5) d.moved = true;
    if (!d.moved) return;
    const p = pointOnWall(event, d.z);
    if (!p) return;
    d.dx = clamp(p.x - d.start.x, shelfMin - d.left, Math.max(shelfMin - d.left, shelfMax - d.right));
    d.delta = clamp(Math.round(-(p.y - d.start.y) / ROW_GAP), -d.minRow, shelves.length - 1 - d.maxRow);
    d.dy = -d.delta * ROW_GAP;

    const what = d.pile ? "Pile of " + d.pile.parts.length : d.parts.length > 1 ? d.parts.length + " picked" : d.entry.thing ? thingName(d.entry.thing) : d.entry.record.title;
    showTip(event, what, "Shelf " + (d.row + d.delta + 1) + " of " + shelves.length);
}

// Keep each shelf's piles in order, left to right (new records join the last one)
function sortPiles(shelf) {
    shelf.piles.sort(function (a, b) {
        return a.x + pileWidth(a.style, a.records) / 2 - (b.x + pileWidth(b.style, b.records) / 2);
    });
}

// Let go of what you're moving: remember where it all is now, then save and draw again
function drop(d) {
    // Every pile and thing keeps where it is now, so only what you moved moves. (A thing that
    // was never moved sits just after the CDs, so without this it would follow them around.)
    for (const p of piles) p.pile.x = p.left - shelfMin;
    for (const t of things) {
        if (!d.parts.includes(t)) t.thing.x = t.left - shelfMin;
    }

    if (d.pile) {
        const to = layout.shelves[d.pile.row + d.delta];
        const from = layout.shelves[d.pile.row];
        if (to !== from) {
            from.piles.splice(from.piles.indexOf(d.pile.pile), 1);
            to.piles.push(d.pile.pile);
        }
        d.pile.pile.x = d.pile.left + d.dx - shelfMin;
    } else {
        const movedCases = [];
        for (const part of d.parts) {
            if (part.thing) {
                part.thing.x = part.left + d.dx - shelfMin;
                part.thing.shelf = part.row + d.delta;
                // A divider dropped on its own into a row of CDs slots in between two of them,
                // and one dropped near a pile snaps against its nearest end
                if (part.thing.kind === "label" && d.parts.length === 1) {
                    const splitX = splitAt(part.thing.shelf, part.left + d.dx + part.width / 2);
                    if (splitX !== null) slotDivider(part.thing, part.thing.shelf, splitX);
                }
            } else {
                movedCases.push(part);
            }
        }
        if (movedCases.length) {
            // In shelf order: top shelf first, then left to right
            movedCases.sort(function (a, b) {
                return a.pile.row - b.pile.row || a.restX - b.restX;
            });
            const keys = movedCases.map(function (c) {
                return recordKey(c.record);
            });
            const sources = new Set(movedCases.map(function (c) {
                return c.pile;
            }));
            const only = sources.size === 1 ? movedCases[0].pile : null;
            // Are they all whole piles? Then each pile moves as it is, keeping its style
            let wholePiles = true;
            sources.forEach(function (pile) {
                for (const part of pile.parts) {
                    if (!movedCases.includes(part)) wholePiles = false;
                }
            });
            const row = (d.entry.thing ? rowOf(movedCases[0]) : rowOf(d.entry)) + d.delta;
            let left = Infinity;
            for (const c of movedCases) left = Math.min(left, c.box.min.x);
            left += d.dx;
            if (wholePiles) {
                sources.forEach(function (info) {
                    const from = layout.shelves[info.row], to = layout.shelves[info.row + d.delta];
                    if (to !== from) {
                        from.piles.splice(from.piles.indexOf(info.pile), 1);
                        to.piles.push(info.pile);
                    }
                    info.pile.x = info.left + d.dx - shelfMin;
                });
            } else {
                // Out of their piles, into a new one (in the style of their pile, if they all came from one)
                sources.forEach(leaveTheRest(keys));
                const style = only ? only.pile.style : "upright";
                left = Math.max(shelfMin, Math.min(left, shelfMax - pileWidth(style, keys)));
                layout.shelves[row].piles.push({ style: style, records: keys, x: left - shelfMin });
            }
        }
    }
    for (const shelf of layout.shelves) sortPiles(shelf);
    keepShelfLength();
    renderShelf([]); // shelf.js: tidies away empty piles, saves the layout and draws the shelf again
    showPicked();
}

// Take the CDs in `keys` out of a pile without moving the ones left behind. In a stack, the ones
// above settle onto the ones below. In a row, the ones left stay standing where they are: each
// unbroken run of them becomes a pile of its own, starting where its first case is now. Only the
// run that ends with a leaning pile's last case keeps leaning; the others had nothing tipped on them.
function leaveTheRest(keys) {
    return function (info) {
        const pile = info.pile;
        if (!ROW_STYLES.includes(pile.style)) {
            pile.records = pile.records.filter(function (key) {
                return !keys.includes(key);
            });
            return;
        }
        const leaner = pile.style === "leaning" && info.parts.length > 1 ? info.parts[info.parts.length - 1] : null;
        const runs = [];
        let run = null;
        for (const c of info.parts) { // in the pile's order, left to right
            const key = recordKey(c.record);
            if (keys.includes(key)) {
                run = null;
                continue;
            }
            if (!run) {
                // (A run from a rack keeps a rack of its own, which starts RACK_END before its first case)
                const racked = pile.style === "racked" ? RACK_END : 0;
                run = { left: c === leaner ? c.box.min.x : c.restX - c.size.w / 2 - racked, records: [], leans: false };
                runs.push(run);
            }
            run.records.push(key);
            if (c === leaner) run.leans = true;
        }
        const shelf = layout.shelves[info.row];
        const at = shelf.piles.indexOf(pile);
        shelf.piles.splice.apply(shelf.piles, [at, 1].concat(runs.map(function (r) {
            const style = pile.style === "racked" ? "racked" : r.leans ? "leaning" : "upright";
            return { style: style, records: r.records, x: r.left - shelfMin };
        })));
    };
}

// Moving a pile to another shelf can change how long the shelves need to be. Everything's place
// is counted from the shelf's left end, and the shelf grows from its middle, so when it grows,
// count everything again from the new left end and it all stays put. It doesn't shrink: that
// would squeeze what's near the ends inward. (The Fit button in the edit menu still can.)
function keepShelfLength() {
    keepView = true;
    if (typeof layout.width === "number") return;
    const next = neededLength();
    if (next < shelfLength) {
        layout.width = shelfLength;
        return;
    }
    const by = (next - shelfLength) / 2;
    if (!by) return;
    for (const shelf of layout.shelves) {
        for (const pile of shelf.piles) {
            if (typeof pile.x === "number") pile.x += by;
        }
    }
    for (const thing of layout.things) {
        if (typeof thing.x === "number") thing.x += by;
    }
}

// Remember where some piles and things are now, with the ones in `newLefts` (a Map from
// item to where it starts) moved there, then save and draw the shelf again
function placeItems(newLefts) {
    const rows = new Set();
    newLefts.forEach(function (left, item) {
        if (item.thing) item.thing.x = left - item.min;
        else rows.add(item.row);
    });
    rows.forEach(function (row) {
        // Every pile on the shelf keeps where it is now, so only the moved ones move
        for (const p of piles) {
            if (p.row !== row) continue;
            const left = newLefts.has(p) ? newLefts.get(p) : p.left;
            p.pile.x = left - p.min;
        }
        sortPiles(layout.shelves[row]);
    });
    renderShelf([]); // shelf.js: saves the layout and draws the shelf again
    showPicked();
}

// Slide some piles and things `by` cm along their shelves (left if negative), all at once
function moveItems(items, by) {
    const newLefts = new Map();
    for (const item of items) {
        newLefts.set(item, Math.max(item.min, Math.min(item.left + by, item.max - item.width)));
    }
    if (newLefts.size) placeItems(newLefts);
}

// The piles that hold any picked CD
function pickedPiles() {
    const list = [];
    for (const c of cases) {
        if (c && picked.includes(c.index) && !list.includes(c.pile)) list.push(c.pile);
    }
    return list;
}

// R (shelf.js): the piles holding picked CDs go stacked → leaning → upright → racked → stacked.
// They all take the style after the first one's, so mixed piles end up matching.
// The pile buttons pass the style to use (`to`). Either way each pile stays on its own shelf.
const RESTYLE_NEXT = { upright: "leaning", leaning: "slanted", slanted: "stacked", stacked: "fanned", fanned: "display", display: "racked", racked: "upright" };
function restylePicked(to) {
    const list = pickedPiles();
    if (list.length === 0) return;
    const style = to || RESTYLE_NEXT[list[0].pile.style] || "stacked";
    // Everything keeps where it is now, so only what has to move moves. (A thing that was never
    // moved sits just after the CDs, so without this it would follow them around.)
    for (const p of piles) p.pile.x = p.left - shelfMin;
    for (const t of things) t.thing.x = t.left - shelfMin;
    // Each pile changes shape where it stands: its middle stays put, and nothing else moves
    // (a wider pile may overlap its neighbours, like a pile you've dragged onto another).
    // The shelf keeps its length: the pile only shifts if it would run off an end.
    const room = shelfMax - shelfMin;
    for (const info of list) {
        const pile = info.pile;
        const middle = pile.x + pileWidth(pile.style, pile.records) / 2;
        const width = pileWidth(style, pile.records);
        pile.style = style;
        pile.x = Math.max(0, Math.min(middle - width / 2, room - width));
    }
    if (typeof layout.width !== "number") layout.width = shelfLength; // don't let it fit itself to the new shapes
    renderShelf([]); // shelf.js: saves and draws again (the same CDs stay picked)
}

// After piles change size where they stand (R and S), keep the shelves as long as they are.
// Everything's place is counted from the shelf's left end, and a shelf that fits itself to what's
// on it grows and shrinks from its middle, so letting it change would move that end and shift
// every pile. Only make it longer if something now runs past the end.
function holdShelfLength() {
    let extent = 0;
    layout.shelves.forEach(function (shelf, row) {
        for (const pile of shelf.piles) {
            if (typeof pile.x === "number") extent = Math.max(extent, pile.x + pileWidth(pile.style, pile.records));
        }
        for (const thing of layout.things) {
            if (thing.shelf === row && typeof thing.x === "number") extent = Math.max(extent, thing.x + kindOf(thing).size);
        }
    });
    if (extent > shelfMax - shelfMin) layout.width = Math.ceil((extent + 8) / WIDTH_STEP) * WIDTH_STEP;
    else if (typeof layout.width !== "number") layout.width = shelfLength;
}
window.restylePicked = restylePicked;

// Are the picked CDs whole piles (every CD in each pile holding one is picked)? Then the pile
// buttons restyle those piles where they are instead of making a new pile (shelf.js makePile)
window.picksWholePiles = function () {
    const list = pickedPiles();
    return list.length > 0 && list.every(function (info) {
        return info.parts.every(function (c) {
            return picked.includes(c.index);
        });
    });
};

// The shelf the first picked CD is on, so a new pile made from picked CDs stays on that shelf
window.shelfOfPicked = function () {
    const c = cases[picked[0]];
    return c ? c.pile.row : null;
};

// How many racks hold picked CDs (shelf.js shows the Merge racks button for two or more)
window.racksPicked = function () {
    return pickedPiles().filter(function (info) {
        return info.pile.style === "racked";
    }).length;
};

// Merge racks (shelf.js): the racks holding picked CDs become one, in the place of the first
// one (top shelf first, then left to right), with their CDs in that same order. What's to its
// right on that shelf moves along only if the longer rack would run into it.
function mergeRacks() {
    const list = pickedPiles().filter(function (info) {
        return info.pile.style === "racked";
    });
    if (list.length < 2) return;
    // Everything keeps where it is now, so only what has to move moves
    for (const p of piles) p.pile.x = p.left - shelfMin;
    for (const t of things) t.thing.x = t.left - shelfMin;
    list.sort(function (a, b) {
        return a.row - b.row || a.left - b.left;
    });
    const into = list[0], pile = into.pile;
    const oldRight = pile.x + pileWidth("racked", pile.records);
    for (const info of list.slice(1)) {
        pile.records = pile.records.concat(info.pile.records);
        const shelf = layout.shelves[info.row];
        shelf.piles.splice(shelf.piles.indexOf(info.pile), 1);
    }
    const newRight = pile.x + pileWidth("racked", pile.records);
    // The nearest thing that was to the right of the first rack, now that the others are gone
    const shelf = layout.shelves[into.row];
    const after = [];
    for (const p of shelf.piles) {
        if (p !== pile && p.x >= oldRight - 0.01) after.push({ item: p, left: p.x });
    }
    for (const thing of layout.things) {
        if (thing.shelf === into.row && thing.x >= oldRight - 0.01) after.push({ item: thing, left: thing.x });
    }
    let nextLeft = Infinity;
    for (const a of after) nextLeft = Math.min(nextLeft, a.left);
    const push = newRight + PILE_GAP - nextLeft;
    if (push > 0) {
        for (const a of after) a.item.x += push;
    }
    holdShelfLength();
    renderShelf([]); // shelf.js: saves and draws again (the same CDs stay picked)
    showWidth(); // shelf.js: the shelf may be longer now
    showPicked();
}
window.mergeRacks = mergeRacks;

// S (shelf.js): split the piles holding picked CDs in two, with a clear gap between the halves.
// The picked CDs come out and become a pile of their own, in the same style, to the right of
// what's left. A pile that's all picked splits down the middle instead. Whatever is further
// right on that shelf moves over to make room, and the shelf grows if it has to.
const SPLIT_GAP = 6; // cm between the two halves, so the split is easy to see
function splitPicked() {
    const list = pickedPiles();
    if (list.length === 0) return;
    for (const p of piles) p.pile.x = p.left - shelfMin; // everything stays where it is now
    list.sort(function (a, b) {
        return a.left - b.left; // left to right, so each push is measured from where things are by then
    });
    let split = false;
    for (const info of list) {
        const pile = info.pile;
        if (pile.records.length < 2) continue;
        const pickedKeys = info.parts.filter(function (c) {
            return picked.includes(c.index);
        }).map(function (c) {
            return recordKey(c.record);
        });
        let out = pile.records.filter(function (key) {
            return pickedKeys.includes(key); // in the order they were in the pile
        });
        if (out.length === pile.records.length) out = pile.records.slice(Math.ceil(pile.records.length / 2));
        const rightEdge = pile.x + pileWidth(pile.style, pile.records);
        pile.records = pile.records.filter(function (key) {
            return !out.includes(key);
        });
        const shelf = layout.shelves[info.row];
        const newPile = { style: pile.style, records: out, x: pile.x + pileWidth(pile.style, pile.records) + SPLIT_GAP };
        // Push what was to the right of the old pile along by however much wider the two halves are
        const push = newPile.x + pileWidth(newPile.style, out) - rightEdge;
        if (push > 0) {
            for (const other of shelf.piles) {
                if (other !== pile && other.x >= rightEdge - 0.01) other.x += push;
            }
            for (const thing of layout.things) {
                if (thing.shelf === info.row && typeof thing.x === "number" && thing.x >= rightEdge - 0.01) thing.x += push;
            }
        }
        shelf.piles.push(newPile);
        sortPiles(shelf);
        split = true;
    }
    if (!split) return;
    holdShelfLength(); // long enough for everything, now that it's spread out
    renderShelf([]);
    showWidth(); // shelf.js: the shelf may be longer now
}
window.splitPicked = splitPicked;

// Arrow keys on a record's hidden button (shelf.js) nudge its pile
function nudgePile(index, by) {
    if (cases[index]) moveItems([cases[index].pile], by);
}
window.nudgePile = nudgePile;

// The arrow keys (shelf.js) move what's picked: the picked CDs' piles, and the picked things
function nudgePicked(by) {
    const items = [];
    for (const index of picked) {
        const c = cases[index];
        if (c && !items.includes(c.pile)) items.push(c.pile);
    }
    for (const t of things) {
        if (pickedThings.includes(t.index)) items.push(t);
    }
    moveItems(items, by);
}
window.nudgePicked = nudgePicked;

// ---------- Box select ----------

const marqueeEl = document.createElement("div");
marqueeEl.className = "shelf-marquee";
marqueeEl.hidden = true;
roomEl.appendChild(marqueeEl);

function marqueeRect(event) {
    const m = marquee;
    return {
        left: Math.min(m.from.x, event.clientX), right: Math.max(m.from.x, event.clientX),
        top: Math.min(m.from.y, event.clientY), bottom: Math.max(m.from.y, event.clientY),
    };
}

function drawMarquee(event) {
    const r = marqueeRect(event);
    const room = roomEl.getBoundingClientRect();
    marqueeEl.style.left = r.left - room.left + "px";
    marqueeEl.style.top = r.top - room.top + "px";
    marqueeEl.style.width = r.right - r.left + "px";
    marqueeEl.style.height = r.bottom - r.top + "px";
    marqueeEl.hidden = false;
}

// Pick everything whose front is mostly inside the box
function finishMarquee(event) {
    const r = marqueeRect(event);
    const rect = canvas.getBoundingClientRect();
    function inside(entry) {
        const f = frontOnScreen(entry, rect);
        const x = (f.left + f.right) / 2, y = (f.top + f.bottom) / 2;
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }
    const newPicked = marquee.add ? picked.slice() : [];
    const newThings = marquee.add ? pickedThings.slice() : [];
    for (const c of cases) {
        if (!c || !inside(c)) continue;
        // Picking whole piles: one case in the box brings its whole pile
        const group = pickMode === "pile" ? c.pile.parts : [c];
        for (const p of group) {
            if (!newPicked.includes(p.index)) newPicked.push(p.index);
        }
    }
    for (const t of things) {
        if (inside(t) && !newThings.includes(t.index)) newThings.push(t.index);
    }
    setPicked(newPicked, newThings); // shelf.js
}

// ---------- Pressing, dragging and letting go ----------

// Capture: runs before OrbitControls sees the press, so the view doesn't turn while moving
canvas.addEventListener(
    "pointerdown",
    function (event) {
        if (!editing || event.button !== 0) return;
        // Shift-drag slides the view (OrbitControls pans on shift + left drag), even over a case
        if (event.shiftKey) return;
        const what = whatsAt(event);
        const entry = what && (what.case || what.thing);
        if (entry) {
            if (!startDrag(entry, event)) return;
        } else {
            // A drag on an empty spot turns the view, like outside editing.
            // Holding cmd/ctrl makes it a box-pick, adding to what's picked.
            const boxPick = event.metaKey || event.ctrlKey;
            if (!boxPick || event.pointerType === "touch") return;
            marquee = { from: { x: event.clientX, y: event.clientY }, add: true, moved: false };
        }
        hideTip();
        controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
    },
    { capture: true }
);

function letGo(event) {
    if (marquee) {
        if (marquee.moved && event.type === "pointerup") finishMarquee(event);
        marquee = null;
        marqueeEl.hidden = true;
    }
    if (dragging) {
        const d = dragging;
        dragging = null;
        if (d.moved && event.type === "pointerup" && (d.dx !== 0 || d.delta !== 0)) drop(d);
        hideTip();
    }
    controls.enabled = true;
}
canvas.addEventListener("pointerup", letGo);
canvas.addEventListener("pointercancel", letGo);

canvas.addEventListener("pointermove", function (event) {
    if (dragging) {
        dragTo(event);
        hovered = null;
        hoveredThing = null;
        canvas.style.cursor = "grabbing";
        return;
    }
    if (marquee) {
        if (Math.abs(event.clientX - marquee.from.x) + Math.abs(event.clientY - marquee.from.y) > 5) marquee.moved = true;
        if (marquee.moved) drawMarquee(event);
        hovered = null;
        hoveredThing = null;
        canvas.style.cursor = "crosshair";
        return;
    }
    if (turning) {
        canvas.style.cursor = "grabbing";
        return;
    }
    // Only react to the pointer while it's not held down (a button held is turning the view)
    const what = event.buttons ? null : whatsAt(event);
    hovered = what && what.case ? what.case : null;
    hoveredThing = what && what.thing ? what.thing : null;
    describe(event, what);

    if (editing && (hovered || hoveredThing)) canvas.style.cursor = "grab"; // press and drag to move it
    else if (editing) canvas.style.cursor = what && what.shelf !== undefined ? "pointer" : "crosshair";
    else if (hovered || (discman && hoveredThing === discman) || isMagazine(hoveredThing) || (what && what.door !== undefined)) canvas.style.cursor = "pointer";
    else canvas.style.cursor = "grab";
});

canvas.addEventListener("pointerleave", function () {
    hovered = null;
    hoveredThing = null;
    hideTip();
});

// Both the canvas and the keyboard buttons come here. The Discman takes the
// next CD directly. Otherwise show a fresh, freely rotatable copy of the case.
window.openCase = function (record) {
    hovered = null;
    hoveredThing = null;
    hideTip();
    frameHovered();
    if (choosingCD) {
        setChoosingCD(false);
        if (!isGame(record)) return playRecord(record, true);
    }
    const parts = {};
    const model = makeCase(record, parts);
    showCase(record, model, parts, caseSize(recordKey(record)), reduceMotion);
};

// A magazine, or a pile of them (showing the one on top), opens the same closeup.
function isMagazine(t) {
    return Boolean(t) && (t.thing.kind === "magazine" || t.thing.kind === "pile");
}
window.openMagazine = function (n) {
    hovered = null;
    hoveredThing = null;
    hideTip();
    frameHovered();
    const edges = magazineEdges(n);
    showMagazine(MAGAZINES[n].title, { cover: magazineCover(n), spine: edges.spine, back: edges.back, pages: pagesWhite },
        { w: MAGAZINE_THICK, h: MAGAZINE_H, d: MAGAZINE_W }, reduceMotion);
};

// While editing, clicking a case or a thing picks just it (shift-click adds to what's picked,
// or picks a run of CDs in one pile; double-click picks its whole pile), clicking a shelf chooses it for new piles, and clicking
// an empty spot unpicks everything. Otherwise clicking a case opens its closeup.
// A drag isn't a click, so check the pointer barely moved between pressing and letting go.
let pressedAt = null;
let anchor = null; // the last case clicked, for shift-click
canvas.addEventListener("pointerdown", function (event) {
    pressedAt = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("click", function (event) {
    if (!pressedAt) return;
    const moved = Math.abs(event.clientX - pressedAt.x) + Math.abs(event.clientY - pressedAt.y);
    if (moved > 5) return;
    const what = whatsAt(event);
    if (what && what.door !== undefined) {
        slideDoor(what.door);
        return;
    }
    if (what && what.case) {
        const c = what.case;
        if (!editing) {
            openCase(c.record);
            return;
        }
        const from = anchor !== null ? cases[anchor] : null;
        // Without shift, a click picks only this (or unpicks it, if it was the only one picked)
        const adding = event.shiftKey || event.metaKey || event.ctrlKey;
        if (!adding) {
            const group = (pickMode === "pile" ? c.pile.parts : [c]).map(function (p) {
                return p.index;
            });
            const already = pickedThings.length === 0 && picked.length === group.length && group.every(function (i) {
                return picked.includes(i);
            });
            setPicked(already ? [] : group, []);
        } else if (pickMode === "pile") {
            // The whole pile: unpick it if it's all picked, or else pick all of it
            const all = c.pile.parts.map(function (p) {
                return p.index;
            });
            const allPicked = all.every(function (i) {
                return picked.includes(i);
            });
            setPicked(allPicked ? picked.filter(function (i) {
                return !all.includes(i);
            }) : picked.concat(all.filter(function (i) {
                return !picked.includes(i);
            })), pickedThings);
        } else if (event.shiftKey && from && from.pile === c.pile && from !== c && !picked.includes(c.index)) {
            // Everything between the last one clicked and this one
            const order = c.pile.parts;
            const a = order.indexOf(from), b = order.indexOf(c);
            const run = order.slice(Math.min(a, b), Math.max(a, b) + 1).map(function (p) {
                return p.index;
            });
            setPicked(picked.concat(run.filter(function (i) {
                return !picked.includes(i);
            })), pickedThings);
        } else {
            togglePick(c.index); // in shelf.js
        }
        anchor = c.index;
        describe(event, what);
        return;
    }
    if (!editing) {
        if (!choosingCD && isMagazine(what?.thing)) return openMagazine(what.thing.thing.cover);
        setChoosingCD(!choosingCD && what?.thing?.thing.kind === "discman");
        return;
    }
    if (what && what.thing) {
        const t = what.thing.index;
        if (event.shiftKey || event.metaKey || event.ctrlKey) toggleThingPick(t); // in shelf.js
        else setPicked([], picked.length === 0 && pickedThings.length === 1 && pickedThings[0] === t ? [] : [t]);
        describe(event, what);
        return;
    }
    if (what && what.shelf !== undefined) chooseShelf(what.shelf); // in shelf.js
    else setPicked([], []);
});

// Double-click a case to pick its whole pile
canvas.addEventListener("dblclick", function (event) {
    if (!editing) return;
    const what = whatsAt(event);
    if (!what || !what.case) return;
    const all = what.case.pile.parts.map(function (p) {
        return p.index;
    });
    // Shift keeps what was picked before; otherwise it's just this pile
    if (!(event.shiftKey || event.metaKey || event.ctrlKey)) return setPicked(all, []);
    setPicked(picked.concat(all.filter(function (i) {
        return !picked.includes(i);
    })), pickedThings);
});

// Tabbing through the hidden list of buttons lifts the matching case or thing
listEl.addEventListener("focusin", function (event) {
    const buttons = Array.from(listEl.children);
    hovered = cases[buttons.indexOf(event.target)] || null;
    hoveredThing = null;
    for (const t of things) {
        if (event.target.dataset.thing !== undefined && t.index === Number(event.target.dataset.thing)) hoveredThing = t;
    }
});
listEl.addEventListener("focusout", function () {
    hovered = null;
    hoveredThing = null;
});

// ---------- Start ----------

// shelf.js populated the shelf before the 3D modules were ready.
drawShelf3d(shelfItems(), []);
