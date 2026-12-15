// The screen-recording promo: the real app in a browser window, with the pointer, clicks and
// typing of someone using it, and a camera that zooms in on what they're doing.
import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';
import { BlurWords, EASE, INK, INK2, MONO, SANS, mix, ramp, words } from '../ui';
import { CAPTIONS, PAGE_H, PAGE_W, SESSION, SHOTS, VARIANT_CUTS, VAR_FRAMES, pad } from './timeline';
import { BAR, K, PAN_KEYS, VAR_KEYS, SESSION_KEYS, Track, WIN_H, WIN_W, WIN_X, WIN_Y, layout, viewAt, Key } from './view';
import { BGM_SRC, BGM_TRIM, SFX, bgmVolume, sfxFrom } from './sound';

const PAPER = '#efeee9'; // the app's frame colour
const PAPER2 = '#e4e1d9';
const URL_TEXT = 'siksakas.github.io/cds';

// The pointer tracks, loaded once from the captures (public/frames/<take>/cursor.json)
const TAKES = ['u-session', 'u-pan', ...VARIANT_CUTS.map((c) => c.take), 'u-var0'];
function useTracks() {
    const [tracks, setTracks] = useState<Record<string, Track> | null>(null);
    const [handle] = useState(() => delayRender('pointer tracks'));
    useEffect(() => {
        Promise.all(TAKES.map((t) => fetch(staticFile(`frames/${t}/cursor.json`)).then((r) => r.json()).then((j) => [t, j.frames] as const)))
            .then((all) => { setTracks(Object.fromEntries(all)); continueRender(handle); });
    }, [handle]);
    return tracks;
}

// The macOS arrow, drawn at `size` px tall, tip at (0, 0)
const Arrow: React.FC<{ size: number }> = ({ size }) => (
    <svg width={size * 0.72} height={size} viewBox="0 0 18 25" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <path d="M1 1 L1 20.5 L5.6 16.2 L8.7 23.4 L12 22 L8.9 14.9 L15 14.9 Z" fill="#111" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
);

// One take in the window, at frame `index`, with its pointer, seen through `keys`
const Screen: React.FC<{ take: string; index: number; keys: Key[]; track: Track; viewTrack?: Track; keyFrame: number; hideFrom?: number; hideTo?: number; pull?: number }> = ({ take, index, keys, track, viewTrack, keyFrame, hideFrom, hideTo, pull = 0 }) => {
    // the jump cuts share one framing (viewTrack), so the pointer and the turn carry across them
    const v = viewAt(keys, viewTrack ?? track, keyFrame);
    const L = layout({ ...v, s: v.s * (1 - pull * 0.08) });
    const s = L.s;
    const p = track[Math.min(index, track.length - 1)];
    const [cx, cy] = L.toScreen(p.x, p.y);
    // A click: the arrow dips, a ring opens out
    let pressAge = 99;
    for (let i = index; i >= Math.max(0, index - 12); i--) {
        if (track[i]?.down && !track[i - 1]?.down) { pressAge = index - i; break; }
    }
    const dip = pressAge < 99 ? 1 - 0.14 * Math.sin(Math.min(1, pressAge / 6) * Math.PI) : 1;
    const ring = pressAge < 12 ? pressAge / 12 : null;
    // Hidden while typing (as macOS does), back when the mouse moves
    const hidden = hideFrom !== undefined && hideTo !== undefined ? ramp(keyFrame, hideFrom, 4, EASE.out) * (1 - ramp(keyFrame, hideTo, 5, EASE.out)) : 0;
    const arrow = 30 * Math.max(1, s * 0.9);
    const winX = WIN_X * s + L.tx, winY = WIN_Y * s + L.ty, winW = WIN_W * s, winH = WIN_H * s, bar = BAR * s;
    return (
        <>
            <div style={{
                position: 'absolute', left: winX, top: winY, width: winW, height: winH, borderRadius: 14 * s, overflow: 'hidden',
                boxShadow: `0 ${30 * s}px ${80 * s}px rgba(29,28,26,0.18), 0 0 0 1px rgba(29,28,26,0.08)`, background: '#fff',
            }}>
                {/* title bar: three dots and the address */}
                <div style={{ position: 'absolute', left: 0, top: 0, width: winW, height: bar, background: '#f7f6f3', borderBottom: `${Math.max(1, s)}px solid #e2e0da` }}>
                    {[0, 1, 2].map((i) => (
                        <div key={i} style={{ position: 'absolute', left: (18 + i * 20) * s, top: (bar - 12 * s) / 2, width: 12 * s, height: 12 * s, borderRadius: '50%', background: '#d9d6cf' }} />
                    ))}
                    <div style={{
                        position: 'absolute', left: winW / 2 - 170 * s, top: 7 * s, width: 340 * s, height: bar - 14 * s, borderRadius: 7 * s, background: '#ebe9e4',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 14 * s, color: INK2,
                    }}>{URL_TEXT}</div>
                </div>
                <Img src={staticFile(`frames/${take}/${pad(index)}.jpg`)} style={{ position: 'absolute', left: 0, top: bar, width: PAGE_W * K * s, height: PAGE_H * K * s }} />
            </div>
            {ring !== null ? (
                <div style={{
                    position: 'absolute', left: cx, top: cy, width: 0, height: 0,
                }}>
                    <div style={{
                        position: 'absolute', left: -mix(8, 30, EASE.out(ring)) * s, top: -mix(8, 30, EASE.out(ring)) * s,
                        width: mix(16, 60, EASE.out(ring)) * s, height: mix(16, 60, EASE.out(ring)) * s, borderRadius: '50%',
                        border: `${2.5 * s}px solid rgba(29,28,26,${(0.5 * (1 - ring)).toFixed(3)})`,
                    }} />
                </div>
            ) : null}
            <div style={{ position: 'absolute', left: cx, top: cy, opacity: 1 - hidden, transform: `scale(${dip})`, transformOrigin: '0 0', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.25))' }}>
                <Arrow size={arrow} />
            </div>
        </>
    );
};

