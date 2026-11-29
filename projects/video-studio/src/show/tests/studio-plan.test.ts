/**
 * The plan in the news studios (perf/plan.ts, studio/heroTime.ts; SPEC §7.3, D9, D20; T7).
 *  - Podcast mode plans exactly as before the studios: the 8 T0 snapshots, with and without stageShow's staging.
 *  - News mode: staged hasCard, the hold keep rule and cardEnterAt, gestures and glances keyed on camera flags,
 *    hero time per story, pushAt on news cameras.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {roundC} from './helpers.ts';
import type {ShowStoryboard} from '../types.ts';
import {pushAt, type ShowPlan} from '../perf/plan.ts';
import {stageShow} from '../studio/resolve.ts';
import {heroRuns} from '../studio/heroTime.ts';
import {planShow} from '../perf/plan.ts';
import {spansFrames} from '../timing.ts';
import {planCase, podcastFieldProblem, readSnapshot, SNAPSHOT_CASES, snapshotInput} from '../dev/planSnapshot.ts';
import {board, planNews, scene, weeklyLike, type Story} from './fixtures/newsBoards.ts';

const NEW_PLAN = ['issues'];
const NEW_SCENE = ['cam', 'staging', 'cardEnterAt', 'heroHidden', 'slots'];
const legacy = (p: ShowPlan): unknown => {
	const j = JSON.parse(JSON.stringify(p)) as Record<string, unknown> & {scenes: Array<Record<string, unknown>>};
	for (const f of NEW_PLAN) delete j[f];
	for (const sc of j.scenes) for (const f of NEW_SCENE) delete sc[f];
	return j;
};

/** The new fields of a podcast-mode plan: podcast camera, neutral staging with no wipe, no hold, no slots, no issues. */
const assertPodcastFields = (p: ShowPlan, label: string) => {
	assert.deepEqual(p.issues, [], `${label}: issues`);
	p.scenes.forEach((s, k) => {
		const id = p.spans[k].id;
		assert.equal(s.cam.studio, 'podcast', `${label} ${id}: studio`);
		assert.equal(s.cam.id, s.shot, `${label} ${id}: camera id`);
		assert.deepEqual(
			s.staging,
			{sceneId: id, studio: 'podcast', topic: 'neutral', category: null, tag: null, storyKey: null, intent: null, holdHero: false, wipeFrom: null, studioChange: false, forceCut: false, developing: null, rule: 'podcast'},
			`${label} ${id}: staging`,
		);
		assert.equal(s.cardEnterAt, null, `${label} ${id}: cardEnterAt`);
		assert.equal(s.heroHidden, false, `${label} ${id}: heroHidden`);
		assert.equal(s.slots, null, `${label} ${id}: slots`);
	});
};

test('podcast mode: the 8 plan snapshots are unchanged, with and without stageShow', () => {
	assert.equal(SNAPSHOT_CASES.length, 8);
	for (const c of SNAPSHOT_CASES) {
		const want = readSnapshot(c);
		const bare = planCase(c);
		assert.deepEqual(legacy(bare), want, `${c.id}: planShow without staging`);
		assertPodcastFields(bare, c.id);
		// as Show.tsx plans it: stageShow's spans and staging (podcast mode: no news.categories)
		const {sb, tl} = snapshotInput(c.input);
		const staged = stageShow(sb, tl, c.format, c.shortId, 30);
		assert.equal(staged.news, false, `${c.id}: news mode`);
		const seed = `${sb.slug}:${sb.lang}:${c.format}:${c.shortId ?? 'episode'}`;
		const viaStage = planShow({sb, tl, spans: staged.spans, format: c.format, fps: 30, frames: spansFrames(staged.spans), seed, staged});
		assert.deepEqual(legacy(viaStage), want, `${c.id}: planShow with stageShow`);
		assertPodcastFields(viaStage, `${c.id} (staged)`);
	}
});

