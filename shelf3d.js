// Your shelf at home, in real 3D (three.js): clear plastic jewel cases standing
// spine-out on a thick white wall shelf. Hover a case to lift it.
//
// The look follows tinycd (https://www.tinycd.app/): the reflections come from one
// indoor HDRI used as the environment map, and the plastic is a clearcoat layer
// with its own slightly rippled normal map. Everything here is built from boxes.
//
// Lighting: "St Fagans Interior" HDRI by Poly Haven (https://polyhaven.com/a/st_fagans_interior), CC0.
//
// shelf.js still builds a list of buttons, one per record (hidden from view once this
// scene is running, so keyboards and screen readers keep working), and tells this file
// what's on the shelf by firing a "shelf-change" event.

import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { getTracks } from "./api.js";

const canvas = document.getElementById("shelf3d");
const listEl = document.getElementById("shelf");

const HDRI = "https://cdn.jsdelivr.net/gh/pmndrs/drei-assets@master/hdri/st_fagans_interior_1k.hdr";

// Sizes in centimetres. A jewel case stands 12.5 tall, 14.2 deep and 1 thick.
const CASE_T = 1.15; // a touch over a real case's 1.04, so the edges and rim read at shelf distance
const CASE_H = 12.5;
const CASE_D = 14.2;
const CASE_GAP = 0.05;
const PER_SHELF = 26;
const SHELF_MIN_L = 40; // the shelf grows with your collection, up to a full row
const SHELF_T = 2.6;
const SHELF_D = 19;
const LIP_H = 4.2;
const LIP_T = 1.2;
const ROW_GAP = 27;   // from one shelf to the one below
const LIFT = 3.2;     // how far a case rises when you point at it
const DROP = 22;      // how far a new case falls from when it arrives
const DROP_TIME = 650;
const PULL = 7;       // how far a case slides out toward you when you pick it to remove

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Renderer, scene, camera ----------

// Logarithmic depth keeps layers a fraction of a millimetre apart from flickering through each
// other (z-fighting), even with the camera allowed right up close and far away
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff); // same as the white card, so clear edges show white behind them
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 2000); // near enough to zoom right up close

// Reflections: start with a simple studio room straight away, then swap in the HDRI once it arrives
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
new RGBELoader().load(
    HDRI,
    function (hdr) {
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        hdr.dispose();
        requestRender();
    },
    undefined,
    function (error) {
        console.warn("Couldn't load the HDRI, keeping the studio lighting", error);
    }
);

// Lit almost entirely by the HDRI. This one soft light is only there to cast shadows onto the shelf
const sun = new THREE.DirectionalLight(0xffffff, 0.45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 5;
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);

const world = new THREE.Group();
scene.add(world);

// ---------- Materials ----------

