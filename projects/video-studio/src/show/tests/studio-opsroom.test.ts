/**
 * The operations desk behind the studio contract (SPEC §9 T2): every camera x every topic x captions on and off x push 1
 * and the camera's push, against the generic studio checks and the look's own rules; camera numbers per §6.2; the
 * CV4b value behind Zoo. Ported from the designer's clear-zone check (tests/fixtures/opsroom-zones.ts): its set pieces
 * are spec.ts problems(), and its hand-typed overlay boxes are replaced by the camera's furniture slots (checkSlots).
 * Planted defects prove the rules bite.
 * Run from projects/video-studio:
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/show/tests/studio-opsroom.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SHOW_SEGMENTS, type Format, type ShowSegment} from '../types.ts';
import {shotNames, type ShotName} from '../layout/shots.ts';
import {CAPTION_BAND, SEGMENT_BOXES} from '../layout/boxes.ts';
import {BADGER_HEAD, STAGE, ZOO_HEAD} from '../layout/stage.ts';
import {BASE_SHOT} from '../perf/plan.ts';
import {checkBoxes, checkCamera, checkSlots, developingRightBox, segmentTagBox, slotItems, tokenLightness, type Labeled} from '../studio/checks.ts';
import {TOPIC_IDS, ZOO_SINGLE_SIDE, type CameraSlots, type CameraSpec, type TopicId} from '../studio/types.ts';
import {CAM_IDS, deskTopY, FRAMES_HERO, opsCamera, opsroomSpec as spec, problemsWith, PUSH, setProblems, SLOT_CHANGES, torsoProblems} from '../studios/opsroom/spec.ts';
import {BADGER_Y, CAMS, DESK_TOP, LANDSCAPE} from '../studios/opsroom/studio.ts';
import {MOTIFS} from '../studios/opsroom/motifs.ts';
import {C} from '../studios/opsroom/tokens.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
/** Segments whose news scenes draw the segment tag (§7.1; a headline only with its Rekt Meter). */
const SEGMENT_TAGGED: ShowSegment[] = ['headline', 'howItWorked', 'badgerRedFlag', 'zooOneFix', 'scamOfTheWeek', 'correction', 'sources'];

/** Every (intent, hasCard) a news scene of this segment can ask for (§7.1, D21, perf/plan.ts shotForScene). */
const asks = (f: Format, seg: ShowSegment): Array<{intent: ShotName; hasCard: boolean}> => {
	const base = BASE_SHOT[f][seg];
	if (f === 'landscape' && seg === 'headline') return [{intent: 'zooR', hasCard: true}, {intent: 'zooR', hasCard: false}, {intent: 'wide', hasCard: false}];
	if (f === 'landscape' && seg === 'desk') return [{intent: 'zooR', hasCard: true}, {intent: 'wide', hasCard: false}];
	if (seg === 'headline' || seg === 'coldOpen') return [{intent: base, hasCard: true}, {intent: base, hasCard: false}];
	return [{intent: base, hasCard: seg !== 'beat'}];
};

type Scene = {seg: ShowSegment; hasCard: boolean; cam: CameraSpec};
/**
 * Every scene the ops desk can draw: segment x ask (the camera does not depend on the topic here). The landscape
 * outroEndScreen never comes here: R5 sends it to OUTRO_STUDIO (the virtual set), and T6 asserts planShow never
 * produces an opsroom `wideL`.
 */
const scenes = (f: Format, cams: (c: CameraSpec) => CameraSpec = (c) => c): Scene[] =>
	SHOW_SEGMENTS.filter((seg) => !(f === 'landscape' && seg === 'outroEndScreen')).flatMap((seg) => asks(f, seg).map(({intent, hasCard}) => ({seg, hasCard, cam: cams(spec.camera(f, intent, {seg, topic: 'hack', hasCard}))})));

const with1 = (c: CameraSpec): CameraSpec => ({...c, push: 1});

