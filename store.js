// Your records: what's in your basket, and what you've already checked out and
// taken home to your shelf. Both survive a reload.
//
// These arrays are shared by every module that imports them, so they're always
// changed in place (push / splice) rather than replaced with a new array.

export const saved = JSON.parse(localStorage.getItem("dig_saved") || "[]");
export const owned = JSON.parse(localStorage.getItem("dig_owned") || "[]");

// Write both lists back to localStorage (an empty list is removed instead)
export function persist() {
    for (const [key, list] of [["dig_saved", saved], ["dig_owned", owned]]) {
        if (list.length) localStorage.setItem(key, JSON.stringify(list));
        else localStorage.removeItem(key);
    }
}

// Hand-picked records only get their iTunes id once the store answers,
// so fall back to title and artist when either side doesn't have one yet
export function sameRecord(a, b) {
    if (a.id && b.id) return a.id === b.id;
    return a.title === b.title && a.artist === b.artist;
}

// In the basket or already on your shelf: either way it's yours, so crates leave it out
export function isSaved(record) {
    return saved.some((s) => sameRecord(s, record)) || owned.some((o) => sameRecord(o, record));
}
