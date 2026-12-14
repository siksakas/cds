// The takes: what happens on the shelf, and where the camera is, frame by frame (30 fps).
// Runs in the page, next to the app's own scripts, so it can set `owned` and `layout`
// (globals in music.js and shelf.js) and redraw with the app's own drawShelf3d().
(function () {
    const C = function () { return window.__cap; };
    const ramp = window.__ramp;
    const EASE = window.__EASE;
    const key = function (r) { return r.title + "|" + r.artist; };

    // The app's own hand-picked records (api.js), with their local covers
    const PICKS = cds.map(function (r) { return { title: r.title, artist: r.artist, year: r.year, cover: { "4:00A.M.": "imgs/4AM.jpg", "A Letter": "imgs/letter.jpeg", "Dive": "imgs/dive.jpeg", "Wishful Thinking": "imgs/wishful.jpeg", "Why I Love You": "imgs/love.png", "m.i.a.?": "imgs/yuni.jpg", "both of us": "imgs/bixby.jpg" }[r.title] }; });

    function redraw() { window.drawShelf3d(owned, []); }

    // ---------- Camera keyframes ----------
    // Each key: { f, target: [x,y,z], yaw, pitch (radians, from straight ahead), dist, fov }
    // Between keys: eased (smooth by default, or the key's own `ease`)
    function camAt(keys, f) {
        let a = keys[0], b = keys[keys.length - 1];
        for (let i = 0; i < keys.length - 1; i++) {
            if (f >= keys[i].f && f <= keys[i + 1].f) { a = keys[i]; b = keys[i + 1]; break; }
        }
        if (f <= keys[0].f) b = a;
        if (f >= keys[keys.length - 1].f) a = b;
        const t = a === b ? 0 : (b.ease || EASE.smooth)(Math.max(0, Math.min(1, (f - a.f) / (b.f - a.f))));
        const m = function (x, y) { return x + (y - x) * t; };
        const target = [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])];
        const yaw = m(a.yaw, b.yaw), pitch = m(a.pitch, b.pitch), dist = m(a.dist, b.dist);
        return {
            target: target,
            pos: [target[0] + Math.sin(yaw) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] + Math.cos(yaw) * Math.cos(pitch) * dist],
            fov: m(a.fov || 28, b.fov || 28),
            shift: m(a.shift || 0, b.shift || 0),
        };
    }

    // ---------- Tween helpers ----------
    // Remember where every case and thing is now (by record key, or by thing object)
    function snapshot() {
        const s = { cases: {}, things: new Map() };
        for (const c of C().cases) if (c) s.cases[key(c.record)] = window.__poseOf(caseObj(c));
        for (const t of C().things) s.things.set(t.thing, window.__poseOf(t.group));
        return s;
    }
    // The case itself inside its holder (the object the app tagged with its index)
    function caseObj(c) {
        let found = c.group;
        c.group.traverse(function (o) { if (o.userData && o.userData.index !== undefined && found === c.group) found = o; });
        return found;
    }
    // After a redraw: glide each case from where it was to where it is now (pose and turn)
    function glideCases(before, opts) {
        for (const c of C().cases) {
            if (!c) continue;
            const from = before.cases[key(c.record)];
            if (!from) continue;
            c.slideX = c.slideY = 0; // the tween does the moving
            c.group.position.set(c.restX, c.restY, c.restZ);
            c.group.updateMatrixWorld(true);
            const o = opts || {};
            window.__capCaseTween(c.group, caseObj(c), from, {
                dur: o.dur || 40, arc: o.arcFor ? o.arcFor(c) : 0, lag: o.lag || 0,
                start: window.__simTick + (o.delayFor ? o.delayFor(c) : 0),
            });
        }
    }
    // Drop something in from above: it falls with gravity and settles
    function dropIn(holder, startTick, height, spin) {
        const to = window.__poseOf(holder);
        const THREE = C().THREE;
        const from = { p: to.p.clone().add(new THREE.Vector3(0, height, 0)), q: to.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin || 0, (spin || 0) * 0.4))), s: to.s };
        window.__capTween(holder, from, { dur: 30, kind: "drop", start: startTick, hideUntilStart: true });
    }
    const tickOf = function (f) { return window.__simTick + (f - window.__frameNow) * 2; };

    // ---------- Takes ----------
    const TAKES = {};

    // OPEN: six CDs fall onto an empty wall shelf one after another (faster and faster), the pile
    // splits, one pile leans, one lies flat. Then magazines, a Discman, a camera and a Polaroid
    // drop in beside them, and the camera pulls back to the whole shelf.
    const SIX = PICKS.slice(0, 6);
    const K = SIX.map(key);
    const W = 105; // the shelf's length (cm), fixed so it doesn't grow as things arrive
    const OPEN_CAM = [
        { f: 0, target: [-49, 4.4, 1], yaw: 0.5, pitch: 0.19, dist: 64, fov: 26 },
        { f: 85, target: [-48.5, 4.8, 1], yaw: 0.44, pitch: 0.2, dist: 58, fov: 26 },
        { f: 150, target: [-45.5, 5, 1], yaw: 0.36, pitch: 0.21, dist: 60, fov: 26 },
        { f: 270, target: [-42.5, 5.2, 1], yaw: 0.28, pitch: 0.22, dist: 62, fov: 26 },
        { f: 400, target: [-3, 9, 0], yaw: 0.32, pitch: 0.19, dist: 176, fov: 26, shift: 150 },
        { f: 450, target: [-1, 9, 0], yaw: 0.28, pitch: 0.19, dist: 170, fov: 26, shift: 150 },
    ];
    const OPEN_EVENTS = {
        // the six CDs, dealt faster and faster
        10: function () {
            layout.shelves[0].piles = [{ style: "upright", records: K.slice() }];
            redraw();
            const gaps = [0, 12, 21, 28, 33, 37]; // frames
            C().cases.forEach(function (c, i) {
                if (c) dropIn(c.group, tickOf(10 + gaps[i]), 26, 0.12 * (i % 2 ? 1 : -1));
            });
        },
        95: function () { // split into two piles of three
            const b = snapshot();
            layout.shelves[0].piles = [{ style: "upright", records: K.slice(0, 3) }, { style: "upright", records: K.slice(3) }];
            redraw();
            glideCases(b, { dur: 40 });
        },
        160: function () { // the right pile leans
            const b = snapshot();
            layout.shelves[0].piles[1].style = "leaning";
            redraw();
            glideCases(b, { dur: 40, lag: 0.25, arcFor: function (c) { return c.pile.parts.indexOf(c) === c.pile.parts.length - 1 ? 0.8 : 0; } });
        },
        225: function () { // the left pile lies flat, one on another
            const b = snapshot();
            layout.shelves[0].piles[0].style = "stacked";
            redraw();
            glideCases(b, {
                dur: 44, lag: 0.2,
                arcFor: function (c) { return c.flat ? 4 + c.pile.parts.indexOf(c) * 2 : 0; },
                delayFor: function (c) { return c.flat ? c.pile.parts.indexOf(c) * 9 : 0; },
            });
        },
        300: function () { // the rest of the shelf drops in beside the CDs
            const before = C().things.length;
            layout.things = [
                { kind: "magazine", shelf: 0, cover: 0 },
                { kind: "discman", shelf: 0 },
                { kind: "digicam", shelf: 0, variant: 0 },
                { kind: "polaroid", shelf: 0, photo: window.__polaroidPhoto || "imgs/4AM.jpg", caption: "home" },
                { kind: "pile", shelf: 0, cover: 4 },
            ];
            redraw();
            const at = [0, 16, 28, 37, 44];
            C().things.forEach(function (t, i) { dropIn(t.group, tickOf(300 + at[i]), 34, 0.18 * (i % 2 ? -1 : 1)); });
        },
    };
    TAKES.open = {
        frames: 450,
        setup: function () {
            owned = SIX.slice();
            layout = { shelves: [{ piles: [] }], things: [], frame: { type: "wall", wood: "birch" }, width: W };
            redraw();
        },
        at: function (f, sub) {
            window.__frameNow = f;
            if (sub === f && OPEN_EVENTS[f]) OPEN_EVENTS[f]();
            window.__camState = camAt(OPEN_CAM, sub);
        },
    };

    // The opening's shelf as it ends: a stacked pile, a leaning pile, and the things
    function openEndLayout() {
        return {
            shelves: [{ piles: [{ style: "stacked", records: K.slice(0, 3) }, { style: "leaning", records: K.slice(3) }] }],
            things: [
                { kind: "magazine", shelf: 0, cover: 0 },
                { kind: "discman", shelf: 0 },
                { kind: "digicam", shelf: 0, variant: 0 },
                { kind: "polaroid", shelf: 0, photo: window.__polaroidPhoto || "imgs/4AM.jpg", caption: "home" },
                { kind: "pile", shelf: 0, cover: 4 },
            ],
            frame: { type: "wall", wood: "birch" }, width: W,
        };
    }

    // LIFT: close on the leaning pile; one case rises as if pointed at, the camera eases round
    const LIFT_CAM = [
        { f: 0, target: [-32, 10, 2], yaw: 0.42, pitch: 0.12, dist: 50, fov: 26, shift: 380 },
        { f: 125, target: [-32.5, 10.5, 2], yaw: 0.08, pitch: 0.14, dist: 46, fov: 26, shift: 380 },
    ];
    TAKES.lift = {
        frames: 125,
        setup: function () {
            owned = SIX.slice();
            layout = openEndLayout();
            redraw();
        },
        at: function (f, sub) {
            window.__frameNow = f;
            if (sub === f && f === 24) C().setHover(4);
            window.__camState = camAt(LIFT_CAM, sub);
        },
    };

    // ---------- The full shelf: three shelves of CDs and things ----------
    function fullOwned() {
        return PICKS.concat(window.__albums).slice(0, 37);
    }
    function fullLayout(type, wood) {
        const k = fullOwned().map(key);
        const take = function (n) { return k.splice(0, n); };
        return {
            shelves: [
                { piles: [{ style: "upright", records: take(8) }, { style: "leaning", records: take(5) }, { style: "stacked", records: take(4) }], dividers: 1 },
                { piles: [{ style: "stacked", records: take(3) }, { style: "upright", records: take(7) }, { style: "leaning", records: take(4) }], dividers: 1 },
                { piles: [{ style: "leaning", records: take(6) }], dividers: 1 },
            ],
            things: [
                { kind: "magazine", shelf: 0, cover: 4 },
                { kind: "discman", shelf: 0 },
                { kind: "pile", shelf: 1, cover: 2 },
                { kind: "digicam", shelf: 1, variant: 1 },
                { kind: "polaroid", shelf: 1, photo: window.__polaroidPhoto || "imgs/4AM.jpg", caption: "home" },
                { kind: "magazine", shelf: 2, cover: 1 },
                { kind: "digicam", shelf: 2, variant: 0 },
                { kind: "pile", shelf: 2, cover: 3 },
            ],
            frame: { type: type, wood: wood },
        };
    }
    function setFull(type, wood) {
        owned = fullOwned();
        layout = fullLayout(type, wood);
        redraw();
    }
    // A distance that fits the whole frame in view, from the frame's own box
    function contentBox() {
        const THREE = C().THREE;
        const box = C().frameBox.clone();
        for (const c of C().cases) if (c) box.union(new THREE.Box3().setFromObject(c.group));
        for (const t of C().things) box.union(new THREE.Box3().setFromObject(t.group));
        return box;
    }
    function fitDist(margin) {
        const box = contentBox();
        const size = box.getSize(new (C().THREE).Vector3());
        const fov = 26 * Math.PI / 180;
        const byH = (size.y / 2) / Math.tan(fov / 2);
        const byW = (size.x / 2) / (Math.tan(fov / 2) * 16 / 9);
        return Math.max(byH, byW) * (margin || 1.35) + size.z;
    }
    function frameCenter() {
        const c = contentBox().getCenter(new (C().THREE).Vector3());
        return [c.x, c.y, c.z];
    }

    // PAN: the steel rack, close along the middle shelf from left to right, then back to all of it
    TAKES.pan = {
        frames: 210,
        setup: function () { setFull("rack", "pine"); },
        at: function (f, sub) {
            window.__frameNow = f;
            if (!TAKES.pan.keys) {
                const c = frameCenter(), d = fitDist(1.25), box = C().frameBox;
                TAKES.pan.keys = [
                    { f: 0, target: [box.min.x + 14, -21, 2], yaw: 0.36, pitch: 0.08, dist: 58, fov: 26 },
                    { f: 124, target: [box.max.x - 18, -21, 2], yaw: 0.26, pitch: 0.08, dist: 58, fov: 26, ease: EASE.swift },
                    { f: 196, target: c, yaw: 0.3, pitch: 0.12, dist: d * 1.22, fov: 26, shift: 400 },
                ];
            }
            window.__camState = camAt(TAKES.pan.keys, sub);
        },
    };

    // VARIANTS: the same shelf in each frame and wood. Every one is filmed along the same
    // turning path (a slow, even orbit), so cutting between them keeps the motion going.
    const VARIANTS = [
        ["wall", "white"], ["cubby", "walnut"], ["mesh", "white"], ["wall", "cherry"], ["cubby", "oak"], ["rack", "walnut"], ["wall", "ebony"],
    ];
    const ORBIT_FRAMES = 330;
    VARIANTS.forEach(function (v, i) {
        const name = "var" + i;
        TAKES[name] = {
            frames: ORBIT_FRAMES,
            setup: function () { setFull(v[0], v[1]); },
            at: function (f, sub) {
                window.__frameNow = f;
                const c = frameCenter(), d = fitDist(1.12);
                const t = sub / ORBIT_FRAMES;
                window.__camState = camAt([
                    { f: 0, target: c, yaw: 0.62 - 1.24 * t, pitch: 0.14 + 0.04 * t, dist: d * 1.22, fov: 26, shift: 400 },
                ], 0);
            },
        };
    });
    window.VARIANTS = VARIANTS;

    window.TAKES = TAKES;
    window.__camAt = camAt;
})();
