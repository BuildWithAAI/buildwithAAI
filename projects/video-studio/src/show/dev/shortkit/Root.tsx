import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import {KitShort} from './Short';
import type {KitProps} from './types';
import {H, W} from './layout';

const FPS = 30;

/** Empty defaults: makeShort.ts passes every prop (the composition is not meant to be rendered by hand). */
const defaults: KitProps = {lang: 'en', channelName: 'Zoodger News', shots: [], card: {from: 0, durationInFrames: 75, rows: []}, captions: [], badges: [], audio: null, stems: null, durationInFrames: 75};

const calc: CalculateMetadataFunction<KitProps> = async ({props}) => {
	if (!props.shots.length) throw new Error('KitShort: no shots (render it with src/show/dev/shortkit/makeShort.ts)');
	return {durationInFrames: props.durationInFrames, fps: FPS, width: W, height: H};
};

export const KitRoot: React.FC = () => (
	<Composition id="KitShort" component={KitShort} width={W} height={H} fps={FPS} durationInFrames={defaults.durationInFrames} defaultProps={defaults} calculateMetadata={calc} />
);