// The caption: a white card bottom centre, title in the app's bold sans, note in its monospace
const CaptionCard: React.FC<{ title: string; sub?: string; duration: number }> = ({ title, sub, duration }) => {
    const f = useCurrentFrame();
    const inP = ramp(f, 0, 16, EASE.out);
    const outP = ramp(f, duration - 12, 12, EASE.exit);
    const n = title.split(' ').length;
    return (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 54, display: 'flex', justifyContent: 'center' }}>
            <div style={{
                padding: '20px 34px 22px', borderRadius: 22, background: 'rgba(255,255,255,0.94)',
                boxShadow: '0 14px 40px rgba(29,28,26,0.16), 0 0 0 1px rgba(29,28,26,0.06)',
                opacity: inP * (1 - outP), transform: `translateY(${((1 - inP) * 18 + outP * 10).toFixed(2)}px)`,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
            }}>
                <BlurWords words={words(title, 0, 3, 14)} dy={14} blur={8}
                    style={{ fontFamily: SANS, fontWeight: 700, fontSize: 46, letterSpacing: '-0.025em', color: INK }} />
                {sub ? (
                    <BlurWords words={words(sub, 4 + n * 2, 2, 14)} dy={10} blur={5}
                        style={{ marginTop: 8, fontFamily: MONO, fontSize: 26, color: INK2, gap: '0.5em' }} />
                ) : null}
            </div>
        </div>
    );
};

// The label on each jump cut: it cuts with the picture
const VariantLabel: React.FC<{ label: string; detail: string }> = ({ label, detail }) => (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 54, display: 'flex', justifyContent: 'center' }}>
        <div style={{
            padding: '18px 34px 20px', borderRadius: 22, background: 'rgba(255,255,255,0.94)',
            boxShadow: '0 14px 40px rgba(29,28,26,0.16), 0 0 0 1px rgba(29,28,26,0.06)', display: 'flex', alignItems: 'baseline', gap: 18,
        }}>
            <BlurWords words={words(label, -3, 1.5, 6)} dy={10} blur={5} style={{ fontFamily: SANS, fontWeight: 700, fontSize: 46, letterSpacing: '-0.025em', color: INK }} />
            <BlurWords words={words(detail, -1, 1.5, 6)} dy={8} blur={4} style={{ fontFamily: MONO, fontSize: 30, color: INK2 }} />
        </div>
    </div>
);

