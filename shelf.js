// Home: your shelf. After checking out, the records from your basket go up on it.
// shelf3d.js draws the shelf in 3D. This file keeps track of what's on it, handles
// editing, and keeps a hidden list of buttons (one per record) for keyboards and screen readers.

const homeEl = document.getElementById("home");
const shelfEl = document.getElementById("shelf");
const homeActionsEl = document.getElementById("home-actions");
const editActionsEl = document.getElementById("edit-actions");
const editHintEl = document.getElementById("edit-hint");
const removeButton = document.getElementById("remove-selected");
const editShelfButton = document.getElementById("edit-shelf");
const shelfNameEl = document.getElementById("shelf-name");
const prevShelfButton = document.getElementById("prev-shelf");
const nextShelfButton = document.getElementById("next-shelf");
const removeShelfButton = document.getElementById("remove-shelf");
const pileButtons = document.querySelectorAll("[data-pile]");
const moveLeftButton = document.getElementById("move-left");
const moveRightButton = document.getElementById("move-right");
const MOVE_STEP = 3; // cm a pile moves for each click or arrow key
const thingButtonsEl = document.getElementById("thing-buttons");
const coverPickerEl = document.getElementById("cover-picker");
const coverNameEl = document.getElementById("cover-name");

// Everything on the shelf: your records
function shelfItems() {
    return owned;
}

// The kinds of things you can put on a shelf, besides CDs. Add a new kind here:
//   kind:  a short id, saved with each thing
//   label: what the buttons call it
//   size:  how wide it is on the shelf, in centimetres
//   model: (optional) a 3D model, a .glb file in models/, shrunk to `size`
//   one:   (optional) true if there's only one of it: its button moves it instead of adding another
// "magazine" and "pile" have no model: shelf3d.js makes them from the MAGAZINES covers.
const THINGS = [
    { kind: "discman", label: "discman", model: "models/discman.glb", size: 22, one: true },
    { kind: "magazine", label: "magazine", size: 17.5 },
    { kind: "pile", label: "magazine pile", size: 23.5 },
];

// Your magazines. A magazine on the shelf shows one of these covers, and a pile has all
// of them, with one on top. To add one, put a picture of its cover in imgs/ and add it here.
const MAGAZINES = [
    { title: "Popeye: City Boys Car Club", cover: "imgs/popeye-car-club.webp" },
    { title: "Popeye, June 1982", cover: "imgs/popeye-1982-06.webp" },
    { title: "Popeye, June 2017", cover: "imgs/popeye-2017-06.png" },
    { title: "Popeye, June 2024", cover: "imgs/popeye-2024-06.webp" },
    { title: "Brutus, March 2002", cover: "imgs/brutus-2002-03.webp" },
];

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

// ---------- How the shelves are arranged ----------
//
// `layout` is a list of shelves, top to bottom. Each shelf holds piles, left to right, and
// each pile holds records in one of three styles:
//   "upright"  standing side by side, spines out
//   "leaning"  standing side by side, with the last one leaning against the rest
//   "stacked"  lying flat, one on top of the other
// Records are named by recordKey(), so the layout survives a reload. shelf3d.js draws it.
//
//   { shelves: [ { piles: [ { style: "upright", records: ["4:00A.M.|Taeko Onuki", ...] } ] } ] }
//
// `layout.things` lists the things on the shelves: what kind each is, which shelf it's on
// (0 is the top one), and for a magazine or pile, which cover is showing (from MAGAZINES):
//
//   things: [ { kind: "discman", shelf: 0 }, { kind: "magazine", shelf: 1, cover: 2 } ]

const PILE_STYLES = ["upright", "leaning", "stacked"];

let layout = JSON.parse(localStorage.getItem("dig_layout") || "null");
let targetShelf = 0; // the shelf new piles go on (shelf3d.js highlights it while editing)

function recordKey(record) {
    return record.title + "|" + record.artist;
}

function saveLayout() {
    localStorage.setItem("dig_layout", JSON.stringify(layout));
}

// Make the layout match what you own: forget records you no longer have, drop empty piles,
// and put records that aren't anywhere yet (new ones) at the end of the first shelf.
function tidyLayout() {
    if (!layout || !Array.isArray(layout.shelves) || layout.shelves.length === 0) {
        layout = { shelves: [{ piles: [] }] };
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
    if (newOnes.length) {
        const first = layout.shelves[0];
        let pile = first.piles[first.piles.length - 1];
        if (!pile || pile.style !== "upright") {
            pile = { style: "upright", records: [] };
            first.piles.push(pile);
        }
        pile.records = pile.records.concat(newOnes);
    }

    // Forget things whose shelf is gone, or whose kind doesn't exist any more
    if (!Array.isArray(layout.things)) layout.things = [];
    layout.things = layout.things.filter(function (thing) {
        return kindOf(thing) && thing.shelf < layout.shelves.length;
    });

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
        button.textContent = items[i].title + " by " + (items[i].artist || items[i].author);
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", function () {
            if (editing) togglePick(i);
            else playRecord(owned[i]); // player.js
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
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", function () {
            if (editing) toggleThingPick(t);
        });
        shelfEl.appendChild(button);
    });

    // A button for each kind of thing, in the edit panel: "Put discman here", "Add magazine"...
    thingButtonsEl.innerHTML = "";
    for (const kind of THINGS) {
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("ghost");
        button.dataset.kind = kind.kind;
        button.textContent = kind.one ? "Put " + kind.label + " here" : "Add " + kind.label;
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
    editing = on;
    picked = [];
    pickedThings = [];
    homeActionsEl.hidden = on;
    editActionsEl.hidden = !on;
    editHintEl.hidden = !on;
    showPicked();
}

