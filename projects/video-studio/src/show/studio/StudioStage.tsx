/**
 * <StudioStage/>: the one stage renderer (SPEC §6.1). One full-frame svg; inside a push-in group about the camera's
 * anchor (float transform, ART_GUIDE MO13: no rounding, no will-change) the studio's Back layer, the cast, then its
 * Front layer. The studio's HTML Overlay (the podcast logo plate) sits after the svg under the same push-in, which it
 * reads from usePush() so its one transform chain stays as it is today.
 *  - Full-frame cameras draw the studio's FullFrame on its ground (podcast: nothing, the show's root ground as today).
 *  - The podcast set paints no ground of its own: the show's root already does, and a painted ground would cover the
 *    outgoing scene through the gaps of the set during a fade or slide (T10 keeps today's pixels).
 */
import React, {createContext, useContext} from 'react';
import {AbsoluteFill} from 'remotion';
import {FRAME} from '../layout/shots';
import type {BadgerState, ZooState} from '../perf/state';
import type {SetFrame, StudioLayers} from './types';
import {Cast} from './Cast';
import {G} from '../graphics/theme';
import {WIPE_BAR_W} from './wipe';

/** The push-in an Overlay must apply: factor k about `anchor` (screen px). */
export type Push = {anchor: {x: number; y: number}; k: number};
const PushContext = createContext<Push>({anchor: {x: 0, y: 0}, k: 1});
export const usePush = (): Push => useContext(PushContext);

export type StudioStageProps = {
	layers: StudioLayers;
	set: SetFrame;
	zoo: ZooState | null;
	badger: BadgerState | null;
	/** Push-in factor at this frame (1 = none). */
	push: number;
	/** News backdrop wipe: the bar's left edge (screen px), drawn over the backdrop and behind the hosts; null: none. */
	wipeBarX?: number | null;
};

export const StudioStage: React.FC<StudioStageProps> = ({layers: L, set, zoo, badger, push, wipeBarX = null}) => {
	const {cam} = set;
	const podcast = cam.studio === 'podcast';
	if (cam.full) {
		if (podcast) return null;
		return (
			<AbsoluteFill style={{backgroundColor: L.ground}}>
				<L.FullFrame format={cam.format} topic={set.backdrop.to} />
			</AbsoluteFill>
		);
	}
	const {width, height} = FRAME[cam.format];
	const pa = cam.pushAnchor;
	const outer = `translate(${pa.x} ${pa.y}) scale(${push}) translate(${-pa.x} ${-pa.y})`;
	return (
		<AbsoluteFill style={podcast ? undefined : {backgroundColor: L.ground}}>
			<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
				<g transform={outer}>
					<L.Back {...set} />
					{wipeBarX !== null ? <rect x={wipeBarX} y={0} width={WIPE_BAR_W} height={height} fill={G.slate} /> : null}
					<Cast cam={cam} zoo={zoo} badger={badger} breathFrame={set.frame} />
					<L.Front {...set} />
				</g>
			</svg>
			{L.Overlay ? (
				<PushContext.Provider value={{anchor: pa, k: push}}>
					<L.Overlay {...set} />
				</PushContext.Provider>
			) : null}
		</AbsoluteFill>
	);
};
