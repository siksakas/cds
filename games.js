// The game store: search IGDB for video games (searchGames in api.js) and put them in your
// basket. Checking out puts them on your shelf as game cases (shelf3d.js draws them).
// It works just like the book store (book.js), and shares its page layout.

const gameSearchForm = document.getElementById("game-search-form");
const gameSearchInput = document.getElementById("game-search-input");
const gameStatusEl = document.getElementById("game-search-status");
const gameResultsEl = document.getElementById("game-results");
const gameSavedEl = document.getElementById("game-saved");
const gameCheckoutButton = document.getElementById("game-checkout");
const gameGoHomeButton = document.getElementById("game-go-home");

// What the store shows before you search
const DEFAULT_GAME_SEARCH = "mario";

let gameResults = [];
let gameSaved = JSON.parse(localStorage.getItem("dig_games_saved") || "[]");
let gameStoreOpened = false;

// ---------- Which console a game's case is for ----------

// The consoles a case can be for, in the order we'd pick them when a game is on several.
// `match` is how IGDB writes the platform; `colour` is the case's plastic; `spine` (optional)
// is a shorter name for the top of the spine, where a long one won't fit.
const GAME_PLATFORMS = [
    { name: "Switch 2", match: ["Switch 2", "NS2"], colour: "#d1001f" },
    { name: "Switch", match: ["Switch"], colour: "#e60012" },
    { name: "PS5", match: ["PS5"], colour: "#1f5fd6" },
    { name: "PS4", match: ["PS4"], colour: "#003791" },
    { name: "Xbox Series X|S", spine: "Xbox", match: ["Series X|S", "Series X"], colour: "#107c10" },
    { name: "Xbox One", spine: "Xbox", match: ["XONE"], colour: "#107c10" },
    { name: "PS3", match: ["PS3"], colour: "#16161a" },
    { name: "Xbox 360", match: ["X360"], colour: "#5da832" },
    { name: "Wii U", match: ["WiiU"], colour: "#2c9ad6" },
    { name: "Wii", match: ["Wii"], colour: "#f4f4f4" },
    { name: "PS2", match: ["PS2"], colour: "#16161a" },
    { name: "GameCube", spine: "GCN", match: ["NGC"], colour: "#16161a" },
    { name: "Xbox", match: ["XBOX"], colour: "#16161a" },
    { name: "PS1", match: ["PS1"], colour: "#16161a" },
    { name: "PC", match: ["PC"], colour: "#16161a" },
];
const OTHER_PLATFORM = { name: "", colour: "#16161a" };

// The platform a game's case is for (one of GAME_PLATFORMS), or OTHER_PLATFORM
function gamePlatform(game) {
    const theirs = game.platforms || [];
    for (const platform of GAME_PLATFORMS) {
        if (platform.match.some(function (m) { return theirs.includes(m); })) return platform;
    }
    return Object.assign({}, OTHER_PLATFORM, { name: theirs[0] || "" });
}

// "Nintendo EPD · 2017 · Switch"
function gameLine(game) {
    return [game.studio, game.year, gamePlatform(game).name].filter(Boolean).join(" · ");
}

function sameGame(a, b) {
    return a.id === b.id;
}

function gameInBasket(game) {
    return gameSaved.some(function (s) { return sameGame(s, game); });
}

// Is this game already on your shelf? (shelf.js keeps the games in layout.things)
function gameOwned(game) {
    return shelfGames().some(function (o) { return sameGame(o, game); });
}

// ---------- The left side: the games ----------

function renderGameResults() {
    gameResultsEl.innerHTML = "";
    for (let i = 0; i < gameResults.length; i++) {
        const game = gameResults[i];
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("result");

        const img = document.createElement("img");
        img.src = game.cover;
        img.alt = "";
        img.loading = "lazy";

        const title = document.createElement("span");
        title.classList.add("result-title");
        title.textContent = game.title;

        const line = document.createElement("span");
        line.classList.add("result-artist");
        line.textContent = gameLine(game);

        button.append(img, title, line);

        const where = document.createElement("span");
        where.classList.add("result-where");
        if (gameOwned(game)) {
            button.setAttribute("aria-disabled", "true");
            where.textContent = "On your shelf";
            button.appendChild(where);
        } else if (gameInBasket(game)) {
            button.setAttribute("aria-pressed", "true");
            where.textContent = "In your basket";
            button.appendChild(where);
        } else {
            button.setAttribute("aria-pressed", "false");
        }

        button.addEventListener("click", function () {
            if (gameOwned(game)) return;
            if (gameInBasket(game)) removeGameFromBasket(game);
            else addGameToBasket(game);
            gameResultsEl.children[i].focus();
        });

        gameResultsEl.appendChild(button);
    }
}

