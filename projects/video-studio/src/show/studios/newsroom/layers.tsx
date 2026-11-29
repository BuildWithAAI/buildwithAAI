/**
 * The network desk's layers (SPEC §6.1), round D (owner decision 2026-11-29: colour, a newscaster room, a desk with a
 * broadcasting background, Badger right next to Zoo). The rigs are placed between Back and Front by studio/Cast.tsx
 * (breathing on the global frame).
 *  - Back: the room (navy), the video wall (sky bands and skyline, its windows switching on the episode's own frame),
 *    the truss and lamps, the story screens (the backdrop wipe, §8.2), the ON AIR sign (two-shots), the chair backs of
 *    the cast.
 *  - Front: the curved anchor desk; in a Short, the channel mark on the desk top (L5) and the desk front's dressing
 *    under the caption lane.
 *  - FullFrame: nothing on the flat studio ground (the room's navy) (D17).
 * The channel's name is the desk plate in landscape (DESK_PLATE; the bottom-strap chip on a full-frame card only) and
 * the desk mark in a Short: never on a story screen.
 */
import React from 'react';
import type {Lang} from '../../../episode/types';
import {OnAirSign} from '../../set/props';
import type {SetFrame, StudioLayers} from '../../studio/types';
import {ShortMark} from '../../studio/ShortMark';
import {AnchorDesk, Chairs, DeskPlate, StoryScreens, Truss, VideoWall} from './set';
import {fontFor} from '../../../episode/i18n/fonts';
import {measureFor} from '../../../episode/text/measure';
import {cardScreens, IDENT_SCREEN, shortMarkY} from './spec';
import {DESK_PLATE, STUDIO, studioOf, type ShotName} from './studio';
import {D} from './tokens';

const inner = (f: SetFrame) => `translate(${f.cam.tx} ${f.cam.ty}) scale(${f.cam.S})`;

const Back: React.FC<SetFrame> = (f) => {
	const {cam, backdrop, heroHidden, onAir} = f;
	const spec = studioOf(cam.format, cam.id as ShotName);
	const x0 = spec.wall.x - 400;
	const x1 = spec.wall.x + spec.wall.w + 400;
	return (
		<g transform={inner(f)}>
			<rect x={x0} y={-4000} width={x1 - x0} height={6000} fill={D.room} />
			<VideoWall spec={spec} frame={f.frame} fps={f.fps ?? 30} />
			<Truss y={spec.lamps.y} xs={spec.lamps.xs} x0={x0} x1={x1} part="rails" />
			<StoryScreens format={cam.format} monitors={spec.monitors} railY={spec.lamps.y} backdrop={backdrop} heroHidden={heroHidden} lang={f.lang as Lang} cam={cam} slates={[...(f.cardUp ? cardScreens(cam) : []), ...(IDENT_SCREEN[cam.id as ShotName] !== undefined ? [IDENT_SCREEN[cam.id as ShotName] as number] : [])]} />
			<Truss y={spec.lamps.y} xs={spec.lamps.xs} x0={x0} x1={x1} part="lamps" />
			{cam.dressing.onAir && spec.onAir ? <OnAirSign x={spec.onAir.x} y={spec.onAir.y} h={spec.onAir.h} on={onAir} /> : null}
			<Chairs spec={spec} zoo={cam.cast.includes('zoo')} badger={cam.cast.includes('badger')} />
		</g>
	);
};

const Front: React.FC<SetFrame> = (f) => (
	<>
		<g transform={inner(f)}>
			<AnchorDesk spec={STUDIO[f.cam.format]} cam={f.cam} format={f.cam.format} />
		</g>
		{/* L5: a Short carries the channel mark on the desk top in every camera (C2 repair 2) */}
		{f.cam.format === 'vertical' && f.channelName ? <ShortMark cy={shortMarkY(f.cam)} name={f.channelName} lang={f.lang as Lang} text={D.offWhite} square={D.teal} /> : null}
		{/* round D repair: in landscape the desk plate carries the emblem and the channel name on every desk camera */}
		{f.cam.format === 'landscape' && !f.cam.full && f.channelName ? <DeskPlate box={DESK_PLATE} name={f.channelName} font={fontFor(f.lang as Lang, 'heading', 900)} measure={measureFor(fontFor(f.lang as Lang, 'heading', 900))} /> : null}
	</>
);

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const newsroomLayers: StudioLayers = {ground: D.room, Back, Front, FullFrame};