// Choose which shelf new piles go on. Called by the ‹ › buttons, and by shelf3d.js when
// you click a shelf while editing.
function chooseShelf(n) {
    targetShelf = Math.max(0, Math.min(n, layout.shelves.length - 1));
    showPicked();
}

// A new, empty shelf under the others. New piles go on it.
function addShelf() {
    layout.shelves.push({ piles: [] });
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

// Take the picked records out of wherever they are, and make them into a new pile at the
// end of the chosen shelf, in the order you picked them
function makePile(style) {
    if (picked.length === 0) return;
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
    layout.shelves[targetShelf].piles.push({ style: style, records: keys });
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

// What to call a thing on the shelf, for the hidden buttons and the cover picker
function thingName(thing) {
    if (thing.kind === "magazine") return MAGAZINES[thing.cover].title;
    if (thing.kind === "pile") return "Magazine pile, " + MAGAZINES[thing.cover].title + " on top";
    return "The " + kindOf(thing).label;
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
                thing.shelf = targetShelf;
                delete thing.x; // goes after the CDs on its new shelf
                moved = true;
            }
        }
    }
    if (!moved) {
        const thing = { kind: kind.kind, shelf: targetShelf };
        if (!kind.model) thing.cover = 0; // a magazine or pile starts with the first cover
        layout.things.push(thing);
        // Pick the new one, so you can choose its cover straight away
        pickedThings = [layout.things.length - 1];
        picked = [];
    }
    saveLayout();
    renderShelf([]);
    showPicked();
}

// Show the next (step = 1) or previous (step = -1) cover on the picked magazines, or on
// top of the picked piles
function changeCover(step) {
    for (const t of pickedThings) {
        const thing = layout.things[t];
        if (thing.cover === undefined) continue; // not a magazine or pile
        thing.cover = (thing.cover + step + MAGAZINES.length) % MAGAZINES.length;
    }
    saveLayout();
    renderShelf([]);
    showPicked();
}

// Mark the picked buttons, and count them on the Remove button.
// (The 3D shelf slides picked cases forward by itself, from `picked`.)
function showPicked() {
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
    // A thing there's only one of can't be put on the shelf it's already on
    for (const button of thingButtonsEl.children) {
        let here = false;
        for (const thing of layout.things) {
            if (thing.kind === button.dataset.kind && thing.shelf === targetShelf) here = true;
        }
        button.disabled = here && kindOf({ kind: button.dataset.kind }).one;
    }

    // The cover picker shows when a magazine or pile is picked, with the first one's cover
    coverPickerEl.hidden = true;
    for (const t of pickedThings) {
        const thing = layout.things[t];
        if (thing && thing.cover !== undefined) {
            coverPickerEl.hidden = false;
            coverNameEl.textContent = MAGAZINES[thing.cover].title;
            break;
        }
    }
    for (const button of pileButtons) button.disabled = picked.length === 0;
    moveLeftButton.disabled = count === 0;
    moveRightButton.disabled = count === 0;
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
    setEditing(false);
    renderShelf([]);
    renderSaved(false); // the store's "Your shelf at home (N)" button
    document.getElementById("home-title").focus();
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
moveLeftButton.addEventListener("click", function () {
    nudgePicked(-MOVE_STEP); // shelf3d.js
});
moveRightButton.addEventListener("click", function () {
    nudgePicked(MOVE_STEP);
});
// While editing, ← and → move what's picked (a record's own hidden button moves its own pile)
document.addEventListener("keydown", function (event) {
    if (!editing || picked.length + pickedThings.length === 0 || event.defaultPrevented || !window.nudgePicked) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.target.closest("input, textarea, select")) return;
    event.preventDefault();
    nudgePicked(event.key === "ArrowLeft" ? -MOVE_STEP : MOVE_STEP);
});
prevShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf - 1);
});
nextShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf + 1);
});
document.getElementById("add-shelf").addEventListener("click", addShelf);
removeShelfButton.addEventListener("click", removeShelf);
document.getElementById("prev-cover").addEventListener("click", function () {
    changeCover(-1);
});
document.getElementById("next-cover").addEventListener("click", function () {
    changeCover(1);
});
for (const button of pileButtons) {
    button.addEventListener("click", function () {
        makePile(button.dataset.pile);
    });
}

// The shelf is the homepage (index.html#3 opens the store instead)
if (!location.hash) goHome([]);
