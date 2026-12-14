import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { CAPTIONS, ORBIT_LAST, SHOTS, VARIANT_CUTS } from './timeline';
import { PileSentence } from './PileSentence';
import { BlurWords, EASE, INK, INK2, MONO, SANS, TakeFrame, TitleBlock, ramp, words } from './ui';
import { SFX, BGM_SRC, BGM_TRIM, bgmVolume, sfxFrom } from './sound';

// A take played straight through: frame n of the shot is frame n of the take (+ offset)
const Take: React.FC<{ take: string; offset?: number; last?: number }> = ({ take, offset = 0, last }) => {
    const f = useCurrentFrame() + offset;
    return <TakeFrame take={take} index={last !== undefined ? Math.min(f, last) : f} />;
};

// The label under each jump cut. It cuts with the picture; its words settle in quickly.
export const VariantLabel: React.FC<{ label: string; detail: string }> = ({ label, detail }) => (
    <div style={{ position: 'absolute', left: 120, bottom: 104 }}>
        <BlurWords words={words(label, 0, 3, 10)} dy={14} blur={6}
            style={{ fontFamily: SANS, fontWeight: 700, fontSize: 64, letterSpacing: '-0.03em', color: INK }} />
        <BlurWords words={words(detail, 4, 3, 10)} dy={10} blur={4}
            style={{ marginTop: 10, fontFamily: MONO, fontSize: 44, color: INK2 }} />
    </div>
);

// The end: the picture washes to white and the name settles in the middle
export const EndCard: React.FC<{ name?: string; line?: string }> = ({ name = 'cd shelf', line = 'your CDs, on a shelf you build' }) => {
    const f = useCurrentFrame();
    const wash = ramp(f, 14, 36, EASE.smooth);
    return (
        <AbsoluteFill>
            <AbsoluteFill style={{ background: `rgba(255,255,255,${(0.86 * wash).toFixed(3)})` }} />
            <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
                <BlurWords words={words(name, 30, 5, 26)} dy={52} blur={18}
                    style={{ fontFamily: SANS, fontWeight: 700, fontSize: 168, letterSpacing: '-0.045em', color: INK }} />
                <BlurWords words={words(line, 44, 2.4, 20)} dy={20} blur={8}
                    style={{ marginTop: 26, fontFamily: MONO, fontSize: 40, color: INK2, gap: '0.55em' }} />
            </AbsoluteFill>
        </AbsoluteFill>
    );
};

export const ShelfPromo: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
    <AbsoluteFill style={{ background: '#ffffff' }}>
        <Sequence from={SHOTS.open.from} durationInFrames={SHOTS.open.duration}><Take take="open" /></Sequence>
        <Sequence from={SHOTS.lift.from} durationInFrames={SHOTS.lift.duration}><Take take="lift" /></Sequence>
        <Sequence from={SHOTS.pan.from} durationInFrames={SHOTS.pan.duration}><Take take="pan" /></Sequence>
        {VARIANT_CUTS.map((c) => (
            <Sequence key={c.take} from={c.from} durationInFrames={c.duration}>
                <Take take={c.take} offset={c.from - SHOTS.vars.from} />
            </Sequence>
        ))}
        <Sequence from={SHOTS.end.from} durationInFrames={SHOTS.end.duration}>
            <Take take={SHOTS.end.take} offset={SHOTS.vars.duration} last={ORBIT_LAST} />
        </Sequence>

        {/* words */}
        <Sequence from={SHOTS.open.from} durationInFrames={SHOTS.open.duration}><PileSentence /></Sequence>
        {CAPTIONS.map((c) => (
            <Sequence key={c.id} from={c.from} durationInFrames={c.duration}>
                <TitleBlock title={c.title} sub={c.sub} duration={c.duration} />
            </Sequence>
        ))}
        {VARIANT_CUTS.map((c) => (
            <Sequence key={'l' + c.take} from={c.from} durationInFrames={c.duration}>
                <VariantLabel label={c.label} detail={c.detail} />
            </Sequence>
        ))}
        <Sequence from={SHOTS.end.from} durationInFrames={SHOTS.end.duration}><EndCard /></Sequence>

        {/* sound */}
        {bgm ? <Audio src={staticFile(BGM_SRC)} trimBefore={BGM_TRIM} volume={bgmVolume} /> : null}
        {SFX.map((s, i) => (
            <Sequence key={'s' + i} from={sfxFrom(s.at, s.src, s.trimBefore)} durationInFrames={s.duration ?? 90}>
                <Audio src={staticFile(s.src)} volume={s.volume} trimBefore={s.trimBefore} />
            </Sequence>
        ))}
    </AbsoluteFill>
);
