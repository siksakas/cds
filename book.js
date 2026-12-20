// Book and magazine lookup, shared by the add card and the shelf editor.
const GOOGLE_BOOKS_KEY = "AIzaSyBHgF0pgSmLN3D-Ru9lT7o4TP7HeI9iXOE";

// Google's cover pictures can't be painted in 3D straight from Google (it doesn't send the
// header that allows it), so the 3D shelf asks for them through this free image proxy, which does.
function corsCover(url) {
    if (!/^https?:/.test(url)) return url; // a picture in imgs/
    return "https://images.weserv.nl/?url=" + encodeURIComponent(url.replace(/^https?:\/\//, ""));
}

// Search Google Books. `printType` is "books" or "magazines".
// Returns up to 24 results: { kind, id, title, author, year, cover }.
// Only books with a cover can go on the shelf.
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
        return "Google Books has reached its search limit. Try again later.";
    }
    return "Couldn't reach Google Books. Check your connection and try again.";
}
