// Signing in with Google. While you're signed in, your shelves (all of them, from shelves.js)
// are saved to your account (Firestore: users/<your id>), so they're the same on every
// computer you sign in on.
//
// Each save gets a random `rev`, and this browser remembers the last one it saw (dig_cloud_rev).
// When you open the page signed in:
//   - same rev as last time: nothing changed elsewhere, so this browser's shelf is saved up
//   - a different rev: you changed it on another computer, so that shelf is loaded here
//   - first time on this browser, with a shelf of its own: you're asked which one to keep

import {
    getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { app, db, configured } from "./firebase-app.js";

const accountButton = document.getElementById("account");
const accountLabel = accountButton.querySelector(".label");
const editUsernameButton = document.getElementById("edit-username"); // greyed out until you sign in
const SAVE_DELAY = 1500; // ms to wait after a change before saving, so a drag is one save

let user = null;
let syncing = false; // true once the shelf here and the one in your account agree
let lastSent = null; // the shelf (as JSON) your account has now
let saveTimer = null;

function myShelf() {
    return doc(db, "users", user.uid);
}

async function save() {
    if (!user || !syncing) return;
    const shelf = JSON.stringify(allShelvesData());
    if (shelf === lastSent) return;
    const rev = crypto.randomUUID();
    await setDoc(myShelf(), { shelf: shelf, rev: rev, updatedAt: serverTimestamp() });
    lastSent = shelf;
    localStorage.setItem("dig_cloud_rev", rev);
}

// shelf.js calls this every time the shelf is saved
window.onShelfSaved = function () {
    if (!syncing) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
        save().catch(console.error);
    }, SAVE_DELAY);
};

function shelvesHereAreEmpty() {
    return allShelvesData().list.every(function (shelf) {
        return shelf.owned.length === 0 && (!shelf.layout || !shelf.layout.things || shelf.layout.things.length === 0);
    });
}

// Load what your account has. Older saves hold just one shelf (shelf.js's shelfData()).
function loadFromAccount(saved, question) {
    if (saved.app === "dig-shelves") return loadAllShelvesData(saved, question);
    return loadShelfData(saved, question);
}

async function startSyncing() {
    const found = await getDoc(myShelf());
    const seen = localStorage.getItem("dig_cloud_rev");
    if (found.exists()) {
        const cloud = found.data();
        const here = JSON.stringify(allShelvesData());
        if (cloud.rev !== seen && cloud.shelf !== here) {
            const ask = !seen && !shelvesHereAreEmpty()
                ? "Your account already has shelves. Load them?\n\n(Cancel keeps the shelves on this computer and saves them to your account instead.)"
                : null;
            localStorage.setItem("dig_cloud_rev", cloud.rev);
            if (loadFromAccount(JSON.parse(cloud.shelf), ask)) return; // the page reloads with them
        } else {
            localStorage.setItem("dig_cloud_rev", cloud.rev);
            lastSent = cloud.shelf;
        }
    }
    syncing = true;
    await save();
}

function showAccount() {
    accountLabel.textContent = user
        ? "Sign out (" + (user.displayName || user.email || "you").split(" ")[0] + ")"
        : "Sign in with Google";
    editUsernameButton.disabled = !user;
    editUsernameButton.title = user ? "" : "Sign in to edit your username";
}

async function signInOrOut() {
    accountButton.disabled = true;
    try {
        if (user) {
            await save(); // anything not saved yet
            await signOut(getAuth(app));
        } else {
            await signInWithPopup(getAuth(app), new GoogleAuthProvider());
        }
    } catch (e) {
        if (e.code === "auth/popup-blocked") {
            // No popups here: go to Google's sign-in page instead, and come back signed in
            await signInWithRedirect(getAuth(app), new GoogleAuthProvider());
        } else if (e.code === "auth/unauthorized-domain") {
            alert("Sign-in isn't allowed on " + location.hostname + " yet: add it in the Firebase console, under Authentication > Settings > Authorized domains.");
        } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
            console.error(e);
            alert("Couldn't sign in (" + (e.code || e.message) + ").");
        }
    } finally {
        accountButton.disabled = false;
    }
}

if (configured) {
    accountButton.hidden = false;
    accountButton.addEventListener("click", signInOrOut);
    onAuthStateChanged(getAuth(app), function (signedIn) {
        user = signedIn;
        syncing = false;
        lastSent = null;
        showAccount();
        if (user) {
            startSyncing().catch(console.error);
        } else {
            localStorage.removeItem("dig_cloud_rev"); // the shelf here stays, but isn't linked any more
        }
    });
}
