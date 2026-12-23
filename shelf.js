// Home: your shelf. After checking out, the records from your basket go up on it.
// shelf3d.js draws the shelf in 3D. This file keeps track of what's on it, handles
// editing, and keeps a hidden list of buttons (one per record) for keyboards and screen readers.

const homeEl = document.getElementById("home");
const shelfEl = document.getElementById("shelf");
const homeActionsEl = document.getElementById("home-actions");
const editActionsEl = document.getElementById("edit-actions");
const removeButton = document.getElementById("remove-selected");
const editShelfButton = document.getElementById("edit-shelf");
const shelfNameEl = document.getElementById("shelf-name");
const prevShelfButton = document.getElementById("prev-shelf");
const nextShelfButton = document.getElementById("next-shelf");
const removeShelfButton = document.getElementById("remove-shelf");
const pileButtons = document.querySelectorAll("[data-pile]");
const mergeRacksButton = document.getElementById("merge-racks");
const MOVE_STEP = 3; // cm a pile moves for each click or arrow key
const thingButtonsEl = document.getElementById("thing-buttons");
const coverPickerEl = document.getElementById("cover-picker");
const coverListEl = document.getElementById("cover-list");
const coverLabelEl = document.getElementById("cover-label");
const coverSearchForm = document.getElementById("cover-search");
const coverSearchInput = document.getElementById("cover-search-input");
const coverStatusEl = document.getElementById("cover-status");
const coverResultsEl = document.getElementById("cover-results");
const widthNameEl = document.getElementById("width-name");
const widthSlider = document.getElementById("width-slider");
const autoWidthButton = document.getElementById("auto-width");
const WIDTH_STEP = 5; // cm: shelves made wider to fit something are rounded up to this
const MIN_WIDTH = 10; // cm, the shortest a shelf can be

// What the shelves can be built from (frames.js builds each), and the woods they come in.
// shelf3d.js reads WOODS for the colour. Steel racks keep their steel but use the wood for planks.
const FRAME_TYPES = [
    { id: "wall", title: "Wall shelf", wood: true },
    { id: "cubby", title: "Bookcase", wood: true, dividers: true },
    { id: "mesh", title: "Mesh rack", wood: false },
    { id: "rack", title: "Steel rack", wood: true },
];
const WOODS = [
    { id: "white", title: "White", color: 0xf4efe6, painted: true },
    { id: "birch", title: "Birch", color: 0xe6cfa6 },
    { id: "pine", title: "Pine", color: 0xd8b07a },
    { id: "oak", title: "Oak", color: 0xb98a55 },
    { id: "cherry", title: "Cherry", color: 0x95553a },
    { id: "walnut", title: "Walnut", color: 0x5f4232 },
    { id: "ebony", title: "Ebony", color: 0x2f2724 },
];
const MAX_DIVIDERS = 6;
const frameButtonsEl = document.getElementById("frame-buttons");
const woodButtonsEl = document.getElementById("wood-buttons");
const dividerPickerEl = document.getElementById("divider-picker");
const dividerCountEl = document.getElementById("divider-count");

// Everything on the shelf: your records
function shelfItems() {
    return owned;
}

// The kinds of things you can put on a shelf, besides CDs. Add a new kind here:
//   kind:  a short id, saved with each thing
//   label: what the buttons call it
//   size:  how wide it is on the shelf, in centimetres
//   model: (optional) a 3D model, a .glb file in models/, shrunk to `size`
//   models: (optional, instead of model) several 3D models to switch between, each with a
//          title and a file (and its own size, if it differs). The picker shows while it's picked.
//   turn:  (optional, on a model) how far to spin it round, in radians, if it faces the wrong way
//   one:   (optional) true if there's only one of it: its button moves it instead of adding another
//   bought: (optional) true if it comes from a store, so it gets no "Add" button
// "magazine" and "pile" have no model: shelf3d.js makes them from the MAGAZINES covers.
// "book" has none either: shelf3d.js makes it from the book's cover (thing.book, from book.js).
// Nor does "game": shelf3d.js makes a game case from its box art (thing.game, from games.js).
const THINGS = [
    { kind: "book", label: "book", size: 3, bought: true },
    { kind: "game", label: "game", size: 1.26, bought: true },
    { kind: "discman", label: "discman", model: "models/discman.glb", size: 22, one: true },
    // Turned so the controller ports face you: the model is made with them facing left
    { kind: "console", label: "game console", model: "models/snes.glb", size: 19, turn: Math.PI / 2, one: true },
    { kind: "magazine", label: "magazine", size: 17.5 },
    { kind: "pile", label: "magazine pile", size: 23.5 },
    {
        kind: "digicam", label: "digicam", size: 11,
        models: [
            // Turned so the lens faces you: the Nikon is made facing backwards, and the
            // Werlisa facing back and to the right, at an angle
            { title: "Digital camera", file: "models/digital_camera.glb", turn: Math.PI },
            { title: "Werlisa PX2310", file: "models/werlisa_px2310.glb", size: 12, turn: -Math.PI * 0.75 },
        ],
    },
    // Folded portable headphones, lying on their side with an ear cup facing you
    { kind: "headphones", label: "headphones", model: "models/headphones.glb", size: 17 },
    // A small black travel alarm clock, standing with its screen facing you. It tells the time
    // in the city you set it to (thing.city and thing.zone, see clock.js).
    { kind: "clock", label: "alarm clock", model: "models/alarm_clock.glb", size: 11 },
    // Die-cast toy cars, side on, nose to the left. Pick one to switch between them.
    {
        kind: "toycar", label: "toy car", size: 8,
        models: [
            { title: "Cream city car", file: "models/car_cream.glb", size: 7 },
            { title: "Red sports car", file: "models/car_red.glb" },
            { title: "Camper van", file: "models/car_van.glb", size: 7.5 },
            { title: "Police car", file: "models/car_police.glb", size: 8.5 },
            { title: "Pickup truck", file: "models/car_pickup.glb" },
        ],
    },
    // No model either: shelf3d.js draws it. It shows a photo you choose (thing.photo, a small
    // JPEG kept right in the layout) with a caption written under it (thing.caption).
    { kind: "polaroid", label: "Polaroid", size: 9 },
    // A section divider, like the boards in a record shop: a thin board a bit taller than the
    // CDs, sticking out in front, with a label (thing.label) running up it. shelf3d.js draws it.
    // Dropped in the middle of a pile, it splits the pile and makes room for itself.
    { kind: "label", label: "divider", size: 0.4 },
];

// The 3D model file a thing on the shelf shows, or null for a magazine or pile
function modelFile(thing) {
    const kind = kindOf(thing);
    if (kind.models) return kind.models[thing.variant || 0].file;
    return kind.model || null;
}

