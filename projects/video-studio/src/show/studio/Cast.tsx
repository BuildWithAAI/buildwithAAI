/**
 * <Cast/>: Zoo and Badger through one studio camera (SPEC §6.1), placed once for every studio. Zoo stands at (tx, ty),
 * Badger at his ground point (tx + badgerGround.x*S, ty + badgerGround.y*S), one scale S for both (the approved
 * relative size). The shared rigs are read-only: view `front`, every ZooState and BadgerState channel passed through,
 * and the global frame for Zoo's breathing, so it runs on through cuts.
 */
import React from 'react';
import {Badger, ZooRig} from '../../characters';
import type {BadgerState, ZooState} from '../perf/state';
import type {CameraSpec} from './types';

export const Cast: React.FC<{cam: CameraSpec; zoo: ZooState | null; badger: BadgerState | null; breathFrame: number}> = ({cam, zoo, badger, breathFrame}) => {
	const hasZoo = cam.cast.includes('zoo');
	const hasBadger = cam.cast.includes('badger');
	return (
		<>
			{hasZoo && zoo ? (
				<ZooRig
					x={cam.tx}
					y={cam.ty}
					scale={cam.S}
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
					breathFrame={breathFrame}
				/>
			) : null}
			{hasBadger && badger ? (
				<Badger
					x={cam.tx + cam.badgerGround.x * cam.S}
					y={cam.ty + cam.badgerGround.y * cam.S}
					scale={cam.S}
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
		</>
	);
};
