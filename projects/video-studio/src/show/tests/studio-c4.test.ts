/**
 * Round C4 (repair round 1 after the fourth art, standards and engineering reviews of the news-studio demo): each test
 * pins one fix and fails on the code before it (made-up names only: FixtureSwap, Example Wire).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ShowStoryboard} from '../types.ts';
import {resolveBackdrop, stageShow} from '../studio/resolve.ts';
import {sceneReveals} from '../perf/reveals.ts';
import {deskCardRows, heroCoveredFrom, planRuns, planShow, wipeBarShown} from '../perf/plan.ts';
import {landRuns} from '../studio/pacing.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {spansFrames} from '../timing.ts';
import {markShown, placementAt} from '../furniture/rules.ts';
import {placeHero} from '../studios/virtualset/backdrops/heroArt.ts';
import {board, scene, timeline} from './fixtures/newsBoards.ts';
import {clone, fixture, mock, roundC} from './helpers.ts';

const devById = (sb: ShowStoryboard, format: 'landscape' | 'vertical', shortId: string | null) => {
	const st = stageShow(sb, timeline(sb), format, shortId, 30);
	return Object.fromEntries(st.scenes.map((s) => [s.sceneId, s.developing ? s.developing.label : null]));
};

/** The UI labels a Spanish news render needs here (made-up translations for the test). */
const ES_UI = {developing: 'EN DESARROLLO', asOf: 'a las', tagHack: 'INCIDENTE', source: 'Fuente', developingMark: 'en desarrollo'};

// --- L1 ---------------------------------------------------------------------------------------------------------

test('C4 (L1): the D18 fallback shows DEVELOPING only on the stories\' own scenes, never on a tip, correction, scam or outro', () => {
	// stories listed, news.developing set, no listed scene carries onScreen.developing (developing.unassigned)
	const sb = board(
		[scene('s01', 'coldOpen'), scene('h', 'headline'), scene('d', 'desk'), scene('b', 'beat'), scene('sc', 'scamOfTheWeek'), scene('fix', 'zooOneFix'), scene('cor', 'correction'), scene('cta', 'desk', {onScreen: {button: 'Subscribe'}}), scene('end', 'outroEndScreen')],
		{
			format: 'weekly-roundup',
			incidentIds: ['inc-a'],
			stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd']}],
			categories: {'inc-a': 'hack'},
			developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'},
		} as ShowStoryboard['news'],
		{shorts: [{id: 'sh', title: 'Short', sceneIds: ['h', 'd', 'fix', 'cor', 'end']}]} as Partial<ShowStoryboard>,
	);
	assert.deepEqual(devById(sb, 'landscape', null), {s01: null, h: 'DEVELOPING', d: 'DEVELOPING', b: 'DEVELOPING', sc: null, fix: null, cor: null, cta: null, end: null});
	assert.deepEqual(devById(sb, 'vertical', 'sh'), {h: 'DEVELOPING', d: 'DEVELOPING', fix: null, cor: null, end: null});
});

test('C4 (L1): a Short\'s cold open and sign-off never carry its developing story\'s label (en and es)', () => {
	for (const lang of ['en', 'es'] as const) {
		const sb = board(
			[scene('s01', 'coldOpen'), scene('h', 'headline', {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}}), scene('d', 'desk'), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}} as never)],
			{format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd']}], categories: {'inc-a': 'hack'}, developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'}} as ShowStoryboard['news'],
			{lang, sourceLang: 'en', ...(lang === 'es' ? {translation: {status: 'machine'}, showUi: ES_UI} : {}), shorts: [{id: 'sh', title: 'Short', sceneIds: ['s01', 'h', 'd', 'cta']}]} as Partial<ShowStoryboard>,
		);
		const st = stageShow(sb, timeline(sb), 'vertical', 'sh', 30);
		const dev = Object.fromEntries(st.scenes.map((s) => [s.sceneId, s.developing]));
		assert.equal(dev.s01, null, `${lang} cold open`);
		assert.equal(dev.cta, null, `${lang} sign-off`);
		assert.ok(dev.h && dev.d, `${lang} the story's own scenes carry it`);
		assert.match(dev.h?.asOf ?? '', /29/, `${lang} with its as-of time`);
	}
});

// --- L2 ---------------------------------------------------------------------------------------------------------

test('C4 (L2): a Badger beat in a Short that reorders scenes shows the backdrop rule\'s picture (the episode\'s)', () => {
	const sb = board([scene('s01', 'coldOpen'), scene('s02', 'headline'), scene('s03', 'beat'), scene('s04', 'zooOneFix')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a'],
		stories: [{incidentId: 'inc-a', sceneIds: ['s02']}],
		categories: {'inc-a': 'hack'},
	} as ShowStoryboard['news'], {shorts: [{id: 'sh', title: 'Short', sceneIds: ['s02', 's04', 's03']}]} as Partial<ShowStoryboard>);
	const st = stageShow(sb, timeline(sb), 'vertical', 'sh', 30);
	const topic = Object.fromEntries(st.scenes.map((s) => [s.sceneId, s.topic]));
	// in the episode the beat follows the hack headline: the vault; in the Short it follows the tip (the phone was shown)
	assert.equal(resolveBackdrop(sb, 's03'), 'hack');
	assert.deepEqual(topic, {s02: 'hack', s04: 'opsec', s03: 'hack'});
	// in episode order too
	const ep = clone(sb);
	(ep.shorts ?? [])[0].sceneIds = ['s02', 's03', 's04'];
	assert.equal(stageShow(ep, timeline(ep), 'vertical', 'sh', 30).scenes[1].topic, 'hack');
});

