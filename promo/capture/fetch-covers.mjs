// Fetches a set of real albums (title, artist, 600px cover) from the iTunes Search API, the
// same source the app's record store uses, and saves them locally so captures are repeatable.
import fs from "node:fs";
const ARTISTS = ["Tatsuro Yamashita", "Mariya Takeuchi", "Haruomi Hosono", "Men I Trust", "Clairo",
  "Faye Webster", "Khruangbin", "Mac DeMarco", "Laufey", "Phoenix", "Toro y Moi", "Hiroshi Sato",
  "Anri", "Cornelius", "Beabadoobee", "Still Woozy", "Rex Orange County", "Joji", "Yellow Magic Orchestra",
  "Kirinji", "Homeshake", "Tame Impala", "Japanese Breakfast", "Mild High Club", "Hitsujibungaku",
  "Fishmans", "Wednesday Campanella", "Kings of Convenience", "Vulfpeck", "Sade"];
const out = [];
for (const artist of ARTISTS) {
  const url = "https://itunes.apple.com/search?country=US&entity=album&limit=3&term=" + encodeURIComponent(artist);
  const res = await fetch(url);
  const data = await res.json();
  const album = data.results.find((a) => a.artistName.toLowerCase().includes(artist.toLowerCase().split(" ")[0]) && a.trackCount > 3) || data.results[0];
  if (!album) continue;
  const file = "covers/" + album.collectionId + ".jpg";
  const img = await fetch(album.artworkUrl100.replace("100x100bb", "600x600bb"));
  fs.writeFileSync("cache/" + file, Buffer.from(await img.arrayBuffer()));
  out.push({ title: album.collectionName.replace(/ - (EP|Single)$/, ""), artist: album.artistName, year: Number(album.releaseDate.slice(0, 4)), cover: "__cache/" + file });
  console.log(artist, "->", album.collectionName);
}
fs.writeFileSync("cache/albums.json", JSON.stringify(out, null, 1));
