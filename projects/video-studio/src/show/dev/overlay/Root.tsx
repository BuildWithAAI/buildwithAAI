import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import {FPS, resolveShow} from '../../load';
import {FRAME} from '../../layout/shots';
import {ShowOverlay} from './Overlay';
import type {OverlayProps} from './types';

const defaults: OverlayProps = {channel: 'zoora-security', slug: '2026-11-29-weekly', lang: 'en', fromSec: 0, toSec: 30, backgrounds: []};

/**
 * Loads and validates the storyboard and timeline exactly as ShowEpisode does (resolveShow, landscape: the same
 * refusals), then sets the duration to the range. The range is clamped to the episode.
 */
const calc: CalculateMetadataFunction<OverlayProps> = async ({props, abortSignal}) => {
	const {resolved: _r, fromSec, toSec, backgrounds, ...show} = props;
	void _r;
	if (!(fromSec >= 0) || !(toSec > fromSec)) throw new Error(`ShowOverlay: the range must be 0 <= from < to (got ${fromSec} to ${toSec})`);
	if (!Array.isArray(backgrounds) || backgrounds.length < 1 || backgrounds.length > 2) throw new Error('ShowOverlay: give one or two background clips');
	const resolved = await resolveShow(show, 'landscape', abortSignal);
	const from = Math.round(fromSec * FPS);
	const to = Math.min(Math.round(toSec * FPS), resolved.durationInFrames);
	if (to <= from) throw new Error(`ShowOverlay: the range starts after the episode ends (${(resolved.durationInFrames / FPS).toFixed(2)} s)`);
	return {durationInFrames: to - from, fps: FPS, props: {...props, resolved}, defaultOutName: `${show.slug}-overlay-${fromSec}-${toSec}`};
};

export const OverlayRoot: React.FC = () => (
	<Composition id="ShowOverlay" component={ShowOverlay} width={FRAME.landscape.width} height={FRAME.landscape.height} fps={FPS} durationInFrames={FPS * 30} defaultProps={defaults} calculateMetadata={calc} />
);
