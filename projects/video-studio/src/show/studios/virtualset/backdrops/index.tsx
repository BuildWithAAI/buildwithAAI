/**
 * <StoryBackdrop/>: the picture on the wall-size screen for the story on air. One construction (construction.tsx:
 * sky bands, far city, horizon, ground, posts), five pictures now: NEUTRAL (the channel's own, for the open and the
 * close, and the fallback for a topic without a picture) and one per topic. `heroHidden` draws the calm base only:
 * a story card is up and the picture steps back (the NEUTRAL sun and cloud stay, as before).
 *
 * Change of topic within the studio (SPEC §8.2): the base never moves; the topic layers wipe. A hard-edged wipe over
 * WIPE_FRAMES travels from the anchor's side outward across the bay (from the first post to the frame edge; the whole
 * width where the wall has no bay): the new topic inside a clip left of the edge, the old one right of it. Both
 * NEUTRAL depths (sun and cloud under the far city, towers over the ground) take the same clip. No cross-fade, so no
 * opacity tint ever shows (ART_GUIDE CV1/MO16); the edge is rounded to whole px.
 */
import React from 'react';
import {DETAIL, OUTLINE, R} from '../tokens';
import type {Wall} from '../walls';
import {useUid} from '../../../set/shapes';
import {wipeProgress} from '../../../studio/wipe';
import type {BackdropState, TopicId} from '../../../studio/types';
import {FarCity, Ground, Posts, Sky} from './construction';
import {HERO_ART, placeHero, type StoryTopic} from './heroArt';
import {NeutralCity, NeutralSky} from './Neutral';
import {HackHero} from './Hack';
import {CourtsHero} from './Courts';
import {LaunchHero} from './Launch';
import {OpsecHero} from './Opsec';
import type {HeroProps} from '../draw';

export type {TopicId};
export const TOPICS: readonly TopicId[] = ['neutral', 'hack', 'courts', 'launch', 'opsec'];

export const HEROES: Record<StoryTopic, React.FC<HeroProps>> = {
	hack: HackHero,
	courts: CourtsHero,
	launch: LaunchHero,
	opsec: OpsecHero,
};

/** The house line widths and corner radii for a hero drawn at scale k (ART_GUIDE SL5, SL12: divided by scale). */
export const heroProps = (k: number): HeroProps => ({sw: OUTLINE / k, dw: DETAIL / k, r: {s: R.s / k, m: R.m / k, l: R.l / k}});

/** What one topic draws over the base, in two depths: `sky` under the far city, `ground` over the ground plane. */
const TopicLayer: React.FC<{topic: TopicId; wall: Wall; heroHidden: boolean; depth: 'sky' | 'ground'}> = ({topic, wall, heroHidden, depth}) => {
	if (depth === 'sky') return topic === 'neutral' ? <NeutralSky wall={wall} /> : null;
	if (heroHidden) return null;
	if (topic === 'neutral') return <NeutralCity wall={wall} />;
	if (!wall.bay) return null;
	const Hero = HEROES[topic];
	const at = placeHero(wall.bay, HERO_ART[topic], wall.W);
	return (
		<g transform={`translate(${at.x} ${at.y}) scale(${at.k})`}>
			<Hero {...heroProps(at.k)} />
		</g>
	);
};

export const StoryBackdrop: React.FC<{backdrop: BackdropState; wall: Wall; heroHidden?: boolean}> = ({backdrop, wall, heroHidden = false}) => {
	const near = useUid('vswipe');
	const far = useUid('vswipe');
	const {to, from} = backdrop;
	const p = from === null || from === to ? 1 : wipeProgress(backdrop.local);
	const x0 = wall.bay && wall.posts.length ? wall.posts[0] : 0;
	const edge = Math.round(x0 + (wall.W - x0) * p);
	const layer = (depth: 'sky' | 'ground') =>
		p >= 1 || from === null ? (
			<TopicLayer topic={to} wall={wall} heroHidden={heroHidden} depth={depth} />
		) : (
			<>
				<g clipPath={`url(#${far})`}>
					<TopicLayer topic={from} wall={wall} heroHidden={heroHidden} depth={depth} />
				</g>
				<g clipPath={`url(#${near})`}>
					<TopicLayer topic={to} wall={wall} heroHidden={heroHidden} depth={depth} />
				</g>
			</>
		);
	return (
		<g data-backdrop={to}>
			{p < 1 && from !== null ? (
				<defs>
					<clipPath id={near}>
						<rect x={-wall.W} y={-wall.H} width={edge + wall.W} height={3 * wall.H} />
					</clipPath>
					<clipPath id={far}>
						<rect x={edge} y={-wall.H} width={2 * wall.W} height={3 * wall.H} />
					</clipPath>
				</defs>
			) : null}
			<Sky wall={wall} />
			{layer('sky')}
			<FarCity wall={wall} />
			<Ground wall={wall} />
			{layer('ground')}
			<Posts wall={wall} />
		</g>
	);
};
