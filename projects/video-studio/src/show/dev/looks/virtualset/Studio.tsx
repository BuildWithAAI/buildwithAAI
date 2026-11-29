/**
 * <Studio/>: the virtual set through one camera. Back to front: the story backdrop (the wall-size screen), Badger's
 * seat, Zoo and Badger (the shared rigs, read-only, ONE scale, never recoloured), the anchor desk. Graphics are the
 * children, drawn on top in frame px.
 *
 * There is no chair behind Zoo and no wall panel: what sits behind his dark clothes is the backdrop's own light zone
 * (ART_GUIDE CV4b), designed into every picture. Badger keeps his own seat: its grey back is the darker shape his
 * white head needs (CV4a), whatever the story.
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {Badger, ZooRig} from '../../../../characters';
import {STAGE} from '../../../layout/stage';
import {BadgerChair} from '../../../set/props';
import {BADGER_NEUTRAL, ZOO_NEUTRAL, type BadgerState, type ZooState} from '../../../perf/state';
import type {Cam} from '../../../studios/virtualset/cameras';
import {T} from '../../../studios/virtualset/tokens';
import {StoryBackdrop, type TopicId} from '../../../studios/virtualset/backdrops';
import type {Wall} from '../../../studios/virtualset/walls';
import {AnchorDesk} from '../../../studios/virtualset/set/AnchorDesk';

export type StudioProps = {
	cam: Cam;
	topic: TopicId;
	wall: Wall;
	/** false: a story card is up, the story object steps back. */
	hero?: boolean;
	zoo?: Partial<ZooState>;
	badger?: Partial<BadgerState>;
	/** false: nothing lies on the desk top (a Short keeps it free for the captions). */
	papers?: boolean;
	children?: React.ReactNode;
};

export const Studio: React.FC<StudioProps> = ({cam, topic, wall, hero = true, zoo, badger, papers = true, children}) => {
	const st = STAGE[cam.format];
	const inner = `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;
	const hasZoo = cam.cast.includes('zoo');
	const hasBadger = cam.cast.includes('badger');
	const z: ZooState = {...ZOO_NEUTRAL, ...zoo};
	const b: BadgerState = {...BADGER_NEUTRAL, ...badger};
	// the desk runs past both frame edges in every shot
	const x0 = (-200 - cam.tx) / cam.S;
	const x1 = (cam.W + 200 - cam.tx) / cam.S;
	return (
		<AbsoluteFill style={{backgroundColor: T.sky}}>
			<svg width={cam.W} height={cam.H} viewBox={`0 0 ${cam.W} ${cam.H}`} style={{position: 'absolute', left: 0, top: 0}}>
				<StoryBackdrop backdrop={{to: topic, from: null, local: 0}} wall={wall} heroHidden={!hero} />
				{hasBadger ? (
					<g transform={inner}>
						<BadgerChair st={st} />
					</g>
				) : null}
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
						x={cam.tx + st.badger.x * cam.S}
						y={cam.ty + st.badger.y * cam.S}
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
					<AnchorDesk x0={x0} x1={x1} zoo={hasZoo} badgerX={hasBadger ? st.badger.x : null} papers={papers} />
				</g>
			</svg>
			{children}
		</AbsoluteFill>
	);
};
