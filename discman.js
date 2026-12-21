import * as THREE from "three";
import { makePrintedDisc } from "./case-view.js";

// Position the CD on the open D150's spindle, in the shelf model's centimetres.
function mountedDisc() {
    const { disc, label } = makePrintedDisc();
    disc.name = "Playing CD";
    disc.position.set(-0.066, 1.42, -0.028);
    disc.scale.setScalar(0.87);
    disc.rotation.x = -Math.PI / 2;
    return { disc, label };
}

const shelf = mountedDisc();
const card = mountedDisc();
const thumbnail = document.getElementById("player-discman");
const context = thumbnail.getContext("2d");
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 80);
camera.position.set(20, 21, 6);
camera.lookAt(0, 2.4, 0);
scene.background = new THREE.Color(0xffffff);
let lastPaint = -Infinity;
let lastTextureVersion = -1;

// Paint a closer view in the player card before the shelf fills the canvas.
// Reuse the same WebGL context and the same playback clock for both views.
const viewport = new THREE.Vector4();
const scissor = new THREE.Vector4();
function drawThumbnail(renderer) {
    const source = renderer.domElement;
    const pixels = Math.min(thumbnail.width, source.width, source.height);
    if (!pixels) return;
    const size = pixels / renderer.getPixelRatio();
    renderer.getViewport(viewport);
    renderer.getScissor(scissor);
    const clipping = renderer.getScissorTest();
    try {
        renderer.setViewport(0, 0, size, size);
        renderer.setScissor(0, 0, size, size);
        renderer.setScissorTest(true);
        renderer.render(scene, camera);
        context.drawImage(source, 0, source.height - pixels, pixels, pixels, 0, 0, thumbnail.width, thumbnail.height);
    } finally {
        renderer.setScissorTest(clipping);
        renderer.setScissor(scissor);
        renderer.setViewport(viewport);
    }
}

export function updateDiscman(holder, cover, seconds, renderer, environment, now) {
    const showCard = Boolean(cover && playingOnDiscman && context);
    if (thumbnail.hidden === showCard) thumbnail.hidden = !showCard;
    if (!cover) {
        shelf.disc.removeFromParent();
        return;
    }

    // Attach after layout so the CD moves with the player without changing its footprint.
    if (shelf.disc.parent !== holder) holder.add(shelf.disc);
    shelf.label.material = cover;
    shelf.disc.rotation.z = -seconds * Math.PI * 1.4;
    if (!showCard) return;

    if (!card.disc.parent) scene.add(holder.children[0].clone(), card.disc);
    if (card.label.material === cover && scene.environment === environment && lastTextureVersion === cover.map.version) {
        if (card.disc.rotation.z === shelf.disc.rotation.z || now - lastPaint < 1000 / 30) return;
    }
    lastPaint = now;
    lastTextureVersion = cover.map.version;
    scene.environment = environment;
    card.label.material = cover;
    card.disc.rotation.z = shelf.disc.rotation.z;
    drawThumbnail(renderer);
}
