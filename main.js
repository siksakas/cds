// Entry point: index.html loads only this file, and each module imports what it needs.
//   data.js    - the hand-picked records
//   api.js     - talking to the iTunes Search API
//   store.js   - your basket and shelf, saved in localStorage
//   dig.js     - the crate you dig through (store page)
//   shelf.js   - checking out and your shelf at home
//   shelf3d.js - the 3D shelf, drawn with three.js
import "./dig.js";
import "./shelf.js";
import "./shelf3d.js";
