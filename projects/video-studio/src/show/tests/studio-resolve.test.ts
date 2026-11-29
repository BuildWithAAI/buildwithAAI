/** News-studio staging (studio/resolve.ts), the §4.2 codes, the tag labels and applyForcedCuts (SPEC §3, §4, D18, D21; T4). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Issue, ShowScene, ShowSegment, ShowStoryboard, Timeline} from '../types.ts';
import {applyForcedCuts, episodeSpans, shortSpans, spansFrames} from '../timing.ts';
import {neededLabels, validateShowStoryboard} from '../validate.ts';
import {EN_SHOW_UI} from '../ui.ts';
import {stageShow} from '../studio/resolve.ts';
import {categoryFromIncident, topicFor} from '../studio/categories.ts';
import {OUTRO_STUDIO, RESTYLED_STUDIOS, STORY_CATEGORIES, STORY_STAGES, type SceneStaging, type Staged, type StoryCategory} from '../studio/types.ts';
import {clone, fixture, mock, roundC} from './helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures', 'studio-resolve');
const SNAP = join(HERE, 'fixtures', 'plan-snapshots', 'inputs');
const json = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

// --- synthetic storyboards (made-up names only) ---------------------------------------------------------------

const SOURCES = [
	{id: 'a', title: 'Example report', url: 'https://news.example.com/a', publisher: 'Example Wire', accessed: '2026-11-24', status: 'verified'},
	{id: 'b', title: 'Example second report', url: 'https://desk.example.com/b', publisher: 'Example Desk', accessed: '2026-11-24', status: 'verified'},
];
const ON: Partial<Record<ShowSegment, Record<string, string | string[]>>> = {
	coldOpen: {kicker: 'Example kicker'},
	headline: {title: 'FixtureSwap reports a drain'},
	howItWorked: {nodes: ['A key', 'A wallet']},
	badgerRedFlag: {flag: 'One key for everything'},
	zooOneFix: {fix: 'Use a hardware key'},
	scamOfTheWeek: {title: 'Fake support desks'},
	correction: {correct: 'It was Tuesday', date: 'Nov 20'},
	outroEndScreen: {explainer: 'Example explainer'},
	desk: {title: 'What happened', bullets: ['Example bullet']},
};
const scene = (id: string, segment: ShowSegment, extra: Partial<ShowScene> = {}): ShowScene =>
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
const board = (scenes: ShowScene[], news: ShowStoryboard['news'], more: Partial<ShowStoryboard> = {}): ShowStoryboard =>
	({version: 1, channel: '_dev', slug: 'studio-test', lang: 'en', sourceLang: 'en', title: 'Studio test', fiction: false, scenes, sources: clone(SOURCES), news, ...more}) as unknown as ShowStoryboard;

/** A timeline with the given frames per scene (default 120 = 4 s); frame counts are multiples of 3 so ms are whole. */
const timeline = (sb: ShowStoryboard, frames: Record<string, number> = {}): Timeline => {
	let at = 0;
	const scenes = sb.scenes.map((s) => {
		const ms = Math.round(((frames[s.id] ?? 120) * 1000) / 30);
		const t = {id: s.id, audio: '', startMs: at, durationMs: ms, speechMs: ms, words: [], mouth: []};
		at += ms;
		return t;
	});
	return {version: 1, slug: sb.slug, lang: 'en', mode: 'native', voice: 'im_nicola', speed: 1, model: {file: 'x', sha256: 'x'}, sampleRate: 24000, fps: 30, totalMs: at, scenes, warnings: [], mock: true} as unknown as Timeline;
};
const stage = (sb: ShowStoryboard, o: {format?: 'landscape' | 'vertical'; shortId?: string | null; frames?: Record<string, number>} = {}): Staged =>
	stageShow(sb, timeline(sb, o.frames), o.format ?? 'landscape', o.shortId ?? null, 30);
const by = (st: Staged): Record<string, SceneStaging> => Object.fromEntries(st.scenes.map((s) => [s.sceneId, s]));
const pick = (s: SceneStaging) => ({studio: s.studio, topic: s.topic, tag: s.tag, rule: s.rule});
const val = (sb: ShowStoryboard, o: {short?: boolean; shortId?: string} = {}): Issue[] => validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-test', lang: 'en', short: false, ...o});
const msgs = (issues: Issue[], code: string): string[] => issues.filter((i) => i.code === code).map((i) => `${i.where}: ${i.msg}`);

/** A weekly-shaped news storyboard: cold open, rundown, then the given stories (headline + desk each), then (with `tail`) One Fix, sources, cta. */
const weekly = (stories: Array<[id: string, cat: StoryCategory, stage?: string]>, extra: Partial<NonNullable<ShowStoryboard['news']>> = {}, tail = true): ShowStoryboard => {
	const scenes: ShowScene[] = [scene('s01', 'coldOpen'), scene('s02', 'desk')];
	const listed = stories.map(([id], k) => {
		const ids = [`s${k + 1}h`, `s${k + 1}d`];
		scenes.push(scene(ids[0], 'headline'), scene(ids[1], 'desk'));
		return {incidentId: id, sceneIds: ids};
	});
	if (tail) scenes.push(scene('fix', 'zooOneFix'), scene('src', 'sources'), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}}));
	return board(scenes, {
		format: 'weekly-roundup',
		incidentIds: stories.map(([id]) => id),
		stories: listed,
		categories: Object.fromEntries(stories.map(([id, c]) => [id, c])),
		...(stories.some((s) => s[2]) ? {stages: Object.fromEntries(stories.filter((s) => s[2]).map(([id, , st]) => [id, st as string]))} : {}),
		asOf: '2026-11-28T12:00:00Z',
		...extra,
	});
};

// --- §3 table and category functions ---------------------------------------------------------------------------

const TABLE: Array<[StoryCategory, string, string, string | null, string | undefined]> = [
	['hack', 'opsroom', 'hack', 'tagHack', undefined],
	['scam', 'opsroom', 'neutral', 'tagScam', undefined],
	['ai-security', 'opsroom', 'neutral', 'tagAiSecurity', undefined],
	['opsec-tip', 'virtualset', 'opsec', 'tagOpsecTip', undefined],
	['regulation', 'newsroom', 'neutral', 'tagRegulation', 'passed'],
	['enforcement', 'newsroom', 'courts', 'tagEnforcement', 'decided'],
	['launch', 'virtualset', 'launch', 'tagLaunch', 'live'],
	['company', 'newsroom', 'neutral', 'tagCompany', undefined],
	['correction', 'newsroom', 'neutral', 'tagCorrection', undefined],
	['neutral', 'newsroom', 'neutral', null, undefined],
];

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: every §3 row routes a listed story to its studio, backdrop and tag; head scenes go home', () => roundC(() => {
	assert.equal(TABLE.length, STORY_CATEGORIES.length);
	for (const [cat, studio, topic, tag, st] of TABLE) {
		const s = by(stage(weekly([['inc-a', cat, st]])));
		assert.deepEqual(pick(s.s1h), {studio, topic, tag, rule: 'listed'}, cat);
		assert.deepEqual(pick(s.s1d), {studio, topic, tag, rule: 'listed'}, cat);
		assert.equal(s.s1h.category, cat);
		assert.equal(s.s1h.storyKey, 'inc-a');
		assert.deepEqual(pick(s.s01), {studio: 'newsroom', topic: 'neutral', tag: null, rule: 'head'});
		assert.deepEqual(pick(s.s02), {studio: 'newsroom', topic: 'neutral', tag: null, rule: 'head'});
		assert.equal(s.s1h.studioChange, studio !== 'newsroom', cat);
		// sources and cta come after the last story: tail, home
		assert.deepEqual(pick(s.cta), {studio: 'newsroom', topic: 'neutral', tag: null, rule: 'tail'});
	}
	assert.deepEqual(
		['tagHack', 'tagScam', 'tagAiSecurity', 'tagOpsecTip', 'tagRegulation', 'tagEnforcement', 'tagLaunch', 'tagCompany', 'tagCorrection'].map((k) => EN_SHOW_UI[k as 'tagHack']),
		['INCIDENT', 'SCAM WATCH', 'AI SECURITY', 'OPSEC TIP', 'REGULATION', 'ENFORCEMENT', 'LAUNCHES', 'INDUSTRY', 'CORRECTION'],
	);
}));

