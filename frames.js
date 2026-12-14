// The shelf's frame: what the shelves are built from. shelf3d.js asks for one with makeFrame().
//
// Four kinds (layout.frame.type, set in the edit menu; FRAME_TYPES and WOODS are in shelf.js):
//   "wall"    floating wall planks with a low lip at the back (the original look)
//   "cubby"   a wooden bookcase: sides, top, back, and vertical dividers you choose per shelf
//   "mesh"    a black steel rack: square tube posts, with expanded-metal mesh shelves
//   "rack"    a slotted-angle steel rack, with wooden planks laid on the rails
//
// Every kind keeps the same shelf top (y = 0 on each level, ROW_GAP apart) and the same stop
// at the back (where the wall shelf's lip is), so everything on the shelves sits the same way.
//
// The metal parts (slotted angle post, gusset, bolt, foot, square tube) were modelled in
// Blender and are in models/shelf_parts.glb. Until they've loaded, plain boxes stand in.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const BOARD = 1.8; // how thick the bookcase's boards are

// ---------- Textures, drawn once on canvases ----------

// Wood grain: long wavy lines along the width (u), light grey, so a colour can tint it
function grainTexture() {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#e9e9e9";
    ctx.fillRect(0, 0, c.width, c.height);
    let seed = 7;
    const rand = function () {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    // Broad soft bands first, then fine lines on top
    for (let i = 0; i < 26; i++) {
        const y = rand() * c.height;
        ctx.fillStyle = "rgba(90,90,90," + (0.03 + rand() * 0.05) + ")";
        ctx.fillRect(0, y, c.width, 6 + rand() * 26);
    }
    for (let i = 0; i < 260; i++) {
        const y0 = rand() * c.height;
        const amp = 1 + rand() * 6;
        const freq = (1 + Math.floor(rand() * 3)) * Math.PI * 2 / c.width; // whole waves, so it tiles
        const phase = rand() * Math.PI * 2;
        ctx.strokeStyle = "rgba(60,60,60," + (0.04 + rand() * 0.16) + ")";
        ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath();
        for (let x = 0; x <= c.width; x += 8) {
            const y = y0 + Math.sin(x * freq + phase) * amp;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

// Expanded metal: rows of scale-shaped holes. Where it's see-through, alpha is 0.
function meshTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalCompositeOperation = "destination-out";
    const cols = 4, rows = 8, w = 256 / cols, h = 256 / rows;
    for (let r = -1; r <= rows; r++) {
        for (let k = -1; k <= cols; k++) {
            const x = k * w + (r % 2 ? w / 2 : 0) + w / 2;
            const y = r * h + h / 2;
            ctx.beginPath();
            ctx.ellipse(x, y, w * 0.4, h * 0.62, 0, Math.PI, 0); // the rounded top of a scale
            ctx.ellipse(x, y, w * 0.4, h * 0.18, 0, 0, Math.PI); // and a flatter bottom
            ctx.fill();
        }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

const grain = grainTexture();
const meshHoles = meshTexture();

// A wood in colour `color`; a painted one shows no grain
const woodMaterials = {};
function woodMaterial(color, painted) {
    const key = color + (painted ? "p" : "");
    if (!woodMaterials[key]) {
        woodMaterials[key] = painted
            ? new THREE.MeshStandardMaterial({ color: color, roughness: 0.75, envMapIntensity: 2.2 })
            : new THREE.MeshStandardMaterial({ color: color, map: grain, roughness: 0.62, envMapIntensity: 1.6 });
    }
    return woodMaterials[key];
}

const blackSteel = new THREE.MeshStandardMaterial({ color: 0x2a2b2d, metalness: 0.8, roughness: 0.42 });
const meshSteel = new THREE.MeshStandardMaterial({
    color: 0x3b3c3e, metalness: 0.75, roughness: 0.4,
    alphaMap: meshHoles, alphaTest: 0.5, side: THREE.DoubleSide,
});
const greenSteel = new THREE.MeshStandardMaterial({ color: 0x77827b, metalness: 0.7, roughness: 0.5 });

// ---------- The Blender parts ----------

const parts = {};
let partsLoaded = false;
const partsReady = new Promise(function (resolve) {
    new GLTFLoader().load("models/shelf_parts.glb", function (gltf) {
        gltf.scene.traverse(function (o) {
            if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                parts[o.name] = o;
            }
        });
        partsLoaded = true;
        resolve();
    }, undefined, function () {
        resolve(); // no parts: the boxes stay
    });
});
export function onPartsLoaded(then) {
    partsReady.then(function () {
        if (partsLoaded) then();
    });
}

// A copy of a Blender part, with `material` instead of its own if given
function part(name, material) {
    const p = parts[name];
    if (!p) return null;
    const m = new THREE.Mesh(p.geometry, material || p.material);
    m.castShadow = m.receiveShadow = true;
    return m;
}

// ---------- Building blocks ----------

// Wood shows its grain at the same size on every board, whatever its size: each face's
// texture coordinates come from where it is (in cm), with the grain along `along` ("x", "y" or "z")
const GRAIN_SIZE = 70; // cm the grain picture covers before it repeats
function worldUVs(geometry, along, size) {
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const axes = ["x", "y", "z"];
    for (let i = 0; i < pos.count; i++) {
        const p = { x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) };
        const n = { x: Math.abs(nor.getX(i)), y: Math.abs(nor.getY(i)), z: Math.abs(nor.getZ(i)) };
        const facing = n.x > n.y && n.x > n.z ? "x" : n.y > n.z ? "y" : "z";
        const rest = axes.filter(function (a) { return a !== facing; });
        const u = along !== facing ? along : rest[0];
        const v = rest.find(function (a) { return a !== u; });
        uv.setXY(i, p[u] / size, p[v] / (size / 2));
    }
    uv.needsUpdate = true;
    return geometry;
}

// A box of size (w, h, d) with its centre at (x, y, z)
function block(w, h, d, x, y, z, material, along) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    if (along) worldUVs(geometry.translate(x, y, z), along, GRAIN_SIZE).translate(-x, -y, -z);
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
}

// A post `from` y to `to` y, made of 10 cm Blender segments stacked up (the last one cut short
// by squashing it). `flipX` / `flipZ` mirror it for the other corners.
function stackedPost(name, material, x, z, from, to, flipX, flipZ, fallbackW) {
    const post = new THREE.Group();
    const SEG = 10;
    const height = to - from;
    if (!parts[name]) {
        post.add(block(fallbackW, height, fallbackW, (flipX ? -1 : 1) * fallbackW / 2, from + height / 2, (flipZ ? 1 : -1) * fallbackW / 2, material));
    } else {
        for (let y = 0; y < height - 0.01; y += SEG) {
            const s = part(name, material);
            s.position.y = from + y;
            s.scale.y = Math.min(SEG, height - y) / SEG;
            post.add(s);
        }
    }
    post.position.set(x, 0, z);
    post.scale.set(flipX ? -1 : 1, 1, flipZ ? -1 : 1);
    return post;
}

// ---------- The frames ----------

// What makeFrame() is given:
//   type           from layout.frame
//   woodColor, painted   the wood's colour, and whether it's painted (no grain)
//   length         how long each shelf is, inside the frame (cm)
//   rows           how many shelves
//   rowGap         from one shelf top to the next
//   depth, lipD, lipH, shelfH   the wall shelf's sizes (shelf3d.js)
//   dividers       for each shelf, the x of each divider (bookcase only)
//   shadowMaterial for the see-through sheets that catch shadows
// It gives back { group, rows: [a group per shelf, for clicking], box: what it fills }.
export function makeFrame(o) {
    const group = new THREE.Group();
    const rowGroups = [];
    const L = o.length, D = o.depth;
    const back = -D / 2 + o.lipD; // where things stop at the back
    const bottomY = -(o.rows - 1) * o.rowGap;
    const wood = woodMaterial(o.woodColor, o.painted);

    for (let row = 0; row < o.rows; row++) {
        const r = new THREE.Group();
        r.position.y = -row * o.rowGap;
        rowGroups.push(r);
        group.add(r);
    }

    // A see-through sheet on each shelf top that draws only shadows (the room light washes
    // the sun's shadows out of the wood or metal itself)
    function shadowSheet(r, from, to) {
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(L, to - from), o.shadowMaterial);
        sheet.rotation.x = -Math.PI / 2;
        sheet.position.set(0, 0.02, (from + to) / 2);
        sheet.receiveShadow = true;
        sheet.raycast = function () {}; // clicks go through
        r.add(sheet);
    }

    if (o.type === "cubby") {
        // A bookcase. Each shelf is a board, with one more on top and one at the bottom; the
        // back sits a little behind the stop rail so leaning things have room.
        const T = BOARD;
        const backZ = -D / 2 - 3.2;
        const fullD = D / 2 - backZ; // from the back panel to the front
        const midZ = (D / 2 + backZ) / 2;
        const topY = o.rowGap;
        const baseY = bottomY - 6; // a plinth below the bottom shelf
        rowGroups.forEach(function (r, row) {
            r.add(block(L, T, fullD, 0, -T / 2, midZ, wood, "x"));
            r.add(block(L, o.lipH * 0.55, o.lipD, 0, o.lipH * 0.275, back - o.lipD / 2, wood, "x")); // the low stop rail
            shadowSheet(r, back, D / 2);
            // Dividers stand on this shelf, up to the board above
            for (const x of o.dividers[row] || []) {
                r.add(block(T, o.rowGap - T, fullD, x, (o.rowGap - T) / 2, midZ, wood, "y"));
            }
        });
        group.add(block(L + T * 2, T, fullD, 0, topY - T / 2, midZ, wood, "x")); // top
        group.add(block(L, 6 - T, 1.6, 0, baseY + (6 - T) / 2, D / 2 - 1.4, wood, "x")); // kick plate
        group.add(block(L, T, fullD, 0, baseY + T / 2, midZ, wood, "x")); // floor of the plinth
        const sideH = topY - baseY;
        for (const s of [-1, 1]) group.add(block(T, sideH, fullD, s * (L / 2 + T / 2), baseY + sideH / 2, midZ, wood, "y"));
        group.add(block(L, sideH - T, 0.6, 0, baseY + (sideH - T) / 2, backZ + 0.3, wood, "y")); // back panel
        return { group: group, rows: rowGroups, box: new THREE.Box3(new THREE.Vector3(-L / 2 - T, baseY, backZ), new THREE.Vector3(L / 2 + T, topY, D / 2)) };
    }

    if (o.type === "mesh") {
        // Black steel: a tube frame round each shelf, mesh across it, cross bars under it,
        // a guard rail along the back, and four tube posts on rubber feet
        const R = 2; // rail size
        const P = 2.4; // post size
        const topY = o.lipH + 3;
        const footY = bottomY - 10;
        rowGroups.forEach(function (r) {
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(L, D), meshSteel);
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.y = -0.05;
            const uv = mesh.geometry.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 5, uv.getY(i) * D / 5);
            mesh.receiveShadow = mesh.castShadow = true;
            r.add(mesh);
            r.add(block(L, R, R, 0, -R / 2 + 0.3, D / 2 - R / 2, blackSteel)); // front
            r.add(block(L, R, R, 0, -R / 2 + 0.3, -D / 2 + R / 2, blackSteel)); // back
            for (const s of [-1, 1]) r.add(block(R, R, D, s * (L / 2 - R / 2), -R / 2 + 0.3, 0, blackSteel));
            const bays = Math.max(1, Math.round(L / 30));
            for (let k = 1; k < bays; k++) r.add(block(1, 1.4, D - R * 2, -L / 2 + (L * k) / bays, -0.8, 0, blackSteel));
            r.add(block(L, 1, 1, 0, o.lipH - 0.5, back - o.lipD / 2, blackSteel)); // guard rail
            shadowSheet(r, back, D / 2);
            for (const s of [-1, 1]) {
                for (const z of [D / 2 - P / 2, -D / 2 + P / 2]) {
                    const bolt = part("bolt", blackSteel);
                    if (bolt) {
                        bolt.position.set(s * (L / 2 + P), -R / 2 + 0.3, z);
                        bolt.rotation.y = -s * Math.PI / 2; // its head faces out
                        r.add(bolt);
                    }
                }
            }
        });
        for (const s of [-1, 1]) {
            for (const z of [D / 2 - P / 2, -D / 2 + P / 2]) {
                const x = s * (L / 2 + P / 2);
                const tube = part("tube_segment", blackSteel);
                if (tube) {
                    // A plain tube has nothing to repeat, so one piece is stretched to the height
                    tube.position.set(x, footY, z);
                    tube.scale.y = (topY - footY) / 10;
                    group.add(tube);
                } else {
                    group.add(block(P, topY - footY, P, x, (topY + footY) / 2, z, blackSteel));
                }
                const foot = part("foot");
                if (foot) {
                    foot.position.set(x, footY, z);
                    group.add(foot);
                }
            }
        }
        return { group: group, rows: rowGroups, box: new THREE.Box3(new THREE.Vector3(-L / 2 - P, footY - 1, -D / 2), new THREE.Vector3(L / 2 + P, topY, D / 2)) };
    }

    if (o.type === "rack") {
        // Slotted steel angle: L-shaped posts at the corners, angle rails front and back,
        // wooden planks laid across, crossed straps on the sides, gussets and bolts at joints
        const F = 3.2; // post flange
        const PL = 1.6; // plank thickness
        const topY = o.lipH + 4;
        const footY = bottomY - 12;
        const x0 = L / 2 + 0.2; // the posts' outside corners
        const z0 = D / 2;
        rowGroups.forEach(function (r) {
            // The planks stop just short of the front and back, so their edges don't share a
            // plane with the posts' outer faces (that flickers)
            const planks = 3, gap = 0.5, inset = 0.15;
            const pw = (D - inset * 2 - gap * (planks - 1)) / planks;
            for (let k = 0; k < planks; k++) {
                r.add(block(L, PL, pw, 0, -PL / 2, -D / 2 + inset + pw / 2 + k * (pw + gap), wood, "x"));
            }
            // Front and back angle rails: a flat flange under the planks and an upright one outside
            for (const s of [-1, 1]) {
                r.add(block(L + 0.4, 0.22, F, 0, -PL - 0.11, s * (D / 2 - F / 2), greenSteel));
                r.add(block(L + 0.4, F, 0.22, 0, -PL - F / 2 + 0.6, s * (D / 2 + 0.11), greenSteel));
            }
            r.add(block(L + 0.4, 1.6, 0.22, 0, o.lipH - 0.8, back - 0.11, greenSteel)); // back stop rail
            shadowSheet(r, back, D / 2);
            // A gusset and a bolt where each rail meets a post
            for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    const g = part("gusset", greenSteel);
                    if (g) {
                        g.position.set(sx * (x0 - 0.3), -PL - 0.3, sz * (z0 + 0.35));
                        g.scale.set(-sx * 0.8, -0.8, 0.8);
                        r.add(g);
                    }
                    const bolt = part("bolt");
                    if (bolt) {
                        bolt.position.set(sx * (x0 - 1.6), -PL - F / 2 + 0.6, sz * (z0 + 0.22));
                        bolt.rotation.y = sz > 0 ? Math.PI : 0;
                        r.add(bolt);
                    }
                }
            }
        });
        // Crossed straps on each side, one X per level
        for (let row = 0; row < o.rows - 1; row++) {
            const yTop = -row * o.rowGap - PL - 1, yBot = -(row + 1) * o.rowGap - PL - 1;
            const h = yTop - yBot, len = Math.hypot(h, D - 2);
            for (const sx of [-1, 1]) {
                for (const dir of [-1, 1]) {
                    const strap = block(0.15, len, 1.6, sx * (x0 + 0.1), (yTop + yBot) / 2, 0, greenSteel);
                    strap.rotation.x = dir * Math.atan2(D - 2, h);
                    group.add(strap);
                }
            }
        }
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                group.add(stackedPost("post_segment", greenSteel, sx * x0, sz * z0, footY, topY, sx > 0, sz < 0, F));
                const foot = part("foot");
                if (foot) {
                    foot.scale.set(0.8, 1, 0.8);
                    foot.position.set(sx * (x0 - 1), footY, sz * (z0 - 1));
                    group.add(foot);
                }
            }
        }
        return { group: group, rows: rowGroups, box: new THREE.Box3(new THREE.Vector3(-x0, footY - 1, -D / 2 - 0.5), new THREE.Vector3(x0, topY, D / 2 + 0.5)) };
    }

    // "wall": a thick plank with a low lip along the back, on each level
    rowGroups.forEach(function (r) {
        r.add(block(L, o.shelfH, D, 0, -o.shelfH / 2, 0, wood, "x"));
        r.add(block(L, o.lipH, o.lipD, 0, o.lipH / 2, -D / 2 + o.lipD / 2, wood, "x"));
        shadowSheet(r, back, D / 2);
        const lipShadow = new THREE.Mesh(new THREE.PlaneGeometry(L, o.lipH), o.shadowMaterial);
        lipShadow.position.set(0, o.lipH / 2, back + 0.02);
        lipShadow.receiveShadow = true;
        lipShadow.raycast = function () {};
        r.add(lipShadow);
    });
    return { group: group, rows: rowGroups, box: new THREE.Box3(new THREE.Vector3(-L / 2, bottomY - o.shelfH, -D / 2), new THREE.Vector3(L / 2, 0, D / 2)) };
}

// Where a shelf's dividers go: `count` of them, evenly spaced along a shelf `length` long
export function dividerXs(count, length) {
    const xs = [];
    for (let i = 1; i <= count; i++) xs.push(-length / 2 + (length * i) / (count + 1));
    return xs;
}