// Your magazines. A magazine on the shelf shows one of these covers, and a pile has all
// of them, with one on top. To add one, put a picture of its cover in imgs/ and add it here.
const MAGAZINES = [
    { title: "Popeye: City Boys Car Club", cover: "imgs/popeye-car-club.webp" },
    { title: "Popeye, June 1982", cover: "imgs/popeye-1982-06.webp" },
    { title: "Popeye, June 2017", cover: "imgs/popeye-2017-06.png" },
    { title: "Popeye, June 2024", cover: "imgs/popeye-2024-06.webp" },
    { title: "Brutus, March 2002", cover: "imgs/brutus-2002-03.webp" },
];
// ...and the covers you've added from Google Books (in the edit panel), kept after these
const BUILT_IN_COVERS = MAGAZINES.length;
for (const cover of JSON.parse(localStorage.getItem("dig_covers") || "[]")) MAGAZINES.push(cover);

function addMagazineCover(found) {
    const added = JSON.parse(localStorage.getItem("dig_covers") || "[]");
    const cover = { title: found.title, cover: found.cover, id: found.id };
    added.push(cover);
    localStorage.setItem("dig_covers", JSON.stringify(added));
    MAGAZINES.push(cover);
    return MAGAZINES.length - 1;
}

// The books on your shelf (bought in the book store, book.js)
function shelfBooks() {
    if (!layout || !Array.isArray(layout.things)) return [];
    return layout.things.filter(function (thing) {
        return thing.kind === "book";
    }).map(function (thing) {
        return thing.book;
    });
}

// The games on your shelf (bought in the game store, games.js)
function shelfGames() {
    return owned.filter(isGame);
}

// A game (from games.js) among your records: games stand in piles alongside the CDs
function isGame(record) {
    return !!record && record.kind === "game";
}

// Games you've bought join your records, so they go in piles like CDs (tidyLayout puts them
// on the shelf in a pile of their own) and drop onto it like CDs when you get home
function shelveGames(games) {
    owned = owned.concat(games);
    localStorage.setItem("dig_owned", JSON.stringify(owned));
}

// Put books you've bought on the first shelf, after the CDs (or, if that's full, the first one
// below with room; shelf3d.js decides)
function shelveBooks(books) {
    tidyLayout();
    for (const book of books) {
        const thing = { kind: "book", shelf: 0, book: book };
        if (window.shelfForNewThing) thing.shelf = shelfForNewThing(thing);
        layout.things.push(thing);
    }
    saveLayout();
}

// The kind of thing (from THINGS) that a thing on the shelf is
function kindOf(thing) {
    for (const kind of THINGS) {
        if (kind.kind === thing.kind) return kind;
    }
    return null;
}

// Editing: click records and things to pick them, then remove them, or make the records
// into a pile. `picked` holds the positions (in shelfItems()) of the picked records, and
// `pickedThings` the positions (in layout.things) of the picked things. shelf3d.js reads all three.
let editing = false;
let picked = [];
let pickedThings = [];
// What a click on a CD picks while editing: "cd" (just that one) or "pile" (its whole pile).
// G switches. shelf3d.js reads it.
let pickMode = "cd";
const pickModeButtons = document.querySelectorAll("[data-pick-mode]");

function setPickMode(mode) {
    pickMode = mode;
    for (const button of pickModeButtons) {
        button.setAttribute("aria-pressed", button.dataset.pickMode === mode ? "true" : "false");
    }
}

// ---------- How the shelves are arranged ----------
//
// `layout` is a list of shelves, top to bottom. Each shelf holds piles, left to right, and
// each pile holds records (CDs, and games from games.js) in one of these styles:
//   "upright"  standing side by side, spines out
//   "leaning"  standing side by side, with the last one leaning against the rest
//   "slanted"  the whole row tipped over together, each resting on the one before
//   "stacked"  lying flat, one on top of the other
//   "fanned"   a stack, each one turned a little further round, like a hand of cards
//   "display"  face out: covers toward you, each in front of and a bit right of the last
//   "racked"   standing in a wire rack, tipped back (the rack is built to fit, see shelf3d.js)
// Records are named by recordKey(), so the layout survives a reload. shelf3d.js draws it.
//
//   { shelves: [ { piles: [ { style: "upright", records: ["4:00A.M.|Taeko Onuki", ...] } ] } ] }
//
// `layout.things` lists the things on the shelves: what kind each is, which shelf it's on
// (0 is the top one), and for a magazine or pile, which cover is showing (from MAGAZINES):
//
//   things: [ { kind: "discman", shelf: 0 }, { kind: "magazine", shelf: 1, cover: 2 } ]
//
// `layout.width` (optional) is how long the shelves are, in centimetres, set in the edit menu.
// Without it, they're just long enough for what's on them.
//
// `layout.frame` is what the shelves are built from: { type: "cubby", wood: "walnut" } (see
// FRAME_TYPES and WOODS). In a bookcase, each shelf can have `dividers`: how many upright
// boards split it up, evenly spaced.
//
// Any shelf can have a sliding glass `door`: "left" or "right", the half it covers (shelf3d.js
// draws it, and slides it across when you click it).

const PILE_STYLES = ["upright", "leaning", "slanted", "stacked", "fanned", "display", "racked"];

let layout = null;
try {
    layout = JSON.parse(localStorage.getItem("dig_layout") || "null");
} catch (e) {
    // A broken saved layout: start over (tidyLayout() makes a fresh one)
}
// Looking at someone's shared shelf (shelves.js, share.js): it's shown in place of yours, but
// never saved, and can't be edited. Your own shelf stays untouched in localStorage meanwhile.
let visiting = null;
let targetShelf = 0; // the shelf new piles go on (shelf3d.js highlights it while editing)

function recordKey(record) {
    if (isGame(record)) return "game|" + record.id; // shelf3d.js knows a game case by this
    return record.title + "|" + record.artist;
}

function saveLayout() {
    if (visiting) return; // someone else's shelf: never saved over yours
    localStorage.setItem("dig_layout", JSON.stringify(layout));
    // Signed in? account.js saves the shelf to your account too
    if (window.onShelfSaved) onShelfSaved();
}

