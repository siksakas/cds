// Several shelves, each with a name and its own records and arrangement. The Shelves button
// in the menu lists them: click one to switch to it, the pencil to rename it, or make a new one.
//
// The shelf you're on lives where it always has (dig_owned, dig_layout), so the rest of the
// code doesn't need to know about the others. The others wait in dig_shelf_<id>, as
// { owned, layout }. dig_shelves lists them all, in order, and says which one you're on:
//
//   { active: "s1", list: [ { id: "s1", name: "My shelf" }, { id: "s2", name: "Jazz" } ] }
//
// Magazine covers you've added (dig_covers) are shared by all the shelves.

const shelvesButton = document.getElementById("shelves");
const shelvesPanelEl = document.getElementById("shelves-panel");
const shelfListEl = document.getElementById("shelf-list");
const NAME_LENGTH = 40;

let shelves = null;
try {
    shelves = JSON.parse(localStorage.getItem("dig_shelves") || "null");
} catch (e) {
    // broken: start over with just the shelf you're on
}
if (!shelves || !Array.isArray(shelves.list) || shelves.list.length === 0) {
    shelves = { active: "s1", list: [{ id: "s1", name: "My shelf" }] };
    localStorage.setItem("dig_shelves", JSON.stringify(shelves));
}

function saveShelves() {
    localStorage.setItem("dig_shelves", JSON.stringify(shelves));
    if (window.onShelfSaved) onShelfSaved(); // account.js
}