/** The furniture one scene draws (§7.1, F4): lower third on headlines (landscape always; vertical without a card), else the tag row. */
const furniture = (f: Format, s: Scene, slots: CameraSlots, captions: boolean): Labeled[][] => {
	const tagged = SEGMENT_TAGGED.includes(s.seg) && (s.seg !== 'headline' || s.hasCard);
	const lower = s.seg === 'headline' && (f === 'landscape' || !s.hasCard) && slots.lowerThird !== null;
	const mode = f === 'landscape' && captions ? 'captioned' : lower ? 'lowerThird' : 'tagRow';
	if (f === 'landscape') return [slotItems(f, slots, mode, tagged)];
	// vertical: the segment tag takes the header row's left part only when no topic tag is up, so both variants
	const variants = [slotItems(f, slots, mode)];
	if (tagged && slots.segmentTag) variants.push([{what: 'segment tag', box: segmentTagBox(slots.segmentTag)}, ...(slots.developingRight ? [{what: 'DEVELOPING', box: developingRightBox(f, slots.developingRight)}] : [])]);
	return variants;
};

/** The whole T2 matrix for one format; `cams` and `slots` let a test plant a defect. */
const matrix = (f: Format, o: {cams?: (c: CameraSpec) => CameraSpec; slots?: (c: CameraSpec, s: CameraSlots) => CameraSlots} = {}): string[] => {
	const out = new Set<string>();
	const add = (ms: string[]) => ms.forEach((m) => out.add(m));
	for (const s of scenes(f, o.cams))
		for (const cam of s.cam.push > 1 ? [with1(s.cam), s.cam] : [s.cam]) {
			const base = spec.slots(f, cam)!;
			const slots = o.slots ? o.slots(cam, base) : base;
			const lane = spec.captionBand(f, cam);
			// (1) (2) (7): outlines, faces, head-size band
			add(checkCamera(cam, lane));
			// (3): boxes inside SAFE, outside the clear zones, entering away from the host; no card, no source line
			const b = spec.boxes(f, s.seg, cam);
			add(checkBoxes(cam, s.seg, s.hasCard ? b : {...b, source: null}, s.hasCard));
			// (4): furniture, with captions off and on, against the scene's card, source and kicker
			const against: Labeled[] = [];
			if (s.hasCard && b.card && s.seg !== 'beat') against.push({what: s.seg === 'coldOpen' ? 'kicker' : 'card', box: b.card});
			if (s.hasCard && b.source) against.push({what: 'source line', box: b.source});
			for (const captions of [false, true]) for (const items of furniture(f, s, slots, captions)) add(checkSlots(cam, items, {against, lane: captions ? lane : null}));
			// (5): the set against the furniture
			add(setProblems(cam, slots));
			// (6), (9)
			for (const t of TOPIC_IDS) {
				add(spec.problems(f, cam, t));
				add(torsoProblems(cam, t));
			}
		}
	return [...out];
};

test('opsroom: the full matrix is clean in both formats', () => {
	for (const f of FORMATS) assert.deepEqual(matrix(f), [], f);
});

