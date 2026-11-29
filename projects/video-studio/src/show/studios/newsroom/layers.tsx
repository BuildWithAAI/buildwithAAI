/**
 * The network desk's layers (SPEC §6.1): the look's <Studio/> cut at the rig lines, nothing redrawn. The rigs are
 * placed between Back and Front by studio/Cast.tsx (breathing on the global frame).
 *  - Back: the light rail (two-shot), the story wall (picture, mullions, frame; the backdrop wipe, §8.2), the ON AIR
 *    sign (two-shot), the chair backs of the cast.
 *  - Front: the desk; in the two-shot without a lower third or card, its plaque and the hosts' name supers.
 *  - FullFrame: nothing on the flat studio ground (N.bg) (D17).
 * The channel's name is on the desk plaque when that is in shot, else on the wall above the neutral globe; both are
 * decided per scene (deskSigns), never mid-shot.
 */
import React from 'react';
import type {Lang} from '../../../episode/types';
import {ChairBack, OnAirSign} from '../../set/props';
import type {SetFrame, StudioLayers} from '../../studio/types';
import {LightRail, NewsDesk, StoryWall} from './set';
import {CHAIRS, shortMarkY} from './spec';
import {ShortMark} from '../../studio/ShortMark';
import {AXIS, DESK_TOP, heroCell, SHOTS, STUDIO, studioOf, type ShotName} from './studio';
import {N} from './tokens';

const inner = (f: SetFrame) => `translate(${f.cam.tx} ${f.cam.ty}) scale(${f.cam.S})`;
/** The desk plaque and name supers are up in this scene (the two-shot only). */
const signsUp = (f: SetFrame) => f.deskSigns && f.cam.dressing.onAir && STUDIO[f.cam.format].signs !== null;

const Back: React.FC<SetFrame> = (f) => {
	const {cam, backdrop, heroHidden, onAir, channelName} = f;
	const spec = studioOf(cam.format, cam.id as ShotName);
	// a Short shows its ON AIR sign and lamps in every camera (C2 repair: the newsroom stays recognisable around a card)
	const dressing = (cam.dressing.onAir || cam.format === 'vertical') && spec.onAir;
	return (
		<g transform={inner(f)}>
			{/* the light rail hangs over the landscape wall; a Short's runs along the frame's top, over the header strip */}
			{dressing && spec.onAir && cam.format === 'landscape' ? <LightRail y={spec.onAir.y - 38} xs={[AXIS - 770, AXIS - 520, AXIS + 520, AXIS + 770]} /> : null}
			<StoryWall
				format={cam.format}
				spec={spec}
				backdrop={backdrop}
				hero={heroCell(SHOTS[cam.id as ShotName])}
				heroHidden={heroHidden}
				// the channel name goes on the wall only where the desk plaque does not already carry it, and never
				// behind a card (it would peek out above it)
				// (a Short carries the mark on the desk slab instead: one channel name per frame)
				wallName={signsUp(f) || f.cardUp || heroHidden || cam.format === 'vertical' ? null : channelName}
				lang={f.lang as Lang}
				cam={cam}
			/>
			{dressing && spec.onAir ? <OnAirSign x={spec.onAir.x} y={spec.onAir.y} h={spec.onAir.h} on={onAir} /> : null}
			{spec.lamps ? <LightRail y={spec.lamps.y} xs={spec.lamps.xs} /> : null}
			{cam.cast.includes('zoo') ? <ChairBack r={spec.zooChair} fill={CHAIRS.zoo.fill} shade={CHAIRS.zoo.shade} bottom={DESK_TOP + 4} /> : null}
			{cam.cast.includes('badger') ? <ChairBack r={spec.badgerChair} fill={CHAIRS.badger.fill} shade={CHAIRS.badger.shade} bottom={DESK_TOP + 4} /> : null}
		</g>
	);
};

const Front: React.FC<SetFrame> = (f) => (
	<>
		<g transform={inner(f)}>
			<NewsDesk spec={STUDIO[f.cam.format]} signs={signsUp(f)} channelName={f.channelName} lang={f.lang as Lang} />
		</g>
		{/* L5: a Short carries the channel mark on the desk slab in every camera (C2 repair 2) */}
		{f.cam.format === 'vertical' && f.channelName ? <ShortMark cy={shortMarkY(f.cam)} name={f.channelName} lang={f.lang as Lang} text={N.offWhite} square={N.teal} /> : null}
	</>
);

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const newsroomLayers: StudioLayers = {ground: N.bg, Back, Front, FullFrame};
