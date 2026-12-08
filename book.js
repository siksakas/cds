// The book store: same layout as the record store (music.js), but it searches Google Books.
//   Click a book (or Tab to it and press Enter) -> it goes in your basket
//   Click it again                              -> it comes back out
// Checking out puts the books on your shelf, after the CDs (shelf.js keeps them in layout.things).
//
// Google Books (https://developers.google.com/books) needs a key: the keyless quota is shared
// by everyone and is usually used up ("429"). Get a free one at https://console.cloud.google.com
// (enable "Books API", then Credentials -> Create API key) and paste it here.
const GOOGLE_BOOKS_KEY = "";

const bookSearchForm = document.getElementById("book-search-form");
const bookSearchInput = document.getElementById("book-search-input");
const bookStatusEl = document.getElementById("book-search-status");
const bookResultsEl = document.getElementById("book-results");
const bookSavedEl = document.getElementById("book-saved");
const bookCheckoutButton = document.getElementById("book-checkout");
const bookGoHomeButton = document.getElementById("book-go-home");

// What the store shows before you search
const DEFAULT_BOOK_SEARCH = "subject:fiction";

let bookResults = [];
let bookSaved = JSON.parse(localStorage.getItem("dig_books_saved") || "[]");
let bookStoreOpened = false;

// ---------- Google Books ----------

// Google's cover pictures can't be painted in 3D straight from Google (it doesn't send the
// header that allows it), so the 3D shelf asks for them through this free image proxy, which does.
function corsCover(url) {
    if (!/^https?:/.test(url)) return url; // a picture in imgs/
    return "https://images.weserv.nl/?url=" + encodeURIComponent(url.replace(/^https?:\/\//, ""));
}

// Search Google Books. `printType` is "books" or "magazines".
// Returns up to 24 results: { kind, id, title, author, year, cover }.
// Ones without a cover are left out, since the store is a wall of covers.
async function searchGoogleBooks(term, printType) {
    const url = "https://www.googleapis.com/books/v1/volumes?maxResults=40"
        + "&printType=" + (printType || "books")
        + "&q=" + encodeURIComponent(term)
        + (GOOGLE_BOOKS_KEY ? "&key=" + GOOGLE_BOOKS_KEY : "");
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("Google Books answered with " + response.status);
    }
    const data = await response.json();
    const found = [];
    for (const item of data.items || []) {
        const info = item.volumeInfo;
        const thumb = info.imageLinks && (info.imageLinks.thumbnail || info.imageLinks.smallThumbnail);
        if (!thumb) continue;
        found.push({
            kind: "book",
            id: item.id,
            title: info.title + (info.subtitle && printType === "magazines" ? ", " + info.subtitle : ""),
            author: (info.authors || [info.publisher || "Unknown author"]).join(", "),
            year: info.publishedDate ? Number(info.publishedDate.slice(0, 4)) : null,
            // Google gives http links with a curled-page corner: ask for https and a flat cover
            cover: thumb.replace("http://", "https://").replace("&edge=curl", ""),
        });
        if (found.length === 24) break;
    }
    return found;
}

// A friendly message for a failed search
function googleBooksError(error) {
    console.warn(error);
    if (String(error).includes("429")) {
        return "Google Books is out of free searches. Paste an API key into GOOGLE_BOOKS_KEY in book.js.";
    }
    return "Couldn't reach Google Books. Check your connection and try again.";
}

function sameBook(a, b) {
    return a.id === b.id;
}

function bookInBasket(book) {
    return bookSaved.some(function (s) { return sameBook(s, book); });
}

// Is this book already on your shelf? (shelf.js keeps the books in layout.things)
function bookOwned(book) {
    return shelfBooks().some(function (o) { return sameBook(o, book); });
}

// ---------- The left side: the books ----------

function renderBookResults() {
    bookResultsEl.innerHTML = "";
    for (let i = 0; i < bookResults.length; i++) {
        const book = bookResults[i];
        const button = document.createElement("button");
        button.type = "button";
        button.classList.add("result");

        const img = document.createElement("img");
        img.src = book.cover;
        img.alt = "";
        img.loading = "lazy";

        const title = document.createElement("span");
        title.classList.add("result-title");
        title.textContent = book.title;

        const author = document.createElement("span");
        author.classList.add("result-artist");
        author.textContent = book.author;

        button.append(img, title, author);

        const where = document.createElement("span");
        where.classList.add("result-where");
        if (bookOwned(book)) {
            button.setAttribute("aria-disabled", "true");
            where.textContent = "On your shelf";
            button.appendChild(where);
        } else if (bookInBasket(book)) {
            button.setAttribute("aria-pressed", "true");
            where.textContent = "In your basket";
            button.appendChild(where);
        } else {
            button.setAttribute("aria-pressed", "false");
        }

        button.addEventListener("click", function () {
            if (bookOwned(book)) return;
            if (bookInBasket(book)) removeBookFromBasket(book);
            else addBookToBasket(book);
            bookResultsEl.children[i].focus();
        });

        bookResultsEl.appendChild(button);
    }
}

// ---------- Searching ----------

async function runBookSearch(term, label) {
    bookStatusEl.textContent = label ? "Loading…" : "Searching for “" + term + "”…";
    bookResultsEl.innerHTML = "";
    try {
        bookResults = await searchGoogleBooks(term, "books");
        if (label) {
            bookStatusEl.textContent = label;
        } else if (bookResults.length === 0) {
            bookStatusEl.textContent = "No books found for “" + term + "”.";
        } else {
            bookStatusEl.textContent = bookResults.length + " books for “" + term + "”";
        }
        renderBookResults();
    } catch (error) {
        bookStatusEl.textContent = googleBooksError(error);
    }
}

bookSearchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const term = bookSearchInput.value.trim();
    if (term === "") runBookSearch(DEFAULT_BOOK_SEARCH, "Some fiction to browse");
    else runBookSearch(term);
});