test('resolve: topicFor gives courts and launch art only at a final stage; a missing or unknown stage is the least final', () => {
	// repair round 2: only a court's decision gets the courthouse; a passed rule and a settlement get the plain wall
	const finals: Partial<Record<StoryCategory, [string[], string]>> = {regulation: [[], 'courts'], enforcement: [['decided'], 'courts'], launch: [['announced', 'live'], 'launch']};
	for (const [cat, [fin, art]] of Object.entries(finals) as Array<[StoryCategory, [string[], string]]>) {
		for (const st of STORY_STAGES) assert.equal(topicFor(cat, st), fin.includes(st) ? art : 'neutral', `${cat} ${st}`);
		assert.equal(topicFor(cat), 'neutral', `${cat} without a stage`);
		assert.equal(topicFor(cat, 'rumoured'), 'neutral', `${cat} unknown stage`);
	}
	// a stage never changes a category without stages
	assert.equal(topicFor('hack', 'proposed'), 'hack');
	assert.equal(topicFor('opsec-tip'), 'opsec');
	// end to end: a proposal stays neutral
	assert.equal(by(stage(weekly([['inc-a', 'regulation', 'proposed']]))).s1h.topic, 'neutral');
	assert.equal(by(stage(weekly([['inc-a', 'regulation']]))).s1h.topic, 'neutral');
});

test('resolve: categoryFromIncident covers every radar type (classify.py) and every general-lane category', () => {
	const crypto: Record<string, StoryCategory> = {exploit: 'hack', phishing: 'scam', drainer: 'scam', rug: 'hack', 'key-compromise': 'hack', 'social-engineering': 'scam', bridge: 'hack', oracle: 'hack', governance: 'hack', other: 'hack'};
	const ai: Record<string, StoryCategory> = {
		'prompt-injection': 'ai-security',
		'ai-agent-exploit': 'ai-security',
		'malicious-ai-tool': 'ai-security',
		'model-supply-chain': 'ai-security',
		'ai-data-exposure': 'ai-security',
		'ai-assisted-attack': 'ai-security',
		'deepfake-fraud': 'scam',
		'ai-phishing': 'scam',
		'ai-washing': 'company',
	};
	for (const [type, cat] of Object.entries(crypto)) assert.equal(categoryFromIncident({lane: 'crypto', type}), cat, type);
	for (const [type, cat] of Object.entries(ai)) assert.equal(categoryFromIncident({lane: 'ai', type}), cat, type);
	for (const c of ['regulation', 'enforcement', 'launch', 'company']) assert.equal(categoryFromIncident({lane: 'general', type: 'other', category: c}), c, c);
	assert.equal(categoryFromIncident({lane: 'general', type: 'exploit'}), 'neutral');
	assert.equal(categoryFromIncident({type: 'unheard-of'}), 'neutral');
});

// --- rule order -------------------------------------------------------------------------------------------------

/** A one-story daily without news.stories: cold open, headline, One Fix, beat, outro. */
const daily = (): ShowStoryboard =>
	board([scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'zooOneFix'), scene('s04', 'beat'), scene('s05', 'outroEndScreen')], {
		format: 'daily-short',
		incidentIds: ['inc-x', 'inc-a'],
		categories: {'inc-a': 'hack'},
	});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: without news.stories, R5 sends the outro to the virtual set and R4 the One Fix; R2f takes the first categorized incident', () => roundC(() => {
	const s = by(stage(daily()));
	assert.deepEqual(pick(s.s01), {studio: 'opsroom', topic: 'hack', tag: 'tagHack', rule: 'fallback'});
	assert.deepEqual(pick(s.s02), {studio: 'opsroom', topic: 'hack', tag: 'tagHack', rule: 'fallback'});
	assert.equal(s.s02.storyKey, 'inc-a', 'inc-x has no category, so the fallback is inc-a');
	assert.deepEqual(pick(s.s03), {studio: 'virtualset', topic: 'opsec', tag: 'tagOpsecTip', rule: 'segment'});
	assert.deepEqual(pick(s.s04), {studio: 'virtualset', topic: 'opsec', tag: 'tagOpsecTip', rule: 'beat'}, 'a beat keeps the previous span');
	assert.deepEqual(pick(s.s05), {studio: 'virtualset', topic: 'neutral', tag: null, rule: 'outro'});
	assert.equal(s.s05.category, null);
	// a listed outro still reaches the outro rule (R5 before R2)
	const listed = daily();
	listed.news = {...listed.news, format: 'weekly-roundup', stories: [{incidentId: 'inc-a', sceneIds: ['s02', 's05']}]};
	assert.equal(by(stage(listed)).s05.rule, 'outro');
	// a beat at frame 0 takes the next span's place
	const lead = board([scene('b0', 'beat'), ...daily().scenes], daily().news);
	assert.deepEqual(pick(by(stage(lead)).b0), {studio: 'opsroom', topic: 'hack', tag: 'tagHack', rule: 'beat'});
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: a weekly-roundup without stories never falls back; the no-stories label stays on every frame but a tagless cold open', () => roundC(() => {
	const sb = clone(fixture());
	sb.news = {...sb.news, categories: {'inc-fixtureswap': 'hack'}};
	const st = stageShow(sb, mock(sb), 'landscape', null, 30);
	const s = by(st);
	assert.ok(!st.scenes.some((x) => x.rule === 'fallback' || x.rule === 'listed'));
	assert.deepEqual(pick(s.s02), {studio: 'newsroom', topic: 'neutral', tag: null, rule: 'head'});
	assert.deepEqual(pick(s.s05), {studio: 'virtualset', topic: 'opsec', tag: 'tagOpsecTip', rule: 'segment'});
	assert.deepEqual(pick(s.s06), {studio: 'opsroom', topic: 'neutral', tag: 'tagScam', rule: 'segment'});
	assert.deepEqual(pick(s.s07), {studio: 'newsroom', topic: 'neutral', tag: 'tagCorrection', rule: 'segment'});
	assert.deepEqual(pick(s.s09), {studio: 'virtualset', topic: 'neutral', tag: null, rule: 'outro'});
	// round 3 (L4): every frame but the cold open, which never shows DEVELOPING without a tag beside it (was every frame)
	for (const x of st.scenes) assert.deepEqual(x.developing, x.sceneId === 's01' ? null : {label: 'DEVELOPING', asOf: 'as of Nov 24, 08:00 UTC'}, x.sceneId);
	assert.equal(s.s01.tag, null);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: overrides and the explainer format; an all-full-frame story keeps the previous studio and takes its own backdrop', () => roundC(() => {
	const o = by(stage(weekly([['inc-a', 'hack']], {staging: {'inc-a': {studio: 'newsroom', backdrop: 'courts'}}})));
	assert.deepEqual(pick(o.s1h), {studio: 'newsroom', topic: 'courts', tag: 'tagHack', rule: 'listed'});
	const e = by(stage(weekly([['inc-a', 'hack'], ['inc-b', 'enforcement', 'decided']], {format: 'explainer'})));
	assert.deepEqual(pick(e.s1h), {studio: 'virtualset', topic: 'hack', tag: 'tagHack', rule: 'listed'});
	assert.deepEqual(pick(e.s2h), {studio: 'virtualset', topic: 'courts', tag: 'tagEnforcement', rule: 'listed'});
	assert.equal(e.fix.studio, 'virtualset');

	const sb = board([scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'scamOfTheWeek'), scene('s04', 'headline')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a', 'inc-s', 'inc-c'],
		stories: [{incidentId: 'inc-a', sceneIds: ['s02']}, {incidentId: 'inc-s', sceneIds: ['s03']}, {incidentId: 'inc-c', sceneIds: ['s04']}],
		categories: {'inc-a': 'enforcement', 'inc-s': 'scam', 'inc-c': 'hack'},
		stages: {'inc-a': 'settled'},
	});
	const f = by(stage(sb));
	// C3: the Scam of the Week is a hosted beat on Zoo's single in its own studio (was all full frame, kept in the
	// newsroom with studioChange false; s04 then changed studio): its story changes studio like any other
	assert.deepEqual(pick(f.s03), {studio: 'opsroom', topic: 'neutral', tag: 'tagScam', rule: 'listed'});
	assert.deepEqual([f.s03.studioChange, f.s03.intent, f.s04.studioChange], [true, 'zooR', false]);
	// an all-full-frame story (here a listed full-frame Sources card) still keeps the previous studio and takes its
	// own backdrop, so a beat after it shows a picture that matches its tag
	const full = board([scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'sources'), scene('s04', 'headline')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a', 'inc-s', 'inc-c'],
		stories: [{incidentId: 'inc-a', sceneIds: ['s02']}, {incidentId: 'inc-s', sceneIds: ['s03']}, {incidentId: 'inc-c', sceneIds: ['s04']}],
		categories: {'inc-a': 'enforcement', 'inc-s': 'scam', 'inc-c': 'hack'},
		stages: {'inc-a': 'settled'},
	});
	const g = by(stage(full));
	assert.deepEqual(pick(g.s03), {studio: 'newsroom', topic: 'neutral', tag: 'tagScam', rule: 'listed'});
	assert.equal(g.s03.studioChange, false);
	assert.equal(g.s04.studioChange, true);
}));

