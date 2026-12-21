// A second scene in the shelf's renderer. The dialog positions the controls and
// an empty rectangle, which the camera matches even when the controls wrap below.
import * as THREE from "three";

const CLOSE_MS = 240;
const dialog = document.getElementById("case-view");
const stage = document.getElementById("case-object");
const buttons = dialog.querySelectorAll("[data-view]");
const labels = {
    cd: {
        back: ["Jewel case", "Front cover, back cover and spine"],
        inside: ["Compact disc", "Disc artwork and tray"],
        art: ["Album booklet", "Cover artwork and track list"],
    },
    game: {
        back: ["Game case", "Front and back covers"],
        inside: ["Spine", "Title and platform"],
        art: ["Box art", "View the cover artwork"],
    },
    magazine: {
        back: ["Back cover", "The back page"],
        inside: ["Spine", "Where the cover wraps round"],
        art: ["Cover", "A closer look at the cover"],
    },
};

const scene = new THREE.Scene();
const backdrop = new THREE.Color(0xffffff);
scene.background = backdrop;
const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 300);
const pivot = new THREE.Group();
scene.add(pivot);

// A floating case casts a soft, offset shadow on the wall behind it.
const light = new THREE.DirectionalLight(0xfff8eb, 0.85);
light.position.set(3, 8, 26);
light.castShadow = true;
Object.assign(light.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, far: 60 });
light.shadow.camera.updateProjectionMatrix();
light.shadow.radius = 10;
light.shadow.blurSamples = 16;
light.shadow.bias = -0.0004;
const wall = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ color: 0x332d23, opacity: 0.16 }));
wall.receiveShadow = true;
wall.position.z = -10;
// While the case slides away, this white sheet fades out over the shelf.
const veil = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
veil.position.z = -10.5; // behind the wall, so the case's shadow stays on top
veil.visible = false;
scene.add(light, wall, veil);

const rib = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.58 });
const lid = new THREE.MeshPhysicalMaterial({
    color: 0x080808, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.075,
    transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending,
});
const edge = new THREE.MeshPhysicalMaterial({
    color: 0x61605c, roughness: 0.08, metalness: 0.7, clearcoat: 1,
    transparent: true, opacity: 0.55, depthWrite: false,
});
const silver = new THREE.MeshStandardMaterial({ color: 0xdadbe2, metalness: 0.9, roughness: 0.23 });

function mesh(parent, geometry, material, x, y, z) {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
}

// Both the case and the Discman use the same printed disc. Only the case
// has the toothed hub, and the Discman can swap labels between albums.
export function makePrintedDisc(cover = silver) {
    const disc = new THREE.Group();
    mesh(disc, new THREE.RingGeometry(0.84, 5.97, 128), silver, 0, 0, 0);
    const label = mesh(disc, new THREE.RingGeometry(1.32, 5.8, 128), cover, 0, 0, 0.025);
    mesh(disc, new THREE.RingGeometry(0.85, 1.15, 96), edge, 0, 0, 0.04);
    for (const r of [0.8, 1.14, 1.27, 5.94, 6.04]) {
        mesh(disc, new THREE.TorusGeometry(r, 0.025, 8, 128), r === 6.04 ? rib : silver, 0, 0, 0.05);
    }
    return { disc, label };
}

// Fine details only needed at this scale. Everything here faces forward (+Z).
function jewelCase(shell, parts, size) {
    const front = size.w / 2;
    const hinge = -parts.hinge.position.z;
    const half = size.h / 2;
    // Replace just this copy's clear front with a reflective surface. The
    // shelf and other copies still use the original plastic.
    parts.lid.material = parts.lid.material.slice();
    parts.lid.material[0] = lid;
    const ridges = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, size.h - 0.32, 8), rib, 17);
    for (let i = 0; i < ridges.count; i++) {
        ridges.setMatrixAt(i, new THREE.Matrix4().makeTranslation(hinge + (i - 8) * 0.08, 0, front - 0.1));
    }
    shell.add(ridges);
    for (const sign of [-1, 1]) {
        mesh(shell, new THREE.BoxGeometry(size.d, 0.13, 0.16), edge, 0, sign * (half - 0.09), front);
        mesh(shell, new THREE.BoxGeometry(0.075, size.h, 0.15), edge, sign * (size.d / 2 - 0.06), 0, front);
        mesh(shell, new THREE.BoxGeometry(0.18, 0.33, 0.16), edge, size.d / 2 - 0.19, sign * 3.46, front);
        for (const x of [-4.2, 4.3]) {
            mesh(shell, new THREE.BoxGeometry(1, 0.22, 0.12), edge, x, sign * (half - 0.16), front);
        }
    }

    // The shelf model only needs a sliver of silver. Under the booklet, put the
    // actual cover art on a disc with a clear centre, metal rim and toothed hub.
    parts.disc.visible = false;
    const { disc } = makePrintedDisc(parts.cover.material);
    disc.position.set(-parts.cover.position.z, 0, parts.cover.position.x);
    shell.add(disc);
    const tooth = new THREE.BoxGeometry(0.16, 0.38, 0.15);
    for (let i = 0; i < 14; i++) {
        const angle = i * Math.PI / 7;
        mesh(disc, tooth, rib, Math.sin(angle) * 0.57, Math.cos(angle) * 0.57, 0.06).rotation.z = -angle;
    }
    return disc;
}