// Make the layout match what you own: forget records you no longer have, drop empty piles,
// and put records that aren't anywhere yet (new ones) at the end of the first shelf (or, if
// that's full, the first one below with room).
function tidyLayout() {
    if (!layout || !Array.isArray(layout.shelves) || layout.shelves.length === 0) {
        layout = { shelves: [{ piles: [] }] };
    }
    // Games used to be things on the shelf, each on its own. Now they're records, in piles:
    // move each shelf's games into an upright pile of their own there, where the first was.
    if (Array.isArray(layout.things) && layout.things.some(function (t) { return t.kind === "game" && t.game; })) {
        const games = {}; // shelf -> its pile of games
        layout.things = layout.things.filter(function (thing) {
            if (thing.kind !== "game") return true;
            if (!thing.game) return false;
            const game = Object.assign({ kind: "game" }, thing.game);
            if (!owned.some(function (o) { return recordKey(o) === recordKey(game); })) owned.push(game);
            const row = Math.min(thing.shelf || 0, layout.shelves.length - 1);
            if (!games[row]) {
                games[row] = { style: "upright", records: [] };
                if (typeof thing.x === "number") games[row].x = thing.x;
                layout.shelves[row].piles.push(games[row]);
            }
            games[row].records.push(recordKey(game));
            return false;
        });
        localStorage.setItem("dig_owned", JSON.stringify(owned));
    }

    const ownedKeys = owned.map(recordKey);
    const placed = new Set();
    for (const shelf of layout.shelves) {
        for (const pile of shelf.piles) {
            if (!PILE_STYLES.includes(pile.style)) pile.style = "upright";
            pile.records = pile.records.filter(function (key) {
                if (!ownedKeys.includes(key) || placed.has(key)) return false;
                placed.add(key);
                return true;
            });
        }
        shelf.piles = shelf.piles.filter(function (pile) {
            return pile.records.length > 0;
        });
    }

    const newOnes = ownedKeys.filter(function (key) {
        return !placed.has(key);
    });
    // New CDs and new games each go in their own pile: games don't join a pile of CDs
    const isGameKey = function (key) { return key.startsWith("game|"); };
    for (const group of [newOnes.filter(function (k) { return !isGameKey(k); }), newOnes.filter(isGameKey)]) {
        if (!group.length) continue;
        // The top shelf, unless it's full and a shelf below has room (shelf3d.js decides;
        // it isn't loaded yet on the very first draw, so then it's the top one)
        const row = window.shelfForNew ? shelfForNew({ style: "upright", records: group }) : 0;
        const first = layout.shelves[row];
        // Join the last pile only if it's an upright one of the same kind that was never moved
        // (so it's at the end already). Otherwise they start a pile of their own, which
        // shelf3d.js puts in the first open space from the left.
        let pile = first.piles[first.piles.length - 1];
        const sameKind = pile && pile.records.length && isGameKey(pile.records[0]) === isGameKey(group[0]);
        if (!pile || pile.style !== "upright" || typeof pile.x === "number" || !sameKind) {
            pile = { style: "upright", records: [] };
            first.piles.push(pile);
        }
        pile.records = pile.records.concat(group);
    }

    // Forget things whose shelf is gone, or whose kind doesn't exist any more
    if (!Array.isArray(layout.things)) layout.things = [];
    layout.things = layout.things.filter(function (thing) {
        if (thing.kind === "book" && !thing.book) return false;
        if (thing.kind === "game" && !thing.game) return false;
        if (thing.cover !== undefined && !MAGAZINES[thing.cover]) thing.cover = 0; // a cover that's gone
        return kindOf(thing) && thing.shelf < layout.shelves.length;
    });
    // A clock that isn't set to a city yet starts on your own time (someone else's stays as it is)
    for (const thing of layout.things) {
        if (visiting || thing.kind !== "clock" || isZone(thing.zone)) continue;
        thing.zone = localZone();
        thing.city = zoneCity(thing.zone);
    }

    // The frame: a kind and a wood we know, and a sensible number of dividers
    if (!layout.frame || typeof layout.frame !== "object") layout.frame = { type: "wall", wood: "white" };
    if (!FRAME_TYPES.some(function (f) { return f.id === layout.frame.type; })) layout.frame.type = "wall";
    if (!WOODS.some(function (w) { return w.id === layout.frame.wood; })) layout.frame.wood = "white";
    for (const shelf of layout.shelves) {
        const n = Math.round(Number(shelf.dividers) || 0);
        if (n > 0) shelf.dividers = Math.min(n, MAX_DIVIDERS);
        else delete shelf.dividers;
        if (shelf.door !== "left" && shelf.door !== "right") delete shelf.door;
    }

    targetShelf = Math.min(targetShelf, layout.shelves.length - 1);
    saveLayout();
}

// ---------- Moving between the store and home ----------

function checkout() {
    const bought = saved;
    owned = owned.concat(bought);
    saved = [];
    localStorage.setItem("dig_owned", JSON.stringify(owned));
    localStorage.removeItem("dig_saved");
    renderSaved(false);
    goHome(bought);
}

// `justBought` records drop onto the shelf when you arrive
function goHome(justBought) {
    // The store slides away to the left (dig.css), uncovering the shelf underneath
    document.body.classList.add("at-home");
    homeEl.hidden = false;
    homeEl.inert = false;
    setEditing(false);
    renderShelf(justBought || []);
    document.getElementById("home-title").focus();
}

function leaveHome() {
    setEditing(false);
    stopPlayer(); // player.js: the player lives on the shelf, so the music stops too
    // The store slides back in over the shelf. The shelf is made inert while it's
    // covered, so Tab and screen readers skip it.
    document.body.classList.remove("at-home");
    homeEl.inert = true;
    goHomeButton.focus();
}

// ---------- Drawing the shelf ----------

function renderShelf(justBought) {
    tidyLayout();
    const items = shelfItems();

    // The hidden list of buttons
    shelfEl.innerHTML = "";
    for (let i = 0; i < items.length; i++) {
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("shelf-record");
        button.textContent = items[i].title + (isGame(items[i]) ? " (" + gameLine(items[i]) + ")" : " by " + (items[i].artist || items[i].author));
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", function () {
            if (editing) togglePick(i);
            else if (!isGame(owned[i])) playRecord(owned[i]); // player.js
        });
        // While editing, the left and right arrows slide this record's pile along the shelf
        button.addEventListener("keydown", function (event) {
            if (!editing || !window.nudgePile) return;
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            nudgePile(i, event.key === "ArrowLeft" ? -MOVE_STEP : MOVE_STEP); // shelf3d.js
            shelfEl.children[i].focus(); // the buttons were made again: stay on this one
        });
        shelfEl.appendChild(button);
    }
    // ...and one for each thing on a shelf
    layout.things.forEach(function (thing, t) {
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("shelf-thing");
        button.dataset.thing = t;
        button.textContent = thingName(thing);
        if (visiting && thing.kind === "clock" && clockCity(thing)) {
            button.textContent += ", " + zoneName(thing.zone) + ", " + zoneDifference(thing.zone);
        }
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", function () {
            if (editing) toggleThingPick(t);
        });
        shelfEl.appendChild(button);
    });

    // A button for each kind of thing, in the edit panel: "Put discman here", "Add magazine"...
    thingButtonsEl.innerHTML = "";
    for (const kind of THINGS) {
        if (kind.bought) continue; // books and games come from their stores
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("ghost");
        button.dataset.kind = kind.kind;
        // Short on the button ("+ Discman"), in full for screen readers ("Put discman here")
        button.textContent = "+ " + kind.label.charAt(0).toUpperCase() + kind.label.slice(1);
        button.setAttribute("aria-label", kind.one ? "Put " + kind.label + " here" : "Add " + kind.label);
        button.addEventListener("click", function () {
            addThing(kind);
        });
        thingButtonsEl.appendChild(button);
    }

    // The 3D shelf. It loads after this file, so it might not be ready yet: if not,
    // it draws itself when it's ready (see the end of shelf3d.js).
    if (window.drawShelf3d) drawShelf3d(items, justBought);
}

