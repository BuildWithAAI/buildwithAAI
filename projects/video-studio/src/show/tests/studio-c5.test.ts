/**
 * Round C5 (repair round 2 after the fifth art, standards and engineering reviews of the news-studio demo): each test
 * pins one fix or one planted defect and fails on the code before it (made-up names only: FixtureSwap, Example Wire).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ShowStoryboard} from '../types.ts';
import {DESK_PLATE} from '../studios/newsroom/studio.ts';
import {HOSTED_SCAM_INTENT, resolveBackdrop, rundownMarks, stageShow} from '../studio/resolve.ts';
import {cardStatic, heroCoveredFrom, opensSegmentIn, planShow, wipeBarShown} from '../perf/plan.ts';
import {shortRunsAll, type RunScene} from '../studio/opening.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {spansFrames, type ShowSpan} from '../timing.ts';
import {markShown, placementAt, scenePlate} from '../furniture/rules.ts';
import {checkReviewBand, checkSlots} from '../studio/checks.ts';
import {REVIEW_NEWS} from '../layout/boxes.ts';
import {enterShown, newsGlide} from '../graphics/reveal.ts';
import {validateShowStoryboard} from '../validate.ts';
import {board, planNews, scene, timeline} from './fixtures/newsBoards.ts';
import {clone, fixture, mock, roundC} from './helpers.ts';

const plans = () => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	return [null, ...(sb.shorts ?? []).map((s) => s.id)].map((id) => {
		const format = id ? ('vertical' as const) : ('landscape' as const);
		const staged = stageShow(sb, tl, format, id, 30);
		return {id, staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'c5', staged})};
	});
};

// --- card entrances -------------------------------------------------------------------------------------------------

test('C5: on every card entrance the frame the picture goes shows the card, and the card glides in over its frames', () => {
	let n = 0;
	for (const {id, staged, plan} of plans())
		staged.spans.forEach((_, k) => {
			const p = plan.scenes[k];
			if (p.staging.studio === 'podcast' || !p.hasCard || cardStatic(plan, k, opensSegmentIn(staged.spans, k))) return;
			const c = heroCoveredFrom(plan, k, opensSegmentIn(staged.spans, k));
			if (c === null) return;
			n++;
			// the picture is hidden from c: the card must be drawn on frame c itself (it was drawn from c + 1)
			assert.equal(c, p.reveals.card, `${id ?? 'episode'} ${staged.spans[k].id}`);
			assert.ok(enterShown(c, p.reveals.card, newsGlide(c, p.reveals.card), true), `${id ?? 'episode'} ${staged.spans[k].id}: no card on frame ${c}`);
			assert.ok(!enterShown(c - 1, p.reveals.card, newsGlide(c - 1, p.reveals.card), true));
		});
	assert.ok(n >= 6, `${n} card entrances checked`);
	// the glide still moves three frames in (the decel curve was at 0.8 there: a pop) and lands on ENTER_FRAMES
	assert.equal(newsGlide(100, 100), 0);
	assert.ok(newsGlide(103, 100) < 0.55, `${newsGlide(103, 100)}`);
	assert.equal(newsGlide(110, 100), 1);
	// podcast mode keeps its old rule (nothing at p = 0), so its pixels do not move
	assert.equal(enterShown(100, 100, 0, false), false);
});

// --- Shorts: a beat keeps the episode's staging, an outro is never a story's scene ------------------------------------

const beatBoard = (developing: boolean): ShowStoryboard =>
	board(
		[scene('s01', 'coldOpen'), scene('h1', 'headline', developing ? {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}} : {}), scene('d1', 'desk'), scene('fix', 'zooOneFix'), scene('b1', 'beat', {minDurationSec: 2}), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}} as never)],
		{format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h1', 'd1']}], categories: {'inc-a': developing ? 'hack' : 'enforcement'}, stages: {'inc-a': 'decided'}, ...(developing ? {developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'}} : {})} as ShowStoryboard['news'],
		{shorts: [{id: 'x', title: 'X', sceneIds: ['h1', 'd1', 'b1', 'cta']}]} as Partial<ShowStoryboard>,
	);

test('C5: a Short\'s beat that follows the One Fix in the episode carries the One Fix\'s picture and tag, never the lead story\'s', () => {
	for (const developing of [false, true]) {
		const sb = beatBoard(developing);
		const ep = stageShow(sb, timeline(sb), 'landscape', null, 30).scenes.find((s) => s.sceneId === 'b1')!;
		const sh = stageShow(sb, timeline(sb), 'vertical', 'x', 30).scenes.find((s) => s.sceneId === 'b1')!;
		// was: ENFORCEMENT (or INCIDENT + DEVELOPING) over the One Fix's phone and padlock
		assert.deepEqual([sh.tag, sh.topic, sh.developing], ['tagOpsecTip', 'opsec', null], `developing ${developing}`);
		assert.deepEqual([sh.tag, sh.topic], [ep.tag, ep.topic]);
	}
});

test('C5: an unlisted beat between two scenes of a developing story keeps DEVELOPING, in the episode and in a Short', () => {
	const sb = board(
		[scene('h1', 'headline', {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}}), scene('b1', 'beat', {minDurationSec: 2}), scene('d1', 'desk')],
		{format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h1', 'd1']}], categories: {'inc-a': 'hack'}, developing: {label: 'DEVELOPING', asOf: '2026-11-29T06:00:00Z'}} as ShowStoryboard['news'],
		{shorts: [{id: 'x', title: 'X', sceneIds: ['h1', 'b1', 'd1']}]} as Partial<ShowStoryboard>,
	);
	for (const [format, id] of [['landscape', null], ['vertical', 'x']] as const) {
		const b = stageShow(sb, timeline(sb), format, id, 30).scenes.find((s) => s.sceneId === 'b1')!;
		assert.equal(b.developing?.label, 'DEVELOPING', format);
		assert.equal(b.tag, 'tagHack', format);
	}
});

test('C5 (L2): an outro end screen listed in a story still shows the plain wall in a Short, as the backdrop rule says', () => {
	const sb = board([scene('h', 'headline'), scene('d', 'desk'), scene('end', 'outroEndScreen')], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd', 'end']}], categories: {'inc-a': 'enforcement'}, stages: {'inc-a': 'decided'}} as ShowStoryboard['news'], {
		shorts: [{id: 'x', title: 'X', sceneIds: ['h', 'end']}],
	} as Partial<ShowStoryboard>);
	const end = stageShow(sb, timeline(sb), 'vertical', 'x', 30).scenes.find((s) => s.sceneId === 'end')!;
	assert.equal(resolveBackdrop(sb, 'end'), 'neutral');
	assert.deepEqual([end.topic, end.tag], ['neutral', null]);
});

test('C5: the hosted Scam of the Week stays a landscape rule; a Short keeps its own card camera', () => {
	const sb = board([scene('h', 'headline'), scene('sc', 'scamOfTheWeek')], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h']}], categories: {'inc-a': 'hack'}} as ShowStoryboard['news'], {
		shorts: [{id: 'x', title: 'X', sceneIds: ['h', 'sc']}],
	} as Partial<ShowStoryboard>);
	assert.equal(stageShow(sb, timeline(sb), 'landscape', null, 30).scenes[1].intent, 'zooR');
	assert.notEqual(stageShow(sb, timeline(sb), 'vertical', 'x', 30).scenes[1].intent, HOSTED_SCAM_INTENT);
});

// --- L3 in a Short: a picture change behind a held camera lands on a cut ------------------------------------------------

test('C5 (L3): in a Short, a new picture behind the hosts camera the scene before ended on opens on the other hosts camera', () => {
	const spec = STUDIO_SPECS.newsroom;
	const two = spec.camera('vertical', 'two', {seg: 'desk', topic: 'courts', hasCard: false});
	const mk = (topic: 'courts' | 'opsec', cuts: number[]): RunScene => ({cam: two, hasCard: false, cardEnterAt: null, heroHidden: false, slots: spec.slots('vertical', two), staging: {topic}, cuts});
	const span = (k: number): ShowSpan => ({index: k, id: `s${k}`, segment: 'desk', from: k * 200, durationInFrames: 200, sceneFrames: 200, srcFrom: k * 200, transition: 'cut', transitionFrames: 0, tail: 0});
	const runs = shortRunsAll([span(0), span(1)], [mk('courts', []), mk('opsec', [70, 150])]);
	assert.equal(runs[0][runs[0].length - 1].cam.id, two.id);
	assert.notEqual(runs[1][0].cam.id, two.id, 'the change lands on a cut');
	assert.deepEqual(runs[1].map((r) => [r.from, r.kind, r.card]), [[0, 'picture', false], [70, 'scene', true]]);
	// the same picture keeps the one shot (the rule is narrow)
	const same = shortRunsAll([span(0), span(1)], [mk('courts', []), mk('courts', [70, 150])]);
	assert.deepEqual(same[1].map((r) => r.cam.id), [two.id]);
});

test('C5 (L3): every Short scene boundary of the demo with a new picture is a camera cut or draws the bar', () => {
	for (const {id, staged, plan} of plans()) {
		if (!id) continue;
		staged.spans.forEach((_, k) => {
			if (k === 0 || staged.scenes[k - 1].topic === staged.scenes[k].topic) return;
			const before = shortRunsAll(plan.spans, plan.scenes as never)[k - 1];
			const now = shortRunsAll(plan.spans, plan.scenes as never)[k];
			const cut = before[before.length - 1].cam.id !== now[0].cam.id;
			assert.ok(cut || wipeBarShown(plan, k, opensSegmentIn(staged.spans, k)), `${id} ${staged.spans[k].id}`);
		});
	}
});

// --- L4, L5 ---------------------------------------------------------------------------------------------------------

test('C5 (L4): a full-frame scene listed in a story warns (its tag would leave the studio\'s tag home and come back)', () => {
	const sb = board([scene('h', 'headline'), scene('src', 'sources')], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'src']}], categories: {'inc-a': 'hack'}} as ShowStoryboard['news']);
	const got = validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'stories.fullFrame');
	assert.deepEqual(got.map((i) => `${i.level} ${i.where}: ${i.msg}`), ['warning storyboard.news.stories inc-a: scene "src" (sources) is full frame: its tag moves from the studio\'s tag home to the top right and back inside the story; leave it out of news.stories']);
	(sb.news as {stories: Array<{incidentId: string; sceneIds: string[]}>}).stories[0].sceneIds = ['h'];
	assert.deepEqual(validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'stories.fullFrame'), []);
});

test('C5 (L5): the newsroom and the ops desk carry a channel mark in the bottom strap that clears faces, the safe area and the review badges on every camera', () => {
	for (const studio of ['newsroom', 'opsroom'] as const) {
		const spec = STUDIO_SPECS[studio];
		assert.equal(spec.channelBug?.('vertical', spec.cameras('vertical')[0]), null, `${studio}: a Short keeps its own mark`);
		for (const cam of spec.cameras('landscape')) {
			// round D repair (owner decision 2026-11-29, review:art r1): every newsroom desk camera carries the channel
			// name on the desk plate (DESK_PLATE), so the strap chip is left for its full-frame cards (one name a frame);
			// the desk plate is held to the same checks as the chip
			const desk = studio === 'newsroom' && !cam.full;
			const bug: {x: number; y: number; w: number; h: number} | null | undefined = desk ? DESK_PLATE : spec.channelBug?.('landscape', cam);
			if (desk) assert.equal(spec.channelBug?.('landscape', cam), null, `newsroom ${cam.id}: no strap chip under the desk plate`);
			assert.ok(bug, `${studio} ${cam.id}`);
			assert.deepEqual([...checkSlots(cam, [{what: 'channel mark', box: bug}]), ...checkReviewBand(cam, [{what: 'channel mark', box: bug}], REVIEW_NEWS.landscape.band)], [], `${studio} ${cam.id}`);
		}
	}
	// the newsroom's at the right end (the lower thirds hang at the left), the ops desk's at the left end
	assert.equal(STUDIO_SPECS.newsroom.channelBug?.('landscape', STUDIO_SPECS.newsroom.cameras('landscape').find((c) => c.full)!)?.x, 1524);
	assert.equal(DESK_PLATE.x + DESK_PLATE.w, 1824);
	assert.equal(STUDIO_SPECS.opsroom.channelBug?.('landscape', STUDIO_SPECS.opsroom.cameras('landscape')[0])?.x, 96);
	assert.equal(STUDIO_SPECS.virtualset.channelBug, undefined);
});

test('C5: markShown gives way to a card over the mark (planted), and shows it when nothing covers it', () => {
	const sb = board([scene('h', 'headline')], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h']}], categories: {'inc-a': 'enforcement'}} as ShowStoryboard['news']);
	const plan = planNews(sb);
	const staged = stageShow(sb, timeline(sb), 'landscape', null, 30);
	const placement = placementAt(sb, staged, plan.scenes, 10, false);
	const sign = {x: 1524, y: 980, w: 300, h: 44};
	assert.equal(markShown({news: true, placement, signs: [sign], blockers: [], format: 'landscape'}), true);
	assert.equal(markShown({news: true, placement, signs: [sign], blockers: [{x: 1400, y: 900, w: 400, h: 100}], format: 'landscape'}), false);
});

// --- the headline plate keeps one width -----------------------------------------------------------------------------

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C5: a landscape headline keeps the narrowest plate of its camera runs, so it never re-wraps on a cutaway', () => roundC(() => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'c5', staged});
	let multi = 0;
	const got: Record<string, number> = {};
	staged.spans.forEach((sp, k) => {
		if (sp.segment !== 'headline') return;
		const widths = new Set<number>();
		for (let f = sp.from; f < sp.from + sp.durationInFrames; f += 3) {
			const pl = placementAt(sb, staged, plan.scenes, f, false);
			if (pl?.mode === 'lowerThird' && pl.sceneId === sp.id && pl.lowerThird) widths.add(pl.lowerThird.maxW);
		}
		if ((plan.scenes[k].runs?.length ?? 1) > 1) multi++;
		assert.ok(widths.size <= 1, `${sp.id}: plate widths ${[...widths].join(', ')}`);
		if (widths.size) got[sp.id] = [...widths][0];
	});
	assert.ok(multi >= 1, 'a headline with a cutaway is checked');
	// round D (round C's open engineering finding: the test compared scenePlate with itself): literal widths per demo
	// headline. The newsroom's two-shot plate is 1300 wide and Zoo's single's 880, so a headline that cuts between
	// them must show 880 throughout
	assert.deepEqual(got, PLATE_WIDTHS);
}));

/** Round D: the plate width each demo headline shows (the narrowest of its camera runs). */
const PLATE_WIDTHS: Record<string, number> = {s03: 900, s11: 1196, s07: 1300, s09: 880, s16: 880};

