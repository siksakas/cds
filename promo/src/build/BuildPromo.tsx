// The "Build" promo (DESIGN-build.md): a steel rack is put together and filled, then the shelf
// changes shape, then six different shelves cut by on the music's drop. No words.
import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CUTS, ORBIT_LAST, SHOTS, WASH, pad } from './timeline';
import { BGM_SRC, BGM_TRIM, SFX, bgmVolume, sfxFrom } from './sound';

// One frame of a captured take
const TakeFrame: React.FC<{ take: string; index: number }> = ({ take, index }) => (
    <Img src={staticFile(`frames/${take}/${pad(index)}.jpg`)} style={{ position: 'absolute', inset: 0, width: 1920, height: 1080 }} />
);

// A take played straight through: frame n of the shot is frame n + offset of the take
export const Take: React.FC<{ take: string; offset?: number; last?: number }> = ({ take, offset = 0, last }) => {
    const f = useCurrentFrame() + offset;
    return <TakeFrame take={take} index={last !== undefined ? Math.min(f, last) : f} />;
};

// The picture washes to white at the very end
export const Wash: React.FC<{ duration: number }> = ({ duration }) => {
    const f = useCurrentFrame();
    const t = interpolate(f, [0, duration], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const eased = t * t * (3 - 2 * t);
    return <AbsoluteFill style={{ background: '#ffffff', opacity: eased }} />;
};

export const BuildPromo: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
    <AbsoluteFill style={{ background: '#ffffff' }}>
        <Sequence from={SHOTS.build.from} durationInFrames={SHOTS.build.duration}><Take take="build" /></Sequence>
        <Sequence from={SHOTS.rack.from} durationInFrames={SHOTS.rack.duration}><Take take="rack" /></Sequence>
        <Sequence from={SHOTS.morph.from} durationInFrames={SHOTS.morph.duration}><Take take="morph" /></Sequence>
        <Sequence from={SHOTS.frames.from} durationInFrames={SHOTS.frames.duration}><Take take="frames" /></Sequence>
        {CUTS.map((c) => (
            <Sequence key={c.take} from={c.from} durationInFrames={c.duration}>
                <Take take={c.take} offset={c.from - SHOTS.cuts.from} />
            </Sequence>
        ))}
        <Sequence from={SHOTS.end.from} durationInFrames={SHOTS.end.duration}>
            <Take take={SHOTS.end.take} offset={SHOTS.end.from - SHOTS.cuts.from} last={ORBIT_LAST} />
        </Sequence>
        <Sequence from={WASH.from} durationInFrames={SHOTS.end.from + SHOTS.end.duration - WASH.from}><Wash duration={WASH.duration} /></Sequence>

        {bgm ? <Audio src={staticFile(BGM_SRC)} trimBefore={BGM_TRIM} volume={bgmVolume} /> : null}
        {SFX.map((s, i) => (
            <Sequence key={'s' + i} from={sfxFrom(s.at, s.src, s.trimBefore)} durationInFrames={s.duration ?? 90}>
                <Audio src={staticFile(s.src)} volume={s.volume} trimBefore={s.trimBefore} />
            </Sequence>
        ))}
    </AbsoluteFill>
);