test('opsroom: camera numbers equal SPEC §6.2', () => {
	const r = (n: number) => Math.round(n);
	const nums = (c: CameraSpec) => ({id: c.id, S: c.S, tx: r(c.tx), ty: r(c.ty)});
	const ctx = (topic: TopicId) => ({seg: 'desk' as const, topic, hasCard: false});
	for (const topic of TOPIC_IDS) {
		assert.deepEqual(nums(spec.camera('landscape', 'wide', ctx(topic))), {id: 'wide', S: 0.985, tx: 997, ty: 1279});
		assert.deepEqual(nums(spec.camera('landscape', 'zooR', ctx(topic))), {id: 'anchor', S: 1.34, tx: 1380, ty: 1503});
		assert.deepEqual(nums(spec.camera('landscape', 'zooL', ctx(topic))), {id: 'anchor', S: 1.34, tx: 1380, ty: 1503});
		assert.deepEqual(nums(spec.camera('landscape', 'badgerR', ctx(topic))), {id: 'badger', S: 1.7, tx: -28, ty: 1637});
		assert.deepEqual(nums(spec.camera('landscape', 'badgerC', ctx(topic))), {id: 'badger', S: 1.7, tx: -28, ty: 1637});
		assert.deepEqual(nums(spec.camera('landscape', 'wideL', ctx(topic))), {id: 'wide', S: 0.985, tx: 997, ty: 1279});
		// round C2 (SLOT_CHANGES): the Short's hosts larger, the desk top at y 1300; a headline on Zoo's single; cards on the board
		// C2 repair 2 (SLOT_CHANGES): the two-shot at S 1.45, Zoo at x 200, desk top 1272 (was S 1.3, x 174, desk 1300);
		// every Short camera ends the console lip by 1381 (Zoo's single desk 1273, was 1296; the board 1281, was 1300)
		for (const s of ['two', 'zoo', 'badger'] as const) assert.deepEqual(nums(spec.camera('vertical', s, ctx(topic))), {id: 'short', S: 1.45, tx: 200, ty: 2062});
		assert.deepEqual(nums(spec.camera('vertical', 'two', {seg: 'headline', topic, hasCard: false})), {id: 'shortZoo', S: 1.45, tx: 188, ty: 2063});
		for (const sg of ['headline', 'desk'] as const) assert.deepEqual(nums(spec.camera('vertical', 'two', {seg: sg, topic, hasCard: true})), {id: 'board', S: 1.3, tx: 174, ty: 1990});
		// round C4: the host-named cards go over the two-shot (were on the board)
		for (const sg of ['badgerRedFlag', 'zooOneFix'] as const) assert.deepEqual(nums(spec.camera('vertical', 'two', {seg: sg, topic, hasCard: true})), {id: 'short', S: 1.45, tx: 200, ty: 2062});
	}
	assert.equal(spec.camera('landscape', 'none', ctx('hack')).id, 'full');
	assert.equal(spec.camera('vertical', 'none', ctx('hack')).id, 'board');
	// flags: [substitute, point, graphic, framesHero, full]
	const flags = (f: Format, s: ShotName) => {
		const c = spec.camera(f, s, ctx('hack'));
		return [c.substitute, c.point, c.graphic, c.framesHero, c.full];
	};
	assert.deepEqual(flags('landscape', 'wide'), [false, false, null, true, false]);
	assert.deepEqual(flags('landscape', 'zooR'), [false, false, 'left', true, false]);
	assert.deepEqual(flags('landscape', 'zooL'), [true, false, 'left', true, false]);
	assert.deepEqual(flags('landscape', 'badgerR'), [true, false, 'right', false, false]);
	assert.deepEqual(flags('landscape', 'badgerC'), [false, false, null, false, false]);
	assert.deepEqual(flags('landscape', 'wideL'), [true, false, null, true, false]);
	assert.deepEqual(flags('landscape', 'none'), [false, false, null, false, true]);
	assert.deepEqual(flags('vertical', 'two'), [false, false, null, true, false]);
	assert.deepEqual(flags('vertical', 'zoo'), [true, false, null, true, false]);
	assert.deepEqual(flags('vertical', 'badger'), [true, false, null, true, false]);
	assert.deepEqual(flags('vertical', 'none'), [false, false, null, true, false]);
	// D16 and D20, as reported
	assert.deepEqual(PUSH, {wide: 1.03, anchor: 1, badger: 1, short: 1, shortZoo: 1, board: 1});
	assert.deepEqual(FRAMES_HERO, {wide: true, anchor: true, badger: false, short: true, shortZoo: true, board: true});
	// the ON AIR sign is in shot only in the wide; no logo plate in a news studio
	assert.deepEqual(spec.camera('landscape', 'wide', ctx('hack')).dressing, {logo: false, onAir: true});
	assert.deepEqual(spec.camera('vertical', 'two', ctx('hack')).dressing, {logo: false, onAir: false});
	// shared stage: desk top, Badger's ground y and the head boxes are layout/stage.ts's (one source of truth)
	assert.equal(DESK_TOP, STAGE.landscape.deskTop);
	assert.equal(BADGER_Y, STAGE.landscape.badger.y);
	assert.deepEqual(spec.badgerGround, {landscape: {x: 440, y: -340}, vertical: {x: 380, y: -340}});
	assert.equal(CAMS.wide.layout.badgerX, 440);
	for (const f of FORMATS) for (const c of spec.cameras(f)) assert.equal(c.badgerGround, spec.badgerGround[f]);
	assert.deepEqual([ZOO_HEAD, BADGER_HEAD], [{x: -88, y: -901, w: 158, h: 162}, {x: -98, y: -447, w: 188, h: 127}]);
	// Zoo's singles stand on the right (ZOO_SINGLE_SIDE)
	for (const s of ['zooR', 'zooL'] as const) assert.equal(spec.camera('landscape', s, ctx('hack')).tx < 960 ? 'left' : 'right', ZOO_SINGLE_SIDE.opsroom[s]);
	// camera() is total and keeps the format; no camera points (the board is on Zoo's left, K3)
	for (const f of FORMATS)
		for (const s of [...shotNames('landscape'), ...shotNames('vertical')]) {
			const c = opsCamera(f, s);
			assert.equal(c.format, f);
			assert.equal(c.full, f === 'landscape' && s === 'none');
			assert.equal(c.point, false);
			if (f === 'vertical') assert.equal(c.graphic, null);
			if (!shotNames(f).includes(s)) assert.equal(c.substitute, true, `${f}/${s}`);
		}
	assert.deepEqual(spec.cameras('landscape').map((c) => `${c.intent}:${c.id}`), ['wide:wide', 'zooR:anchor', 'zooL:anchor', 'badgerR:badger', 'badgerC:badger', 'wideL:wide', 'none:full']);
	assert.deepEqual(spec.cameras('vertical').map((c) => `${c.intent}:${c.id}`), ['two:short', 'zoo:short', 'badger:short', 'none:board', 'two:shortZoo']);
});

