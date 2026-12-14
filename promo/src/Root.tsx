import React from 'react';
import { Composition } from 'remotion';
import { ShelfPromo } from './Promo';
import { FPS, TOTAL } from './timeline';

export const RemotionRoot: React.FC = () => (
    <Composition id="ShelfPromo" component={ShelfPromo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ bgm: true }} />
);
