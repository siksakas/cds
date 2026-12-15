// Sound for UserPromo. Each cue is pinned to the action it belongs to, as an offset from SESSION or
// SHOTS. Files: public/audio/sfx (Freesound, all CC0; see FREESOUND-CREDITS.md) and the music bed
// (Mixkit Stock Music Free License), the same bed as ShelfPromo.
import { interpolate } from 'remotion';
import { BGM_OFFSET_S, SESSION, SHOTS, TOTAL, VARIANT_CUTS } from './timeline';

export type Cue = { at: number; src: string; volume: number; duration?: number; trimBefore?: number; note: string };

const CLICK_A = 'audio/sfx/fs-678248.mp3';  // a mouse button: sound from 0.38 s, peak 0.485 s
const CLICK_B = 'audio/sfx/fs-213004.mp3';  // a mouse button: sound from 1.04 s, peak 1.055 s
const TYPING = 'audio/sfx/fs-447909.mp3';   // laptop keyboard typing, continuous
const PEN = 'audio/sfx/fs-321487.mp3';      // plastic pen dropped on wood: a case landing
const CASE = 'audio/sfx/fs-459503.mp3';     // CD case, short and bright: a case landing
const SLIDE = 'audio/sfx/fs-79389.mp3';     // plastic box slid across a surface
const WHOOSH = 'audio/sfx/fs-701104.mp3';   // light air whoosh
const THUMP = 'audio/sfx/fs-336494.mp3';    // soft low thump

// Each file's own loudest moment, in frames from its start (from the download analysis)
const PEAK_F: Record<string, number> = {
    [CLICK_A]: 14.55, [CLICK_B]: 31.65, [TYPING]: 0, [PEN]: 2.6, [CASE]: 0.2, [WHOOSH]: 15.2, [THUMP]: 5.6, [SLIDE]: 56.6,
};
// The rendered mp4's audio arrives a little late (AAC priming), measured on this pipeline (DESIGN.md)
const OUTPUT_AUDIO_OFFSET_F = 1.28;
export const sfxFrom = (at: number, src: string, trimBefore = 0) =>
    Math.max(0, Math.round(at - Math.max(0, (PEAK_F[src] ?? 0) - trimBefore) - OUTPUT_AUDIO_OFFSET_F));

// A click is heard when the button goes down. The two samples take turns, trimmed to just before
// their click, so there's no silence to wait through.
const click = (at: number, n: number, volume = 0.5): Cue => (n % 2
    ? { at, src: CLICK_B, trimBefore: 29, duration: 8, volume: volume * 1.6, note: 'click' }
    : { at, src: CLICK_A, trimBefore: 11, duration: 8, volume: volume * 0.6, note: 'click' });

const S = SESSION;
// A bought case starts to fall 650 ms after the click lets go (3 frames after it presses), the
// next 160 ms later, and settles about 12 frames after it starts (shelf3d.js DROP_WAIT, DROP_EACH)
const LANDS = [0, 1, 2, 3, 4, 5].map((i) => S.checkout + 3 + 19.5 + i * 4.8 + 12);
const clicks = [S.storeClick, S.searchClick, ...S.buys, S.checkout, S.editClick, S.pick1, S.pick1Shift, S.leaning, S.pick2, S.pick2Shift, S.stacked];

export const SFX: Cue[] = [
    ...clicks.map((at, n) => ({ ...click(at, n), note: `click ${n + 1}` })),
    { at: S.typeFrom, src: TYPING, trimBefore: 20, duration: S.typeChars * 4 + 2, volume: 0.32, note: 'typing "city pop"' },
    { ...click(S.enter, 1, 0.4), note: "Return" },
    // the six cases land, quick and getting quieter
    ...LANDS.map((at, i) => ({ at, src: i % 2 ? CASE : PEN, volume: [0.8, 0.55, 0.7, 0.48, 0.6, 0.42][i], duration: 6, note: `case ${i + 1} lands` })),
    // the app restyles a pile in one frame (3 after the click): the sound lands on that frame
    { at: S.leaning + 3, src: CASE, volume: 0.5, duration: 6, note: 'pile splits off and leans' },
    { at: S.leaning + 8, src: SLIDE, trimBefore: 48, duration: 14, volume: 0.35, note: 'leaning pile settles' },
    { at: S.stacked + 3, src: PEN, volume: 0.6, duration: 6, note: 'pile tips over flat' },
    { at: S.stacked + 9, src: SLIDE, trimBefore: 46, duration: 14, volume: 0.4, note: 'flat pile slides into place' },
    // later: along the rack
    { at: SHOTS.pan.from + 16, src: WHOOSH, volume: 0.2, note: 'slide along begins' },
    // the drop: the first jump cut
    { at: VARIANT_CUTS[0].from, src: THUMP, volume: 1.5, note: 'first jump cut, on the music drop' },
    { at: VARIANT_CUTS[0].from - 2, src: WHOOSH, volume: 0.32, note: 'into the drop' },
    { at: SHOTS.end.from + 40, src: THUMP, volume: 1.1, note: 'the name lands' },
];

export const BGM_SRC = 'audio/bgm-house-vibez.mp3';
export const BGM_TRIM = Math.round(BGM_OFFSET_S * 30);
// Low under the clicks and typing, opens up into the drop, fades at the end
export const bgmVolume = (f: number) =>
    interpolate(f, [0, 40, SHOTS.pan.from, VARIANT_CUTS[0].from, TOTAL - 50, TOTAL - 4], [0, 0.26, 0.32, 0.62, 0.62, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
