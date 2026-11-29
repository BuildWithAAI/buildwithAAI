/**
 * The sample story picture the lab hands a design (LabFrame.story): the production newsroom's picture construction at
 * its round-C look (off-white sky, light ground band under a horizon, the HACK hero motif: an open vault), fitted to the
 * design's story box and clipped to it. Stage units. It stands in for whatever story is on air; the real pictures will
 * follow the winning design.
 */
import React from 'react';
import {useUid} from '../../set/shapes';
import {HackHero} from '../../studios/newsroom/backdrops/heroes';
import {InCell} from '../../studios/newsroom/backdrops/kit';
import {N} from '../../studios/newsroom/tokens';
import type {Rect} from './types';

/** Hero drawings are 590 wide and at most 392 tall (heroes.tsx). */
const HERO_W = 590;
const HERO_H = 400;

export const StoryPicture: React.FC<{box: Rect}> = ({box}) => {
	const id = useUid('labpic');
	const horizon = box.y + box.h * 0.82;
	const k = Math.min((box.w * 0.9) / HERO_W, ((horizon - box.y) * 0.86) / HERO_H);
	const w = HERO_W * k;
	return (
		<g data-part="labStory">
			<clipPath id={id}>
				<rect x={box.x} y={box.y} width={box.w} height={box.h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				<rect x={box.x} y={box.y} width={box.w} height={box.h} fill={N.offWhite} />
				<rect x={box.x} y={horizon} width={box.w} height={box.y + box.h - horizon} fill={N.bg} />
				<path d={`M ${box.x} ${horizon} H ${box.x + box.w}`} stroke={N.bgShade} strokeWidth={3} />
				<InCell cell={{x: box.x + (box.w - w) / 2, w, horizon, k}}>
					<HackHero />
				</InCell>
			</g>
		</g>
	);
};
