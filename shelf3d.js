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

const canvas = document.getElementById("shelf3d");
const listEl = document.getElementById("shelf");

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
const shelfChosen = new THREE.MeshStandardMaterial({ color: 0xb8a68a, roughness: 0.75, envMapIntensity: 1.6 }); // the shelf new piles go on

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

for (const { file, size: realSize, turn } of modelFiles) {
    new GLTFLoader().load(file, function (gltf) {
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

// ---------- Putting your records on the shelf ----------
//
// shelf.js keeps `layout`: shelves, top to bottom, each with piles of records, left to right.
// A pile is "upright" (standing in a row), "leaning" (a row with the last one leaning on the
// rest) or "stacked" (lying flat, one on top of the other).

const PILE_GAP = 2.5;           // space between piles on a shelf
const SPARE_ROOM = 1;           // the shelf is this many times as long as what's on it (plus its ends)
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
let shelfRows = 0;
let tallest = CASE_H;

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
function placePiles(piles, min, max) {
    let x = min;
    const lefts = [];
    for (const pile of piles) {
        const width = pileWidth(pile.style, pile.records.length);
        let left = x;
        if (typeof pile.x === "number") left = Math.max(min, Math.min(min + pile.x, max - width));
        lefts.push(left);
        x = left + width + PILE_GAP;
    }
    return lefts;
}

// A small, steady wobble for each case in a stack, so it looks put down by hand.
// The same case always gets the same wobble.
function wobble(n) {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x) - 0.5; // -0.5 to 0.5
}

function drawShelf3d(items, justBought) {
    fitCanvas();
    world.clear();
    const before = cases; // so a case that's still there keeps how far it's lifted and pulled out
    cases = [];
    things = [];
    shelves = [];
    piles = [];

    // Which record each key stands for
    const byKey = {};
    for (let i = 0; i < items.length; i++) byKey[recordKey(items[i])] = i;

    // The shelf grows with your fullest shelf: just long enough for everything on it side by
    // side. Anything moved past the end is kept on the shelf (see placePiles and the things).
    let fullest = 0;
    layout.shelves.forEach(function (shelf, row) {
        let x = 0;
        for (const pile of shelf.piles) {
            const width = pileWidth(pile.style, pile.records.length);
            x += width + PILE_GAP;
        }
        for (const thing of layout.things) {
            if (thing.shelf !== row) continue;
            x += kindOf(thing).size + PILE_GAP;
        }
        fullest = Math.max(fullest, x);
    });
    const rows = layout.shelves.length;
    // You can set it in the edit menu (layout.width), even shorter than what's on it
    const needed = Math.max(28, fullest * SPARE_ROOM + 8);
    const length = typeof layout.width === "number" ? layout.width : needed;
    window.shelfSize = { length: length, needed: needed }; // so shelf.js can show and step the width
    const firstX = -length / 2 + 4; // where the first pile starts
    const lastX = length / 2 - 4;   // piles and things you move stay between firstX and this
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

        // New ones start up in the air, each a little higher than the last, and fall into place
        let drop = 0;
        if (justBought.includes(record) && !reduceMotion) {
            drop = DROP + newOnes * 8;
            newOnes++;
        }
        const old = before[index] && recordKey(before[index].record) === recordKey(record) ? before[index] : null;
        cases[index] = {
            group: holder, index: index, record: record, pile: pileInfo, flat: flat,
            restX: x, restY: shelfY, restZ: restZ,
            lift: old ? old.lift : 0, pull: old ? old.pull : 0, drop: drop,
        };
        pileInfo.parts.push(cases[index]);
    }

    layout.shelves.forEach(function (shelf, row) {
        const shelfY = -row * ROW_GAP;
        const plank = makeShelf(length);
        plank.position.y = shelfY;
        plank.userData.shelf = row;
        plank.children.forEach(function (part) {
            part.userData.shelf = row; // so a click on the plank or its lip knows which shelf
        });
        world.add(plank);
        shelves.push(plank);

        const lefts = placePiles(shelf.piles, firstX, lastX);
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
        let left = rowEnds[row] - PILE_GAP + THING_GAP;
        if (typeof thing.x === "number") left = firstX + thing.x;
        else rowEnds[row] = left + width + PILE_GAP; // the next unmoved thing goes after this one
        left = Math.max(firstX, Math.min(left, lastX - width));
        holder.position.x = left - box.min.x;
        world.add(holder);
        const entry = {
            group: holder, index: t, thing: thing, row: row,
            restX: holder.position.x, restY: -row * ROW_GAP, restZ: z, lift: 0, pull: 0,
            left: left, width: width, min: firstX, max: lastX,
        };
        entry.parts = [entry]; // moved like a pile of one
        things.push(entry);
    });

    // Only re-aim the camera when the shelves change size, so adding or removing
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
        new THREE.Vector3(shelfLength / 2, tallest + LIFT, SHELF_D / 2)
    );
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

    // While editing, the shelf new piles go on is a little darker
    shelves.forEach(function (plank, row) {
        const material = editing && row === targetShelf ? shelfChosen : shelfWhite;
        for (const part of plank.children) part.material = material;
    });

    for (const c of cases) {
        // Where this case wants to be. A case lying in a stack slides out a little when you
        // point at it, instead of lifting into the one above.
        let liftGoal = c === hovered && !c.flat ? LIFT : 0;
        if (dragging && dragging.item === c.pile) liftGoal = 1.2; // a pile you're moving is held up a little
        let pullGoal = editing && picked.includes(c.index) ? PULL : 0;
        if (c === hovered && c.flat) pullGoal = Math.max(pullGoal, 3);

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

    // Things move the same way: up when you point at them, out when they're picked
    for (const t of things) {
        let liftGoal = t === hoveredThing ? 1.5 : 0;
        if (dragging && dragging.item === t) liftGoal = 1.2; // held up a little while you move it
        const pullGoal = editing && pickedThings.includes(t.index) ? PULL : 0;
        if (reduceMotion) {
            t.lift = liftGoal;
            t.pull = pullGoal;
        } else {
            t.lift += (liftGoal - t.lift) * 0.2;
            t.pull += (pullGoal - t.pull) * 0.2;
        }
        t.group.position.y = t.restY + t.lift;
        t.group.position.z = t.restZ + t.pull;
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

// Which thing is under the pointer, or null
function thingAt(event) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(world.children, true);
    if (hits.length === 0) return null;
    // A model is made of many small parts inside each other: go up from the part that
    // was hit until we reach the holder, which knows which thing it is
    let part = hits[0].object;
    while (part && part.userData.thing === undefined) part = part.parent;
    if (!part) return null; // hit a case or the shelf, not a thing
    for (const t of things) {
        if (t.index === part.userData.thing) return t;
    }
    return null;
}

// Which shelf is under the pointer (0 is the top one), or null
function shelfAt(event) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(world.children, true);
    if (hits.length === 0) return null;
    const row = hits[0].object.userData.shelf;
    return row === undefined ? null : row;
}

// While you're dragging to turn the view, cases don't lift
let turning = false;
controls.addEventListener("start", function () {
    turning = true;
    hovered = null;
    hoveredThing = null;
});
controls.addEventListener("end", function () {
    turning = false;
});

// ---------- Moving piles and things ----------
//
// While editing, press on a case or a thing and drag sideways to slide it (a case brings its
// whole pile) along the shelf. They go right through each other. A press that doesn't move is
// still a click, which picks it. shelf.js keeps where each one is, in pile.x and thing.x.
//
// A pile (from `piles`) or a thing (from `things`) is moved the same way: each has its shelf
// (row), where it starts (left), its width, how far it can go (min, max), and its parts, which
// each have a group to slide and where that group rests (restX).

let dragging = null; // { item, z, startX, newLeft, from, moved }

// Where along the shelf (x) the pointer is, on a wall through the cases' spines
const spineWall = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
function shelfXAt(event, z) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    spineWall.constant = -z;
    const hit = raycaster.ray.intersectPlane(spineWall, new THREE.Vector3());
    return hit ? hit.x : null;
}