// --- podcast mode is today's render -------------------------------------------------------------------------------

test('C4: a podcast Scam of the Week ignores onScreen.cues as before; a news one lands its rows on them', () => {
	const sc = scene('sc', 'scamOfTheWeek', {onScreen: {title: 'Fake support desks', how: 'A fake desk asks for a code', tell: 'Nobody real asks', fix: 'Hang up', cues: ['zebra', 'yonder', 'xylo']}});
	const text = 'one two three zebra four five six seven yonder eight nine ten eleven xylo twelve';
	const words = text.split(' ').map((w, i) => ({text: w, startMs: i * 400, endMs: i * 400 + 300}));
	const plain = sceneReveals({...sc, onScreen: {...sc.onScreen, cues: undefined}} as never, 'scamOfTheWeek', words, 6000, 30, 'en');
	assert.deepEqual(sceneReveals(sc, 'scamOfTheWeek', words, 6000, 30, 'en').items, plain.items, 'podcast: as without cues');
	// news: the rows land on the cue words (zebra 1200 ms, yonder 3200 ms, xylo 5200 ms, each 100 ms early)
	assert.deepEqual(sceneReveals(sc, 'scamOfTheWeek', words, 6000, 30, 'en', true).items, [33, 93, 153]);
	assert.notDeepEqual(plain.items, [33, 93, 153]);
});

// --- desk cards ---------------------------------------------------------------------------------------------------

test('C4: a desk card that the next scene keeps adding to has its final size from its first frame', () => {
	const sb = board([scene('h', 'headline'), scene('a', 'desk', {onScreen: {title: 'What happened', bullets: ['Line one']}}), scene('b', 'desk', {onScreen: {title: 'What happened', bullets: ['Line two', 'Line three']}}), scene('c', 'desk', {onScreen: {title: 'What happened', bullets: ['Line four']}})], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a'],
		stories: [{incidentId: 'inc-a', sceneIds: ['h', 'a', 'b', 'c']}],
		categories: {'inc-a': 'regulation'},
	} as ShowStoryboard['news']);
	const st = stageShow(sb, timeline(sb), 'landscape', null, 30);
	assert.deepEqual([1, 2, 3].map((k) => deskCardRows(sb, st.spans, k, 'landscape')), [4, 4, 4]);
	// a card under another title starts its own chain
	const other = clone(sb);
	(other.scenes[3].onScreen as Record<string, unknown>).title = 'What comes next';
	assert.deepEqual([1, 2, 3].map((k) => deskCardRows(other, st.spans, k, 'landscape')), [3, 3, 2]);
});

// --- L3: a picture change lands on a camera cut ---------------------------------------------------------------------

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C4 (L3): a picture change inside one studio opens on the other hosts camera, so no bar crosses a held shot', () => roundC(() => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'c4', staged});
	for (const [id, open, own] of [['s09', 'two', 'zoo'], ['s13', 'two', 'anchor']] as const) {
		const k = staged.spans.findIndex((s) => s.id === id);
		assert.ok(staged.scenes[k].wipeFrom !== null, `${id} changes the picture`);
		const runs = planRuns(plan, k);
		const before = planRuns(plan, k - 1);
		assert.deepEqual([runs[0].kind, runs[0].cam.id, runs[0].card], ['open', open, false], id);
		assert.equal(runs[1].cam.id, own, id);
		assert.notEqual(before[before.length - 1].cam.id, runs[0].cam.id, `${id}: the change is on a cut`);
		assert.ok(runs[1].from >= 60, `${id}: the opening reads at least 2 s`);
		assert.equal(wipeBarShown(plan, k, true), false, id);
	}
	// the tip's own picture reads 2.8 s before its card, and the picture goes on the card's first frame (C4)
	const k13 = staged.spans.findIndex((s) => s.id === 's13');
	assert.equal(plan.scenes[k13].reveals.card, 84);
	assert.equal(heroCoveredFrom(plan, k13, true), 84);
	// the same input without the picture change keeps one run (the rule is narrow)
	const flat = landRuns({dur: 200, seg: 'headline', topic: 'neutral', own: plan.scenes[k13].cam, spec: STUDIO_SPECS.virtualset, events: [0], entrances: [], card: null, sentences: [{from: 0, to: 80, text: 'One.'}, {from: 90, to: 190, text: 'Two.'}], beats: [], opening: null, establish: false});
	const cut = landRuns({dur: 200, seg: 'headline', topic: 'neutral', own: plan.scenes[k13].cam, spec: STUDIO_SPECS.virtualset, events: [0], entrances: [], card: null, sentences: [{from: 0, to: 80, text: 'One.'}, {from: 90, to: 190, text: 'Two.'}], beats: [], opening: null, establish: false, pictureCut: true});
	assert.deepEqual(cut.map((r) => [r.from, r.kind]), [[0, 'open'], [85, 'scene']]);
	assert.equal(flat.length, 1);
}));

