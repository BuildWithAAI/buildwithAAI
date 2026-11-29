/**
 * The network desk studio (SPEC §9 T2): the matrix over every camera x topic x captions on and off x push 1 and
 * cam.push, the camera numbers of §6.2, the §6.3 box rule, the CV4b torso backdrop, the backdrop wipe, and planted
 * defects with their exact messages.
 * Round D (owner decision 2026-11-29: "I want color, I want a newscaster room like how News stations have. I want a
 * desk with a broadcasting background. I want badger sitting right next to me."): every pin below that changed carries
 * a comment naming that decision; the new rules (side-by-side seating, no sliver of the other host, the story screens,
 * the vertical desk line) are in tests/studio-d.test.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {shotNames, type ShotName} from '../layout/shots.ts';
import {SEGMENT_BOXES} from '../layout/boxes.ts';
import {BADGER_HEAD, STAGE, ZOO_HEAD} from '../layout/stage.ts';
import type {Format, ShowSegment} from '../types.ts';
import {checkBoxes, checkCamera, checkSlots, developingRightBox, segmentTagBox, slotItems, tokenLightness, type Labeled} from '../studio/checks.ts';
import {TOPIC_IDS, type CameraCtx, type CameraSlots, type CameraSpec} from '../studio/types.ts';
import {WIPE_FRAMES} from '../studio/wipe.ts';
import {CHAIRS, newsroomSpec as NR, SLOT_CHANGES} from '../studios/newsroom/spec.ts';
import {problems, setProblems, torsoTokens} from '../studios/newsroom/checks.ts';
import {BADGER_HEAD as NR_BADGER_HEAD, BADGER_Y, DESK_TOP, STUDIO, ZOO_HEAD as NR_ZOO_HEAD} from '../studios/newsroom/studio.ts';
import {wipeRects, wipeDone} from '../studios/newsroom/wipe.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
const ctx = (seg: ShowSegment = 'desk'): CameraCtx => ({seg, topic: 'neutral', hasCard: false});
const cam = (f: Format, intent: ShotName): CameraSpec => NR.camera(f, intent, ctx());
/** The camera a scene of this segment takes (C2: in a Short, cards go to the board, a headline to Zoo's single). */
const camFor = (f: Format, intent: ShotName, seg: ShowSegment, hasCard: boolean): CameraSpec => NR.camera(f, intent, {seg, topic: 'neutral', hasCard});

/** §6.2, newsroom column: camera id, S, tx, ty (0.1 px), card side, point, substitute, framesHero. */
const TABLE: Record<Format, Partial<Record<ShotName, [string, number, number, number, CameraSpec['graphic'], boolean, boolean, boolean]>>> = {
	// round D (owner decision 2026-11-29, Badger right next to Zoo; SLOT_CHANGES): the two-shot S 1.1 -> 1.0 centred on
	// the pair; Zoo's single has him on the right with the card on his left (was left, card right); the point camera
	// is gone (zooL lends Zoo's single, no point gesture: the dog sits where he would point); Badger's single has him on
	// the left with the card on his right (was right of centre, card left), and is badgerC's own camera now
	landscape: {
		wide: ['two', 1, 790, 1210, null, false, false, true],
		zooR: ['zoo', 1.4, 1606, 1434, 'left', false, false, true],
		zooL: ['zoo', 1.4, 1606, 1434, 'left', false, true, true],
		badgerR: ['badger', 1.4, -238, 1434, 'right', false, true, true],
		badgerC: ['badger', 1.4, -238, 1434, null, false, false, true],
		wideL: ['two', 1, 790, 1210, null, false, true, true],
		none: ['full', 1, 0, 0, null, false, false, false],
	},
	vertical: {
		// round D (owner decision 2026-11-29): both hosts side by side at the desk (was short 1.47 at x 200), Zoo's
		// single on the right with the dog out of frame (was 1.55 at x 200), Badger's single on the left with Zoo out
		// of frame (was 1.5 centred); every desk top ends by y 1381 (was 1346)
		two: ['short', 1.45, 293.5, 2098, null, false, false, true],
		zoo: ['shortZoo', 1.43, 762, 2011, null, false, false, true],
		badger: ['shortBadger', 1.5, -255, 2123.5, null, false, false, true],
		none: ['board', 1.3, 319, 2024.5, null, false, false, true],
	},
};
const r1 = (n: number) => Math.round(n * 10) / 10;

