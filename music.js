// The record store: dig through a crate of records standing in a bin.
//   Drag up or down  -> flip to the next or previous record
//   Drag right       -> put the front record in your basket
// Scrolling and the arrow keys work too.

const binEl = document.getElementById("bin");
const recordsEl = document.getElementById("records");
const titleEl = document.getElementById("dig-title");
const artistEl = document.getElementById("dig-artist");
const yearEl = document.getElementById("dig-year");
const savedCountEl = document.getElementById("saved-count");
const savedEl = document.getElementById("saved");
const checkoutButton = document.getElementById("checkout");
const goHomeButton = document.getElementById("go-home");

// How the bin looks
const GAP = 16;            // pixels between records
const SHOW_BEHIND = 12;    // records drawn behind the front one
const SHOW_FLIPPED = 5;    // flipped records drawn in front of it
const STAND_ANGLE = 10;    // how far a standing record leans back (degrees)
const FLIP_ANGLE = -62;    // how far a flipped record leans forward (degrees)

// How dragging works
const FLIP_STEP = 90;      // pixels of up/down drag for one flip
const SAVE_DISTANCE = 160; // pixels of drag to the right that put a record in the basket

// The records in the bin, the matching elements on the page, and which one is at the front
let records = [];
let recordEls = [];
let current = 0;

// Your basket, and the records you've bought. Saved in the browser so they survive a reload.
let saved = JSON.parse(localStorage.getItem("dig_saved") || "[]");
let owned = JSON.parse(localStorage.getItem("dig_owned") || "[]");

function atHome() {
    return document.body.classList.contains("at-home");
}

function sameRecord(a, b) {
    return a.title === b.title && a.artist === b.artist;
}

// A record that's in your basket or on your shelf is already yours, so the bin leaves it out
function isYours(record) {
    for (const s of saved) {
        if (sameRecord(s, record)) return true;
    }
    for (const o of owned) {
        if (sameRecord(o, record)) return true;
    }
    return false;
}

// ---------- Building the bin ----------

// One record: a sleeve with the cover on the front and a dark, blurred copy on the back
function makeRecord(record) {
    const el = document.createElement("div");
    el.classList.add("record");

    const front = document.createElement("div");
    front.classList.add("record-face", "record-front");
    const frontImg = document.createElement("img");
    frontImg.src = record.cover;
    frontImg.alt = record.title + " by " + record.artist;
    frontImg.draggable = false;
    front.appendChild(frontImg);

    const back = document.createElement("div");
    back.classList.add("record-face", "record-back");
    const backImg = document.createElement("img");
    backImg.src = record.cover;
    backImg.alt = "";
    backImg.draggable = false;
    back.appendChild(backImg);

    el.append(front, back);

    // Records never sit perfectly straight in a real bin
    el.jitterX = Math.random() * 8 - 4;
    el.jitterZ = Math.random() * 1.6 - 0.8;

    recordsEl.appendChild(el);
    return el;
}

// Where a record sits in 3D.
//   place: 0 is the front record, 1, 2, 3... are behind it, -1, -2... have been flipped forward
//   tilt:  0 to 1, how far the record is tipped forward while you're dragging it
//   pull:  pixels the record has been pulled to the right
function transformFor(el, place, tilt, pull) {
    let z;
    let angle;
    if (place >= 0) {
        z = -place * GAP;
        angle = STAND_ANGLE + Math.min(place, 6) * 0.5; // further back leans a little more
    } else {
        z = -place * 8;
        angle = FLIP_ANGLE + 2 + place * 2;
    }
    angle = angle + (FLIP_ANGLE - STAND_ANGLE) * tilt;

    const lift = -pull * 0.12; // a record rises a little as you pull it out
    const turn = pull * 0.01;
    return "translateX(" + (el.jitterX + pull) + "px) translateY(" + lift + "px) translateZ(" + z + "px) "
        + "rotateX(" + angle + "deg) rotateZ(" + (el.jitterZ + turn) + "deg)";
}

// Put every record in its place, and show the front record's name
function layout() {
    for (let i = 0; i < recordEls.length; i++) {
        const el = recordEls[i];
        const place = i - current;
        const visible = place >= -SHOW_FLIPPED && place <= SHOW_BEHIND;
        el.style.transform = transformFor(el, place, 0, 0);
        el.style.opacity = visible ? 1 : 0;
    }

    const record = records[current];
    if (record) {
        titleEl.textContent = record.title;
        artistEl.textContent = record.artist;
        yearEl.textContent = record.genre ? record.year + " · " + record.genre : record.year;
    } else {
        titleEl.textContent = "You took everything";
        artistEl.textContent = "";
        yearEl.textContent = "";
    }
}

// Move to the next record (direction 1) or the previous one (direction -1)
function flip(direction) {
    const next = current + direction;
    if (next < 0 || next >= records.length) return;
    current = next;
    layout();
}

// ---------- The basket ----------

function saveCurrent() {
    const record = records[current];
    if (!record) return;

    // The record carries on sliding right, fades out, then leaves the bin
    const el = recordEls[current];
    el.style.transform = transformFor(el, 0, 0, 600);
    el.style.opacity = 0;
    setTimeout(function () {
        el.remove();
    }, 400);

    records.splice(current, 1);
    recordEls.splice(current, 1);
    if (current >= records.length) current = Math.max(records.length - 1, 0);

    saved.push(record);
    localStorage.setItem("dig_saved", JSON.stringify(saved));
    renderSaved(true);
    layout();
}

