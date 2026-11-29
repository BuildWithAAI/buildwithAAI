/**
 * The virtual set's layers (SPEC §6.1): the look's Studio.tsx cut at the rig lines, nothing redrawn.
 *  - Back: the story backdrop (the wall-size screen, re-framed per camera by walls.ts, with the §8.2 wipe), then
 *    Badger's seat when he is in shot (its grey back is the darker shape his white head needs, CV4a).
 *  - Front: the anchor desk, running past both frame edges; papers in front of Zoo in landscape only (a Short keeps
 *    the desk top free for the captions).
 *  - No chair behind Zoo: the backdrop's light zone stands behind his dark clothes (CV4b).
 *  - Full frame: the flat studio ground (T.sky), nothing else (D17).
 */
import React from 'react';
import {STAGE} from '../../layout/stage';
import {BadgerChair} from '../../set/props';
import type {CameraSpec, SetFrame, StudioLayers} from '../../studio/types';
import {T} from './tokens';
import {StoryBackdrop} from './backdrops';
import {AnchorDesk} from './set/AnchorDesk';
import {wallFor} from './spec';
import {FRAME} from '../../layout/shots';

const inner = (cam: CameraSpec) => `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;

const Back: React.FC<SetFrame> = ({cam, backdrop, heroHidden}) => {
	const wall = wallFor(cam);
	if (!wall) return null;
	return (
		<>
			<StoryBackdrop backdrop={backdrop} wall={wall} heroHidden={heroHidden} />
			{cam.cast.includes('badger') ? (
				<g transform={inner(cam)}>
					<BadgerChair st={STAGE[cam.format]} />
				</g>
			) : null}
		</>
	);
};

const Front: React.FC<SetFrame> = ({cam}) => {
	const W = FRAME[cam.format].width;
	const hasBadger = cam.cast.includes('badger');
	// the desk runs past both frame edges in every shot
	const x0 = (-200 - cam.tx) / cam.S;
	const x1 = (W + 200 - cam.tx) / cam.S;
	return (
		<g transform={inner(cam)}>
			<AnchorDesk x0={x0} x1={x1} zoo={cam.cast.includes('zoo')} badgerX={hasBadger ? cam.badgerGround.x : null} papers={cam.format === 'landscape'} />
		</g>
	);
};

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const virtualsetLayers: StudioLayers = {ground: T.sky, Back, Front, FullFrame};
