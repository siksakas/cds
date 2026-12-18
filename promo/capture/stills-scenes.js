// The portfolio stills: each scene sets the shelf up (with the app's own layout and
// drawShelf3d) and lists its shots. A shot can change the scene first (`do`), wait for
// covers to load (`wait`, ms), let the app's animation run (`tick`), and aim the camera (`cam`).
(function () {
    const C = function () { return window.__cap; };
    const key = function (r) { return recordKey(r); }; // shelf.js: a game's key is its own
    const SCENES = {};
    window.SCENES = SCENES;

    // ---------- Contents ----------
    const recs = function (from, n) { return window.__albums.slice(from, from + n); };
    const GAME_PLATFORMS_FOR = {
        "Persona 5 Royal": ["PS4"], "Final Fantasy VII Remake": ["PS5"], "Mario Kart 8 Deluxe": ["Switch"],
        "Katamari Damacy": ["PS2"], "Final Fantasy VII": ["PS1"], "Animal Crossing": ["NGC"],
    };
    const games = function () {
        return window.__games.map(function (g) {
            return Object.assign({}, g, GAME_PLATFORMS_FOR[g.title] ? { platforms: GAME_PLATFORMS_FOR[g.title] } : {});
        });
    };
    const books = function () { return window.__books.slice(); };

    // state: { frame, wood, width, shelves: [{ piles: [[style, records]], door, dividers }], things }
    function set(state) {
        const records = [];
        const shelves = state.shelves.map(function (s) {
            const shelf = { piles: (s.piles || []).map(function (p) {
                for (const r of p[1]) records.push(r);
                return { style: p[0], records: p[1].map(key) };
            }) };
            if (s.door) shelf.door = s.door;
            if (s.dividers) shelf.dividers = s.dividers;
            return shelf;
        });
        owned = records;
        layout = { shelves: shelves, things: state.things || [], frame: { type: state.frame || "wall", wood: state.wood || "birch" } };
        if (state.width) layout.width = state.width;
        window.drawShelf3d(owned, []);
    }
    function redraw() { window.drawShelf3d(owned, []); }

    // ---------- Camera ----------
    function boxOf(objs) {
        const THREE = C().THREE;
        const box = new THREE.Box3();
        for (const o of objs) { o.updateMatrixWorld(true); box.expandByObject(o); }
        return box;
    }
    function everything() {
        const objs = [];
        for (const c of C().cases) if (c) objs.push(c.group);
        for (const t of C().things) objs.push(t.group);
        const box = boxOf(objs);
        if (C().frameBox) box.union(C().frameBox);
        return box;
    }
    // Aim at a box from a yaw (side to side) and pitch (from above), with room around it
    function aim(box, o) {
        o = o || {};
        const THREE = C().THREE;
        const fov = o.fov || 24;
        const yaw = o.yaw == null ? 0.3 : o.yaw, pitch = o.pitch == null ? 0.18 : o.pitch;
        const center = box.getCenter(new THREE.Vector3());
        if (o.lift) center.y += o.lift;
        if (o.dx) center.x += o.dx;
        const size = box.getSize(new THREE.Vector3());
        const v = THREE.MathUtils.degToRad(fov) / 2;
        const h = Math.atan(Math.tan(v) * 16 / 9);
        // the box as seen from this angle: its width turns with the yaw
        const w = size.x * Math.cos(yaw) + size.z * Math.sin(Math.abs(yaw));
        const ht = size.y * Math.cos(pitch) + size.z * Math.sin(pitch);
        const dist = Math.max(ht / 2 / Math.tan(v), w / 2 / Math.tan(h)) * (o.pad || 1.25) + size.z / 2;
        const view = { target: [center.x, center.y, center.z], yaw: yaw, pitch: pitch, dist: dist, fov: fov };
        if (!o.only) window.__camState = camOf(view);
        return view;
    }
    // A view ({ target, yaw, pitch, dist, fov }) as the harness's camera state
    function camOf(v) {
        const t = v.target;
        return {
            target: t.slice(),
            pos: [t[0] + Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist, t[1] + Math.sin(v.pitch) * v.dist, t[2] + Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist],
            fov: v.fov,
        };
    }
    const thing = function (i) { return C().things[i].group; };
    const thingsOf = function (kind) { return C().things.filter(function (t) { return t.thing.kind === kind; }).map(function (t) { return t.group; }); };
    const casesOf = function (pileIndex) {
        return C().cases.filter(function (c) { return c && c.pile && C().piles.indexOf(c.pile) === pileIndex; }).map(function (c) { return c.group; });
    };
    const casesOnRow = function (row) {
        return C().cases.filter(function (c) { return c && c.pile && c.pile.row === row; }).map(function (c) { return c.group; });
    };

    // For clips.mjs: the same helpers
    window.__S = {
        set: set, redraw: redraw, aim: aim, camOf: camOf, boxOf: boxOf, everything: everything,
        casesOf: function (i) { return casesOf(i); }, casesOnRow: function (r) { return casesOnRow(r); },
        thingsOf: function (k) { return thingsOf(k); }, one: function (k, v) { return one(k, v); },
        recs: recs, games: games, books: books, key: key, dropIn: dropIn, HERO: function (f, w) { HERO(f, w); },
    };

    // Each shot's own change and camera, run just before it's taken
    window.__beforeShot = function (shot) {
        if (shot.do) shot.do();
        if (shot.cam) shot.cam();
    };

    // Drop a holder in from above (from harness.js's tweens): it falls and settles
    function dropIn(holder, delay, height, spin) {
        const THREE = C().THREE;
        const to = window.__poseOf(holder);
        const from = { p: to.p.clone().add(new THREE.Vector3(0, height, 0)), q: to.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin || 0, (spin || 0) * 0.4))), s: to.s };
        window.__capTween(holder, from, { dur: 30, kind: "drop", start: window.__simTick + delay, hideUntilStart: true });
    }

    // ---------- The scenes ----------

    // The whole collection on a two-shelf wall shelf
    const HERO = function (frame, wood) {
        const g = games(), b = books();
        set({
            frame: frame || "wall", wood: wood || "birch",
            shelves: [
                { piles: [["upright", recs(0, 9)], ["leaning", recs(9, 5)], ["stacked", recs(14, 4)]] },
                { piles: [["racked", recs(18, 6)], ["leaning", g.slice(0, 5)]] },
            ],
            things: [
                { kind: "magazine", shelf: 0, cover: 1 },
                { kind: "discman", shelf: 0 },
                { kind: "polaroid", shelf: 0, photo: "imgs/4AM.jpg", caption: "tokyo '24" },
                { kind: "label", shelf: 1, label: "City pop" },
                ...b.slice(0, 4).map(function (x) { return { kind: "book", shelf: 1, book: x }; }),
                { kind: "headphones", shelf: 0 },
                { kind: "console", shelf: 1 },
                { kind: "toycar", shelf: 1, variant: 1 },
                { kind: "digicam", shelf: 1, variant: 1 },
                { kind: "pile", shelf: 1, cover: 4 },
            ],
        });
    };
    SCENES.hero = {
        setup: function () {
            HERO();
            return [
                { name: "front", cam: function () { aim(everything(), { yaw: 0.12, pitch: 0.1, pad: 1.15 }); } },
                { name: "angle", cam: function () { aim(everything(), { yaw: 0.42, pitch: 0.2, pad: 1.1 }); } },
                { name: "top-shelf", cam: function () { aim(boxOf(casesOnRow(0).concat(thingsOf("magazine"), thingsOf("polaroid"))), { yaw: 0.3, pitch: 0.1, pad: 1.15 }); } },
                { name: "bottom-shelf", cam: function () { aim(boxOf(casesOnRow(1).concat(thingsOf("book"), thingsOf("toycar"), thingsOf("console"), thingsOf("digicam"), thingsOf("pile"), thingsOf("label"))), { yaw: -0.32, pitch: 0.1, pad: 1.12 }); } },
            ];
        },
    };

    // CDs dropping onto an empty shelf, one after another
    SCENES.drop = {
        setup: function () {
            set({ frame: "wall", wood: "oak", width: 70, shelves: [{ piles: [["upright", recs(0, 7)]] }] });
            const shelfCam = function () {
                const THREE = C().THREE;
                aim(new THREE.Box3(new THREE.Vector3(-36, -2, -10), new THREE.Vector3(6, 26, 10)), { yaw: 0.34, pitch: 0.16, pad: 1.0, fov: 22 });
            };
            return [
                { name: "1-empty", cam: function () {
                    shelfCam();
                    C().cases.forEach(function (c, i) { if (c) dropIn(c.group, 4 + i * 13, 26, 0.14 * (i % 2 ? 1 : -1)); });
                } },
                { name: "2-first", tick: 26 },
                { name: "3-falling", tick: 48 },
                { name: "4-more", tick: 72 },
                { name: "5-last", tick: 96 },
                { name: "6-landed", tick: 180 },
            ];
        },
    };

    // Every pile pose, with CDs and with games
    const POSES = ["upright", "leaning", "slanted", "stacked", "fanned", "display", "racked"];
    SCENES.poses = {
        setup: function () {
            set({ frame: "wall", wood: "birch", shelves: [{ piles: [["upright", recs(0, 6)]] }, { piles: [["upright", games().slice(0, 6)]] }] });
            const shots = [];
            for (const style of POSES) {
                for (const row of [0, 1]) {
                    shots.push({
                        name: style + (row ? "-games" : "-cds"), wait: 1200,
                        do: function () { for (const sh of layout.shelves) sh.piles[0].style = style; redraw(); },
                        cam: function () { aim(boxOf(casesOnRow(row)), { yaw: 0.42, pitch: 0.2, pad: 1.45 }); },
                    });
                }
            }
            return shots;
        },
    };

    // Ways to keep CDs: upright, leaning, stacked and in a rack
    SCENES.piles = {
        setup: function () {
            set({ frame: "wall", wood: "white", shelves: [{ piles: [["upright", recs(0, 7)], ["leaning", recs(7, 5)], ["stacked", recs(12, 5)], ["racked", recs(17, 6)]] }] });
            const pileCam = function (i, yaw) { return function () { aim(boxOf(casesOf(i)), { yaw: yaw, pitch: 0.2, pad: 1.5 }); }; };
            return [
                { name: "all", cam: function () { aim(everything(), { yaw: 0.25, pitch: 0.16, pad: 1.08 }); } },
                { name: "upright", cam: pileCam(0, 0.45) },
                { name: "leaning", cam: pileCam(1, 0.3) },
                { name: "stacked", cam: function () { aim(boxOf(casesOf(2)), { yaw: 0.3, pitch: 0.22, pad: 2.3 }); } },
                { name: "racked", cam: function () { aim(boxOf(casesOf(3)), { yaw: -0.4, pitch: 0.2, pad: 1.7, dx: 2 }); } },
            ];
        },
    };

    // One magazine, its cover changing through every cover there is
    SCENES.magazine = {
        setup: function () {
            set({ frame: "wall", wood: "walnut", width: 60, shelves: [{ piles: [["upright", recs(3, 5)]] }], things: [{ kind: "magazine", shelf: 0, cover: 0 }, { kind: "pile", shelf: 0, cover: 0 }] });
            const shots = [];
            for (let n = 0; n < 5; n++) {
                shots.push({
                    name: "cover-" + (n + 1), wait: 1500,
                    do: (function (n) { return function () { layout.things[0].cover = n; layout.things[1].cover = (n + 2) % 5; redraw(); }; })(n),
                    cam: function () { aim(boxOf(thingsOf("magazine").concat(thingsOf("pile"))), { yaw: 0.28, pitch: 0.16, pad: 1.35 }); },
                });
            }
            return shots;
        },
    };

    // Every kind of thing, each in close-up
    const one = function (kind, variant) {
        return C().things.filter(function (t) { return t.thing.kind === kind && (variant == null || t.thing.variant === variant); }).map(function (t) { return t.group; });
    };
    SCENES.objects = {
        setup: function () {
            set({
                frame: "wall", wood: "pine",
                shelves: [{ piles: [["upright", recs(20, 6)]] }],
                things: [
                    { kind: "label", shelf: 0, label: "Japan" },
                    { kind: "discman", shelf: 0 },
                    { kind: "console", shelf: 0 },
                    { kind: "digicam", shelf: 0, variant: 0 },
                    { kind: "polaroid", shelf: 0, photo: "imgs/bixby.jpg", caption: "summer" },
                    { kind: "digicam", shelf: 0, variant: 1 },
                    { kind: "magazine", shelf: 0, cover: 3 },
                ],
            });
            layout.shelves.push({ piles: [] });
            layout.things.push({ kind: "headphones", shelf: 1 }, { kind: "clock", shelf: 1 }, { kind: "toycar", shelf: 1, variant: 0 }, { kind: "toycar", shelf: 1, variant: 3 }, { kind: "toycar", shelf: 1, variant: 4 });
            redraw();
            const near = function (objs, yaw, pad, pitch) { return function () { aim(boxOf(objs()), { yaw: yaw, pitch: pitch == null ? 0.2 : pitch, pad: pad }); }; };
            return [
                { name: "all", cam: function () { aim(everything(), { yaw: 0.2, pitch: 0.14, pad: 1.05 }); } },
                { name: "discman", cam: near(function () { return one("discman"); }, 0.35, 1.25, 0.3) },
                { name: "console", cam: near(function () { return one("console"); }, 0.45, 1.15, 0.26) },
                { name: "digicam", cam: near(function () { return one("digicam", 0); }, -0.4, 1.5) },
                { name: "werlisa", cam: near(function () { return one("digicam", 1); }, 0.4, 1.5) },
                { name: "polaroid", cam: near(function () { return one("polaroid"); }, 0.25, 1.4, 0.12) },
                { name: "headphones", cam: near(function () { return one("headphones"); }, 0.4, 1.3, 0.22) },
                { name: "clock", cam: near(function () { return one("clock"); }, -0.35, 1.6, 0.16) },
                { name: "toycars", cam: near(function () { return one("toycar"); }, 0.3, 1.2, 0.2) },
                { name: "divider", cam: near(function () { return one("label").concat(casesOnRow(0)); }, 0.45, 1.25, 0.16) },
            ];
        },
    };

    // Books and game cases, bought in their stores
    SCENES.media = {
        setup: function () {
            const g = games(), b = books();
            set({
                frame: "wall", wood: "birch",
                shelves: [{ piles: [["upright", g.slice(0, 5)], ["display", g.slice(5, 8)]] }],
                things: b.map(function (x) { return { kind: "book", shelf: 0, book: x }; }),
            });
            return [
                { name: "all", cam: function () { aim(everything(), { yaw: 0.3, pitch: 0.16, pad: 1.15 }); } },
                { name: "books", cam: function () { aim(boxOf(thingsOf("book")), { yaw: 0.45, pitch: 0.16, pad: 1.4 }); } },
                { name: "games", cam: function () { aim(boxOf(casesOf(0)), { yaw: -0.4, pitch: 0.16, pad: 1.4 }); } },
                { name: "games-spines", cam: function () { aim(boxOf(casesOf(0)), { yaw: 0.05, pitch: 0.06, pad: 1.3 }); } },
                { name: "games-display", cam: function () { aim(boxOf(casesOf(1)), { yaw: 0.2, pitch: 0.14, pad: 1.75, dx: -2 }); } },
            ];
        },
    };

    // One toy car, switching through every model there is
    SCENES.toycar = {
        setup: function () {
            set({ frame: "wall", wood: "oak", width: 55, shelves: [{ piles: [["stacked", recs(30, 4)]] }], things: [{ kind: "toycar", shelf: 0, variant: 0 }, { kind: "clock", shelf: 0 }] });
            const shots = [];
            for (let n = 0; n < 5; n++) {
                shots.push({
                    name: (n + 1) + "", wait: 800,
                    do: (function (n) { return function () { layout.things[0].variant = n; redraw(); }; })(n),
                    cam: function () { aim(boxOf(one("toycar")), { yaw: 0.32, pitch: 0.18, pad: 1.45 }); },
                });
            }
            return shots;
        },
    };

    // Games bought in the store dropping onto the shelf, the app's own fall
    SCENES.gamedrop = {
        setup: function () {
            const g = games();
            set({ frame: "wall", wood: "walnut", width: 70, shelves: [{ piles: [["upright", recs(0, 6)]] }] });
            const cam = function () { aim(everything(), { yaw: 0.3, pitch: 0.16, pad: 1.0 }); };
            const buy = function () {
                const bought = g.slice(0, 6);
                owned = owned.concat(bought);
                layout.shelves[0].piles.push({ style: "upright", records: bought.map(key) });
                window.drawShelf3d(owned, bought);
            };
            return [
                { name: "1-before", cam: function () { const T = C().THREE; aim(new T.Box3(new T.Vector3(-38, -2, -10), new T.Vector3(-4, 44, 10)), { yaw: 0.3, pitch: 0.14, pad: 0.95, fov: 22 }); } },
                { name: "2-first", do: buy, tick: 48 },
                { name: "3-falling", tick: 62 },
                { name: "4-more", tick: 76 },
                { name: "5-landed", tick: 180 },
            ];
        },
    };

    // A pile changing pose mid-way: the cases turning and rising into their new places
    SCENES.restyle = {
        setup: function () {
            set({ frame: "wall", wood: "birch", width: 60, shelves: [{ piles: [["upright", recs(4, 7)]] }] });
            const cam = function () { aim(boxOf(casesOnRow(0)), { yaw: 0.4, pitch: 0.2, pad: 1.7 }); };
            const to = function (style) { return function () { layout.shelves[0].piles[0].style = style; redraw(); }; };
            return [
                { name: "1-upright", cam: cam, tick: 10 },
                { name: "2-to-stacked", do: to("stacked"), cam: cam, tick: 18 },
                { name: "3-stacked", tick: 70 },
                { name: "4-to-fanned", do: to("fanned"), cam: cam, tick: 80 },
                { name: "5-fanned", tick: 130 },
                { name: "6-to-display", do: to("display"), cam: cam, tick: 140 },
                { name: "7-display", tick: 190 },
                { name: "8-to-racked", do: to("racked"), cam: cam, tick: 198 },
                { name: "9-racked", tick: 250 },
            ];
        },
    };

    // The whole shelf against the black background
    SCENES.dark = {
        setup: function () {
            HERO("wall", "walnut");
            const dark = function (on) { const b = document.getElementById("toggle-dark"); if ((b.getAttribute("aria-pressed") === "true") !== on) b.click(); };
            dark(true);
            return [
                { name: "front", cam: function () { aim(everything(), { yaw: 0.12, pitch: 0.1, pad: 1.15 }); } },
                { name: "angle", cam: function () { aim(everything(), { yaw: -0.4, pitch: 0.18, pad: 1.1 }); } },
                { name: "top-shelf", cam: function () { aim(boxOf(casesOnRow(0).concat(thingsOf("magazine"), thingsOf("polaroid"))), { yaw: 0.35, pitch: 0.1, pad: 1.15 }); } },
                { name: "games", do: function () { dark(true); }, cam: function () { aim(boxOf(casesOnRow(1).concat(thingsOf("book"))), { yaw: -0.35, pitch: 0.12, pad: 1.25 }); } },
                { name: "zz-reset", do: function () { dark(false); }, skip: true },
            ];
        },
    };

    // The same collection in each frame and wood
    SCENES.frames = {
        setup: function () {
            HERO();
            const look = function (frame, wood, dividers) {
                return {
                    name: frame + "-" + wood, wait: 2500,
                    do: function () {
                        layout.frame = { type: frame, wood: wood };
                        for (const s of layout.shelves) { if (dividers) s.dividers = dividers; else delete s.dividers; }
                        redraw();
                    },
                    cam: function () { aim(everything(), { yaw: 0.32, pitch: 0.16, pad: 1.1 }); },
                };
            };
            return [look("wall", "white"), look("wall", "walnut"), look("cubby", "oak", 2), look("cubby", "ebony", 1), look("mesh", "white"), look("rack", "pine"), look("rack", "cherry")];
        },
    };

    // The reeded glass door sliding across a bookcase
    SCENES.door = {
        setup: function () {
            const g = games(), b = books();
            set({
                frame: "cubby", wood: "walnut",
                shelves: [
                    { piles: [["upright", recs(0, 10)], ["leaning", recs(10, 4)]], door: "left", dividers: 1 },
                    { piles: [["stacked", g.slice(0, 4)]], door: "left", dividers: 1 },
                ],
                things: b.slice(0, 4).map(function (x) { return { kind: "book", shelf: 1, book: x }; })
                    .concat([{ kind: "discman", shelf: 0 }, { kind: "clock", shelf: 1 }]),
            });
            const cam = function () { aim(everything(), { yaw: 0.3, pitch: 0.14, pad: 1.1 }); };
            const slide = function () { layout.shelves[0].door = "right"; redraw(); };
            return [
                { name: "1-closed-left", cam: cam },
                { name: "2-sliding", do: slide, tick: 10 },
                { name: "3-slid-right", tick: 120 },
                { name: "close", cam: function () { aim(boxOf(casesOnRow(0)), { yaw: 0.5, pitch: 0.12, pad: 1.15 }); } },
            ];
        },
    };
})();
