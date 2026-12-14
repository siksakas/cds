// pill-slot-cycle, adapted: "Your CDs, [pill]" with the pill rolling to the next pile style
// on the exact frame the shelf changes, then the sentence closes as "Your CDs, however you like."
// The stem is pinned at the left (it never moves while the pills roll), the new pill drops in
// from below with vertical motion blur, the old one leaves upward faster.
// Changed from the recipe: beats follow the shelf's actions (about 65 frames apart, not 21),
// because each pill names what the viewer is watching happen.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { PILLS, PILL_FINALE, PILL_OUT } from './timeline';
import { EASE, INK, SANS, mix, ramp } from './ui';

const SWAP = 8;
const FIN = 14;
const STEM_LEFT = 120;
const TOP = 150;
const STEM_GAP = 30;

type IconKey = (typeof PILLS)[number]['icon'];

// Little pictures of each pile, drawn as CD spines
const Icon: React.FC<{ k: IconKey }> = ({ k }) => {
    const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const };
    return (
        <svg width={34} height={34} viewBox="0 0 24 24" style={{ display: 'block' }}>
            {k === 'upright' && <path d="M5 5v14M9 5v14M13 5v14M17 5v14" {...p} />}
            {k === 'split' && <path d="M3 5v14M6 5v14M9 5v14M15 5v14M18 5v14M21 5v14" {...p} />}
            {k === 'lean' && <path d="M5 5v14M9 5v14M13 19l5-13" {...p} />}
            {k === 'flat' && <path d="M4 18h16M4 14h16M5 10h14" {...p} />}
        </svg>
    );
};