// The clearcoat's own normal map: a faint, uneven ripple so reflections waver a little
// instead of being mirror-perfect, like real moulded plastic
function makeRippleMap() {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const image = ctx.createImageData(size, size);
    const height = (x, y) => Math.sin(x * 0.07 + 1.7 * Math.sin(y * 0.031)) + 0.6 * Math.sin(y * 0.11 + x * 0.023);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (height(x + 1, y) - height(x - 1, y)) * 0.5;
            const dy = (height(x, y + 1) - height(x, y - 1)) * 0.5;
            const len = Math.hypot(dx, dy, 1);
            const i = (y * size + x) * 4;
            const scuff = (Math.random() - 0.5) * 10;
            image.data[i] = 128 + (-dx / len) * 127 + scuff;
            image.data[i + 1] = 128 + (-dy / len) * 127 + scuff;
            image.data[i + 2] = 128 + (1 / len) * 127;
            image.data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(c);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

const ripple = makeRippleMap();

// Clear polystyrene, for the case's lid and back. It draws only what glass adds: the room
// reflected on top (base sheen plus a sharper clearcoat with its own slight ripple), and
// a little dimming of whatever is behind. The booklet underneath is the real one, seen
// straight through. (This is the classic glass trick: reflections added on top, the
// background darkened a touch. Real transmission re-renders the scene into a texture and
// broke up into blocky squares when the camera turned.)
const clearPlastic = new THREE.MeshPhysicalMaterial({
    color: 0x000000,          // glass has no colour of its own here, only reflections
    metalness: 0,
    roughness: 0.05,
    specularIntensity: 0.25,  // the base sheen stays faint so it doesn't wash the artwork out...
    clearcoat: 1,             // ...and the clearcoat carries the soft streak of light
    clearcoatRoughness: 0.14,
    clearcoatNormalMap: ripple,
    clearcoatNormalScale: new THREE.Vector2(0.06, 0.06),
    envMapIntensity: 0.6,     // the lobby's window is bright; at grazing angles more than this turns the cover silver
    transparent: true,
    opacity: 0.18,            // how much the plastic dims what's behind it
    depthWrite: false,
    // reflection + background * (1 - opacity): reflections are added at full strength
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
});

// The lid's edges: thick clear plastic seen end-on reads pale grey-green, with a bright glint
const plasticEdge = new THREE.MeshPhysicalMaterial({
    color: 0xd3dbd7,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4,
});
// Box faces: +x, -x (the clear front and back), then the four edges
const lidFaces = [clearPlastic, clearPlastic, plasticEdge, plasticEdge, plasticEdge, plasticEdge];

// Printed paper (booklet, spine card): matte, a touch grey from the light the plastic swallows
function paper(map) {
    return new THREE.MeshStandardMaterial({ map, color: 0xc8c8ca, roughness: 0.7, envMapIntensity: 0.85 });
}

// The black disc tray inside the case
const tray = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.5 });

// The disc itself: only its silver edge peeks out beside the hinge
const disc = new THREE.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 1, roughness: 0.18 });

// The case's black hinge: a wide strip down the front by the spine, with fine moulded ribs
function makeRibMap() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 4;
    const ctx = c.getContext("2d");
    for (let x = 0; x < c.width; x++) {
        const shade = 128 + Math.sin((x / c.width) * Math.PI * 2 * 30) * 110;
        ctx.fillStyle = `rgb(${shade}, 128, 255)`; // a normal map leaning left and right
        ctx.fillRect(x, 0, 1, c.height);
    }
    return new THREE.CanvasTexture(c);
}
const hinge = new THREE.MeshPhysicalMaterial({
    color: 0x060607,
    roughness: 0.5,
    normalMap: makeRibMap(),
    normalScale: new THREE.Vector2(0.55, 0.55),
    clearcoat: 0.4,
    clearcoatRoughness: 0.15,
    envMapIntensity: 0.6,
});
// The lobby is dim, so the shelf takes more of it to stay white
const shelfWhite = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.75, envMapIntensity: 2.2 }); // a warm off-white, like tinycd's

const textureLoader = new THREE.TextureLoader();
textureLoader.setCrossOrigin("anonymous");

function coverUrl(record, size) {
    return record.cover.replace(/\/\d+x\d+bb\./, "/" + size + "x" + size + "bb.");
}

function coverMaterial(record) {
    const texture = textureLoader.load(coverUrl(record, 600), requestRender);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return paper(texture);
}

// Shorten text with an ellipsis until it fits
function fit(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    while (text.length > 1 && ctx.measureText(text + "…").width > width) text = text.slice(0, -1);
    return text + "…";
}

