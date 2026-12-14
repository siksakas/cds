# cd shelf — promo video: design spec

Mode: autonomous free creation (video-shotcraft pipeline). 1920×1080, 30 fps, 1075 frames (35.8 s).

## Product brief
- **What it is:** a web app where you buy CDs in a record store and they appear on your own 3D shelf
  (three.js). Cases stand upright, lean, or lie stacked; magazines, a Discman, cameras, Polaroids
  and books sit beside them. The shelf can be a wall shelf, a bookcase with dividers, a mesh rack or
  a steel rack, in seven woods.
- **Audience:** people who collect physical music and like arranging it; the app's own visitors.
- **Core idea to land:** your CDs on a shelf you arrange and build yourself.
- **Must show (user's own brief):** six CDs coming on screen; the stack splitting; one pile leaning,
  one stacked; at the end a pan across the shelf, then jump cuts between full-shelf variations while
  the shelf turns smoothly.

## Requirement → execution decisions
| Requirement | Decision |
|---|---|
| Real product, not a mock | Every shot is the app's own three.js scene, recorded frame by frame in headless Chrome (`capture/`). The app's files are served untouched; only in memory, `shelf3d.js` gets a hook so the camera and clock can be scripted. |
| Six CDs come on screen | They fall onto an empty wall shelf one after another, faster and faster (dealing rhythm, R2). |
| Split / lean / stack | The app's own `layout` changes (the same data the edit menu changes), redrawn by `drawShelf3d`; a tween glides each case from its old pose to the new one (a little arc when it lies down). |
| Pan, then jump cuts while turning | One take per variant along the **same orbit path**; the edit cuts between takes at the same orbit frame, so the turn never jumps. Cuts every two beats. |
| Data | Records: the app's 7 hand-picked albums (local covers) + 30 albums from the iTunes Search API (the store's own source), cached locally. Magazine covers from `imgs/`. No personal data; the Polaroid shows an album cover, captioned "home". |
| Audio | Music bed + Freesound CC0 effects; two renders: with music and without. |

## Visual direction (from the app)
- White room, warm near-black ink `#1d1c1a`, secondary `#55534e` (style.css `.home`, `.home-info p`).
- Headings: `-apple-system, "Helvetica Neue"` 700 with tight tracking (the app's `h2`). Notes:
  `ui-monospace` (the app's side panel). No added effects, glows or color: the shelf is the color.
- Motion tokens: calm, "precise but friendly" — ease-out quint for words, symmetric in-out for
  the camera, gravity + tiny settle for drops. No handheld shake (Q3). The view is shifted right in
  wide shots with the same view-offset trick the app uses for its text panel, leaving the top-left for words.

## Shot cards used
| Where | Card · style | Source read |
|---|---|---|
| Titles + notes, variant labels, end name | `blur-slide` · blur-slide | demos/typography/blur-slide/BlurSlide.tsx |
| "Your CDs, [pill]" in the opening | `pill-slot-cycle` · pill-slot-cycle | demos/typography/pill-slot-cycle/PillSlotCycle.tsx |
| 3D takes, orbit jump cuts | custom (real app scene) | — |

Deliberate departures: pill beats follow the shelf's actions (~65 frames apart, recipe says 21)
because each pill names the action on screen; pills carry little pile icons instead of the demo's.
The stem stays pinned and the finale keeps the single back(1.4) overshoot.

## Storyboard (frames are absolute; shot edges on beats of the music)
| # | Frames | Shot | Key motion |
|---|---|---|---|
| S1 | 0–445 | Wall shelf (birch), low 3/4 close-up, slow push | 6 CDs drop (f10–58) → split (95) → right pile leans (160) → left lies flat (225) → "Your CDs, however you like." → magazine, Discman, camera, Polaroid, magazine pile drop in (300–355) while the camera pulls back to the whole shelf. Caption "Room for the rest." |
| S2 | 445–563 | Close on the leaning pile, slow orbit | One case lifts as if pointed at. "Point at one to lift it." |
| S3 | 563–770 | Steel rack (pine), 3 shelves, 37 CDs | Truck along the middle shelf left→right, then pull back to all of it. "All of it, on one shelf." |
| S4 | 770–947 | Six jump cuts, two beats each, on the music drop | Bookcase walnut → mesh rack → wall shelf cherry → bookcase oak → steel rack walnut → wall shelf ebony; one continuous orbit. "Pick a frame, pick a wood." + label per cut. |
| S5 | 947–1075 | White wall shelf, orbit continues | Washes to white; "cd shelf" / "your CDs, on a shelf you build", held ~2 s. |

## Sound
- Music: "House Vibez" (Lily J, Mixkit Stock Music Free License). Measured 122.00 BPM, first beat
  0.048 s; starts 37.33 s in, so the drop after its breakdown lands on the first jump cut (f770).
  Low under the opening's small sounds, opens up into the drop, fades out at the end.
- Effects (Freesound, all CC0, `public/audio/sfx/FREESOUND-CREDITS.md`): each pinned to its action in
  `src/sound.ts` (case landings alternate two samples and get quieter; slides on split/lean/stack;
  magazine, plate and book drops for the things; light whooshes on the two big camera moves; a soft
  low thump on the drop and on the name).
- Sync: `from = action frame − file peak − 1.28 f output offset`. Measured by cross-correlation on the
  render (Remotion 4.0.484, AAC 48 kHz mp4): residuals −0.13 f and +0.29 f.
- Effects were chosen from Freesound metadata and measurements, re-pinned after the independent review; they have not been listened to by a person yet.

## Rebuild
```
npm install
node capture/fetch-covers.mjs          # once: album covers into capture/cache
for t in open lift pan var0 var1 var2 var3 var4 var5 var6; do node capture/capture.mjs $t; done
npx remotion render src/index.ts ShelfPromo out/promo.mp4
npx remotion render src/index.ts ShelfPromo out/promo-nobgm.mp4 --props=props-nobgm.json
```