const Pill: React.FC<{ label: string; icon: IconKey; lift?: number; style?: React.CSSProperties }> = ({ label, icon, lift = 0, style }) => (
    <div style={{
        display: 'inline-flex', alignItems: 'center', gap: 16, padding: '10px 32px 12px 14px', borderRadius: 999,
        background: 'linear-gradient(180deg, #ffffff 0%, #faf9f6 100%)', border: '1px solid rgba(29,28,26,0.12)',
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.95), 0 ${(1 + lift * 8).toFixed(1)}px ${(3 + lift * 26).toFixed(1)}px rgba(29,28,26,${(0.10 + lift * 0.06).toFixed(3)})`,
        fontFamily: SANS, fontWeight: 700, fontSize: 60, letterSpacing: '-0.025em', color: INK, whiteSpace: 'nowrap', ...style,
    }}>
        <span style={{
            width: 56, height: 56, borderRadius: 16, background: '#f1ede3', boxShadow: 'inset 0 0 0 1px rgba(29,28,26,0.08)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#7a5a34', flexShrink: 0,
        }}><Icon k={icon} /></span>
        {label}
    </div>
);

const VBlur: React.FC<{ id: string; std: number }> = ({ id, std }) => (
    <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
        <filter id={id} x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation={`0 ${std.toFixed(2)}`} /></filter>
    </svg>
);

const inYAt = (bf: number) => mix(120, 0, ramp(bf, 0, SWAP, EASE.snappy));
const outYAt = (bf: number) => mix(0, -130, ramp(bf, 0, SWAP - 1, EASE.exit));

export const PileSentence: React.FC = () => {
    const frame = useCurrentFrame();
    const first = PILLS[0].at;
    const stemT = ramp(frame, first - 10, 14, EASE.out);
    const leave = ramp(frame, PILL_OUT, 14, EASE.exit);
    if (frame < first - 10) return null;

    const stemStyle: React.CSSProperties = { fontFamily: SANS, fontWeight: 700, fontSize: 84, color: INK, letterSpacing: '-0.035em', whiteSpace: 'nowrap' };

    let idx = 0;
    for (let i = 0; i < PILLS.length; i++) if (frame >= PILLS[i].at) idx = i;
    const isFinale = frame >= PILL_FINALE;
    let slot: React.ReactNode = null;

    if (!isFinale) {
        const bf = frame - PILLS[idx].at;
        const incoming = PILLS[idx];
        const outgoing = idx > 0 ? PILLS[idx - 1] : null;
        const inT = ramp(bf, 0, SWAP, EASE.snappy);
        const inY = inYAt(bf);
        const inBlur = Math.min(14, Math.abs(inYAt(bf + 0.5) - inYAt(bf - 0.5)) * 0.55);
        const outT = ramp(bf, 0, SWAP - 1, EASE.exit);
        const outY = outYAt(bf);
        const outBlur = Math.min(12, Math.abs(outYAt(bf + 0.5) - outYAt(bf - 0.5)) * 0.45);
        slot = (
            <div style={{ position: 'relative', display: 'inline-block', perspective: 1400 }}>
                <VBlur id="pill-in" std={inBlur} />
                <VBlur id="pill-out" std={outBlur} />
                <Pill label={incoming.label} icon={incoming.icon} style={{ visibility: 'hidden' }} />
                {outgoing && outT < 1 && (
                    <div style={{
                        position: 'absolute', left: 0, top: 0, transformOrigin: '50% 100%',
                        transform: `translateY(${outY.toFixed(2)}px) rotateX(${(34 * outT).toFixed(2)}deg) scale(${mix(1, 0.94, outT).toFixed(4)})`,
                        opacity: 1 - outT, filter: outBlur > 0.3 ? 'url(#pill-out)' : undefined,
                    }}><Pill label={outgoing.label} icon={outgoing.icon} lift={outT} /></div>
                )}
                <div style={{
                    position: 'absolute', left: 0, top: 0, transformOrigin: '50% 0%',
                    transform: `translateY(${inY.toFixed(2)}px) rotateX(${(-38 * (1 - inT)).toFixed(2)}deg) scale(${mix(0.94, 1, inT).toFixed(4)})`,
                    opacity: idx === 0 ? inT : Math.min(1, inT * 1.6), filter: inBlur > 0.3 ? 'url(#pill-in)' : undefined,
                }}><Pill label={incoming.label} icon={incoming.icon} lift={1 - inT} /></div>
            </div>
        );
    } else {
        const ease = Easing.out(Easing.back(1.4));
        const finT = interpolate(frame, [PILL_FINALE, PILL_FINALE + FIN], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
        const yAt = (f: number) => interpolate(f, [PILL_FINALE, PILL_FINALE + FIN], [90, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
        const finBlur = Math.min(10, Math.abs(yAt(frame + 0.5) - yAt(frame - 0.5)) * 0.5);
        const lastOutT = ramp(frame, PILL_FINALE, 7, EASE.exit);
        const last = PILLS[PILLS.length - 1];
        slot = (
            <div style={{ position: 'relative', display: 'inline-block', perspective: 1400 }}>
                <VBlur id="pill-fin" std={finBlur} />
                <VBlur id="pill-last" std={Math.min(12, lastOutT * 12)} />
                <span style={{
                    ...stemStyle, display: 'inline-block', marginLeft: 18 - STEM_GAP,
                    opacity: Math.min(1, finT * 1.4), transform: `translateY(${((1 - finT) * 90).toFixed(2)}px)`,
                    filter: finBlur > 0.3 ? 'url(#pill-fin)' : undefined,
                }}>however you like.</span>
                {lastOutT < 1 && (
                    <div style={{
                        position: 'absolute', left: 0, top: -6, transformOrigin: '50% 100%',
                        transform: `translateY(${(-130 * lastOutT).toFixed(2)}px) rotateX(${(34 * lastOutT).toFixed(2)}deg) scale(${mix(1, 0.94, lastOutT).toFixed(4)})`,
                        opacity: 1 - lastOutT, filter: lastOutT > 0.03 ? 'url(#pill-last)' : undefined,
                    }}><Pill label={last.label} icon={last.icon} lift={lastOutT} /></div>
                )}
            </div>
        );
    }

    return (
        <div style={{
            position: 'absolute', left: STEM_LEFT, top: TOP, display: 'flex', alignItems: 'center', gap: STEM_GAP,
            opacity: stemT * (1 - leave),
            transform: `translateY(${((1 - stemT) * 40 - leave * 30).toFixed(2)}px)`,
            filter: stemT < 0.98 || leave > 0.02 ? `blur(${((1 - stemT) * 6 + leave * 8).toFixed(2)}px)` : undefined,
        }}>
            <span style={stemStyle}>Your CDs,</span>
            {slot}
        </div>
    );
};