test('opsroom: boxes are the podcast objects where the side holds, mirrored with `from` flipped where it flips', () => {
	const ctx = {seg: 'desk' as const, topic: 'hack' as const, hasCard: true};
	const anchorR = spec.camera('landscape', 'zooR', ctx);
	const anchorL = spec.camera('landscape', 'zooL', ctx);
	const L = SEGMENT_BOXES.landscape;
	// zooR keeps the podcast's left card, and zooL's right-hand cards move to Zoo's left; round 3 (L4): each ends at
	// x 932, 12 px short of the right-hand tag-row home (were 900 wide, the podcast objects by reference)
	const left = {card: {x: 96, y: 138, w: 836, h: 812}, source: {x: 96, y: 966, w: 836, h: 44}, from: 'left'};
	assert.deepEqual(spec.boxes('landscape', 'correction', anchorR), left);
	assert.deepEqual(spec.boxes('landscape', 'desk', anchorR), left);
	assert.deepEqual(spec.boxes('landscape', 'howItWorked', anchorL), left);
	assert.deepEqual(spec.boxes('landscape', 'zooOneFix', anchorL), {card: {x: 96, y: 180, w: 836, h: 660}, source: {x: 96, y: 856, w: 836, h: 44}, from: 'left'});
	assert.equal(L.headline.card?.w, 900, 'the podcast box itself is untouched');
	assert.deepEqual(spec.boxes('landscape', 'headline', anchorR), {card: {x: 96, y: 138, w: 900, h: 538}, source: {x: 96, y: 688, w: 900, h: 44}, from: 'left'});
	// round 3 (L4): ends above the tag-row home (was h 700, source at 850)
	assert.deepEqual(spec.boxes('landscape', 'badgerRedFlag', spec.camera('landscape', 'badgerR', ctx)), {card: {x: 1200, y: 138, w: 624, h: 578}, source: {x: 1200, y: 728, w: 624, h: 44}, from: 'right'});
	assert.equal(spec.boxes('landscape', 'coldOpen', spec.camera('landscape', 'wide', ctx)), L.coldOpen);
	assert.equal(spec.boxes('landscape', 'sources', spec.camera('landscape', 'none', ctx)), L.sources);
	assert.equal(spec.boxes('landscape', 'scamOfTheWeek', spec.camera('landscape', 'none', ctx)), L.scamOfTheWeek);
	// C2: every card of a Short is the one full card on the board; the hosts' cameras keep the kicker under the header strip
	const board = spec.camera('vertical', 'badger', {...ctx, seg: 'badgerRedFlag'});
	// round C4: the red flag goes over the hosts' two-shot (was the board), its card in the upper right, clear of both
	// faces (was {54, 300, 972, 560}, its source at 872)
	assert.equal(board.id, 'short');
	assert.deepEqual(spec.boxes('vertical', 'badgerRedFlag', board), {card: {x: 560, y: 300, w: 466, h: 500}, source: {x: 560, y: 812, w: 466, h: 44}, from: 'top'});
	assert.deepEqual(spec.boxes('vertical', 'howItWorked', spec.camera('vertical', 'none', ctx)), {card: {x: 54, y: 300, w: 972, h: 820}, source: {x: 54, y: 1132, w: 972, h: 44}, from: 'top'});
	const short = spec.camera('vertical', 'two', {...ctx, seg: 'coldOpen'});
	assert.deepEqual(spec.boxes('vertical', 'coldOpen', short).card, {x: 54, y: 300, w: 972, h: 80});
	// C2 repair 2: the lane 16 px under the console lip (was {130, 1348, 820, 188} over the lip)
	assert.deepEqual(spec.captionBand('vertical', short), {x: 130, y: 1397, w: 820, h: 139});
	assert.notDeepEqual(spec.captionBand('vertical', short), CAPTION_BAND.vertical);
	assert.deepEqual(spec.captionBand('landscape', anchorR), {x: 460, y: 876, w: 1000, h: 144});
	assert.equal(SLOT_CHANGES.length, 14); // C2 repair: +2 (icon column; board top 304); C2 repair 2: +3
});

