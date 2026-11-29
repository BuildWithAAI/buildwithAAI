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
import {CHAIRS} from './spec';
import {AXIS, DESK_TOP, heroCell, SHOTS, STUDIO, type ShotName} from './studio';
import {N} from './tokens';

const inner = (f: SetFrame) => `translate(${f.cam.tx} ${f.cam.ty}) scale(${f.cam.S})`;
/** The desk plaque and name supers are up in this scene (the two-shot only). */
const signsUp = (f: SetFrame) => f.deskSigns && f.cam.dressing.onAir && STUDIO[f.cam.format].signs !== null;

const Back: React.FC<SetFrame> = (f) => {
	const {cam, backdrop, heroHidden, onAir, channelName} = f;
	const spec = STUDIO[cam.format];
	const dressing = cam.dressing.onAir && spec.onAir;
	return (
		<g transform={inner(f)}>
			{dressing && spec.onAir ? <LightRail y={spec.onAir.y - 38} xs={[AXIS - 770, AXIS - 520, AXIS + 520, AXIS + 770]} /> : null}
			<StoryWall
				format={cam.format}
				spec={spec}
				backdrop={backdrop}
				hero={heroCell(SHOTS[cam.id as ShotName])}
				heroHidden={heroHidden}
				// the channel name goes on the wall only where the desk plaque does not already carry it, and never
				// behind a card (it would peek out above it)
				wallName={signsUp(f) || f.cardUp || heroHidden ? null : channelName}
				lang={f.lang as Lang}
				cam={cam}
			/>
			{dressing && spec.onAir ? <OnAirSign x={spec.onAir.x} y={spec.onAir.y} h={spec.onAir.h} on={onAir} /> : null}
			{cam.cast.includes('zoo') ? <ChairBack r={spec.zooChair} fill={CHAIRS.zoo.fill} shade={CHAIRS.zoo.shade} bottom={DESK_TOP + 4} /> : null}
			{cam.cast.includes('badger') ? <ChairBack r={spec.badgerChair} fill={CHAIRS.badger.fill} shade={CHAIRS.badger.shade} bottom={DESK_TOP + 4} /> : null}
		</g>
	);
};

const Front: React.FC<SetFrame> = (f) => (
	<g transform={inner(f)}>
		<NewsDesk spec={STUDIO[f.cam.format]} signs={signsUp(f)} channelName={f.channelName} lang={f.lang as Lang} />
	</g>
);

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const newsroomLayers: StudioLayers = {ground: N.bg, Back, Front, FullFrame};