// ---------- Editing ----------

function setEditing(on) {
    if (visiting && on) return; // someone else's shelf can only be looked at
    // shelves.js: one panel at a time (it loads after this file, so it may not be there yet)
    if (typeof closeShelvesPanel === "function") closeShelvesPanel();
    editing = on;
    picked = [];
    pickedThings = [];
    clearCoverSearch();
    homeActionsEl.hidden = on;
    editActionsEl.hidden = !on;
    showPicked();
}

// Choose which shelf new piles go on. Called by the ‹ › buttons, and by shelf3d.js when
// you click a shelf while editing.
function chooseShelf(n) {
    targetShelf = Math.max(0, Math.min(n, layout.shelves.length - 1));
    showPicked();
}

// The width slider. The shelves don't jump to the new width: each frame they're drawn a
// little closer to it (glideWidth), so they grow and shrink smoothly. They can be shorter
// than what's on them; only MIN_WIDTH is the least they can be.
let widthGoal = null;   // the width they're gliding to, or null when still
let widthFits = false;  // once there, go back to "just long enough" (the Fit button)
let widthFrame = 0;
let widthLastTime = 0;

function setWidthGoal(cm, fit) {
    const size = window.shelfSize;
    if (!size) return; // not drawn yet
    widthGoal = Math.max(MIN_WIDTH, cm);
    widthFits = fit;
    if (typeof layout.width !== "number") layout.width = size.length; // start from where it is now
    if (!widthFrame) {
        widthLastTime = performance.now();
        widthFrame = requestAnimationFrame(glideWidth);
    }
}

function glideWidth(now) {
    // Close most of the gap every ~100ms, however fast the screen draws
    // (a long pause between frames, like a hidden tab, counts as one normal frame, so it doesn't jump)
    const t = 1 - Math.exp(-Math.min(now - widthLastTime, 34) / 100);
    widthLastTime = now;
    const gap = widthGoal - layout.width;
    const done = Math.abs(gap) < 0.05 || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    layout.width = done ? widthGoal : layout.width + gap * t;
    if (done) {
        if (widthFits) delete layout.width;
        widthGoal = null;
        widthFrame = 0;
        saveLayout();
    }
    renderShelf([]);
    showWidth();
    if (!done) widthFrame = requestAnimationFrame(glideWidth);
}

// Shrink (or grow) the shelves to just past the rightmost thing on them, leaving the same
// space after it as there is before the first one. It stays that width (layout.width), since
// going back to automatic would bring back the BASE_LENGTH minimum.
function fitWidth() {
    const size = window.shelfSize;
    if (size) setWidthGoal(size.tight(), false);
}

// Show how long the shelves are, and turn off what can't be done
function showWidth() {
    const size = window.shelfSize;
    if (!size) return;
    const shown = widthGoal !== null ? widthGoal : size.length;
    widthNameEl.textContent = Math.round(shown) + " cm";
    // Room to slide to twice what's on the shelves, or 300 cm, whichever is more
    const top = Math.max(300, Math.ceil((size.needed * 2) / 10) * 10, Math.ceil(shown));
    if (Number(widthSlider.max) < top) widthSlider.max = top;
    // Leave the knob alone while you're sliding it
    if (document.activeElement !== widthSlider || widthGoal === null) widthSlider.value = Math.round(shown);
    // Nothing to do when it already fits
    autoWidthButton.disabled = widthGoal === null && Math.abs(size.length - Math.max(MIN_WIDTH, size.tight())) < 0.5;
}

// ---------- The frame: what the shelves are built from ----------

function frameKind() {
    const type = layout.frame && layout.frame.type;
    return FRAME_TYPES.find(function (f) { return f.id === type; }) || FRAME_TYPES[0];
}

function setFrame(type) {
    if (!layout.frame) layout.frame = { type: "wall", wood: "white" };
    layout.frame.type = type;
    // Racks look odd in white paint: give them plain pine planks the first time
    if (type === "rack" && layout.frame.wood === "white") layout.frame.wood = "pine";
    saveLayout();
    renderShelf([]);
    showPicked();
}

function setWood(id) {
    if (!layout.frame) layout.frame = { type: "wall", wood: "white" };
    layout.frame.wood = id;
    saveLayout();
    renderShelf([]);
    showPicked();
}

// Change the number of dividers on the chosen shelf (or on all of them)
function setDividers(n, everywhere) {
    n = Math.max(0, Math.min(MAX_DIVIDERS, n));
    for (let k = 0; k < layout.shelves.length; k++) {
        if (!everywhere && k !== targetShelf) continue;
        if (n) layout.shelves[k].dividers = n;
        else delete layout.shelves[k].dividers;
    }
    saveLayout();
    renderShelf([]);
    showPicked();
}

function dividerCount() {
    return layout.shelves[targetShelf].dividers || 0;
}

// Give the chosen shelf a glass door on its left or right half, or take it away ("")
const doorButtons = document.querySelectorAll("[data-door]");
function setDoor(side) {
    const shelf = layout.shelves[targetShelf];
    if (side) shelf.door = side;
    else delete shelf.door;
    saveLayout();
    renderShelf([]);
    showPicked();
}
for (const button of doorButtons) {
    button.addEventListener("click", function () {
        setDoor(button.dataset.door);
    });
}

for (const kind of FRAME_TYPES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost";
    button.dataset.frame = kind.id;
    button.textContent = kind.title;
    button.addEventListener("click", function () {
        setFrame(kind.id);
    });
    frameButtonsEl.appendChild(button);
}
for (const wood of WOODS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost wood-swatch";
    button.dataset.wood = wood.id;
    button.title = wood.title;
    button.setAttribute("aria-label", wood.title);
    const hex = "#" + wood.color.toString(16).padStart(6, "0");
    button.style.background = hex;
    button.style.setProperty("--wood", hex);
    button.addEventListener("click", function () {
        setWood(wood.id);
    });
    woodButtonsEl.appendChild(button);
}
document.getElementById("fewer-dividers").addEventListener("click", function () {
    setDividers(dividerCount() - 1, false);
});
document.getElementById("more-dividers").addEventListener("click", function () {
    setDividers(dividerCount() + 1, false);
});
document.getElementById("dividers-everywhere").addEventListener("click", function () {
    setDividers(dividerCount(), true);
});

