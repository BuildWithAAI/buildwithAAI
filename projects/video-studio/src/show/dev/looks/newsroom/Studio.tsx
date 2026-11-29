/**
 * <Studio/>: the set seen through one shot of the look's shot table (studio.ts SHOTS). Back to front: studio wall,
 * the light rail, the story wall (picture, mullions, frame), the ON AIR sign, chairs, Zoo and Badger (the shared rigs,
 * read-only, ONE scale), the desk. Everything is drawn in stage units under one transform, so outlines scale with the
 * camera (ART_GUIDE SL5).
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {Badger, ZooRig} from '../../../../characters';
import {PROP_COLORS} from '../../../../characters/palette';
import type {BadgerState, ZooState} from '../../../perf/state';
import {ChairBack, OnAirSign} from '../../../set/props';
import type {Topic} from '../../../studios/newsroom/backdrops/kit';
import {LightRail, NewsDesk, StoryWall} from '../../../studios/newsroom/set';
import {AXIS, BADGER_Y, DESK_TOP, heroCell, SHOTS, STUDIO, type ShotName} from '../../../studios/newsroom/studio';
import {N} from '../../../studios/newsroom/tokens';
import {CHANNEL} from './fixtures';

export type StudioProps = {
	shot: ShotName;
	topic: Topic;
	zoo: ZooState;
	badger: BadgerState;
	/** The desk-front signs of the two-shot (plaque and name supers): on only while no lower third is up. */
	signs?: boolean;
	/** Off while a story board covers the story panel. */
	showHero?: boolean;
	onAir?: boolean;
};

const SIZE = {landscape: {width: 1920, height: 1080}, vertical: {width: 1080, height: 1920}} as const;

export const Studio: React.FC<StudioProps> = ({shot, topic, zoo, badger, signs = false, showHero = true, onAir = true}) => {
	const def = SHOTS[shot];
	const spec = STUDIO[def.format];
	const {width, height} = SIZE[def.format];
	const {S, tx, ty} = def.camera;
	const stage = `translate(${tx} ${ty}) scale(${S})`;
	const hasZoo = def.cast.includes('zoo');
	const hasBadger = def.cast.includes('badger');
	const deskSigns = signs && def.dressing && spec.signs !== null;
	return (
		<AbsoluteFill style={{backgroundColor: N.bg}}>
			<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
				<g transform={stage}>
					{def.dressing && spec.onAir ? <LightRail y={spec.onAir.y - 38} xs={[AXIS - 770, AXIS - 520, AXIS + 520, AXIS + 770]} /> : null}
					<StoryWall
						format={def.format}
						spec={spec}
						backdrop={{to: topic, from: null, local: 0}}
						hero={heroCell(def)}
						heroHidden={!showHero}
						// the channel name goes on the wall only where the desk plaque does not already carry it
						wallName={deskSigns ? null : CHANNEL}
						lang="en"
						cam={def.camera}
					/>
					{def.dressing && spec.onAir ? <OnAirSign x={spec.onAir.x} y={spec.onAir.y} h={spec.onAir.h} on={onAir} /> : null}
					{hasZoo ? <ChairBack r={spec.zooChair} fill={PROP_COLORS.desk} shade={PROP_COLORS.deskShadow} bottom={DESK_TOP + 4} /> : null}
					{hasBadger ? <ChairBack r={spec.badgerChair} fill={PROP_COLORS.chair} shade={PROP_COLORS.chairShadow} bottom={DESK_TOP + 4} /> : null}
				</g>
				{hasZoo ? (
					<ZooRig
						x={tx}
						y={ty}
						scale={S}
						view="front"
						pose={zoo.pose}
						poseAmount={zoo.poseAmount}
						pointWindup={zoo.pointWindup}
						expression={zoo.expression}
						mouth={zoo.mouth}
						blink={zoo.blink}
						browLift={zoo.browLift}
						lookX={zoo.lookX}
						lookY={zoo.lookY}
						headTilt={zoo.headTilt}
						breathFrame={0}
					/>
				) : null}
				{hasBadger ? (
					<Badger
						x={tx + spec.badgerX * S}
						y={ty + BADGER_Y * S}
						scale={S}
						view="front"
						head={badger.head}
						expression={badger.expression}
						blink={badger.blink}
						judge={badger.judge}
						earsBack={badger.earsBack}
						headTilt={badger.headTilt}
						lookX={badger.lookX}
						lookY={badger.lookY}
					/>
				) : null}
				<g transform={stage}>
					<NewsDesk spec={spec} signs={deskSigns} channelName={CHANNEL} lang="en" />
				</g>
			</svg>
		</AbsoluteFill>
	);
};
