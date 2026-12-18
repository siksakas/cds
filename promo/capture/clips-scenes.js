// The portfolio video clips: each sets the shelf up with the stills' helpers (stills-scenes.js,
// window.__S) and returns { frames, at(f) }. at(f) runs before each frame (60 fps, one app step
// a frame): it moves the camera and makes things happen on the shelf at the right frames.
(function () {
    const S = window.__S;
    const C = function () { return window.__cap; };
    const CLIPS = {};
    window.CLIPS = CLIPS;

    // ---------- Camera ----------
    const smooth = function (t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const gentle = function (t) { t = Math.max(0, Math.min(1, t)); return (1 - Math.cos(Math.PI * t)) / 2; };
    function mix(a, b, t) {
        const m = function (x, y) { return x + (y - x) * t; };
        return {
            target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
            yaw: m(a.yaw, b.yaw), pitch: m(a.pitch, b.pitch), dist: m(a.dist, b.dist), fov: m(a.fov, b.fov),
        };
    }
    // Views to pass through, each at a frame: [[f, view], ...], eased between each pair
    function path(keys, f) {
        if (f <= keys[0][0]) return keys[0][1];
        for (let i = 0; i < keys.length - 1; i++) {
            const a = keys[i], b = keys[i + 1];
            if (f <= b[0]) return mix(a[1], b[1], gentle((f - a[0]) / (b[0] - a[0])));
        }
        return keys[keys.length - 1][1];
    }
    const look = function (v) { window.__camState = S.camOf(v); };
    const view = function (box, o) { return S.aim(box, Object.assign({ only: true }, o)); };
    // A view moved: turned (yaw), raised (pitch), pulled back (dist times), slid (dx)
    function nudge(v, o) {
        const w = mix(v, v, 0);
        if (o.yaw) w.yaw += o.yaw;
        if (o.pitch) w.pitch += o.pitch;
        if (o.dist) w.dist *= o.dist;
        if (o.dx) w.target[0] += o.dx;
        if (o.dy) w.target[1] += o.dy;
        return w;
    }

    const seconds = function (s) { return Math.round(s * 60); };

    // ---------- The clips ----------

    // CDs dropping onto an empty shelf, one after another, the camera easing in
    CLIPS["cds-drop"] = {
        setup: function () {
            S.set({ frame: "wall", wood: "oak", width: 70, shelves: [{ piles: [["upright", S.recs(0, 9)]] }] });
            const T = C().THREE;
            const box = new T.Box3(new T.Vector3(-38, -2, -10), new T.Vector3(-8, 40, 10));
            const a = view(box, { yaw: 0.5, pitch: 0.16, pad: 1.0, fov: 22 });
            const b = nudge(a, { yaw: -0.22, dist: 0.9, pitch: -0.05 });
            let dropped = false;
            return {
                frames: seconds(5),
                at: function (f) {
                    if (!dropped && f >= 0) {
                        dropped = true;
                        C().cases.forEach(function (c, i) { if (c) S.dropIn(c.group, 20 + i * 14, 26, 0.14 * (i % 2 ? 1 : -1)); });
                    }
                    look(path([[0, a], [seconds(5), b]], f));
                },
            };
        },
    };

    // Games from the store dropping in next to the CDs: the app's own fall
    CLIPS["games-drop"] = {
        setup: function () {
            const g = S.games().slice(0, 6);
            S.set({ frame: "wall", wood: "walnut", width: 70, shelves: [{ piles: [["upright", S.recs(0, 6)]] }] });
            const T = C().THREE;
            const box = new T.Box3(new T.Vector3(-38, -2, -10), new T.Vector3(-4, 34, 10));
            const a = view(box, { yaw: 0.42, pitch: 0.16, pad: 1.05, fov: 22 });
            const b = nudge(a, { yaw: -0.25, pitch: -0.04, dist: 0.92 });
            let bought = false;
            return {
                frames: seconds(4.5),
                at: function (f) {
                    if (!bought && f >= seconds(0.2)) {
                        bought = true;
                        owned = owned.concat(g);
                        layout.shelves[0].piles.push({ style: "upright", records: g.map(S.key) });
                        window.drawShelf3d(owned, g);
                    }
                    look(path([[0, a], [seconds(4.5), b]], f));
                },
            };
        },
    };

    // One pile going through every pose, the camera slowly circling
    const POSES = ["upright", "leaning", "slanted", "stacked", "fanned", "display", "racked", "upright"];
    function restyleClip(records, wood) {
        return {
            setup: function () {
                S.set({ frame: "wall", wood: wood, width: 60, shelves: [{ piles: [["upright", records()]] }] });
                layout.shelves[0].piles[0].x = 18; S.redraw(); // in the middle of the shelf
                // Frame the widest pose (face out), so nothing leaves the picture
                layout.shelves[0].piles[0].style = "display"; S.redraw();
                const wide = view(S.boxOf(S.casesOnRow(0)), { yaw: 0, pitch: 0.2, pad: 1.3 });
                layout.shelves[0].piles[0].style = "upright"; S.redraw();
                // ...but centred between it and the upright pile, so every pose sits near the middle
                const tall = view(S.boxOf(S.casesOnRow(0)), { yaw: 0, pitch: 0.2 });
                wide.target[0] = (wide.target[0] + tall.target[0]) / 2;
                wide.target[1] = Math.max(wide.target[1], tall.target[1]);
                const each = seconds(1.25);
                const total = each * (POSES.length - 1) + seconds(0.8);
                const a = nudge(wide, { yaw: 0.45, dist: 0.95 }), b = nudge(wide, { yaw: -0.3, pitch: 0.04 });
                return {
                    frames: total,
                    at: function (f) {
                        const n = f / each;
                        if (f > 0 && f % each === 0 && n < POSES.length) {
                            layout.shelves[0].piles[0].style = POSES[n];
                            S.redraw();
                        }
                        look(path([[0, a], [total, b]], f));
                    },
                };
            },
        };
    }
    CLIPS["restyle-cds"] = restyleClip(function () { return S.recs(4, 7); }, "birch");
    CLIPS["restyle-games"] = restyleClip(function () { return S.games().slice(0, 6); }, "walnut");

    // Pointing along a row of CDs: each lifts up as you pass it
    CLIPS.browse = {
        setup: function () {
            S.set({ frame: "wall", wood: "birch", width: 60, shelves: [{ piles: [["upright", S.recs(10, 12)]] }] });
            const box = S.boxOf(S.casesOnRow(0));
            const a = view(box, { yaw: 0.55, pitch: 0.16, pad: 1.6, lift: 2 });
            const b = nudge(a, { yaw: -0.2 });
            const count = C().cases.filter(Boolean).length;
            const each = seconds(0.35);
            const total = seconds(0.6) + each * count + seconds(0.8);
            return {
                frames: total,
                at: function (f) {
                    const i = Math.floor((f - seconds(0.6)) / each);
                    C().setHover(i >= 0 && i < count ? i : null);
                    look(path([[0, a], [total, b]], f));
                },
            };
        },
    };

    // A magazine's cover changing, the camera drifting in
    CLIPS.magazine = {
        setup: function () {
            S.set({ frame: "wall", wood: "walnut", width: 60, shelves: [{ piles: [["upright", S.recs(3, 5)]] }], things: [{ kind: "magazine", shelf: 0, cover: 0 }, { kind: "pile", shelf: 0, cover: 2 }] });
            const box = S.boxOf(S.thingsOf("magazine").concat(S.thingsOf("pile")));
            const a = view(box, { yaw: 0.4, pitch: 0.16, pad: 1.45 });
            const b = nudge(a, { yaw: -0.25, dist: 0.88 });
            const each = seconds(0.9);
            const total = each * 5 + seconds(0.4);
            return {
                frames: total,
                at: function (f) {
                    if (f > 0 && f % each === 0 && f / each < 5) {
                        const n = f / each;
                        layout.things[0].cover = n; layout.things[1].cover = (n + 2) % 5;
                        S.redraw();
                    }
                    look(path([[0, a], [total, b]], f));
                },
            };
        },
    };

    // The toy car switching through every model
    CLIPS.toycar = {
        setup: function () {
            S.set({ frame: "wall", wood: "oak", width: 55, shelves: [{ piles: [["stacked", S.recs(30, 4)]] }], things: [{ kind: "toycar", shelf: 0, variant: 0 }, { kind: "clock", shelf: 0 }] });
            for (let n = 4; n >= 0; n--) { layout.things[0].variant = n; S.redraw(); } // load every car
            const box = S.boxOf(S.one("toycar"));
            const a = view(box, { yaw: 0.5, pitch: 0.2, pad: 1.6 });
            const b = nudge(a, { yaw: -0.4, pitch: -0.05 });
            const each = seconds(0.8);
            const total = each * 5 + seconds(0.3);
            return {
                frames: total,
                at: function (f) {
                    if (f > 0 && f % each === 0 && f / each < 5) { layout.things[0].variant = f / each; S.redraw(); }
                    look(path([[0, a], [total, b]], f));
                },
            };
        },
    };

    // A slow slide along a shelf of objects
    CLIPS.objects = {
        setup: function () {
            S.set({
                frame: "wall", wood: "pine", width: 150,
                shelves: [{ piles: [["upright", S.recs(20, 5)]] }],
                things: [
                    { kind: "label", shelf: 0, label: "Japan" },
                    { kind: "discman", shelf: 0 },
                    { kind: "headphones", shelf: 0 },
                    { kind: "console", shelf: 0 },
                    { kind: "digicam", shelf: 0, variant: 0 },
                    { kind: "polaroid", shelf: 0, photo: "imgs/bixby.jpg", caption: "summer" },
                    { kind: "clock", shelf: 0 },
                    { kind: "toycar", shelf: 0, variant: 3 },
                    { kind: "digicam", shelf: 0, variant: 1 },
                    { kind: "toycar", shelf: 0, variant: 2 },
                ],
            });
            const all = S.everything();
            const T = C().THREE;
            const size = all.getSize(new T.Vector3());
            const left = all.clone(); left.max.x = left.min.x + size.x * 0.32;
            const right = all.clone(); right.min.x = right.max.x - size.x * 0.32;
            const a = view(left, { yaw: 0.42, pitch: 0.2, pad: 1.05 });
            const b = view(right, { yaw: 0.3, pitch: 0.2, pad: 1.05 });
            const total = seconds(7);
            return { frames: total, at: function (f) { look(path([[0, a], [total, b]], f)); } };
        },
    };

    // The whole collection, the camera circling slowly round
    function heroOrbit(dark) {
        return {
            setup: function () {
                S.HERO(dark ? "wall" : "wall", dark ? "walnut" : "birch");
                const btn = document.getElementById("toggle-dark");
                if ((btn.getAttribute("aria-pressed") === "true") !== dark) btn.click();
                const v = view(S.everything(), { yaw: 0, pitch: 0.14, pad: 1.12 });
                const a = nudge(v, { yaw: 0.45, pitch: 0.04 }), b = nudge(v, { yaw: -0.4, pitch: -0.02, dist: 0.95 });
                const total = seconds(7);
                return { frames: total, at: function (f) { look(path([[0, a], [total, b]], f)); } };
            },
            after: function () {
                const btn = document.getElementById("toggle-dark");
                if (btn.getAttribute("aria-pressed") === "true") btn.click();
            },
        };
    }
    CLIPS.hero = heroOrbit(false);
    CLIPS["hero-dark"] = heroOrbit(true);

    // The reeded glass door sliding across, and back
    CLIPS.door = {
        setup: function () {
            const g = S.games(), bk = S.books();
            S.set({
                frame: "cubby", wood: "walnut",
                shelves: [
                    { piles: [["upright", S.recs(0, 10)], ["leaning", S.recs(10, 4)]], door: "left", dividers: 1 },
                    { piles: [["stacked", g.slice(0, 4)]], door: "left", dividers: 1 },
                ],
                things: bk.slice(0, 4).map(function (x) { return { kind: "book", shelf: 1, book: x }; })
                    .concat([{ kind: "discman", shelf: 0 }, { kind: "clock", shelf: 1 }]),
            });
            const v = view(S.everything(), { yaw: 0.3, pitch: 0.14, pad: 1.1 });
            const a = nudge(v, { yaw: 0.12 }), b = nudge(v, { yaw: -0.15, dist: 0.93 });
            const total = seconds(6);
            const at = [[seconds(0.8), 0, "right"], [seconds(1.6), 1, "right"], [seconds(3.6), 0, "left"], [seconds(4.4), 1, "left"]];
            return {
                frames: total,
                at: function (f) {
                    for (const e of at) if (f === e[0]) { layout.shelves[e[1]].door = e[2]; S.redraw(); }
                    look(path([[0, a], [total, b]], f));
                },
            };
        },
    };

    // The same collection in one frame and wood after another (a cut each time)
    CLIPS.frames = {
        setup: function () {
            S.HERO();
            const looks = [["wall", "birch"], ["wall", "walnut"], ["cubby", "oak", 2], ["mesh", "white"], ["rack", "pine"], ["cubby", "ebony", 1], ["rack", "cherry"]];
            // Load every wood first, so each cut shows it straight away
            for (const l of looks) { layout.frame = { type: l[0], wood: l[1] }; S.redraw(); }
            const each = seconds(0.9);
            const total = each * looks.length;
            const v = view(S.everything(), { yaw: 0.32, pitch: 0.16, pad: 1.15 });
            const a = nudge(v, { yaw: 0.15 }), b = nudge(v, { yaw: -0.15 });
            return {
                frames: total,
                at: function (f) {
                    if (f % each === 0) {
                        const l = looks[f / each];
                        layout.frame = { type: l[0], wood: l[1] };
                        for (const s of layout.shelves) { if (l[2]) s.dividers = l[2]; else delete s.dividers; }
                        S.redraw();
                    }
                    look(path([[0, a], [total, b]], f));
                },
            };
        },
    };
})();