test('podcast mode: planSnapshot --check reports a studio field that leaks into a podcast plan', () => {
	const c = SNAPSHOT_CASES[0];
	assert.equal(podcastFieldProblem(planCase(c)), null);
	const leak = planCase(c);
	const id = leak.spans[0].id;
	leak.scenes[0] = {...leak.scenes[0], cardEnterAt: 36};
	assert.equal(podcastFieldProblem(leak), `${id}: cardEnterAt 36, heroHidden false, slots null`);
	const tagged = planCase(c);
	tagged.scenes[1] = {...tagged.scenes[1], staging: {...tagged.scenes[1].staging, tag: 'tagHack'}};
	assert.match(podcastFieldProblem(tagged) as string, new RegExp(`^${tagged.spans[1].id}: staging \\{.*"tag":"tagHack"`));
	const issued = planCase(c);
	issued.issues = [{level: 'warning', code: 'staging.heroShort', where: 'x', msg: 'x'}];
	assert.equal(podcastFieldProblem(issued), 'issues: staging.heroShort');
});

// --- news plans -----------------------------------------------------------------------------------------------

const glancesIn = (p: ShowPlan, id: string) => {
	const s = p.spans.find((x) => x.id === id)!;
	return (p.zoo.plan.glances ?? []).filter((g) => g.frame >= s.from && g.frame < s.from + s.durationInFrames);
};
const gesturesIn = (p: ShowPlan, id: string) => {
	const s = p.spans.find((x) => x.id === id)!;
	return p.zoo.gestures.filter((g) => g.frame >= s.from && g.frame < s.from + s.durationInFrames);
};
const sceneOf = (p: ShowPlan, id: string) => p.scenes[p.spans.findIndex((x) => x.id === id)];
/** The card glance (landscape lookY 0.1 / vertical lookY -0.85); two-shot looks at Badger use lookY 0.25. */
const cardGlances = (p: ShowPlan, id: string) => glancesIn(p, id).filter((g) => g.lookY === 0.1 || g.lookY === -0.85);

const HACK: Story = {id: 'inc-fixtureswap', category: 'hack'};