// The spine: a strip down the middle of the cover, darkened, with the title and artist running down it
function spineMaterial(record) {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 1280;
    const ctx = c.getContext("2d");
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;

    function draw(img) {
        ctx.fillStyle = "#2b2b30";
        ctx.fillRect(0, 0, c.width, c.height);
        if (img) {
            const strip = img.width * 0.08;
            ctx.drawImage(img, (img.width - strip) / 2, 0, strip, img.height, 0, 0, c.width, c.height);
            ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
            ctx.fillRect(0, 0, c.width, c.height);
        }
        // Text runs top to bottom, read with your head tilted right
        ctx.save();
        ctx.translate(c.width / 2, 70);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = "#fff";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
        ctx.shadowBlur = 4;
        ctx.font = "bold 40px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        const title = fit(ctx, record.title, 700);
        ctx.fillText(title, 0, 0);
        const used = ctx.measureText(title).width + 36;
        ctx.font = "34px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        ctx.globalAlpha = 0.8;
        ctx.fillText(fit(ctx, record.artist, c.height - 140 - used), used, 0);
        ctx.restore();
        texture.needsUpdate = true;
        requestRender();
    }

    draw(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () { draw(img); };
    img.src = coverUrl(record, 600);
    return paper(texture);
}

// The back card behind the clear back: the album's colour, with its tracklist from the store.
// Tracklists are fetched once per album and kept, since the shelf is rebuilt on every visit home.
const tracklists = new Map();
function tracksFor(record) {
    if (!record.id) return Promise.resolve([]);
    if (!tracklists.has(record.id)) {
        tracklists.set(record.id, getTracks(record.id).catch(() => []));
    }
    return tracklists.get(record.id);
}

function backCardMaterial(record) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = Math.round(1024 * TRAY_H / TRAY_D);
    const ctx = c.getContext("2d");
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    let colour = "rgb(28, 28, 32)";
    let tracks = [];

    function draw() {
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "bold 44px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        ctx.fillText(fit(ctx, record.title, c.width - 160), c.width / 2, 70);
        ctx.font = "30px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        ctx.globalAlpha = 0.7;
        ctx.fillText(fit(ctx, record.artist, c.width - 160), c.width / 2, 126);
        ctx.globalAlpha = 1;

        // Tracklist: as many lines as fit, in one or two columns
        const top = 210;
        const bottom = c.height - 120;
        const columns = tracks.length > 14 ? 2 : 1;
        const perColumn = Math.ceil(tracks.length / columns);
        const line = Math.min(38, (bottom - top) / Math.max(perColumn, 1));
        ctx.font = Math.round(line * 0.66) + "px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        tracks.forEach(function (track, i) {
            const col = Math.floor(i / perColumn);
            const x = columns === 1 ? c.width / 2 : c.width * (col === 0 ? 0.28 : 0.72);
            const width = columns === 1 ? c.width - 240 : c.width * 0.4;
            ctx.fillText(fit(ctx, (i + 1) + ". " + track.title, width), x, top + (i % perColumn) * line);
        });

        ctx.font = "20px -apple-system, 'Helvetica Neue', Arial, sans-serif";
        ctx.globalAlpha = 0.45;
        ctx.fillText([record.year, record.genre].filter(Boolean).join(" · "), c.width / 2, c.height - 80);
        ctx.globalAlpha = 1;
        texture.needsUpdate = true;
        requestRender();
    }

    draw();
    // Take the card's colour from the cover: its average, darkened so the text reads
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
        const tiny = document.createElement("canvas");
        tiny.width = tiny.height = 1;
        const t = tiny.getContext("2d");
        t.drawImage(img, 0, 0, 1, 1);
        const [r, g, b] = t.getImageData(0, 0, 1, 1).data;
        colour = `rgb(${Math.round(r * 0.45)}, ${Math.round(g * 0.45)}, ${Math.round(b * 0.45)})`;
        draw();
    };
    img.src = coverUrl(record, 100);
    tracksFor(record).then(function (list) { tracks = list; draw(); });

    return paper(texture);
}

// ---------- Geometry (shared by every case and shelf) ----------

