// The captioned promo's workbench manifest (ShelfPromo). To open it in the workbench, make src/workbench.ts export this instead.
// Manifest for the video-shotcraft workbench: the same tables Promo.tsx renders from,
// split into tracks (shots, captions, labels, sound) so each piece can be moved or edited.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { CAPTIONS, ORBIT_LAST, SHOTS, TOTAL, VARIANT_CUTS } from './timeline';
import { SFX, sfxFrom, BGM_SRC } from './sound';
import { EndCard, ShelfPromo, VariantLabel } from './Promo';
import { PileSentence } from './PileSentence';
import { TakeFrame, TitleBlock } from './ui';

const TakeClip: React.FC<{ take: string; offset?: number; last?: number }> = ({ take, offset = 0, last }) => {
    const f = useCurrentFrame() + offset;
    return React.createElement(TakeFrame, { take, index: last !== undefined ? Math.min(f, last) : f });
};
const Title: React.FC<{ title: string; sub?: string; duration: number }> = (p) => React.createElement(TitleBlock, p);

const titleSchema = [
    { type: 'text', key: 'title', label: 'Title', default: '' },
    { type: 'text', key: 'sub', label: 'Note', default: '' },
];

export const WORKBENCH = {
    name: 'cd shelf · promo',
    fps: 30, width: 1920, height: 1080,
    total: TOTAL,
    background: '#ffffff',
    shots: [
        { id: 'open', label: 'S1 six CDs, split, lean, stack', from: SHOTS.open.from, duration: SHOTS.open.duration, component: TakeClip, props: { take: 'open' } },
        { id: 'lift', label: 'S2 a case lifts', from: SHOTS.lift.from, duration: SHOTS.lift.duration, component: TakeClip, props: { take: 'lift' } },
        { id: 'pan', label: 'S3 along the rack', from: SHOTS.pan.from, duration: SHOTS.pan.duration, component: TakeClip, props: { take: 'pan' } },
        ...VARIANT_CUTS.map((c) => ({
            id: c.take, label: `S4 ${c.label} · ${c.detail}`, from: c.from, duration: c.duration, component: TakeClip,
            props: { take: c.take, offset: c.from - SHOTS.vars.from }, cardId: 'variant',
        })),
        { id: 'end', label: 'S5 white wall shelf', from: SHOTS.end.from, duration: SHOTS.end.duration, component: TakeClip, props: { take: SHOTS.end.take, offset: SHOTS.vars.duration, last: ORBIT_LAST } },
    ],
    captions: [
        { id: 'pile-sentence', label: 'Your CDs, [pill]', from: SHOTS.open.from, duration: SHOTS.open.duration, component: PileSentence },
        ...CAPTIONS.map((c) => ({
            id: 'cap-' + c.id, label: c.title, from: c.from, duration: c.duration, component: Title,
            props: { title: c.title, sub: c.sub ?? '', duration: c.duration }, schema: titleSchema, durationProp: 'duration', cardId: 'title',
        })),
        ...VARIANT_CUTS.map((c) => ({
            id: 'label-' + c.take, label: `${c.label} · ${c.detail}`, from: c.from, duration: c.duration, component: VariantLabel,
            props: { label: c.label, detail: c.detail },
            schema: [{ type: 'text', key: 'label', label: 'Frame', default: '' }, { type: 'text', key: 'detail', label: 'Wood', default: '' }],
            cardId: 'variant-label',
        })),
    ],
    overlays: [
        { id: 'endcard', label: 'cd shelf wordmark', from: SHOTS.end.from, duration: SHOTS.end.duration, component: EndCard,
          props: { name: 'cd shelf', line: 'your CDs, on a shelf you build' },
          schema: [{ type: 'text', key: 'name', label: 'Name', default: 'cd shelf' }, { type: 'text', key: 'line', label: 'Line', default: '' }] },
    ],
    transitions: [],
    sfx: SFX.map((s) => ({ from: sfxFrom(s.at, s.src, s.trimBefore), duration: s.duration ?? 90, src: s.src, volume: s.volume })),
    bgm: [{ from: 0, duration: TOTAL, src: BGM_SRC, volume: 0.3 }],
    order: ['transitions', 'captions', 'overlays'],
    original: ShelfPromo,
};
