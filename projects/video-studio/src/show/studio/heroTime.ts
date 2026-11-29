/**
 * Hero time (pure; SPEC §7.3, D20, R1-B1): how long each story's picture is on screen uncovered, in landscape.
 *  - A frame counts when the scene's camera frames the story picture (framesHero, not full frame), the backdrop wipe
 *    (if any) has finished (local >= WIPE_FRAMES), and no card is up (no card, or local < cardEnterAt on a held
 *    scene; an unheld card scene hides the hero for the whole scene). The lower third and tag row are not cover.
 *  - A story is the incident of a listed or fallback scene (R2, R2f); an R4 scene (One Fix, correction, Scam of the
 *    Week unlisted) is a story of its own. Only stories with a drawn topic count: the neutral backdrop is not a story
 *    picture. A story all of whose scenes are full frame (e.g. a listed Scam of the Week, which inherits the previous
 *    backdrop under §3) has no picture of its own and is not counted. Any other story with a drawn topic is counted,
 *    even when no camera of it frames the picture: it then scores 0 frames and gets staging.heroShort.
 *  - Runs continue across consecutive scenes of the same story; anything else ends them.
 */
import type {Issue} from '../types.ts';
import type {ShowPlan} from '../perf/plan.ts';
import {HOME_TOPIC, type TopicId} from './types.ts';
import {HERO_MIN_RUN, WIPE_FRAMES} from './wipe.ts';

export type HeroRun = {story: string; topic: TopicId; sceneId: string; frames: number};

/** The story a scene belongs to for hero time, or null (head, tail, outro, beats, middles, podcast). */
const storyOf = (s: ShowPlan['scenes'][number]['staging']): string | null => {
	if (s.rule === 'listed' || s.rule === 'fallback') return s.storyKey;
	if (s.rule === 'segment') return `${s.category}:${s.sceneId}`;
	return null;
};

/** Per story with a drawn topic: its longest uncovered run (frames) and the scene that run starts in. Landscape only. */
export const heroRuns = (plan: ShowPlan): HeroRun[] => {
	if (plan.format !== 'landscape') return [];
	const framed = new Set<string>();
	plan.scenes.forEach((p) => {
		const story = storyOf(p.staging);
		if (story !== null && !p.cam.full) framed.add(story);
	});
	const best = new Map<string, HeroRun>();
	let run: HeroRun | null = null;
	plan.spans.forEach((span, k) => {
		const p = plan.scenes[k];
		const story = storyOf(p.staging);
		if (story === null || p.staging.topic === HOME_TOPIC || !framed.has(story)) {
			run = null;
			return;
		}
		if (!best.has(story)) best.set(story, {story, topic: p.staging.topic, sceneId: span.id, frames: 0});
		if (run && run.story !== story) run = null;
		for (let local = 0; local < span.durationInFrames; local++) {
			const wiping = p.staging.wipeFrom !== null && local < WIPE_FRAMES;
			const covered = p.hasCard && (p.cardEnterAt === null || local >= p.cardEnterAt);
			if (!p.cam.framesHero || p.cam.full || wiping || covered) {
				run = null;
				continue;
			}
			if (!run) run = {story, topic: p.staging.topic, sceneId: span.id, frames: 0};
			run.frames++;
			const b = best.get(story) as HeroRun;
			if (run.frames > b.frames) best.set(story, {...run});
		}
	});
	return [...best.values()];
};

/** staging.heroShort for every story whose picture never reads for HERO_MIN_RUN frames in a row (plan.issues). */
export const heroShortIssues = (plan: ShowPlan): Issue[] =>
	heroRuns(plan)
		.filter((r) => r.frames < HERO_MIN_RUN)
		.map((r) => ({
			level: 'warning',
			code: 'staging.heroShort',
			where: r.sceneId,
			msg: `story ${r.story} shows its ${r.topic} picture uncovered for at most ${r.frames} frames in a row (needs ${HERO_MIN_RUN}): a scene is too short to hold it before its card`,
		}));