test('round D (owner 2026-11-29): every default lands in the newsroom; only an override reaches a grey studio, with a warning', () => {
	assert.deepEqual([...RESTYLED_STUDIOS], ['newsroom']);
	// a listed story of every category, in both formats; the explainer format; a segment (One Fix); a fallback story
	for (const [cat, , topic, tag, st] of TABLE) {
		for (const format of ['landscape', 'vertical'] as const) {
			const sb = weekly([['inc-a', cat, st]], {}, true);
			if (format === 'vertical') sb.shorts = [{id: 'sh', sceneIds: ['s1h', 's1d', 'fix'], title: 'Example Short'}];
			const st2 = stage(sb, {format, shortId: format === 'vertical' ? 'sh' : null});
			assert.deepEqual([...new Set(st2.scenes.map((x) => x.studio))], ['newsroom'], `${cat} ${format}`);
			if (format === 'landscape') assert.deepEqual(pick(by(st2).s1h), {studio: 'newsroom', topic, tag, rule: 'listed'}, cat);
		}
		const e = by(stage(weekly([['inc-a', cat, st]], {format: 'explainer'})));
		assert.equal(e.s1h.studio, 'newsroom', `${cat} explainer`);
		assert.equal(e.fix.studio, 'newsroom', `${cat} explainer One Fix`);
	}
	const d = by(stage(daily()));
	assert.deepEqual([d.s02.studio, d.s02.rule, d.s03.studio, d.s03.rule], ['newsroom', 'fallback', 'newsroom', 'segment']);
	// R5: the end screen still goes to the virtual set (the newsroom has no end-screen camera yet): a known exception
	assert.deepEqual([d.s05.studio, d.s05.rule], [OUTRO_STUDIO, 'outro']);
	assert.deepEqual(msgs(val(daily()), 'staging.notRestyled'), ['s05: the end screen goes to the virtualset, which keeps its round C grey look (not restyled for round D)']);
	// an explicit override still reaches the ops desk, and says so
	const o = weekly([['inc-a', 'regulation']], {staging: {'inc-a': {studio: 'opsroom'}}});
	assert.equal(by(stage(o)).s1h.studio, 'opsroom');
	assert.deepEqual(msgs(val(o), 'staging.notRestyled'), ['storyboard.news.staging inc-a: story is staged in the opsroom, which keeps its round C grey look (not restyled for round D)']);
	// a newsroom override and a plain story raise nothing
	assert.deepEqual(msgs(val(weekly([['inc-a', 'hack']], {staging: {'inc-a': {studio: 'newsroom'}}})), 'staging.notRestyled'), []);
	assert.deepEqual(msgs(val(weekly([['inc-a', 'hack']])), 'staging.notRestyled'), []);
});

test('round D: the demo fixture plays every scene of the episode and of each Short in the newsroom', () => {
	const sb = fixture('news-studios-demo');
	for (const [format, shortId] of [['landscape', null], ...(sb.shorts ?? []).map((x) => ['vertical', x.id])] as Array<['landscape' | 'vertical', string | null]>) {
		const st = stageShow(sb, mock(sb), format, shortId, 30);
		assert.deepEqual([...new Set(st.scenes.map((x) => x.studio))], ['newsroom'], `${format} ${shortId ?? 'episode'}`);
	}
	assert.deepEqual(msgs(val(sb), 'staging.notRestyled'), []);
});

// --- Shorts -----------------------------------------------------------------------------------------------------

