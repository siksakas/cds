// Sound for the "Build" promo. Every cue is pinned to the action it belongs to, from the
// timeline's own numbers (never a bare frame). Files: public/audio/sfx (Freesound, all CC0; see
// FREESOUND-CREDITS.md) and the music bed (Mixkit Stock Music Free License).
import { interpolate } from 'remotion';
import { BGM_OFFSET_S, BUILD, CUTS, FRAME_SWAPS, MORPH, RACK_LIFT, SHOTS, TOTAL } from './timeline';

export type Cue = { at: number; src: string; volume: number; duration?: number; trimBefore?: number; note: string };

const METAL_A = 'audio/sfx/fs-682736.mp3'; // metal pipe dropped (construction)
const METAL_B = 'audio/sfx/fs-680841.mp3'; // metal pipe dropped, another take
const WOOD_A = 'audio/sfx/fs-577455.mp3';  // wooden batten dropped
const WOOD_B = 'audio/sfx/fs-723568.mp3';  // wood plank dropped on the floor
const PEN = 'audio/sfx/fs-321487.mp3';     // plastic pen dropped on wood: a case landing
const CASE = 'audio/sfx/fs-459503.mp3';    // CD case, short and bright: a case landing
const PLATE = 'audio/sfx/fs-51738.mp3';    // plastic plate set on a table: the Discman landing
const SLIDE = 'audio/sfx/fs-79389.mp3';    // plastic box slid across a surface
const MAG = 'audio/sfx/fs-444402.mp3';     // magazine hitting a surface
const BOOK = 'audio/sfx/fs-484906.mp3';    // book dropped: the magazine pile
const WHOOSH = 'audio/sfx/fs-701104.mp3';  // light air whoosh
const THUMP = 'audio/sfx/fs-336494.mp3';   // soft low thump

// Each file's loudest moment, in frames from its start (10 ms energy peak from the download analysis)
const PEAK_F: Record<string, number> = {
    [METAL_A]: 22.05, [METAL_B]: 26.55, [WOOD_A]: 4.05, [WOOD_B]: 3.75,
    [PEN]: 2.6, [CASE]: 0.2, [PLATE]: 7.1, [MAG]: 2, [BOOK]: 8.6, [WHOOSH]: 15.2, [THUMP]: 5.6, [SLIDE]: 56.6,
};
// The metal recordings have a long quiet lead-in before the hit: start them just before it
const LEAD: Record<string, number> = { [METAL_A]: 20, [METAL_B]: 24 };
// The rendered mp4's audio arrives ~1.28 frames late (AAC priming, measured for the first promo)
export const OUTPUT_AUDIO_OFFSET_F = 1.28;
export const sfxFrom = (at: number, src: string, trimBefore = 0) =>
    Math.max(0, Math.round(at - Math.max(0, (PEAK_F[src] ?? 0) - trimBefore) - OUTPUT_AUDIO_OFFSET_F));
const metal = (at: number, i: number, volume: number, note: string, duration = 24): Cue => {
    const src = i % 2 ? METAL_B : METAL_A;
    return { at, src, trimBefore: LEAD[src], duration, volume, note };
};

export const SFX: Cue[] = [
    // S1: the frame goes up
    ...BUILD.posts.map((at, i) => metal(at, i, [0.5, 0.38, 0.44, 0.34][i], `post ${i + 1} lands`, 22)),
    metal(BUILD.braces, 1, 0.42, 'braces and feet land', 26),
    ...BUILD.rails.map((at, i) => metal(at, i, [0.4, 0.34, 0.3][i], `rails of shelf ${3 - i} land`, 20)),
    // the planks, faster and faster: two wood takes in turn, each a little quieter
    ...BUILD.planks.map((at, i) => ({ at, src: i % 2 ? WOOD_B : WOOD_A, duration: 16, volume: 0.68 - i * 0.04, note: `plank ${i + 1} lands` })),
    // the wire racks
    ...BUILD.racks.map((at, i) => metal(at, i, 0.42 - i * 0.06, `wire rack ${i + 1} lands`, 12)),
    // the CDs pour in: the first ones one by one, then the run thins out as it speeds up
    ...BUILD.cases.flatMap((at, i): Cue[] => {
        if (i > 5 && i % 3 !== 0) return [];
        return [{ at, src: i % 2 ? CASE : PEN, duration: 6, volume: Math.max(0.2, 0.85 - i * 0.03), note: `case ${i + 1} lands` }];
    }),
    // the things
    { at: BUILD.things[0], src: PLATE, volume: 0.7, note: 'Discman lands' },
    { at: BUILD.things[1], src: MAG, volume: 0.35, note: 'Polaroid lands' },
    { at: BUILD.things[2], src: MAG, volume: 0.75, note: 'magazine lands' },
    { at: BUILD.things[3], src: BOOK, volume: 0.4, note: 'magazine pile lands' },
    { at: BUILD.things[4], src: PEN, volume: 0.55, duration: 6, note: 'camera lands' },
    { at: BUILD.pullBack + 12, src: WHOOSH, volume: 0.22, note: 'camera pulls back to the finished shelf' },
    // S2: a case lifts out of the rack
    { at: RACK_LIFT + 8, src: SLIDE, trimBefore: 50, duration: 14, volume: 1.1, note: 'case lifts' },
    // S3: one pile restyles
    { at: MORPH.leaning + 7, src: SLIDE, trimBefore: 48, duration: 18, volume: 1.1, note: 'case starts to tip' },
    { at: MORPH.leaning + 19, src: CASE, volume: 0.4, duration: 6, note: 'leaning case comes to rest' },
    { at: MORPH.stacked + 8, src: SLIDE, trimBefore: 46, duration: 20, volume: 1.3, note: 'pile tips over' },
    ...[0, 1, 2].map((k) => ({ at: MORPH.stacked + 20 + k * 3.5, src: k % 2 ? PEN : CASE, volume: 0.42 - k * 0.08, duration: 6, note: `flat case ${k + 1} settles` })),
    metal(MORPH.racked + 11, 0, 0.5, 'the rack drops in', 14),
    { at: MORPH.racked + 16, src: SLIDE, trimBefore: 46, duration: 20, volume: 1.1, note: 'cases slide into the rack' },
    // S4: the frame swaps, each settling into place
    ...FRAME_SWAPS.map((s, i): Cue => (s.metal
        ? metal(s.at + 6.5, i, 0.26, `frame swaps (metal), beat ${s.beat}`, 16)
        : { at: s.at + 6.5, src: i % 2 ? WOOD_B : WOOD_A, duration: 14, volume: 0.55, note: `frame swaps (wood), beat ${s.beat}` })),
    // S5: the drop, on the first jump cut
    { at: CUTS[0].from - 2, src: WHOOSH, volume: 0.24, note: 'into the drop' },
    { at: CUTS[0].from, src: THUMP, volume: 2.0, note: 'first jump cut, on the music drop' },
];

export const BGM_SRC = 'audio/bgm-house-vibez.mp3';
export const BGM_TRIM = Math.round(BGM_OFFSET_S * 30);
// Low under the build's small sounds; up a little for the variations; a short dip so the drop's thump
// cuts through, then open; fade out with the white
export const bgmVolume = (f: number) =>
    interpolate(f, [0, 30, SHOTS.frames.from, CUTS[0].from - 1, CUTS[0].from + 2, CUTS[0].from + 12, TOTAL - 60, TOTAL - 2], [0, 0.3, 0.4, 0.55, 0.42, 0.62, 0.62, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
