// Crate digging: records stand in the bin facing you.
//   Drag down / up   -> flip forward / back (the record follows your hand)
//   Drag right       -> take the front record home (save it)
// Scroll and the arrow keys work too.

const binEl = document.getElementById("bin");
const recordsEl = document.getElementById("records");
const statusEl = document.getElementById("crate-status");
const statusTextEl = document.getElementById("crate-status-text");
const statusButton = document.getElementById("crate-status-button");
const trailEl = document.getElementById("trail");
const titleEl = document.getElementById("dig-title");
const artistEl = document.getElementById("dig-artist");
const yearEl = document.getElementById("dig-year");
const savedCountEl = document.getElementById("saved-count");
const savedEl = document.getElementById("saved");
const checkoutButton = document.getElementById("checkout");
const goHomeButton = document.getElementById("go-home");

function atHome() {
    return document.body.classList.contains("at-home");
}

// Spacing between records in the bin, and how many to draw either side of the front one
const GAP = 16;
const SHOW_BEHIND = 12;
const SHOW_FLIPPED = 5;

// Lean of a standing record, and of the newest flipped one
const STAND_ANGLE = 10;
const FLIP_ANGLE = -62;

// Pixels of drag for one flip, and how far right counts as "save"
const FLIP_STEP = 90;
const SAVE_DISTANCE = 160;

// The crate you're digging through right now, and the crates you came through to get here.
// The first crate is the hand-picked shelf from data.js.
let records = [];
let recordEls = [];
let current = 0;
const trail = [];

// What's in your basket, and what you've already checked out and taken home to your shelf.
// Both survive a reload.
let saved = JSON.parse(localStorage.getItem("dig_saved") || "[]");
let owned = JSON.parse(localStorage.getItem("dig_owned") || "[]");

// Hand-picked records only get their iTunes id once the store answers,
// so fall back to title and artist when either side doesn't have one yet
function sameRecord(a, b) {
    if (a.id && b.id) return a.id === b.id;
    return a.title === b.title && a.artist === b.artist;
}

// In the basket or already on your shelf: either way it's yours, so crates leave it out
function isSaved(record) {
    return saved.some((s) => sameRecord(s, record)) || owned.some((o) => sameRecord(o, record));
}

// How many crates you dug through on this trip, for the shelf's caption
let cratesVisited = 1;

// ---------- Crates ----------

// Swap every record in the bin for a new set
function fillBin(list, startAt = 0) {
    recordsEl.innerHTML = "";
    records = list;
    recordEls = records.map(makeRecord);
    current = Math.min(Math.max(startAt, 0), Math.max(records.length - 1, 0));
    layout();
}