// The end: the window steps back and fades; the name and the address settle in
const EndCard: React.FC = () => {
    const f = useCurrentFrame();
    const wash = ramp(f, 16, 30, EASE.smooth);
    return (
        <AbsoluteFill>
            <AbsoluteFill style={{ background: PAPER, opacity: 0.92 * wash }} />
            <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
                <BlurWords words={words('cd shelf', 30, 5, 26)} dy={52} blur={18}
                    style={{ fontFamily: SANS, fontWeight: 700, fontSize: 168, letterSpacing: '-0.045em', color: INK }} />
                <BlurWords words={words('your CDs, on a shelf you build', 44, 2.4, 20)} dy={20} blur={8}
                    style={{ marginTop: 26, fontFamily: MONO, fontSize: 40, color: INK2, gap: '0.55em' }} />
                <div style={{ marginTop: 44, opacity: ramp(f, 66, 20, EASE.out), transform: `translateY(${(1 - ramp(f, 66, 20, EASE.out)) * 12}px)` }}>
                    <div style={{ padding: '12px 26px', borderRadius: 999, background: '#fff', boxShadow: '0 0 0 1px rgba(29,28,26,0.1)', fontFamily: MONO, fontSize: 30, color: INK }}>{URL_TEXT}</div>
                </div>
            </AbsoluteFill>
        </AbsoluteFill>
    );
};

export const UserPromo: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
    const frame = useCurrentFrame();
    const tracks = useTracks();
    if (!tracks) return null;
    const S = SESSION;

    let screen: React.ReactNode = null;
    if (frame < SHOTS.pan.from) {
        const i = frame - SHOTS.session.from;
        screen = <Screen take="u-session" index={i} keyFrame={i} keys={SESSION_KEYS} track={tracks['u-session']} hideFrom={S.typeFrom} hideTo={S.enter + 12} />;
    } else if (frame < SHOTS.vars.from) {
        const i = frame - SHOTS.pan.from;
        screen = <Screen take="u-pan" index={i} keyFrame={i} keys={PAN_KEYS} track={tracks['u-pan']} />;
    } else if (frame < SHOTS.end.from) {
        const cut = VARIANT_CUTS.find((c) => frame >= c.from && frame < c.from + c.duration) ?? VARIANT_CUTS[VARIANT_CUTS.length - 1];
        const i = frame - SHOTS.vars.from;
        screen = <Screen take={cut.take} index={i} keyFrame={i} keys={VAR_KEYS} track={tracks[cut.take]} viewTrack={tracks['u-var0']} />;
    } else {
        const i = Math.min(VAR_FRAMES - 1, frame - SHOTS.vars.from);
        const e = frame - SHOTS.end.from;
        screen = <Screen take="u-var0" index={i} keyFrame={i} keys={VAR_KEYS} track={tracks['u-var0']} pull={ramp(e, 6, 40, EASE.smooth)} />;
    }

    return (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse 80% 70% at 50% 40%, ${PAPER}, ${PAPER2})` }}>
            {screen}

            {CAPTIONS.map((c, i) => (
                <Sequence key={'c' + i} from={c.from} durationInFrames={c.duration}>
                    <CaptionCard title={c.title} sub={c.sub} duration={c.duration} />
                </Sequence>
            ))}
            {VARIANT_CUTS.map((c) => (
                <Sequence key={'l' + c.take} from={c.from} durationInFrames={c.duration}>
                    <VariantLabel label={c.label} detail={c.detail} />
                </Sequence>
            ))}
            <Sequence from={SHOTS.end.from} durationInFrames={SHOTS.end.duration}><EndCard /></Sequence>

            {bgm ? <Audio src={staticFile(BGM_SRC)} trimBefore={BGM_TRIM} volume={bgmVolume} /> : null}
            {SFX.map((s, i) => (
                <Sequence key={'s' + i} from={sfxFrom(s.at, s.src, s.trimBefore)} durationInFrames={s.duration ?? 60}>
                    <Audio src={staticFile(s.src)} trimBefore={s.trimBefore}
                        volume={(f) => s.volume * (s.duration ? Math.max(0, Math.min(1, (s.duration - f) / 3)) : 1)} />
                </Sequence>
            ))}
        </AbsoluteFill>
    );
};
