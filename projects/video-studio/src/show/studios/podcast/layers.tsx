/**
 * The podcast set's layers (SPEC §6.1): set/Stage.tsx cut at the rig lines, nothing redrawn.
 *  - Back: wall panels, the ON AIR sign (when the camera's dressing shows it), the chairs of the cast.
 *  - Front: the desk, nameplates (landscape), microphones.
 *  - Overlay: the logo plate (HTML), in stage units under the camera and the push-in, one transform chain as before.
 *  - No FullFrame and no ground of its own: a `none` scene shows the show's root ground (G.bg), as today.
 */
import React from 'react';
import {STAGE} from '../../layout/stage';
import {BadgerChair, Desk, Mic, Nameplate, OnAirSign, WallPanels, ZooChair} from '../../set/props';
import {LogoPlate} from '../../set/LogoPlate';
import {G} from '../../graphics/theme';
import {usePush} from '../../studio/StudioStage';
import type {CameraSpec, SetFrame, StudioLayers} from '../../studio/types';

const inner = (cam: CameraSpec) => `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;

const Back: React.FC<SetFrame> = ({cam, onAir}) => {
	const st = STAGE[cam.format];
	return (
		<g transform={inner(cam)}>
			<WallPanels panels={st.panels} />
			{cam.dressing.onAir ? <OnAirSign x={st.onAir.x} y={st.onAir.y} h={st.onAir.h} on={onAir} /> : null}
			{cam.cast.includes('zoo') ? <ZooChair st={st} /> : null}
			{cam.cast.includes('badger') ? <BadgerChair st={st} /> : null}
		</g>
	);
};

const Front: React.FC<SetFrame> = ({cam}) => {
	const st = STAGE[cam.format];
	const hasZoo = cam.cast.includes('zoo');
	const hasBadger = cam.cast.includes('badger');
	return (
		<g transform={inner(cam)}>
			<Desk st={st} />
			{hasZoo && st.nameplates ? <Nameplate r={st.nameplates.zoo} name="Zoo" /> : null}
			{hasBadger && st.nameplates ? <Nameplate r={st.nameplates.badger} name="Badger" /> : null}
			{hasZoo ? <Mic m={st.zooMic} /> : null}
			{hasBadger ? <Mic m={st.badgerMic} /> : null}
		</g>
	);
};

const Overlay: React.FC<SetFrame> = ({cam, channelName}) => {
	const {anchor: pa, k} = usePush();
	if (!cam.dressing.logo) return null;
	const st = STAGE[cam.format];
	return (
		<div
			style={{
				position: 'absolute',
				left: 0,
				top: 0,
				width: 0,
				height: 0,
				transformOrigin: '0 0',
				transform: `translate(${pa.x}px, ${pa.y}px) scale(${k}) translate(${-pa.x}px, ${-pa.y}px) translate(${cam.tx}px, ${cam.ty}px) scale(${cam.S})`,
			}}
		>
			<LogoPlate x={st.logo.x} y={st.logo.y} scale={st.logo.scale} channelName={channelName} />
		</div>
	);
};

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const podcastLayers: StudioLayers = {ground: G.bg, Back, Front, Overlay, FullFrame};
