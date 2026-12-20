// Start or stop an album from its case. Previews play in order and continue
// back on the shelf until the last track, or a click on the player card.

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

// Also show the playing track in the closeup while this album is being inspected.
const previewButton = document.getElementById("case-preview");
const previewSong = document.getElementById("case-song");
let previewRecord = null;

function setPreviewRecord(record) {
    previewRecord = record;
    previewButton.hidden = !record;
    updatePreview();
}

function updatePreview() {
    const playing = previewRecord && previewRecord === nowPlaying;
    previewButton.textContent = playing ? "Stop previews" : "Play previews";
    previewSong.textContent = playing ? playerSong.textContent : "";
}

previewButton.addEventListener("click", function () {
    if (previewRecord) playRecord(previewRecord);
});

async function playRecord(record) {
    // The same record again: stop, and put the card away
    if (nowPlaying === record) {
        stopPlayer();
        return;
    }

    audio.pause();
    nowPlaying = record;
    playlist = [];
    showRecord(record);
    playerSong.textContent = "Loading…";
    updatePreview();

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
        stopPlayer();
        if (previewRecord === record) previewSong.textContent = "No previews for this album";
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
    updatePreview();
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
    updatePreview();
    playerEl.classList.remove("open");
    playerEl.inert = true; // screen readers skip it while it's down
}

// The X in the card's corner stops the music, and so does a click anywhere on the card
playerEl.addEventListener("click", stopPlayer);