test('opsroom: CV4b from token values behind Zoo in every camera; every topic has its nine motifs', () => {
	for (const f of FORMATS) for (const c of spec.cameras(f)) for (const topic of TOPIC_IDS) assert.deepEqual(torsoProblems(c, topic), [], `${f}/${c.id}/${topic}`);
	assert.ok(tokenLightness(C.silver) >= 60 && tokenLightness(C.offWhite) >= 60 && tokenLightness(C.bg) >= 60);
	for (const t of TOPIC_IDS) assert.equal(MOTIFS[t].length, 9, t);
});

test('opsroom: D16, the wide runs at push 1.03; Badger fails the matrix at 1.03, and so does the Short two-shot (C2)', () => {
	const at103 = (id: string) => [...matrix('landscape', {cams: (c) => (c.id === id ? {...c, push: 1.03} : c)}), ...matrix('vertical', {cams: (c) => (c.id === id ? {...c, push: 1.03} : c)})];
	// round 3 (L4): the anchor passes too now that its tag row no longer stacks above Zoo's console (was wide, short)
	// round C2: the redesigned two-shot fails at 1.03 (Zoo's face, pushed in, leaves the safe area at x 48.7); the
	// Zoo single and the board pass but stay at 1 until a cut has been looked at pushed in (PUSH)
	// C2 repair 2: the two-shot at S 1.45 with Zoo at x 200 passes pushed in too (his face at x 64; was x 48.7 at 1.3)
	assert.deepEqual(CAM_IDS.filter((id) => at103(id).length === 0), ['wide', 'anchor', 'short', 'shortZoo', 'board']);
	assert.deepEqual(at103('short'), []);
	// (before round 3, pushed in, Zoo's clear zone reached the stacked row's upper line and the lower third began at 782)
	assert.deepEqual(at103('anchor'), []);
});