const shortBoard = (sceneIds: string[]): ShowStoryboard =>
	board(
		[scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'howItWorked'), scene('s04', 'zooOneFix'), scene('s05', 'headline'), scene('s06', 'outroEndScreen')],
		{
			format: 'weekly-roundup',
			incidentIds: ['inc-a', 'inc-b'],
			stories: [{incidentId: 'inc-a', sceneIds: ['s02', 's03']}, {incidentId: 'inc-b', sceneIds: ['s05']}],
			categories: {'inc-a': 'hack', 'inc-b': 'regulation'},
		},
		{shorts: [{id: 'sh', sceneIds, title: 'Example Short'}]},
	);

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: a Short takes the lead story\'s studio and backdrop from frame 0, keeps each scene\'s own tag, and looks scenes up by id', () => roundC(() => {
	const sb = shortBoard(['s05', 's04', 's02', 's03', 's01']);
	const st = stage(sb, {format: 'vertical', shortId: 'sh'});
	assert.deepEqual(
		st.scenes.map((s) => s.sceneId),
		st.spans.map((s) => s.id),
	);
	assert.deepEqual(
		st.spans.map((s) => s.id),
		['s05', 's04', 's02', 's03', 's01'],
	);
	const s = by(st);
	// round 3 (L2): the studio stays the lead story's; the picture follows each scene's own story or segment, the
	// unlisted cold open takes the plain wall; a picture change between two studio cameras wipes as in the episode
	assert.deepEqual(
		st.scenes.map((x) => [x.sceneId, x.rule, x.studio, x.topic, x.studioChange, x.wipeFrom, x.intent]),
		[
			['s05', 'short', 'opsroom', 'neutral', false, null, null],
			['s04', 'short', 'opsroom', 'opsec', false, 'neutral', null],
			['s02', 'short', 'opsroom', 'hack', false, 'opsec', null],
			['s03', 'short', 'opsroom', 'hack', false, null, null],
			['s01', 'short', 'opsroom', 'neutral', false, null, null],
		],
	);
	// the unlisted cold open is not part of the lead story: no tag (only a beat borrows the lead story's)
	assert.deepEqual([s.s05.tag, s.s04.tag, s.s02.tag, s.s03.tag, s.s01.tag], ['tagRegulation', 'tagOpsecTip', 'tagHack', 'tagHack', null]);
	assert.deepEqual(msgs(val(sb, {short: true, shortId: 'sh'}), 'staging.short'), ['storyboard.shorts: the Short holds scenes of 2 stories (inc-b, inc-a); it is staged for inc-a']);
	// a tie goes to the earliest story in the Short
	const tie = by(stage(shortBoard(['s05', 's02']), {format: 'vertical', shortId: 'sh'}));
	assert.deepEqual([tie.s02.studio, tie.s02.topic, tie.s02.tag], ['newsroom', 'hack', 'tagHack'], 'round 3 (L2): its own picture (was neutral)');
	// no story: home
	const none = by(stage(shortBoard(['s01', 's04']), {format: 'vertical', shortId: 'sh'}));
	assert.deepEqual([none.s01.studio, none.s01.topic, none.s01.tag, none.s04.tag], ['newsroom', 'neutral', null, 'tagOpsecTip']);
	assert.deepEqual(msgs(val(shortBoard(['s04', 's02']), {short: true, shortId: 'sh'}), 'staging.shortHeadlineLate'), [
		's04: the Short contains a headline but opens on another scene: its first frames show no headline and no source',
	]);
	assert.deepEqual(msgs(val(sb, {short: true, shortId: 'sh'}), 'staging.shortHeadlineLate'), []);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: the dev fixture Short is staged by scene id under reordering', () => roundC(() => {
	const sb = clone(fixture());
	sb.news = {...sb.news, format: 'what-we-know', stories: [{incidentId: 'inc-fixtureswap', sceneIds: ['s02', 's03', 's04']}], categories: {'inc-fixtureswap': 'hack'}};
	sb.shorts = [{id: 'short1', sceneIds: ['s04', 's02', 's05', 's01', 's09'], title: 'x'}];
	const st = stageShow(sb, mock(sb), 'vertical', 'short1', 30);
	const s = by(st);
	assert.deepEqual(
		st.scenes.map((x) => x.sceneId),
		['s04', 's02', 's05', 's01', 's09'],
	);
	// the unlisted cold open (s01) and end screen (s09) are not the lead story's: no tag in the Short
	assert.deepEqual([s.s04.tag, s.s02.tag, s.s05.tag, s.s01.tag, s.s09.tag], ['tagHack', 'tagHack', 'tagOpsecTip', null, null]);
	// round 3 (L2): one studio, the picture of each scene's own story or segment; unlisted scenes take the episode's rule
	assert.ok(st.scenes.every((x) => x.studio === 'opsroom'));
	assert.deepEqual([s.s04.topic, s.s02.topic, s.s05.topic, s.s01.topic, s.s09.topic], ['hack', 'hack', 'opsec', 'neutral', 'neutral']);
	assert.deepEqual([s.s04.storyKey, s.s05.storyKey], ['inc-fixtureswap', null]);
	// C2: a Short's story scenes are candidates too (plan.ts holds one only where the board follows the hosts)
	assert.deepEqual([s.s05.holdHero, s.s02.holdHero, s.s04.holdHero, s.s01.holdHero, s.s09.holdHero], [true, true, true, false, false], 'vertical: story, tip, correction and scam scenes are candidates');
}));

// --- wipes and forced cuts --------------------------------------------------------------------------------------

/** Two newsroom stories with different backdrops: regulation (passed: courts) then company (neutral). */
const sameStudio = (o: {between?: ShowScene; transition?: 'fade'} = {}): ShowStoryboard =>
	board(
		[scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'desk'), ...(o.between ? [o.between] : []), scene('s04', 'headline', o.transition ? {transitionIn: o.transition} : {}), scene('s05', 'desk')],
		{
			format: 'weekly-roundup',
			incidentIds: ['inc-a', 'inc-b'],
			stories: [{incidentId: 'inc-a', sceneIds: ['s02', 's03', ...(o.between ? [o.between.id] : [])]}, {incidentId: 'inc-b', sceneIds: ['s04', 's05']}],
			categories: {'inc-a': 'enforcement', 'inc-b': 'company'},
			stages: {'inc-a': 'decided'},
		},
	);

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: a backdrop wipe only within one studio, never after a full-frame scene, never under 24 frames (round 3: in a Short too)', () => roundC(() => {
	const s = by(stage(sameStudio()));
	assert.deepEqual([s.s01.wipeFrom, s.s02.wipeFrom, s.s03.wipeFrom, s.s04.wipeFrom, s.s05.wipeFrom], [null, 'neutral', null, 'courts', null]);
	assert.deepEqual([s.s02.studioChange, s.s04.studioChange], [false, false]);
	assert.equal(by(stage(sameStudio(), {frames: {s04: 21}})).s04.wipeFrom, null, '21 frames');
	assert.equal(by(stage(sameStudio(), {frames: {s04: 24}})).s04.wipeFrom, 'courts', '24 frames');
	// (C3: the Sources card is the full-frame scene here; the Scam of the Week is hosted since this round)
	assert.equal(by(stage(sameStudio({between: scene('s03b', 'sources')}))).s04.wipeFrom, null, 'a full-frame scene came between');
	// round 3 (L2): the episode order as a Short (one studio, the lead story's) wipes where the picture changes
	assert.deepEqual(stage(sameStudio(), {format: 'vertical'}).scenes.map((x) => x.wipeFrom), [null, 'neutral', null, 'courts', null]);
	// another studio: a cut, no wipe
	const cut = by(stage(weekly([['inc-a', 'hack'], ['inc-b', 'regulation', 'passed']])));
	assert.deepEqual([cut.s2h.studioChange, cut.s2h.wipeFrom], [true, null]);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: a forced cut replaces the authored transition; applyForcedCuts keeps every from and the length', () => roundC(() => {
	const sb = sameStudio({transition: 'fade'});
	const tl = timeline(sb);
	const raw = episodeSpans(sb, tl, 30);
	const st = stageShow(sb, tl, 'landscape', null, 30);
	const s = by(st);
	assert.deepEqual([s.s04.forceCut, s.s02.forceCut], [true, false]);
	assert.deepEqual(msgs(st.issues, 'staging.transition'), ['s04: the authored fade transition is replaced by a cut (backdrop wipe)']);
	const k = raw.findIndex((x) => x.id === 's04');
	assert.deepEqual([raw[k].transition, raw[k].transitionFrames, raw[k - 1].tail], ['fade', 12, 12]);
	assert.deepEqual([st.spans[k].transition, st.spans[k].transitionFrames, st.spans[k - 1].tail], ['cut', 0, 0]);
	assert.deepEqual(
		st.spans.map((x) => [x.id, x.from, x.durationInFrames]),
		raw.map((x) => [x.id, x.from, x.durationInFrames]),
	);
	assert.equal(spansFrames(st.spans), spansFrames(raw));
	// a fade inside one story with no wipe stays
	const keep = applyForcedCuts(raw, ['s02']);
	assert.deepEqual([keep[k].transition, keep[k].transitionFrames], ['fade', 12]);
	assert.deepEqual(applyForcedCuts(raw, []), raw);
	// a studio change forces the cut too
	const change = weekly([['inc-a', 'hack']]);
	change.scenes[2].transitionIn = 'slide';
	assert.deepEqual(msgs(stage(change).issues, 'staging.transition'), ['s1h: the authored slide transition is replaced by a cut (studio change)']);
	// the Short's spans keep their own lengths too
	const short = shortBoard(['s02', 's05']);
	short.scenes[4].transitionIn = 'fade';
	const sst = stage(short, {format: 'vertical', shortId: 'sh'});
	// round 3 (L2): s05 (company, plain wall) after s02 (hack, open vault) wipes in the Short too, so its fade is cut
	const raws = shortSpans(short, timeline(short), 'sh', 30);
	assert.deepEqual(sst.spans, applyForcedCuts(raws, ['s05']), 'a wipe in a Short forces its cut');
	assert.deepEqual(by(sst).s05.wipeFrom, 'hack');
}));