// ---------- Searching ----------

async function runGameSearch(term, label) {
    gameStatusEl.textContent = label ? "Loading…" : "Searching for “" + term + "”…";
    gameResultsEl.innerHTML = "";
    try {
        gameResults = await searchGames(term);
        if (label) {
            gameStatusEl.textContent = label;
        } else if (gameResults.length === 0) {
            gameStatusEl.textContent = "No games found for “" + term + "”.";
        } else {
            gameStatusEl.textContent = gameResults.length + " games for “" + term + "”";
        }
        renderGameResults();
    } catch (error) {
        console.warn(error);
        gameStatusEl.textContent = "Couldn't reach the game store. Check your connection and try again.";
    }
}

gameSearchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const term = gameSearchInput.value.trim();
    if (term === "") runGameSearch(DEFAULT_GAME_SEARCH, "Some games to browse");
    else runGameSearch(term);
});

// ---------- The basket ----------

function addGameToBasket(game) {
    if (gameInBasket(game) || gameOwned(game)) return;
    gameSaved.push(game);
    localStorage.setItem("dig_games_saved", JSON.stringify(gameSaved));
    renderGameSaved(true);
}

function removeGameFromBasket(game) {
    gameSaved = gameSaved.filter(function (s) { return !sameGame(s, game); });
    localStorage.setItem("dig_games_saved", JSON.stringify(gameSaved));
    renderGameSaved(false);
}

function renderGameSaved(justAdded) {
    gameCheckoutButton.disabled = gameSaved.length === 0;
    gameGoHomeButton.hidden = false;
    gameGoHomeButton.textContent = "Your games at home (" + shelfGames().length + ")";

    gameSavedEl.innerHTML = "";

    if (gameSaved.length === 0) {
        const empty = document.createElement("p");
        empty.classList.add("saved-empty");
        empty.textContent = "Click a game to put it in your basket.";
        gameSavedEl.appendChild(empty);
    }

    for (let i = 0; i < gameSaved.length; i++) {
        const game = gameSaved[i];
        const row = document.createElement("div");
        row.classList.add("saved-item");
        if (justAdded && i === gameSaved.length - 1) row.classList.add("just-added");

        const img = document.createElement("img");
        img.src = game.cover;
        img.alt = "";

        const text = document.createElement("div");
        text.classList.add("saved-text");
        const title = document.createElement("span");
        title.classList.add("saved-item-title");
        title.textContent = game.title;
        const line = document.createElement("span");
        line.classList.add("saved-item-artist");
        line.textContent = gameLine(game);
        text.append(title, line);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.classList.add("saved-remove");
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Take " + game.title + " out of your basket");
        remove.addEventListener("click", function () {
            removeGameFromBasket(game);
        });

        row.append(img, text, remove);
        gameSavedEl.appendChild(row);
    }

    renderGameResults();
}

document.getElementById("game-clear-saved").addEventListener("click", function () {
    gameSaved = [];
    localStorage.removeItem("dig_games_saved");
    renderGameSaved(false);
});

// ---------- Checking out and moving around ----------

gameCheckoutButton.addEventListener("click", function () {
    const bought = gameSaved;
    gameSaved = [];
    localStorage.removeItem("dig_games_saved");
    shelveGames(bought); // shelf.js: they join your records, in a pile of their own
    renderGameSaved(false);
    goHome(bought); // ...and drop onto the shelf one after another, like new CDs
});

gameGoHomeButton.addEventListener("click", function () {
    goHome([]);
});

// The other stores' buttons open their own store, so put this one away
for (const id of ["record-store", "book-store"]) {
    document.getElementById(id).addEventListener("click", function () {
        document.body.classList.remove("games-open");
    });
}

document.getElementById("game-store").addEventListener("click", function () {
    setEditing(false);
    stopPlayer();
    document.body.classList.remove("books-open");
    document.body.classList.add("games-open");
    document.body.classList.remove("at-home");
    homeEl.inert = true;
    renderGameSaved(false);
    // Only ask IGDB for the default shelf the first time the store opens
    if (!gameStoreOpened) {
        gameStoreOpened = true;
        runGameSearch(DEFAULT_GAME_SEARCH, "Some games to browse");
    }
    gameSearchInput.focus();
});