function showFrame() {
    const kind = frameKind();
    for (const button of frameButtonsEl.children) {
        button.setAttribute("aria-pressed", String(button.dataset.frame === kind.id));
    }
    for (const button of woodButtonsEl.children) {
        button.setAttribute("aria-pressed", String(button.dataset.wood === ((layout.frame && layout.frame.wood) || "white")));
        button.disabled = !kind.wood;
    }
    const door = layout.shelves[targetShelf].door || "";
    for (const button of doorButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.door === door));
    }
    dividerPickerEl.hidden = !kind.dividers;
    const n = dividerCount();
    dividerCountEl.textContent = n === 0 ? "None" : n + (n === 1 ? " divider" : " dividers");
    document.getElementById("fewer-dividers").disabled = n === 0;
    document.getElementById("more-dividers").disabled = n === MAX_DIVIDERS;
}

// A new, empty shelf under the others. New piles go on it.
function addShelf() {
    const last = layout.shelves[layout.shelves.length - 1];
    layout.shelves.push({ piles: [], dividers: last && last.dividers }); // the same dividers as the one above
    targetShelf = layout.shelves.length - 1;
    saveLayout();
    renderShelf([]);
    showPicked();
}

// Is shelf n empty: no CDs and no things?
function shelfIsEmpty(n) {
    if (layout.shelves[n].piles.length > 0) return false;
    for (const thing of layout.things) {
        if (thing.shelf === n) return false;
    }
    return true;
}

// Take away the chosen shelf. Only an empty one, and never the last one left.
function removeShelf() {
    if (layout.shelves.length < 2 || !shelfIsEmpty(targetShelf)) return;
    layout.shelves.splice(targetShelf, 1);
    // Things on the shelves below move up one, with their shelf
    for (const thing of layout.things) {
        if (thing.shelf > targetShelf) thing.shelf--;
    }
    targetShelf = Math.max(0, targetShelf - 1);
    saveLayout();
    renderShelf([]);
    showPicked();
}

// Give the picked records a pile style. If they're whole piles, those piles just change style
// where they are (shelf3d.js). Otherwise they come out of wherever they are and make a new pile,
// in the order you picked them, on the shelf the first one was on.
function makePile(style) {
    if (picked.length === 0) return;
    if (window.picksWholePiles && picksWholePiles()) {
        restylePicked(style); // shelf3d.js
        return;
    }
    const from = window.shelfOfPicked ? shelfOfPicked() : null;
    const row = from === null ? targetShelf : from;
    const keys = picked.map(function (i) {
        return recordKey(owned[i]);
    });
    for (const shelf of layout.shelves) {
        for (const pile of shelf.piles) {
            pile.records = pile.records.filter(function (key) {
                return !keys.includes(key);
            });
        }
    }
    layout.shelves[row].piles.push({ style: style, records: keys });
    picked = [];
    renderShelf([]); // tidies away the piles that are now empty, and saves
    showPicked();
}

// Pick a record, or unpick it if it's already picked.
// Called by the hidden buttons, and by shelf3d.js when you click a case.
function togglePick(index) {
    if (picked.includes(index)) {
        picked = picked.filter(function (i) {
            return i !== index;
        });
    } else {
        picked.push(index);
    }
    showPicked();
}

// Pick exactly these records and things (positions, as in `picked` and `pickedThings`).
// Called by shelf3d.js for box select, shift-click, double-click and clicking empty space.
function setPicked(records, thingList) {
    picked = records;
    pickedThings = thingList;
    showPicked();
}

// What to call a thing on the shelf, for the hidden buttons and the cover picker
function thingName(thing) {
    if (thing.kind === "book") return thing.book.title + " by " + thing.book.author;
    if (thing.kind === "game") return thing.game.title + " (" + gameLine(thing.game) + ")";
    if (thing.kind === "magazine") return MAGAZINES[thing.cover].title;
    if (thing.kind === "pile") return "Magazine pile, " + MAGAZINES[thing.cover].title + " on top";
    if (kindOf(thing).models) return kindOf(thing).models[thing.variant || 0].title;
    if (thing.kind === "polaroid") return thing.caption ? "Polaroid: " + thing.caption : "A Polaroid";
    if (thing.kind === "label") return thing.label ? "Divider: " + thing.label : "A blank divider";
    if (thing.kind === "clock" && clockCity(thing)) return "Alarm clock: " + clockCity(thing);
    return "The " + kindOf(thing).label;
}

// What the picker offers for a thing: a label, a list of { title, picture } and which one is
// chosen, or null if there's nothing to choose. `search` says Google Books can find more.
function thingChoices(thing) {
    const kind = kindOf(thing);
    if (!kind) return null;
    if (kind.models) {
        return {
            label: "Model", chosen: thing.variant || 0,
            list: kind.models.map(function (model) { return { title: model.title }; }),
        };
    }
    if (thing.cover !== undefined) {
        return {
            label: "Cover", chosen: thing.cover, search: true,
            list: MAGAZINES.map(function (magazine) { return { title: magazine.title, picture: magazine.cover }; }),
        };
    }
    return null;
}

// Choose option n (from thingChoices) on a thing
function setThingChoice(thing, n) {
    const kind = kindOf(thing);
    if (kind.models) {
        if (n < kind.models.length) thing.variant = n;
    } else if (thing.cover !== undefined) {
        thing.cover = n;
    }
}

// Pick a thing (by its position in layout.things), or unpick it if it's already picked.
// Called by the hidden buttons, and by shelf3d.js when you click a thing.
function toggleThingPick(t) {
    if (pickedThings.includes(t)) {
        pickedThings = pickedThings.filter(function (n) {
            return n !== t;
        });
    } else {
        pickedThings.push(t);
    }
    showPicked();
}

