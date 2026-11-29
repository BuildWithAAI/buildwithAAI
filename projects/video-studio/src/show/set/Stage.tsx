/**
 * <StageLayer/>: the set seen through one camera shot. Back to front: wall panels, ON AIR sign, chairs, Zoo and Badger
 * (the shared rigs, read-only, one scale), the desk, the microphones, then the logo plate (HTML, same transform).
 * The shot maps stage units to px (layout/shots.ts); a push-in scales the whole layer about the shot's anchor with a
 * float transform (ART_GUIDE MO13: no rounding, no will-change).
 * A thin wrapper since the studios (SPEC §6.1): the podcast studio's layers through studio/StudioStage, same props and
 * same pixels for every current caller.
 */
import React from 'react';
import type {Format} from '../types';
import type {Shot} from '../layout/shots';
import type {BadgerState, ZooState} from '../perf/state';
import {StudioStage} from '../studio/StudioStage';
import {podcastCamera} from '../studios/podcast/spec';
import {podcastLayers} from '../studios/podcast/layers';

export type StageProps = {
	format: Format;
	shot: Shot;
	zoo: ZooState | null;
	badger: BadgerState | null;
	/** Push-in factor at this frame (1 = none). */
	push: number;
	onAir: boolean;
	/** Global frame for Zoo's breathing, so it runs on through cuts. */
	breathFrame: number;
	channelName?: string | null;
};

export const StageLayer: React.FC<StageProps> = ({format, shot, zoo, badger, push, onAir, breathFrame, channelName}) => {
	if (shot.name === 'none') return null;
	// the podcast layers read only cam, onAir, frame and channelName; the rest is the neutral news state
	const set = {
		cam: podcastCamera(format, shot),
		backdrop: {to: 'neutral' as const, from: null, local: 0},
		heroHidden: false,
		onAir,
		deskSigns: false,
		frame: breathFrame,
		channelName: channelName ?? null,
		lang: 'en',
	};
	return <StudioStage layers={podcastLayers} set={set} zoo={zoo} badger={badger} push={push} />;
};