// A jewel case in layers, front (+x) to back: a clear lid, the booklet lying on a black
// tray with the hinge down the spine side, and a clear back. The lid is a little bigger
// than the booklet, so a clear rim shows round it, and its edges show the layers.
const LID_T = 0.16;
const TRAY_T = CASE_T - LID_T * 2;
const HINGE_W = 1.45;      // a real hinge is about 14 mm; the booklet leaves a thin clear rim beyond
const BOOKLET = 12;          // a CD booklet is 12 cm square
const GAP = 0.12;            // between the hinge and the booklet, where the disc's edge shows
const bookletZ = CASE_D / 2 - HINGE_W - GAP - BOOKLET / 2;

const lidGeo = new THREE.BoxGeometry(LID_T, CASE_H, CASE_D);
// The tray only spans the hinge and booklet, so a rim of clear plastic shows beyond it
const TRAY_H = BOOKLET + 0.15;
const TRAY_D = 0.15 + HINGE_W + GAP + BOOKLET + 0.1;
const trayZ = CASE_D / 2 - TRAY_D / 2;
const trayGeo = new THREE.BoxGeometry(TRAY_T, TRAY_H, TRAY_D);
const bookletGeo = new THREE.PlaneGeometry(BOOKLET, BOOKLET).rotateY(Math.PI / 2);   // faces +x
const hingeGeo = new THREE.PlaneGeometry(HINGE_W, CASE_H - 0.3).rotateY(Math.PI / 2); // faces +x
const discGeo = new THREE.CylinderGeometry(5.9, 5.9, 0.01, 64).rotateZ(Math.PI / 2);  // lies flat, facing +x
const spineGeo = new THREE.PlaneGeometry(TRAY_T, TRAY_H - 0.2);                       // faces +z
const backCardGeo = new THREE.PlaneGeometry(TRAY_D, TRAY_H).rotateY(-Math.PI / 2);   // faces -x

// One jewel case, standing on its bottom edge, spine towards you (+z), front cover facing right (+x)
function makeCase(record) {
    const group = new THREE.Group();
    const y = CASE_H / 2;
    const front = TRAY_T / 2; // the tray's front face, where the booklet lies

    const inside = new THREE.Mesh(trayGeo, tray);
    inside.position.set(0, y, trayZ);

    const cd = new THREE.Mesh(discGeo, disc);
    cd.position.set(front + 0.009, y, bookletZ + 0.5); // on the tray, under the booklet, nudged towards the hinge

    const booklet = new THREE.Mesh(bookletGeo, coverMaterial(record));
    booklet.position.set(front + 0.02, y, bookletZ);

    const hingeStrip = new THREE.Mesh(hingeGeo, hinge);
    hingeStrip.position.set(front + 0.02, y, CASE_D / 2 - 0.15 - HINGE_W / 2);
    hingeStrip.scale.y = TRAY_H / (CASE_H - 0.3);

    const spine = new THREE.Mesh(spineGeo, spineMaterial(record));
    spine.position.set(0, y, CASE_D / 2 + 0.02);

    const backCard = new THREE.Mesh(backCardGeo, backCardMaterial(record));
    backCard.position.set(-front - 0.02, y, trayZ);

    const lid = new THREE.Mesh(lidGeo, lidFaces);
    lid.position.set(CASE_T / 2 - LID_T / 2, y, 0);
    const back = new THREE.Mesh(lidGeo, lidFaces);
    back.position.set(-CASE_T / 2 + LID_T / 2, y, 0);

    for (const part of [inside, booklet, hingeStrip, spine, backCard]) {
        part.castShadow = true;
        part.receiveShadow = true;
    }
    group.add(inside, cd, booklet, hingeStrip, spine, backCard, lid, back);
    return group;
}

function makeShelf(length) {
    const group = new THREE.Group();
    const plank = new THREE.Mesh(new THREE.BoxGeometry(length, SHELF_T, SHELF_D), shelfWhite);
    plank.position.y = -SHELF_T / 2;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(length, LIP_H, LIP_T), shelfWhite);
    lip.position.set(0, LIP_H / 2, -SHELF_D / 2 + LIP_T / 2);
    for (const part of [plank, lip]) {
        part.castShadow = true;
        part.receiveShadow = true;
    }
    group.add(plank, lip);
    return group;
}

