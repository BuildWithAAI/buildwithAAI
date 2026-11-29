/**
 * HeroProbe (dev only): one story object alone, at scale 1, on a flat ground, with the hero box's origin at
 * (PROBE.ox, PROBE.oy). A pixel scan of this frame gives the art's real extent, outline and ground shadow included;
 * those numbers are HERO_ART in backdrops/heroArt.ts. Re-measure whenever a story object is redrawn:
 *
 *   npx remotion still <bundle> VirtualSetHeroProbe out.png --props='{"topic":"courts"}'
 *   then take the bounding box of every pixel that is not the flat ground colour and subtract the origin.
 */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {T} from '../tokens';
import {heroProps, HEROES} from '../backdrops';
import type {StoryTopic} from '../backdrops/heroArt';

export const PROBE = {w: 1500, h: 760, ox: 200, oy: 100} as const;

export const HeroProbe: React.FC<{topic: StoryTopic}> = ({topic}) => {
	const Hero = HEROES[topic];
	return (
		<AbsoluteFill style={{backgroundColor: T.sky}}>
			<svg width={PROBE.w} height={PROBE.h} viewBox={`0 0 ${PROBE.w} ${PROBE.h}`}>
				<g transform={`translate(${PROBE.ox} ${PROBE.oy})`}>
					<Hero {...heroProps(1)} />
				</g>
			</svg>
		</AbsoluteFill>
	);
};
