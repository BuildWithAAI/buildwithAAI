/**
 * <StoryBackdrop/>: the picture on the wall-size screen for the story on air. One construction (construction.tsx:
 * sky bands, far city, horizon, ground, posts), five pictures now: NEUTRAL (the channel's own, for the open and the
 * close, and the fallback for a topic without a picture) and one per topic. `hero={false}` draws the calm base only:
 * a story card is up and the picture steps back.
 *
 * Change on a story cut (later, in the engine): the base never moves; the story object wipes. A hard-edged wipe that
 * travels from the anchor's side outward over about 12 frames, clipping the old object away and the new one in
 * (a clipPath on the hero group; no cross-fade, so no opacity tint ever shows, ART_GUIDE CV1/MO16).
 */
import React from 'react';
import {DETAIL, OUTLINE, R} from '../tokens';
import type {Wall} from '../walls';
import {FarCity, Ground, Posts, Sky} from './construction';
import {HERO_ART, placeHero, type StoryTopic} from './heroArt';
import {NeutralCity, NeutralSky} from './Neutral';
import {HackHero} from './Hack';
import {CourtsHero} from './Courts';
import {LaunchHero} from './Launch';
import {OpsecHero} from './Opsec';
import type {HeroProps} from '../draw';

export type TopicId = 'neutral' | StoryTopic;
export const TOPICS: readonly TopicId[] = ['neutral', 'hack', 'courts', 'launch', 'opsec'];

export const HEROES: Record<StoryTopic, React.FC<HeroProps>> = {
	hack: HackHero,
	courts: CourtsHero,
	launch: LaunchHero,
	opsec: OpsecHero,
};

/** The house line widths and corner radii for a hero drawn at scale k (ART_GUIDE SL5, SL12: divided by scale). */
export const heroProps = (k: number): HeroProps => ({sw: OUTLINE / k, dw: DETAIL / k, r: {s: R.s / k, m: R.m / k, l: R.l / k}});

export const StoryBackdrop: React.FC<{topic: TopicId; wall: Wall; hero?: boolean}> = ({topic, wall, hero = true}) => {
	const Hero = topic === 'neutral' ? null : HEROES[topic];
	const at = topic === 'neutral' || !wall.bay ? null : placeHero(wall.bay, HERO_ART[topic], wall.W);
	return (
		<g data-backdrop={topic}>
			<Sky wall={wall} />
			{topic === 'neutral' ? <NeutralSky wall={wall} /> : null}
			<FarCity wall={wall} />
			<Ground wall={wall} />
			{topic === 'neutral' && hero ? <NeutralCity wall={wall} /> : null}
			{Hero && at && hero ? (
				<g transform={`translate(${at.x} ${at.y}) scale(${at.k})`}>
					<Hero {...heroProps(at.k)} />
				</g>
			) : null}
			<Posts wall={wall} />
		</g>
	);
};
