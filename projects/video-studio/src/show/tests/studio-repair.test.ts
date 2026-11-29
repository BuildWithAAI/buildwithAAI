/**
 * Repair round 1 after the art-director, broadcast-standards and engineering reviews of the news-studio demo: each
 * test pins one fix and fails on the code before it (made-up names only).
 *  - the story picture stays up until a card has landed over it, then goes; a cold-open kicker never covers it;
 *  - a Short's first card is on screen from frame 0; an explainer's card comes with its first node;
 *  - a studio change that would jump Zoo across the frame opens on the establishing camera during the hold;
 *  - the sign-off button chip; name plates clear of the furniture; the explainer's label follows the story;
 *  - segment.long; the demo fixture's furniture over every frame (F1-F3, T5).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ShowScene, ShowStoryboard} from '../types.ts';
import {spansFrames, spanAt} from '../timing.ts';
import {buttonChipBox, cardStatic, deskButton, firstItemWithCard, heroCoveredFrom, newsReveals, openingCam, planShow} from '../perf/plan.ts';
import {newsSegmentTag} from '../segments.ts';
import {validateShowStoryboard} from '../validate.ts';
import {stageShow} from '../studio/resolve.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {developingSite, placementAt, placementBoxes, signsClear, tagRowBox, tagSite} from '../furniture/rules.ts';
import {plateBoxes} from '../studios/opsroom/spec.ts';
import {REVIEW_NEWS} from '../layout/boxes.ts';
import {board, planNews, scene, weeklyLike} from './fixtures/newsBoards.ts';
import {fixture, mock, roundC} from './helpers.ts';

const sceneOf = (p: ReturnType<typeof planNews>, id: string) => p.scenes[p.spans.findIndex((s) => s.id === id)];
const kOf = (p: ReturnType<typeof planNews>, id: string) => p.spans.findIndex((s) => s.id === id);

test('repair: the story picture stays up until the card has landed, then goes; a cold-open kicker never hides it', () => {
	const p = planNews(weeklyLike([{id: 'g-court', category: 'enforcement', stage: 'decided'}]), {def: 150});
	// the first card scene is held: the picture goes once the card has slid in, not at the cut
	const a = kOf(p, 'st1a');
	assert.equal(p.scenes[a].cardEnterAt, 36);
	// round C4: from the card's first frame (was 36 + CARD_IN_FRAMES, when it landed)
	assert.equal(heroCoveredFrom(p, a, true), 36);
	// the second card scene continues its segment: its card is simply there, so the picture is hidden from frame 0
	const b = kOf(p, 'st1b');
	assert.equal(cardStatic(p, b, false), true);
	assert.equal(heroCoveredFrom(p, b, false), 0);
	// the cold open's kicker is small and low: the centre screen keeps its picture
	assert.equal(p.scenes[0].hasCard, true);
	assert.equal(heroCoveredFrom(p, 0, true), null);
	// a scene with no card never hides it
	assert.equal(heroCoveredFrom(p, kOf(p, 'st1h'), true), null);
});

test('repair: a Short never opens on an empty wall or a lone source line (C2 repair: it opens on Zoo, then the card)', () => {
	const v = planNews(weeklyLike([{id: 'inc-a', category: 'hack', rekt: true, developing: true}], {shorts: true}), {format: 'vertical', shortId: 'short1', def: 150});
	// C2 repair (art check): the first card enters after the 3 s opening beat on the hosts (was on screen from frame 0)
	// C2 repair 2: after the opening beat AND the picture held on the board (90 + 66, clamped to 150 - 45; was 90)
	assert.equal(v.scenes[0].reveals.card, 105);
	assert.equal(cardStatic(v, 0, true), false);
	assert.equal(heroCoveredFrom(v, 0, true), 105);
	assert.equal(openingCam(v, 0)?.cam.cast.includes('zoo'), true, 'the opening beat has Zoo in shot');
	// later scenes: a continuing card is simply there; C2: an unheld card on the board (no hosts) is there at once too,
	// as on a full frame (it never slides over an empty wall); a held one slides in after the picture
	assert.equal(cardStatic(v, 1, false), true, 'a continuing card is simply there');
	assert.equal(v.scenes[1].cam.id, 'board');
	assert.equal(cardStatic(v, 1, true), v.scenes[1].cardEnterAt === null);
});

test('repair: an explainer\'s card comes with its first node (no empty slots), and at once on a full-frame camera', () => {
	const r = {card: 6, items: [90, 120, 150], meter: null};
	const cams = STUDIO_SPECS.opsroom;
	const anchor = cams.camera('landscape', 'zooL', {seg: 'howItWorked', topic: 'hack', hasCard: true});
	const full = cams.camera('vertical', 'none', {seg: 'howItWorked', topic: 'hack', hasCard: true});
	assert.deepEqual(newsReveals(r, {seg: 'howItWorked', cam: anchor, k: 3, format: 'landscape', durationInFrames: 300}), {card: 80, items: [90, 120, 150], meter: null});
	// repair round 2: the first node is drawn with the card frame (entering as the card slides; in full on a static
	// full-frame card), so no frame shows the card and its source line with an empty board
	assert.deepEqual(firstItemWithCard({card: 80, items: [90, 120, 150], meter: null}, 'howItWorked', false), {card: 80, items: [80, 120, 150], meter: null});
	assert.deepEqual(newsReveals(r, {seg: 'howItWorked', cam: full, k: 3, format: 'vertical', durationInFrames: 300}), {card: 0, items: [90, 120, 150], meter: null});
	assert.deepEqual(firstItemWithCard({card: 0, items: [90, 120, 150], meter: null}, 'howItWorked', true), {card: 0, items: [-11, 120, 150], meter: null});
	// the card still stays up CARD_MIN_UP (45) frames in a short scene
	assert.equal(newsReveals(r, {seg: 'howItWorked', cam: anchor, k: 3, format: 'landscape', durationInFrames: 100}).card, 55);
	// other segments keep their reveals
	assert.deepEqual(newsReveals(r, {seg: 'desk', cam: anchor, k: 3, format: 'landscape', durationInFrames: 300}), r);
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('repair: a studio change that jumps Zoo across the frame opens on the establishing camera while the picture holds', () => roundC(() => {
	// round D (owner decision 2026-11-29): the newsroom's Zoo single has Zoo on the RIGHT (the dog sits on his right),
	// as the ops desk's anchor does, so the jump is newsroom -> virtual set now (was newsroom -> ops desk)
	// rundown desk in the newsroom (Zoo single on the right), then a rekt incident headline in the virtual set (Zoo left)
	const sb = board([scene('s01', 'coldOpen'), scene('s02', 'desk'), scene('h', 'headline', {rekt: {usd: 1200000, source: 'a'}}), scene('d', 'desk')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a'],
		stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd']}],
		categories: {'inc-a': 'hack'},
		staging: {'inc-a': {studio: 'virtualset'}},
	});
	const p = planNews(sb, {def: 150});
	const k = kOf(p, 'h');
	assert.deepEqual([sceneOf(p, 's02').cam.studio, sceneOf(p, 's02').cam.id, p.scenes[k].cam.studio], ['newsroom', 'zoo', 'virtualset']);
	const o = openingCam(p, k);
	assert.ok(o);
	assert.deepEqual([o.cam.studio, o.cam.cast.length, o.until], ['virtualset', 2, 36]);
	// no jump, no opening: the ops desk's anchor keeps Zoo on the right, as the newsroom's Zoo single does now
	const ops = planNews({...sb, news: {...sb.news, staging: {}}} as ShowStoryboard, {def: 150});
	assert.deepEqual([ops.scenes[k].cam.studio, ops.scenes[k].cam.id], ['opsroom', 'anchor']);
	assert.equal(openingCam(ops, k), null);
}));

test('repair: the sign-off (a desk scene with only a button) draws its button in news mode, never in podcast mode', () => {
	const cta = scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}} as Partial<ShowScene>);
	assert.equal(deskButton(cta, 'desk', true), 'Subscribe');
	assert.equal(deskButton(cta, 'desk', false), null);
	assert.equal(deskButton(scene('d', 'desk'), 'desk', true), null, 'a desk card carries its own copy');
	const p = planNews(weeklyLike([{id: 'g-court', category: 'enforcement', stage: 'decided'}]), {def: 150});
	const c = sceneOf(p, 'cta');
	assert.deepEqual([c.hasCard, c.cam.id, c.staging.tag], [false, 'two', null], 'the chip is not a card: the two-shot stays, no topic tag');
	// the chip sits in the two-shot's kicker place, clear of the tag row
	const chip = STUDIO_SPECS.newsroom.boxes('landscape', 'coldOpen', c.cam).card;
	assert.deepEqual(chip, {x: 1264, y: 930, w: 560, h: 72});
	const row = tagRowBox(STUDIO_SPECS.newsroom.slots('landscape', c.cam)!.tagRow, true, 'landscape', true);
	assert.ok(row.x + row.w <= chip.x, 'tag row ends left of the chip');
});

test('repair: name plates never sit under a furniture row (the ops desk Badger plate drops under the tag row)', () => {
	const ops = STUDIO_SPECS.opsroom;
	const badger = ops.camera('landscape', 'badgerC', {seg: 'beat', topic: 'hack', hasCard: false});
	const plates = plateBoxes(badger);
	assert.equal(plates.length, 1);
	// the repair-1 row {96, 922, left, stack up} met Badger's plate (it drops); round 3 (L4): the home row on the right
	// clears it, so the plate stays up (was false at the home slot)
	const old = tagRowBox({x: 96, y: 922, maxW: 1000, align: 'left', stack: 'up'}, true, 'landscape', true);
	assert.equal(signsClear(plates, [old]), false, 'Badger plate meets the old tag row with DEVELOPING');
	const row = tagRowBox(ops.slots('landscape', badger)!.tagRow, true, 'landscape', true);
	assert.equal(signsClear(plates, [row]), true, 'the home row clears Badger plate');
	// the two-shot's plates: round 3 (L4) puts the home row over Badger's plate on the console (y 784-868), so the plates
	// give way whenever the row is up (was clear at {1824, 922}); with no row (a head scene) they stay
	const wide = ops.camera('landscape', 'wide', {seg: 'desk', topic: 'hack', hasCard: false});
	assert.equal(plateBoxes(wide).length, 2);
	assert.equal(signsClear(plateBoxes(wide), [tagRowBox(ops.slots('landscape', wide)!.tagRow, false, 'landscape', false)]), false);
	assert.equal(signsClear(plateBoxes(wide), []), true);
});

test('repair: the explainer\'s label follows the story (How it worked / works / will work)', () => {
	const sc = {rekt: undefined};
	assert.equal(newsSegmentTag('howItWorked', sc, {category: 'hack', storyKey: 'a'}), 'howItWorked');
	assert.equal(newsSegmentTag('howItWorked', sc, {category: 'launch', storyKey: 'd'}, {d: 'announced'}), 'howItWillWork');
	assert.equal(newsSegmentTag('howItWorked', sc, {category: 'launch', storyKey: 'd'}, {d: 'live'}), 'howItWorks');
	assert.equal(newsSegmentTag('howItWorked', sc, {category: 'regulation', storyKey: 'b'}), 'howItWorks');
	assert.equal(newsSegmentTag('howItWorked', sc, {category: null, storyKey: null}), 'howItWorked', 'podcast mode unchanged');
	assert.equal(newsSegmentTag('zooOneFix', sc, {category: 'launch', storyKey: 'd'}), 'oneFix');
	// the demo's announced feature
	const sb = fixture('news-studios-demo');
	const st = stageShow(sb, mock(sb), 'landscape', null, 30);
	const k = st.spans.findIndex((s) => s.id === 's12');
	assert.equal(newsSegmentTag('howItWorked', sb.scenes[st.spans[k].index], st.scenes[k], sb.news?.stages), 'howItWillWork');
});

test('repair: a segment name on air over SEGMENT_MAX_CHARS is refused (segment.long), with the exact message', () => {
	const sb = weeklyLike([{id: 'inc-a', category: 'hack', rekt: true}]);
	sb.scenes.splice(3, 0, scene('how', 'howItWorked'));
	sb.news!.stories![0].sceneIds.push('how');
	sb.showUi = {howItWorked: 'How the whole thing worked, step by step'};
	const issues = validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'segment.long');
	assert.deepEqual(issues.map((i) => `${i.level} ${i.where}: ${i.msg}`), ['error storyboard.showUi.howItWorked: segment name "How the whole thing worked, step by step" is 40 characters; the segment tag is sized for 24']);
	sb.showUi = {};
	assert.deepEqual(validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'segment.long'), []);
});

test('T5 on the demo fixture: placementAt over every frame of the episode and the three Shorts (F1-F3, review band)', () => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	for (const [format, shortId] of [['landscape', null], ...(sb.shorts ?? []).map((s) => ['vertical', s.id])] as Array<['landscape' | 'vertical', string | null]>) {
		const staged = stageShow(sb, tl, format, shortId, 30);
		const frames = spansFrames(staged.spans);
		const plan = planShow({sb, tl, spans: staged.spans, format, fps: 30, frames, seed: 't5', staged});
		const where = shortId ?? 'episode';
		for (let f = 0; f < frames; f++) {
			const p = placementAt(sb, staged, plan.scenes, f, false);
			const span = spanAt(staged.spans, f);
			assert.ok(p && span, `${where} f${f}: a placement`);
			const k = staged.spans.indexOf(span);
			const st = staged.scenes[k];
			assert.equal(p.sceneId, span.id, `${where} f${f}: from spanAt's scene`);
			// F2: DEVELOPING exactly where staged, in exactly one site
			assert.equal(developingSite(p) !== null, st.developing !== null, `${where} f${f} ${span.id}: DEVELOPING`);
			// F1: the topic tag on every story frame, none on head and tail frames
			if (st.rule === 'head' || st.rule === 'tail') assert.equal(tagSite(p), null, `${where} f${f} ${span.id}: no tag on head/tail`);
			if (st.rule === 'listed' || st.rule === 'segment') assert.notEqual(tagSite(p), null, `${where} f${f} ${span.id}: a tag on a story frame`);
			// F3: the plate only on headline scenes, with this scene's own publishers
			if (p.headline) {
				assert.equal(span.segment, 'headline', `${where} f${f}`);
				assert.ok(p.headline.publishers.length, `${where} f${f}: publishers`);
			}
			// nothing drawn enters the review badges' band
			const band = REVIEW_NEWS[format].band;
			for (const b of placementBoxes(p, format)) assert.ok(b.y + b.h <= band.y || b.y >= band.y + band.h || b.x + b.w <= band.x || b.x >= band.x + band.w, `${where} f${f}: furniture in the review band`);
		}
		// the Short's sign-off carries no topic tag (it is not part of the lead story)
		if (shortId === 'short-courts') assert.equal(staged.scenes[staged.spans.findIndex((s) => s.id === 's21')].tag, null);
	}
});

test('repair: in a Short the sign-off chip sits under the header strip, left of the story picture', () => {
	for (const studio of ['newsroom', 'virtualset', 'opsroom'] as const) {
		const spec = STUDIO_SPECS[studio];
		const cam = spec.camera('vertical', 'two', {seg: 'desk', topic: 'courts', hasCard: false});
		// C2: the two-shot carries no lower third; the chip takes the kicker's place at 480 px (was the lower third's line, 560)
		assert.equal(spec.slots('vertical', cam)!.lowerThird, null, studio);
		const chip = buttonChipBox('vertical', cam)!;
		assert.deepEqual(chip, {x: 54, y: 300, w: 480, h: 80}, studio);
		assert.notDeepEqual(chip, spec.boxes('vertical', 'coldOpen', cam).card, `${studio}: not the full-width kicker`);
	}
	assert.deepEqual(buttonChipBox('landscape', STUDIO_SPECS.newsroom.camera('landscape', 'wide', {seg: 'desk', topic: 'neutral', hasCard: false})), {x: 1264, y: 930, w: 560, h: 72});
});
