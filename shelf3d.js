// Your shelf at home, in 3D, drawn with three.js (https://threejs.org).
// Clear plastic CD cases stand spine-out on a white wall shelf, with your books after them.
// Drag to turn the view, scroll to zoom, and point at a case to lift it.
//
// shelf.js decides what's on the shelf and calls drawShelf3d() whenever that changes.
// It also owns `editing` and `picked`, which this file reads to slide picked cases forward.
//
// The look follows tinycd (https://www.tinycd.app/).
// Lighting: "St Fagans Interior" HDRI by Poly Haven (https://polyhaven.com/a/st_fagans_interior), CC0.

import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.getElementById("shelf3d");
const listEl = document.getElementById("shelf");

// ---------- Sizes, in centimetres ----------

const CASE_W = 1.15;    // how thick a case is (the width of its spine)
const CASE_H = 12.5;    // how tall
const CASE_D = 14.2;    // how deep, from spine to back
const CASE_GAP = 0.05;  // space between cases
const ROW_MAX = 31;     // how much of a shelf (in cm) fills up before starting a new shelf below
const BOOK_GAP = 1.5;   // space between the last record and the first book

const SHELF_H = 2.6;    // thickness of the shelf
const SHELF_D = 19;     // depth of the shelf
const LIP_H = 4.2;      // the low lip along the back of the shelf
const LIP_D = 1.2;
const ROW_GAP = 27;     // from one shelf to the one below

const LIFT = 3.2;       // how far a case rises when you point at it
const PULL = 7;         // how far a picked case slides out toward you
const DROP = 22;        // how high a newly bought case falls from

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
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
sun.shadow.radius = 5;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);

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
const shelfWhite = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.75, envMapIntensity: 2.2 });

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

    const booklet = new THREE.Mesh(new THREE.PlaneGeometry(BOOKLET, BOOKLET), coverMaterial(record));
    booklet.rotation.y = Math.PI / 2; // face right
    booklet.position.set(front + 0.02, middle, bookletZ);

    const hinge = new THREE.Mesh(new THREE.PlaneGeometry(HINGE_W, TRAY_H), hingePlastic);
    hinge.rotation.y = Math.PI / 2;
    hinge.position.set(front + 0.02, middle, CASE_D / 2 - 0.15 - HINGE_W / 2);

    const spine = new THREE.Mesh(new THREE.PlaneGeometry(TRAY_W, TRAY_H - 0.2), spineMaterial(record));
    spine.position.set(0, middle, CASE_D / 2 + 0.02);

    const backCard = new THREE.Mesh(new THREE.PlaneGeometry(TRAY_D, TRAY_H), backCardMaterial(record));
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
function bookSize(book) {
    let n = 0;
    for (const ch of String(book.id)) n = (n * 31 + ch.charCodeAt(0)) % 100000;
    return {
        w: 1.8 + (n % 17) / 10,          // 1.8 to 3.4 cm thick
        h: 18.5 + ((n >> 3) % 23) / 10,  // 18.5 to 20.7 cm tall
        d: 13 + ((n >> 6) % 15) / 10,    // 13 to 14.4 cm deep
        hue: n % 360,
    };
}

const pagesMaterial = new THREE.MeshStandardMaterial({ color: 0xefe7d4, roughness: 0.95 });