// ---------- Building the shelf from what you own ----------

let cases = [];       // { group, record, restY, restZ, lift, liftTarget, pull, pullTarget, dropStart }
let pickables = [];   // meshes the pointer can hit, each knowing its case

function build(owned, justBought) {
    // Each shelf has its own length, so free the old ones' geometry before rebuilding
    for (const child of world.children) {
        if (child.userData.isShelf) child.traverse((part) => part.geometry && part.geometry.dispose());
    }
    world.clear();
    cases = [];
    pickables = [];

    const rows = Math.max(1, Math.ceil(owned.length / PER_SHELF));
    const perRow = Math.min(Math.max(owned.length, 1), PER_SHELF);
    // Cases take up about the left third, leaving the rest of the shelf open like tinycd's
    const length = Math.max(SHELF_MIN_L, perRow * (CASE_T + CASE_GAP) * 2.2 + 8);
    const caseZ = -SHELF_D / 2 + LIP_T + 0.4 + CASE_D / 2; // pushed back against the lip
    const firstCaseX = -length / 2 + 4;
    const now = performance.now();
    let arriving = 0;

    for (let r = 0; r < rows; r++) {
        const shelf = makeShelf(length);
        shelf.userData.isShelf = true;
        shelf.position.y = -r * ROW_GAP;
        world.add(shelf);
    }

    owned.forEach(function (record, i) {
        const row = Math.floor(i / PER_SHELF);
        const slot = i % PER_SHELF;
        const group = makeCase(record);
        const restY = -row * ROW_GAP;
        group.position.set(firstCaseX + CASE_T / 2 + slot * (CASE_T + CASE_GAP), restY, caseZ);
        world.add(group);

        const entry = { group, record, index: i, restY, restZ: caseZ, lift: 0, liftTarget: 0, pull: 0, pullTarget: 0, dropStart: 0 };
        if (justBought.includes(record) && !reduceMotion) {
            entry.dropStart = now + 500 + arriving++ * 140;
            group.visible = false;
        }
        cases.push(entry);
        group.traverse(function (child) {
            if (child.isMesh) {
                child.userData.entry = entry;
                pickables.push(child);
            }
        });
    });

    // Only move the camera when the shelf itself changes size (a new row, a longer plank).
    // Adding or taking off a case leaves your view where it is.
    if (!framing || framing.rows !== rows || framing.length !== length) {
        framing = { rows, length, caseZ, firstCaseX };
        frameScene();
    }
    requestRender();
}

// Drag to turn the camera anywhere around the shelf, scroll to zoom right up to a case
// (towards wherever the pointer is), right-drag or two fingers to slide the view
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.6;
controls.zoomToCursor = true;
controls.zoomSpeed = 6; // three.js shrinks each scroll step on Retina screens, so trackpads felt sluggish
controls.screenSpacePanning = true;
controls.addEventListener("change", requestRender);