// Put a new thing on the chosen shelf. A thing there's only one of (like the discman)
// moves to the chosen shelf instead.
function addThing(kind) {
    let moved = false;
    if (kind.one) {
        for (const thing of layout.things) {
            if (thing.kind === kind.kind) {
                delete thing.x; // goes after the CDs on its new shelf
                // On the chosen shelf, or the next one with room if that's full (shelf3d.js)
                thing.shelf = window.shelfWithRoomFrom ? shelfWithRoomFrom(thing, targetShelf) : targetShelf;
                moved = true;
            }
        }
    }
    if (!moved) {
        const thing = { kind: kind.kind, shelf: targetShelf };
        if (kind.models) thing.variant = 0; // one with several models starts with the first
        else if (kind.kind === "magazine" || kind.kind === "pile") thing.cover = 0; // the first cover
        else if (kind.kind === "label") thing.label = "";
        layout.things.push(thing);
        // On the chosen shelf, or the next one with room if that's full (shelf3d.js)
        if (window.shelfWithRoomFrom) shelfWithRoomFrom(thing, targetShelf);
        // The new one comes onto the shelf: falls on, or slides in from the front (shelf3d.js)
        if (window.bringThingIn) bringThingIn(thing);
        // A divider with CDs picked goes just before the first of them (shelf3d.js makes room)
        if (kind.kind === "label" && picked.length && window.slotDividerBeforePicked) {
            slotDividerBeforePicked(thing);
            pickedThings = [layout.things.length - 1];
            picked = [];
            showPicked();
            labelInput.focus();
            return;
        }
        // Pick the new one, so you can choose its cover straight away
        pickedThings = [layout.things.length - 1];
        picked = [];
    }
    saveLayout();
    renderShelf([]);
    showPicked();
}

// The first picked thing that has something to choose (see thingChoices), or null
function pickerThing() {
    for (const t of pickedThings) {
        const thing = layout.things[t];
        if (thing && thingChoices(thing)) return thing;
    }
    return null;
}

// Choose option n in the picker: cover n (from MAGAZINES) on the picked magazines or on top
// of the picked piles, or model n on the digicam, on every picked thing of the same kind as
// the one the list is for
function chooseCover(n) {
    const first = pickerThing();
    if (!first) return;
    for (const t of pickedThings) {
        const thing = layout.things[t];
        if (thing.kind === first.kind) setThingChoice(thing, n);
    }
    saveLayout();
    renderShelf([]);
    showPicked();
    // The list was made again: keep the keyboard on the chosen one
    const chosen = coverListEl.querySelector('[aria-selected="true"]');
    if (chosen) chosen.focus();
}

// One row in a cover list: a small picture (if there is one) and a title
function coverOption(title, picture, selected, onChoose) {
    const option = document.createElement("button");
    option.type = "button";
    option.classList.add("cover-option");
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", selected ? "true" : "false");
    if (picture) {
        const img = document.createElement("img");
        img.src = picture;
        img.alt = "";
        img.loading = "lazy";
        option.appendChild(img);
    }
    const name = document.createElement("span");
    name.textContent = title;
    option.appendChild(name);
    option.addEventListener("click", onChoose);
    return option;
}

// The list of covers (or models) for the first picked thing that has them
function renderCoverList(thing) {
    const choices = thingChoices(thing);
    coverLabelEl.textContent = choices.label;
    const keepScroll = coverListEl.scrollTop;
    coverListEl.innerHTML = "";
    choices.list.forEach(function (choice, n) {
        coverListEl.appendChild(coverOption(choice.title, choice.picture, choices.chosen === n, function () {
            chooseCover(n);
        }));
    });
    coverListEl.scrollTop = keepScroll;
    // Keep the chosen one in view
    const chosen = coverListEl.querySelector('[aria-selected="true"]');
    if (chosen) {
        const top = chosen.offsetTop - coverListEl.offsetTop;
        if (top < coverListEl.scrollTop) coverListEl.scrollTop = top;
        else if (top + chosen.offsetHeight > coverListEl.scrollTop + coverListEl.clientHeight) {
            coverListEl.scrollTop = top + chosen.offsetHeight - coverListEl.clientHeight;
        }
    }
    // Only magazines can get new covers from Google Books
    coverSearchForm.hidden = !choices.search;
    if (!choices.search) clearCoverSearch();
}

function clearCoverSearch() {
    coverResultsEl.innerHTML = "";
    coverResultsEl.hidden = true;
    coverStatusEl.textContent = "";
}

// Find magazine covers on Google Books (book.js does the asking). Choosing one adds it to
// your covers and puts it on the picked magazines.
coverSearchForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const term = coverSearchInput.value.trim();
    if (!term) return;
    clearCoverSearch();
    coverStatusEl.textContent = "Searching for “" + term + "”…";
    let found;
    try {
        found = await searchGoogleBooks(term, "magazines");
        // Magazines on Google Books are mostly old ones. If there are none, try everything.
        if (found.length === 0) found = await searchGoogleBooks(term, "all");
    } catch (error) {
        coverStatusEl.textContent = googleBooksError(error);
        return;
    }
    if (found.length === 0) {
        coverStatusEl.textContent = "No covers found for “" + term + "”.";
        return;
    }
    coverStatusEl.textContent = found.length + " covers for “" + term + "”. Pick one to add it.";
    coverResultsEl.hidden = false;
    for (const result of found) {
        const label = result.title + (result.year ? " (" + result.year + ")" : "");
        coverResultsEl.appendChild(coverOption(label, result.cover, false, function () {
            let n = MAGAZINES.findIndex(function (m) { return m.id === result.id; });
            if (n === -1) n = addMagazineCover(result);
            clearCoverSearch();
            coverSearchInput.value = "";
            chooseCover(n);
            // Show the new one, at the end of the list
            coverListEl.scrollTop = coverListEl.scrollHeight;
        }));
    }
});

// ---------- Polaroids: your own photos ----------

const photoPickerEl = document.getElementById("photo-picker");
const photoFileInput = document.getElementById("photo-file");
const photoCaptionInput = document.getElementById("photo-caption");
const photoStatusEl = document.getElementById("photo-status");
const PHOTO_SIZE = 360; // px: photos are cropped square and shrunk, so the shelf stays small to save

function firstPickedPolaroid() {
    for (const t of pickedThings) {
        const thing = layout.things[t];
        if (thing && thing.kind === "polaroid") return thing;
    }
    return null;
}

function pickedPolaroids() {
    return pickedThings.map(function (t) {
        return layout.things[t];
    }).filter(function (thing) {
        return thing && thing.kind === "polaroid";
    });
}

// Crop a picture file to a square from its middle, shrink it, and give it back as a small
// JPEG data URL, which is saved right in the layout (so it syncs and shares with the shelf)
function readPhoto(file) {
    return new Promise(function (resolve, reject) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = function () {
            const side = Math.min(img.naturalWidth, img.naturalHeight);
            const c = document.createElement("canvas");
            c.width = PHOTO_SIZE;
            c.height = PHOTO_SIZE;
            c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
            URL.revokeObjectURL(url);
            resolve(c.toDataURL("image/jpeg", 0.75));
        };
        img.onerror = function () {
            URL.revokeObjectURL(url);
            reject(new Error("unreadable"));
        };
        img.src = url;
    });
}