test('C5 (round D): scenePlate picks the narrowest plate of a scene\'s runs, whichever run comes first (planted)', () => {
	const sb = board([scene('s01', 'coldOpen'), scene('h', 'headline'), scene('d', 'desk')], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd']}], categories: {'inc-a': 'enforcement'}} as ShowStoryboard['news']);
	const staged = stageShow(sb, timeline(sb), 'landscape', null, 30);
	const plan = planNews(sb);
	const k = staged.spans.findIndex((x) => x.id === 'h');
	const wide = {x: 96, y: 784, edge: 'top' as const, maxW: 1300, sourceAlign: 'left' as const, sourceMaxW: 1300};
	const narrow = {...wide, maxW: 880, sourceMaxW: 880};
	const slotsWith = (lt: typeof wide) => ({...plan.scenes[k].slots!, lowerThird: lt});
	const withRuns = (first: typeof wide, second: typeof wide) => {
		const planned = plan.scenes.map((p, j) => (j === k ? {...p, slots: slotsWith(first), runs: [{from: 0, cam: p.cam, slots: slotsWith(first), card: true, kind: 'scene' as const}, {from: 40, cam: p.cam, slots: slotsWith(second), card: true, kind: 'cutaway' as const}]} : p));
		return scenePlate(staged, planned, k)?.maxW;
	};
	assert.equal(withRuns(wide, narrow), 880, 'the narrow plate of a later run wins');
	assert.equal(withRuns(narrow, wide), 880, 'the narrow plate of the first run wins');
	assert.equal(withRuns(wide, wide), 1300);
});

// --- mutation survivors (eng-r5): one planted case each ---------------------------------------------------------------

test('C5: rundownMarks marks no desk card after the first story scene', () => {
	const sb = board([scene('r', 'desk', {onScreen: {title: 'Rundown', bullets: ['A drain', 'A ruling']}}), scene('h', 'headline', {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}}), scene('late', 'desk', {onScreen: {title: 'More', bullets: ['A', 'B']}})], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a'],
		stories: [{incidentId: 'inc-a', sceneIds: ['h']}],
		categories: {'inc-a': 'hack'},
	} as ShowStoryboard['news']);
	assert.deepEqual(rundownMarks(sb, 'r'), [true, false]);
	assert.equal(rundownMarks(sb, 'late'), null);
});