// Point the camera (and the shadow light) at the whole shelf. The first time it looks from
// the front-right, just above shelf height; after that it keeps whatever angle you turned to.
const VIEW = new THREE.Vector3(0.62, 0.26, 1).normalize();
let framed = false;
let framing = null; // the shelf shape the camera was last fitted to: { rows, length, caseZ, firstCaseX }
function frameScene() {
    if (!framing) return;
    const { rows, length, caseZ, firstCaseX } = framing;

    // What to fit: each shelf, plus room for one case (lifted) at the left end where the
    // cases start. The fit never depends on how many cases there are, so taking one off
    // (or all of them) doesn't zoom. Fitting the shelves and that case on their own, not one
    // box around everything, keeps the empty air above the open end of the shelf from
    // pushing the shelf down the screen.
    const parts = [];
    for (let r = 0; r < rows; r++) {
        const y = -r * ROW_GAP;
        parts.push(new THREE.Box3(
            new THREE.Vector3(-length / 2, y - SHELF_T, -SHELF_D / 2),
            new THREE.Vector3(length / 2, y + LIP_H, SHELF_D / 2)));
        parts.push(new THREE.Box3(
            new THREE.Vector3(firstCaseX, y, caseZ - CASE_D / 2),
            new THREE.Vector3(firstCaseX + CASE_T, y + CASE_H + LIFT, caseZ + CASE_D / 2)));
    }
    const box = new THREE.Box3();
    for (const part of parts) box.union(part);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * openAspect);
    let distance = sphere.radius / Math.sin(Math.min(vfov, hfov) / 2);
    const direction = framed ? camera.position.clone().sub(controls.target).normalize() : VIEW;
    const target = sphere.center.clone();

    // Then fit what the camera actually sees: the outline on screen, centred in the
    // open space beside the text with a margin all round. A few passes settle it.
    const corners = [];
    for (const part of parts) {
        for (const x of [part.min.x, part.max.x]) for (const y of [part.min.y, part.max.y]) for (const z of [part.min.z, part.max.z]) {
            corners.push(new THREE.Vector3(x, y, z));
        }
    }
    const MARGIN = 0.14; // of the screen's half-height
    // The heavy plank sits at the bottom of the outline, so centring the outline exactly
    // still reads as low. Sit it a little above the middle instead.
    const RAISE = 0.14; // of the screen's half-height
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    for (let pass = 0; pass < 4; pass++) {
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const corner of corners) {
            const p = corner.clone().project(camera);
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        }
        // Slide the view so the outline's middle lands in the middle of the open space
        const halfHeight = distance * Math.tan(vfov / 2);
        const perNdcY = halfHeight;
        const perNdcX = halfHeight * canvasAspect;
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        up.setFromMatrixColumn(camera.matrixWorld, 1);
        target.addScaledVector(right, ((minX + maxX) / 2 - (openLeft + 1) / 2) * perNdcX);
        target.addScaledVector(up, ((minY + maxY) / 2 - RAISE) * perNdcY);
        // ...and move in or out until it just fills it
        const fill = Math.max((maxX - minX) / (1 - openLeft - 2 * MARGIN), (maxY - minY) / (2 - 2 * MARGIN - 2 * RAISE));
        distance *= fill;
    }
    camera.position.copy(target).addScaledVector(direction, distance);
    controls.target.copy(target);
    controls.minDistance = 2;             // a couple of centimetres from the plastic
    controls.maxDistance = distance * 3;
    controls.update();
    framed = true;

    const r = sphere.radius * 1.3;
    sun.position.copy(sphere.center).add(new THREE.Vector3(-0.5, 1, 0.55).multiplyScalar(r * 2));
    sun.target.position.copy(sphere.center);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 5 });
    sun.shadow.camera.updateProjectionMatrix();
}

// ---------- Rendering (only when something changes) ----------

let renderQueued = false;
function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(frame);
}

function frame(now) {
    renderQueued = false;
    if (!canvas.clientWidth) return; // not at home: nothing to draw

    let moving = false;
    for (const entry of cases) {
        let drop = 0;
        if (entry.dropStart) {
            const t = Math.min(Math.max((now - entry.dropStart) / DROP_TIME, 0), 1);
            entry.group.visible = now >= entry.dropStart;
            drop = DROP * Math.pow(1 - t, 3); // falls in fast, eases onto the shelf
            if (t >= 1) entry.dropStart = 0;
            moving = true;
        }
        entry.lift += (entry.liftTarget - entry.lift) * (reduceMotion ? 1 : 0.22);
        if (Math.abs(entry.liftTarget - entry.lift) > 0.01) moving = true;
        else entry.lift = entry.liftTarget;
        entry.pull += (entry.pullTarget - entry.pull) * (reduceMotion ? 1 : 0.2);
        if (Math.abs(entry.pullTarget - entry.pull) > 0.01) moving = true;
        else entry.pull = entry.pullTarget;
        entry.group.position.y = entry.restY + entry.lift + drop;
        entry.group.position.z = entry.restZ + entry.pull;
    }

    if (controls.update()) moving = true; // still gliding after a drag
    renderer.render(scene, camera);
    if (moving) requestRender();
}

