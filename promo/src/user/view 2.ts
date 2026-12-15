// Where the window sits and how far in the "camera" is zoomed, frame by frame.
// Like a screen recording that zooms in on what's happening: each keyframe gives a zoom and what
// to keep in the middle (the pointer, the shelf, or a fixed point on the page). The zoom eases
// between keyframes; the point it centres on glides after its target, so it never jerks.
import { Easing } from 'remotion';
import { PAGE_H, PAGE_W, SESSION as S } from './timeline';

export const OUT_W = 1920;
export const OUT_H = 1080;
// The window at rest (zoom 1): a 1440 px wide page under a 40 px title bar, centred
export const BAR = 40;
export const WIN_W = 1440;
export const K = WIN_W / PAGE_W; // output px per page px, at zoom 1
export const WIN_H = PAGE_H * K + BAR;
export const WIN_X = (OUT_W - WIN_W) / 2;
export const WIN_Y = (OUT_H - WIN_H) / 2;

export type Track = { f: number; x: number; y: number; down: boolean; shift?: boolean; shelf: number[] | null }[];
export type Focus = 'cursor' | 'shelf' | [number, number];
export type Key = { f: number; s: number; focus: Focus };

const smooth = Easing.bezier(0.45, 0, 0.25, 1);

export const SESSION_KEYS: Key[] = [
    { f: 0, s: 1, focus: [840, 525] },
    { f: 14, s: 1, focus: [840, 525] },
    { f: 40, s: 1.6, focus: 'cursor' },        // to "Record store"
    { f: 58, s: 1.6, focus: 'cursor' },
    { f: 84, s: 1.05, focus: [840, 525] },     // the store slides in
    { f: S.searchClick - 6, s: 1.5, focus: 'cursor' }, // the search box
    { f: S.enter + 4, s: 1.5, focus: 'cursor' },
    { f: S.buys[0] - 6, s: 1.28, focus: 'cursor' },  // picking albums
    { f: S.checkout - 30, s: 1.28, focus: 'cursor' },
    { f: S.checkout - 6, s: 1.45, focus: 'cursor' },  // "Check out"
    { f: S.checkout + 4, s: 1.45, focus: 'cursor' },
    { f: S.checkout + 26, s: 1.3, focus: 'shelf' },  // they drop in
    { f: S.editClick - 34, s: 1.3, focus: 'shelf' },
    { f: S.editClick - 8, s: 1.0, focus: [840, 525] }, // "Edit shelf": the panel opens
    { f: S.editClick + 14, s: 1.0, focus: [840, 525] },
    { f: S.pick1 - 12, s: 1.7, focus: 'shelf' },     // picking cases
    { f: S.pick1Shift + 8, s: 1.7, focus: 'shelf' },
    { f: S.leaning - 8, s: 1.35, focus: 'cursor' },  // "Leaning"
    { f: S.leaning + 4, s: 1.35, focus: 'cursor' },
    { f: S.leaning + 24, s: 1.7, focus: 'shelf' },   // watch it lean
    { f: S.pick2Shift + 8, s: 1.7, focus: 'shelf' },
    { f: S.stacked - 8, s: 1.35, focus: 'cursor' },  // "Stacked"
    { f: S.stacked + 4, s: 1.35, focus: 'cursor' },
    { f: S.stacked + 24, s: 1.7, focus: 'shelf' },   // watch it lie down
    { f: S.stacked + 60, s: 1.7, focus: 'shelf' },
    { f: S.stacked + 88, s: 1.2, focus: 'shelf' },
];

// The pan plays nearly at rest (the slide is the move); the jump cuts and the end sit in on the
// shelf, which the app draws small to the right of where its menu would be
export const PAN_KEYS: Key[] = [{ f: 0, s: 1.12, focus: [900, 525] }];
export const VAR_KEYS: Key[] = [{ f: 0, s: 1.36, focus: 'shelf' }];

function resolve(focus: Focus, t: Track, f: number): [number, number] {
    const p = t[Math.max(0, Math.min(t.length - 1, f))];
    if (focus === 'cursor') return [p.x, p.y];
    if (focus === 'shelf') {
        // The shelf's middle, or the last place it was seen
        for (let i = Math.min(t.length - 1, f); i >= 0; i--) {
            const b = t[i].shelf;
            if (b) return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        }
        return [840, 525];
    }
    return focus;
}

function keyAt(keys: Key[], t: Track, f: number) {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].f <= f) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const u = b.f === a.f ? 1 : smooth(Math.max(0, Math.min(1, (f - a.f) / (b.f - a.f))));
    const pa = resolve(a.focus, t, f), pb = resolve(b.focus, t, f);
    return { s: a.s + (b.s - a.s) * u, x: pa[0] + (pb[0] - pa[0]) * u, y: pa[1] + (pb[1] - pa[1]) * u };
}

// The view at frame f: zoom s, and the page point (fx, fy) it centres on. The point follows
// its target with a little lag (one pole, run from the start, so every frame renders alike).
export function viewAt(keys: Key[], track: Track, f: number) {
    let x = 840, y = 525;
    const first = keyAt(keys, track, 0);
    x = first.x; y = first.y;
    for (let i = 1; i <= f; i++) {
        const k = keyAt(keys, track, i);
        x += (k.x - x) * 0.14;
        y += (k.y - y) * 0.14;
    }
    return { s: keyAt(keys, track, f).s, fx: x, fy: y };
}

// Turn a view into the window's place on screen: page point p lands at
// (WIN_X + p.x * K) * s + tx, (WIN_Y + BAR + p.y * K) * s + ty. The window is kept covering the
// frame once it's big enough, so the zoom never shows its edge in the middle of the picture.
export function layout(v: { s: number; fx: number; fy: number }) {
    const s = v.s;
    const px = WIN_X + v.fx * K, py = WIN_Y + BAR + v.fy * K;
    // How far towards the middle of the frame the focus is pulled: none at rest, all by zoom 1.3
    const pull = Math.max(0, Math.min(1, (s - 1) / 0.3));
    const cx = px + (OUT_W / 2 - px) * pull;
    const cy = py + (OUT_H / 2 - py) * pull;
    let tx = cx - px * s, ty = cy - py * s;
    const left = WIN_X * s + tx, right = (WIN_X + WIN_W) * s + tx;
    const top = WIN_Y * s + ty, bottom = (WIN_Y + WIN_H) * s + ty;
    if (right - left >= OUT_W) { if (left > 0) tx -= left; else if (right < OUT_W) tx += OUT_W - right; }
    if (bottom - top >= OUT_H) { if (top > 0) ty -= top; else if (bottom < OUT_H) ty += OUT_H - bottom; }
    return { s, tx, ty, toScreen: (x: number, y: number) => [(WIN_X + x * K) * s + tx, (WIN_Y + BAR + y * K) * s + ty] as [number, number] };
}