function makeRecord(record) {
    const el = document.createElement("div");
    el.classList.add("record");

    // Covers are big, so a record only loads its cover once it comes into view (see layout)
    el.record = record;

    const front = document.createElement("div");
    front.classList.add("record-face", "record-front");
    const frontImg = document.createElement("img");
    frontImg.alt = record.title + " by " + record.artist;
    frontImg.draggable = false;
    front.appendChild(frontImg);

    const back = document.createElement("div");
    back.classList.add("record-face", "record-back");
    const backImg = document.createElement("img");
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

function hideStatus() {
    statusEl.hidden = true;
}

// Return to one of the crates you passed through on the way here
function goBackTo(index) {
    trail.splice(index + 1);
    hideStatus();
    renderTrail();
    fillBin(trail[index].records);
}

function renderTrail() {
    trailEl.innerHTML = "";
    trail.forEach(function (crate, i) {
        if (i > 0) {
            const sep = document.createElement("span");
            sep.classList.add("trail-sep");
            sep.textContent = "›";
            sep.setAttribute("aria-hidden", "true");
            trailEl.appendChild(sep);
        }
        if (i === trail.length - 1) {
            const here = document.createElement("span");
            here.classList.add("trail-here");
            here.setAttribute("aria-current", "location");
            here.textContent = crate.label;
            trailEl.appendChild(here);
        } else {
            const back = document.createElement("button");
            back.type = "button";
            back.classList.add("trail-link");
            back.textContent = crate.label;
            back.addEventListener("click", function () { goBackTo(i); });
            trailEl.appendChild(back);
        }
    });
}

// ---------- Laying out the bin ----------

// Where a record sits. k = 0 is the front, positive is further back, negative is flipped.
// `tilt` (0..1) moves a record part of the way between standing and flipped while dragging.
function transformFor(el, k, tilt = 0, dx = 0) {
    let z;
    let angle;
    if (k >= 0) {
        z = -k * GAP;
        angle = STAND_ANGLE + Math.min(k, 6) * 0.5;
    } else {
        const n = -k;
        z = n * 8;
        angle = FLIP_ANGLE + 2 - n * 2;
    }
    if (tilt) {
        angle = angle + (FLIP_ANGLE - STAND_ANGLE) * tilt;
    }
    const lift = dx ? -Math.min(dx, 400) * 0.12 : 0; // rises a little as it's pulled out
    const turn = dx ? Math.min(dx, 400) * 0.01 : 0;
    return `translateX(${el.jitterX + dx}px) translateY(${lift}px) translateZ(${z}px) rotateX(${angle}deg) rotateZ(${el.jitterZ + turn}deg)`;
}

// Put a record's cover on both faces of its sleeve, if it isn't there already
function showCover(el) {
    for (const img of el.querySelectorAll("img")) {
        if (img.getAttribute("src") !== el.record.cover) img.src = el.record.cover;
    }
}

function describe(record) {
    return [record.year, record.genre, record.format].filter(Boolean).join(" · ");
}

function layout() {
    recordEls.forEach(function (el, i) {
        const k = i - current;
        const visible = k >= 0 ? k <= SHOW_BEHIND : -k <= SHOW_FLIPPED;
        el.style.transform = transformFor(el, k);
        el.style.opacity = visible ? 1 : 0;
        el.classList.toggle("is-front", k === 0);
        if (visible) showCover(el);
    });

    const record = records[current];
    if (record) {
        titleEl.textContent = record.title;
        artistEl.textContent = record.artist;
        yearEl.textContent = describe(record);
    } else {
        titleEl.textContent = statusEl.hidden ? "You took everything" : "";
        artistEl.textContent = "";
        yearEl.textContent = "";
    }
}

function flip(direction) {
    const next = Math.min(Math.max(current + direction, 0), records.length - 1);
    if (next !== current) {
        current = next;
        layout();
    }
}

// ---------- Saving ----------

// Which crate each record in the basket was taken from, so Clear can put it back there
const cameFrom = new Map();

// The pose of a record that has swooped into the basket (the grid of covers on the right)
function inBasket() {
    const target = savedEl.getBoundingClientRect();
    // Measure from where a record stands untouched: it fills the records box and
    // pivots on its bottom edge, so after scaling down its middle sits just above that edge
    const box = recordsEl.getBoundingClientRect();
    const scale = 0.2;
    const dx = target.left + target.width / 2 - (box.left + box.width / 2);
    const dy = target.top + target.height * 0.4 - box.bottom + (box.height * scale) / 2;
    return `translate3d(${dx}px, ${dy}px, 0) rotateX(20deg) rotateZ(14deg) scale(${scale})`;
}

function saveRecord(record) {
    if (isSaved(record)) {
        layout(); // already yours: slide it back into the bin rather than leave it hanging
        return;
    }

    const index = records.indexOf(record);
    if (index !== -1) {
        // Swoop down into the basket in the bottom-left corner, then leave the bin
        const el = recordEls[index];
        el.style.transition = "transform 0.35s ease-in, opacity 0.35s ease-in";
        el.style.transform = inBasket();
        el.style.opacity = 0;
        setTimeout(function () {
            el.remove();
            el.style.transition = "";
        }, 350);

        cameFrom.set(record, trail[trail.length - 1]);
        records.splice(index, 1);
        recordEls.splice(index, 1);
        if (current > records.length - 1) current = Math.max(records.length - 1, 0);
    }

    saved.push(record);
    localStorage.setItem("dig_saved", JSON.stringify(saved));
    renderSaved(true);
    layout();
}

function saveCurrent() {
    if (records[current]) saveRecord(records[current]);
}

function renderSaved(justAdded) {
    savedCountEl.textContent = saved.length ? "In your basket (" + saved.length + ")" : "In your basket";
    checkoutButton.disabled = !saved.length;
    goHomeButton.hidden = !owned.length;
    goHomeButton.textContent = "Your shelf at home (" + owned.length + ")";
    savedEl.innerHTML = "";
    saved.forEach(function (record, i) {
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
    });
}

// Emptying the basket puts every record back in the crate it came from.
// Ones from the crate you're standing at go to the back of the bin.
document.getElementById("clear-saved").addEventListener("click", function () {
    const cleared = saved;
    saved = [];
    localStorage.removeItem("dig_saved");
    renderSaved();

    const here = trail[trail.length - 1];
    const backHere = [];
    for (const record of cleared) {
        const crate = cameFrom.get(record);
        cameFrom.delete(record);
        if (!crate || crate === here) {
            backHere.push(record); // unknown origin (e.g. after a reload): this crate
        } else if (trail.includes(crate)) {
            crate.records.push(record);
        }
        // A crate you've walked away from is dug fresh next time, so it'll be there anyway
    }
    if (!backHere.length) return;

    hideStatus();
    const els = backHere.map(makeRecord);
    records.push(...backHere);
    recordEls.push(...els);
    // Start them in the basket, then let layout() fly them back into place
    for (const el of els) {
        el.style.transform = inBasket();
        el.style.opacity = 0;
    }
    void recordsEl.offsetWidth;
    layout();
});

// ---------- Dragging ----------

let drag = null;

binEl.addEventListener("pointerdown", function (event) {
    if (event.button !== 0 || !records.length) return;
    drag = { x: event.clientX, y: event.clientY, axis: null, dx: 0, dy: 0 };
    binEl.setPointerCapture(event.pointerId);
});

binEl.addEventListener("pointermove", function (event) {
    if (!drag) return;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;

    // Decide once whether this is a flip (vertical) or a save (horizontal) drag
    if (!drag.axis) {
        if (Math.abs(drag.dx) < 8 && Math.abs(drag.dy) < 8) return;
        drag.axis = Math.abs(drag.dx) > Math.abs(drag.dy) ? "x" : "y";
        binEl.classList.add("dragging");
    }

    if (drag.axis === "y") {
        // One flip per drag: the record follows your hand until it's all the
        // way over, then the rest of the drag is ignored until you let go
        if (drag.flipped) return;
        const fraction = drag.dy / FLIP_STEP;
        if (Math.abs(fraction) >= 1) {
            binEl.classList.remove("dragging"); // let the record finish falling smoothly
            flip(fraction > 0 ? 1 : -1);
            drag.flipped = true;
        } else {
            followFlip(fraction);
        }
    } else {
        // Only rightward pulls do anything
        const el = recordEls[current];
        if (el) el.style.transform = transformFor(el, 0, 0, Math.max(drag.dx, 0));
    }
});

// Partway through a flip: tip the front record forward, or lift the last flipped one back up
function followFlip(fraction) {
    layout();
    if (fraction > 0 && recordEls[current] && current < records.length - 1) {
        recordEls[current].style.transform = transformFor(recordEls[current], 0, fraction);
    } else if (fraction < 0 && recordEls[current - 1]) {
        recordEls[current - 1].style.transform = transformFor(recordEls[current - 1], 0, 1 + fraction);
    }
}

function endDrag(event) {
    if (!drag) return;
    const { axis, dx, dy, flipped } = drag;
    drag = null;
    binEl.classList.remove("dragging");

    if (!axis) return; // a click, not a drag: nothing to do

    if (axis === "y") {
        if (flipped) return; // already flipped during the drag
        // Finish the flip if it got more than halfway
        const fraction = dy / FLIP_STEP;
        if (fraction > 0.5) flip(1);
        else if (fraction < -0.5) flip(-1);
        else layout();
    } else if (dx > SAVE_DISTANCE) {
        saveCurrent();
    } else {
        layout(); // let go too early: slides back into the bin
    }
}

binEl.addEventListener("pointerup", endDrag);
binEl.addEventListener("pointercancel", endDrag);
binEl.addEventListener("lostpointercapture", endDrag); // e.g. released outside the window

// ---------- Scroll and keys ----------

// One flip per scroll gesture: after a flip, wheel events are ignored until
// they stop for a moment, so a big swipe (or trackpad momentum) only flips once
let wheelTotal = 0;
let wheelLocked = false;
let wheelQuietTimer = null;
window.addEventListener("wheel", function (event) {
    if (atHome()) return; // let the room zoom
    event.preventDefault();

    clearTimeout(wheelQuietTimer);
    wheelQuietTimer = setTimeout(function () {
        wheelLocked = false;
        wheelTotal = 0;
    }, 220);

    if (wheelLocked) return;
    wheelTotal += event.deltaY;
    if (Math.abs(wheelTotal) >= 50) {
        flip(wheelTotal > 0 ? 1 : -1);
        wheelLocked = true;
    }
}, { passive: false });

document.addEventListener("keydown", function (event) {
    if (atHome()) return; // the crate controls rest while you're at home
    if (event.target.closest("button")) return; // Enter/arrows on a focused button do their own thing
    if (event.key === "ArrowDown") flip(1);
    if (event.key === "ArrowUp") flip(-1);
    if (event.key === "ArrowRight") saveCurrent();
});

// ---------- Opening the shop ----------

// The first crate is the hand-picked shelf. Each record is looked up in the store
// in the background so it can be played and dug into.
const shelf = cds.map((cd) => ({ ...cd }))
    .filter((record) => !isSaved(record))
    .sort((a, b) => a.year - b.year);
shelf.forEach(function (record) {
    record.lookingUp = findSeed(record)
        .then((found) => {
            const { hiCover, ...info } = found;
            Object.assign(record, info);
            if (hiCover) swapInSharperCover(record, hiCover);
        })
        .catch(console.error)
        .finally(() => { delete record.lookingUp; });
});

// The covers in imgs/ are small, so once the store has a seed record, use its full-size art.
// Wait until the big image has loaded so the sleeve never flashes blank.
function swapInSharperCover(record, url) {
    const big = new Image();
    big.onload = function () {
        record.cover = url;
        const index = records.indexOf(record);
        if (index !== -1) showCover(recordEls[index]);
    };
    big.src = url;
}

trail.push({ label: "My shelf", records: shelf });
renderTrail();
renderSaved();
// index.html#3 opens partway through the shelf
fillBin(shelf, parseInt(location.hash.slice(1)) || 0);