test('C5: a headline that cannot fit the Short\'s plate is refused only when a Short shows it (headline.overflow, vertical)', () => {
	// wide capitals: fits the landscape plate at its floor, not the vertical one
	const title = 'MWMWMWMWMW MWMWMWMWMW MWMWMWMWMW MWMWMWMWMW';
	const sb = board([scene('h', 'headline', {onScreen: {title}})], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h']}], categories: {'inc-a': 'hack'}} as ShowStoryboard['news'], {
		shorts: [{id: 'x', title: 'X', sceneIds: ['h']}],
	} as Partial<ShowStoryboard>);
	const got = validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'headline.overflow');
	assert.deepEqual(got.map((i) => `${i.level} ${i.where}: ${i.msg}`), ['error scenes[0] h: the headline cannot fit two lines of the vertical lower third at its floor (42 px in 916 px; headlineFit.ts): shorten it']);
	const off = clone(sb);
	off.shorts = [];
	assert.deepEqual(validateShowStoryboard(off, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'headline.overflow'), []);
});

test('C5: planShow surfaces a 20 s static scene as pacing.hold in plan.issues', () => {
	const sb = board([scene('h', 'headline'), scene('d', 'desk', {onScreen: {}})], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd']}], categories: {'inc-a': 'hack'}} as ShowStoryboard['news']);
	const plan = planNews(sb, {frames: {d: 600}});
	assert.ok(plan.issues.some((i) => i.code === 'pacing.hold' && i.where === 'd'), plan.issues.map((i) => `${i.code} ${i.where}`).join(', '));
});