// --- Shorts ---------------------------------------------------------------------------------------------------------

const shortPlan = (sb: ShowStoryboard, id: string) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'vertical', id, 30);
	return {staged, plan: planShow({sb, tl, spans: staged.spans, format: 'vertical', fps: 30, frames: spansFrames(staged.spans), seed: 'c4', staged})};
};

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C4: a Short\'s cards named after a host go over that host\'s camera, never on the board without them', () => roundC(() => {
	const sb = fixture('news-studios-demo');
	for (const [shortId, id, who] of [['short-hack', 's06', 'badger'], ['short-launch', 's13', 'zoo']] as const) {
		const {staged, plan} = shortPlan(sb, shortId);
		const k = staged.spans.findIndex((s) => s.id === id);
		for (const r of planRuns(plan, k)) if (r.card) assert.ok(r.cam.cast.includes(who), `${shortId}/${id}: ${r.cam.id} has ${who}`);
		assert.deepEqual(STUDIO_SPECS[plan.scenes[k].cam.studio].boxes('vertical', staged.spans[k].segment, plan.scenes[k].cam).card, {x: 560, y: 300, w: 466, h: 500});
	}
	// the explainer keeps the board
	const {staged, plan} = shortPlan(sb, 'short-launch');
	assert.equal(plan.scenes[staged.spans.findIndex((s) => s.id === 's12')].cam.id, 'board');
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C4: a Short\'s shots last at least 2 s and no cutaway covers a sentence that names the card', () => roundC(() => {
	const sb = fixture('news-studios-demo');
	for (const id of ['short-hack', 'short-launch', 'short-courts']) {
		const {staged, plan} = shortPlan(sb, id);
		// shots: runs of one camera across the Short (a cutaway carried into the next scene is one shot)
		const shots: Array<{cam: string; from: number; to: number}> = [];
		staged.spans.forEach((sp, k) => {
			const runs = planRuns(plan, k);
			runs.forEach((r, n) => {
				const from = sp.from + r.from;
				const to = sp.from + (n + 1 < runs.length ? runs[n + 1].from : sp.durationInFrames);
				const cam = `${r.cam.id}${r.card && plan.scenes[k].hasCard ? '+card' : ''}`;
				const last = shots[shots.length - 1];
				if (last && last.cam === cam && last.to === from) last.to = to;
				else shots.push({cam, from, to});
			});
			for (const r of runs.filter((x) => x.kind === 'cutaway')) {
				const end = runs[runs.indexOf(r) + 1]?.from ?? sp.durationInFrames;
				for (const [f, e] of plan.scenes[k].named ?? []) assert.ok(r.from >= e || end <= f, `${id}/${sp.id}: cutaway ${r.from}-${end} over a sentence naming the card (${f}-${e})`);
			}
		});
		for (const s of shots.slice(0, -1)) assert.ok(s.to - s.from >= 60, `${id}: ${s.cam} shot of ${s.to - s.from} frames at f${s.from}`);
	}
}));

// --- the virtual set: channel mark on every camera, hero margin -----------------------------------------------------

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C4 (L5): the virtual set shows its channel mark on Zoo\'s single through the explainer and the One Fix', () => roundC(() => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'c4', staged});
	const vs = STUDIO_SPECS.virtualset;
	for (const id of ['s12', 's13']) {
		const k = staged.spans.findIndex((s) => s.id === id);
		const cam = plan.scenes[k].cam;
		assert.equal(cam.id, 'anchor', id);
		const b = vs.boxes('landscape', staged.spans[k].segment, cam);
		const mark = vs.signBoxes?.('landscape', cam) ?? [];
		assert.deepEqual(mark, [{x: 1404, y: 858, w: 420, h: 56}], id);
		assert.equal(markShown({news: true, placement: placementAt(sb, staged, plan.scenes, staged.spans[k].from + 150, false), signs: mark, blockers: [b.card, b.source].filter((x): x is NonNullable<typeof x> => !!x), format: 'landscape'}), true, id);
	}
}));

test('C4: a landscape story picture that does not bleed keeps 64 px from the frame edge; bleeding art and Shorts as before', () => {
	const bay = {x0: 1000, x1: 1894, top: 100, base: 700, kMax: 5};
	// a wide art fills the bay's width: it ends 64 px from the edge (was the bay's own end, 26 px from it)
	const art = {x0: 0, x1: 6000, y0: 0};
	assert.equal(Math.round(placeHero(bay, art, 1920).rect.x1), 1856);
	assert.equal(Math.round(placeHero(bay, {...art, bleed: 7000}, 1920).rect.x1 > 1894 ? 1920 : 0), 1920, 'bleeding art still runs off');
	assert.equal(Math.round(placeHero({...bay, x0: 300, x1: 1054}, art, 1080).rect.x1), 1054, 'a Short as before');
});
