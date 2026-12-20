// One card for CDs, books and games. Each keeps its last search and its own
// selection (including anything left in the old store's basket).
(function () {
    const catalogues = {
        record: {
            item: "CD", placeholder: "Artist or album", storage: "dig_saved",
            search: term => term ? searchAlbums(term) : suggestedAlbums(),
            detail: album => [album.artist, album.year].filter(Boolean).join(" · "),
            key: recordKey, shelf: shelfItems, add: shelveCases,
        },
        book: {
            item: "book", placeholder: "Title or author", storage: "dig_books_saved",
            search: term => searchGoogleBooks(term || "subject:fiction", "books"),
            detail: book => [book.author, book.year].filter(Boolean).join(" · "),
            key: book => book.id, shelf: shelfBooks, add: shelveBooks,
        },
        game: {
            item: "game", placeholder: "Game or series", storage: "dig_games_saved",
            search: term => searchGames(term || "mario"), detail: gameLine,
            key: recordKey, shelf: shelfItems, add: shelveCases,
        },
    };

    const card = document.getElementById("add-card");
    const heading = document.getElementById("add-heading");
    const input = document.getElementById("search-input");
    const status = document.getElementById("search-status");
    const list = document.getElementById("results");
    const row = document.getElementById("add-result");
    const clear = document.getElementById("clear-selected");
    const review = document.getElementById("show-selected");
    const add = document.getElementById("checkout");
    let catalogue;
    let onShelf;
    let selected;
    let reviewing = false;
    let timer;
    let request = 0;

    function updateButtons() {
        const count = selected.size;
        clear.hidden = !reviewing;
        review.hidden = !count;
        review.textContent = reviewing ? "All results" : "Selected (" + count + ")";
        review.setAttribute("aria-pressed", String(reviewing));
        add.disabled = !count;
        add.textContent = count ? "Add " + count + " " + catalogue.item + (count === 1 ? "" : "s") : "Add";
    }

    function saveSelection() {
        if (selected.size) localStorage.setItem(catalogue.storage, JSON.stringify([...selected.values()]));
        else localStorage.removeItem(catalogue.storage);
        updateButtons();
    }

    function render() {
        list.replaceChildren();
        list.parentElement.scrollTop = 0;
        status.textContent = reviewing ? "" : catalogue.status;
        const items = reviewing ? [...selected.values()] : catalogue.results;
        items.forEach(function (item, index) {
            const key = catalogue.key(item);
            const button = row.content.firstElementChild.cloneNode(true);
            const img = button.querySelector("img");
            // A row only needs a thumbnail. Keep the large artwork for the shelf.
            const cover = item.cover || "";
            const thumbnail = catalogue === catalogues.record
                ? cover.replace(/(?:600x600|1200x1200)bb/, "100x100bb") : cover;
            if (thumbnail !== cover) img.addEventListener("error", () => { img.src = cover; }, { once: true });
            if (thumbnail) img.src = thumbnail;
            button.querySelector(".result-title").textContent = item.title;
            button.querySelector(".result-artist").textContent = catalogue.detail(item);
            if (onShelf.has(key)) {
                button.disabled = true;
                const mark = button.querySelector(".result-mark");
                mark.removeAttribute("aria-hidden");
                mark.textContent = "On shelf";
            } else {
                button.setAttribute("aria-pressed", String(selected.has(key)));
                button.addEventListener("click", function () {
                    if (selected.has(key)) selected.delete(key);
                    else selected.set(key, item);
                    button.setAttribute("aria-pressed", String(selected.has(key)));
                    if (reviewing) {
                        reviewing = selected.size > 0;
                        render();
                        (reviewing ? list.children[index] || list.lastElementChild : input).focus();
                    }
                    saveSelection();
                });
            }
            list.appendChild(button);
        });
    }

    // Invalidate the previous request as soon as the input changes. Responses from
    // a slower search (even in another catalogue) mustn't replace the current list.
    function cancelSearch() {
        clearTimeout(timer);
        request++;
    }

    function search(delay) {
        cancelSearch();
        const id = request;
        const term = input.value.trim();
        reviewing = false;
        updateButtons();
        catalogue.term = term;
        catalogue.results = [];
        catalogue.status = term ? "Searching…" : "Loading…";
        render();
        timer = setTimeout(async function () {
            try {
                const items = await catalogue.search(term);
                if (id !== request) return;
                // Some searches return multiple editions with the same shelf key.
                catalogue.results = [...new Map(items.map(item => [catalogue.key(item), item])).values()];
                catalogue.status = items.length ? "" : "No results. Try another search.";
            } catch (error) {
                if (id !== request) return;
                catalogue.status = catalogue === catalogues.book ? googleBooksError(error)
                    : "Couldn’t load results. Check your connection and try again.";
            }
            if (!reviewing) render();
        }, delay);
    }

    function open(kind) {
        if (visiting) return;
        cancelSearch();
        setEditing(false);
        stopPlayer();
        catalogue = catalogues[kind];
        onShelf = new Set(catalogue.shelf().map(catalogue.key));
        selected = new Map();
        for (const item of JSON.parse(localStorage.getItem(catalogue.storage) || "[]")) {
            const key = catalogue.key(item);
            if (!onShelf.has(key)) selected.set(key, item);
        }
        reviewing = false;
        card.dataset.kind = kind;
        heading.textContent = "Add " + catalogue.item + "s";
        input.placeholder = catalogue.placeholder;
        input.setAttribute("aria-label", "Search by " + catalogue.placeholder.toLowerCase());
        input.value = catalogue.term || "";
        updateButtons();
        card.showModal();
        if (catalogue.results?.length) render();
        else search(0);
    }

    for (const kind of Object.keys(catalogues)) {
        document.getElementById(kind + "-store").addEventListener("click", () => open(kind));
    }
    input.addEventListener("input", event => {
        if (!event.isComposing) search(input.value.trim() ? 400 : 0);
    });
    document.getElementById("search-form").addEventListener("submit", event => {
        event.preventDefault();
        search(0);
    });
    review.addEventListener("click", function () {
        reviewing = !reviewing;
        updateButtons();
        render();
    });
    clear.addEventListener("click", function () {
        selected.clear();
        reviewing = false;
        saveSelection();
        render();
        input.focus();
    });
    add.addEventListener("click", function () {
        if (!selected.size || visiting) return;
        catalogue.add([...selected.values()]);
        localStorage.removeItem(catalogue.storage);
        card.close();
    });
    document.getElementById("add-close").addEventListener("click", () => card.close());
    card.addEventListener("click", event => {
        if (event.target === card) card.close();
    });
    card.addEventListener("close", () => {
        if (!card.open) cancelSearch();
    });

    // Keep old links to the record store working.
    if (location.hash === "#3") open("record");
})();
