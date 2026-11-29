/**
 * Repair round 2 after the second art-director, broadcast-standards and engineering reviews of the news-studio demo:
 * each test pins one fix and fails on the code before it (made-up names only).
 *  - a card's first node, bullet or row comes with the card (no empty card under a source line); a full-frame card is
 *    there, with its first node, on the scene's first frame; a desk card under the same title keeps its bullets;
 *  - a correction shows the right fact within about a second of its card;
 *  - Short cards slide in from the side, never through the header row; the render's first headline plate is up at once;
 *  - a backdrop wipe swaps the whole picture on one frame behind a bar, and the tag changes on that frame;
 *  - a rule passed by a legislature and a settlement get the plain wall; only a court's decision gets the courthouse;
 *  - labels a Short needs are validated (showUi.missing); the sign-off button has a budget (button.long);
 *  - the sign-off chip and the opening two-shot keep clear of faces and furniture in every studio.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ShowStoryboard} from '../types.ts';
import {spansFrames} from '../timing.ts';
import {buttonChipBox, cardEntrySide, carriedBullets, firstItemWithCard, ITEM_AT_ONCE, newsReveals, planShow, staticCard} from '../perf/plan.ts';
import {validateShowStoryboard} from '../validate.ts';
import {stageShow} from '../studio/resolve.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {topicFor} from '../studio/categories.ts';
import {wipeBarX, WIPE_BAR_FRAMES} from '../studio/wipe.ts';
import {checkSlots, slotItems} from '../studio/checks.ts';
import {NEWS_STUDIO_IDS} from '../studio/types.ts';
import {placementAt} from '../furniture/rules.ts';
import {board, scene} from './fixtures/newsBoards.ts';
import {fixture, mock} from './helpers.ts';

const demo = () => fixture('news-studios-demo');
const planOf = (sb: ShowStoryboard, format: 'landscape' | 'vertical', shortId: string | null) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, format, shortId, 30);
	return {staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'r2', staged})};
};

test('repair 2: no news card lands empty: its first node, bullet or row comes with it (demo episode and every Short)', () => {
	const sb = demo();
	// [card frame, first item frame] per card scene (round 3: literal expectations; ITEM_AT_ONCE (-11) = drawn on the
	// static card's first frame, otherwise the first item enters on the card's own frame)
	const want: Record<string, Record<string, [number, number]>> = {
		// C3: the hosted Scam of the Week slides in beside Zoo with its first row, on that row's cue word (was the static
		// full-frame card, [0, -11])
		// round D (round C's open finding, "a card pops in 4 frames after a cut"): s02's rundown card follows a cut onto a
		// new camera, so it is there on the cut frame (was [4, 4]); s17 follows the same camera, so it keeps its cue
		episode: {s02: [0, 0], s04: [115, 115], s08: [36, 36], s12: [104, 104], s14: [199, 199], s17: [4, 4]},
		'short-hack': {s04: [0, -11]},
		// C2: the explainer is the launch Short's first board after Zoo's headline single: the picture is held, then the card
		// C2 repair: the board holds the picture 2.2 s (66; was 36)
		'short-launch': {s12: [66, 66]},
		// C2: the desk card follows Zoo's headline single: the courthouse is held on the board first (was [4, 4])
		'short-courts': {s08: [66, 66]},
	};
	for (const [format, shortId] of [['landscape', null], ...(sb.shorts ?? []).map((s) => ['vertical', s.id])] as Array<['landscape' | 'vertical', string | null]>) {
		const {staged, plan} = planOf(sb, format, shortId);
		const got: Record<string, [number, number]> = {};
		plan.scenes.forEach((p, k) => {
			const seg = staged.spans[k].segment;
			if (!p.hasCard || !['howItWorked', 'desk', 'scamOfTheWeek'].includes(seg) || !p.reveals.items.length) return;
			if (carriedBullets(sb, staged.spans, k, format).length) return;
			got[staged.spans[k].id] = [p.reveals.card, p.reveals.items[0]];
		});
		assert.deepEqual(got, want[shortId ?? 'episode'], shortId ?? 'episode');
	}
	// C2: the explainers are on the board; the hack Short's (s04, after the meter on the board) is there at once, node
	// and all; the launch Short's (s12, after Zoo's headline single) holds the picture, then lands with its first node
	for (const [shortId, id, want] of [['short-launch', 's12', ['board', 66, 66]], ['short-hack', 's04', ['board', 0, ITEM_AT_ONCE]]] as const) {
		const {staged, plan} = planOf(sb, 'vertical', shortId);
		const k = staged.spans.findIndex((s) => s.id === id);
		assert.deepEqual([plan.scenes[k].cam.id, plan.scenes[k].reveals.card, plan.scenes[k].reveals.items[0]], want, `${shortId} ${id}`);
	}
});

test('repair 2: a desk card under the same title keeps the bullets before it, only with the same sources and while they fit', () => {
	const sb = demo();
	const {staged} = planOf(sb, 'landscape', null);
	const k = staged.spans.findIndex((s) => s.id === 's18');
	assert.deepEqual(carriedBullets(sb, staged.spans, k, 'landscape'), ['A proposal, not a law', 'Checks for wallet apps']);
	assert.deepEqual(carriedBullets(sb, staged.spans, staged.spans.findIndex((s) => s.id === 's17'), 'landscape'), [], 'the first desk scene of the story');
	// another source: the carried lines were checked against theirs, so they are not carried
	const other = JSON.parse(JSON.stringify(sb)) as ShowStoryboard;
	const s18 = other.scenes.find((s) => s.id === 's18')!;
	s18.narration = s18.narration.replace('[src:src-proposal]', '[src:src-ledger]');
	assert.deepEqual(carriedBullets(other, staged.spans, k, 'landscape'), []);
	// vertical holds 3 rows: 2 + 2 do not fit, so the card starts over
	assert.deepEqual(carriedBullets(sb, staged.spans, k, 'vertical'), []);
});

test('repair 2: a correction shows the right fact within 30 frames of its card (round 3: with "We said", never after it)', () => {
	// round 3 pins (were [52, 70] and [12, 30]): "Correct" comes in on the frame "We said" does
	assert.deepEqual(firstItemWithCard({card: 40, items: [52, 160], meter: null}, 'correction', false), {card: 40, items: [52, 52], meter: null});
	assert.deepEqual(firstItemWithCard({card: 0, items: [12, 160], meter: null}, 'correction', true), {card: 0, items: [12, 12], meter: null});
	const {staged, plan} = planOf(demo(), 'landscape', null);
	const p = plan.scenes[staged.spans.findIndex((s) => s.id === 's19')];
	assert.ok(p.reveals.items[1] - p.reveals.card <= 30, `s19: correct at ${p.reveals.items[1]}, card at ${p.reveals.card}`);
});

test('repair 2: Short cards enter from the side (never through the header row); landscape cards keep their box side', () => {
	assert.equal(cardEntrySide(true, 'vertical', 'top'), 'right');
	assert.equal(cardEntrySide(true, 'landscape', 'left'), 'left');
	assert.equal(cardEntrySide(false, 'vertical', 'top'), 'top', 'podcast mode unchanged');
	// a full-frame news card is simply there, as a Short's first card is
	assert.equal(staticCard({news: true, full: true, vertical: true, k: 1, segmentStart: true, held: false}), true);
	assert.equal(staticCard({news: false, full: true, vertical: true, k: 1, segmentStart: true, held: false}), false, 'podcast mode unchanged');
	const r = {card: 6, items: [90, 120], meter: null};
	const full = STUDIO_SPECS.virtualset.camera('vertical', 'none', {seg: 'howItWorked', topic: 'launch', hasCard: true});
	assert.equal(newsReveals(r, {seg: 'howItWorked', cam: full, k: 1, format: 'vertical', durationInFrames: 300}).card, 0);
});

test('repair 2: the courts Short opens on its headline plate at frame 0 (no frame with a tag and no headline)', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'vertical', 'short-courts');
	const p = placementAt(sb, staged, plan.scenes, 0, false)!;
	assert.deepEqual([p.mode, p.plateEnterAt, p.headline?.text], ['lowerThird', null, 'Example Court orders FixtureVault to return deposits']);
	// a later headline that opens its segment still wipes in
	const e = planOf(sb, 'landscape', null);
	const k = e.staged.spans.findIndex((s) => s.id === 's09');
	assert.equal(placementAt(sb, e.staged, e.plan.scenes, e.staged.spans[k].from, false)!.plateEnterAt, 4);
});

test('repair 2: the backdrop wipe bar crosses the frame in WIPE_BAR_FRAMES (round 3 L3: the tag and picture are the new scene\'s from frame 0, studio-repair3)', () => {
	// the bar crosses the whole frame in WIPE_BAR_FRAMES (6-8) and is gone after
	assert.equal(WIPE_BAR_FRAMES, 8);
	const xs = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => wipeBarX(l, 1920) as number);
	assert.deepEqual(xs, [-30, 230, 490, 750, 1010, 1270, 1530, 1790]);
	assert.equal(wipeBarX(8, 1920), null);
	assert.equal(wipeBarX(-1, 1920), null);
	// the demo's courts -> plain wall wipe (s09)
	const {staged} = planOf(demo(), 'landscape', null);
	assert.equal(staged.scenes[staged.spans.findIndex((s) => s.id === 's09')].wipeFrom, 'courts');
});

test('repair 2: the courthouse and gavel only for a court\'s decision; a passed rule and a settlement get the plain wall', () => {
	assert.equal(topicFor('enforcement', 'decided'), 'courts');
	assert.equal(topicFor('enforcement', 'settled'), 'neutral');
	assert.equal(topicFor('regulation', 'passed'), 'neutral');
	assert.equal(topicFor('regulation', 'in-force'), 'neutral');
	const {staged} = planOf(demo(), 'landscape', null);
	const s07 = staged.scenes[staged.spans.findIndex((s) => s.id === 's07')];
	assert.deepEqual([s07.category, s07.topic, s07.tag], ['enforcement', 'courts', 'tagEnforcement']);
});

test('repair 2: a dubbed storyboard must translate every label its Shorts show, not only the episode\'s (showUi.missing)', () => {
	// in the episode s4 is the outro (no tag); in the Short it took the lead story's tag, ENFORCEMENT, until round C5
	// (L2: an outro listed in a story is never one of its scenes, in a Short too): the Short now shows no tag the
	// episode lacks, so nothing more is needed; once a tagged scene of inc1 (s5) is on air it is needed
	const sb = board([scene('s0', 'coldOpen'), scene('s1', 'badgerRedFlag'), scene('s2', 'correction'), scene('s3', 'badgerRedFlag'), scene('s5', 'desk'), scene('s4', 'outroEndScreen')], {
		format: 'weekly-roundup',
		incidentIds: ['inc0', 'inc1'],
		categories: {inc0: 'regulation', inc1: 'enforcement'},
		stories: [{incidentId: 'inc0', sceneIds: ['s1', 's2']}, {incidentId: 'inc1', sceneIds: ['s4']}],
	}, {lang: 'es', translation: {status: 'machine'}, shorts: [{id: 'short1', title: 'S', sceneIds: ['s4', 's0']}]} as Partial<ShowStoryboard>);
	sb.showUi = {source: 'Fuente', redFlag: 'Alerta', correction: 'Corrección', correct: 'Correcto', explainer: 'Explicador', latest: 'Lo último', subscribe: 'Suscríbete', linkedBelow: 'Enlaces abajo', tagRegulation: 'REGULACIÓN', tagCorrection: 'CORRECCIÓN'};
	assert.deepEqual(validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'es', short: true, shortId: 'short1'}).filter((i) => i.level === 'error'), []);
	(sb.news as {stories: Array<{incidentId: string; sceneIds: string[]}>}).stories[1].sceneIds = ['s4', 's5'];
	sb.shorts = [{id: 'short1', title: 'S', sceneIds: ['s5', 's4', 's0']}];
	const issues = validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'es', short: true, shortId: 'short1'}).filter((i) => i.level === 'error');
	assert.deepEqual(issues.map((i) => `${i.code} ${i.where}: ${i.msg}`), ['showUi.missing storyboard.showUi: lang es must translate: tagEnforcement (en: "ENFORCEMENT")']);
	sb.showUi.tagEnforcement = 'SANCIONES';
	assert.deepEqual(validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'es', short: true, shortId: 'short1'}).filter((i) => i.level === 'error'), []);
});

test('repair 2: a sign-off button over BUTTON_MAX_CHARS is refused in news mode (button.long), with the exact message', () => {
	const sb = demo();
	const cta = sb.scenes.find((s) => s.id === 's21')!;
	cta.onScreen = {button: 'Subscribe for the real news'};
	const issues = validateShowStoryboard(sb, {channel: '_dev', slug: 'news-studios-demo', lang: 'en', short: false}).filter((i) => i.code === 'button.long');
	assert.deepEqual(issues.map((i) => `${i.level} ${i.where}: ${i.msg}`), ['error scenes[21] s21: sign-off button "Subscribe for the real news" is 27 characters; the chip is sized for 16']);
	cta.onScreen = {button: 'Subscribe'};
	assert.deepEqual(validateShowStoryboard(sb, {channel: '_dev', slug: 'news-studios-demo', lang: 'en', short: false}).filter((i) => i.code === 'button.long'), []);
});

test('repair 2: the sign-off chip clears the faces, the safe area, the Shorts buttons and the furniture in every studio', () => {
	for (const studio of NEWS_STUDIO_IDS)
		for (const format of ['landscape', 'vertical'] as const) {
			const spec = STUDIO_SPECS[studio];
			const cam = spec.camera(format, format === 'landscape' ? 'wide' : 'two', {seg: 'desk', topic: 'courts', hasCard: false});
			const chip = buttonChipBox(format, cam)!;
			const slots = spec.slots(format, cam)!;
			// the sign-off draws the tag row (DEVELOPING in a developing Short) but no lower third
			assert.deepEqual(checkSlots(cam, [{what: 'sign-off chip', box: chip}, ...slotItems(format, slots, 'tagRow')]), [], `${studio} ${format}`);
		}
});

test('repair 2: while a studio change opens on the two-shot, the single camera\'s furniture slots clear the two-shot\'s faces', () => {
	for (const studio of NEWS_STUDIO_IDS) {
		const spec = STUDIO_SPECS[studio];
		const two = spec.camera('landscape', 'wide', {seg: 'headline', topic: 'neutral', hasCard: false});
		if (two.full || two.cast.length !== 2) continue;
		for (const intent of ['zooR', 'zooL'] as const) {
			const single = spec.camera('landscape', intent, {seg: intent === 'zooR' ? 'headline' : 'howItWorked', topic: 'neutral', hasCard: true});
			const slots = spec.slots('landscape', single)!;
			for (const mode of ['lowerThird', 'tagRow'] as const) assert.deepEqual(checkSlots(two, slotItems('landscape', slots, mode, true)), [], `${studio} ${intent} ${mode}`);
		}
	}
});
