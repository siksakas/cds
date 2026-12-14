// The one timeline (30 fps). Every shot, caption, cut and sound cue is derived from SHOTS.
export const FPS = 30;

// The music: "House Vibez" (Lily J, Mixkit). Measured grid: 122.00 BPM, first beat at 0.048 s
// (beat-fit on onset energy). It starts BGM_OFFSET_S into the track so the drop after its
// breakdown (beat 128, bar 32) lands on the first jump cut. Shot changes sit on beats.
export const BPM = 122;
export const BEAT0_S = 0.048;
export const BGM_OFFSET_S = BEAT0_S + 128 * (60 / BPM) - 770 / 30;
export const beatF = (n: number) => Math.round((BEAT0_S + n * (60 / BPM) - BGM_OFFSET_S) * 30);

const OPEN_END = beatF(106);
const LIFT_END = beatF(114);
const VARS_FROM = beatF(128);
const END_FROM = beatF(140);
export const SHOTS = {
    open: { from: 0, duration: OPEN_END, take: 'open' },                     // six CDs drop, split, lean, stack; the rest drops in
    lift: { from: OPEN_END, duration: LIFT_END - OPEN_END, take: 'lift' },   // a case lifts as if pointed at
    pan: { from: LIFT_END, duration: VARS_FROM - LIFT_END, take: 'pan' },    // along the steel rack, then all of it
    vars: { from: VARS_FROM, duration: END_FROM - VARS_FROM, take: 'var' },  // jump cuts, one steady turn
    end: { from: END_FROM, duration: 128, take: 'var0' },                    // the white wall shelf keeps turning; wordmark
} as const;
export const TOTAL = SHOTS.end.from + SHOTS.end.duration;

// The jump cuts: which variant take is on screen, and its label. Each is filmed along the same
// orbit, so a cut at frame f shows that take's frame (f - vars.from): the turn never jumps.
// Two beats a cut
export const CUT_BEATS = 2;
export const VARIANT_CUTS = [
    { take: 'var1', label: 'Bookcase', detail: 'walnut' },
    { take: 'var2', label: 'Mesh rack', detail: 'black steel' },
    { take: 'var3', label: 'Wall shelf', detail: 'cherry' },
    { take: 'var4', label: 'Bookcase', detail: 'oak' },
    { take: 'var5', label: 'Steel rack', detail: 'walnut' },
    { take: 'var6', label: 'Wall shelf', detail: 'ebony' },
].map((c, i) => ({ ...c, from: beatF(128 + i * CUT_BEATS), duration: beatF(128 + (i + 1) * CUT_BEATS) - beatF(128 + i * CUT_BEATS) }));
export const ORBIT_FRAMES = 330; // length of each variant take
export const ORBIT_LAST = ORBIT_FRAMES - 1;

// The opening's beats (frames within the open take), where the pile changes
export const OPEN_BEATS = { drop: 10, split: 95, lean: 160, stack: 225, things: 300 };

// The caption pill that rolls with each pile change
export const PILLS = [
    { at: OPEN_BEATS.drop + 6, label: 'dropped in', icon: 'upright' },
    { at: OPEN_BEATS.split, label: 'split in two', icon: 'split' },
    { at: OPEN_BEATS.lean, label: 'leaning', icon: 'lean' },
    { at: OPEN_BEATS.stack, label: 'laid flat', icon: 'flat' },
] as const;
export const PILL_FINALE = OPEN_BEATS.stack + 62; // "however you like." lands
export const PILL_OUT = OPEN_BEATS.things - 6;     // the sentence leaves as the rest drops in

export type Caption = { id: string; from: number; duration: number; title: string; sub?: string };
export const CAPTIONS: Caption[] = [
    { id: 'rest', from: SHOTS.open.from + OPEN_BEATS.things + 8, duration: SHOTS.open.duration - OPEN_BEATS.things - 8, title: 'Room for the rest.', sub: 'magazines · a Discman · a camera · Polaroids' },
    { id: 'lift', from: SHOTS.lift.from + 8, duration: SHOTS.lift.duration - 8, title: 'Point at one to lift it.', sub: 'hover any case and it rises' },
    { id: 'pan', from: SHOTS.pan.from + 10, duration: 122, title: 'All of it, on one shelf.', sub: '37 CDs · 3 shelves · the things you keep' },
    { id: 'build', from: SHOTS.vars.from + 4, duration: SHOTS.vars.duration - 8, title: 'Pick a frame, pick a wood.', sub: '' },
];

export const pad = (n: number) => String(n).padStart(4, '0');