// --- D21 establishing shot, entry shot and side flip -------------------------------------------------------------

const change = (from: StoryCategory, to: StoryCategory, q: ShowScene): ShowStoryboard =>
	board([scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'desk'), q, scene('s05', 'desk')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-p', 'inc-q'],
		stories: [{incidentId: 'inc-p', sceneIds: ['s02', 's03']}, {incidentId: 'inc-q', sceneIds: [q.id, 's05']}],
		categories: {'inc-p': from, 'inc-q': to},
	});
const REKT: Partial<ShowScene> = {rekt: {usd: 1000000, source: 'a'}, onScreen: {title: 'FixtureSwap reports a drain', loss: '$1M'}};

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: D21 a studio change on a headline without rekt opens on the establishing intent in every studio', () => roundC(() => {
	for (const [from, to, studio] of [['hack', 'regulation', 'newsroom'], ['regulation', 'launch', 'virtualset'], ['regulation', 'hack', 'opsroom']] as const) {
		const s = by(stage(change(from, to, scene('s04', 'headline'))));
		assert.deepEqual([s.s04.studio, s.s04.studioChange, s.s04.intent], [studio, true, 'wide'], studio);
		assert.equal(s.s05.intent, null, 'only the story\'s first scene');
	}
	// no change: the single stays
	assert.equal(by(stage(change('company', 'regulation', scene('s04', 'headline')))).s04.intent, null);
	// with rekt: the single stays. Round D (owner decision 2026-11-29): Zoo's newsroom single has him on the right (the
	// dog sits on his right), as at the ops desk, so he jumps sides newsroom -> virtualset now, not newsroom -> opsroom
	const ops = change('regulation', 'hack', scene('s04', 'headline', REKT));
	assert.equal(by(stage(ops)).s04.intent, null);
	assert.deepEqual(msgs(val(ops), 'staging.sideFlip'), []);
	assert.deepEqual(msgs(val(change('regulation', 'launch', scene('s04', 'headline', REKT))), 'staging.sideFlip'), ['s04: the cut from newsroom to virtualset jumps Zoo from the right to the left of the frame']);
	// a studio change landing on Badger alone
	assert.deepEqual(msgs(val(change('regulation', 'hack', scene('s04', 'badgerRedFlag'))), 'staging.entryShot'), ['s04: the cut from newsroom to opsroom lands on a badgerR shot; the new studio is never established']);
	assert.deepEqual(msgs(val(change('regulation', 'hack', scene('s04', 'headline'))), 'staging.entryShot'), []);
}));

test('resolve: holdHero marks every story and R4 scene in landscape; in vertical (C2) the story scenes too, with the tip, correction and scam', () => {
	const sb = weekly([['inc-a', 'hack']]);
	sb.scenes.splice(4, 0, scene('b1', 'beat'), scene('cor', 'correction'));
	const s = by(stage(sb));
	assert.deepEqual(
		['s01', 's02', 's1h', 's1d', 'b1', 'cor', 'fix', 'src', 'cta'].map((id) => [id, s[id].rule, s[id].holdHero]),
		[
			['s01', 'head', false],
			['s02', 'head', false],
			['s1h', 'listed', true],
			['s1d', 'listed', true],
			['b1', 'beat', false],
			['cor', 'segment', true],
			['fix', 'segment', true],
			['src', 'tail', false],
			['cta', 'tail', false],
		],
	);
	const v = by(stage(sb, {format: 'vertical'}));
	assert.deepEqual(
		Object.values(v)
			.filter((x) => x.holdHero)
			.map((x) => x.sceneId),
		['s1h', 's1d', 'cor', 'fix'],
	);
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: staging.changes fires at 3 studio changes inside 60 s and not at 2', () => roundC(() => {
	const three = weekly([['inc-a', 'hack'], ['inc-b', 'regulation'], ['inc-c', 'hack']], {}, false);
	assert.deepEqual(msgs(stage(three).issues, 'staging.changes'), ['s1h: more than 2 studio changes start within 60 s of this scene']);
	assert.deepEqual(msgs(stage(weekly([['inc-a', 'hack'], ['inc-b', 'regulation']], {}, false)).issues, 'staging.changes'), []);
	assert.deepEqual(msgs(stage(three, {frames: {s2d: 1800}}).issues, 'staging.changes'), [], 'the third change starts 64 s after the first');
	assert.deepEqual(msgs(val(three), 'staging.changes'), [], 'a timed code: stageShow reports it, not validation');
}));

// --- D18 DEVELOPING ---------------------------------------------------------------------------------------------

