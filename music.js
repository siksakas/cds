// The record store: search for albums on iTunes (api.js) and put them in your basket.
//   Click an album (or Tab to it and press Enter) -> it goes in your basket
//   Click it again                                 -> it comes back out
// Before you search, the store shows the hand-picked records from `cds` in api.js.

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const statusEl = document.getElementById("search-status");
const resultsEl = document.getElementById("results");
const savedEl = document.getElementById("saved");
const checkoutButton = document.getElementById("checkout");
const goHomeButton = document.getElementById("go-home");

// The albums on the left right now
let results = [];

// Your basket, and the records you've bought. Saved in the browser so they survive a reload.
let saved = JSON.parse(localStorage.getItem("dig_saved") || "[]");
let owned = JSON.parse(localStorage.getItem("dig_owned") || "[]");

function sameRecord(a, b) {
    return a.title === b.title && a.artist === b.artist;
}

function inBasket(record) {
    for (const s of saved) {
        if (sameRecord(s, record)) return true;
    }
    return false;
}

function onShelf(record) {
    for (const o of owned) {
        if (sameRecord(o, record)) return true;
    }
    return false;
}

// ---------- The left side: the albums ----------

// One button per album: its cover, title and artist.
// Albums in your basket or on your shelf are faded and say where they are.
function renderResults() {
    resultsEl.innerHTML = "";
    for (let i = 0; i < results.length; i++) {
        const record = results[i];
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("result");

        const img = document.createElement("img");
        img.src = record.cover;
        img.alt = "";
        img.loading = "lazy"; // only load covers you scroll to

        const title = document.createElement("span");
        title.classList.add("result-title");
        title.textContent = record.title;

        const artist = document.createElement("span");
        artist.classList.add("result-artist");
        artist.textContent = record.artist;

        button.append(img, title, artist);

        const where = document.createElement("span");
        where.classList.add("result-where");
        if (onShelf(record)) {
            // Already bought, so clicking does nothing. aria-disabled rather than disabled,
            // so you can still Tab to it and hear what it is.
            button.setAttribute("aria-disabled", "true");
            where.textContent = "On your shelf";
            button.appendChild(where);
        } else if (inBasket(record)) {
            // aria-pressed tells screen readers this button is switched "on"
            button.setAttribute("aria-pressed", "true");
            where.textContent = "In your basket";
            button.appendChild(where);
        } else {
            button.setAttribute("aria-pressed", "false");
        }

        // Clicking it (or pressing Enter) puts it in the basket, or takes it back out
        button.addEventListener("click", function () {
            if (inBasket(record)) removeFromBasket(record);
            else addToBasket(record);
            resultsEl.children[i].focus(); // the list was redrawn: keep your place in it
        });

        resultsEl.appendChild(button);
    }
}

// ---------- Searching ----------

searchForm.addEventListener("submit", async function (event) {
    event.preventDefault(); // stay on this page instead of sending the form somewhere
    const term = searchInput.value.trim();

    // An empty search goes back to the hand-picked records
    if (term === "") {
        showPicks();
        return;
    }

    statusEl.textContent = "Searching for “" + term + "”…";
    resultsEl.innerHTML = "";
    try {
        results = await searchAlbums(term);
        if (results.length === 0) {
            statusEl.textContent = "No albums found for “" + term + "”.";
        } else {
            statusEl.textContent = results.length + " albums for “" + term + "”";
        }
        renderResults();
    } catch (error) {
        statusEl.textContent = "Couldn't reach the record store. Check your connection and try again.";
        console.warn(error);
    }
});

// The hand-picked records from api.js, oldest first
function showPicks() {
    results = cds.slice(); // a copy, so sorting doesn't change `cds`
    results.sort(function (a, b) {
        return a.year - b.year;
    });
    renderResults();
}

// ---------- The basket ----------

function addToBasket(record) {
    if (inBasket(record) || onShelf(record)) return;
    saved.push(record);
    localStorage.setItem("dig_saved", JSON.stringify(saved));
    renderSaved(true);
}

function removeFromBasket(record) {
    saved = saved.filter(function (s) {
        return !sameRecord(s, record);
    });
    localStorage.setItem("dig_saved", JSON.stringify(saved));
    renderSaved(false);
}

// Show the basket: a small cover for each record in it
function renderSaved(justAdded) {
    checkoutButton.disabled = saved.length === 0;
    goHomeButton.hidden = false;
    goHomeButton.textContent = "Your shelf at home (" + owned.length + ")";

    savedEl.innerHTML = "";

    // An empty basket says how to fill it
    if (saved.length === 0) {
        const empty = document.createElement("p");
        empty.classList.add("saved-empty");
        empty.textContent = "Click an album to put it in your basket.";
        savedEl.appendChild(empty);
    }

    // One row per album: its cover, title and artist, and a × to take it out
    for (let i = 0; i < saved.length; i++) {
        const record = saved[i];
        const row = document.createElement("div");
        row.classList.add("saved-item");
        if (justAdded && i === saved.length - 1) row.classList.add("just-added");

        const img = document.createElement("img");
        img.src = record.cover;
        img.alt = "";

        const text = document.createElement("div");
        text.classList.add("saved-text");
        const title = document.createElement("span");
        title.classList.add("saved-item-title");
        title.textContent = record.title;
        const artist = document.createElement("span");
        artist.classList.add("saved-item-artist");
        artist.textContent = record.artist;
        text.append(title, artist);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.classList.add("saved-remove");
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Take " + record.title + " out of your basket");
        remove.addEventListener("click", function () {
            removeFromBasket(record);
        });

        row.append(img, text, remove);
        savedEl.appendChild(row);
    }

    // The albums on the left show what's yours, so redraw them too
    renderResults();
}

document.getElementById("clear-saved").addEventListener("click", function () {
    saved = [];
    localStorage.removeItem("dig_saved");
    renderSaved(false);
});

// ---------- Opening the store ----------

showPicks();
renderSaved(false);

// Look each hand-picked record up on iTunes for its genre, album id (the shelf uses it for
// the tracklist) and a sharper cover than the small ones in imgs/
for (const record of cds) {
    findAlbum(record)
        .then(function (album) {
            if (!album) return;
            record.id = album.id;
            record.genre = album.genre;
            record.cover = album.cover;
            if (results.includes(record)) renderResults();
        })
        .catch(function (error) {
            console.warn("Couldn't find " + record.title + " on iTunes", error);
        });
}