test('opsroom: planted defects fail with exact messages', () => {
	// Badger's close-up pushed in: the outline passes 6 px (the designer's 6.13 px)
	const badger = matrix('landscape', {cams: (c) => (c.id === 'badger' ? {...c, push: 1.03} : c)});
	assert.deepEqual(badger, ['opsroom/landscape/badger: outline 5.95-6.13 px outside 3-6 px']);
	// §6.3's starting lower third in the wide (y 958) starts above the desk top, over Zoo's body
	const wideLt = matrix('landscape', {slots: (c, s) => (c.id === 'wide' ? {...s, lowerThird: {...s.lowerThird!, x: 96, y: 958, edge: 'bottom', align: 'left', sourceAlign: 'left'}} : s)});
	assert.deepEqual(wideLt, [`opsroom/landscape/wide: the lower third (top 716) starts above the desk top (${deskTopY(opsCamera('landscape', 'wide')).toFixed(1)})`, 'opsroom/landscape/wide: the lower third (top 716) starts above the desk top (748.6, pushed in)']);
	// §6.3's starting tag row in the wide (top right) covers the ON AIR sign
	const onAir = matrix('landscape', {slots: (c, s) => (c.id === 'wide' ? {...s, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'}, tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'}} : s)});
	assert.deepEqual(onAir, ['opsroom/landscape/wide: the tag row covers the ON AIR sign', 'opsroom/landscape/wide: the tag row covers the ON AIR sign (pushed in)']);
	// a monitor column moved next to Zoo's head in the anchor shot (the designer's clear-zone rule)
	const anchor = opsCamera('landscape', 'zooR');
	const moved = {...LANDSCAPE, monitors: LANDSCAPE.monitors.map((m) => (m.group === 'L' ? {...m, x: -260} : m))};
	assert.deepEqual(problemsWith(anchor, moved), [
		"opsroom/landscape/anchor: the monitor L1 is 0.49 head widths from zoo's face (CV4c keeps one)",
		"opsroom/landscape/anchor: the monitor L2 is 0.14 head widths from zoo's face (CV4c keeps one)",
		"opsroom/landscape/anchor: the monitor L3 is 0.14 head widths from zoo's face (CV4c keeps one)",
	]);
	// CV4b, first pass: Zoo in Badger's grey chair (the chair covers his whole torso box)
	assert.deepEqual(torsoProblems(anchor, 'hack', {chair: C.grey}), [`opsroom/landscape/anchor/hack: Zoo's torso stands in front of ${C.grey} (L* ${tokenLightness(C.grey).toFixed(1)}) at 45 of 45 points (CV4b keeps L* >= 60)`]);
	// CV4b, second pass: the story picture's slot moved behind Zoo is caught although his silver chair hides it
	assert.deepEqual(torsoProblems(anchor, 'hack', {layout: {...LANDSCAPE, slot: {x: -123, y: -739, k: 0.85}}}), [`opsroom/landscape/anchor/hack: the set behind Zoo's chair is ${C.ink} (L* ${tokenLightness(C.ink).toFixed(1)}) at 45 of 45 torso points (CV4b keeps L* >= 60)`]);
	// the Short's lower third raised off the headline rail onto the picture
	// C2: the Short's lower third (Zoo's single) lowered off the headline rail onto the picture
	const rail = matrix('vertical', {slots: (c, s) => (c.id === 'shortZoo' ? {...s, lowerThird: {...s.lowerThird!, y: 400}} : s)});
	// (C2 repair 2: the desk 22 px higher brings Zoo's clear zone up to y 528, so the moved plate meets it too)
	assert.deepEqual(rail, ["opsroom/vertical/shortZoo: lower third is inside zoo's face clear zone", "opsroom/vertical/shortZoo: lower-third source is inside zoo's face clear zone", 'opsroom/vertical/shortZoo: the lower third (y 400-594) leaves the headline rail (304.0-526.0)']); // C2 repair: the rail 16 px under the header strip (was 288-506)
});

