/**
 * The network desk studio (SPEC §9 T2): the matrix over every camera x topic x captions on and off x push 1 and
 * cam.push, the camera numbers of §6.2, the §6.3 box rule, the CV4b torso backdrop, the backdrop wipe, and planted
 * defects with their exact messages.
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
import {BADGER_HEAD as NR_BADGER_HEAD, BADGER_Y, DESK_TOP, ZOO_HEAD as NR_ZOO_HEAD} from '../studios/newsroom/studio.ts';
import {wipePanels, wipeRects, wipeDone} from '../studios/newsroom/wipe.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
const ctx = (seg: ShowSegment = 'desk'): CameraCtx => ({seg, topic: 'neutral', hasCard: false});
const cam = (f: Format, intent: ShotName): CameraSpec => NR.camera(f, intent, ctx());
/** The camera a scene of this segment takes (C2: in a Short, cards go to the board, a headline to Zoo's single). */
const camFor = (f: Format, intent: ShotName, seg: ShowSegment, hasCard: boolean): CameraSpec => NR.camera(f, intent, {seg, topic: 'neutral', hasCard});

/** §6.2, newsroom column: camera id, S, tx, ty (0.1 px), card side, point, substitute, framesHero. */
const TABLE: Record<Format, Partial<Record<ShotName, [string, number, number, number, CameraSpec['graphic'], boolean, boolean, boolean]>>> = {
	landscape: {
		wide: ['two', 1.1, 316.5, 1294.2, null, false, false, true],
		zooR: ['zoo', 1.4, 430, 1448.1, 'right', false, true, true],
		zooL: ['point', 1.4, 258, 1448.1, 'right', true, false, true],
		badgerR: ['badger', 1.4, -355, 1446.9, 'left', false, false, true],
		badgerC: ['badger', 1.4, -355, 1446.9, null, false, true, true],
		wideL: ['two', 1.1, 316.5, 1294.2, null, false, true, true],
		none: ['full', 1, 0, 0, null, false, false, false],
	},
	vertical: {
		// round C2 (SLOT_CHANGES): larger hosts, the desk at 70% of the height, the board for every card
		// C2 repair 2 (SLOT_CHANGES): the hosts 1.4x the round-3 size (were short 1.3 at x 174, shortZoo 1.45 at x 188)
		two: ['short', 1.47, 200, 2097.2, null, false, false, true],
		zoo: ['shortZoo', 1.55, 200, 2137.8, null, false, false, true],
		// C2 repair: Badger's single centred (head centre x 540; was x 207 at tx -363)
		badger: ['shortBadger', 1.5, -24, 2112.5, null, false, false, true],
		none: ['board', 1.3, 174, 2008.5, null, false, false, true],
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
	assert.deepEqual(NR.cameras('landscape').map((c) => c.id), ['two', 'zoo', 'point', 'badger', 'full']);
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
	assert.deepEqual(NR.badgerGround, {landscape: {x: 1225, y: -340}, vertical: {x: 380, y: -340}});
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
 * tagRowCaptioned when captions are on, F4), plus the segment tag. Vertical: the header row (topic tag, or the segment
 * tag when there is no topic tag, never both) with DEVELOPING at its right, plus the lower third on headline scenes.
 */
const furniture = (f: Format, s: CameraSlots, k: Case, captions: boolean, topicTag: boolean): Labeled[] => {
	if (f === 'landscape') return slotItems(f, s, captions ? 'captioned' : k.mode, k.segTag);
	const header = topicTag || !k.segTag || !s.segmentTag ? slotItems(f, s, 'tagRow') : [{what: 'segment tag', box: segmentTagBox(s.segmentTag)}, {what: 'DEVELOPING', box: developingRightBox(f, s.developingRight!)}];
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

test('newsroom matrix (8): §6.3 boxes: podcast objects by reference where the side matches, mirrors with `from` flipped', () => {
	const L = SEGMENT_BOXES.landscape;
	const V = SEGMENT_BOXES.vertical;
	const zoo = cam('landscape', 'zooR');
	const point = cam('landscape', 'zooL');
	const badger = cam('landscape', 'badgerR');
	const two = cam('landscape', 'wide');
	const full = cam('landscape', 'none');
	assert.deepEqual(NR.boxes('landscape', 'coldOpen', two), {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'}, 'the cold-open kicker sits bottom right, clear of the tag row');
	// round 3 (L4): the red flag ends above the tag-row home (was the podcast box L.badgerRedFlag, to y 958)
	assert.deepEqual(NR.boxes('landscape', 'badgerRedFlag', badger), {card: {x: 96, y: 138, w: 860, h: 578}, source: {x: 96, y: 728, w: 860, h: 44}, from: 'left'});
	assert.equal(NR.boxes('landscape', 'scamOfTheWeek', full), L.scamOfTheWeek);
	assert.equal(NR.boxes('landscape', 'sources', full), L.sources);
	// the zoo camera has the card on Zoo's right, the podcast zooR on his left: mirrored, entering from the right
	const mirror = NR.boxes('landscape', 'correction', zoo);
	assert.equal(mirror.card, L.howItWorked.card);
	assert.equal(mirror.source, L.howItWorked.source);
	assert.equal(mirror.from, 'right');
	assert.equal(NR.boxes('landscape', 'desk', zoo), mirror);
	assert.deepEqual(NR.boxes('landscape', 'headline', zoo), {card: {x: 1000, y: 138, w: 824, h: 538}, source: {x: 1000, y: 688, w: 824, h: 44}, from: 'right'});
	// round 3 (L4): end above the tag-row home (were h 812 / 660, sources at 966 / 856)
	assert.deepEqual(NR.boxes('landscape', 'howItWorked', point), {card: {x: 900, y: 138, w: 924, h: 578}, source: {x: 900, y: 728, w: 924, h: 44}, from: 'right'});
	assert.deepEqual(NR.boxes('landscape', 'zooOneFix', point), {card: {x: 900, y: 180, w: 924, h: 536}, source: {x: 900, y: 728, w: 924, h: 44}, from: 'right'});
	// C2: the one full card of a Short (every segment, on the board) and the kicker under the header strip
	const board = cam('vertical', 'none');
	const fullCard = {card: {x: 54, y: 300, w: 972, h: 820}, source: {x: 54, y: 1132, w: 972, h: 44}, from: 'top'};
	for (const sg of ['headline', 'howItWorked', 'scamOfTheWeek', 'correction', 'desk'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), fullCard, sg);
	// C2 repair 2: the red flag and the One Fix sized to their one line, same top and width (were the 820 px card)
	for (const sg of ['badgerRedFlag', 'zooOneFix'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), {card: {x: 54, y: 300, w: 972, h: 560}, source: {x: 54, y: 872, w: 972, h: 44}, from: 'top'}, sg);
	for (const sg of ['sources', 'outroEndScreen'] as const) assert.deepEqual(NR.boxes('vertical', sg, board), {...fullCard, source: null}, sg);
	assert.deepEqual(NR.boxes('vertical', 'coldOpen', cam('vertical', 'two')), {card: {x: 54, y: 300, w: 972, h: 80}, source: null, from: V.coldOpen.from});
	assert.equal(SLOT_CHANGES.length, 17); // C2 repair: +2 (windows, lamps, ON AIR; Badger single centred); C2 repair 2: +4
});

test('newsroom matrix (9) CV4b: the tokens behind Zoo\'s torso keep L* >= 60', () => {
	for (const f of FORMATS) {
		const t = torsoTokens(f, CHAIRS.zoo.fill);
		assert.deepEqual(t.map((x) => x.what), ["Zoo's chair"], `${f}: the silver chair covers his whole torso`);
		for (const x of t) assert.ok(tokenLightness(x.token) >= 60, `${f}: ${x.what} ${x.token} L* ${tokenLightness(x.token).toFixed(1)}`);
	}
	// a dark chair would fail: the check reads the token, not a constant
	assert.ok(tokenLightness(torsoTokens('landscape', CHAIRS.badger.fill)[0].token) < 60);
});

test('newsroom wipe: story panel first, then Zoo\'s side, then Badger\'s; hard edges on whole pixels; done by WIPE_FRAMES', () => {
	const two = cam('landscape', 'wide');
	const panels = wipePanels('landscape');
	assert.deepEqual(panels.map((p) => p.order), [1, 1, 1, 0, 2, 2, 2]);
	assert.deepEqual(panels.find((p) => p.order === 0), {x0: 240, x1: 930, order: 0});
	for (let local = 0; local <= WIPE_FRAMES; local++) {
		const rects = wipeRects('landscape', two, local);
		for (const r of rects) {
			const edge = two.tx + (r.x + r.w) * two.S;
			if (r.w > 0) assert.ok(Math.abs(edge - Math.round(edge)) < 1e-6, `frame ${local}: edge at x ${edge} is a whole pixel`);
		}
	}
	const w = (local: number, order: number) => wipeRects('landscape', two, local).filter((_, i) => panels[i].order === order)[0].w;
	assert.deepEqual([w(0, 0), w(0, 1), w(0, 2)], [0, 0, 0], 'nothing revealed on the first frame');
	assert.ok(w(3, 0) > 0 && w(3, 1) > 0 && w(3, 2) === 0, 'Badger\'s side starts last');
	assert.equal(wipeDone('landscape', WIPE_FRAMES - 1), false);
	assert.equal(wipeDone('landscape', WIPE_FRAMES), true);
	assert.deepEqual(wipePanels('vertical'), [{x0: -900, x1: 1300, order: 0}]);
});

test('newsroom planted defects fail with exact messages', () => {
	const short = cam('vertical', 'two');
	const sShort = NR.slots('vertical', short)!;
	// the podcast's vertical caption band (y 1312) runs into the desk slab of this set's Shorts
	assert.deepEqual(setProblems(short, {...sShort, captions: {x: 130, y: 1312, w: 820, h: 188}}), ['newsroom/vertical/short: the caption lane (top 1312) overlaps the desk slab (bottom 1346)']);
	assert.deepEqual(setProblems(cam('vertical', 'badger'), {...sShort, captions: {x: 130, y: 1312, w: 820, h: 188}}), ['newsroom/vertical/shortBadger: the caption lane (top 1312) overlaps the desk slab (bottom 1346)']);
	// C2 repair 2: at 1.4x the hosts fill the width; 80 px further left, Zoo's head (x 71 at rest) leaves the safe area
	// (the old planted case, the S 1.1 camera, moves the hero with the hosts and no longer meets a zone)
	assert.deepEqual(problems('vertical', {...short, tx: short.tx - 80}, 'neutral'), ["newsroom/vertical/short: Zoo's head is outside the safe area"]);
	// §6.3's starting lower third for the two-shot (bottom 960) crosses the desk edge at its tallest
	const two = cam('landscape', 'wide');
	const sTwo = NR.slots('landscape', two)!;
	assert.deepEqual(setProblems(two, {...sTwo, lowerThird: {...sTwo.lowerThird!, y: 960, edge: 'bottom'}}), ['newsroom/landscape/two: the tallest lower third (top 718) overlaps the desk top (bottom 732)']);
	// (round 3, L4: both rows sit at the home on the desk band, clear of the sign whatever their width, so §6.3's
	// starting width plant (900) no longer reaches it; the top-right row below still does)
	assert.deepEqual(setProblems(two, {...sTwo, tagRow: {...sTwo.tagRow, maxW: 900}, tagRowCaptioned: {...sTwo.tagRowCaptioned, maxW: 900}}), []);
	// the old top-right row (repair round 1 moved it) covers the sign at 900
	assert.deepEqual(setProblems(two, {...sTwo, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right', stack: 'down'}}), ['newsroom/landscape/two: the tag row covers the ON AIR sign']);
	// the podcast V_ZOO on this set's Zoo single reaches his clear zone (§6.3's starting box)
	const shortZoo = cam('vertical', 'zoo');
	assert.deepEqual(checkBoxes(shortZoo, 'zooOneFix', SEGMENT_BOXES.vertical.zooOneFix), [
		"newsroom/vertical/shortZoo/zooOneFix: card is inside zoo's face clear zone",
		"newsroom/vertical/shortZoo/zooOneFix: source line is inside zoo's face clear zone",
	]);
	// a push-in of 1.4 on the Badger single takes the outline past 6 px, cuts the hero at the frame top and puts a
	// mullion on the frame edge
	assert.deepEqual(problems('landscape', {...cam('landscape', 'badgerR'), push: 1.4}, 'neutral'), [
		'newsroom/landscape/badger (pushed in): outline 6.86 px is outside 3-6 px',
		'newsroom/landscape/badger (pushed in): the hero is cut by the top of the frame (top at -148)',
		'newsroom/landscape/badger (pushed in): the mullion at 1510 sits on the frame edge (x 1905-1932)',
	]);
	// CV4b: a dark chair behind Zoo
	assert.equal(tokenLightness(CHAIRS.badger.fill) < 60, true);
});

test('newsroom: push and framesHero per camera (report)', () => {
	const report = FORMATS.flatMap((f) => NR.cameras(f).map((c) => `${f}/${c.id}: push ${c.push}, framesHero ${c.framesHero}`));
	console.log(report.join('\n'));
	assert.deepEqual(report, [
		'landscape/two: push 1, framesHero true',
		'landscape/zoo: push 1, framesHero true',
		'landscape/point: push 1, framesHero true',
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
const V_ROW = row(54, 204, 500, 'left');
const V_DEV = {right: 1026, y: 204, maxW: 440};
const V_SEG = seg(54, 204, 500);
/** Slots of every camera of a studio, keyed format/intent:camera id. */
const slotTable = (spec: {cameras(f: Format): CameraSpec[]; slots(f: Format, c: CameraSpec): CameraSlots | null}) =>
	Object.fromEntries((['landscape', 'vertical'] as Format[]).flatMap((f) => spec.cameras(f).map((c) => [`${f}/${c.intent}:${c.id}`, spec.slots(f, c)])));

test('newsroom: slots equal §6.3 with the recorded changes (SLOT_CHANGES) and the stacking rows', () => {
	// C2 repair 2: the Short lane 16 px under the desk slab (it ends by 1346; was {130, 1348, 820, 188})
	const vert = (lower: ReturnType<typeof lt> | null, captions = {x: 130, y: 1362, w: 820, h: 174}) => ({lowerThird: lower, tagRow: V_ROW, tagRowCaptioned: V_ROW, developingRight: V_DEV, segmentTag: V_SEG, captions});
	assert.deepEqual(slotTable(NR), {
		// two: lower third y 960 -> 1000, tag row and segment tag maxW 900/800 -> 740 (recorded); stacks down
		// repair round 1: the uncaptioned tag row on the desk band, bottom left (the kicker moves right)
		// round 3 (L4): one tag-row home {96, 784, 880, left} on every studio camera, captions on or off; the lower
		// thirds hang from it (edge top at 784; were edge bottom at 1000, rows at 922 / 784 / top right / right)
		'landscape/wide:two': {lowerThird: lt(96, 784, 'top', 1300, 'left', 1300), tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(96, 54, 740), captions: LANE_L},
		'landscape/zooR:zoo': {lowerThird: lt(96, 784, 'top', 880, 'left', 880), tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(1000, 54, 824), captions: LANE_L},
		'landscape/zooL:point': {lowerThird: null, tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(900, 54, 924), captions: LANE_L},
		'landscape/badgerR:badger': {lowerThird: null, tagRow: row(96, 784, 880, 'left'), tagRowCaptioned: row(96, 784, 880, 'left'), developingRight: null, segmentTag: seg(96, 54, 500), captions: LANE_L},
		'landscape/none:full': {lowerThird: null, tagRow: row(1824, 54, 900, 'right'), tagRowCaptioned: row(1824, 54, 900, 'right'), developingRight: null, segmentTag: seg(96, 54, 800), captions: LANE_L},
		// round C2: the headline plate on Zoo's single under the header strip (was on the two-shot, bottom at 730)
		'vertical/two:short': vert(null),
		'vertical/zoo:shortZoo': vert(lt(54, 300, 'top', 972, 'left', 972)),
		'vertical/badger:shortBadger': vert(null),
		'vertical/none:board': vert(null),
	});
	assert.equal(SLOT_CHANGES.length, 17); // C2 repair: +2 (windows, lamps, ON AIR; Badger single centred); C2 repair 2: +4
});