let current = null;
let drag = null;
let moved = false;

// The camera looks straight at the case. Shift the view to line it up with its
// HTML controls instead of turning the case to compensate for an off-centre view.
function fit() {
    if (!current || !dialog.open) return;
    const rect = stage.getBoundingClientRect();
    const w = dialog.clientWidth, h = dialog.clientHeight;
    current.offsetY = (h - rect.height) / 2 - rect.top;
    camera.setViewOffset(w, h, (w - rect.width) / 2 - rect.left, current.offsetY, w, h);
    camera.position.z = current.size.h * h / (2 * rect.height * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
new ResizeObserver(fit).observe(stage);
window.addEventListener("resize", fit);

function select(view) {
    const c = current;
    const inside = view === "inside";
    c.view = view;
    c.shell.visible = view !== "art";
    c.art.visible = !c.shell.visible;
    if (c.disc) {
        c.disc.visible = inside;
        c.parts.cover.visible = c.parts.lid.visible = !inside;
    }
    // Turn past the spine on the way to the back. Pick the nearest equivalent
    // angle so a drag through a full revolution never spins all the way back.
    let angle = 0.16;
    if (view === "back") angle = Math.PI - 0.12;
    if (inside) angle = c.game || c.magazine ? Math.PI / 2 : 0.04;
    if (view === "art") angle = 0;
    const turn = angle - pivot.rotation.y;
    c.yaw = pivot.rotation.y + Math.atan2(Math.sin(turn), Math.cos(turn));
    c.pitch = view === "front" ? -0.065 : 0;
    for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.dataset.view === view));
    }
}

export function showCase(record, model, parts, size, reduceMotion) {
    // A native dialog queues its close event. Another case can open first.
    if (current) releaseCase();
    const game = isGame(record);
    const shell = new THREE.Group();
    // Shelf cases stand on the floor, facing right. Centre this one about its
    // own midpoint and face the front cover towards the viewer.
    model.position.y = -size.h / 2;
    model.rotation.y = -Math.PI / 2;
    shell.add(model);
    const disc = game ? null : jewelCase(shell, parts, size);

    // Lift out the printed insert, without the plastic or hinge. Its reverse
    // uses the shelf's printed back card, including the track list when available.
    const art = new THREE.Group();
    const width = game ? size.d : size.h;
    mesh(art, new THREE.PlaneGeometry(width, size.h), parts.cover.material, 0, 0, 0.04).castShadow = true;
    const back = mesh(art, new THREE.PlaneGeometry(width, size.h), parts.backCard.material, 0, 0, -0.04);
    back.rotation.y = Math.PI;
    back.castShadow = true;
    pivot.add(shell, art);
    pivot.rotation.set(-0.12, 0.42, 0, "YXZ");
    pivot.scale.setScalar(reduceMotion ? 1 : 0.87);

    current = { game, size, parts, shell, disc, art, reduceMotion, closeStart: null };
    const kind = game ? "game" : "cd";
    present(kind, record.title, game ? gameLine(record) :
        [record.artist, record.year, record.genre].filter(Boolean).join(" · "), game ? null : record);
    for (const button of buttons) {
        if (button.dataset.view === "art" && !game && !record.id) button.querySelector("small").textContent = "Cover artwork";
    }
    select("front");
    dialog.showModal();
    fit();
}

// Fill in the caption and the three hotspots for this kind of thing.
function present(kind, title, byline, record) {
    dialog.dataset.kind = kind;
    document.getElementById("case-title").textContent = title;
    document.getElementById("case-byline").textContent = byline;
    setPreviewRecord(record);
    for (const button of buttons) {
        const [label, detail] = labels[kind][button.dataset.view];
        button.querySelector("strong").textContent = label;
        button.querySelector("small").textContent = detail;
    }
}