type Skeleton = ShowStoryboard;
const skeletonFromWriter = async (): Promise<Skeleton | null> => {
	try {
		const mod = (await import('../../../scripts/daily/lib/weekly-writer.ts')) as {weeklySkeleton: (b: unknown, ch: unknown) => Record<string, unknown>};
		return mod.weeklySkeleton(json(join(FIX, 'weekly-brief.json')), {ctaSpoken: 'Subscribe for the next broadcast.'}) as unknown as Skeleton;
	} catch (e) {
		console.log(`# studio-resolve: weeklySkeleton did not import (${(e as Error).message.split('\n')[0]}); using the committed copy fixtures/studio-resolve/weekly-skeleton.json`);
		return null;
	}
};
/** news.categories and stages, as the writers will add them (§4.4). */
const onAir = (sk: Skeleton): Skeleton => {
	const sb = clone(sk);
	sb.news = {...sb.news, categories: {'inc-fixtureswap': 'hack', 'g-example-court': 'enforcement'}, stages: {'g-example-court': 'decided'}};
	return sb;
};
const devOf = (st: Staged) => Object.fromEntries(st.scenes.map((s) => [s.sceneId, s.developing ? `${s.developing.label} | ${s.developing.asOf}` : null]));

const checkSkeleton = (sk: Skeleton, what: string) => {
	const ids = sk.scenes.map((s) => s.id);
	assert.deepEqual(ids, ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10'], what);
	const sb = onAir(sk);
	const st = stage(sb);
	const G = 'DEVELOPING | as of Nov 29, 06:00 UTC';
	// one developing row (the lead) and one confirmed row, then the One Fix, a correction, sources and cta; round 3
	// (L1): DEVELOPING is a label on a story, so the head scenes (cold open, rundown) show none (were G, G)
	assert.deepEqual(devOf(st), {s01: null, s02: null, s03: G, s04: G, s05: null, s06: null, s07: null, s08: null, s09: null, s10: null}, what);
	assert.deepEqual(
		st.scenes.map((s) => s.rule),
		['head', 'head', 'listed', 'listed', 'listed', 'listed', 'segment', 'segment', 'tail', 'tail'],
		what,
	);
	assert.deepEqual(msgs(val(sb), 'developing.unassigned'), [], what);
	// news.asOf wins for the stories
	const asOf = clone(sb);
	asOf.news = {...asOf.news, asOf: '2026-11-28T12:00:00Z'};
	assert.equal(devOf(stage(asOf)).s03, 'DEVELOPING | as of Nov 28, 12:00 UTC');
	// the developing story is not the lead: the head scenes show nothing
	const second = clone(sb);
	delete (second.scenes[2].onScreen as Record<string, unknown>).developing;
	second.scenes[4].onScreen = {...second.scenes[4].onScreen, developing: 'STILL DEVELOPING'};
	assert.deepEqual(devOf(stage(second)), {s01: null, s02: null, s03: null, s04: null, s05: 'STILL DEVELOPING | as of Nov 29, 06:00 UTC', s06: 'STILL DEVELOPING | as of Nov 29, 06:00 UTC', s07: null, s08: null, s09: null, s10: null}, what);
	// fallback: news.developing set, no listed story carries onScreen.developing -> every story frame (round 3, L1:
	// not the head and tail scenes, which were G; round C4: nor the One Fix s07 and the correction s08, which were G),
	// with a warning
	const none = clone(sb);
	delete (none.scenes[2].onScreen as Record<string, unknown>).developing;
	assert.deepEqual(devOf(stage(none)), {s01: null, s02: null, s03: G, s04: G, s05: G, s06: G, s07: null, s08: null, s09: null, s10: null}, what);
	assert.deepEqual(msgs(val(none), 'developing.unassigned'), ['storyboard.news.developing: news.developing is set but no listed story carries onScreen.developing; DEVELOPING is shown on every story frame'], what);
	// a Short with a scene of the developing story shows it on every frame; one without it shows none
	const sh = clone(sb);
	sh.shorts = [{id: 'a', sceneIds: ['s03', 's07'], title: 'x'}, {id: 'b', sceneIds: ['s05', 's06'], title: 'x'}];
	// round 3 (L1): the One Fix (R4) is not the story's scene, so it shows none in the Short too (was G)
	assert.deepEqual(devOf(stage(sh, {format: 'vertical', shortId: 'a'})), {s03: G, s07: null});
	assert.deepEqual(devOf(stage(sh, {format: 'vertical', shortId: 'b'})), {s05: null, s06: null});
};

test('resolve: D18 per-story DEVELOPING on weeklySkeleton output (one developing row, one confirmed row, One Fix, correction)', async () => {
	const live = await skeletonFromWriter();
	if (live) checkSkeleton(live, 'weeklySkeleton (live import)');
	checkSkeleton(json<Skeleton>(join(FIX, 'weekly-skeleton.json')), 'weeklySkeleton (committed copy)');
});

test('resolve: a one-story daily without stories keeps the global label on every story frame; podcast mode is today\'s render', () => {
	const d = daily();
	d.news = {...d.news, developing: {label: 'DEVELOPING', asOf: '2026-11-24'}};
	// round 3 (L1): the end screen is a tail scene, so it carries none (was on every frame)
	const D = 'DEVELOPING | as of Nov 24, 2026';
	assert.deepEqual(devOf(stage(d)), {s01: D, s02: D, s03: D, s04: D, s05: null});
	assert.deepEqual(msgs(val(d), 'developing.unassigned'), []);
	// podcast mode: no categories, spans untouched, every scene `podcast`, no issues
	const sb = fixture();
	const tl = mock(sb);
	for (const [format, shortId] of [['landscape', null], ['vertical', 'short1']] as const) {
		const st = stageShow(sb, tl, format, shortId, 30);
		assert.equal(st.news, false);
		assert.deepEqual(st.spans, shortId ? shortSpans(sb, tl, shortId, 30) : episodeSpans(sb, tl, 30));
		assert.deepEqual(st.issues, []);
		// developing is null too: HeaderRow draws the global label itself in podcast mode (T7: podcast / neutral / no wipe / null)
		for (const x of st.scenes)
			assert.deepEqual(x, {sceneId: x.sceneId, studio: 'podcast', topic: 'neutral', category: null, tag: null, storyKey: null, intent: null, holdHero: false, wipeFrom: null, studioChange: false, forceCut: false, developing: null, rule: 'podcast'});
	}
});

// --- §4.2 codes -------------------------------------------------------------------------------------------------

/** Two stories in two studios, then home; no One Fix (its cut home lands on the full-frame sources card: staging.entryShot). */
const good = (): ShowStoryboard => {
	const sb = weekly([['inc-a', 'hack'], ['inc-b', 'regulation', 'passed']]);
	sb.scenes = sb.scenes.filter((s) => s.id !== 'fix');
	return sb;
};

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('validate: a good news storyboard raises no news issue; each §4.2 code fires on a minimal bad one with its message', () => roundC(() => {
	assert.deepEqual(val(good()), []);
	assert.deepEqual(stage(good()).issues, []);
	// the One Fix in the virtual set, then sources at home: the cut lands on a full-frame card
	assert.deepEqual(msgs(val(weekly([['inc-a', 'hack']])), 'staging.entryShot'), ['src: the cut from virtualset to newsroom lands on a none shot; the new studio is never established']);
	const bad = (fn: (sb: ShowStoryboard) => void, o: {short?: boolean; shortId?: string} = {}): Issue[] => {
		const sb = good();
		fn(sb);
		return val(sb, o);
	};
	const news = (sb: ShowStoryboard) => sb.news as Record<string, unknown>;
	const cases: Array<[string, Issue[], string[]]> = [
		['categories.shape', bad((sb) => (news(sb).categories = ['hack'])), ['storyboard.news.categories: news.categories must be an object of incident id -> category']],
		['categories.value', bad((sb) => (news(sb).categories = {'inc-a': 'heist', 'inc-b': 'regulation'})), [`storyboard.news.categories inc-a: category "heist" is not one of: ${STORY_CATEGORIES.join(', ')}`]],
		['categories.unknownIncident', bad((sb) => ((news(sb).categories as Record<string, string>)['inc-zz'] = 'hack')), ['storyboard.news.categories inc-zz: not an incident of this storyboard (news.incidentIds or news.stories)']],
		['stages.shape', bad((sb) => (news(sb).stages = {'inc-b': 3})), ['storyboard.news.stages: news.stages must be an object of incident id -> stage word']],
		['stages.unknownIncident', bad((sb) => (news(sb).stages = {'inc-zz': 'passed'})), ['storyboard.news.stages inc-zz: not an incident of this storyboard (news.incidentIds or news.stories)']],
		['staging.shape', bad((sb) => (news(sb).staging = 'opsroom')), ['storyboard.news.staging: news.staging must be an object of incident id -> {studio?, backdrop?}']],
		['staging.studio', bad((sb) => (news(sb).staging = {'inc-a': {studio: 'podcast'}})), ['storyboard.news.staging inc-a: studio "podcast" is not one of: newsroom, virtualset, opsroom (the podcast set cannot be chosen)']],
		['staging.backdrop', bad((sb) => (news(sb).staging = {'inc-a': {backdrop: 'moon'}})), ['storyboard.news.staging inc-a: backdrop "moon" is not one of: neutral, hack, courts, launch, opsec']],
		['staging.unknownIncident', bad((sb) => (news(sb).staging = {'inc-zz': {}})), ['storyboard.news.staging inc-zz: not an incident of this storyboard (news.incidentIds or news.stories)']],
		['staging.withoutCategories', bad((sb) => delete news(sb).categories), ['storyboard.news: news.staging and news.stages need news.categories (without it the storyboard renders on the podcast set)']],
		['stories.scene', bad((sb) => sb.news?.stories?.[0].sceneIds.push('zz')), ['storyboard.news.stories inc-a: scene "zz" does not exist']],
		['stories.overlap', bad((sb) => sb.news?.stories?.[1].sceneIds.push('s1d')), ['storyboard.news.stories inc-b: scene "s1d" is also listed under inc-a']],
		['news.asOf', bad((sb) => (news(sb).asOf = 'yesterday')), ['storyboard.news.asOf: asOf must be an ISO date or date-time']],
		[
			'developing.asOfRequired',
			bad((sb) => (delete news(sb).asOf, (sb.scenes[2].onScreen = {...sb.scenes[2].onScreen, developing: 'DEVELOPING'}))),
			['s1h: DEVELOPING would be drawn without a time: set news.asOf (or news.developing.asOf)'],
		],
		['furniture.unsourced', bad((sb) => (sb.scenes[2].narration = 'FixtureSwap reports a drain.')), ['scenes[2] s1h: a headline in a news studio shows its title in the lower third with its source; this scene cites no source']],
		[
			'headline.figureWithAlt',
			bad((sb) => Object.assign(sb.scenes[2], {rekt: {usd: 4000000, source: 'a', alt: {usd: 4500000, source: 'b'}}, onScreen: {title: 'FixtureSwap: $4M drained', loss: '$4M', lossAlt: '$4.5M'}})),
			["scenes[2] s1h: the title states a figure while the Rekt Meter shows two outlets' figures; drop the figure from the title"],
		],
		['categories.missing', bad((sb) => delete (news(sb).categories as Record<string, string>)['inc-b']), ['storyboard.news.categories inc-b: incident "inc-b" is on air but has no category; it renders as neutral in the home studio']],
		['stages.value', bad((sb) => (news(sb).stages = {'inc-b': 'rumoured'})), [`storyboard.news.stages inc-b: stage "rumoured" is not one of: ${STORY_STAGES.join(', ')}; it counts as absent (the least final stage)`]],
		['staging.fallbackBackdrop', bad((sb) => ((news(sb).categories as Record<string, string>)['inc-a'] = 'scam')), ['storyboard.news.categories inc-a: category scam has no drawn backdrop yet; the story uses neutral']],
		['staging.override', bad((sb) => (news(sb).staging = {'inc-a': {studio: 'virtualset', backdrop: 'opsec'}})), ['storyboard.news.staging inc-a: story overrides its studio (virtualset) and backdrop (opsec)']],
		[
			'staging.short',
			bad((sb) => (sb.shorts = [{id: 'sh', sceneIds: ['s1h', 's2h'], title: 'x'}]), {short: true, shortId: 'sh'}),
			['storyboard.shorts: the Short holds scenes of 2 stories (inc-a, inc-b); it is staged for inc-a'],
		],
		[
			'staging.shortHeadlineLate',
			bad((sb) => (sb.shorts = [{id: 'sh', sceneIds: ['s1d', 's1h'], title: 'x'}]), {short: true, shortId: 'sh'}),
			['s1d: the Short contains a headline but opens on another scene: its first frames show no headline and no source'],
		],
		['staging.split', bad((sb) => sb.scenes.splice(6, 0, ...sb.scenes.splice(3, 1))), ['s1d: story inc-a comes back after other scenes; the studio would leave and return']],
		['staging.entryShot', bad((sb) => (sb.scenes[2] = scene('s1h', 'badgerRedFlag'))), ['s1h: the cut from newsroom to opsroom lands on a badgerR shot; the new studio is never established']],
		// round D (owner decision 2026-11-29): Zoo's newsroom single is on the right, as the ops desk's, so the planted flip
		// is opsroom -> virtualset (was opsroom -> newsroom)
		[
			'staging.sideFlip',
			bad((sb) => {
				Object.assign(sb.scenes[4], REKT);
				(news(sb).categories as Record<string, string>)['inc-b'] = 'launch';
			}),
			['s2h: the cut from opsroom to virtualset jumps Zoo from the right to the left of the frame'],
		],
		['headline.long', bad((sb) => (sb.scenes[2].onScreen = {title: 'FixtureSwap says an example attacker drained its example pools over one long night'})), ['scenes[2] s1h: the headline is 82 characters; over 70 it may not fit the lower third (render-time error)']],
		['tag.long', bad((sb) => (sb.showUi = {tagHack: 'SECURITY INCIDENT'})), ['storyboard.showUi.tagHack: tag "SECURITY INCIDENT" is 17 characters; the tag row is sized for 12']],
		['developing.unassigned', bad((sb) => (news(sb).developing = {label: 'DEVELOPING', asOf: '2026-11-28'})), ['storyboard.news.developing: news.developing is set but no listed story carries onScreen.developing; DEVELOPING is shown on every story frame']],
	];
	for (const [code, issues, want] of cases) {
		assert.deepEqual(msgs(issues, code), want, code);
		// errors refuse the render, warnings do not
		const level = ['categories.missing', 'stages.value', 'staging.fallbackBackdrop', 'staging.override', 'staging.short', 'staging.shortHeadlineLate', 'staging.split', 'staging.entryShot', 'staging.sideFlip', 'headline.long', 'developing.unassigned'].includes(code) ? 'warning' : 'error';
		assert.ok(issues.filter((i) => i.code === code).every((i) => i.level === level), `${code} is a ${level}`);
	}
	// tag.long: an error for a tag on air in this render (above: tagHack), a warning for one that is not
	const unused = bad((sb) => (sb.showUi = {tagScam: 'SCAMS AND FRAUD'})).filter((i) => i.code === 'tag.long');
	assert.deepEqual(unused, [{level: 'warning', code: 'tag.long', where: 'storyboard.showUi.tagScam', msg: 'tag "SCAMS AND FRAUD" is 15 characters; the tag row is sized for 12'}]);
	// categories.missing: every on-air incident, also one that staging never routes (news.incidentIds only)
	const unrouted = bad((sb) => news(sb).incidentIds = [...(news(sb).incidentIds as string[]), 'inc-x']);
	assert.deepEqual(msgs(unrouted, 'categories.missing'), ['storyboard.news.categories inc-x: incident "inc-x" is on air but has no category; it renders as neutral in the home studio']);
	// the timed codes are stageShow's (tested above): staging.changes, staging.transition
}));

test('validate: without news.categories nothing changes; neededLabels adds the tags and DEVELOPING only in news mode', () => {
	const plain = good();
	delete (plain.news as Record<string, unknown>).categories;
	delete (plain.news as Record<string, unknown>).stages;
	assert.deepEqual(val(plain), []);
	assert.ok(!neededLabels(plain).some((k) => k.startsWith('tag')));
	const es = good();
	es.lang = 'es';
	es.scenes[2].onScreen = {...es.scenes[2].onScreen, developing: 'EN DESARROLLO'};
	const need = neededLabels(es);
	for (const k of ['tagHack', 'tagRegulation', 'developing', 'asOf'] as const) assert.ok(need.includes(k), k);
	assert.ok(!need.includes('tagScam') && !need.includes('tagOpsecTip'), 'only the tags on air');
	assert.ok(validateShowStoryboard(es, {channel: '_dev', slug: 'studio-test', lang: 'es', short: false}).some((i) => i.code === 'showUi.missing' && i.msg.includes('tagHack (en: "INCIDENT")')));
});

test('validate: the 4 existing storyboards stage on the podcast set with no new issues', () => {
	for (const input of ['binance', 'ship-cyberattacks', 'dev-zoo-badger-demo', 'good-weekly-roundup']) {
		const sb = json<ShowStoryboard>(join(SNAP, input, 'storyboard.json'));
		const tl = json<Timeline>(join(SNAP, input, 'timeline.json'));
		const o = {channel: sb.channel, slug: sb.slug, lang: sb.lang};
		assert.deepEqual(validateShowStoryboard(sb, {...o, short: false}), [], input);
		for (const s of sb.shorts ?? []) assert.deepEqual(validateShowStoryboard(sb, {...o, short: true, shortId: s.id}), [], `${input} ${s.id}`);
		for (const [format, shortId] of [['landscape', null], ...(sb.shorts ?? []).map((s) => ['vertical', s.id] as const)] as Array<['landscape' | 'vertical', string | null]>) {
			const st = stageShow(sb, tl, format, shortId, 30);
			assert.deepEqual(st.issues, [], input);
			assert.deepEqual(st.spans, shortId ? shortSpans(sb, tl, shortId, 30) : episodeSpans(sb, tl, 30), input);
			assert.ok(st.scenes.every((x) => x.rule === 'podcast'), input);
		}
	}
});

// --- repair round 1 (review findings) ---------------------------------------------------------------------------

test('resolve: a Short that ends on the sign-off shows no topic tag there; only a beat borrows the lead story\'s tag', () => {
	const sb = board([scene('s01', 'headline'), scene('s02', 'desk'), scene('s03', 'beat'), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}})], {
		format: 'weekly-roundup',
		incidentIds: ['inc-b'],
		stories: [{incidentId: 'inc-b', sceneIds: ['s01', 's02']}],
		categories: {'inc-b': 'enforcement'},
		stages: {'inc-b': 'decided'},
	}, {shorts: [{id: 'sh', sceneIds: ['s01', 's02', 's03', 'cta'], title: 'Example Short'}]});
	const s = by(stage(sb, {format: 'vertical', shortId: 'sh'}));
	assert.deepEqual([s.s01.tag, s.s02.tag, s.s03.tag, s.cta.tag], ['tagEnforcement', 'tagEnforcement', 'tagEnforcement', null]);
	// round 3 (L2): the sign-off stays in the Short's one studio but shows the plain wall (was courts)
	assert.deepEqual([s.cta.studio, s.cta.topic], ['newsroom', 'neutral'], 'the sign-off stays in the Short\'s one studio, on the plain wall');
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('resolve: a beat after the Scam of the Week shows that story\'s own backdrop with its tag (no SCAM WATCH over the tip art)', () => roundC(() => {
	const sb = board([scene('s01', 'coldOpen'), scene('s02', 'zooOneFix'), scene('s03', 'scamOfTheWeek'), scene('s04', 'beat'), scene('s05', 'headline')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-s', 'inc-c'],
		stories: [{incidentId: 'inc-s', sceneIds: ['s03']}, {incidentId: 'inc-c', sceneIds: ['s05']}],
		categories: {'inc-s': 'scam', 'inc-c': 'company'},
	});
	const s = by(stage(sb));
	assert.deepEqual(pick(s.s02), {studio: 'virtualset', topic: 'opsec', tag: 'tagOpsecTip', rule: 'segment'});
	// C3: the hosted Scam of the Week goes to its own studio (the ops desk) on a cut; it was all full frame and kept
	// the virtual set
	assert.deepEqual(pick(s.s03), {studio: 'opsroom', topic: 'neutral', tag: 'tagScam', rule: 'listed'});
	assert.deepEqual(pick(s.s04), {studio: 'opsroom', topic: 'neutral', tag: 'tagScam', rule: 'beat'});
	assert.deepEqual([s.s03.studioChange, s.s03.wipeFrom, s.s04.studioChange, s.s04.wipeFrom], [true, null, false, null]);
}));