// ---------- The basket ----------

function addBookToBasket(book) {
    if (bookInBasket(book) || bookOwned(book)) return;
    bookSaved.push(book);
    localStorage.setItem("dig_books_saved", JSON.stringify(bookSaved));
    renderBookSaved(true);
}

function removeBookFromBasket(book) {
    bookSaved = bookSaved.filter(function (s) { return !sameBook(s, book); });
    localStorage.setItem("dig_books_saved", JSON.stringify(bookSaved));
    renderBookSaved(false);
}

function renderBookSaved(justAdded) {
    bookCheckoutButton.disabled = bookSaved.length === 0;
    bookGoHomeButton.hidden = false;
    bookGoHomeButton.textContent = "Your books at home (" + shelfBooks().length + ")";

    bookSavedEl.innerHTML = "";

    if (bookSaved.length === 0) {
        const empty = document.createElement("p");
        empty.classList.add("saved-empty");
        empty.textContent = "Click a book to put it in your basket.";
        bookSavedEl.appendChild(empty);
    }

    for (let i = 0; i < bookSaved.length; i++) {
        const book = bookSaved[i];
        const row = document.createElement("div");
        row.classList.add("saved-item");
        if (justAdded && i === bookSaved.length - 1) row.classList.add("just-added");

        const img = document.createElement("img");
        img.src = book.cover;
        img.alt = "";

        const text = document.createElement("div");
        text.classList.add("saved-text");
        const title = document.createElement("span");
        title.classList.add("saved-item-title");
        title.textContent = book.title;
        const author = document.createElement("span");
        author.classList.add("saved-item-artist");
        author.textContent = book.author;
        text.append(title, author);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.classList.add("saved-remove");
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Take " + book.title + " out of your basket");
        remove.addEventListener("click", function () {
            removeBookFromBasket(book);
        });

        row.append(img, text, remove);
        bookSavedEl.appendChild(row);
    }

    renderBookResults();
}

document.getElementById("book-clear-saved").addEventListener("click", function () {
    bookSaved = [];
    localStorage.removeItem("dig_books_saved");
    renderBookSaved(false);
});

// ---------- Checking out and moving around ----------

bookCheckoutButton.addEventListener("click", function () {
    const bought = bookSaved;
    bookSaved = [];
    localStorage.removeItem("dig_books_saved");
    shelveBooks(bought); // shelf.js: they go on the shelf after your CDs
    renderBookSaved(false);
    goHome([]);
});

bookGoHomeButton.addEventListener("click", function () {
    goHome([]);
});

// The record store button (shelf.js) opens the record store, so put the book store away
document.getElementById("record-store").addEventListener("click", function () {
    document.body.classList.remove("books-open");
});

document.getElementById("book-store").addEventListener("click", function () {
    setEditing(false);
    stopPlayer();
    document.body.classList.add("books-open");
    document.body.classList.remove("at-home");
    homeEl.inert = true;
    renderBookSaved(false);
    // Only ask Google for the default shelf the first time the store opens
    if (!bookStoreOpened) {
        bookStoreOpened = true;
        runBookSearch(DEFAULT_BOOK_SEARCH, "Some fiction to browse");
    }
    bookSearchInput.focus();
});
