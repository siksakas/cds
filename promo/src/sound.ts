// Sound. Every cue is pinned to the picture action it belongs to, as an offset from SHOTS
// (or from the opening's own beats). Files: public/audio/sfx (Freesound, all CC0; see
// FREESOUND-CREDITS.md) and the music bed (Mixkit Stock Music Free License).
import { interpolate } from 'remotion';
import { BGM_OFFSET_S, OPEN_BEATS, SHOTS, TOTAL, VARIANT_CUTS } from './timeline';

export type Cue = { at: number; src: string; volume: number; duration?: number; trimBefore?: number; note: string };

const PEN = 'audio/sfx/fs-321487.mp3';      // plastic pen dropped on wood: a case landing
const CASE = 'audio/sfx/fs-459503.mp3';     // CD case, short and bright: a case landing
const PLATE = 'audio/sfx/fs-51738.mp3';     // plastic plate set on a wood table: heavier thing landing
const SLIDE = 'audio/sfx/fs-79389.mp3';     // plastic box slid across a surface
const MAG = 'audio/sfx/fs-444402.mp3';      // magazine hitting a surface
const BOOK = 'audio/sfx/fs-484906.mp3';     // book dropped (magazine pile)
const WHOOSH = 'audio/sfx/fs-701104.mp3';   // light air whoosh
const THUMP = 'audio/sfx/fs-336494.mp3';    // soft low thump

// Each file's own loudest moment, in frames from its start (from the download analysis)
export const PEAK_F: Record<string, number> = {
    [PEN]: 2.6, [CASE]: 0.2, [PLATE]: 7.1, [MAG]: 2, [BOOK]: 8.6, [WHOOSH]: 15.2, [THUMP]: 5.6, [SLIDE]: 56.6,
};
// The rendered mp4's audio arrives a little late (AAC priming). Measured on this pipeline: see DESIGN.md
export const OUTPUT_AUDIO_OFFSET_F = 1.28;
// A trimmed cue's peak comes `trimBefore` frames sooner
export const sfxFrom = (at: number, src: string, trimBefore = 0) =>
    Math.max(0, Math.round(at - Math.max(0, (PEAK_F[src] ?? 0) - trimBefore) - OUTPUT_AUDIO_OFFSET_F));

const O = SHOTS.open.from;
// When a dropped case touches the shelf: its fall starts at 10 + gap and lands ~11 frames later
const CASE_LANDS = [0, 12, 21, 28, 33, 37].map((g) => O + OPEN_BEATS.drop + g + 11);
const THING_LANDS = [0, 16, 28, 37, 44].map((g) => O + OPEN_BEATS.things + g + 11);

export const SFX: Cue[] = [
    // six cases landing, faster and faster: two samples taking turns, each a little quieter
    ...CASE_LANDS.map((at, i) => ({ at, src: i % 2 ? CASE : PEN, volume: [0.95, 0.6, 0.85, 0.52, 0.72, 0.45][i], duration: 6, note: `case ${i + 1} lands` })),
    // the pile splits, the right pile leans, the left lies flat: a soft slide each time
    { at: O + OPEN_BEATS.split + 8, src: SLIDE, trimBefore: 46, duration: 20, volume: 0.6, note: 'pile splits (peak mid-move)' },
    { at: O + OPEN_BEATS.lean + 7, src: SLIDE, trimBefore: 48, duration: 18, volume: 0.5, note: 'case starts to tip' },
    { at: O + OPEN_BEATS.lean + 19, src: CASE, volume: 0.4, note: 'leaning case comes to rest' },
    { at: O + OPEN_BEATS.stack + 8, src: SLIDE, trimBefore: 46, duration: 20, volume: 0.55, note: 'pile tips over' },
    ...[0, 1, 2].map((k) => ({ at: O + OPEN_BEATS.stack + 21 + k * 4.5, src: k % 2 ? PEN : CASE, volume: 0.45 - k * 0.08, duration: 6, note: `flat case ${k + 1} settles` })),
    // the rest of the shelf drops in
    { at: THING_LANDS[0], src: MAG, volume: 0.8, note: 'magazine lands' },
    { at: THING_LANDS[1], src: PLATE, volume: 0.75, note: 'Discman lands' },
    { at: THING_LANDS[2], src: PEN, volume: 0.6, duration: 6, note: 'camera lands' },
    { at: THING_LANDS[3], src: MAG, volume: 0.45, note: 'Polaroid lands' },
    { at: THING_LANDS[4], src: BOOK, volume: 0.35, note: 'magazine pile lands' },
    { at: O + 352, src: WHOOSH, volume: 0.22, note: 'camera pulls back to the whole shelf' },
    // a case lifts
    { at: SHOTS.lift.from + 30, src: SLIDE, trimBefore: 50, duration: 14, volume: 0.4, note: 'case lifts' },
    // along the rack
    { at: SHOTS.pan.from + 14, src: WHOOSH, volume: 0.2, note: 'pan begins' },
    // the drop: first jump cut
    { at: VARIANT_CUTS[0].from, src: THUMP, volume: 1.6, note: 'first jump cut, on the music drop' },
    { at: VARIANT_CUTS[0].from - 2, src: WHOOSH, volume: 0.35, note: 'into the drop' },
    // the name settles
    { at: SHOTS.end.from + 40, src: THUMP, volume: 1.2, note: 'wordmark lands' },
];

export const BGM_SRC = 'audio/bgm-house-vibez.mp3';
export const BGM_TRIM = Math.round(BGM_OFFSET_S * 30);
// Under the opening's small sounds the music sits low; it opens up into the drop and fades at the end
export const bgmVolume = (f: number) =>
    interpolate(f, [0, 40, SHOTS.pan.from + 120, VARIANT_CUTS[0].from, TOTAL - 50, TOTAL - 4], [0, 0.34, 0.38, 0.62, 0.62, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