test('resolve: a correction listed under a developing story still shows CORRECTION and never DEVELOPING', () => {
	const sb = board([scene('s01', 'headline', {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}}), scene('s02', 'desk'), scene('s03', 'correction')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a'],
		stories: [{incidentId: 'inc-a', sceneIds: ['s01', 's02', 's03']}],
		categories: {'inc-a': 'hack'},
		developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'},
	});
	const s = by(stage(sb));
	assert.ok(s.s01.developing && s.s02.developing, 'the story itself is developing');
	assert.deepEqual([s.s03.tag, s.s03.category, s.s03.developing, s.s03.rule], ['tagCorrection', 'correction', null, 'segment']);
	const v = by(stage(sb, {format: 'vertical', shortId: null}));
	assert.equal(v.s03.tag, 'tagCorrection');
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('categories: an alleged incident gets the plain wall, not the open vault', () => roundC(() => {
	assert.equal(topicFor('hack', 'alleged'), 'neutral');
	assert.equal(topicFor('hack'), 'hack');
	assert.equal(topicFor('hack', 'reported'), 'hack');
	const sb = weekly([['inc-a', 'hack']], {stages: {'inc-a': 'alleged'}});
	assert.deepEqual(pick(by(stage(sb)).s1h), {studio: 'opsroom', topic: 'neutral', tag: 'tagHack', rule: 'listed'});
}));
