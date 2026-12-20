// The hand-picked albums from api.js, oldest first. Keep the local covers available
// immediately, even when the lookup for sharper art and track lists is slow or offline.
const albumPicks = cds.slice().sort((a, b) => a.year - b.year);
let lookingUpPicks = false;

function suggestedAlbums() {
    if (!lookingUpPicks) {
        lookingUpPicks = true;
        for (const record of albumPicks) {
            findAlbum(record).then(function (album) {
                if (album) Object.assign(record, album);
            }).catch(function (error) {
                console.warn("Couldn't find " + record.title + " on iTunes", error);
            });
        }
    }
    return albumPicks;
}
