/**
 * The operations desk's layers (SPEC §6.1): the look's Studio.tsx cut at the rig lines, nothing redrawn.
 *  - Back: the monitor wall (the main board with the story picture and its wipe, the small monitors, the ON AIR sign),
 *    then the chairs of the hosts in shot.
 *  - Front: the console. Its name plates and key panels show only when no lower third and no card is up (`deskSigns`;
 *    the look hid them under the lower third, Frames.tsx).
 *  - Full frame: landscape the flat wall (the ground); vertical the Short's board as one screen (VERTICAL_FULL) and the
 *    console, with no hosts (D17).
 */
import React from 'react';
import type {Lang} from '../../../episode/types';
import type {SetFrame, StudioLayers} from '../../studio/types';
import {FRAME} from '../../layout/shots';
import {C} from './tokens';
import {Chairs, Console, MonitorWall} from './set';
import {CAMS, type Cam} from './studio';
import {lookCam} from './spec';

const inner = (c: Cam) => `translate(${c.tx} ${c.ty}) scale(${c.S})`;
/** Stage x -> the stage x of the nearest whole screen px at rest (the wipe's edge, §8.2). */
const snapper = (c: Cam) => (x: number) => (Math.round(c.tx + x * c.S) - c.tx) / c.S;

const Back: React.FC<SetFrame> = ({cam, backdrop, heroHidden, onAir, channelName, lang}) => {
	const c = lookCam(cam);
	if (!c) return null;
	return (
		<g transform={inner(c)}>
			<MonitorWall layout={c.layout} backdrop={backdrop} heroHidden={heroHidden} sign={{name: channelName, lang: lang as Lang}} snap={snapper(c)} onAir={onAir} />
			<Chairs layout={c.layout} zoo={cam.cast.includes('zoo')} badger={cam.cast.includes('badger')} />
		</g>
	);
};

const Front: React.FC<SetFrame> = ({cam, onAir, deskSigns}) => {
	const c = lookCam(cam);
	if (!c) return null;
	return (
		<g transform={inner(c)}>
			<Console layout={c.layout} zoo={cam.cast.includes('zoo')} badger={cam.cast.includes('badger')} onAir={onAir} plates={deskSigns} />
		</g>
	);
};

/** The vertical full frame: the Short's framing, the board as one screen with no picture, no hosts. */
const FullFrame: StudioLayers['FullFrame'] = ({format, topic}) => {
	if (format === 'landscape') return null;
	const c = CAMS.shortBoard;
	const {width, height} = FRAME.vertical;
	return (
		<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
			<g transform={inner(c)}>
				<MonitorWall layout={c.layout} backdrop={{to: topic, from: null, local: 0}} heroHidden sign={{name: null, lang: 'en'}} /* no picture, so no sign is drawn */ onAir={false} />
				<Console layout={c.layout} zoo={false} badger={false} onAir={false} plates={false} />
			</g>
		</svg>
	);
};

export const opsroomLayers: StudioLayers = {ground: C.wall, Back, Front, FullFrame};
