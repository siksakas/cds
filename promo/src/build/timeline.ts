// The "Build" promo's one timeline (DESIGN-build.md). No words: shots, cuts and sound only.
// Every shot edge sits on a beat of the music; capture/takes-build.js uses the same numbers.
export const FPS = 30;

// "House Vibez" (Lily J, Mixkit): 122.00 BPM, first beat 0.048 s (measured for the first promo).
// It starts BGM_OFFSET_S into the track so its drop (beat 128) lands on the first jump cut, f803.
export const BPM = 122;
export const BEAT0_S = 0.048;
export const DROP_F = 803;
export const BGM_OFFSET_S = BEAT0_S + 128 * (60 / BPM) - DROP_F / FPS;
export const SPB = FPS * 60 / BPM; // frames a beat
export const bf = (n: number) => DROP_F + (n - 128) * SPB; // exact frame of beat n
export const beatF = (n: number) => Math.round(bf(n));

export const SHOTS = {
    build: { from: 0, duration: beatF(102), take: 'build' },                     // the steel rack is put together and filled
    rack: { from: beatF(102), duration: beatF(108) - beatF(102), take: 'rack' },  // close on a wire rack; a case lifts
    morph: { from: beatF(108), duration: beatF(116) - beatF(108), take: 'morph' }, // one pile: upright → leaning → stacked → racked
    frames: { from: beatF(116), duration: beatF(128) - beatF(116), take: 'frames' }, // frame and wood swap on the beat
    cuts: { from: beatF(128), duration: beatF(140) - beatF(128), take: 'cut' },  // six shelves, one turning camera
    end: { from: beatF(140), duration: 150, take: 'cut5' },                       // the hero keeps turning, then white
} as const;
export const TOTAL = SHOTS.end.from + SHOTS.end.duration;

// The jump cuts, two beats each. Every cut take is filmed along the same orbit from the first
// cut's frame, so a cut at video frame f shows that take's frame (f - cuts.from).
export const CUTS = [0, 1, 2, 3, 4, 5].map((i) => ({
    take: 'cut' + i,
    from: beatF(128 + i * 2),
    duration: beatF(130 + i * 2) - beatF(128 + i * 2),
}));
export const ORBIT_LAST = 329; // the last frame of the hero take

// The end washes to white over its last frames
export const WASH = { from: SHOTS.end.from + 108, duration: 38 };

// When things happen inside the takes (exact frames, for pinning sounds)
export const BUILD = {
    posts: [0, 1, 2, 3].map((i) => bf(74 + i * 0.5) + 16 * 0.72),
    braces: bf(76) + 16 * 0.72,
    rails: [0, 1, 2].map((i) => bf(77 + i) + 14 * 0.72),
    planks: [0, 0.8, 1.5, 2.1, 2.6, 3.05, 3.45, 3.8, 4.1].map((g) => bf(80 + g) + 13 * 0.72),
    racks: [0, 1, 2].map((i) => bf(85.5 + i * 0.5) + 15 * 0.72),
    cases: Array.from({ length: 37 }, (_, i) => bf(87) + 4.5 * SPB * Math.sqrt(i / 36) + 15 * 0.72),
    things: [0, 1, 2, 3, 4].map((i) => bf(92.5 + i * 0.5) + 15 * 0.72), // Discman, Polaroid, magazine, pile, camera
    pullBack: bf(95),
};
export const RACK_LIFT = SHOTS.rack.from + Math.round(bf(104) - SHOTS.rack.from);
export const MORPH = {
    leaning: SHOTS.morph.from + Math.round(bf(109) - SHOTS.morph.from),
    stacked: SHOTS.morph.from + Math.round(bf(111) - SHOTS.morph.from),
    racked: SHOTS.morph.from + Math.round(bf(113) - SHOTS.morph.from),
};
export const FRAME_SWAPS = [
    { beat: 118, metal: false }, // bookcase, oak (the loaded shelf drops 3 units over 9 frames, lands at +6.5)
    { beat: 120, metal: true },  // mesh rack
    { beat: 122, metal: false }, // wall shelf, cherry
    { beat: 124, metal: false }, // bookcase, white
    { beat: 126, metal: true },  // steel rack, pine
].map((s) => ({ ...s, at: SHOTS.frames.from + Math.round(bf(s.beat) - SHOTS.frames.from) }));

export const pad = (n: number) => String(n).padStart(4, '0');
