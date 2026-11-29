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
import {lookCam, shortMarkY} from './spec';
import {ShortMark} from '../../studio/ShortMark';

const inner = (c: Cam) => `translate(${c.tx} ${c.ty}) scale(${c.S})`;
/** Stage x -> the stage x of the nearest whole screen px at rest (the wipe's edge, §8.2). */
const snapper = (c: Cam) => (x: number) => (Math.round(c.tx + x * c.S) - c.tx) / c.S;

/** The small-monitor column beside a card goes dark while the card is up. */
const columnDark = (cam: SetFrame['cam'], up: boolean): Array<'L' | 'R' | 'R2'> => (!up || cam.graphic === null ? [] : cam.graphic === 'left' ? ['L'] : ['R', 'R2']);

const Back: React.FC<SetFrame> = ({cam, backdrop, heroHidden, onAir, channelName, lang, cardUp}) => {
	const c = lookCam(cam);
	if (!c) return null;
	return (
		<g transform={inner(c)}>
			{/* a card covers the monitor column on its side but for its edges: the column goes dark on the frame the card
			    starts to enter (news), so no bezel or icon shows around it */}
			<MonitorWall layout={c.layout} backdrop={backdrop} heroHidden={heroHidden} sign={{name: cardUp ? null : channelName, lang: lang as Lang}} snap={snapper(c)} onAir={onAir} hidden={columnDark(cam, cardUp ?? heroHidden)} />
			<Chairs layout={c.layout} zoo={cam.cast.includes('zoo')} badger={cam.cast.includes('badger')} />
		</g>
	);
};

const Front: React.FC<SetFrame> = ({cam, onAir, deskSigns, channelName, lang}) => {
	const c = lookCam(cam);
	if (!c) return null;
	return (
		<>
			<g transform={inner(c)}>
				<Console layout={c.layout} zoo={cam.cast.includes('zoo')} badger={cam.cast.includes('badger')} onAir={onAir} plates={deskSigns} />
			</g>
			{/* L5: a Short carries the channel mark on the console lip in every camera (C2 repair 2) */}
			{cam.format === 'vertical' && channelName ? <ShortMark cy={shortMarkY(cam)} name={channelName} lang={lang as Lang} text={C.offWhite} square={C.teal} /> : null}
		</>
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
