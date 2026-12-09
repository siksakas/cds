// Share links: "Share link" saves your shelf to Firebase (Firestore) and copies a link to it.
// Opening a link (index.html?shelf=<id>) shows that shelf in place of yours (shelves.js's
// visitShelf), with buttons to add it to your shelves or go back to yours.
// shelf.js does the saving and loading of the shelf itself (shelfData, loadShelfData).
//
// Each shared shelf is one document in the "shelves" collection: { shelf: "<the shelf as JSON>",
// createdAt }. It's kept as JSON text because Firestore can't store lists inside lists.
// Shared shelves can't be changed or deleted afterwards (firestore.rules): sharing again
// makes a new link.

import {
    collection, addDoc, doc, getDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { configured, db } from "./firebase-app.js";

const shareButton = document.getElementById("share-shelf");
const statusEl = document.getElementById("share-status");

function say(text) {
    statusEl.textContent = text;
}

async function shareShelf() {
    shareButton.disabled = true;
    say("Saving…");
    try {
        // Firestore keeps retrying when it can't reach the database, so give up after a while
        const saved = await Promise.race([
            addDoc(collection(db, "shelves"), {
                shelf: JSON.stringify(shelfData()),
                createdAt: serverTimestamp(),
            }),
            new Promise(function (resolve, reject) {
                setTimeout(function () {
                    reject(new Error("Timed out saving the shelf"));
                }, 15000);
            }),
        ]);
        const link = location.origin + location.pathname + "?shelf=" + saved.id;
        try {
            await navigator.clipboard.writeText(link);
            say("Link copied: " + link);
        } catch (e) {
            say("Your link: " + link);
        }
    } catch (e) {
        console.error(e);
        say("Couldn't share the shelf. Try again in a moment.");
    } finally {
        shareButton.disabled = false;
    }
}

async function openSharedShelf(id) {
    try {
        const found = await getDoc(doc(db, "shelves", id));
        const shared = found.exists() ? JSON.parse(found.data().shelf) : null;
        if (isShelf(shared)) visitShelf(shared);
        else sharedShelfMissing("This link doesn't lead to a shelf. It may have been mistyped.");
    } catch (e) {
        console.error(e);
        sharedShelfMissing("Couldn't load the shelf. Try again in a moment.");
    }
}

if (configured) {
    shareButton.addEventListener("click", shareShelf);
    const id = new URLSearchParams(location.search).get("shelf");
    if (id) openSharedShelf(id);
} else {
    shareButton.disabled = true;
    shareButton.title = "Add your Firebase config to firebase-config.js";
    if (new URLSearchParams(location.search).get("shelf")) sharedShelfMissing("Shared shelves aren't set up on this site.");
}
