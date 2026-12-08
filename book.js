// The book store: same layout as the record store (music.js), but it searches Google Books.
//   Click a book (or Tab to it and press Enter) -> it goes in your basket
//   Click it again                              -> it comes back out
// Google Books (https://developers.google.com/books) is free. It works without a key, but the
// keyless quota is shared by everyone and often runs out ("429"). A free key from
// https://console.cloud.google.com (enable "Books API", then Credentials -> API key) fixes that.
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
let booksOwned = JSON.parse(localStorage.getItem("dig_books_owned") || "[]");
let bookStoreOpened = false;

// ---------- Google Books ----------

// Search Google Books. Returns up to 24 books: { id, title, author, year, cover }.
// Books without a cover are left out, since the store is a wall of covers.
async function searchBooks(term) {
    const url = "https://www.googleapis.com/books/v1/volumes?printType=books&maxResults=40&q=" + encodeURIComponent(term)
        + (GOOGLE_BOOKS_KEY ? "&key=" + GOOGLE_BOOKS_KEY : "");
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("Google Books answered with " + response.status);
    }
    const data = await response.json();
    const books = [];
    for (const item of data.items || []) {
        const info = item.volumeInfo;
        const thumb = info.imageLinks && (info.imageLinks.thumbnail || info.imageLinks.smallThumbnail);
        if (!thumb) continue;
        // The 3D shelf can't paint Google's cover pictures (Google doesn't allow it), so it uses
        // Open Library's cover for the same ISBN instead
        const isbns = (info.industryIdentifiers || []).filter(function (x) {
            return x.type === "ISBN_13" || x.type === "ISBN_10";
        });
        books.push({
            kind: "book",
            id: item.id,
            isbn: isbns.length ? isbns[0].identifier : null,
            title: info.title,
            author: (info.authors || ["Unknown author"]).join(", "),
            year: info.publishedDate ? Number(info.publishedDate.slice(0, 4)) : null,
            // Google gives http links with a curled-page corner: ask for https and a flat cover
            cover: thumb.replace("http://", "https://").replace("&edge=curl", ""),
        });
        if (books.length === 24) break;
    }
    return books;
}

function sameBook(a, b) {
    return a.id === b.id;
}

function bookInBasket(book) {
    return bookSaved.some(function (s) { return sameBook(s, book); });
}

function bookOwned(book) {
    return booksOwned.some(function (o) { return sameBook(o, book); });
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
        bookResults = await searchBooks(term);
        if (label) {
            bookStatusEl.textContent = label;
        } else if (bookResults.length === 0) {
            bookStatusEl.textContent = "No books found for “" + term + "”.";
        } else {
            bookStatusEl.textContent = bookResults.length + " books for “" + term + "”";
        }
        renderBookResults();
    } catch (error) {
        if (String(error).includes("429")) {
            bookStatusEl.textContent = "Google Books is out of free searches for now. Add an API key in book.js, or try again later.";
        } else {
            bookStatusEl.textContent = "Couldn't reach the book store. Check your connection and try again.";
        }
        console.warn(error);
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
    bookGoHomeButton.textContent = "Your books at home (" + booksOwned.length + ")";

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

// Bought books are kept in `dig_books_owned`, and stand on the shelf after your records.
bookCheckoutButton.addEventListener("click", function () {
    const bought = bookSaved;
    booksOwned = booksOwned.concat(bought);
    bookSaved = [];
    localStorage.setItem("dig_books_owned", JSON.stringify(booksOwned));
    localStorage.removeItem("dig_books_saved");
    renderBookSaved(false);
    goHome(bought); // they drop onto the shelf next to your records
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
    document.body.classList.add("books-open");
    document.body.classList.remove("at-home");
    homeEl.inert = true;
    // Only ask Google for the default shelf the first time the store opens
    if (!bookStoreOpened) {
        bookStoreOpened = true;
        runBookSearch(DEFAULT_BOOK_SEARCH, "Some fiction to browse");
    }
    bookSearchInput.focus();
});

renderBookSaved(false);