test('newsroom cameras equal the §6.2 table; every news camera at push 1 (D16)', () => {
	for (const f of FORMATS) {
		assert.deepEqual(shotNames(f), Object.keys(TABLE[f]), `${f}: the table covers every intent the format offers`);
		for (const s of shotNames(f)) {
			const c = cam(f, s);
			const [id, S, tx, ty, graphic, point, substitute, framesHero] = TABLE[f][s]!;
			assert.deepEqual([c.id, c.S, r1(c.tx), r1(c.ty), c.graphic, c.point, c.substitute, c.framesHero], [id, S, tx, ty, graphic, point, substitute, framesHero], `${f}/${s}`);
			assert.equal(c.studio, 'newsroom');
			assert.equal(c.format, f);
			assert.equal(c.intent, s);
			assert.equal(c.push, 1, `${f}/${s}: push`);
			assert.equal(c.full, f === 'landscape' && s === 'none');
			assert.equal(c.dressing.logo, false, 'no show logo plate in news mode');
			assert.equal(c.dressing.onAir, c.id === 'two' || c.id === 'short', 'the ON AIR sign hangs in the two-shots only (C2: the Short two-shot too)');
			if (f === 'vertical') assert.equal(c.graphic, null);
		}
	}
	// camera() is total: intents of the other format are lent, flagged
	assert.deepEqual([cam('vertical', 'zooR').id, cam('vertical', 'zooR').substitute, cam('landscape', 'zoo').id, cam('landscape', 'zoo').substitute], ['shortZoo', true, 'zoo', true]);
	// round D (owner decision 2026-11-29): no point camera (was ['two', 'zoo', 'point', 'badger', 'full'])
	assert.deepEqual(NR.cameras('landscape').map((c) => c.id), ['two', 'zoo', 'badger', 'full']);
	assert.deepEqual(NR.cameras('vertical').map((c) => c.id), ['short', 'shortZoo', 'shortBadger', 'board']);
	// C2: a Short's scene picks its camera by role: a card (any intent) on the board, a headline on Zoo's single;
	// round C4: a card named after a host on that host's camera (the red flag on Badger's, was the board)
	assert.deepEqual([camFor('vertical', 'two', 'desk', true).id, camFor('vertical', 'badger', 'badgerRedFlag', true).id, camFor('vertical', 'zoo', 'zooOneFix', true).id, camFor('vertical', 'two', 'headline', false).id, camFor('vertical', 'two', 'coldOpen', true).id, camFor('vertical', 'badger', 'beat', false).id], ['board', 'shortBadger', 'shortZoo', 'shortZoo', 'short', 'shortBadger']);
});

test('newsroom shares the show stage: desk top, Badger ground y, head boxes', () => {
	assert.equal(DESK_TOP, STAGE.landscape.deskTop);
	assert.equal(BADGER_Y, -340);
	assert.equal(BADGER_Y, STAGE.landscape.badger.y);
	assert.equal(NR_ZOO_HEAD, ZOO_HEAD);
	assert.equal(NR_BADGER_HEAD, BADGER_HEAD);
	// round D (owner decision 2026-11-29: "I want badger sitting right next to me"): was {1225, -340} / {380, -340}
	assert.deepEqual(NR.badgerGround, {landscape: {x: 345, y: -340}, vertical: {x: 345, y: -340}});
	for (const f of FORMATS) for (const s of shotNames(f)) assert.deepEqual(cam(f, s).badgerGround, NR.badgerGround[f]);
	assert.deepEqual(NR.topics, TOPIC_IDS);
});

/** One scene a camera can carry: its segment, whether it draws a card, its furniture, and the segment tag. */
type Case = {seg: ShowSegment; card: boolean; mode: 'lowerThird' | 'tagRow'; segTag: boolean};
const c = (seg: ShowSegment, card: boolean, mode: Case['mode'], segTag: boolean): Case => ({seg, card, mode, segTag});

