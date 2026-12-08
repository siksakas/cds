// Home: after checking out, the records from your basket go up on your own shelf,
// spine-out, in a bright quiet room. shelf3d.js draws it; this file keeps track of
// what's on it, plus a hidden list of buttons (one per record) for keyboards and screen readers.

const homeEl = document.getElementById("home");
const shelfEl = document.getElementById("shelf");
const homeActionsEl = document.getElementById("home-actions");
const editActionsEl = document.getElementById("edit-actions");
const editHintEl = document.getElementById("edit-hint");
const removeButton = document.getElementById("remove-selected");
const editShelfButton = document.getElementById("edit-shelf");

// Editing: click records to pick them, then take them all off the shelf at once
let editing = false;
let picked = new Set(); // indexes into `owned`

function checkout() {
    if (!saved.length) return;
    const bought = saved.slice();

    owned.push(...bought);
    saved = [];
    localStorage.setItem("dig_owned", JSON.stringify(owned));
    localStorage.removeItem("dig_saved");
    renderSaved();

    goHome(bought);
}

function goHome(justBought = []) {
    document.body.classList.add("at-home");
    homeEl.hidden = false;
    setEditing(false);
    renderShelf(justBought);
    document.getElementById("home-title").focus();
}

function leaveHome() {
    setEditing(false);
    document.body.classList.remove("at-home");
    homeEl.hidden = true;
    goHomeButton.focus();
}

function renderShelf(justBought) {
    shelfEl.innerHTML = "";
    editShelfButton.disabled = !owned.length; // nothing to edit on an empty shelf
    // The 3D shelf (shelf3d.js) draws itself from this
    document.dispatchEvent(new CustomEvent("shelf-change", { detail: { owned, justBought } }));

    owned.forEach(function (record, i) {
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("shelf-record");
        button.textContent = record.title + " by " + record.artist;
        button.setAttribute("aria-pressed", "false");
        button.dataset.index = i;
        shelfEl.appendChild(button);
    });
}

checkoutButton.addEventListener("click", checkout);
document.getElementById("record-store").addEventListener("click", leaveHome);
editShelfButton.addEventListener("click", function () { setEditing(true); });
goHomeButton.addEventListener("click", function () { goHome(); });
function setEditing(on) {
    editing = on;
    picked = new Set();
    homeEl.classList.toggle("is-editing", on);
    homeActionsEl.hidden = on;
    editActionsEl.hidden = !on;
    editHintEl.hidden = !on;
    showPicked();
}

// Mark the picked records (the 3D shelf pulls them forward) and count them on the button
function showPicked() {
    for (const button of shelfEl.querySelectorAll(".shelf-record")) {
        button.setAttribute("aria-pressed", String(picked.has(Number(button.dataset.index))));
    }
    removeButton.disabled = !picked.size;
    removeButton.textContent = picked.size ? "Remove " + picked.size : "Remove";
    document.dispatchEvent(new CustomEvent("shelf-pick", { detail: { picked } }));
}

document.getElementById("done-editing").addEventListener("click", function () { setEditing(false); });

// Clicking a record (on the 3D shelf, or its button in the hidden list) picks it
shelfEl.addEventListener("click", function (event) {
    const button = event.target.closest(".shelf-record");
    if (!editing || !button) return;
    const index = Number(button.dataset.index);
    if (picked.has(index)) picked.delete(index);
    else picked.add(index);
    showPicked();
});

removeButton.addEventListener("click", function () {
    owned = owned.filter(function (record, i) { return !picked.has(i); });
    if (owned.length) localStorage.setItem("dig_owned", JSON.stringify(owned));
    else localStorage.removeItem("dig_owned");
    setEditing(false);
    renderShelf([]);
    renderSaved();
    document.getElementById("home-title").focus();
});

renderSaved();

// The shelf is the homepage: you start at home (index.html#3 still opens straight into the crate)
if (!location.hash) goHome();
