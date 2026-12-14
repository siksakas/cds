// Shared look and motion: the app's own type (Helvetica Neue bold headings, monospace notes,
// warm near-black ink on white) and the easing used by the blur-slide and pill-slot recipes.
import React from 'react';
import { Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { pad } from './timeline';

export const INK = '#1d1c1a';
export const INK2 = '#44423d';
export const SANS = '-apple-system, "Helvetica Neue", Arial, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export const EASE = {
    out: Easing.bezier(0.22, 1, 0.36, 1),
    snappy: Easing.bezier(0.16, 1, 0.3, 1),
    smooth: Easing.bezier(0.65, 0, 0.35, 1),
    exit: Easing.bezier(0.7, 0, 0.84, 0),
};
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export const ramp = (f: number, start: number, dur: number, ease: (t: number) => number = EASE.snappy) =>
    ease(clamp01((f - start) / Math.max(1e-6, dur)));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// One frame of a captured take
export const TakeFrame: React.FC<{ take: string; index: number }> = ({ take, index }) => (
    <Img src={staticFile(`frames/${take}/${pad(index)}.jpg`)} style={{ position: 'absolute', inset: 0, width: 1920, height: 1080 }} />
);

// blur-slide: words rise out of focus. opacity, y and blur all ride one progress p.
type Word = { text: string; start: number; dur: number };
export const BlurWords: React.FC<{ words: Word[]; dy: number; blur: number; style: React.CSSProperties; out?: number }> = ({ words, dy, blur, style, out = 1 }) => {
    const frame = useCurrentFrame();
    return (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.26em', whiteSpace: 'nowrap', opacity: out, ...style }}>
            {words.map((w, i) => {
                const p = ramp(frame, w.start, w.dur, EASE.out);
                return (
                    <span key={i} style={{
                        display: 'inline-block', opacity: p,
                        transform: `translateY(${((1 - p) * dy).toFixed(2)}px)`,
                        filter: p >= 0.999 ? undefined : `blur(${((1 - p) * blur).toFixed(2)}px)`,
                    }}>{w.text}</span>
                );
            })}
        </div>
    );
};
export const words = (text: string, start: number, gap: number, dur: number) =>
    text.split(' ').filter(Boolean).map((t, i) => ({ text: t, start: start + i * gap, dur }));

// A title + note pair, top-left, with a soft white wash behind it so it reads over the shelf
export const TitleBlock: React.FC<{ title: string; sub?: string; duration: number; size?: number }> = ({ title, sub, duration, size = 76 }) => {
    const frame = useCurrentFrame();
    const fadeOut = 1 - ramp(frame, duration - 12, 12, EASE.exit);
    const nTitle = title.split(' ').length;
    return (
        <>
            <div style={{
                position: 'absolute', left: 0, top: 0, width: 1300, height: 420, opacity: fadeOut * ramp(frame, 0, 14, EASE.out),
                background: 'radial-gradient(ellipse 62% 60% at 18% 26%, rgba(255,255,255,0.92), rgba(255,255,255,0.6) 55%, rgba(255,255,255,0) 100%)',
            }} />
            <div style={{ position: 'absolute', left: 120, top: 112 }}>
                <BlurWords out={fadeOut} words={words(title, 0, 4, 22)} dy={size * 0.38} blur={16}
                    style={{ fontFamily: SANS, fontWeight: 700, fontSize: size, letterSpacing: '-0.03em', color: INK, lineHeight: 1.05 }} />
                {sub ? (
                    <BlurWords out={fadeOut} words={words(sub, 10 + nTitle * 2, 2.2, 20)} dy={18} blur={8}
                        style={{ marginTop: 22, fontFamily: MONO, fontSize: 40, color: INK2, letterSpacing: '-0.01em', gap: '0.5em' }} />
                ) : null}
            </div>
        </>
    );
};