/** §7.1: the scenes that reach each intent (D21's establishing headline on `wide`; a desk card on zooR). */
const REACH: Record<Format, Partial<Record<ShotName, Case[]>>> = {
	landscape: {
		wide: [c('coldOpen', true, 'tagRow', false), c('coldOpen', false, 'tagRow', false), c('desk', false, 'tagRow', false), c('headline', false, 'lowerThird', false)],
		zooR: [c('headline', true, 'lowerThird', true), c('headline', false, 'lowerThird', false), c('correction', true, 'tagRow', true), c('desk', true, 'tagRow', false)],
		zooL: [c('howItWorked', true, 'tagRow', true), c('zooOneFix', true, 'tagRow', true)],
		badgerR: [c('badgerRedFlag', true, 'tagRow', true)],
		badgerC: [c('beat', false, 'tagRow', false)],
		none: [c('scamOfTheWeek', true, 'tagRow', true), c('sources', true, 'tagRow', true)],
	},
	vertical: {
		two: [
			c('coldOpen', true, 'tagRow', false),
			c('headline', false, 'lowerThird', false),
			c('headline', true, 'tagRow', false),
			c('scamOfTheWeek', true, 'tagRow', true),
			c('sources', true, 'tagRow', true),
			c('outroEndScreen', true, 'tagRow', false),
			c('desk', true, 'tagRow', false),
			c('desk', false, 'tagRow', false),
		],
		zoo: [c('zooOneFix', true, 'tagRow', true), c('correction', true, 'tagRow', true)],
		badger: [c('badgerRedFlag', true, 'tagRow', true), c('beat', false, 'tagRow', false)],
		none: [c('howItWorked', true, 'tagRow', true)],
	},
};

/**
 * The furniture drawn together in one scene, worst case. Landscape: the lower third or the tag row (collapsed to
 * tagRowCaptioned when captions are on, F4), plus the segment tag. Vertical: the header row (topic tag and DEVELOPING
 * side by side since round D, or the segment tag when there is no topic tag, never both), plus the lower third on
 * headline scenes.
 */
const furniture = (f: Format, s: CameraSlots, k: Case, captions: boolean, topicTag: boolean): Labeled[] => {
	if (f === 'landscape') return slotItems(f, s, captions ? 'captioned' : k.mode, k.segTag);
	const header = topicTag || !k.segTag || !s.segmentTag ? slotItems(f, s, 'tagRow') : [{what: 'segment tag', box: segmentTagBox(s.segmentTag)}, ...(s.developingRight ? [{what: 'DEVELOPING', box: developingRightBox(f, s.developingRight)}] : [])];
	if (k.mode !== 'lowerThird') return header;
	return [...slotItems(f, s, 'lowerThird').filter((t) => t.what !== 'DEVELOPING' && t.what !== 'tag row'), ...header];
};

