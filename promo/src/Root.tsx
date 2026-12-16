import React from 'react';
import { Composition } from 'remotion';
import { ShelfPromo } from './Promo';
import { FPS, TOTAL } from './timeline';
import { UserPromo } from './user/UserPromo';
import { TOTAL as USER_TOTAL } from './user/timeline';
import { BuildPromo } from './build/BuildPromo';
import { TOTAL as BUILD_TOTAL } from './build/timeline';

export const RemotionRoot: React.FC = () => (
    <>
        <Composition id="ShelfPromo" component={ShelfPromo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ bgm: true }} />
        {/* The same brief as a screen recording of someone using the app (src/user, DESIGN-user.md) */}
        <Composition id="UserPromo" component={UserPromo} durationInFrames={USER_TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ bgm: true }} />
        {/* No words: the shelf is built, then its variations (src/build, DESIGN-build.md) */}
        <Composition id="BuildPromo" component={BuildPromo} durationInFrames={BUILD_TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ bgm: true }} />
    </>
);