// Each book's cover picture, loaded once. Google's pictures can't be used in 3D (Google
// doesn't allow it), so this asks Open Library for the cover with the same ISBN.
// Resolves to an Image, or null if there's no cover.
const bookCovers = {};
function loadBookCover(book) {
    if (!bookCovers[book.id]) {
        bookCovers[book.id] = new Promise(function (resolve) {
            if (!book.isbn) return resolve(null);
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = function () {
                resolve(img.width > 10 ? img : null);
            };
            img.onerror = function () {
                resolve(null);
            };
            img.src = "https://covers.openlibrary.org/b/isbn/" + book.isbn + "-L.jpg?default=false";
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

// A thick white plank with a low lip along the back. Its top is at y = 0.
function makeShelf(length) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(length, SHELF_H, SHELF_D), shelfWhite);
    plank.position.y = -SHELF_H / 2;

    const lip = new THREE.Mesh(new THREE.BoxGeometry(length, LIP_H, LIP_D), shelfWhite);
    lip.position.set(0, LIP_H / 2, -SHELF_D / 2 + LIP_D / 2);

    plank.castShadow = true;
    plank.receiveShadow = true;
    lip.castShadow = true;
    lip.receiveShadow = true;

    const shelf = new THREE.Group();
    shelf.add(plank, lip);
    return shelf;
}

// ---------- Putting your records and books on the shelf ----------

function isBook(item) {
    return item.kind === "book" || item.author !== undefined;
}

// Every case and book on the shelf, each with how far it's lifted, pulled out and still to drop
let cases = [];
let shelfLength = 0;
let shelfRows = 0;

function drawShelf3d(items, justBought) {
    fitCanvas();
    world.clear();
    cases = [];

    // Build each case or book, and work out where it stands: left to right along a shelf,
    // moving down to a new shelf when this one is full. Books start a little after the records.
    const groups = [];
    const spots = []; // { row, x } for each one, x being its left edge
    let row = 0;
    let x = 0;
    let longest = 0;
    for (let i = 0; i < items.length; i++) {
        const book = isBook(items[i]);
        const group = book ? makeBook(items[i]) : makeCase(items[i]);
        const width = book ? group.userData.width : CASE_W;
        if (book && i > 0 && !isBook(items[i - 1])) x += BOOK_GAP;
        if (x > 0 && x + width > ROW_MAX) {
            row++;
            x = 0;
        }
        groups.push(group);
        spots.push({ row: row, x: x, width: width });
        x += width + CASE_GAP;
        longest = Math.max(longest, x);
    }

    const rows = row + 1;
    // The shelf grows with your collection. The cases and books fill about its left third.
    const length = Math.max(40, longest * 2.2 + 8);
    const firstX = -length / 2 + 4; // where the first one stands
    const backZ = -SHELF_D / 2 + LIP_D + 0.4; // everything is pushed back against the lip

    for (let r = 0; r < rows; r++) {
        const shelf = makeShelf(length);
        shelf.position.y = -r * ROW_GAP;
        world.add(shelf);
    }

    let newOnes = 0;
    for (let i = 0; i < items.length; i++) {
        const group = groups[i];
        const spot = spots[i];
        group.userData.index = i; // so a click on any part knows which one it is
        group.position.x = firstX + spot.x + spot.width / 2;
        world.add(group);

        // New ones start up in the air, each a little higher than the last, and fall into place
        let drop = 0;
        if (justBought.includes(items[i]) && !reduceMotion) {
            drop = DROP + newOnes * 8;
            newOnes++;
        }
        const depth = isBook(items[i]) ? group.userData.depth : CASE_D;
        cases.push({ group: group, index: i, restY: -spot.row * ROW_GAP, restZ: backZ + depth / 2, lift: 0, pull: 0, drop: drop });
    }

    // Only re-aim the camera when the shelf changes size, so adding or removing
    // a case doesn't jump the view around
    if (length !== shelfLength || rows !== shelfRows) {
        shelfLength = length;
        shelfRows = rows;
        aimCamera();
    }
}
window.drawShelf3d = drawShelf3d; // so shelf.js can call it

// ---------- Aiming the camera ----------

// Look at the shelves from the front-right, a little above, and back off until they fit
const VIEW = new THREE.Vector3(0.62, 0.26, 1).normalize();

function aimCamera() {
    // A box around all the shelves, tall enough for a lifted case
    const box = new THREE.Box3(
        new THREE.Vector3(-shelfLength / 2, -(shelfRows - 1) * ROW_GAP - SHELF_H, -SHELF_D / 2),
        new THREE.Vector3(shelfLength / 2, (cases.some(function (c) { return c.group.userData.width; }) ? 21 : CASE_H) + LIFT, SHELF_D / 2)
    );
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;

    // How far away the camera must be to fit a ball that size, up-down and side to side
    const upDownAngle = THREE.MathUtils.degToRad(camera.fov);
    const sideAngle = 2 * Math.atan(Math.tan(upDownAngle / 2) * camera.aspect);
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

// Make the drawing match the canvas's size on the page
function fitCanvas() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return; // not on screen yet
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

window.addEventListener("resize", function () {
    fitCanvas();
    if (shelfLength) aimCamera();
});

// ---------- Animating, every frame ----------

let hovered = null; // the case the pointer is over

renderer.setAnimationLoop(function () {
    if (!document.body.classList.contains("at-home")) return; // the store is covering the shelf

    for (const c of cases) {
        // Where this case wants to be
        const liftGoal = c === hovered ? LIFT : 0;
        const pullGoal = editing && picked.includes(c.index) ? PULL : 0;

        // Move a fifth of the way there each frame: quick at first, then slowing down
        if (reduceMotion) {
            c.lift = liftGoal;
            c.pull = pullGoal;
        } else {
            c.lift += (liftGoal - c.lift) * 0.2;
            c.pull += (pullGoal - c.pull) * 0.2;
            c.drop *= 0.85;
        }

        c.group.position.y = c.restY + c.lift + c.drop;
        c.group.position.z = c.restZ + c.pull;
    }

    controls.update();
    renderer.render(scene, camera);
});

// ---------- Pointing and clicking ----------

const raycaster = new THREE.Raycaster();

// Which case is under the pointer, or null
function caseAt(event) {
    const rect = canvas.getBoundingClientRect();
    // The pointer's position on the canvas, from -1 to 1 each way
    const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    // Shoot a ray from the camera through the pointer, and see what it hits first
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(world.children, true);
    if (hits.length === 0) return null;
    const index = hits[0].object.parent.userData.index; // each part's parent is its case
    if (index === undefined) return null; // hit the shelf, not a case
    return cases[index];
}

// While you're dragging to turn the view, cases don't lift
let turning = false;
controls.addEventListener("start", function () {
    turning = true;
    hovered = null;
});
controls.addEventListener("end", function () {
    turning = false;
});

canvas.addEventListener("pointermove", function (event) {
    if (!turning) hovered = caseAt(event);
    if (turning) canvas.style.cursor = "grabbing";
    else if (hovered && editing) canvas.style.cursor = "pointer";
    else canvas.style.cursor = "grab";
});

canvas.addEventListener("pointerleave", function () {
    hovered = null;
});

// While editing, clicking a case picks it. A drag to turn the view isn't a click,
// so check the pointer barely moved between pressing and letting go.
let pressedAt = null;
canvas.addEventListener("pointerdown", function (event) {
    pressedAt = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("click", function (event) {
    if (!editing || !pressedAt) return;
    const moved = Math.abs(event.clientX - pressedAt.x) + Math.abs(event.clientY - pressedAt.y);
    if (moved > 5) return;
    const c = caseAt(event);
    if (c) togglePick(c.index); // in shelf.js
});

// Tabbing through the hidden list of buttons lifts the matching case
listEl.addEventListener("focusin", function (event) {
    const buttons = Array.from(listEl.children);
    hovered = cases[buttons.indexOf(event.target)] || null;
});
listEl.addEventListener("focusout", function () {
    hovered = null;
});

// ---------- Start ----------

// This file loads after shelf.js. If the page opened at home, shelf.js tried to draw the
// shelf before this was ready, so draw it now.
if (document.body.classList.contains("at-home")) drawShelf3d(shelfItems(), []);
