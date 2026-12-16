# cd shelf — "Build" promo (no text): design spec

Mode: autonomous free creation (video-shotcraft pipeline). 1920×1080, 30 fps, 1130 frames (37.7 s).
Composition `BuildPromo` (src/build). Captured by `TAKES=takes-build.js node capture/capture.mjs <take>`.

## Product brief
- **What it is:** a web app where your CDs live on a 3D shelf you arrange and build yourself:
  four frames (wall shelf, bookcase with dividers, mesh rack, steel rack), seven woods, four pile
  styles (upright, leaning, stacked, and the new wire racks), and things beside the CDs
  (Discman, magazines and magazine piles, digital cameras, Polaroids).
- **Audience:** people who collect physical music; visitors and social feeds (plays muted or loud).
- **Core idea to land:** you build your own shelf, and it can look however you like.
- **User's brief (hard constraints):** no text at all, just content: a cool shelf being built,
  then different shelf variations.

## Requirement → execution decisions
| Requirement | Decision |
|---|---|
| No text | No captions, labels, wordmark or end card. Story told by the picture and the sound only. This deliberately overrides pipeline C1 ("narrate wordless shots") and R1 (wordmark hold): there is no wordmark. The end holds on the finished hero shelf instead, then washes to white. |
| "Making a cool shelf" | The steel rack is literally assembled in the real app scene: posts, braces, rails, then planks, then racks and CDs, then things. Every piece is the app's own mesh, moved in the capture harness (in memory only; the app's files are untouched). |
| Shelf variations | Two different grammars, each used once (P4): **in-place morph** (same shelf, the frame and wood swap on the beat while the camera keeps orbiting) and **jump cuts** between six different full shelves along one continuous orbit. |
| New wire racks | Featured three times: they land during the build, get their own close-up (side mesh, a case lifting out), and a pile turns into a rack at the end of the pile-style morph. |
| Real product | All picture is the app's own three.js scene recorded frame by frame in headless Chrome (existing rig). |
| Data | The app's 7 hand-picked albums + 30 cached iTunes albums (public catalogue art), magazine covers from `imgs/`. No personal data. |
| Audio | House Vibez (Mixkit Stock Music Free License, already in the project, 122 BPM grid measured before) + Freesound CC0 SFX already in the project. Two renders: with and without music. |

## Visual direction (from the app)
White room, the shelf is the only colour (app's `.home`). No overlays, glows or added colour.
Motion tokens: "precise but friendly" (亲和友好 preset nudged calmer): gravity drops with a tiny
settle (the app's own drop), swift-out glides (bezier .4,0,.2,1) for restyles, symmetric in-out
camera, no shake (Q3). Camera: 3/4 view from the front-right like the app's own default, fov 26.

## Shot map (feature → motion grammar)
| Feature | Shot | Grammar |
|---|---|---|
| Building a shelf (frame, planks) | S1 | Assembly: parts drop into place, accelerating deal rhythm (R2), ends with a pull-back and a still hold |
| Filling it (CDs, racks, things) | S1 | CDs cascade in, faster and faster; things drop last |
| Wire racks | S2 | Object close-up: low side angle, slow orbit, one case lifts (Q7 adapted: light room kept for brand consistency) |
| Pile styles | S3 | One pile restyles in place on the beat: upright → leaning → stacked → racked |
| Frames & woods | S4 | In-place morph, continuous orbit, swap every 2 beats |
| Whole-shelf variety | S5 | Jump cuts on the music drop, one continuous orbit |
| Close | S6 | Hero shelf keeps turning, hold, wash to white |

No shot card from the library is used: every shot is the product's own live 3D scene (custom
real-scene takes, same as the previous promo); there is no text or 2D UI to animate.

## Storyboard (beats of 122 BPM; beatF(128) = f803 is the music drop)
| # | Frames | Shot | Key motion |
|---|---|---|---|
| S1 | 0–419 (b74–102) | Build: steel rack, walnut | 4 posts drop (b74–75.5) → braces+feet (b76) → rails, bottom shelf first (b77–79) → 9 planks, accelerating (b80–84) → 3 wire racks (b85.5–86.5) → 37 CDs cascade, top to bottom, accelerating (b87–91.5) → Discman, Polaroid, magazine, magazine pile, camera (b92.5–94.5) → pull back, hold ≥1 s |
| S2 | 419–508 (b102–108) | Rack close-up | Low side angle on the top-left rack, orbit round its end (side mesh), one case lifts at b104 |
| S3 | 508–626 (b108–116) | Pile morph | Middle-shelf pile: upright → leaning (b110) → stacked (b112) → racked (b114, the rack drops in) |
| S4 | 626–803 (b116–128) | Frame morph | Full shelf, slow orbit: steel rack walnut → bookcase oak (b118) → mesh rack (b120) → wall shelf cherry (b122) → bookcase white (b124) → steel rack pine (b126) |
| S5 | 803–980 (b128–140) | Jump cuts ×6 | All-racks mesh rack → walnut bookcase → minimal white wall shelf → oak bookcase → dense cherry wall shelf → hero (steel rack walnut, racks) ; one continuous orbit |
| S6 | 980–1130 | Hero end | The hero keeps turning, holds ~2 s, washes to white over the last ~1.3 s |

## Sound
Music sits low under the build's small sounds and opens up on the drop (b128). SFX pinned to
actions in src/build/sound.ts: metal posts/rails (low thumps), plank drops (wood), rack landings,
case landings alternating two samples with falling volume, thing landings, a whoosh on the pull
back, a thump on the drop.
