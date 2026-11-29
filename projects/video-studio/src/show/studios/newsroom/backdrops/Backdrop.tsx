/**
 * <Backdrop/>: the story picture on one story screen. ONE construction for every topic:
 *   sky (ice)  >  ground band under the horizon (lilac)  >  hero motif
 * Round D (owner, 2026-11-29): the picture lives on the set's story screens, restyled for the coloured room (an ice
 * sky instead of the old off-white wall, so the picture is no longer the brightest block in the frame). `topic` picks
 * the hero; the screen, horizon, palette and level of detail never change with the story. The old far layer of grey
 * silhouettes is gone: the video wall's skyline is the room's far layer now (skyline.ts).
 *
 * Changing the story: each screen is swept left to right with a hard edge (set.tsx StoryScreens, wipe.ts). No fades,
 * no blur.
 */
import React from 'react';
import type {Lang} from '../../../../episode/types';
import {useUid} from '../../../set/shapes';
import type {Cell, Rect} from '../studio';
import {D, N} from '../tokens';
import type {Topic} from './topics';
import {CourtsHero, HackHero, LaunchHero, NeutralHero, OpsecHero, type HeroProps} from './heroes';
import {InCell} from './kit';

const HEROES: Record<Topic, React.FC<HeroProps>> = {neutral: NeutralHero, hack: HackHero, courts: CourtsHero, launch: LaunchHero, opsec: OpsecHero};

export type BackdropProps = {
	topic: Topic;
	/** The screen's picture area (stage units). */
	screen: Rect;
	/** The hero's cell on this screen (studio.ts heroCellIn). */
	hero: Cell;
	/** Off while a card covers the screen. */
	showHero?: boolean;
	lang: Lang;
};

export const Backdrop: React.FC<BackdropProps> = ({topic, screen, hero, showHero = true, lang}) => {
	const id = useUid('pic');
	const Hero = HEROES[topic];
	return (
		<g data-part="backdrop" data-topic={topic}>
			<clipPath id={id}>
				<rect x={screen.x} y={screen.y} width={screen.w} height={screen.h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				<rect x={screen.x} y={screen.y} width={screen.w} height={screen.h} fill={D.screenSky} />
				<rect x={screen.x} y={hero.horizon} width={screen.w} height={screen.y + screen.h - hero.horizon} fill={D.screenGround} />
				<path d={`M ${screen.x} ${hero.horizon} H ${screen.x + screen.w}`} stroke={N.ink} strokeWidth={2.5} />
				{showHero ? (
					<InCell cell={hero}>
						{/* the channel's name is the strap chip (landscape) and the desk mark (Short), never on a screen */}
						<Hero name={null} lang={lang} />
					</InCell>
				) : null}
			</g>
		</g>
	);
};