document.getElementById("photo-upload").addEventListener("click", function () {
    photoFileInput.click();
});

photoFileInput.addEventListener("change", async function () {
    const file = photoFileInput.files[0];
    photoFileInput.value = ""; // so choosing the same file again still counts
    if (!file) return;
    const polaroids = pickedPolaroids();
    if (!polaroids.length) return;
    let photo;
    try {
        photo = await readPhoto(file);
    } catch (error) {
        photoStatusEl.textContent = "Couldn't read that picture. Try a JPEG or PNG.";
        return;
    }
    const before = polaroids.map(function (thing) { return thing.photo; });
    for (const thing of polaroids) thing.photo = photo;
    try {
        saveLayout();
    } catch (error) {
        // localStorage is full: put the old photos back
        polaroids.forEach(function (thing, k) { thing.photo = before[k]; });
        photoStatusEl.textContent = "There's no room to save another photo. Remove a Polaroid first.";
        return;
    }
    photoStatusEl.textContent = "";
    renderShelf([]);
    showPicked();
});

// The caption is written under the photo as you type
photoCaptionInput.addEventListener("input", function () {
    for (const thing of pickedPolaroids()) thing.caption = photoCaptionInput.value.trim();
    saveLayout();
    renderShelf([]);
    showPicked();
});

// ---------- Dividers: a label for each section ----------

const labelPickerEl = document.getElementById("label-picker");
const labelInput = document.getElementById("label-text");

function pickedLabels() {
    return pickedThings.map(function (t) {
        return layout.things[t];
    }).filter(function (thing) {
        return thing && thing.kind === "label";
    });
}

// The label is printed on the divider as you type
labelInput.addEventListener("input", function () {
    for (const thing of pickedLabels()) thing.label = labelInput.value.trim();
    saveLayout();
    renderShelf([]);
    showPicked();
});

// ---------- Clocks: which city's time they show ----------

const cityPickerEl = document.getElementById("city-picker");
const cityInput = document.getElementById("city-input");
const cityResultsEl = document.getElementById("city-results");
const cityStatusEl = document.getElementById("city-status");

function pickedClocks() {
    return pickedThings.map(function (t) {
        return layout.things[t];
    }).filter(function (thing) {
        return thing && thing.kind === "clock";
    });
}

// Set the picked clocks to a city (from clock.js's cities())
function chooseCity(city) {
    for (const thing of pickedClocks()) {
        thing.city = city.name;
        thing.zone = city.zone;
    }
    clearCitySearch();
    cityInput.value = city.name;
    saveLayout();
    renderShelf([]);
    showPicked();
}

function clearCitySearch() {
    cityResultsEl.innerHTML = "";
    cityResultsEl.hidden = true;
    cityStatusEl.textContent = "";
}

// Matching cities show as you type, with the time there. Enter takes the first one.
cityInput.addEventListener("input", function () {
    clearCitySearch();
    const found = findCities(cityInput.value);
    if (!found.length) {
        if (cityInput.value.trim()) cityStatusEl.textContent = "No city found. Try a bigger one nearby.";
        return;
    }
    cityResultsEl.hidden = false;
    for (const city of found) {
        cityResultsEl.appendChild(coverOption(city.name + " · " + timeText(city.zone), null, false, function () {
            chooseCity(city);
            cityInput.focus();
        }));
    }
});
cityInput.addEventListener("focus", function () {
    cityInput.select();
});
cityInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
        const first = cityResultsEl.hidden ? null : findCities(cityInput.value)[0];
        if (first) chooseCity(first);
    } else if (event.key === "Escape") {
        clearCitySearch();
        const clock = pickedClocks()[0];
        if (clock) cityInput.value = clockCity(clock);
    }
});

// Mark the picked buttons, and count them on the Remove button.
// (The 3D shelf slides picked cases forward by itself, from `picked`.)
function showPicked() {
    showWidth();
    const buttons = shelfEl.querySelectorAll(".shelf-record");
    for (let i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute("aria-pressed", picked.includes(i) ? "true" : "false");
    }
    for (const button of shelfEl.querySelectorAll(".shelf-thing")) {
        button.setAttribute("aria-pressed", pickedThings.includes(Number(button.dataset.thing)) ? "true" : "false");
    }
    const count = picked.length + pickedThings.length; // records and things
    removeButton.disabled = count === 0;
    removeButton.textContent = count ? "Remove " + count : "Remove";

    // The shelf controls: which shelf, and whether it can be taken away
    if (!layout) return;
    shelfNameEl.textContent = "Shelf " + (targetShelf + 1) + " of " + layout.shelves.length;
    prevShelfButton.disabled = targetShelf === 0;
    nextShelfButton.disabled = targetShelf === layout.shelves.length - 1;
    removeShelfButton.hidden = layout.shelves.length < 2 || !shelfIsEmpty(targetShelf);
    showFrame();
    // A thing there's only one of can't be put on the shelf it's already on
    for (const button of thingButtonsEl.children) {
        let here = false;
        for (const thing of layout.things) {
            if (thing.kind === button.dataset.kind && thing.shelf === targetShelf) here = true;
        }
        button.disabled = here && kindOf({ kind: button.dataset.kind }).one;
    }

    // The list shows when a magazine, pile or something with several models is picked,
    // with the first one's cover or model chosen
    const pickerFor = pickerThing();
    coverPickerEl.hidden = !pickerFor;
    if (pickerFor) renderCoverList(pickerFor);
    else clearCoverSearch();

    // A Polaroid picked: choose its photo and write its caption
    const polaroid = firstPickedPolaroid();
    photoPickerEl.hidden = !polaroid;
    if (polaroid && document.activeElement !== photoCaptionInput) photoCaptionInput.value = polaroid.caption || "";
    if (!polaroid) photoStatusEl.textContent = "";

    // A divider picked: write its label
    const label = pickedLabels()[0];
    labelPickerEl.hidden = !label;
    if (label && document.activeElement !== labelInput) labelInput.value = label.label || "";

    // A clock picked: choose its city
    const clock = pickedClocks()[0];
    cityPickerEl.hidden = !clock;
    if (!clock) clearCitySearch();
    else if (cityResultsEl.hidden && document.activeElement !== cityInput) {
        cityInput.value = clockCity(clock);
        cityStatusEl.textContent = "";
    }
    for (const button of pileButtons) button.disabled = picked.length === 0;
    mergeRacksButton.hidden = !(window.racksPicked && racksPicked() >= 2);
}

