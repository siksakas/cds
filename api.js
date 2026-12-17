// Talking to the iTunes Search API (https://performance-partners.apple.com/search-api).
// It's free and needs no key or login.

// Fetch an iTunes URL and return its list of results
async function askItunes(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("iTunes answered with " + response.status);
    }
    const data = await response.json();
    return data.results;
}

// Lowercase, with spaces and punctuation taken out, so "m.i.a.?" and "MIA" count as the same
function simplify(text) {
    return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Find the album one of our hand-picked songs is on.
// Returns { id, genre, cover }, or null if iTunes doesn't have it.
async function findAlbum(record) {
    const search = encodeURIComponent(record.artist + " " + record.title);
    const songs = await askItunes("https://itunes.apple.com/search?country=US&entity=song&limit=10&term=" + search);

    // Best: same title and artist. Then same artist. Then same title.
    let match = songs.find(function (song) {
        return simplify(song.trackName) === simplify(record.title)
            && simplify(song.artistName) === simplify(record.artist);
    });
    if (!match) {
        match = songs.find(function (song) {
            return simplify(song.artistName) === simplify(record.artist);
        });
    }
    if (!match) {
        match = songs.find(function (song) {
            return simplify(song.trackName) === simplify(record.title);
        });
    }
    if (!match) return null;

    return {
        id: match.collectionId,
        genre: match.primaryGenreName,
        // iTunes gives a 100px cover, but the same URL works for any size: ask for 1200px
        cover: match.artworkUrl100.replace("100x100bb", "1200x1200bb"),
    };
}

// The songs on an album, in order: [{ title, preview }, ...]
// `preview` is a link to a 30-second clip of the song.
async function getTracks(albumId) {
    const results = await askItunes("https://itunes.apple.com/lookup?country=US&entity=song&id=" + albumId);
    const songs = results.filter(function (result) {
        return result.wrapperType === "track"; // the first result is the album itself
    });
    songs.sort(function (a, b) {
        return a.trackNumber - b.trackNumber;
    });
    return songs.map(function (song) {
        return { title: song.trackName, preview: song.previewUrl };
    });
}

// Search iTunes for albums. Returns up to 24 records in the same shape as `cds` below,
// plus the album's id and genre.
async function searchAlbums(term) {
    const albums = await askItunes("https://itunes.apple.com/search?country=US&entity=album&limit=24&term=" + encodeURIComponent(term));
    return albums.map(function (album) {
        return {
            id: album.collectionId,
            title: album.collectionName,
            artist: album.artistName,
            year: Number(album.releaseDate.slice(0, 4)), // "2022-05-13T07:00:00Z" -> 2022
            genre: album.primaryGenreName,
            cover: album.artworkUrl100.replace("100x100bb", "600x600bb"),
        };
    });
}

// ---------- Video games (IGDB) ----------
// IGDB needs a Twitch login and won't answer a browser, so we ask our own
// Cloudflare Worker (worker/igdb-proxy.js), which asks IGDB for us.
// Put your Worker's address here after `npx wrangler deploy` (see worker/README.md).
const GAMES_PROXY = "https://cds-igdb.YOUR-SUBDOMAIN.workers.dev";

// Search IGDB for games. Returns up to 24 games:
// { id, title, studio, year, genre, platforms, cover }
// `cover` is a 528x748 box-art picture that can be painted in 3D straight away.
async function searchGames(term) {
    const response = await fetch(GAMES_PROXY + "/?q=" + encodeURIComponent(term));
    if (!response.ok) {
        throw new Error("Game search answered with " + response.status);
    }
    const games = await response.json();
    return games.map(function (game) {
        return Object.assign({ kind: "game" }, game);
    });
}

// hardcoded cd arr
const cds = [
    {
        title: "4:00A.M.",
        artist: "Taeko Onuki",
        year: 1978,
        cover: "imgs/4AM.jpg"
    },
    {
        title: "A Letter",
        artist: "BUMJIN",
        year: 2021,
        cover: "imgs/letter.jpeg"
    },
    {
        title: "Dive",
        artist: "ziproom",
        year: 2024,
        cover: "imgs/dive.jpeg"
    },
    {
        title: "Wishful Thinking",
        artist: "grentperez",
        year: 2022,
        cover: "imgs/wishful.jpeg"
    },
    {
        title: "Why I Love You",
        artist: "grentperez",
        year: 2025,
        cover: "imgs/love.png"
    },
    {
        title: "m.i.a.?",
        artist: "yuni",
        year: 2025,
        cover: "imgs/yuni.jpg"
    },
    {
        title: "both of us",
        artist: "bixby",
        year: 2025,
        cover: "imgs/bixby.jpg"
    },
];

