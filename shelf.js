// Home: after checking out, the records from your basket go up on your own shelf,
// spine-out, in a bright quiet room.
// The shelf is built from CSS 3D boxes, the same way the crate is.
// Visual reference: tinycd (https://www.tinycd.app/)

const homeEl = document.getElementById("home");
const shelfEl = document.getElementById("shelf");
const homeActionsEl = document.getElementById("home-actions");
const editActionsEl = document.getElementById("edit-actions");
const editHintEl = document.getElementById("edit-hint");
const editShelfButton = document.getElementById("edit-shelf");
const removeButton = document.getElementById("remove-selected");

// Editing: click records to pick them, then take them all off the shelf at once
let editing = false;
let picked = new Set(); // indexes into `owned`

// Records per shelf before starting a new shelf underneath
const PER_SHELF = 26;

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
    editShelfButton.hidden = !owned.length;
    // The 3D shelf (shelf3d.js) draws itself from this
    document.dispatchEvent(new CustomEvent("shelf-change", { detail: { owned, justBought } }));

    if (!owned.length) {
        const empty = document.createElement("p");
        empty.classList.add("shelf-empty");
        empty.textContent = "Nothing on your shelf yet.";
        shelfEl.appendChild(empty);
        return;
    }

    let arriving = 0;
    for (let start = 0; start < owned.length; start += PER_SHELF) {
        const row = document.createElement("div");
        row.classList.add("shelf-row");

        const plank = document.createElement("div");
        plank.classList.add("plank");
        // A thick white wall shelf with a low lip along the back
        plank.innerHTML = '<div class="plank-top"></div><div class="plank-front"></div>'
            + '<div class="plank-end"></div><div class="plank-back"></div><div class="plank-back-top"></div>';
        row.appendChild(plank);

        const recordsRow = document.createElement("div");
        recordsRow.classList.add("shelf-records");
        owned.slice(start, start + PER_SHELF).forEach(function (record, i) {
            const isNew = justBought.includes(record);
            const spine = makeSpine(record, isNew ? arriving++ : -1);
            spine.dataset.index = start + i;
            recordsRow.appendChild(spine);
        });
        row.appendChild(recordsRow);
        shelfEl.appendChild(row);
    }
}

// One record as a clear jewel case: spine facing you, cover through the sides, edge on top.
// `arriveOrder` >= 0 slides it onto the shelf, one after another.
function makeSpine(record, arriveOrder) {
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("shelf-record");
    button.setAttribute("aria-label", record.title + " by " + record.artist);
    button.style.setProperty("--cover", `url("${record.cover}")`);
    button.setAttribute("aria-pressed", "false");
    if (arriveOrder >= 0) {
        button.classList.add("is-arriving");
        button.style.setProperty("--n", arriveOrder);
    }

    const spine = document.createElement("span");
    spine.classList.add("sr-face", "sr-spine");
    const text = document.createElement("span");
    text.classList.add("sr-text");
    const title = document.createElement("b");
    title.textContent = record.title;
    text.append(title, " " + record.artist);
    spine.appendChild(text);

    const left = document.createElement("span");
    left.classList.add("sr-face", "sr-left");
    const right = document.createElement("span");
    right.classList.add("sr-face", "sr-right");
    const top = document.createElement("span");
    top.classList.add("sr-face", "sr-top");

    button.append(spine, left, right, top);
    return button;
}

checkoutButton.addEventListener("click", checkout);
goHomeButton.addEventListener("click", function () { goHome(); });
document.getElementById("back-to-store").addEventListener("click", leaveHome);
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

editShelfButton.addEventListener("click", function () { setEditing(true); });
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