function removePicked() {
    owned = owned.filter(function (record, i) {
        return !picked.includes(i);
    });
    localStorage.setItem("dig_owned", JSON.stringify(owned));
    // Picked things come off their shelf
    layout.things = layout.things.filter(function (thing, t) {
        return !pickedThings.includes(t);
    });
    saveLayout();
    // Took the playing record off the shelf? Then it stops
    if (nowPlaying && !onShelf(nowPlaying)) stopPlayer();
    // Stay in editing, with nothing picked
    picked = [];
    pickedThings = [];
    renderShelf([]);
    showPicked();
    renderSaved(false); // the store's "Your shelf at home (N)" button
    // The Remove button is disabled now, so keep the keyboard in the edit bar
    if (document.activeElement === removeButton) document.getElementById("done-editing").focus();
}

// ---------- Buttons ----------

checkoutButton.addEventListener("click", checkout);
goHomeButton.addEventListener("click", function () {
    goHome([]);
});
document.getElementById("record-store").addEventListener("click", leaveHome);
editShelfButton.addEventListener("click", function () {
    setEditing(true);
});
document.getElementById("done-editing").addEventListener("click", function () {
    setEditing(false);
});
removeButton.addEventListener("click", removePicked);
// While editing, ← and → move what's picked (a record's own hidden button moves its own pile)
document.addEventListener("keydown", function (event) {
    if (!editing || picked.length + pickedThings.length === 0 || event.defaultPrevented || !window.nudgePicked) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.target.closest("input, textarea, select")) return;
    event.preventDefault();
    nudgePicked(event.key === "ArrowLeft" ? -MOVE_STEP : MOVE_STEP);
});
// Keys, while you're at home and not typing:
//   V                   turns editing on and off
//   G                   (editing) switches between picking single CDs and whole piles
//   R                   (editing) turns the picked CDs' piles stacked → leaning → upright → racked
//   S                   (editing) splits the picked CDs off into a pile of their own
//   T / Delete / Backspace  (editing) removes what's picked
//   `                   turns shadows on and off
document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    if (!document.body.classList.contains("at-home")) return;
    if (event.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (key === "`" && window.toggleShadows) {
        event.preventDefault();
        toggleShadows(); // shelf3d.js
    } else if (key === "v") {
        event.preventDefault();
        setEditing(!editing);
    } else if (key === "g" && editing) {
        event.preventDefault();
        setPickMode(pickMode === "cd" ? "pile" : "cd");
    } else if (key === "r" && editing && picked.length > 0 && window.restylePicked) {
        event.preventDefault();
        restylePicked(); // shelf3d.js
    } else if (key === "s" && editing && picked.length > 0 && window.splitPicked) {
        event.preventDefault();
        splitPicked(); // shelf3d.js
    } else if ((key === "t" || event.key === "Delete" || event.key === "Backspace") && editing && picked.length + pickedThings.length > 0) {
        event.preventDefault();
        removePicked();
    }
});
for (const button of pickModeButtons) {
    button.addEventListener("click", function () {
        setPickMode(button.dataset.pickMode);
    });
}
prevShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf - 1);
});
nextShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf + 1);
});
document.getElementById("add-shelf").addEventListener("click", addShelf);
widthSlider.addEventListener("input", function () {
    setWidthGoal(Number(widthSlider.value), false);
});
autoWidthButton.addEventListener("click", fitWidth);
removeShelfButton.addEventListener("click", removeShelf);
for (const button of pileButtons) {
    button.addEventListener("click", function () {
        makePile(button.dataset.pile);
    });
}
mergeRacksButton.addEventListener("click", function () {
    mergeRacks(); // shelf3d.js
});

// ---------- Sharing ----------
//
// Export saves everything that makes up your shelf (your records, how they're arranged, and the
// magazine covers you've added) to a .json file. Import loads one as a new shelf (shelves.js).

const SHELF_FILE_VERSION = 1;

// The name you set in the Shelves panel (shelves.js), or "" if you haven't
function userName() {
    return (localStorage.getItem("dig_username") || "").trim();
}

// Everything that makes up your shelf. share.js saves this to Firebase too.
function shelfData() {
    return {
        app: "dig-shelf",
        version: SHELF_FILE_VERSION,
        name: activeShelfName(), // shelves.js
        owner: userName(), // shown as "<owner>'s shelf" to whoever opens the link
        owned: owned,
        layout: layout,
        covers: JSON.parse(localStorage.getItem("dig_covers") || "[]"),
    };
}

function isShelf(data) {
    return !!data && data.app === "dig-shelf" && Array.isArray(data.owned) && !!data.layout && typeof data.layout === "object";
}

// Put someone's shelf (from shelfData()) in place of yours, after asking `question` (pass
// null to not ask). Yours is kept in dig_backup, just in case. Returns false if it isn't a
// shelf, or you said no.
function loadShelfData(data, question) {
    if (!isShelf(data)) {
        alert("That isn't a shelf.");
        return false;
    }
    if (question === undefined) question = "Replace your shelf with this one? (Export yours first if you want to keep it.)";
    if (question && !confirm(question)) return false;
    localStorage.setItem("dig_backup", JSON.stringify(shelfData()));
    localStorage.setItem("dig_owned", JSON.stringify(data.owned));
    localStorage.setItem("dig_layout", JSON.stringify(data.layout));
    localStorage.setItem("dig_covers", JSON.stringify(Array.isArray(data.covers) ? data.covers : []));
    // Magazine covers are read once at start-up, so start over on the plain page with the new shelf
    location.replace(location.pathname);
    return true;
}

function exportShelf() {
    const blob = new Blob([JSON.stringify(shelfData(), null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "my-shelf.json";
    link.click();
    URL.revokeObjectURL(link.href);
}

function importShelf(file) {
    const reader = new FileReader();
    reader.onload = function () {
        let data = null;
        try {
            data = JSON.parse(reader.result);
        } catch (e) {
            // not JSON, so not a shelf
        }
        if (!isShelf(data)) {
            alert("That file isn't a shelf.");
            return;
        }
        addSharedShelf(data); // shelves.js: it becomes a new shelf, next to yours
    };
    reader.readAsText(file);
}

const importFileInput = document.getElementById("import-file");
document.getElementById("export-shelf").addEventListener("click", exportShelf);
document.getElementById("import-shelf").addEventListener("click", function () {
    importFileInput.click();
});
importFileInput.addEventListener("change", function () {
    if (importFileInput.files[0]) importShelf(importFileInput.files[0]);
    importFileInput.value = ""; // so picking the same file again still works
});

// The shelf is the homepage (index.html#3 opens the store instead)
// A share link (index.html?shelf=<id>): show an empty shelf while share.js fetches theirs,
// instead of yours flashing up first
if (new URLSearchParams(location.search).get("shelf")) {
    visiting = { data: null };
    owned = [];
    layout = null;
    homeEl.classList.add("visiting");
    document.getElementById("home-title").textContent = "Loading shelf…";
}
if (!location.hash) goHome([]);
