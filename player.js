// Start an album from its case or the Discman. Previews play in order and continue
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
let playRequest = 0;   // ignore late results, even if the same CD was picked again
let discRecord = null; // on the spindle once playback starts (shelf3d.js)
let discElapsed = 0;   // elapsed seconds from earlier tracks on this CD
let playingOnDiscman = false;

// The 3D back card usually has the track list already. Share its request with
// the player, but let a click retry a failed request.
const tracklists = new Map();
function albumTracks(id) {
    if (!tracklists.has(id)) {
        tracklists.set(id, getTracks(id).catch(error => {
            tracklists.delete(id);
            throw error;
        }));
    }
    return tracklists.get(id);
}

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

async function playRecord(record, fromDiscman = false) {
    // The case's preview button toggles. Loading a CD in the Discman starts it.
    if (!fromDiscman && nowPlaying === record) {
        stopPlayer();
        return;
    }

    const request = ++playRequest;
    audio.pause();
    playingOnDiscman = fromDiscman;
    discRecord = null;
    discElapsed = 0;
    nowPlaying = record;
    playlist = [];
    showRecord(record);
    playerSong.textContent = "Loading…";
    updatePreview();

    try {
        // A CD with an album ID can play straight from the cached track list.
        if (!fromDiscman || !record.id) await lookUp(record);
        if (request !== playRequest) return;
        showRecord(record); // now with its genre
        const tracks = record.id ? await albumTracks(record.id) : [];
        if (request !== playRequest) return;
        playlist = tracks.filter(function (t) {
            return t.preview;
        });
    } catch (error) {
        if (request !== playRequest) return;
        console.warn("Couldn't get the songs for " + record.title, error);
        playbackFailed("Couldn’t load previews");
        return;
    }

    if (playlist.length === 0) {
        playbackFailed("No previews for this album");
        return;
    }
    // A hand-picked song can be partway through an album. Allow spacing
    // and punctuation differences such as "4:00A.M." and "4:00 A.M.".
    let first = 0;
    if (fromDiscman) {
        const title = new Intl.Collator(undefined, { sensitivity: "accent", ignorePunctuation: true });
        const match = playlist.findIndex(t => title.compare(t.title, record.title) === 0);
        if (match >= 0) first = match;
    }
    playTrack(first);
}

function playbackFailed(message) {
    const record = nowPlaying;
    stopPlayer();
    if (previewRecord === record) {
        previewSong.textContent = message;
    } else {
        // Direct playback has no case window to show the error in.
        showRecord(record);
        playerSong.textContent = message;
    }
}

function playTrack(n) {
    const request = playRequest;
    trackNumber = n;
    audio.src = playlist[n].preview;
    audio.play().catch(function (error) {
        if (request !== playRequest || trackNumber !== n) return;
        console.warn(error);
        playbackFailed("Couldn’t play this preview");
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
audio.addEventListener("playing", function () {
    if (playlist.length && !audio.paused) discRecord = nowPlaying;
});
audio.addEventListener("error", function () {
    if (playlist.length && audio.error) playbackFailed("Couldn’t play this preview");
});

// When a song ends, the next one starts. After the last, the card goes away.
audio.addEventListener("ended", function () {
    if (!audio.ended || !playlist.length) return;
    discElapsed += audio.currentTime;
    if (trackNumber < playlist.length - 1) playTrack(trackNumber + 1);
    else stopPlayer();
});

// Stop the music and slide the card back down (shelf.js calls this when you leave the shelf)
function stopPlayer() {
    playRequest++;
    playingOnDiscman = false;
    discRecord = null;
    discElapsed = 0;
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
