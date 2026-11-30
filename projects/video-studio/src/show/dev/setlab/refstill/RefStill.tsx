/**
 * Reference still (dev tool): one production rig alone, front view, neutral face, mouth closed, eyes open, on a flat
 * light-grey ground. No text, no badge, no furniture. Used to prepare clean character reference pictures.
 *   npx remotion still src/show/dev/setlab/refstill/index.ts RefStill out.png --props='{"who":"host"}'
 * `vb` (optional) overrides the framing viewBox, in the rig's world units (ground point at 0, 0; y down).
 */
import React from 'react';
import {AbsoluteFill, Composition} from 'remotion';
import {Badger, ZooRig} from '../../../../characters';
import {BADGER_NEUTRAL, ZOO_NEUTRAL} from '../../../perf/state';

export type RefStillProps = {who: 'host' | 'dog'; vb?: string; bg?: string};

/** Default framings (world units), chosen by looking at a render of each rig. */
const VB: Record<RefStillProps['who'], string> = {
	host: '-330 -960 660 660',
	dog: '-250 -475 500 500',
};

export const RefStill: React.FC<RefStillProps> = ({who, vb, bg = '#E6E8EB'}) => {
	const z = ZOO_NEUTRAL;
	const b = BADGER_NEUTRAL;
	return (
		<AbsoluteFill style={{backgroundColor: bg}}>
			<svg width="100%" height="100%" viewBox={vb ?? VB[who]}>
				{who === 'host' ? (
					<ZooRig x={0} y={0} scale={1} view="front" pose={z.pose} poseAmount={z.poseAmount} pointWindup={z.pointWindup} expression={z.expression} mouth={z.mouth} blink={z.blink} browLift={z.browLift} lookX={z.lookX} lookY={z.lookY} headTilt={z.headTilt} breathFrame={0} />
				) : (
					<Badger x={0} y={0} scale={1} view="front" head={b.head} expression={b.expression} blink={b.blink} judge={b.judge} earsBack={b.earsBack} headTilt={b.headTilt} lookX={b.lookX} lookY={b.lookY} />
				)}
			</svg>
		</AbsoluteFill>
	);
};

const defaults: RefStillProps = {who: 'host'};

export const RefStillRoot: React.FC = () => (
	<Composition id="RefStill" component={RefStill} fps={30} width={1536} height={1536} durationInFrames={1} defaultProps={defaults} />
);
