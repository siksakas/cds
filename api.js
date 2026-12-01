// Talking to the record store: the iTunes Search API (Apple).
// No key or login needed. Docs:
// https://performance-partners.apple.com/search-api

const ITUNES = "https://itunes.apple.com";

async function itunes(path, params) {
    const url = ITUNES + path + "?" + new URLSearchParams({ country: "US", ...params });
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("The record store answered with " + response.status);
    }
    const data = await response.json();
    return data.results;
}

// Bigger cover art: the API hands out 100px thumbnails, but the URL can ask for any size.
// Records are drawn 600px wide, so 1200px keeps them sharp on high-density (Retina) screens.
function bigArt(url, size = 1200) {
    return url ? url.replace("100x100bb", size + "x" + size + "bb") : "";
}

// Find the album a hand-picked song lives on, so a seed record can be dug into.
// Returns extra fields to merge into the seed, or {} if the store doesn't carry it.
async function findSeed(seed) {
    const songs = await itunes("/search", {
        term: seed.artist + " " + seed.title,
        entity: "song",
        limit: 10,
    });
    const simple = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = songs.find((s) => simple(s.trackName) === simple(seed.title))
        || songs.find((s) => simple(s.artistName) === simple(seed.artist));
    if (!match) return {};
    return {
        id: match.collectionId,
        artistId: match.artistId,
        genre: match.primaryGenreName,
        album: match.collectionName.replace(/ - (Single|EP)$/, ""),
        seedTrack: match.trackId,
        hiCover: bigArt(match.artworkUrl100),
    };
}

// Every song on an album, in order, each with a 30-second previewUrl
async function getTracks(albumId) {
    const results = await itunes("/lookup", { id: albumId, entity: "song" });
    return results
        .filter((r) => r.wrapperType === "track")
        .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber)
        .map((t) => ({
            id: t.trackId,
            number: t.trackNumber,
            title: t.trackName,
            seconds: Math.round(t.trackTimeMillis / 1000),
            preview: t.previewUrl,
        }));
}
