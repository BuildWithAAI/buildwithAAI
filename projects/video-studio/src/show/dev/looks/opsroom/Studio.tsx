/**
 * <Studio/>: the operations desk through one camera. Back to front: the monitor wall (with the story backdrop on the
 * main board), the chairs, Zoo and Badger (the shared rigs, read-only, ONE scale for both), then the console. The
 * same layering as src/show/set/Stage.tsx, so the look can replace that set without touching the
 * performance engine.
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {Badger, ZooRig} from '../../../../characters';
import {BADGER_NEUTRAL, ZOO_NEUTRAL, type BadgerState, type ZooState} from '../../../perf/state';
import {C, type Topic} from '../../../studios/opsroom/tokens';
import {Chairs, Console, MonitorWall, type Front} from '../../../studios/opsroom/set';
import {BADGER_Y, type Cam} from '../../../studios/opsroom/studio';
import {CHANNEL} from './fixtures';

export type StudioProps = {
	cam: Cam;
	topic: Topic;
	zoo?: Partial<ZooState>;
	badger?: Partial<BadgerState>;
	onAir?: boolean;
	/** A story graphic drawn on the main board (stage units) in place of the picture. */
	graphic?: React.ReactNode;
	/** The console front's finish (default: the light one). */
	front?: Front;
	/** Draw the console's name plates and key panels (off while a full lower third is up and covers them). */
	plates?: boolean;
};

export const Studio: React.FC<StudioProps> = ({cam, topic, zoo, badger, onAir = true, graphic, front, plates}) => {
	const L = cam.layout;
	const hasZoo = cam.cast.includes('zoo');
	const hasBadger = cam.cast.includes('badger');
	const z: ZooState = {...ZOO_NEUTRAL, ...zoo};
	const b: BadgerState = {...BADGER_NEUTRAL, ...badger};
	const inner = `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;
	return (
		<AbsoluteFill style={{backgroundColor: C.wall}}>
			<svg width={cam.W} height={cam.H} viewBox={`0 0 ${cam.W} ${cam.H}`} style={{position: 'absolute', left: 0, top: 0}}>
				<g transform={inner}>
					<MonitorWall layout={L} backdrop={{to: topic, from: null, local: 0}} sign={{name: CHANNEL, lang: 'en'}} onAir={onAir} graphic={graphic} />
					<Chairs layout={L} zoo={hasZoo} badger={hasBadger} />
				</g>
				{hasZoo ? (
					<ZooRig
						x={cam.tx}
						y={cam.ty}
						scale={cam.S}
						view="front"
						pose={z.pose}
						poseAmount={z.poseAmount}
						pointWindup={z.pointWindup}
						expression={z.expression}
						mouth={z.mouth}
						blink={z.blink}
						browLift={z.browLift}
						lookX={z.lookX}
						lookY={z.lookY}
						headTilt={z.headTilt}
						breathFrame={0}
					/>
				) : null}
				{hasBadger ? (
					<Badger
						x={cam.tx + L.badgerX * cam.S}
						y={cam.ty + BADGER_Y * cam.S}
						scale={cam.S}
						view="front"
						head={b.head}
						expression={b.expression}
						blink={b.blink}
						judge={b.judge}
						earsBack={b.earsBack}
						headTilt={b.headTilt}
						lookX={b.lookX}
						lookY={b.lookY}
					/>
				) : null}
				<g transform={inner}>
					<Console layout={L} zoo={hasZoo} badger={hasBadger} onAir={onAir} front={front} plates={plates} />
				</g>
			</svg>
		</AbsoluteFill>
	);
};