function newShelfId() {
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function shelfById(id) {
    return shelves.list.find(function (shelf) {
        return shelf.id === id;
    });
}

function activeShelfName() {
    return shelfById(shelves.active).name;
}

// A shelf's records and arrangement: the one you're on from memory, the others from storage.
// While looking at someone's shared shelf, memory holds theirs, so yours comes from storage.
function shelfContents(id) {
    if (id === shelves.active && visiting) {
        try {
            return {
                owned: JSON.parse(localStorage.getItem("dig_owned") || "[]"),
                layout: JSON.parse(localStorage.getItem("dig_layout") || "null"),
            };
        } catch (e) {
            return { owned: [], layout: null };
        }
    }
    if (id === shelves.active) return { owned: owned, layout: layout };
    try {
        return JSON.parse(localStorage.getItem("dig_shelf_" + id)) || { owned: [], layout: null };
    } catch (e) {
        return { owned: [], layout: null };
    }
}

// Go to another shelf: put this one away, and take that one out
function switchShelf(id) {
    if (id === shelves.active || !shelfById(id)) return;
    localStorage.setItem("dig_shelf_" + shelves.active, JSON.stringify({ owned: owned, layout: layout }));
    const next = shelfContents(id);
    localStorage.removeItem("dig_shelf_" + id);
    shelves.active = id;
    owned = next.owned;
    layout = next.layout;
    localStorage.setItem("dig_owned", JSON.stringify(owned));
    stopPlayer(); // player.js: the playing record was on the other shelf
    renderShelf([]); // tidies the layout and saves it (and so tells account.js)
    renderSaved(false); // the store's "Your shelf at home (N)" button
    saveShelves();
    renderShelfList();
}

// A new, empty shelf at the end of the list, which you then go to
function newShelf(name, contents) {
    const id = newShelfId();
    shelves.list.push({ id: id, name: name });
    localStorage.setItem("dig_shelf_" + id, JSON.stringify(contents || { owned: [], layout: null }));
    switchShelf(id);
    return id;
}

function renameShelf(id, name) {
    name = name.trim().slice(0, NAME_LENGTH);
    if (!name) return;
    shelfById(id).name = name;
    saveShelves();
}

// Add a shelf someone shared (from shelfData(), by file or link) as a new shelf of yours.
// Its magazine covers are added to yours, and the magazines on it pointed at them.
// `addCover` puts a cover we don't have yet into MAGAZINES and returns where it went.
function sharedLayout(data, addCover) {
    const covers = Array.isArray(data.covers) ? data.covers : [];
    const copy = JSON.parse(JSON.stringify(data.layout));
    for (const thing of copy.things || []) {
        if (typeof thing.cover !== "number" || thing.cover < BUILT_IN_COVERS) continue;
        const cover = covers[thing.cover - BUILT_IN_COVERS];
        if (!cover) {
            thing.cover = 0;
            continue;
        }
        const have = MAGAZINES.findIndex(function (m) {
            return m.cover === cover.cover;
        });
        thing.cover = have >= 0 ? have : addCover(cover);
    }
    return copy;
}

function addSharedShelf(data) {
    const copy = sharedLayout(data, addMagazineCover);
    let name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Shared shelf";
    newShelf(name.slice(0, NAME_LENGTH), { owned: data.owned, layout: copy });
}

// ---------- All of them at once, for your Google account (account.js) ----------

function allShelvesData() {
    return {
        app: "dig-shelves",
        version: 1,
        active: shelves.active,
        list: shelves.list.map(function (shelf) {
            const contents = shelfContents(shelf.id);
            return { id: shelf.id, name: shelf.name, owned: contents.owned, layout: contents.layout };
        }),
        covers: JSON.parse(localStorage.getItem("dig_covers") || "[]"),
        username: userName(),
    };
}

// Put all your shelves (from allShelvesData()) in place of the ones here, after asking
// `question` (null: don't ask). Returns false if you said no.
function loadAllShelvesData(data, question) {
    if (!data || data.app !== "dig-shelves" || !Array.isArray(data.list) || data.list.length === 0) return false;
    if (question && !confirm(question)) return false;
    localStorage.setItem("dig_backup", JSON.stringify(allShelvesData()));
    for (const shelf of shelves.list) localStorage.removeItem("dig_shelf_" + shelf.id);
    const activeId = data.list.some(function (shelf) {
        return shelf.id === data.active;
    }) ? data.active : data.list[0].id;
    for (const shelf of data.list) {
        const shelfOwned = Array.isArray(shelf.owned) ? shelf.owned : [];
        const shelfLayout = shelf.layout || null;
        if (shelf.id === activeId) {
            localStorage.setItem("dig_owned", JSON.stringify(shelfOwned));
            localStorage.setItem("dig_layout", JSON.stringify(shelfLayout));
        } else {
            localStorage.setItem("dig_shelf_" + shelf.id, JSON.stringify({ owned: shelfOwned, layout: shelfLayout }));
        }
    }
    const list = data.list.map(function (shelf) {
        return { id: shelf.id, name: shelf.name };
    });
    localStorage.setItem("dig_shelves", JSON.stringify({ active: activeId, list: list }));
    localStorage.setItem("dig_covers", JSON.stringify(Array.isArray(data.covers) ? data.covers : []));
    if (typeof data.username === "string" && data.username.trim()) localStorage.setItem("dig_username", data.username.trim());
    location.replace(location.pathname); // start over with them
    return true;
}

// ---------- The panel ----------

// Delete a saved shelf for good, with its records and arrangement. Never the last one left.
// If it's the one you're on, go to the one next to it first.
function deleteShelf(id) {
    const shelf = shelfById(id);
    if (!shelf || shelves.list.length < 2 || (visiting && id === shelves.active)) return;
    const count = shelfContents(id).owned.length;
    const what = count === 0 ? "It's empty." : "Its " + count + (count === 1 ? " record" : " records") + " and their arrangement will be gone.";
    if (!confirm("Delete “" + shelf.name + "”? " + what + " This can't be undone.")) return;
    const at = shelves.list.indexOf(shelf);
    if (id === shelves.active) {
        const next = shelves.list[at + 1] || shelves.list[at - 1];
        switchShelf(next.id); // puts this one away in storage, so it can be removed below
    }
    shelves.list.splice(shelves.list.indexOf(shelf), 1);
    localStorage.removeItem("dig_shelf_" + id);
    saveShelves(); // and so to your account
    renderShelfList();
    const current = shelfListEl.querySelector('[aria-current="true"]');
    if (current) current.focus();
}

const TRASH = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
const PENCIL = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';

function renderShelfList(focusId) {
    shelfListEl.innerHTML = "";
    for (const shelf of shelves.list) {
        const row = document.createElement("li");
        row.classList.add("shelf-row");

        const pick = document.createElement("button");
        pick.type = "button";
        pick.classList.add("shelf-pick");
        pick.textContent = shelf.name;
        if (shelf.id === shelves.active) pick.setAttribute("aria-current", "true");
        pick.addEventListener("click", function () {
            switchShelf(shelf.id);
        });

        const rename = document.createElement("button");
        rename.type = "button";
        rename.classList.add("shelf-rename");
        rename.setAttribute("aria-label", "Rename " + shelf.name);
        rename.innerHTML = PENCIL;
        rename.addEventListener("click", function () {
            startRenaming(row, shelf);
        });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.classList.add("shelf-rename", "shelf-delete");
        remove.setAttribute("aria-label", "Delete " + shelf.name);
        remove.title = "Delete shelf";
        remove.innerHTML = TRASH;
        // Never the last shelf, nor yours while you're looking at someone else's
        remove.hidden = shelves.list.length < 2 || Boolean(visiting && shelf.id === shelves.active);
        remove.addEventListener("click", function () {
            deleteShelf(shelf.id);
        });

        row.append(pick, rename, remove);
        shelfListEl.appendChild(row);
        if (shelf.id === focusId) rename.focus();
    }
}

// Swap the name for a text box. Enter (or clicking away) keeps the new name, Escape doesn't.
function startRenaming(row, shelf) {
    const input = document.createElement("input");
    input.type = "text";
    input.classList.add("shelf-name-input");
    input.value = shelf.name;
    input.maxLength = NAME_LENGTH;
    input.setAttribute("aria-label", "Name of the shelf");
    row.replaceChildren(input);
    input.focus();
    input.select();

    let done = false;
    function finish(keep) {
        if (done) return;
        done = true;
        if (keep) renameShelf(shelf.id, input.value);
        renderShelfList(shelf.id);
    }
    input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") {
            event.stopPropagation();
            finish(false);
        }
    });
    input.addEventListener("blur", function () {
        finish(true);
    });
}

