// Your shelf at home, in 3D, drawn with three.js (https://threejs.org).
// Clear plastic CD cases stand spine-out on white wall shelves, upright, leaning or stacked.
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

import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { makeFrame, dividerXs, onPartsLoaded, BOARD as DIVIDER_T } from "./frames.js";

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
const PULL = 7;         // how far a picked case slides out toward you
const PICK_RISE = 2.5;  // how far a picked magazine (or pile of them) rises, instead of sliding out
const DROP = 22;        // how high a newly bought case falls from
const DROP_WAIT = 650;  // ms before the first new case falls: the store has slid away by then (style.css)
const DROP_EACH = 160;  // ms between one new case falling and the next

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
controls.zoomSpeed = 6;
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

// Tracklists from iTunes (api.js), kept so each album is only asked for once
const tracklists = {};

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
        if (!tracklists[record.id]) tracklists[record.id] = getTracks(record.id);
        tracklists[record.id]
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

function makeCase(record) {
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

// ---------- Things you can put on a shelf (THINGS in shelf.js) ----------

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
        if (document.body.classList.contains("at-home")) drawShelf3d(shelfItems(), []);
    });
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

// A magazine standing on the shelf with its bottom edge just in front of the lip, tipped
// back as if against a wall, showing cover number n (from MAGAZINES)
function makeMagazine(n) {
    // A box has 6 faces: right, left, top, bottom, front (facing you), back
    const faces = [pagesWhite, pagesWhite, pagesWhite, pagesWhite, magazineCover(n), pagesWhite];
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
        // Lying flat, the cover is the top face: right, left, top, bottom, front, back
        const faces = [pagesWhite, pagesWhite, magazineCover(n), pagesWhite, pagesWhite, pagesWhite];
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

// ---------- Putting your records on the shelf ----------
//
// shelf.js keeps `layout`: shelves, top to bottom, each with piles of records, left to right.
// A pile is "upright" (standing in a row), "leaning" (a row with the last one leaning on the
// rest) or "stacked" (lying flat, one on top of the other).

const PILE_GAP = 2.5;           // space between piles on a shelf
const SPARE_ROOM = 1;           // the shelf is this many times as long as what's on it (plus its ends)
const BASE_LENGTH = 60;         // cm: a shelf that fits itself to what's on it is never shorter than this,
                                // so a new or nearly empty one still looks like a real shelf with room to fill
const LEAN = 0.3;               // how far a leaning case tips over (radians, about 17°)
const THING_GAP = 0.5;          // space between the CDs and a thing next to them
const STACK_GAP = 0.02;         // a hair between stacked cases, so they don't flicker into each other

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

// How wide a pile is along the shelf
function pileWidth(style, count) {
    if (style === "stacked") return CASE_H;
    const row = count * CASE_W + (count - 1) * CASE_GAP;
    if (style === "leaning" && count > 1) {
        // The last one stands out from the row by its lean, plus its own thickness
        return row - CASE_W + CASE_H * Math.sin(LEAN) + CASE_W * Math.cos(LEAN);
    }
    return row;
}

// Where each pile on a shelf starts (its left edge). A pile you've moved remembers its spot
// in pile.x, counted from `min`, and stays exactly there, even on top of another pile. The others
// go just after the pile before them. All stay before `max`, which leaves room for things.
function placePiles(piles, min, max, walls) {
    let x = min;
    const lefts = [];
    for (const pile of piles) {
        const width = pileWidth(pile.style, pile.records.length);
        let left = pastWalls(x, width, walls);
        if (typeof pile.x === "number") left = Math.max(min, Math.min(min + pile.x, max - width));
        lefts.push(left);
        x = left + width + PILE_GAP;
    }
    return lefts;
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

// The shelf grows with your fullest shelf: just long enough for everything on it side by
// side. Anything moved past the end is kept on the shelf (see placePiles and the things).
function neededLength() {
    let fullest = 0;
    layout.shelves.forEach(function (shelf, row) {
        let x = 0;
        for (const pile of shelf.piles) {
            x += pileWidth(pile.style, pile.records.length) + PILE_GAP;
        }
        for (const thing of layout.things) {
            if (thing.shelf !== row) continue;
            x += kindOf(thing).size + PILE_GAP;
        }
        fullest = Math.max(fullest, x);
    });
    let length = Math.max(BASE_LENGTH, fullest * SPARE_ROOM + 8);
    // In a bookcase, nothing (unmoved) stands across a divider, so space beside them goes
    // to waste: grow until everything fits in the compartments
    layout.shelves.forEach(function (shelf, row) {
        if (frameType() !== "cubby" || !shelf.dividers) return;
        while (length < 2000 && !fitsBetweenDividers(row, length)) length += 2;
    });
    return length;
}

// Would shelf `row`'s piles and things, placed in a row, fit on a shelf `length` long?
function fitsBetweenDividers(row, length) {
    const walls = dividerWalls(row, length);
    const lastX = length / 2 - 4;
    let x = -length / 2 + 4;
    for (const pile of layout.shelves[row].piles) {
        const width = pileWidth(pile.style, pile.records.length);
        x = pastWalls(x, width, walls) + width + PILE_GAP;
    }
    for (const thing of layout.things) {
        if (thing.shelf !== row) continue;
        x = pastWalls(x, kindOf(thing).size, walls) + kindOf(thing).size + PILE_GAP;
    }
    return x - PILE_GAP <= lastX;
}

let keepView = false; // set by drop(): the shelf may grow, but the camera stays where it is

function drawShelf3d(items, justBought) {
    fitCanvas();
    world.clear();
    const before = cases; // so a case that's still there keeps how far it's lifted and pulled out
    const thingsBefore = things; // ...and so it and things can slide from where they were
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
    const length = typeof layout.width === "number" ? layout.width : needed;
    window.shelfSize = { length: length, needed: needed }; // so shelf.js can show and step the width
    const firstX = -length / 2 + 4; // where the first pile starts
    const lastX = length / 2 - 4;   // piles and things you move stay between firstX and this
    shelfMin = firstX;
    shelfMax = lastX;
    const backZ = -SHELF_D / 2 + LIP_D + 0.4; // everything is pushed back against the lip
    const restZ = backZ + CASE_D / 2;

    let newOnes = 0;
    tallest = CASE_H;
    const rowEnds = []; // where the CDs on each shelf end

    // Put a case on the shelf. `place(c)` turns and moves the case inside its holder, and
    // gives back what goes in the holder: the case, or something holding it.
    function put(pileInfo, index, shelfY, x, flat, place) {
        const record = items[index];
        const holder = new THREE.Group();
        const c = makeCase(record);
        c.userData.index = index; // so a click on any part knows which one it is
        holder.add(place(c));
        holder.position.set(x, shelfY, restZ);
        world.add(holder);
        // Where it sits at rest, for picking it out by its spine on screen (nearestCase)
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(holder);

        // New ones wait, out of sight, until the store has slid away. Then they appear up in
        // the air and fall into place one after another.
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
        cases[index] = {
            group: holder, index: index, record: record, pile: pileInfo, flat: flat,
            restX: x, restY: shelfY, restZ: restZ, box: box,
            lift: old ? old.lift : 0, pull: old ? old.pull : 0, drop: drop, dropAt: dropAt,
            slideX: slide.x, slideY: slide.y,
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
    frameBox = frame.box;

    layout.shelves.forEach(function (shelf, row) {
        const shelfY = -row * ROW_GAP;
        const plank = frame.rows[row];
        plank.userData.shelf = row;
        plank.traverse(function (part) {
            part.userData.shelf = row; // so a click on the plank or its lip knows which shelf
        });
        shelves.push(plank);

        const lefts = placePiles(shelf.piles, firstX, lastX, walls[row]);
        let x = firstX;
        let furthest = firstX;
        shelf.piles.forEach(function (pile, p) {
            const indexes = pile.records.map(function (key) {
                return byKey[key];
            });
            const count = indexes.length;
            x = lefts[p];
            const pileInfo = { row: row, pile: pile, left: x, width: pileWidth(pile.style, count), min: firstX, max: lastX, parts: [] };
            piles.push(pileInfo);

            if (pile.style === "stacked") {
                // Lying flat, cover up, spine still facing you: turn the case a quarter turn
                // so its thickness points up, then lift each one onto the one below
                indexes.forEach(function (index, k) {
                    put(pileInfo, index, shelfY, x + CASE_H / 2, true, function (c) {
                        c.rotation.z = Math.PI / 2;
                        c.rotation.y = wobble(index + 1) * 0.12;
                        c.position.set(CASE_H / 2 + wobble(index + 7) * 0.6, k * (CASE_W + STACK_GAP) + CASE_W / 2, 0);
                        return c;
                    });
                });
                tallest = Math.max(tallest, count * (CASE_W + STACK_GAP));
            } else {
                // Standing in a row. In a leaning pile, the last one leans on the others.
                const leans = pile.style === "leaning" && count > 1;
                indexes.forEach(function (index, k) {
                    if (leans && k === count - 1) {
                        // It stands on its bottom-left edge, tipped toward the row, with its
                        // top-left corner resting on the side of the last upright one.
                        // So: a pivot at that bottom edge, tipped over, with the case beside it.
                        const rowEnd = x + k * (CASE_W + CASE_GAP) - CASE_GAP;
                        const foot = rowEnd + CASE_H * Math.sin(LEAN); // where the bottom edge sits
                        put(pileInfo, index, shelfY, foot, false, function (c) {
                            const pivot = new THREE.Group();
                            pivot.rotation.z = LEAN; // tip the top toward the row (to the left)
                            c.position.x = CASE_W / 2;
                            pivot.add(c);
                            return pivot;
                        });
                    } else {
                        put(pileInfo, index, shelfY, x + k * (CASE_W + CASE_GAP) + CASE_W / 2, false, function (c) {
                            return c;
                        });
                    }
                });
            }
            x += pileWidth(pile.style, count) + PILE_GAP;
            furthest = Math.max(furthest, x); // piles can overlap, so the last one isn't always furthest right
        });
        rowEnds[row] = furthest;
    });

    // Things go where you've moved them (thing.x, from firstX, like a pile's x), or else in a
    // row just right of the CDs on their shelf (shelf.js keeps which shelf in layout.things)
    layout.things.forEach(function (thing, t) {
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
        } else if (thing.kind === "polaroid") {
            holder.add(makePolaroid(thing.photo, thing.caption));
            z = 0;
        } else {
            const model = models[modelFile(thing)];
            if (!model) return; // not loaded yet
            holder.add(model.clone()); // a copy, so there can be more than one of it
            holder.rotation.y = -0.25; // turned a little, as if put down by hand
        }
        // Measure how far it really reaches left and right (with its turn, and things like an
        // open lid), and put its left edge just after the CDs. rowEnds already has a pile gap
        // after the last pile: take that back, and leave only a small THING_GAP instead.
        holder.position.set(0, -row * ROW_GAP, z);
        const box = new THREE.Box3().setFromObject(holder);
        const width = box.max.x - box.min.x;
        let left = pastWalls(rowEnds[row] - PILE_GAP + THING_GAP, width, walls[row]);
        if (typeof thing.x === "number") left = firstX + thing.x;
        else rowEnds[row] = left + width + PILE_GAP; // the next unmoved thing goes after this one
        left = Math.max(firstX, Math.min(left, lastX - width));
        holder.position.x = left - box.min.x;
        world.add(holder);
        const old = thingsBefore.find(function (e) {
            return e.thing === thing;
        });
        const slide = old ? slideFrom(old, holder.position.x, -row * ROW_GAP) : { x: 0, y: 0 };
        const entry = {
            group: holder, index: t, thing: thing, row: row,
            restX: holder.position.x, restY: -row * ROW_GAP, restZ: z, lift: old ? old.lift : 0, pull: old ? old.pull : 0,
            slideX: slide.x, slideY: slide.y,
            left: left, width: width, min: firstX, max: lastX,
            box: new THREE.Box3().setFromObject(holder),
        };
        entry.parts = [entry]; // moved like a pile of one
        things.push(entry);
    });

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
    if (layout && document.body.classList.contains("at-home")) drawShelf3d(shelfItems(), []);
});

// ---------- Aiming the camera ----------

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
    const distance = radius / Math.sin(narrowest / 2);

    camera.position.copy(center).addScaledVector(VIEW, distance);
    controls.target.copy(center);
    controls.minDistance = 2;
    controls.maxDistance = distance * 3;
    controls.update();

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

// The text and buttons float over the left of the canvas (style.css). On wide screens the
// view is moved right by half their width, so the shelf sits in the middle of the space
// beside them. On small screens the text is across the top, so the view stays centred.
const TEXT_SPACE = 390; // px, from the left of the canvas to the right edge of the text

function textSpace() {
    return window.innerWidth > 760 ? TEXT_SPACE : 0;
}

// Make the drawing match the canvas's size on the page
function fitCanvas() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return; // not on screen yet
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Look through a window shifted left, so everything shows up shifted right
    camera.setViewOffset(width, height, -textSpace() / 2, 0, width, height);
    camera.updateProjectionMatrix();
}

window.addEventListener("resize", function () {
    fitCanvas();
    if (shelfLength) aimCamera();
});

// ---------- Animating, every frame ----------

let hovered = null; // the case the pointer is over
let hoveredThing = null; // the thing the pointer is over

renderer.setAnimationLoop(function () {
    if (!document.body.classList.contains("at-home")) return; // the store is covering the shelf

    const now = performance.now();
    for (const c of cases) {
        if (!c) continue;
        const held = dragging && dragging.moved && dragging.parts.includes(c);
        // Where this case wants to be. A case lying in a stack slides out a little when you
        // point at it, instead of lifting into the one above.
        // Picking whole piles: pointing at one case lifts its whole pile
        const pointed = c === hovered || (editing && pickMode === "pile" && hovered && c.pile === hovered.pile);
        let liftGoal = pointed && !c.flat ? LIFT : 0;
        if (held) liftGoal = 1.2; // what you're moving is held up a little
        let pullGoal = editing && picked.includes(c.index) ? PULL : 0;
        if (pointed && c.flat) pullGoal = Math.max(pullGoal, 3);

        // Move a fifth of the way there each frame: quick at first, then slowing down
        if (reduceMotion) {
            c.lift = liftGoal;
            c.pull = pullGoal;
        } else {
            c.lift += (liftGoal - c.lift) * 0.2;
            c.pull += (pullGoal - c.pull) * 0.2;
            if (now >= c.dropAt) {
                c.group.visible = true;
                c.drop *= 0.88;
            }
        }

        c.slideX -= c.slideX * SLIDE_EASE;
        c.slideY -= c.slideY * SLIDE_EASE;
        c.group.position.x = c.restX + c.slideX + (held ? dragging.dx : 0);
        c.group.position.y = c.restY + c.slideY + c.lift + c.drop + (held ? dragging.dy : 0);
        c.group.position.z = c.restZ + c.pull;
    }

    // Things move the same way: up when you point at them, out when they're picked.
    // Magazines lean on the lip, so a picked one rises a little instead of sliding out.
    for (const t of things) {
        const held = dragging && dragging.moved && dragging.parts.includes(t);
        const isPicked = editing && pickedThings.includes(t.index);
        const isMagazine = t.thing.kind === "magazine" || t.thing.kind === "pile";
        let liftGoal = t === hoveredThing ? 1.5 : 0;
        if (isPicked && isMagazine) liftGoal = Math.max(liftGoal, PICK_RISE);
        if (held) liftGoal = 1.2;
        const pullGoal = isPicked && !isMagazine ? PULL : 0;
        if (reduceMotion) {
            t.lift = liftGoal;
            t.pull = pullGoal;
        } else {
            t.lift += (liftGoal - t.lift) * 0.2;
            t.pull += (pullGoal - t.pull) * 0.2;
        }
        t.slideX -= t.slideX * SLIDE_EASE;
        t.slideY -= t.slideY * SLIDE_EASE;
        t.group.position.x = t.restX + t.slideX + (held ? dragging.dx : 0);
        t.group.position.y = t.restY + t.slideY + t.lift + (held ? dragging.dy : 0);
        t.group.position.z = t.restZ + t.pull;
    }

    controls.update();
    renderer.render(scene, camera);
    frameHovered();
});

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
    aim(event);
    const hits = raycaster.intersectObjects(world.children, true);
    let shelf = null;
    for (const hit of hits) {
        if (isClear(hit)) continue;
        const owner = ownerOf(hit.object);
        if (!owner) continue;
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

function showTip(event, title, hint) {
    const rect = roomEl.getBoundingClientRect();
    tip.innerHTML = "";
    const name = document.createElement("strong");
    name.textContent = title;
    tip.appendChild(name);
    if (hint) {
        const small = document.createElement("small");
        small.textContent = hint;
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
        const name = c.record.title + " · " + (c.record.artist || c.record.author || "");
        if (!editing) return showTip(event, name, "Click to play");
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
    if (what && what.thing && !editing) return showTip(event, thingName(what.thing.thing));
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
        return a.x + pileWidth(a.style, a.records.length) / 2 - (b.x + pileWidth(b.style, b.records.length) / 2);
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
                left = Math.max(shelfMin, Math.min(left, shelfMax - pileWidth(style, keys.length)));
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
        if (pile.style === "stacked") {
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
                run = { left: c === leaner ? c.box.min.x : c.restX - CASE_W / 2, records: [], leans: false };
                runs.push(run);
            }
            run.records.push(key);
            if (c === leaner) run.leans = true;
        }
        const shelf = layout.shelves[info.row];
        const at = shelf.piles.indexOf(pile);
        shelf.piles.splice.apply(shelf.piles, [at, 1].concat(runs.map(function (r) {
            return { style: r.leans ? "leaning" : "upright", records: r.records, x: r.left - shelfMin };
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

// R (shelf.js): the piles holding picked CDs go stacked → leaning → upright → stacked.
// They all take the style after the first one's, so mixed piles end up matching.
const RESTYLE_NEXT = { stacked: "leaning", leaning: "upright", upright: "stacked" };
function restylePicked() {
    const list = pickedPiles();
    if (list.length === 0) return;
    const style = RESTYLE_NEXT[list[0].pile.style] || "stacked";
    // Everything keeps where it is now, so only what has to move moves. (A thing that was never
    // moved sits just after the CDs, so without this it would follow them around.)
    for (const p of piles) p.pile.x = p.left - shelfMin;
    for (const t of things) t.thing.x = t.left - shelfMin;
    list.sort(function (a, b) {
        return a.left - b.left; // left to right, so each push is measured from where things are by then
    });
    for (const info of list) {
        const pile = info.pile;
        const count = pile.records.length;
        const oldLeft = pile.x;
        const oldRight = oldLeft + pileWidth(pile.style, count);
        const width = pileWidth(style, count);
        // Whatever is to its left on this shelf (or the shelf's end) is as far left as it can go,
        // keeping the gap it had
        let limit = 0;
        for (const p of piles) {
            if (p.row !== info.row || p.pile === pile) continue;
            const right = p.pile.x + pileWidth(p.pile.style, p.pile.records.length);
            if (right <= oldLeft + 0.01) limit = Math.max(limit, right + Math.min(PILE_GAP, oldLeft - right));
        }
        for (const t of things) {
            if (t.row !== info.row) continue;
            const right = t.thing.x + kindOf(t.thing).size;
            if (right <= oldLeft + 0.01) limit = Math.max(limit, right + Math.min(PILE_GAP, oldLeft - right));
        }
        // A stack and a row aren't the same width: keep the pile's middle where it was, so it
        // changes shape in place instead of seeming to slide along, unless that would run it into
        // what's on its left
        pile.style = style;
        pile.x = Math.max(limit, (oldLeft + oldRight) / 2 - width / 2);
        // If it's wider now, push what's to its right along by the difference, so nothing ends up
        // inside it
        const push = pile.x + width - oldRight;
        if (push > 0) {
            for (const p of piles) {
                if (p.row === info.row && p.pile !== pile && p.pile.x >= oldRight - 0.01) p.pile.x += push;
            }
            for (const t of things) {
                if (t.row === info.row && t.thing.x >= oldRight - 0.01) t.thing.x += push;
            }
        }
    }
    holdShelfLength();
    renderShelf([]); // shelf.js: saves and draws again (the same CDs stay picked)
    showWidth(); // shelf.js: the shelf may be longer now
}

// After piles change size where they stand (R and S), keep the shelves as long as they are.
// Everything's place is counted from the shelf's left end, and a shelf that fits itself to what's
// on it grows and shrinks from its middle, so letting it change would move that end and shift
// every pile. Only make it longer if something now runs past the end.
function holdShelfLength() {
    let extent = 0;
    layout.shelves.forEach(function (shelf, row) {
        for (const pile of shelf.piles) {
            if (typeof pile.x === "number") extent = Math.max(extent, pile.x + pileWidth(pile.style, pile.records.length));
        }
        for (const thing of layout.things) {
            if (thing.shelf === row && typeof thing.x === "number") extent = Math.max(extent, thing.x + kindOf(thing).size);
        }
    });
    if (extent > shelfMax - shelfMin) layout.width = Math.ceil((extent + 8) / WIDTH_STEP) * WIDTH_STEP;
    else if (typeof layout.width !== "number") layout.width = shelfLength;
}
window.restylePicked = restylePicked;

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
        const rightEdge = pile.x + pileWidth(pile.style, pile.records.length);
        pile.records = pile.records.filter(function (key) {
            return !out.includes(key);
        });
        const shelf = layout.shelves[info.row];
        const newPile = { style: pile.style, records: out, x: pile.x + pileWidth(pile.style, pile.records.length) + SPLIT_GAP };
        // Push what was to the right of the old pile along by however much wider the two halves are
        const push = newPile.x + pileWidth(newPile.style, out.length) - rightEdge;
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
    else if (hovered) canvas.style.cursor = "pointer";
    else canvas.style.cursor = "grab";
});

canvas.addEventListener("pointerleave", function () {
    hovered = null;
    hoveredThing = null;
    hideTip();
});

// While editing, clicking a case or a thing picks just it (shift-click adds to what's picked,
// or picks a run of CDs in one pile; double-click picks its whole pile), clicking a shelf chooses it for new piles, and clicking
// an empty spot unpicks everything. Otherwise clicking a CD plays it (player.js).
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
    if (what && what.case) {
        const c = what.case;
        if (!editing) {
            playRecord(owned[c.index]); // player.js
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
    if (!editing) return;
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

// This file loads after shelf.js. If the page opened at home, shelf.js tried to draw the
// shelf before this was ready, so draw it now.
if (document.body.classList.contains("at-home")) drawShelf3d(shelfItems(), []);
