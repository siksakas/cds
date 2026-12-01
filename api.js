// itunes API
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
export function bigArt(url, size = 1200) {
    return url ? url.replace("100x100bb", size + "x" + size + "bb") : "";
}

// Find the album a hand-picked song lives on, so a seed record can be dug into.
// Returns extra fields to merge into the seed, or {} if the store doesn't carry it.
export async function findSeed(seed) {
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
        genre: match.primaryGenreName,
        album: match.collectionName.replace(/ - (Single|EP)$/, ""),
        hiCover: bigArt(match.artworkUrl100),
    };
}

// Every song on an album, in order, each with a 30-second previewUrl
export async function getTracks(albumId) {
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

// Songs that sound like the ones you've kept: other songs by your saved artists
// (search results by artist name also pull in their features and collaborators).
// `seeds` are saved records; `skip(record)` says which results to leave out.
// Each record is one song, keyed by its album like the hand-picked ones.
export async function findMore(seeds, count, skip) {
    const picks = seeds.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    const lists = await Promise.all(picks.map((seed) =>
        itunes("/search", { term: seed.artist, entity: "song", limit: 50 })
            .then((songs) => songs.sort(() => Math.random() - 0.5))
            .catch(() => [])
    ));

    // Take turns between seeds so one artist doesn't fill the whole batch
    const found = [];
    const seen = new Set();
    for (let round = 0; found.length < count && lists.some((l) => l.length); round++) {
        for (const list of lists) {
            while (list.length && found.length < count) {
                const s = list.shift();
                if (!s.collectionId || seen.has(s.collectionId)) continue;
                const record = {
                    id: s.collectionId,
                    title: s.trackName,
                    artist: s.artistName,
                    year: new Date(s.releaseDate).getFullYear(),
                    genre: s.primaryGenreName,
                    album: s.collectionName.replace(/ - (Single|EP)$/, ""),
                    cover: bigArt(s.artworkUrl100),
                };
                if (skip(record)) continue;
                seen.add(s.collectionId);
                found.push(record);
                break; // one per seed per round
            }
        }
    }
    return found;
}