test('newsroom matrix: every camera x topic x captions x push is clean (T2 (1)-(9))', () => {
	let n = 0;
	const seen = new Set<string>();
	for (const f of FORMATS)
		for (const intent of shotNames(f)) {
			const cases = REACH[f][intent] ?? [];
			// C2: the camera follows the scene (a Short's cards go to the board); each case is checked on its own camera
			const cams = [{base: cam(f, intent), cases: cases.filter((k) => camFor(f, intent, k.seg, k.card).id === cam(f, intent).id)}];
			for (const k of cases) {
				const c = camFor(f, intent, k.seg, k.card);
				if (c.id !== cams[0].base.id) cams.push({base: c, cases: [k]});
			}
			for (const {base, cases: ks} of cams)
				for (const push of [...new Set([1, base.push])]) {
					const cm = {...base, push};
					const s = NR.slots(f, cm);
					assert.ok(s, `${f}/${intent}: news cameras have slots`);
					assert.equal(NR.captionBand(f, cm), s.captions);
					const key = `${f}/${cm.id}/${push}`;
					if (!seen.has(key)) {
						seen.add(key);
						// (1) outline, (2) faces, (7) head-size band
						assert.deepEqual(checkCamera(cm, s.captions), [], `${f}/${intent}`);
						// (5) the lower third and the lane clear the desk; nothing covers the ON AIR sign
						assert.deepEqual(setProblems(cm, s), [], `${f}/${intent}`);
						// (6) the look's own geometry
						for (const topic of TOPIC_IDS) {
							assert.deepEqual(problems(f, cm, topic), [], `${f}/${cm.id}/${topic}`);
							assert.deepEqual(NR.problems(f, cm, topic), []);
						}
					}
					for (const topic of TOPIC_IDS)
						for (const k of ks) {
							const b = NR.boxes(f, k.seg, cm);
							// (3) boxes inside SAFE, outside the clear zones, entering away from the host
							assert.deepEqual(checkBoxes(cm, k.seg, b, k.card), [], `${f}/${intent}/${k.seg}`);
							const against: Labeled[] = [];
							if (k.card && b.card) against.push({what: k.seg === 'coldOpen' ? 'kicker' : 'card', box: b.card});
							if (k.card && b.source) against.push({what: 'source', box: b.source});
							for (const captions of [false, true])
								for (const topicTag of [true, false]) {
									// (4) furniture rows: safe area, clear zones, each other, the card and source, the lane, the Shorts buttons
									const items = furniture(f, s, k, captions, topicTag);
									assert.deepEqual(checkSlots(cm, items, {against, lane: captions ? s.captions : null}), [], `${f}/${cm.id}/${k.seg}/${topic}/captions ${captions}`);
									n++;
								}
						}
				}
		}
	assert.deepEqual([...seen].filter((x) => x.startsWith('vertical')).sort(), ['vertical/board/1', 'vertical/short/1', 'vertical/shortBadger/1', 'vertical/shortZoo/1'], 'every Short camera is checked');
	assert.ok(n > 300, `${n} cases`);
});