// Slide a pile or thing so it starts at `left` (only on screen, until it's let go)
function showItemAt(item, left) {
    for (const part of item.parts) part.group.position.x = part.restX + left - item.left;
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
        const shelf = layout.shelves[row];
        for (const p of piles) {
            if (p.row !== row) continue;
            const left = newLefts.has(p) ? newLefts.get(p) : p.left;
            p.pile.x = left - p.min;
        }
        // Keep them in order left to right (new records join the last one)
        shelf.piles.sort(function (a, b) {
            return a.x + pileWidth(a.style, a.records.length) / 2 - (b.x + pileWidth(b.style, b.records.length) / 2);
        });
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

// Arrow keys on a record's hidden button (shelf.js) nudge its pile
function nudgePile(index, by) {
    if (cases[index]) moveItems([cases[index].pile], by);
}
window.nudgePile = nudgePile;

// The ‹ › Move buttons and the arrow keys (shelf.js) move what's picked: the picked CDs'
// piles, and the picked things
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

// Capture: runs before OrbitControls sees the press, so the view doesn't turn while moving
canvas.addEventListener(
    "pointerdown",
    function (event) {
        if (!editing || event.button !== 0) return;
        const c = caseAt(event);
        const item = c ? c.pile : thingAt(event);
        if (!item) return;
        const z = c ? c.restZ : item.restZ;
        const x = shelfXAt(event, z);
        if (x === null) return;
        controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
        dragging = { item: item, z: z, startX: x, newLeft: item.left, from: { x: event.clientX, y: event.clientY }, moved: false };
    },
    { capture: true }
);

function stopDragging() {
    if (!dragging) return;
    const d = dragging;
    dragging = null;
    controls.enabled = true;
    if (d.moved) placeItems(new Map([[d.item, d.newLeft]]));
    else showItemAt(d.item, d.item.left);
}
canvas.addEventListener("pointerup", stopDragging);
canvas.addEventListener("pointercancel", stopDragging);

canvas.addEventListener("pointermove", function (event) {
    if (dragging) {
        const d = dragging;
        if (Math.abs(event.clientX - d.from.x) + Math.abs(event.clientY - d.from.y) > 5) d.moved = true;
        const x = shelfXAt(event, d.z);
        if (d.moved && x !== null) {
            const item = d.item;
            d.newLeft = Math.max(item.min, Math.min(item.left + x - d.startX, item.max - item.width));
            showItemAt(item, d.newLeft);
        }
        hovered = null;
        hoveredThing = null;
        canvas.style.cursor = "grabbing";
        return;
    }
    if (!turning) {
        hovered = caseAt(event);
        hoveredThing = editing ? thingAt(event) : null; // things only react while editing
    }
    if (turning) canvas.style.cursor = "grabbing";
    else if (editing && (hovered || hoveredThing)) canvas.style.cursor = "ew-resize"; // press and drag to move it
    else if (hovered || hoveredThing || (editing && shelfAt(event) !== null)) canvas.style.cursor = "pointer";
    else canvas.style.cursor = "grab";
});

canvas.addEventListener("pointerleave", function () {
    hovered = null;
    hoveredThing = null;
});

// While editing, clicking a case or a thing picks it, and clicking a shelf chooses it for new piles.
// Otherwise clicking a CD plays it (player.js).
// A drag to turn the view isn't a click,
// so check the pointer barely moved between pressing and letting go.
let pressedAt = null;
canvas.addEventListener("pointerdown", function (event) {
    pressedAt = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("click", function (event) {
    if (!pressedAt) return;
    const moved = Math.abs(event.clientX - pressedAt.x) + Math.abs(event.clientY - pressedAt.y);
    if (moved > 5) return;
    const c = caseAt(event);
    if (c) {
        if (editing) togglePick(c.index); // in shelf.js
        else playRecord(owned[c.index]); // player.js
        return;
    }
    if (editing) {
        const t = thingAt(event);
        if (t) {
            toggleThingPick(t.index); // in shelf.js
            return;
        }
        const row = shelfAt(event);
        if (row !== null) chooseShelf(row); // in shelf.js
    }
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
