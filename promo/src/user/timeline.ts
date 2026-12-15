// The screen-recording promo (UserPromo). One timeline at 30 fps: every shot, caption, zoom and
// sound cue comes from SHOTS and SESSION below.
//
// Same brief as ShelfPromo (DESIGN.md), told as someone using the app: they find six CDs in the
// record store, check out, watch them drop onto the shelf, split three off into a leaning pile
// and lay three flat; later the shelf is full, they slide along it, then jump cuts between six
// builds of it while they turn it.
export const FPS = 30;

// Same music as ShelfPromo: "House Vibez" (Lily J, Mixkit), 122.00 BPM, first beat at 0.048 s.
// It starts BGM_OFFSET_S into the track so the drop after its breakdown (beat 128) lands on the
// first jump cut.
export const BPM = 122;
export const BEAT0_S = 0.048;
const DROP_BEAT = 128;
const VARS_AT = 960; // where the first jump cut sits in the video
export const BGM_OFFSET_S = BEAT0_S + DROP_BEAT * (60 / BPM) - VARS_AT / FPS;
export const beatF = (n: number) => Math.round((BEAT0_S + n * (60 / BPM) - BGM_OFFSET_S) * FPS);

// The window the recording plays in: a 1680x1050 browser window (captured at 2x)
export const PAGE_W = 1680;
export const PAGE_H = 1050;
export const SRC_SCALE = 2;

const PAN_FROM = beatF(DROP_BEAT - 14);
const VARS_FROM = beatF(DROP_BEAT);
const CUT_BEATS = 2;
const END_FROM = beatF(DROP_BEAT + 6 * CUT_BEATS);
export const SHOTS = {
    session: { from: 0, duration: PAN_FROM, take: 'u-session' },             // store → basket → shelf → edit
    pan: { from: PAN_FROM, duration: VARS_FROM - PAN_FROM, take: 'u-pan' },  // later: along the full steel rack
    vars: { from: VARS_FROM, duration: END_FROM - VARS_FROM, take: 'u-var' }, // jump cuts, one steady turn
    end: { from: END_FROM, duration: 128, take: 'u-var0' },                  // the white wall shelf; the name
} as const;
export const TOTAL = SHOTS.end.from + SHOTS.end.duration;

// What happens in the session take, in its own frames (from capture/user.mjs's script)
const BUY_GAPS = [30, 24, 20, 17, 15, 14];
const buys: number[] = [];
{
    let f = 160;
    for (const g of BUY_GAPS) {
        buys.push(f + (g - 7) + 1);
        f += g;
    }
}
const CHECKOUT = 160 + BUY_GAPS.reduce((a, b) => a + b, 0) + 12 + 26;
const EDIT = CHECKOUT + 100;
export const SESSION = {
    storeClick: 46,          // "Record store"
    searchClick: 96,
    typeFrom: 104,           // "city pop", a key every 4 frames
    typeChars: 8,
    enter: 140,
    buys,                    // six albums into the basket
    checkout: CHECKOUT,      // the store slides away; they drop onto the shelf
    editClick: EDIT,         // "Edit shelf"
    pick1: EDIT + 56, pick1Shift: EDIT + 82, leaning: EDIT + 126,
    pick2: EDIT + 198, pick2Shift: EDIT + 224, stacked: EDIT + 264,
} as const;

// The jump cuts: each variant is filmed with the same drag, so a cut at frame f shows that
// take's frame (f - vars.from) and the turn carries on across it
export const VARIANT_CUTS = [
    { take: 'u-var1', label: 'Bookcase', detail: 'walnut' },
    { take: 'u-var2', label: 'Mesh rack', detail: 'black steel' },
    { take: 'u-var3', label: 'Wall shelf', detail: 'cherry' },
    { take: 'u-var4', label: 'Bookcase', detail: 'oak' },
    { take: 'u-var5', label: 'Steel rack', detail: 'walnut' },
    { take: 'u-var6', label: 'Wall shelf', detail: 'ebony' },
].map((c, i) => ({
    ...c,
    from: beatF(DROP_BEAT + i * CUT_BEATS),
    duration: beatF(DROP_BEAT + (i + 1) * CUT_BEATS) - beatF(DROP_BEAT + i * CUT_BEATS),
}));
export const VAR_FRAMES = 330;

// Captions: short, bottom centre, in the app's type. One per step of the story.
export type Caption = { from: number; duration: number; title: string; sub?: string };
export const CAPTIONS: Caption[] = [
    { from: 70, duration: SESSION.buys[0] - 6 - 70, title: 'Dig through the record store', sub: 'search any album on iTunes' },
    // ends before the bottom-row albums are clicked, so it never covers them
    { from: SESSION.buys[0] - 4, duration: SESSION.buys[3] - 8 - (SESSION.buys[0] - 4), title: 'Fill your basket' },
    { from: SESSION.checkout + 8, duration: SESSION.editClick - SESSION.checkout - 8, title: 'Check out, and they land on your shelf' },
    { from: SESSION.editClick + 20, duration: SESSION.leaning + 50 - SESSION.editClick - 20, title: 'Split a pile, lean it', sub: 'click · shift-click · Leaning' },
    { from: SESSION.leaning + 56, duration: SHOTS.session.duration - SESSION.leaning - 56 - 6, title: '…or lay them flat', sub: 'Stacked' },
    { from: SHOTS.pan.from + 2, duration: SHOTS.pan.duration - 8, title: 'Later: all of it, on one shelf', sub: '37 CDs · a Discman · cameras · a Polaroid' },
];

export const pad = (n: number) => String(n).padStart(4, '0');