function openShelvesPanel() {
    setEditing(false);
    homeActionsEl.hidden = true;
    shelvesPanelEl.hidden = false;
    renderShelfList();
    const current = shelfListEl.querySelector('[aria-current="true"]');
    if (current) current.focus();
}

// shelf.js calls this when editing starts or stops, so only one panel shows at a time
function closeShelvesPanel() {
    if (shelvesPanelEl.hidden) return;
    shelvesPanelEl.hidden = true;
    homeActionsEl.hidden = false;
}

shelvesButton.addEventListener("click", openShelvesPanel);
document.getElementById("shelves-done").addEventListener("click", function () {
    closeShelvesPanel();
    shelvesButton.focus();
});
document.getElementById("new-shelf").addEventListener("click", function () {
    const id = newShelf("Shelf " + (shelves.list.length + 1));
    // Start naming it straight away
    const rows = shelfListEl.querySelectorAll(".shelf-row");
    startRenaming(rows[rows.length - 1], shelfById(id));
});

// ---------- Your name ----------
// Set in the Shelves panel. Shelves you share say "<your name>'s shelf" (shelf.js's shelfData()).

const userNameInput = document.getElementById("user-name");
userNameInput.value = userName();

function saveUserName() {
    const name = userNameInput.value.trim().slice(0, NAME_LENGTH);
    userNameInput.value = name;
    if (name === userName()) return;
    if (name) localStorage.setItem("dig_username", name);
    else localStorage.removeItem("dig_username");
    if (window.onShelfSaved) onShelfSaved(); // account.js keeps it with your shelves
}
userNameInput.addEventListener("change", saveUserName);
userNameInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") userNameInput.blur();
});

// Edit username, next to the sign-in button: opens the Shelves panel at the name field
document.getElementById("edit-username").addEventListener("click", function () {
    openShelvesPanel();
    userNameInput.focus();
    userNameInput.select();
});

// ---------- Looking at someone's shared shelf ----------
// share.js fetches it from a link and calls visitShelf(). It's shown in place of yours (which
// stays safe in storage, see shelf.js's `visiting`) until you add it or go back to yours.

const homeTitleEl = document.getElementById("home-title");
const visitNoteEl = document.getElementById("visit-note");
const keepSharedButton = document.getElementById("keep-shared");

function sharedName(value) {
    return typeof value === "string" ? value.trim().slice(0, NAME_LENGTH) : "";
}

function visitShelf(data) {
    const copy = sharedLayout(data, function (cover) {
        MAGAZINES.push(cover); // only for now: not kept unless you add the shelf
        return MAGAZINES.length - 1;
    });
    visiting = { data: data };
    owned = Array.isArray(data.owned) ? data.owned : [];
    layout = copy;
    homeEl.classList.add("visiting");
    // Only use the name shared with the shelf. The signed-in account belongs to the visitor.
    const owner = sharedName(data.owner) || sharedName(data.username);
    const name = sharedName(data.name);
    const title = name === "My shelf" ? "" : name;
    homeTitleEl.textContent = owner ? owner + "’s shelf" : title || "Shared shelf";
    visitNoteEl.textContent = owner ? title : "";
    visitNoteEl.hidden = !visitNoteEl.textContent;
    keepSharedButton.hidden = false;
    renderShelf([]);
}

// The link didn't lead to a shelf
function sharedShelfMissing(text) {
    homeTitleEl.textContent = "Shelf not found";
    visitNoteEl.textContent = text;
    visitNoteEl.hidden = false;
    keepSharedButton.hidden = true;
}

function leaveSharedShelf() {
    location.replace(location.pathname); // start over on your own shelf
}

// Add it as a new shelf of yours and go to it
function keepSharedShelf() {
    const data = visiting.data;
    // Put yours back first: switching shelves puts away the one in memory
    MAGAZINES.length = BUILT_IN_COVERS + JSON.parse(localStorage.getItem("dig_covers") || "[]").length;
    owned = JSON.parse(localStorage.getItem("dig_owned") || "[]");
    layout = JSON.parse(localStorage.getItem("dig_layout") || "null");
    visiting = null;
    homeEl.classList.remove("visiting");
    homeTitleEl.textContent = "";
    visitNoteEl.hidden = true;
    history.replaceState(null, "", location.pathname + location.hash);
    addSharedShelf(data);
}

keepSharedButton.addEventListener("click", keepSharedShelf);
document.getElementById("leave-shared").addEventListener("click", leaveSharedShelf);
