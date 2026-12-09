// The record player: click a CD on your shelf (when you're not editing) to hear its album.
// iTunes gives a 30-second preview of each song (api.js). They play in order, one after another.
// A card in the bottom left shows the cover, title, artist, year, genre and the song playing.
//
//   Click a CD              -> the card slides up and its album starts from the first song
//   Click the same CD again -> the music stops and the card slides back down
//   Click another CD        -> switch to that album
//   Click the card or its X -> the music stops and the card slides back down

const playerEl = document.getElementById("player");
const playerCover = document.getElementById("player-cover");
const playerTitle = document.getElementById("player-title");
const playerArtist = document.getElementById("player-artist");
const playerMeta = document.getElementById("player-meta");
const playerSong = document.getElementById("player-song");

const audio = new Audio();
audio.volume = 0.7;

let nowPlaying = null; // the record that's playing
let playlist = [];     // its songs that have a preview: [{ title, preview }, ...]
let trackNumber = 0;   // which one of those is playing

// The record's album id and genre. The hand-picked records may not have looked theirs up yet.
async function lookUp(record) {
    if (record.id && record.genre) return;
    const album = await findAlbum(record);
    if (!album) return;
    record.id = record.id || album.id;
    record.genre = record.genre || album.genre;
}

// Called by shelf3d.js (and the hidden shelf buttons) when you click a CD
async function playRecord(record) {
    // The same record again: stop, and put the card away
    if (nowPlaying && sameRecord(nowPlaying, record)) {
        stopPlayer();
        return;
    }

    audio.pause();
    nowPlaying = record;
    playlist = [];
    showRecord(record);
    playerSong.textContent = "Loading…";

    try {
        await lookUp(record);
        if (nowPlaying !== record) return; // you clicked another CD while this one loaded
        showRecord(record); // now with its genre
        const tracks = record.id ? await getTracks(record.id) : [];
        if (nowPlaying !== record) return;
        playlist = tracks.filter(function (t) {
            return t.preview;
        });
    } catch (error) {
        console.warn("Couldn't get the songs for " + record.title, error);
        if (nowPlaying !== record) return;
    }

    if (playlist.length === 0) {
        playerSong.textContent = "No previews for this album";
        return;
    }
    playTrack(0);
}

function playTrack(n) {
    trackNumber = n;
    audio.src = playlist[n].preview;
    audio.play().catch(function (error) {
        console.warn(error);
    });
    showSong();
}

// The card: cover, title, artist, then "2021 · K-Pop"
function showRecord(record) {
    playerEl.classList.add("open");
    playerEl.inert = false;
    playerCover.src = record.cover;
    playerTitle.textContent = record.title;
    playerArtist.textContent = record.artist;
    playerMeta.textContent = [record.year, record.genre].filter(Boolean).join(" · ");
}

// The song playing, and whether it's paused
function showSong() {
    if (!playlist.length) return;
    const song = (trackNumber + 1) + ". " + playlist[trackNumber].title;
    playerSong.textContent = (audio.paused ? "Paused · " : "♪ ") + song;
    playerEl.classList.toggle("paused", audio.paused);
}

audio.addEventListener("play", showSong);
audio.addEventListener("pause", showSong);

// When a song ends, the next one starts. After the last, the card goes away.
audio.addEventListener("ended", function () {
    if (trackNumber < playlist.length - 1) playTrack(trackNumber + 1);
    else stopPlayer();
});

// Stop the music and slide the card back down (shelf.js calls this when you leave the shelf)
function stopPlayer() {
    audio.pause();
    audio.removeAttribute("src");
    nowPlaying = null;
    playlist = [];
    playerEl.classList.remove("open");
    playerEl.inert = true; // screen readers skip it while it's down
}

// The X in the card's corner stops the music, and so does a click anywhere on the card
playerEl.addEventListener("click", stopPlayer);