// The room fills the screen with the text floating over its left side. To keep the shelf
// clear of the text, the camera aims at the middle of the open space to the right of it:
// it renders a view `inset` pixels wider than the canvas, and the canvas shows its right part.
let openAspect = 1;   // width / height of the open space beside the text
let canvasAspect = 1;
let openLeft = -1;    // where the open space starts, from -1 (left edge) to 1 (right edge)
const infoEl = document.querySelector(".home-info");

// Same breakpoint as dig.css: on narrow screens the text sits across the top instead
const narrow = window.matchMedia("(max-width: 760px)");

function textInset(width) {
    if (narrow.matches) return 0;
    const info = infoEl.getBoundingClientRect();
    const room = canvas.getBoundingClientRect();
    return Math.min(Math.max(0, info.right - room.left + 40), width * 0.5);
}

function resize() {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight, false);
    const inset = textInset(clientWidth);
    openAspect = (clientWidth - inset) / clientHeight;
    canvasAspect = clientWidth / clientHeight;
    openLeft = -1 + (2 * inset) / clientWidth;
    camera.aspect = (clientWidth + inset) / clientHeight;
    camera.setViewOffset(clientWidth + inset, clientHeight, 0, 0, clientWidth, clientHeight);
    camera.updateProjectionMatrix();
    // Only move the camera when the shelf itself changes size (a new row, a longer plank).
    // Adding or taking off a case leaves your view where it is.
    if (!framing || framing.rows !== rows || framing.length !== length) {
        framing = { rows, length, caseZ, firstCaseX };
        frameScene();
    }
    requestRender();
}
new ResizeObserver(resize).observe(canvas);

// ---------- Pointing and clicking ----------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hovered = null;

function caseAt(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.entry : null;
}

function setHovered(entry) {
    if (entry === hovered) return;
    if (hovered) hovered.liftTarget = 0;
    hovered = entry;
    if (hovered) hovered.liftTarget = LIFT;
    requestRender();
}

// A drag turns the shelf
let turning = false;
controls.addEventListener("start", function () { turning = true; setHovered(null); });
controls.addEventListener("end", function () { turning = false; });

const editing = () => document.getElementById("home").classList.contains("is-editing");

canvas.addEventListener("pointermove", function (event) {
    if (!turning) setHovered(caseAt(event));
    canvas.style.cursor = turning ? "grabbing" : hovered && editing() ? "pointer" : "grab";
});

// While editing the shelf, a click (not a drag) on a case picks it: press its button in the list
let downAt = null;
canvas.addEventListener("pointerdown", function (event) { downAt = { x: event.clientX, y: event.clientY }; });
canvas.addEventListener("click", function (event) {
    if (!editing() || !downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 5) return;
    const entry = caseAt(event);
    if (entry) listEl.querySelector('.shelf-record[data-index="' + entry.index + '"]').click();
});

// Picked cases slide out toward you, ready to come off the shelf
document.addEventListener("shelf-pick", function (event) {
    for (const entry of cases) entry.pullTarget = event.detail.picked.has(entry.index) ? PULL : 0;
    requestRender();
});
canvas.addEventListener("pointerleave", function () { setHovered(null); });

// Tabbing through the hidden list of buttons lifts the matching case too
listEl.addEventListener("focusin", function (event) {
    const button = event.target.closest(".shelf-record");
    setHovered(button ? cases[Number(button.dataset.index)] || null : null);
});
listEl.addEventListener("focusout", function () { setHovered(null); });

// ---------- Start ----------

document.addEventListener("shelf-change", function (event) {
    build(event.detail.owned, event.detail.justBought);
});
document.body.classList.add("has-shelf3d");