// A magazine, using the same cover, spine and back materials as on the shelf.
// size: { w: thickness, h: height, d: width }, like a case's.
export function showMagazine(title, materials, size, reduceMotion) {
    if (current) releaseCase();
    const { cover, spine, back, pages } = materials;
    const shell = new THREE.Group();
    // Faces: right, left (the spine), top, bottom, front (the cover), back
    const block = mesh(shell, new THREE.BoxGeometry(size.d, size.h, size.w), [pages, spine, pages, pages, cover, back], 0, 0, 0);
    block.castShadow = true;
    const art = new THREE.Group();
    mesh(art, new THREE.PlaneGeometry(size.d, size.h), cover, 0, 0, 0.04).castShadow = true;
    const reverse = mesh(art, new THREE.PlaneGeometry(size.d, size.h), back, 0, 0, -0.04);
    reverse.rotation.y = Math.PI;
    reverse.castShadow = true;
    pivot.add(shell, art);
    pivot.rotation.set(-0.12, 0.42, 0, "YXZ");
    pivot.scale.setScalar(reduceMotion ? 1 : 0.87);

    current = { game: false, magazine: true, size, parts: {}, shell, disc: null, art, reduceMotion, closeStart: null };
    present("magazine", title, "Magazine", null);
    select("front");
    dialog.showModal();
    fit();
}

// The shelf loop calls this before updating its own camera or drawing anything.
// While the case slides away, drawShelf draws the shelf underneath it.
export function drawCase(renderer, environment, drawShelf) {
    if (!dialog.open) return false;
    const c = current;
    let closing = false;
    if (c.closeStart !== null) {
        const t = (performance.now() - c.closeStart) / CLOSE_MS;
        if (t >= 1) {
            dialog.close();
            return false; // draw the shelf in this same frame
        }
        // Slide the case and its shadow down one screen, whatever the current pose,
        // and fade the white backdrop to show the shelf already in place behind it.
        camera.view.offsetY = c.offsetY - camera.view.height * t * t;
        camera.updateProjectionMatrix();
        veil.material.opacity = 1 - t * t * (3 - 2 * t);
        closing = true;
    }
    scene.environment = environment;
    const speed = c.reduceMotion || drag ? 1 : 0.16;
    pivot.rotation.y += (c.yaw - pivot.rotation.y) * speed;
    pivot.rotation.x += (c.pitch - pivot.rotation.x) * speed;
    const scale = c.view === "art" ? 1.12 : 1;
    pivot.scale.setScalar(pivot.scale.x + (scale - pivot.scale.x) * speed);
    if (closing) drawShelf();
    // Use soft shadows on the white backdrop without changing the shelf lighting.
    const shelfShadows = renderer.shadowMap.type;
    const autoClear = renderer.autoClear;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    if (closing) {
        renderer.autoClear = false;
        renderer.clearDepth();
        scene.background = null;
        veil.visible = true;
    }
    try {
        renderer.render(scene, camera);
    } finally {
        renderer.shadowMap.type = shelfShadows;
        renderer.autoClear = autoClear;
        scene.background = backdrop;
        veil.visible = false;
    }
    return true;
}

for (const button of buttons) {
    button.addEventListener("click", function () {
        const view = button.dataset.view;
        select(view === current.view ? "front" : view);
    });
}

stage.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    moved = false;
    stage.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, yaw: pivot.rotation.y, pitch: pivot.rotation.x };
});
stage.addEventListener("pointermove", event => {
    if (!drag || !stage.hasPointerCapture(event.pointerId)) return;
    if (Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 5) moved = true;
    current.yaw = drag.yaw + (event.clientX - drag.x) * Math.PI / stage.clientWidth;
    current.pitch = THREE.MathUtils.clamp(drag.pitch + (event.clientY - drag.y) * 0.008, -0.75, 0.75);
});
stage.addEventListener("lostpointercapture", () => { drag = null; });

stage.addEventListener("click", event => {
    if (moved && event.detail) return;
    if (current.view === "art") current.yaw += Math.PI;
    else select(current.view === "back" ? "front" : "back");
});

// The dialog loses focus while sliding out. Catch repeated Escapes until it's gone.
document.addEventListener("keydown", event => {
    if (!dialog.open) return;
    if (event.key === "Escape") {
        event.preventDefault();
        closeCase();
    } else if (!dialog.inert && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        current.yaw += event.key === "ArrowLeft" ? -Math.PI / 2 : Math.PI / 2;
    }
});

function closeCase() {
    if (!dialog.open || current.closeStart !== null) return;
    if (current.reduceMotion) return dialog.close();
    drag = null;
    dialog.inert = true;
    current.closeStart = performance.now();
}

dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeCase();
});
dialog.addEventListener("click", event => {
    if (event.target === dialog) closeCase();
});
document.getElementById("case-close").addEventListener("click", closeCase);

function releaseCase() {
    dialog.inert = false;
    drag = null;
    current = null;
    setPreviewRecord(null);
    // Dispose of the model geometry, keeping shared materials and textures.
    pivot.traverse(part => {
        if (part.isMesh) part.geometry.dispose();
        if (part.isInstancedMesh) part.dispose();
    });
    pivot.clear();
}
dialog.addEventListener("close", () => {
    if (!dialog.open) releaseCase();
});
