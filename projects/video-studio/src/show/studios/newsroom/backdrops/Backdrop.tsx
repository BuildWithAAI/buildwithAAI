/**
 * <Backdrop/>: the story picture on the wall. ONE construction for every topic:
 *   sky (off-white)  >  far layer (flat light-grey silhouettes)  >  ground band under the horizon  >  hero motif
 * `topic` picks the drawings; everything else (picture area, horizon, hero cell, palette, line weights) comes from the
 * studio spec and the shot, and never changes with the story.
 *
 * Changing the story: a hard-edged wipe, panel by panel (set.tsx StoryWall, wipe.ts). Two <Backdrop/>s are stacked and
 * the new one is revealed through a clip rect that sweeps left to right across each panel in turn (the story panel
 * first, then the two anchors' panels; 8 frames per panel, 2 frames apart), behind the fixed frame, mullions, chairs
 * and anchors. The far layer is grey on off-white in every topic, so the wipe's edge shows in all three panels.
 * No fades, no blur.
 */
import React from 'react';
import type {Lang} from '../../../../episode/types';
import {useUid} from '../../../set/shapes';
import type {Format} from '../../../types';
import type {Cell, StudioSpec} from '../studio';
import {N} from '../tokens';
import {FarLayer} from './far';
import {farLandscape, farVertical, type Topic} from './farData';
import {CourtsHero, HackHero, LaunchHero, NeutralHero, OpsecHero, type HeroProps} from './heroes';
import {InCell} from './kit';

const HEROES: Record<Topic, React.FC<HeroProps>> = {neutral: NeutralHero, hack: HackHero, courts: CourtsHero, launch: LaunchHero, opsec: OpsecHero};

export type BackdropProps = {
	topic: Topic;
	format: Format;
	spec: StudioSpec;
	/** The hero's cell in this shot (studio.ts heroCell). */
	hero: Cell;
	/** Off while a story board covers the story panel. */
	showHero?: boolean;
	/** Neutral only: the channel name on the wall (null when the desk plaque carries it, or the channel has none). */
	wallName: string | null;
	lang: Lang;
};

export const Backdrop: React.FC<BackdropProps> = ({topic, format, spec, hero, showHero = true, wallName, lang}) => {
	const id = useUid('pic');
	const {wall} = spec;
	const Hero = HEROES[topic];
	const far = format === 'landscape' ? farLandscape(topic, hero) : farVertical(topic, hero);
	return (
		<g data-part="backdrop" data-topic={topic}>
			<clipPath id={id}>
				<rect x={wall.x} y={wall.y} width={wall.w} height={wall.h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				<rect x={wall.x} y={wall.y} width={wall.w} height={wall.h} fill={N.offWhite} />
				{/* a Short's card covers the picture: no far shape peeks out beside it (C2) */}
				{format === 'vertical' && !showHero ? null : <FarLayer shapes={far.shapes} clips={far.clips} />}
				<rect x={wall.x} y={hero.horizon} width={wall.w} height={wall.y + wall.h - hero.horizon} fill={N.bg} />
				<path d={`M ${wall.x} ${hero.horizon} H ${wall.x + wall.w}`} stroke={N.bgShade} strokeWidth={3} />
				{showHero ? (
					<InCell cell={hero}>
						<Hero name={wallName} lang={lang} />
					</InCell>
				) : null}
			</g>
		</g>
	);
};
