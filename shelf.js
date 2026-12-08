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

// Everything on the shelf: your records
function shelfItems() {
    return owned;
}

// Editing: click records to pick them, then remove them, or make them into a pile.
// `picked` holds the positions (in shelfItems()) of the picked ones. shelf3d.js reads both.
let editing = false;
let picked = [];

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
    editShelfButton.disabled = items.length === 0; // nothing to edit on an empty shelf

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
        shelfEl.appendChild(button);
    }

    // The 3D shelf. It loads after this file, so it might not be ready yet: if not,
    // it draws itself when it's ready (see the end of shelf3d.js).
    if (window.drawShelf3d) drawShelf3d(items, justBought);
}

// ---------- Editing ----------

function setEditing(on) {
    editing = on;
    picked = [];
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

// Take away the chosen shelf. Only an empty one, and never the last one left.
function removeShelf() {
    if (layout.shelves.length < 2 || layout.shelves[targetShelf].piles.length) return;
    layout.shelves.splice(targetShelf, 1);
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

// Mark the picked buttons, and count them on the Remove button.
// (The 3D shelf slides picked cases forward by itself, from `picked`.)
function showPicked() {
    const buttons = shelfEl.querySelectorAll(".shelf-record");
    for (let i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute("aria-pressed", picked.includes(i) ? "true" : "false");
    }
    removeButton.disabled = picked.length === 0;
    removeButton.textContent = picked.length ? "Remove " + picked.length : "Remove";

    // The shelf controls: which shelf, and whether it can be taken away
    if (!layout) return;
    shelfNameEl.textContent = "Shelf " + (targetShelf + 1) + " of " + layout.shelves.length;
    prevShelfButton.disabled = targetShelf === 0;
    nextShelfButton.disabled = targetShelf === layout.shelves.length - 1;
    removeShelfButton.hidden = layout.shelves.length < 2 || layout.shelves[targetShelf].piles.length > 0;
    for (const button of pileButtons) button.disabled = picked.length === 0;
}

function removePicked() {
    owned = owned.filter(function (record, i) {
        return !picked.includes(i);
    });
    localStorage.setItem("dig_owned", JSON.stringify(owned));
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
prevShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf - 1);
});
nextShelfButton.addEventListener("click", function () {
    chooseShelf(targetShelf + 1);
});
document.getElementById("add-shelf").addEventListener("click", addShelf);
removeShelfButton.addEventListener("click", removeShelf);
for (const button of pileButtons) {
    button.addEventListener("click", function () {
        makePile(button.dataset.pile);
    });
}

// The shelf is the homepage (index.html#3 opens the store instead)
if (!location.hash) goHome([]);
