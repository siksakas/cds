// Home: your shelf. After checking out, the records (or books) from your basket go up on it.
// shelf3d.js draws the shelf in 3D. This file keeps track of what's on it, handles
// editing, and keeps a hidden list of buttons (one per record) for keyboards and screen readers.

const homeEl = document.getElementById("home");
const shelfEl = document.getElementById("shelf");
const homeActionsEl = document.getElementById("home-actions");
const editActionsEl = document.getElementById("edit-actions");
const editHintEl = document.getElementById("edit-hint");
const removeButton = document.getElementById("remove-selected");
const editShelfButton = document.getElementById("edit-shelf");

// Everything on the shelf: your records, then your books (book.js keeps those)
function shelfItems() {
    return owned.concat(booksOwned);
}

// Editing: click records or books to pick them, then remove them all at once.
// `picked` holds the positions (in shelfItems()) of the picked ones. shelf3d.js reads both.
let editing = false;
let picked = [];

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
    // The store slides back in over the shelf. The shelf is made inert while it's
    // covered, so Tab and screen readers skip it.
    document.body.classList.remove("at-home");
    homeEl.inert = true;
    goHomeButton.focus();
}

// ---------- Drawing the shelf ----------

function renderShelf(justBought) {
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
}

function removePicked() {
    // Records come first in shelfItems(), so a book's position is after all the records
    const recordCount = owned.length;
    owned = owned.filter(function (record, i) {
        return !picked.includes(i);
    });
    booksOwned = booksOwned.filter(function (book, i) {
        return !picked.includes(recordCount + i);
    });
    localStorage.setItem("dig_owned", JSON.stringify(owned));
    localStorage.setItem("dig_books_owned", JSON.stringify(booksOwned));
    setEditing(false);
    renderShelf([]);
    renderSaved(false); // the store's "Your shelf at home (N)" button
    renderBookSaved(false); // and the book store's "Your books at home (N)"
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

// The shelf is the homepage (index.html#3 opens the store instead)
if (!location.hash) goHome([]);
