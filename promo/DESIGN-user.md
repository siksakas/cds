# cd shelf — screen-recording promo (UserPromo): design spec

Mode: autonomous free creation (video-shotcraft pipeline), same brief as `DESIGN.md`, told as
someone using the app. 1920×1080, 30 fps, 1265 frames (42.2 s). Composition `UserPromo`
(`src/user/`), next to the original `ShelfPromo`.

## Brief → execution
| Requirement | Decision |
|---|---|
| "Like a user using it" | The real app with its UI showing, driven by real mouse and keyboard input (Playwright) in a 1680×1050 browser window, recorded one frame at a time at 2× (`capture/user.mjs`). Shown in a plain browser window with the live address, a pointer, click rings, and a camera that zooms in on what's happening (the screen-recorder look). |
| Six CDs come on screen | Search "city pop" in the record store (a saved copy of a real iTunes search), click six albums into the basket (faster and faster), Check out: the app's own drop animation lands them on the shelf. |
| Split / lean / stack | In edit mode: click the 4th CD, shift-click the 6th, **Leaning**; click the 1st, shift-click the 3rd, **Stacked**: the app's own buttons and restyle animation. |
| Pan, then jump cuts while turning | Later, the full shelf (steel rack): zoomed in on its left end, shift-drag slides the view along to the right end. Then seven takes of the same slow drag-turn on different frames and woods; the edit cuts between them every two beats at the same take frame, so the turn never jumps. |
| Data | The six bought albums come from a real iTunes search, frozen with its covers (`capture/cache/user/`). The grown shelf adds the app's seven hand-picked records and 30 cached albums. No magazines (their covers are copyrighted), no personal data; sign-in and sharing are blocked during capture. |

## Visual direction
Everything inside the window is the app as it is. Around it: the app's frame colour
`#efeee9` → `#e4e1d9`, a light title bar with three plain dots and the real address
(`siksakas.github.io/cds`). Captions are white cards bottom centre in the app's type: bold
`-apple-system/Helvetica Neue` titles, `ui-monospace` notes, ink `#1d1c1a` / `#44423d`
(as `DESIGN.md`). Words enter with the same `blur-slide` recipe as `ShelfPromo` (src/ui.tsx).
The pointer is drawn from the recorded track (not baked into the frames), so it stays sharp at
any zoom; it hides while typing, as macOS does.

Camera: keyframed zoom (1.0–1.7) with focus on the pointer, the shelf, or a fixed point; zoom
eases between keys (bezier .45,0,.25,1), the focus glides after its target (one-pole, 0.14/frame),
and the window is kept covering the frame once it's larger than it. The window is laid out at its
zoomed size each frame (not CSS-scaled), so the 2× frames stay sharp.

## Storyboard (absolute frames; shot edges on beats)
| # | Frames | Shot | Key motion |
|---|---|---|---|
| U1 | 0–753 | The session | Empty white wall shelf → "Record store" (zoom in on the menu) → type "city pop" → six albums into the basket → Check out → six CDs drop in → Edit shelf → split off three, Leaning → three Stacked → settle. Captions per step. |
| U2 | 753–960 | Later: the full steel rack | Close on its left end, shift-dragged along to the right end. "Later: all of it, on one shelf." |
| U3 | 960–1137 | Six jump cuts, two beats each, on the music drop | Bookcase walnut → mesh rack → wall shelf cherry → bookcase oak → steel rack walnut → wall shelf ebony, one continuous drag-turn; a label per cut. |
| U4 | 1137–1265 | White wall shelf, still turning | Window steps back and washes out; "cd shelf" / "your CDs, on a shelf you build" / the address. |

## Sound
Same music bed and offset logic as `ShelfPromo` (drop on the first jump cut). New Freesound CC0
effects: two mouse clicks (alternating, trimmed to their click), keyboard typing. Reused CC0
effects for landings, slides, whoosh and thump. All cues in `src/user/sound.ts`, pinned to the
session's own frames. Effects were chosen from Freesound metadata and measurements; they have not
been listened to by a person yet.

## Rebuild
```
node capture/user.mjs u-session        # or ./capture/capture-user-all.sh for every take
npx remotion render src/index.ts UserPromo out/user-promo.mp4
npx remotion render src/index.ts UserPromo out/user-promo-nobgm.mp4 --props=props-nobgm.json
```