// Show the basket: a small cover for each record in it
function renderSaved(justAdded) {
    if (saved.length) {
        savedCountEl.textContent = "In your basket (" + saved.length + ")";
    } else {
        savedCountEl.textContent = "In your basket";
    }
    checkoutButton.disabled = saved.length === 0;
    goHomeButton.hidden = false;
    goHomeButton.textContent = "Your shelf at home (" + owned.length + ")";

    savedEl.innerHTML = "";
    for (let i = 0; i < saved.length; i++) {
        const record = saved[i];
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("saved-item");
        if (justAdded && i === saved.length - 1) button.classList.add("just-added");
        button.setAttribute("aria-label", record.title + " by " + record.artist);
        const img = document.createElement("img");
        img.src = record.cover;
        img.alt = "";
        button.appendChild(img);
        savedEl.appendChild(button);
    }
}

// Emptying the basket puts its records back at the end of the bin
document.getElementById("clear-saved").addEventListener("click", function () {
    for (const record of saved) {
        records.push(record);
        recordEls.push(makeRecord(record));
    }
    saved = [];
    localStorage.removeItem("dig_saved");
    renderSaved(false);
    layout();
});

// ---------- Dragging ----------

// While you drag: where you started, how far you've moved, and which way ("updown" or "sideways")
let drag = null;

binEl.addEventListener("pointerdown", function (event) {
    if (records.length === 0) return;
    drag = { startX: event.clientX, startY: event.clientY, dx: 0, dy: 0, direction: null };
    binEl.setPointerCapture(event.pointerId); // keep getting pointer events even off the bin
});

binEl.addEventListener("pointermove", function (event) {
    if (!drag) return;
    drag.dx = event.clientX - drag.startX;
    drag.dy = event.clientY - drag.startY;

    // Once you've moved a few pixels, decide whether this is an up/down or sideways drag
    if (!drag.direction) {
        if (Math.abs(drag.dx) < 8 && Math.abs(drag.dy) < 8) return;
        if (Math.abs(drag.dx) > Math.abs(drag.dy)) drag.direction = "sideways";
        else drag.direction = "updown";
        binEl.classList.add("dragging"); // dig.css turns off the easing so records follow your hand
    }

    if (drag.direction === "updown") {
        // How far through a flip you are, from -1 (back) to 1 (forward)
        const amount = Math.max(-1, Math.min(1, drag.dy / FLIP_STEP));
        layout();
        if (amount > 0 && current < records.length - 1) {
            // Tip the front record forward
            recordEls[current].style.transform = transformFor(recordEls[current], 0, amount, 0);
        } else if (amount < 0 && current > 0) {
            // Lift the last flipped record back up
            recordEls[current - 1].style.transform = transformFor(recordEls[current - 1], 0, 1 + amount, 0);
        }
    } else {
        // Pull the front record out to the right (dragging left does nothing)
        const el = recordEls[current];
        el.style.transform = transformFor(el, 0, 0, Math.max(drag.dx, 0));
    }
});

function endDrag() {
    if (!drag) return;
    const finished = drag;
    drag = null;
    binEl.classList.remove("dragging");

    if (finished.direction === "updown") {
        // Finish the flip if you got more than halfway, otherwise fall back
        if (finished.dy > FLIP_STEP / 2) flip(1);
        else if (finished.dy < -FLIP_STEP / 2) flip(-1);
        else layout();
    } else if (finished.direction === "sideways") {
        if (finished.dx > SAVE_DISTANCE) saveCurrent();
        else layout(); // let go too early: it slides back into the bin
    }
}

binEl.addEventListener("pointerup", endDrag);
binEl.addEventListener("pointercancel", endDrag);

// ---------- Scrolling and keys ----------

// One flip per scroll, then a short pause, so one swipe on a trackpad doesn't flip through everything
let lastScrollFlip = 0;
window.addEventListener("wheel", function (event) {
    if (atHome()) return; // at home, scrolling zooms the shelf instead
    event.preventDefault(); // stop the page itself scrolling

    if (Date.now() - lastScrollFlip < 400) return;
    if (Math.abs(event.deltaY) < 10) return;
    if (event.deltaY > 0) flip(1);
    else flip(-1);
    lastScrollFlip = Date.now();
}, { passive: false }); // needed so preventDefault() is allowed

document.addEventListener("keydown", function (event) {
    if (atHome()) return;
    if (event.target.tagName === "BUTTON") return; // keys on a focused button do their own thing
    if (event.key === "ArrowDown") flip(1);
    if (event.key === "ArrowUp") flip(-1);
    if (event.key === "ArrowRight") saveCurrent();
});

// ---------- Opening the store ----------

// The bin starts with the hand-picked records from data.js, oldest first,
// leaving out any that are already yours
for (const cd of cds) {
    const record = { title: cd.title, artist: cd.artist, year: cd.year, cover: cd.cover };
    if (!isYours(record)) records.push(record);
}
records.sort(function (a, b) {
    return a.year - b.year;
});
for (const record of records) {
    recordEls.push(makeRecord(record));
}

// index.html#3 opens the bin at the 4th record
const startAt = parseInt(location.hash.slice(1)) || 0;
current = Math.max(0, Math.min(startAt, records.length - 1));

renderSaved(false);
layout();

// Look each record up on iTunes (api.js) for its genre, album id (the shelf uses it for the
// tracklist) and a sharper cover than the small ones in imgs/
for (const record of records) {
    findAlbum(record)
        .then(function (album) {
            if (!album) return;
            record.id = album.id;
            record.genre = album.genre;
            record.cover = album.cover;
            const el = recordEls[records.indexOf(record)];
            if (el) {
                for (const img of el.querySelectorAll("img")) img.src = album.cover;
            }
            if (records[current] === record) layout(); // show the genre
        })
        .catch(function (error) {
            console.warn("Couldn't find " + record.title + " on iTunes", error);
        });
}
