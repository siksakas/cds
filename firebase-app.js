// The one Firebase app, shared by share.js (share links) and account.js (Google sign-in).
// Until firebase-config.js is filled in, `configured` is false and app and db are null.

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export const configured = !Object.values(firebaseConfig).includes("PASTE_HERE");
export const app = configured ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app) : null;
