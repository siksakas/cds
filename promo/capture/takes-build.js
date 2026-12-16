// The "Build" promo's takes (DESIGN-build.md): no words, only the shelf. Loaded instead of
// takes.js with TAKES=takes-build.js. Runs in the page next to the app's own scripts, so it sets
// `owned` and `layout` and redraws with the app's own drawShelf3d().
//
// Timing is in beats of the music (122 BPM). bf(n) is the video frame of beat n; beat 128 (the
// music's drop) is frame 803. A take's own frame 0 is its shot's first frame in the video.
(function () {
    const C = function () { return window.__cap; };
    const EASE = window.__EASE;
    const key = function (r) { return r.title + "|" + r.artist; };
    const SPB = 30 * 60 / 122;
    const bf = function (n) { return 803 + (n - 128) * SPB; };
    // Where each shot starts in the video (same numbers as src/build/timeline.ts)
    const beatF = function (n) { return Math.round(bf(n)); };
    const SHOT = { build: 0, rack: beatF(102), morph: beatF(108), frames: beatF(116), cuts: beatF(128) };
    window.__buildShots = SHOT;

    const PICKS = cds.map(function (r) { return { title: r.title, artist: r.artist, year: r.year, cover: { "4:00A.M.": "imgs/4AM.jpg", "A Letter": "imgs/letter.jpeg", "Dive": "imgs/dive.jpeg", "Wishful Thinking": "imgs/wishful.jpeg", "Why I Love You": "imgs/love.png", "m.i.a.?": "imgs/yuni.jpg", "both of us": "imgs/bixby.jpg" }[r.title] }; });
    function allRecords() { return PICKS.concat(window.__albums).slice(0, 37); }
    function redraw() { window.drawShelf3d(owned, []); }
    const clamp01 = function (t) { return Math.max(0, Math.min(1, t)); };

    // ---------- Camera ----------
    // Keys: { f, target, yaw, pitch, dist, fov }, eased between (smooth, or the key's own ease)
    function camAt(keys, f) {
        let a = keys[0], b = keys[keys.length - 1];
        for (let i = 0; i < keys.length - 1; i++) {
            if (f >= keys[i].f && f <= keys[i + 1].f) { a = keys[i]; b = keys[i + 1]; break; }
        }
        if (f <= keys[0].f) b = a;
        if (f >= keys[keys.length - 1].f) a = b;
        const t = a === b ? 0 : (b.ease || EASE.smooth)(clamp01((f - a.f) / (b.f - a.f)));
        const m = function (x, y) { return x + (y - x) * t; };
        const target = [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])];
        const yaw = m(a.yaw, b.yaw), pitch = m(a.pitch, b.pitch), dist = m(a.dist, b.dist);
        return {
            target: target,
            pos: [target[0] + Math.sin(yaw) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] + Math.cos(yaw) * Math.cos(pitch) * dist],
            fov: m(a.fov || 26, b.fov || 26),
            shift: 0,
        };
    }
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
        return Math.max(byH, byW) * (margin || 1.2) + size.z;
    }
    function frameCenter() {
        const c = contentBox().getCenter(new (C().THREE).Vector3());
        return [c.x, c.y, c.z];
    }

    // ---------- Moving things ----------
    // The app places cases, things and racks itself every frame; the harness's tweens move them
    // after that, from a remembered pose to where they are now.
    const tickOf = function (f) { return (window.__simTick || 0) + (f - window.__frameNow) * 2; }; // (no tick yet on frame 0)
    function dropIn(holder, atFrame, height, spin) {
        const to = window.__poseOf(holder);
        const THREE = C().THREE;
        const from = { p: to.p.clone().add(new THREE.Vector3(0, height, 0)), q: to.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin || 0, (spin || 0) * 0.4))), s: to.s };
        window.__capTween(holder, from, { dur: 30, kind: "drop", start: tickOf(atFrame), hideUntilStart: true });
    }
    function caseObj(c) {
        let found = c.group;
        c.group.traverse(function (o) { if (o.userData && o.userData.index !== undefined && found === c.group) found = o; });
        return found;
    }
    // Where every case, thing and rack is now, so after a redraw they can glide to their new places
    function snapshot() {
        const s = { cases: {}, things: new Map(), racks: new Map() };
        for (const c of C().cases) if (c) s.cases[key(c.record)] = window.__poseOf(caseObj(c));
        for (const t of C().things) s.things.set(t.thing, window.__poseOf(t.group));
        for (const p of C().piles) if (p.rack) s.racks.set(p.pile, window.__poseOf(p.rack));
        return s;
    }
    function glideAll(before, opts) {
        const o = opts || {};
        for (const c of C().cases) {
            if (!c) continue;
            const from = before.cases[key(c.record)];
            if (!from) continue;
            c.slideX = c.slideY = 0;
            c.group.position.set(c.restX, c.restY, c.restZ);
            c.group.updateMatrixWorld(true);
            window.__capCaseTween(c.group, caseObj(c), from, {
                dur: o.dur || 40, arc: o.arcFor ? o.arcFor(c) : 0, lag: o.lag || 0,
                start: (window.__simTick || 0) + (o.delayFor ? o.delayFor(c) : 0),
            });
        }
        for (const t of C().things) {
            const from = before.things.get(t.thing);
            if (!from) continue;
            t.slideX = t.slideY = 0;
            window.__capTween(t.group, from, { dur: o.dur || 40 });
        }
        for (const p of C().piles) {
            if (!p.rack) continue;
            const from = before.racks.get(p.pile);
            if (from) window.__capTween(p.rack, from, { dur: o.dur || 40 });
        }
    }

    // Frame parts aren't placed by the app each frame, so they're moved here directly, in their
    // own parent's space: each falls from `height` above its place with the harness's drop curve
    // (gravity, then a tiny settle), landing 72% of the way through.
    const partMoves = [];
    function dropCurve(t) {
        const T = 0.72;
        if (t < T) return (t / T) * (t / T);
        const u = (t - T) / (1 - T);
        return 1 - Math.abs(Math.sin(u * Math.PI * 1.5)) * 0.035 * (1 - u);
    }
    function dropPart(obj, startF, height, durF) {
        partMoves.push({ obj: obj, base: obj.position.y, start: startF, dur: durF || 15, height: height });
        obj.visible = false;
    }
    function movePartsAt(sub) {
        for (const m of partMoves) {
            const t = (sub - m.start) / m.dur;
            m.obj.visible = t >= 0;
            m.obj.position.y = m.base + m.height * (1 - dropCurve(clamp01(t)));
        }
    }

    // ---------- Shelves ----------
    // The hero shelf: a steel rack in walnut, three shelves, wire racks, every pile style
    function heroLayout(firstMiddle) {
        const k = allRecords().map(key);
        const take = function (n) { return k.splice(0, n); };
        return {
            shelves: [
                { piles: [{ style: "racked", records: take(9) }, { style: "racked", records: take(7) }], dividers: 1 },
                { piles: [{ style: firstMiddle || "upright", records: take(6) }, { style: "leaning", records: take(5) }, { style: "stacked", records: take(4) }], dividers: 1 },
                { piles: [{ style: "racked", records: take(6) }], dividers: 1 },
            ],
            things: [
                { kind: "discman", shelf: 0, x: 33 },
                { kind: "polaroid", shelf: 0, x: 62, photo: "imgs/4AM.jpg", caption: "home" },
                { kind: "magazine", shelf: 1, cover: 0 },
                { kind: "pile", shelf: 2, cover: 4 },
                { kind: "digicam", shelf: 2, variant: 0 },
            ],
            frame: { type: "rack", wood: "walnut" },
            width: 82,
        };
    }
    function setLayout(l, n) {
        owned = allRecords().slice(0, n || 37);
        layout = l;
        redraw();
    }

    const TAKES = {};

    // S1 BUILD: the steel rack is put together piece by piece, then filled
    TAKES.build = {
        frames: 425,
        setup: function () { setLayout(heroLayout()); },
        at: function (f, sub) {
            window.__frameNow = f;
            if (f === 0 && sub === 0) TAKES.build.plan();
            movePartsAt(sub);
            if (!TAKES.build.keys) {
                const c = frameCenter(), d = fitDist(1.12);
                TAKES.build.keys = [
                    { f: 0, target: [c[0], c[1] + 3, c[2]], yaw: 0.78, pitch: 0.28, dist: d * 1.16 },
                    { f: 170, target: [c[0], c[1] + 1, c[2]], yaw: 0.58, pitch: 0.23, dist: d * 1.1 },
                    { f: Math.round(bf(95)), target: c, yaw: 0.44, pitch: 0.19, dist: d * 0.94 },
                    { f: Math.round(bf(99)), target: c, yaw: 0.3, pitch: 0.15, dist: d * 1.0, ease: EASE.out },
                    { f: 425, target: c, yaw: 0.26, pitch: 0.145, dist: d * 1.02 },
                ];
            }
            window.__camState = camAt(TAKES.build.keys, sub);
        },
        plan: function () {
            const THREE = C().THREE;
            const frame = C().world.children[0];
            const size = function (o) { return new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); };
            const rows = [], posts = [], others = [];
            for (const o of frame.children) {
                if (o.userData.shelf !== undefined) rows.push(o);
                else if (o.isGroup && size(o).y > 40) posts.push(o);
                else others.push(o);
            }
            rows.sort(function (a, b) { return a.position.y - b.position.y; }); // bottom shelf first
            posts.forEach(function (p, i) { dropPart(p, bf(74 + i * 0.5), 90, 16); });
            others.forEach(function (o) { dropPart(o, bf(76), 70, 16); });
            rows.forEach(function (r, i) { dropPart(r, bf(77 + i), 34, 14); });
            // The planks: three a shelf, back to front, bottom shelf first, faster and faster
            const planks = [];
            rows.forEach(function (r) {
                const own = r.children.filter(function (m) { const s = size(m); return m.isMesh && s.x > 50 && s.y > 1 && s.z > 4 && s.z < 8; });
                own.sort(function (a, b) { return a.position.z - b.position.z; });
                planks.push.apply(planks, own);
            });
            const gaps = [0, 0.8, 1.5, 2.1, 2.6, 3.05, 3.45, 3.8, 4.1];
            planks.forEach(function (p, i) { dropPart(p, bf(80 + gaps[i]), 22, 13); });
            TAKES.build.landings = {
                posts: posts.map(function (p, i) { return bf(74 + i * 0.5) + 16 * 0.72; }),
                braces: bf(76) + 16 * 0.72,
                rows: rows.map(function (r, i) { return bf(77 + i) + 14 * 0.72; }),
                planks: planks.map(function (p, i) { return bf(80 + gaps[i]) + 13 * 0.72; }),
            };

            // The racks land, then the CDs pour in (top shelf first, left to right), faster and faster
            const racks = C().piles.filter(function (p) { return p.rack; });
            racks.sort(function (a, b) { return a.row - b.row || a.left - b.left; });
            racks.forEach(function (p, i) { dropIn(p.rack, bf(85.5 + i * 0.5), 30, 0); });
            const order = [];
            for (const p of C().piles.slice().sort(function (a, b) { return a.row - b.row || a.left - b.left; })) order.push.apply(order, p.parts);
            const n = order.length, T = 4.5 * SPB;
            order.forEach(function (c, i) { dropIn(c.group, bf(87) + T * Math.sqrt(i / (n - 1)), 24, 0.1 * (i % 2 ? 1 : -1)); });
            const things = C().things.slice();
            things.forEach(function (t, i) { dropIn(t.group, bf(92.5 + i * 0.5), 34, 0.18 * (i % 2 ? -1 : 1)); });
        },
    };

    TAKES.build.probe = function () {
        const THREE = C().THREE;
        const fb = C().frameBox, cb = contentBox();
        const big = [];
        C().world.traverse(function (o) {
            if (!o.isMesh) return;
            const b = new THREE.Box3().setFromObject(o);
            if (b.max.x > 45 || b.min.x < -45 || b.max.y > 25) big.push({ name: o.name, parent: o.parent && o.parent.type, min: b.min.toArray().map(Math.round), max: b.max.toArray().map(Math.round), transparent: !!(o.material && o.material.transparent) });
        });
        return { frameBox: [fb.min.toArray(), fb.max.toArray()], contentBox: [cb.min.toArray(), cb.max.toArray()], big: big.slice(0, 20) };
    };

    // S2 RACK: a low close-up of the wire rack, round its end, one case lifts out
    TAKES.rack = {
        frames: 92,
        setup: function () { setLayout(heroLayout()); },
        at: function (f, sub) {
            window.__frameNow = f;
            if (!TAKES.rack.keys) {
                const racks = C().piles.filter(function (p) { return p.rack && p.row === 0; }).sort(function (a, b) { return a.left - b.left; });
                const r = racks[1];
                TAKES.rack.lifted = r.parts[r.parts.length - 1].index;
                const x = r.left + r.width;
                TAKES.rack.keys = [
                    { f: 0, target: [x - 5, 6.5, 1], yaw: 1.08, pitch: 0.2, dist: 44 },
                    { f: 92, target: [x - 5.5, 6.5, 1.5], yaw: 0.6, pitch: 0.13, dist: 38 },
                ];
            }
            if (sub === f && f === Math.round(bf(104) - SHOT.rack)) C().setHover(TAKES.rack.lifted);
            window.__camState = camAt(TAKES.rack.keys, sub);
        },
    };

    // S3 MORPH: one pile on the middle shelf goes upright → leaning → stacked → into a rack
    const MORPH_AT = { leaning: Math.round(bf(109) - SHOT.morph), stacked: Math.round(bf(111) - SHOT.morph), racked: Math.round(bf(113) - SHOT.morph) };
    window.__morphAt = MORPH_AT;
    TAKES.morph = {
        frames: 122,
        setup: function () { setLayout(heroLayout()); },
        at: function (f, sub) {
            window.__frameNow = f;
            if (!TAKES.morph.keys) {
                const p = C().piles.filter(function (q) { return q.row === 1; }).sort(function (a, b) { return a.left - b.left; })[0];
                const x = p.left + 6.5;
                TAKES.morph.keys = [
                    { f: 0, target: [x, -27 + 7, 1], yaw: 0.5, pitch: 0.17, dist: 50 },
                    { f: 122, target: [x + 0.5, -27 + 7, 1], yaw: 0.3, pitch: 0.16, dist: 43 },
                ];
            }
            if (sub === f) {
                const pile = layout.shelves[1].piles[0];
                if (f === MORPH_AT.leaning) {
                    const b = snapshot();
                    pile.style = "leaning";
                    redraw();
                    glideAll(b, { dur: 40, lag: 0.25, arcFor: function (c) { return c.pile.pile === pile && c.pile.parts.indexOf(c) === c.pile.parts.length - 1 ? 0.8 : 0; } });
                } else if (f === MORPH_AT.stacked) {
                    const b = snapshot();
                    pile.style = "stacked";
                    redraw();
                    glideAll(b, {
                        dur: 44, lag: 0.2,
                        arcFor: function (c) { return c.flat ? 4 + c.pile.parts.indexOf(c) * 2 : 0; },
                        delayFor: function (c) { return c.flat ? c.pile.parts.indexOf(c) * 7 : 0; },
                    });
                } else if (f === MORPH_AT.racked) {
                    const b = snapshot();
                    pile.style = "racked";
                    redraw();
                    glideAll(b, { dur: 40, arcFor: function (c) { return c.pile.pile === pile ? 6 - c.pile.parts.indexOf(c) * 0.6 : 0; }, delayFor: function (c) { return c.pile.pile === pile ? 8 + c.pile.parts.indexOf(c) * 3 : 0; } });
                    const info = C().piles.find(function (q) { return q.pile === pile; });
                    dropIn(info.rack, f, 16, 0);
                }
            }
            window.__camState = camAt(TAKES.morph.keys, sub);
        },
    };

    // S4 FRAMES: the same shelf, its frame and wood swapping on the beat while the camera turns
    const FRAME_STEPS = [
        { beat: 118, type: "cubby", wood: "oak" },
        { beat: 120, type: "mesh", wood: "white" },
        { beat: 122, type: "wall", wood: "cherry" },
        { beat: 124, type: "cubby", wood: "white" },
        { beat: 126, type: "rack", wood: "pine" },
    ].map(function (s) { return Object.assign({ at: Math.round(bf(s.beat) - SHOT.frames) }, s); });
    window.__frameSteps = FRAME_STEPS;
    TAKES.frames = {
        frames: 180,
        setup: function () { setLayout(heroLayout("racked")); },
        at: function (f, sub) {
            window.__frameNow = f;
            if (!TAKES.frames.keys) {
                const c = frameCenter(), d = fitDist(1.12);
                TAKES.frames.keys = [
                    { f: 0, target: c, yaw: 0.62, pitch: 0.2, dist: d * 1.08 },
                    { f: 180, target: c, yaw: 0.08, pitch: 0.15, dist: d * 1.04 },
                ];
                TAKES.frames.keys[1].ease = function (t) { return t; }; // an even turn across the swaps
            }
            const step = sub === f && FRAME_STEPS.find(function (s) { return s.at === f; });
            if (step) {
                layout.frame = { type: step.type, wood: step.wood };
                redraw();
                // the new shelf, already loaded, drops into place as one piece (so nothing it holds
                // can pass through its boards on the way)
                partMoves.length = 0;
                dropPart(C().world, f, 3, 9);
            }
            movePartsAt(sub);
            window.__camState = camAt(TAKES.frames.keys, sub);
        },
    };

    // S5 + S6 CUTS: six different shelves, filmed along the same even orbit, so the cuts between
    // them keep the turn going. The last one (the hero) keeps turning into the end.
    function shelfOf(type, wood, rows, things, dividers) {
        const k = allRecords().map(key);
        return {
            shelves: rows.map(function (r) {
                return { piles: r.map(function (p) { return { style: p[0], records: k.splice(0, p[1]) }; }), dividers: dividers || 0 };
            }),
            things: things, frame: { type: type, wood: wood },
        };
    }
    // (made when a take starts: the album list arrives after this file loads)
    const VARIANTS = [
        // a record shop: every pile in a wire rack
        function () { return shelfOf("mesh", "white", [[["racked", 10], ["racked", 8]], [["racked", 9]], [["racked", 10]]],
            [{ kind: "magazine", shelf: 1, cover: 2 }, { kind: "discman", shelf: 2 }]); },
        // a walnut bookcase with two dividers a shelf
        function () { return shelfOf("cubby", "walnut", [[["leaning", 6], ["upright", 5]], [["stacked", 4], ["upright", 7]], [["leaning", 5]]],
            [{ kind: "polaroid", shelf: 0, photo: "imgs/dive.jpeg", caption: "home" }, { kind: "pile", shelf: 2, cover: 1 }, { kind: "digicam", shelf: 2, variant: 1 }], 2); },
        // a minimal white wall shelf, two shelves
        function () { return shelfOf("wall", "white", [[["leaning", 7]], [["upright", 8], ["stacked", 3]]],
            [{ kind: "discman", shelf: 0 }, { kind: "polaroid", shelf: 1, photo: "imgs/yuni.jpg", caption: "home" }, { kind: "digicam", shelf: 1, variant: 0 }]); },
        // an oak bookcase: stacks and racks
        function () { return shelfOf("cubby", "oak", [[["stacked", 4], ["stacked", 3], ["racked", 6]], [["racked", 8]], [["leaning", 6], ["upright", 10]]],
            [{ kind: "magazine", shelf: 1, cover: 3 }], 1); },
        // a dense cherry wall shelf
        function () { return shelfOf("wall", "cherry", [[["upright", 12], ["leaning", 6]], [["stacked", 4], ["upright", 9]], [["leaning", 6]]],
            [{ kind: "discman", shelf: 1 }, { kind: "pile", shelf: 2, cover: 0 }]); },
        // the hero, as the shelf ended up
        function () { return heroLayout("racked"); },
    ];
    const CUT = 2 * SPB;
    const ORBIT = 330;
    VARIANTS.forEach(function (v, i) {
        const last = i === VARIANTS.length - 1;
        TAKES["cut" + i] = {
            frames: last ? ORBIT : Math.ceil((i + 1) * CUT) + 2,
            from: Math.floor(i * CUT) - 1,
            setup: function () { setLayout(v()); },
            at: function (f, sub) {
                window.__frameNow = f;
                const me = TAKES["cut" + i];
                if (!me.c) { me.c = frameCenter(); me.d = fitDist(1.1) * (i === 2 ? 1.12 : 1); } // the wall shelf sits low and big: a little further back
                const t = sub / ORBIT;
                window.__camState = camAt([{ f: 0, target: me.c, yaw: 0.66 - 1.1 * t, pitch: 0.16 + 0.03 * t, dist: me.d * 1.03 }], 0);
            },
        };
    });

    window.TAKES = TAKES;
})();