test('newsroom matrix (8): §6.3 boxes: podcast objects by reference where they fit, the round D boxes beside the host', () => {
	const L = SEGMENT_BOXES.landscape;
	const V = SEGMENT_BOXES.vertical;
	const zoo = cam('landscape', 'zooR');
	const badger = cam('landscape', 'badgerR');
	const two = cam('landscape', 'wide');
	const full = cam('landscape', 'none');
	assert.deepEqual(NR.boxes('landscape', 'coldOpen', two), {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'}, 'the cold-open kicker sits bottom right, clear of the tag row');
	// round D (owner decision 2026-11-29, Badger right next to Zoo): the red flag on Badger's right, over the right
	// story screen (was on his left {96,138,860,578}, entering from the left)
	assert.deepEqual(NR.boxes('landscape', 'badgerRedFlag', badger), {card: {x: 600, y: 138, w: 1224, h: 578}, source: {x: 600, y: 728, w: 1224, h: 44}, from: 'right'});
	assert.equal(NR.boxes('landscape', 'scamOfTheWeek', full), L.scamOfTheWeek);
	assert.equal(NR.boxes('landscape', 'sources', full), L.sources);
	// round D: every card of Zoo's single on his left (he sits on the right), wide enough to cover the left story
	// screen, ending above the tag-row home (were on his right from x 1000)
	const left = {card: {x: 96, y: 138, w: 1140, h: 578}, source: {x: 96, y: 728, w: 1140, h: 44}, from: 'left'};
	for (const sg of ['correction', 'desk', 'howItWorked', 'scamOfTheWeek'] as const) assert.deepEqual(NR.boxes('landscape', sg, zoo), left, sg);
	assert.deepEqual(NR.boxes('landscape', 'headline', zoo), {card: {x: 96, y: 138, w: 1140, h: 538}, source: {x: 96, y: 688, w: 1140, h: 44}, from: 'left'});
	assert.deepEqual(NR.boxes('landscape', 'zooOneFix', zoo), {card: {x: 96, y: 180, w: 1140, h: 536}, source: {x: 96, y: 728, w: 1140, h: 44}, from: 'left'});
	// C2: the one full card of a Short (every segment, on the board) and the kicker under the header strip
	const board = cam('vertical', 'none');
	const fullCard = {card: {x: 54, y: 300, w: 972, h: 820}, source: {x: 54, y: 1132, w: 972, h: 44}, from: 'top'};
	for (const sg of ['headline', 'howItWorked', 'scamOfTheWeek', 'correction', 'desk'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), fullCard, sg);
	// C2 repair 2: the red flag and the One Fix sized to their one line, same top and width (were the 820 px card)
	for (const sg of ['badgerRedFlag', 'zooOneFix'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), {card: {x: 54, y: 300, w: 972, h: 560}, source: {x: 54, y: 872, w: 972, h: 44}, from: 'top'}, sg);
	for (const sg of ['sources', 'outroEndScreen'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), {...fullCard, source: null}, sg);
	assert.deepEqual(NR.boxes('vertical', 'coldOpen', cam('vertical', 'two')), {card: {x: 54, y: 300, w: 972, h: 80}, source: null, from: V.coldOpen.from});
	// round D: Zoo's vertical single has him on the right, so his One Fix card stands on his left (C4's shared host card
	// {560,300,466,500} would cover his face); Badger's red flag keeps the shared host card on his right
	assert.deepEqual(NR.boxes('vertical', 'zooOneFix', cam('vertical', 'zoo')), {card: {x: 54, y: 300, w: 340, h: 500}, source: {x: 54, y: 812, w: 340, h: 44}, from: 'top'});
	assert.deepEqual(NR.boxes('vertical', 'badgerRedFlag', cam('vertical', 'badger')).card, {x: 560, y: 300, w: 466, h: 500});
	assert.equal(SLOT_CHANGES.length, 21); // round D (owner decision 2026-11-29): +4 (was 17)
});

test("newsroom matrix (9) CV4b: the tokens behind Zoo's torso keep L* >= 60", () => {
	for (const f of FORMATS) {
		const t = torsoTokens(f, CHAIRS.zoo.fill);
		// round D (owner decision 2026-11-29): the ice cushion of his chair (was the silver chair)
		assert.deepEqual(t.map((x) => x.what), ["Zoo's chair"], `${f}: the chair's cushion covers his whole torso`);
		for (const x of t) assert.ok(tokenLightness(x.token) >= 60, `${f}: ${x.what} ${x.token} L* ${tokenLightness(x.token).toFixed(1)}`);
	}
	// a dark cushion would fail: the check reads the token, not a constant (Badger's plum)
	assert.ok(tokenLightness(torsoTokens('landscape', CHAIRS.badger.fill)[0].token) < 60);
});

test('newsroom wipe: every story screen sweeps left to right at once; hard edges on whole pixels; done by WIPE_FRAMES', () => {
	// round D (owner decision 2026-11-29): the picture lives on the story screens (was the wall's panels, story first)
	const two = cam('landscape', 'wide');
	const screens = STUDIO.landscape.monitors;
	assert.equal(screens.length, 2);
	for (let local = 0; local <= WIPE_FRAMES; local++) {
		const rects = wipeRects('landscape', screens, two, local);
		rects.forEach((r, i) => {
			const edge = two.tx + (r.x + r.w) * two.S;
			if (r.w > 0 && r.w < screens[i].w) assert.ok(Math.abs(edge - Math.round(edge)) < 1e-6, `frame ${local}: edge at x ${edge} is a whole pixel`);
			assert.ok(r.w <= screens[i].w, 'never past the screen');
		});
	}
	const w = (local: number) => wipeRects('landscape', screens, two, local).map((r) => r.w);
	assert.deepEqual(w(0), [0, 0], 'nothing revealed on the first frame');
	assert.ok(w(4).every((x) => x > 0) && w(4)[0] === w(4)[1], 'both screens sweep together');
	assert.deepEqual(w(WIPE_FRAMES), screens.map((m) => m.w));
	// the screens sweep in 8 frames (panelProgress order 0), inside the WIPE_FRAMES hold allowance
	assert.equal(wipeDone('landscape', 7), false);
	assert.equal(wipeDone('landscape', 8), true);
	assert.ok(WIPE_FRAMES >= 8);
});

test('newsroom planted defects fail with exact messages', () => {
	const short = cam('vertical', 'two');
	const sShort = NR.slots('vertical', short)!;
	// the podcast's vertical caption band (y 1312) runs into the desk top of this set's Shorts
	// round D (owner decision 2026-11-29): the desk top ends at 1380 in the two-shot (was the slab at 1346)
	assert.deepEqual(setProblems(short, {...sShort, captions: {x: 130, y: 1312, w: 820, h: 188}}), ['newsroom/vertical/short: the caption lane (top 1312) overlaps the desk top (bottom 1380)']);
	assert.deepEqual(setProblems(cam('vertical', 'badger'), {...sShort, captions: {x: 130, y: 1312, w: 820, h: 188}}), ['newsroom/vertical/shortBadger: the caption lane (top 1312) overlaps the desk top (bottom 1381)']);
	// 120 px further left, Zoo's head (x 46 at rest) leaves the safe area
	assert.deepEqual(problems('vertical', {...short, tx: short.tx - 120}, 'neutral'), ["newsroom/vertical/short: Zoo's head is outside the safe area"]);
	// §6.3's starting lower third for the two-shot (bottom 960) crosses the desk edge at its tallest
	const two = cam('landscape', 'wide');
	const sTwo = NR.slots('landscape', two)!;
	// round D (owner decision 2026-11-29): the desk top ends at y 715 in the two-shot (the slab ended at 732), so §6.3's
	// starting plant (top 718) clears it now; one that starts higher does not
	assert.deepEqual(setProblems(two, {...sTwo, lowerThird: {...sTwo.lowerThird!, y: 920, edge: 'bottom'}}), ['newsroom/landscape/two: the tallest lower third (top 678) overlaps the desk top (bottom 715)']);
	assert.deepEqual(setProblems(two, {...sTwo, tagRow: {...sTwo.tagRow, maxW: 900}, tagRowCaptioned: {...sTwo.tagRowCaptioned, maxW: 900}}), []);
	// the old top-right row (repair round 1 moved it) covers the sign at 900
	assert.deepEqual(setProblems(two, {...sTwo, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right', stack: 'down'}}), ['newsroom/landscape/two: the tag row covers the ON AIR sign']);
	// the podcast V_ZOO on this set's Zoo single reaches his clear zone (§6.3's starting box)
	const shortZoo = cam('vertical', 'zoo');
	assert.deepEqual(checkBoxes(shortZoo, 'zooOneFix', SEGMENT_BOXES.vertical.zooOneFix), [
		"newsroom/vertical/shortZoo/zooOneFix: card is inside zoo's face clear zone",
		"newsroom/vertical/shortZoo/zooOneFix: source line is inside zoo's face clear zone",
	]);
	// round D: C4's shared host card over Zoo's vertical single would cover his face's zone (he sits on the right)
	assert.deepEqual(checkBoxes(shortZoo, 'zooOneFix', {card: {x: 560, y: 300, w: 466, h: 500}, source: null, from: 'top'}), [
		"newsroom/vertical/shortZoo/zooOneFix: card is inside zoo's face clear zone",
		"newsroom/vertical/shortZoo/zooOneFix: the card enters from the top across zoo's face",
	]);
	// a push-in of 1.4 on the Badger single takes the outline past 6 px and his head out of the safe area
	// round D (owner decision 2026-11-29): the story screens hang lower (MONITOR_Y -905, so Zoo's cards cover the left
	// one), so this push alone no longer cuts the screen; the planted camera below raised 100 px still does
	assert.deepEqual(problems('landscape', {...cam('landscape', 'badgerR'), push: 1.4}, 'neutral'), [
		'newsroom/landscape/badger (pushed in): outline 6.86 px is outside 3-6 px',
		"newsroom/landscape/badger (pushed in): Badger's head is outside the safe area",
	]);
	const raised = cam('landscape', 'badgerR');
	assert.deepEqual(problems('landscape', {...raised, ty: raised.ty - 100, push: 1.4}, 'neutral'), [
		'newsroom/landscape/badger (pushed in): outline 6.86 px is outside 3-6 px',
		"newsroom/landscape/badger (pushed in): Badger's head is outside the safe area",
		'newsroom/landscape/badger (pushed in): story screen 2 is cut by the frame edge (x 795-1438, y -103-403)',
		'newsroom/landscape/badger (pushed in): the hero is cut by the top of the frame (top at -30)',
		'newsroom/landscape/badger (pushed in): no story screen is in frame (framesHero)',
	]);
	// CV4b: a dark cushion behind Zoo
	assert.equal(tokenLightness(CHAIRS.badger.fill) < 60, true);
});

test('newsroom: push and framesHero per camera (report)', () => {
	const report = FORMATS.flatMap((f) => NR.cameras(f).map((c) => `${f}/${c.id}: push ${c.push}, framesHero ${c.framesHero}`));
	console.log(report.join('\n'));
	// round D (owner decision 2026-11-29): no point camera
	assert.deepEqual(report, [
		'landscape/two: push 1, framesHero true',
		'landscape/zoo: push 1, framesHero true',
		'landscape/badger: push 1, framesHero true',
		'landscape/full: push 1, framesHero false',
		'vertical/short: push 1, framesHero true',
		'vertical/shortZoo: push 1, framesHero true',
		'vertical/shortBadger: push 1, framesHero true',
		'vertical/board: push 1, framesHero true',
	]);
});

// --- §6.3 slot values, written out (studio px); a change needs this table and a SLOT_CHANGES entry
const lt = (x: number, y: number, edge: 'top' | 'bottom', maxW: number, sourceAlign: 'left' | 'right', sourceMaxW: number) => ({x, y, edge, maxW, sourceAlign, sourceMaxW});
const row = (x: number, y: number, maxW: number, align: 'left' | 'right', stack?: 'up' | 'down') => (stack ? {x, y, maxW, align, stack} : {x, y, maxW, align});
const seg = (x: number, y: number, maxW: number) => ({x, y, maxW});
const LANE_L = {x: 460, y: 876, w: 1000, h: 144};
// round D (owner decision 2026-11-29, and round C's open L4 finding): the tag and DEVELOPING on one row, full width
// (was {54, 204, 500} with DEVELOPING alone at the right, {right 1026, y 204, maxW 440})
const V_ROW = row(54, 204, 972, 'left');
const V_SEG = seg(54, 204, 500);
/** Slots of every camera of a studio, keyed format/intent:camera id. */
const slotTable = (spec: {cameras(f: Format): CameraSpec[]; slots(f: Format, c: CameraSpec): CameraSlots | null}) =>
	Object.fromEntries((['landscape', 'vertical'] as Format[]).flatMap((f) => spec.cameras(f).map((c) => [`${f}/${c.intent}:${c.id}`, spec.slots(f, c)])));

test('newsroom: slots equal §6.3 with the recorded changes (SLOT_CHANGES) and the stacking rows', () => {
	// round D (owner decision 2026-11-29): the Short lane 16 px under a desk top that ends by 1381 (was {130, 1362, 820, 174})
	const vert = (lower: ReturnType<typeof lt> | null, captions = {x: 130, y: 1397, w: 820, h: 139}) => ({lowerThird: lower, tagRow: V_ROW, tagRowCaptioned: V_ROW, developingRight: null, segmentTag: V_SEG, captions});
	assert.deepEqual(slotTable(NR), {
		// round 3 (L4): one tag-row home {96, 784, 880, left} on every studio camera, captions on or off; the lower
		// thirds hang from it (edge top at 784)
		'landscape/wide:two': {lowerThird: lt(96, 784, 'top', 1300, 'left', 1300), tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(96, 54, 740), captions: LANE_L},
		// round D: the segment tag over Zoo's left-hand card {96, 54, 900} (was {1000, 54, 824} over his right)
		'landscape/zooR:zoo': {lowerThird: lt(96, 784, 'top', 880, 'left', 880), tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(96, 54, 900), captions: LANE_L},
		// round D: badgerC's own camera; the segment tag over Badger's right-hand card {600, 54, 900} (was {96, 54, 500})
		'landscape/badgerC:badger': {lowerThird: null, tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(600, 54, 900), captions: LANE_L},
		'landscape/none:full': {lowerThird: null, tagRow: row(1824, 54, 900, 'right'), tagRowCaptioned: row(1824, 54, 900, 'right'), developingRight: null, segmentTag: seg(96, 54, 800), captions: LANE_L},
		'vertical/two:short': vert(null),
		'vertical/zoo:shortZoo': vert(lt(54, 300, 'top', 972, 'left', 972)),
		'vertical/badger:shortBadger': vert(null),
		'vertical/none:board': vert(null),
	});
	assert.equal(SLOT_CHANGES.length, 21); // round D (owner decision 2026-11-29): +4 (was 17)
});
