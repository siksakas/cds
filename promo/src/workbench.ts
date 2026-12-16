// Manifest for the video-shotcraft workbench: the "Build" promo (src/build), split into tracks
// (shots, the end wash, sound) from the same tables BuildPromo.tsx renders from.
// The captioned promo's manifest is in workbench-captioned.ts.
import { CUTS, ORBIT_LAST, SHOTS, TOTAL, WASH } from './build/timeline';
import { SFX, sfxFrom, BGM_SRC } from './build/sound';
import { BuildPromo, Take, Wash } from './build/BuildPromo';

export const WORKBENCH = {
    name: 'cd shelf · build (no words)',
    fps: 30, width: 1920, height: 1080,
    total: TOTAL,
    background: '#ffffff',
    shots: [
        { id: 'build', label: 'S1 the shelf is built and filled', from: SHOTS.build.from, duration: SHOTS.build.duration, component: Take, props: { take: 'build' } },
        { id: 'rack', label: 'S2 wire rack close-up', from: SHOTS.rack.from, duration: SHOTS.rack.duration, component: Take, props: { take: 'rack' } },
        { id: 'morph', label: 'S3 one pile restyles', from: SHOTS.morph.from, duration: SHOTS.morph.duration, component: Take, props: { take: 'morph' } },
        { id: 'frames', label: 'S4 frame and wood swap', from: SHOTS.frames.from, duration: SHOTS.frames.duration, component: Take, props: { take: 'frames' } },
        ...CUTS.map((c, i) => ({
            id: c.take, label: `S5 jump cut ${i + 1}`, from: c.from, duration: c.duration, component: Take,
            props: { take: c.take, offset: c.from - SHOTS.cuts.from }, cardId: 'cut',
        })),
        { id: 'end', label: 'S6 the hero keeps turning', from: SHOTS.end.from, duration: SHOTS.end.duration, component: Take, props: { take: SHOTS.end.take, offset: SHOTS.end.from - SHOTS.cuts.from, last: ORBIT_LAST } },
    ],
    captions: [],
    overlays: [
        { id: 'wash', label: 'wash to white', from: WASH.from, duration: SHOTS.end.from + SHOTS.end.duration - WASH.from, component: Wash,
          props: { duration: WASH.duration }, schema: [{ type: 'number', key: 'duration', label: 'Wash frames', default: WASH.duration }] },
    ],
    transitions: [],
    sfx: SFX.map((s) => ({ from: sfxFrom(s.at, s.src, s.trimBefore), duration: s.duration ?? 90, src: s.src, volume: s.volume })),
    bgm: [{ from: 0, duration: TOTAL, src: BGM_SRC, volume: 0.45 }],
    order: ['transitions', 'captions', 'overlays'],
    original: BuildPromo,
};