// --- §6.3 slot values, written out (studio px); a change needs this table and a SLOT_CHANGES entry
const lt = (x: number, y: number, edge: 'top' | 'bottom', maxW: number, sourceAlign: 'left' | 'right', sourceMaxW: number) => ({x, y, edge, maxW, sourceAlign, sourceMaxW});
const row = (x: number, y: number, maxW: number, align: 'left' | 'right', stack?: 'up' | 'down') => (stack ? {x, y, maxW, align, stack} : {x, y, maxW, align});
const seg = (x: number, y: number, maxW: number) => ({x, y, maxW});
const LANE_L = {x: 460, y: 876, w: 1000, h: 144};
// round D (owner decision 2026-11-29 round, and round C's open L4 finding): the category tag and DEVELOPING share one
// header row in every Short camera (was {54, 204, 500} with DEVELOPING alone at {right 1026, y 204, maxW 440})
const V_ROW = row(54, 204, 972, 'left');
const V_DEV = null;
const V_SEG = seg(54, 204, 500);
/** Slots of every camera of a studio, keyed format/intent:camera id. */
const slotTable = (spec: {cameras(f: Format): CameraSpec[]; slots(f: Format, c: CameraSpec): CameraSlots | null}) =>
	Object.fromEntries((['landscape', 'vertical'] as Format[]).flatMap((f) => spec.cameras(f).map((c) => [`${f}/${c.intent}:${c.id}`, spec.slots(f, c)])));

test('opsroom: slots equal §6.3 with the recorded changes (SLOT_CHANGES) and the stacking rows', () => {
	// round 3 (L4): one tag-row home {1824, 784, 880, right} on every studio camera, captions on or off; the lower
	// thirds hang from it on the right (edge top at 784, align right; were left, edge bottom at 1000 / 1024)
	const home = row(1824, 784, 880, 'right');
	const wide = {lowerThird: {...lt(674, 784, 'top', 1150, 'right', 1150), align: 'right'}, tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: null, captions: LANE_L};
	const anchor = {lowerThird: {...lt(924, 784, 'top', 900, 'right', 900), align: 'right'}, tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: seg(96, 54, 900), captions: LANE_L};
	const badger = {lowerThird: null, tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: seg(1200, 54, 624), captions: LANE_L};
	// round C2: no lower third on the two-shot (was {66, 746, bottom, 948}); the headline's on Zoo's single; the lane on the desk front
	const short = {lowerThird: null, tagRow: V_ROW, tagRowCaptioned: V_ROW, developingRight: V_DEV, segmentTag: V_SEG, captions: {x: 130, y: 1397, w: 820, h: 139}}; // C2 repair 2 (was {130, 1348, 820, 188})
	assert.deepEqual(slotTable(spec), {
		'landscape/wide:wide': wide,
		'landscape/zooR:anchor': anchor,
		'landscape/zooL:anchor': anchor,
		'landscape/badgerR:badger': badger,
		'landscape/badgerC:badger': badger,
		'landscape/wideL:wide': wide,
		'landscape/none:full': {lowerThird: null, tagRow: row(1824, 54, 900, 'right'), tagRowCaptioned: row(1824, 54, 900, 'right'), developingRight: null, segmentTag: seg(96, 54, 800), captions: LANE_L},
		'vertical/two:short': short,
		'vertical/zoo:short': short,
		'vertical/badger:short': short,
		'vertical/none:board': short,
		// C2 repair: the plate 12 px inside the rail (was y 300 on the rail's top edge)
		'vertical/two:shortZoo': {...short, lowerThird: lt(54, 316, 'top', 972, 'left', 972)},
	});
	assert.equal(SLOT_CHANGES.length, 14); // C2 repair: +2 (icon column; board top 304); C2 repair 2: +3
});
