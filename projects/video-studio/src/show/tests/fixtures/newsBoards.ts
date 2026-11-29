/**
 * Synthetic news storyboards for the studio contract and plan tests (made-up names only: FixtureSwap, Example Court,
 * Example Wire). `weeklyLike` follows weeklySkeleton's shape (scripts/daily/lib/weekly-writer.ts): cold open, rundown
 * desk, per story a headline and two desk-bullet scenes, the One Fix, a correction, sources and the cta desk.
 */
import type {ShowScene, ShowSegment, ShowStoryboard, Timeline} from '../../types.ts';
import type {Format} from '../../types.ts';
import {stageShow} from '../../studio/resolve.ts';
import {spansFrames} from '../../timing.ts';
import {planShow, type ShowPlan} from '../../perf/plan.ts';
import type {NewsStudioId, StoryCategory, TopicId} from '../../studio/types.ts';

const SOURCES = [
	{id: 'a', title: 'Example report', url: 'https://news.example.com/a', publisher: 'Example Wire', accessed: '2026-11-24', status: 'verified'},
	{id: 'b', title: 'Example second report', url: 'https://desk.example.com/b', publisher: 'Example Desk', accessed: '2026-11-24', status: 'verified'},
];
const ON: Partial<Record<ShowSegment, Record<string, string | string[]>>> = {
	coldOpen: {kicker: 'Example kicker'},
	headline: {title: 'FixtureSwap reports a drain', loss: '$1.2M'},
	howItWorked: {nodes: ['A key', 'A wallet']},
	badgerRedFlag: {flag: 'One key for everything'},
	zooOneFix: {fix: 'Use a hardware key'},
	scamOfTheWeek: {title: 'Fake support desks', how: 'A fake desk asks for a code', tell: 'Nobody real asks', fix: 'Hang up'},
	correction: {correct: 'It was Tuesday', date: 'Nov 20'},
	sources: {title: 'Sources'},
	outroEndScreen: {explainer: 'Example explainer'},
	desk: {title: 'What happened', bullets: ['Example bullet one', 'Example bullet two']},
};

export const scene = (id: string, segment: ShowSegment, extra: Partial<ShowScene> = {}): ShowScene =>
	({
		id,
		type: segment === 'coldOpen' ? 'hook' : 'talk',
		segment,
		narration: segment === 'beat' ? '' : 'Example Wire reports it [src:a].',
		...(segment === 'beat' ? {minDurationSec: 1} : {}),
		onScreen: {...(ON[segment] ?? {})},
		...(segment === 'howItWorked' ? {diagram: {nodes: ['key', 'wallet']}} : {}),
		...extra,
	}) as ShowScene;

export const board = (scenes: ShowScene[], news: ShowStoryboard['news'], more: Partial<ShowStoryboard> = {}): ShowStoryboard =>
	({version: 1, channel: '_dev', slug: 'studio-plan', lang: 'en', sourceLang: 'en', title: 'Studio plan', fiction: false, scenes, sources: JSON.parse(JSON.stringify(SOURCES)), news, ...more}) as unknown as ShowStoryboard;

/** A timeline with the given frames per scene (default 120); no words, so reveals use their defaults. */
export const timeline = (sb: ShowStoryboard, frames: Record<string, number> = {}, def = 120): Timeline => {
	let at = 0;
	const scenes = sb.scenes.map((s) => {
		const ms = Math.round(((frames[s.id] ?? def) * 1000) / 30);
		const t = {id: s.id, audio: '', startMs: at, durationMs: ms, speechMs: ms, words: [], mouth: []};
		at += ms;
		return t;
	});
	return {version: 1, slug: sb.slug, lang: 'en', mode: 'native', voice: 'im_nicola', speed: 1, model: {file: 'x', sha256: 'x'}, sampleRate: 24000, fps: 30, totalMs: at, scenes, warnings: [], mock: true} as unknown as Timeline;
};

/** planShow as Show.tsx runs it: stageShow's spans and staging. */
export const planNews = (sb: ShowStoryboard, o: {format?: Format; shortId?: string | null; frames?: Record<string, number>; def?: number} = {}): ShowPlan => {
	const tl = timeline(sb, o.frames, o.def);
	const format = o.format ?? 'landscape';
	const staged = stageShow(sb, tl, format, o.shortId ?? null, 30);
	return planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'studio-plan', staged});
};

export type Story = {id: string; category: StoryCategory; stage?: string; studio?: NewsStudioId; backdrop?: TopicId; rekt?: boolean; developing?: boolean};

/** weeklySkeleton's shape: cold open, rundown desk, per story a headline + two desk-bullet scenes, One Fix, correction, sources, cta. */
export const weeklyLike = (stories: Story[], o: {shorts?: boolean; scam?: boolean} = {}): ShowStoryboard => {
	const scenes: ShowScene[] = [scene('s01', 'coldOpen'), scene('s02', 'desk')];
	const listed = stories.map((st, k) => {
		const ids = [`st${k + 1}h`, `st${k + 1}a`, `st${k + 1}b`];
		scenes.push(
			scene(ids[0], 'headline', {
				...(st.rekt ? {rekt: {usd: 1200000, source: 'a'}} : {}),
				onScreen: {title: `FixtureSwap story ${k + 1}`, ...(st.rekt ? {loss: '$1.2M'} : {}), ...(st.developing ? {developing: 'DEVELOPING'} : {})},
			}),
			scene(ids[1], 'desk'),
			scene(ids[2], 'desk'),
		);
		return {incidentId: st.id, sceneIds: ids};
	});
	// Scam of the Week: one scene after the stories, listed like a story (weekly-writer.ts)
	if (o.scam) {
		scenes.push(scene('sotw', 'scamOfTheWeek'));
		listed.push({incidentId: 'scam-week', sceneIds: ['sotw']});
	}
	scenes.push(scene('fix', 'zooOneFix'), scene('cor', 'correction'), scene('src', 'sources'), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}} as Partial<ShowScene>));
	const staging = Object.fromEntries(stories.filter((s) => s.studio || s.backdrop).map((s) => [s.id, {...(s.studio ? {studio: s.studio} : {}), ...(s.backdrop ? {backdrop: s.backdrop} : {})}]));
	return board(
		scenes,
		{
			format: 'weekly-roundup',
			incidentIds: [...stories.map((s) => s.id), ...(o.scam ? ['scam-week'] : [])],
			stories: listed,
			categories: {...Object.fromEntries(stories.map((s) => [s.id, s.category])), ...(o.scam ? {'scam-week': 'scam'} : {})},
			stages: Object.fromEntries(stories.filter((s) => s.stage).map((s) => [s.id, s.stage as string])),
			...(Object.keys(staging).length ? {staging} : {}),
			developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'},
		} as ShowStoryboard['news'],
		o.shorts ? {shorts: [{id: 'short1', title: 'Short', sceneIds: listed[0].sceneIds}]} as Partial<ShowStoryboard> : {},
	);
};