test('news: a headline without rekt has no card and no glance at one, in both formats', () => {
	const sb = weeklyLike([HACK], {shorts: true});
	const land = planNews(sb, {def: 150});
	assert.equal(sceneOf(land, 'st1h').hasCard, false);
	assert.equal(sceneOf(land, 'st1h').heroHidden, false);
	assert.deepEqual(cardGlances(land, 'st1h'), []);
	const vert = planNews(sb, {format: 'vertical', shortId: 'short1', def: 150});
	assert.equal(sceneOf(vert, 'st1h').hasCard, false);
	assert.deepEqual(cardGlances(vert, 'st1h'), []);
	// with rekt it has its card (the meter) and Zoo looks at it
	const rekt = planNews(weeklyLike([{...HACK, rekt: true}], {shorts: true}), {def: 150});
	assert.equal(sceneOf(rekt, 'st1h').hasCard, true);
	assert.equal(cardGlances(rekt, 'st1h').length, 1);
	const rektV = planNews(weeklyLike([{...HACK, rekt: true}], {shorts: true}), {format: 'vertical', shortId: 'short1', def: 150});
	assert.equal(sceneOf(rektV, 'st1h').hasCard, true);
	// C2 repair: a Short's first card scene opens on Zoo (the opening beat) and the meter enters after it (was null);
	// C2 repair 2: the opening beat, then the picture held on the board, then the meter: 90 + 66 frames, which this
	// 150-frame scene clamps to its last CARD_MIN_UP (was 90)
	assert.equal(sceneOf(rektV, 'st1h').cardEnterAt, 105, 'the opening beat and the held picture before the meter');
	// C2: a Short's meter is a card on the board, where Zoo is not in shot: no glance (was up at the card, -0.85)
	assert.equal(sceneOf(rektV, 'st1h').cam.id, 'board');
	assert.deepEqual(cardGlances(rektV, 'st1h'), []);
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('news: the glance sign follows the camera graphic side; a Badger single gets no Zoo glance', () => roundC(() => {
	// opsroom anchor and (round D) newsroom zoo: card on the left of Zoo; virtual set anchor: card on the right
	const ops = planNews(weeklyLike([HACK]), {def: 150});
	const opsDesk = sceneOf(ops, 'st1b');
	assert.equal(opsDesk.cam.studio, 'opsroom');
	assert.equal(opsDesk.cam.graphic, 'left');
	assert.deepEqual(cardGlances(ops, 'st1b').map((g) => g.lookX), [-0.8]);
	// round D (owner decision 2026-11-29): the newsroom's Zoo single has the card on his left too (the dog sits on his
	// right), so the right-hand case is the virtual set's (was the newsroom's)
	const nr = planNews(weeklyLike([{id: 'g-example-court', category: 'enforcement', stage: 'decided'}]), {def: 150});
	const nrDesk = sceneOf(nr, 'st1b');
	assert.equal(nrDesk.cam.studio, 'newsroom');
	assert.equal(nrDesk.cam.graphic, 'left');
	assert.deepEqual(cardGlances(nr, 'st1b').map((g) => g.lookX), [-0.8]);
	const vs = planNews(weeklyLike([{id: 'g-example-launch', category: 'launch', stage: 'live'}]), {def: 150});
	const vsDesk = sceneOf(vs, 'st1b');
	assert.equal(vsDesk.cam.studio, 'virtualset');
	assert.equal(vsDesk.cam.graphic, 'right');
	assert.deepEqual(cardGlances(vs, 'st1b').map((g) => g.lookX), [0.8]);
	// Badger's red flag: a Badger single in landscape and vertical
	const sb = board(
		[scene('s01', 'coldOpen'), scene('h', 'headline'), scene('rf', 'badgerRedFlag'), scene('src', 'sources')],
		{format: 'what-we-know', incidentIds: ['inc-fixtureswap'], categories: {'inc-fixtureswap': 'hack'}},
		{shorts: [{id: 'short1', title: 'S', sceneIds: ['h', 'rf']}]} as Partial<ShowStoryboard>,
	);
	const l = planNews(sb, {def: 150});
	assert.deepEqual(sceneOf(l, 'rf').cam.cast, ['badger']);
	assert.equal(sceneOf(l, 'rf').hasCard, true);
	assert.deepEqual(cardGlances(l, 'rf'), []);
	// vertical: the red flag is named after Badger, so (round C4) its card goes over the hosts' camera with Badger in
	// shot: the ops desk's two-shot and the newsroom's Badger close-up (C2 had the board, with no host in shot)
	const v = planNews(sb, {format: 'vertical', shortId: 'short1', def: 150});
	assert.deepEqual([sceneOf(v, 'rf').cam.id, sceneOf(v, 'rf').cam.cast], ['short', ['zoo', 'badger']]);
	const nrSb = JSON.parse(JSON.stringify(sb)) as ShowStoryboard;
	nrSb.news!.categories = {'inc-fixtureswap': 'company'};
	const nv = planNews(nrSb, {format: 'vertical', shortId: 'short1', def: 150});
	assert.equal(sceneOf(nv, 'rf').cam.id, 'shortBadger');
	assert.deepEqual(sceneOf(nv, 'rf').cam.cast, ['badger']);
	assert.equal(sceneOf(nv, 'rf').hasCard, true);
	assert.deepEqual(cardGlances(nv, 'rf'), []);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('news: Zoo points only where the camera has point; elsewhere he glances', () => roundC(() => {
	const tip = (category: Story['category'], studio: Story['studio']) =>
		board(
			[scene('s01', 'coldOpen'), scene('h', 'headline'), scene('how', 'howItWorked', {onScreen: {nodes: ['A key', 'A wallet']}}), scene('fix', 'zooOneFix'), scene('src', 'sources')],
			{format: 'what-we-know', incidentIds: ['inc-x'], categories: {'inc-x': category}, ...(studio ? {staging: {'inc-x': {studio}}} : {})},
		);
	// virtual set: anchor with point (graphic right), for the explainer and the One Fix
	const vs = planNews(tip('launch', 'virtualset'), {def: 180});
	for (const id of ['how', 'fix']) {
		assert.equal(sceneOf(vs, id).cam.point, true, `vs ${id}`);
		assert.equal(gesturesIn(vs, id).length, 1, `vs ${id}: one point gesture`);
		assert.deepEqual(cardGlances(vs, id), [], `vs ${id}: no card glance while pointing`);
	}
	// ops desk: the explainer has no point camera (Zoo would point away from the board): a glance to the left instead
	const ops = planNews(tip('hack', undefined), {def: 180});
	assert.equal(sceneOf(ops, 'how').cam.point, false);
	assert.equal(sceneOf(ops, 'how').cam.graphic, 'left');
	assert.deepEqual(gesturesIn(ops, 'how'), []);
	assert.deepEqual(cardGlances(ops, 'how').map((g) => g.lookX), [-0.8]);
	// every gesture of every news plan lands in a scene whose camera points
	for (const p of [vs, ops])
		for (const g of p.zoo.gestures) {
			const k = p.spans.findIndex((s) => g.frame >= s.from && g.frame < s.from + s.durationInFrames);
			assert.equal(p.scenes[k].cam.point, true, `gesture at ${g.frame}`);
		}
}));

test('news: held cards enter at 36, at 48 after a wipe, and Zoo looks when they enter', () => {
	// newsroom: a courts story, then a neutral one in the same studio (a backdrop wipe on its first scene)
	const sb = weeklyLike([
		{id: 'g-example-court', category: 'enforcement', stage: 'decided', rekt: true},
		{id: 'g-example-co', category: 'company', rekt: true, backdrop: 'opsec'},
	]);
	const p = planNews(sb, {frames: {st1h: 81, st2h: 93}, def: 150});
	const a = sceneOf(p, 'st1h');
	const b = sceneOf(p, 'st2h');
	assert.equal(b.staging.wipeFrom, 'courts');
	assert.equal(a.cardEnterAt, 36);
	assert.equal(a.reveals.card, 36);
	assert.equal(a.reveals.meter, 44);
	assert.equal(b.cardEnterAt, 48);
	assert.equal(b.reveals.meter, 56);
	assert.equal(a.heroHidden, false);
	const at = p.spans.find((s) => s.id === 'st1h')!.from;
	assert.deepEqual(cardGlances(p, 'st1h').map((g) => g.frame - at), [42]);
	// a scene too short to hold for 36: the card still stays up CARD_MIN_UP (45) frames
	const short = planNews(sb, {frames: {st1h: 60}, def: 150});
	assert.equal(sceneOf(short, 'st1h').cardEnterAt, 15);
	// desk items after the first follow the held card (10 + 4 i after it)
	const desk = sceneOf(p, 'st1a');
	assert.equal(desk.cardEnterAt, null, 'the rekt headline was the story\'s first card scene');
	const p2 = planNews(weeklyLike([{id: 'g-example-court', category: 'enforcement', stage: 'decided'}]), {def: 150});
	const d2 = sceneOf(p2, 'st1a');
	assert.equal(d2.cardEnterAt, 36);
	// repair round 2: the first bullet comes with the held card (never an empty card); the next ones follow it
	assert.equal(d2.reveals.items[0], 36);
	assert.ok(d2.reveals.items[1] >= 50);
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('news: the hold keep rule (rekt headline, first card scene, R4 scenes, single-scene stories, framesHero only)', () => roundC(() => {
	const p = planNews(weeklyLike([{id: 'g-example-court', category: 'enforcement', stage: 'decided'}]), {def: 150});
	const held = (id: string) => sceneOf(p, id).cardEnterAt !== null;
	assert.equal(sceneOf(p, 'st1h').hasCard, false);
	assert.equal(held('st1a'), true, 'first card scene of the story');
	assert.equal(held('st1b'), false, 'second card scene');
	assert.equal(sceneOf(p, 'st1b').heroHidden, true);
	assert.equal(held('fix'), true, 'R4 One Fix');
	// the correction is on the plain wall: there is no story picture to hold, so its card enters as authored
	assert.equal(held('cor'), false, 'R4 correction on the neutral backdrop');
	assert.equal(sceneOf(p, 'cor').staging.topic, 'neutral');
	assert.equal(held('s02'), false, 'head scene');
	assert.equal(held('src'), false, 'full frame');
	assert.equal(sceneOf(p, 'src').heroHidden, true);
	// single-scene story; and the ops desk's Badger single, which does not frame the picture
	const sb = board(
		[scene('s01', 'coldOpen'), scene('one', 'desk'), scene('h', 'headline'), scene('rf', 'badgerRedFlag'), scene('d', 'desk'), scene('src', 'sources')],
		{
			format: 'weekly-roundup',
			incidentIds: ['g-one', 'inc-x'],
			stories: [
				{incidentId: 'g-one', sceneIds: ['one']},
				{incidentId: 'inc-x', sceneIds: ['h', 'rf', 'd']},
			],
			categories: {'g-one': 'company', 'inc-x': 'hack'},
			staging: {'g-one': {backdrop: 'opsec'}},
		},
	);
	const q = planNews(sb, {def: 150});
	assert.equal(sceneOf(q, 'one').cardEnterAt, 48, 'the only scene of a single-scene story (after its wipe from the cold open)');
	assert.equal(sceneOf(q, 'rf').cam.framesHero, false);
	assert.equal(sceneOf(q, 'rf').cardEnterAt, null, 'opsroom badger does not frame the picture');
	assert.equal(sceneOf(q, 'd').cardEnterAt, null, 'not the first card scene of its story');
	// vertical: R4 scenes with a card are held; C2 repair: the Short's first scene (the rekt headline's meter on the
	// board) opens on Zoo before its card (was [false, false, false])
	const v = planNews(weeklyLike([{...HACK, rekt: true}], {shorts: true}), {format: 'vertical', shortId: 'short1', def: 150});
	assert.deepEqual(v.scenes.map((s) => s.cardEnterAt !== null), [true, false, false]);
	const tip = board([scene('h', 'headline'), scene('fix', 'zooOneFix')], {format: 'daily-short', incidentIds: ['inc-x'], categories: {'inc-x': 'hack'}}, {
		shorts: [{id: 'short1', title: 'S', sceneIds: ['h', 'fix']}],
	} as Partial<ShowStoryboard>);
	const tv = planNews(tip, {format: 'vertical', shortId: 'short1', def: 150});
	// round 3 (L2): the tip shows its own picture in the Short, after the wipe from the vault (C2 repair: the vertical
	// hold is 66 + WIPE_FRAMES = 78; was 36 + 12 = 48)
	assert.deepEqual([sceneOf(tv, 'fix').staging.topic, sceneOf(tv, 'fix').staging.wipeFrom, sceneOf(tv, 'fix').cardEnterAt], ['opsec', 'hack', 78]);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('news: every story of a weekly shows its picture for at least 30 frames, in every studio', () => roundC(() => {
	const stories = (studio: Story['studio']): Story[] => [
		{id: 'inc-a', category: 'hack', studio, rekt: true, developing: true},
		{id: 'g-b', category: 'enforcement', stage: 'decided', studio},
		{id: 'g-c', category: 'launch', stage: 'announced', studio},
		{id: 'g-d', category: 'company', studio, backdrop: 'opsec'},
	];
	for (const studio of ['newsroom', 'virtualset', 'opsroom'] as const) {
		const p = planNews(weeklyLike(stories(studio), {scam: true}), {def: 150, frames: {st1h: 210}});
		// C3: the listed Scam of the Week is a hosted beat on Zoo's single in its own studio (was all full frame); its
		// picture is the plain wall, so it is not a hero story
		const sotw = p.scenes[p.spans.findIndex((s) => s.id === 'sotw')];
		assert.deepEqual([sotw.cam.full, sotw.cam.studio, sotw.cam.cast.join()], [false, 'opsroom', 'zoo'], studio);
		const runs = heroRuns(p);
		assert.deepEqual(runs.map((r) => r.story).sort(), ['g-b', 'g-c', 'g-d', 'inc-a', 'opsec-tip:fix'], studio);
		for (const r of runs) assert.ok(r.frames >= 30, `${studio} ${r.story}: ${r.frames} frames`);
		// round D repair (owner decision 2026-11-29 round; review:engineering d1, M09): cardHoldIssues now counts a shot
		// carried over a scene cut, and this timeline has no words, so pacing has no sentence break to cut at: the carried
		// Zoo-single holds of each story's desk scenes warn (they did before only when one scene held them alone)
		assert.deepEqual(p.issues.filter((i) => i.code !== 'pacing.cardHold'), [], studio);
		assert.deepEqual(p.issues.filter((i) => i.code === 'pacing.cardHold').map((i) => i.where), ['st1a', 'st1b', 'st2b', 'st3b', 'st4b', ...(studio === 'opsroom' ? ['sotw'] : [])], studio);
	}
	// a single rekt headline of 50 frames cannot hold its picture: staging.heroShort with its message
	const sb = board([scene('s01', 'coldOpen'), scene('h', 'headline', {rekt: {usd: 1200000, source: 'a'}}), scene('src', 'sources')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-x'],
		stories: [{incidentId: 'inc-x', sceneIds: ['h']}],
		categories: {'inc-x': 'hack'},
	});
	const p = planNews(sb, {frames: {h: 50}, def: 150});
	assert.deepEqual(p.issues, [
		{level: 'warning', code: 'staging.heroShort', where: 'h', msg: 'story inc-x shows its hack picture uncovered for at most 5 frames in a row (needs 30): a scene is too short to hold it before its card'},
	]);
	// a story whose only scene is an ops-desk Badger single (no camera frames the picture, not full frame) after a
	// same-studio story keeps its drawn topic and never shows it: staging.heroShort with 0 frames
	const badger = board(
		[scene('s01', 'coldOpen'), scene('sh', 'headline', {rekt: {usd: 1200000, source: 'a'}, onScreen: {title: 'FixtureSwap support scam', loss: '$1.2M'}}), scene('sd', 'desk'), scene('rf', 'badgerRedFlag'), scene('src', 'sources')],
		{
			format: 'weekly-roundup',
			incidentIds: ['scam-a', 'inc-b'],
			stories: [{incidentId: 'scam-a', sceneIds: ['sh', 'sd']}, {incidentId: 'inc-b', sceneIds: ['rf']}],
			categories: {'scam-a': 'scam', 'inc-b': 'hack'},
		},
	);
	const bp = planNews(badger, {def: 150});
	const rf = sceneOf(bp, 'rf');
	assert.equal(rf.cam.framesHero, false);
	assert.equal(rf.cam.full, false);
	assert.deepEqual(heroRuns(bp).map((r) => [r.story, r.frames]), [['inc-b', 0]]);
	// (round D repair, M09: the headline's meter card carried into the desk scene on the same camera warns too)
	assert.deepEqual(bp.issues, [
		{level: 'warning', code: 'staging.heroShort', where: 'rf', msg: 'story inc-b shows its hack picture uncovered for at most 0 frames in a row (needs 30): a scene is too short to hold it before its card'},
		{level: 'warning', code: 'pacing.cardHold', where: 'sd', msg: 'the anchor camera shows a host and the card for 10.0 s in one shot (about 8 s at most): give the line a sentence break or split the card'},
	]);
	// vertical plans have no hero-time rule
	assert.deepEqual(heroRuns(planNews(weeklyLike([HACK], {shorts: true}), {format: 'vertical', shortId: 'short1'})), []);
}));

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('news: pushAt is 1 on cameras at push 1 and on full frames; a pushed camera still pushes', () => roundC(() => {
	const p = planNews(weeklyLike([HACK, {id: 'g-b', category: 'enforcement', stage: 'decided'}]), {def: 150});
	let flat = 0;
	p.scenes.forEach((s, k) => {
		const sp = p.spans[k];
		const mid = sp.from + Math.floor(sp.durationInFrames / 2);
		if (s.cam.push === 1 || s.cam.full) {
			flat++;
			assert.equal(pushAt(p, k, mid), 1, sp.id);
		}
	});
	assert.ok(flat >= 10);
	// the ops desk's wide (push 1.03) on a cold open of 150 frames
	const ops = planNews(board([scene('h', 'headline'), scene('d', 'desk', {onScreen: {}})], {format: 'what-we-know', incidentIds: ['inc-x'], categories: {'inc-x': 'hack'}}), {def: 150});
	const k = ops.spans.findIndex((s) => s.id === 'd');
	assert.equal(ops.scenes[k].cam.id, 'wide');
	assert.equal(ops.scenes[k].cam.push, 1.03);
	assert.ok(pushAt(ops, k, ops.spans[k].from + 75) > 1.01);
}));

test('news: two plans of the same storyboard are identical', () => {
	const sb = weeklyLike([{...HACK, rekt: true}, {id: 'g-b', category: 'enforcement', stage: 'decided'}], {shorts: true});
	assert.deepEqual(JSON.parse(JSON.stringify(planNews(sb, {def: 150}))), JSON.parse(JSON.stringify(planNews(sb, {def: 150}))));
	assert.deepEqual(JSON.parse(JSON.stringify(planNews(sb, {format: 'vertical', shortId: 'short1'}))), JSON.parse(JSON.stringify(planNews(sb, {format: 'vertical', shortId: 'short1'}))));
});
