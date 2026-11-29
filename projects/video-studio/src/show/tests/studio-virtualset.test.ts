/**
 * The virtual set behind the studio contract (SPEC §9 T2): every camera x every topic x captions on and off x push 1
 * and the camera's push, against the generic studio checks and the look's own rules; camera numbers per §6.2; the
 * CV4b value behind Zoo, the never-rendered end-screen wall (wideL) included. Planted defects prove the rules bite.
 * Replaces the look's tests/layout.test.ts (its rules now live in spec.ts problems()).
 * Run from projects/video-studio:
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/show/tests/studio-virtualset.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SHOW_SEGMENTS, type Format, type ShowSegment} from '../types.ts';
import {shotNames, type ShotName} from '../layout/shots.ts';
import {CAPTION_BAND, SEGMENT_BOXES, type SegmentBoxes} from '../layout/boxes.ts';
import {BADGER_HEAD, STAGE, ZOO_HEAD} from '../layout/stage.ts';
import {BASE_SHOT} from '../perf/plan.ts';
import {checkBoxes, checkCamera, checkSlots, lowerThirdEnvelope, slotItems, segmentTagBox, developingRightBox, tokenLightness, type Labeled} from '../studio/checks.ts';
import {TOPIC_IDS, ZOO_SINGLE_SIDE, type CameraSlots, type CameraSpec, type TopicId} from '../studio/types.ts';
import {SETS} from '../studios/virtualset/backdrops/neutralCity.ts';
import {deskSurfaceBottom, FRAMES_HERO, PUSH, SLOT_CHANGES, torsoProblems, virtualsetSpec as spec, vsCamera} from '../studios/virtualset/spec.ts';
import {CAMS, CAM_IDS} from '../studios/virtualset/cameras.ts';
import {WALLS} from '../studios/virtualset/walls.ts';
import {HERO_ART, placeHero} from '../studios/virtualset/backdrops/heroArt.ts';
import {T} from '../studios/virtualset/tokens.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
/** Segments whose news scenes draw the segment tag (§7.1; a headline only with its Rekt Meter). */
const SEGMENT_TAGGED: ShowSegment[] = ['headline', 'howItWorked', 'badgerRedFlag', 'zooOneFix', 'scamOfTheWeek', 'correction', 'sources'];

/** Every (intent, hasCard) a news scene of this segment can ask for (§7.1, D21, perf/plan.ts shotForScene). */
const asks = (f: Format, seg: ShowSegment): Array<{intent: ShotName; hasCard: boolean}> => {
	const base = BASE_SHOT[f][seg];
	if (f === 'landscape' && seg === 'headline') return [{intent: 'zooR', hasCard: true}, {intent: 'zooR', hasCard: false}, {intent: 'wide', hasCard: false}];
	if (f === 'landscape' && seg === 'desk') return [{intent: 'zooR', hasCard: true}, {intent: 'wide', hasCard: false}];
	if (seg === 'headline') return [{intent: base, hasCard: true}, {intent: base, hasCard: false}];
	if (seg === 'coldOpen') return [{intent: base, hasCard: true}, {intent: base, hasCard: false}];
	return [{intent: base, hasCard: seg !== 'beat'}];
};

type Scene = {seg: ShowSegment; hasCard: boolean; cam: CameraSpec};
/** Every scene the virtual set can draw: segment x ask x topic. */
const scenes = (f: Format, cams: (c: CameraSpec) => CameraSpec = (c) => c): Scene[] =>
	SHOW_SEGMENTS.flatMap((seg) => asks(f, seg).flatMap(({intent, hasCard}) => TOPIC_IDS.map((topic) => ({seg, hasCard, cam: cams(spec.camera(f, intent, {seg, topic, hasCard}))}))));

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

/** T2 (5): the landscape lower third starts below the desk top's silver surface (at rest and pushed in). */
const deskRule = (cam: CameraSpec, slots: CameraSlots): string[] => {
	if (cam.format !== 'landscape' || !slots.lowerThird) return [];
	const top = lowerThirdEnvelope('landscape', slots.lowerThird)[0].box.y;
	const out: string[] = [];
	for (const k of cam.push > 1 ? [1, cam.push] : [1]) {
		const y = cam.pushAnchor.y + (deskSurfaceBottom(cam) - cam.pushAnchor.y) * k;
		if (top < y) out.push(`virtualset/landscape/${cam.id}: the lower third (top ${top}) starts on the desk top (its silver surface ends at ${y.toFixed(1)}${k > 1 ? ', pushed in' : ''})`);
	}
	return out;
};

/**
 * T2 (5), vertical: the Short's story picture keeps 30 px or more from the lower third: resting above it, or (C2: the
 * plate under the header strip, the picture beside Zoo) starting below it.
 */
const shortPictureRule = (cam: CameraSpec, slots: CameraSlots, topic: TopicId): string[] => {
	if (cam.format !== 'vertical' || cam.full || !slots.lowerThird || topic === 'neutral') return [];
	const wall = WALLS[cam.id as keyof typeof WALLS];
	const p = placeHero(wall.bay!, HERO_ART[topic], wall.W);
	const env = lowerThirdEnvelope('vertical', slots.lowerThird);
	const top = env[0].box.y;
	const bottom = Math.max(...env.map((e) => e.box.y + e.box.h));
	if (p.rect.y0 >= bottom) return p.rect.y0 - bottom < 30 ? [`virtualset/vertical/${cam.id}/${topic}: the picture starts ${(p.rect.y0 - bottom).toFixed(1)} px below the lower third (needs 30)`] : [];
	return top - p.rect.y1 < 30 ? [`virtualset/vertical/${cam.id}/${topic}: the picture rests ${(top - p.rect.y1).toFixed(1)} px above the lower third (needs 30)`] : [];
};

/** The whole T2 matrix for one format; `cams` lets a test plant a defect in the cameras. */
const matrix = (f: Format, o: {cams?: (c: CameraSpec) => CameraSpec; slots?: (c: CameraSpec, s: CameraSlots) => CameraSlots} = {}): string[] => {
	const out = new Set<string>();
	const add = (ms: string[]) => ms.forEach((m) => out.add(m));
	for (const s of scenes(f, o.cams)) {
		const topic: TopicId | undefined = s.cam.full ? 'neutral' : undefined;
		for (const cam of s.cam.push > 1 ? [with1(s.cam), s.cam] : [s.cam]) {
			const base = spec.slots(f, cam)!;
			const slots = o.slots ? o.slots(cam, base) : base;
			const lane = spec.captionBand(f, cam);
			// (1) (2) (7): outlines, faces, head-size band
			add(checkCamera(cam, lane));
			// (3): boxes inside SAFE, outside the clear zones, entering away from the host; no card, no source line
			const b = spec.boxes(f, s.seg, cam);
			add(checkBoxes(cam, s.seg, s.hasCard ? b : {...b, source: null}, s.hasCard));
			// (4): furniture, with captions off and on
			const against: Labeled[] = [];
			if (s.hasCard && b.card && s.seg !== 'beat') against.push({what: s.seg === 'coldOpen' ? 'kicker' : 'card', box: b.card});
			if (s.hasCard && b.source) against.push({what: 'source line', box: b.source});
			for (const captions of [false, true]) for (const items of furniture(f, s, slots, captions)) add(checkSlots(cam, items, {against, lane: captions ? lane : null}));
			// (5)
			add(deskRule(cam, slots));
			// (6), (9)
			for (const t of topic ? [topic] : TOPIC_IDS) {
				add(spec.problems(f, cam, t));
				add(torsoProblems(cam, t));
				add(shortPictureRule(cam, slots, t));
			}
		}
	}
	return [...out];
};

test('virtualset: the full matrix is clean in both formats', () => {
	for (const f of FORMATS) assert.deepEqual(matrix(f), [], f);
});

test('virtualset: camera numbers equal SPEC §6.2', () => {
	const r = (n: number) => Math.round(n * 10) / 10;
	const nums = (c: CameraSpec) => ({id: c.id, S: c.S, tx: r(c.tx), ty: r(c.ty)});
	const ctx = (topic: TopicId) => ({seg: 'desk' as const, topic, hasCard: false});
	assert.deepEqual(nums(spec.camera('landscape', 'wide', ctx('neutral'))), {id: 'wide', S: 1.15, tx: 681.5, ty: 1334.7});
	assert.deepEqual(nums(spec.camera('landscape', 'wide', ctx('launch'))), {id: 'two', S: 1.15, tx: 421.5, ty: 1326.7});
	assert.deepEqual(nums(spec.camera('landscape', 'zooR', ctx('hack'))), {id: 'anchor', S: 1.4, tx: 430, ty: 1443.1});
	assert.deepEqual(nums(spec.camera('landscape', 'zooL', ctx('hack'))), {id: 'anchor', S: 1.4, tx: 430, ty: 1443.1});
	assert.deepEqual(nums(spec.camera('landscape', 'badgerR', ctx('hack'))), {id: 'badger', S: 1.7, tx: -123.3, ty: 1697.6});
	assert.deepEqual(nums(spec.camera('landscape', 'badgerC', ctx('hack'))), {id: 'badger', S: 1.7, tx: -123.3, ty: 1697.6});
	const wideL = spec.camera('landscape', 'wideL', ctx('neutral'));
	assert.deepEqual({id: wideL.id, S: wideL.S, tx: Math.round(wideL.tx), ty: Math.round(wideL.ty)}, {id: 'wideL', S: 1.0, tx: 228, ty: 1329});
	assert.equal(spec.camera('landscape', 'none', ctx('hack')).id, 'full');
	// round C2 (SLOT_CHANGES): the Short's hosts larger at the desk; a headline on Zoo's single; cards on the board.
	// C2 repair: the desk top at y 1240 (was 1300; 1296 on Zoo's single), so the band carries the channel mark (L5)
	// C2 repair 2 (SLOT_CHANGES): the two-shot at S 1.42, Zoo at x 180 (was S 1.3 at x 174, ty 1948.5)
	for (const s of ['two', 'zoo', 'badger'] as const) assert.deepEqual(nums(spec.camera('vertical', s, ctx('hack'))), {id: 'short', S: 1.42, tx: 180, ty: 2013.9});
	assert.deepEqual(nums(spec.camera('vertical', 'two', {seg: 'headline', topic: 'hack', hasCard: false})), {id: 'shortZoo', S: 1.45, tx: 188, ty: 2030.3});
	assert.deepEqual(nums(spec.camera('vertical', 'two', {seg: 'desk', topic: 'hack', hasCard: true})), {id: 'board', S: 1.3, tx: 174, ty: 1948.5});
	assert.equal(spec.camera('vertical', 'none', ctx('hack')).id, 'board');
	// flags: substitutes, point, card side, framesHero
	const flags = (f: Format, s: ShotName) => {
		const c = spec.camera(f, s, ctx('hack'));
		return [c.substitute, c.point, c.graphic, c.framesHero, c.full];
	};
	assert.deepEqual(flags('landscape', 'wide'), [false, false, null, true, false]);
	assert.deepEqual(flags('landscape', 'zooR'), [true, false, 'right', true, false]);
	assert.deepEqual(flags('landscape', 'zooL'), [false, true, 'right', true, false]);
	assert.deepEqual(flags('landscape', 'badgerR'), [true, false, 'right', true, false]);
	assert.deepEqual(flags('landscape', 'badgerC'), [false, false, null, true, false]);
	assert.deepEqual(flags('landscape', 'wideL'), [false, false, null, false, false]);
	assert.deepEqual(flags('landscape', 'none'), [false, false, null, false, true]);
	assert.deepEqual(flags('vertical', 'two'), [false, false, null, true, false]);
	assert.deepEqual(flags('vertical', 'zoo'), [true, false, null, true, false]);
	assert.deepEqual(flags('vertical', 'badger'), [true, false, null, true, false]);
	assert.equal(spec.camera('landscape', 'wide', ctx('neutral')).framesHero, false);
	// D16: only the open runs pushed in
	assert.deepEqual(PUSH, {wide: 1.03, two: 1, anchor: 1, badger: 1, short: 1, shortZoo: 1, board: 1, wideL: 1});
	assert.deepEqual(FRAMES_HERO, {wide: false, two: true, anchor: true, badger: true, short: true, shortZoo: true, board: true, wideL: false});
	// shared stage: desk top, Badger ground, head boxes; Zoo's single on the left (ZOO_SINGLE_SIDE)
	assert.equal(STAGE.landscape.deskTop, -545);
	for (const f of FORMATS) assert.equal(spec.badgerGround[f], STAGE[f].badger);
	assert.deepEqual([ZOO_HEAD, BADGER_HEAD], [{x: -88, y: -901, w: 158, h: 162}, {x: -98, y: -447, w: 188, h: 127}]);
	for (const s of ['zooR', 'zooL'] as const) assert.equal(spec.camera('landscape', s, ctx('hack')).tx < 960 ? 'left' : 'right', ZOO_SINGLE_SIDE.virtualset[s]);
	// camera() is total and keeps the format; cameras() lists every camera a scene can get
	for (const f of FORMATS)
		for (const s of [...shotNames('landscape'), ...shotNames('vertical')])
			for (const topic of TOPIC_IDS) {
				const c = vsCamera(f, s, topic);
				assert.equal(c.format, f);
				assert.equal(c.full, f === 'landscape' && s === 'none');
				if (f === 'vertical') assert.equal(c.graphic, null);
				if (!shotNames(f).includes(s)) assert.equal(c.substitute, true, `${f}/${s}`);
			}
	assert.deepEqual(spec.cameras('landscape').map((c) => `${c.intent}:${c.id}`), ['wide:wide', 'wide:two', 'zooR:anchor', 'zooL:anchor', 'badgerR:badger', 'badgerC:badger', 'wideL:wideL', 'none:full']);
	assert.deepEqual(spec.cameras('vertical').map((c) => `${c.intent}:${c.id}`), ['two:short', 'zoo:short', 'badger:short', 'none:board', 'two:shortZoo']);
});

test('virtualset: boxes are the podcast objects where the side holds, mirrored with `from` flipped where it flips', () => {
	const ctx = {seg: 'desk' as const, topic: 'hack' as const, hasCard: true};
	const anchorR = spec.camera('landscape', 'zooR', ctx);
	const anchorL = spec.camera('landscape', 'zooL', ctx);
	const L = SEGMENT_BOXES.landscape;
	// round C4 (L5, SLOT_CHANGES): every card on Zoo's single ends above the channel mark (was the podcast's
	// howItWorked and zooOneFix boxes, and the howItWorked box for desk and correction)
	for (const seg of ['howItWorked', 'zooOneFix', 'desk', 'correction', 'scamOfTheWeek'] as const)
		for (const cam of [anchorL, anchorR]) assert.deepEqual(spec.boxes('landscape', seg, cam), {card: {x: 1000, y: 138, w: 824, h: 660}, source: {x: 1000, y: 810, w: 824, h: 44}, from: 'right'}, seg);
	assert.deepEqual(spec.boxes('landscape', 'headline', anchorR), {card: {x: 1000, y: 138, w: 824, h: 598}, source: {x: 1000, y: 748, w: 824, h: 44}, from: 'right'});
	assert.deepEqual(spec.boxes('landscape', 'badgerRedFlag', spec.camera('landscape', 'badgerR', ctx)), {card: {x: 1190, y: 138, w: 634, h: 700}, source: {x: 1190, y: 850, w: 634, h: 44}, from: 'right'});
	assert.equal(spec.boxes('landscape', 'outroEndScreen', spec.camera('landscape', 'wideL', ctx)), L.outroEndScreen);
	assert.deepEqual(spec.boxes('landscape', 'coldOpen', spec.camera('landscape', 'wide', ctx)), {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'});
	assert.equal(spec.boxes('landscape', 'sources', spec.camera('landscape', 'none', ctx)), L.sources);
	// C2: every card of a Short is the one full card on the board; the lane on the desk front
	const board = spec.camera('vertical', 'badger', {...ctx, seg: 'badgerRedFlag'});
	const red: SegmentBoxes = spec.boxes('vertical', 'badgerRedFlag', board);
	// round C4: the red flag goes over the hosts' two-shot, its card in the upper right clear of both faces (was the
	// board's {54, 300, 972, 560}, its source at 872); the explainer keeps the full card on the board
	assert.equal(board.id, 'short');
	assert.deepEqual(red, {card: {x: 560, y: 300, w: 466, h: 500}, source: {x: 560, y: 812, w: 466, h: 44}, from: 'top'});
	assert.deepEqual(spec.boxes('vertical', 'howItWorked', spec.camera('vertical', 'none', ctx)), {card: {x: 54, y: 300, w: 972, h: 820}, source: {x: 54, y: 1132, w: 972, h: 44}, from: 'top'});
	const short = spec.camera('vertical', 'two', {...ctx, seg: 'coldOpen'});
	assert.deepEqual(spec.boxes('vertical', 'coldOpen', short).card, {x: 54, y: 300, w: 972, h: 80});
	assert.deepEqual(spec.captionBand('vertical', short), {x: 130, y: 1397, w: 820, h: 139});
	assert.notDeepEqual(spec.captionBand('vertical', short), CAPTION_BAND.vertical);
	assert.deepEqual(spec.captionBand('landscape', anchorR), {x: 460, y: 876, w: 1000, h: 144});
});

test('virtualset: CV4b from token values, behind Zoo in every camera, the never-rendered wideL wall included', () => {
	for (const f of FORMATS)
		for (const c of spec.cameras(f)) for (const topic of TOPIC_IDS) assert.deepEqual(torsoProblems(c, topic), [], `${f}/${c.id}/${topic}`);
	// the end screen derives a full wall: horizon under the chins, a bay right of Badger
	const w = WALLS.wideL;
	assert.deepEqual({horizon: w.horizon, sill: w.sill, posts: w.posts, bay: w.bay && Math.round(w.bay.x0), sunX: w.sunX}, {horizon: CAMS.wideL.sill - 145, sill: CAMS.wideL.sill, posts: [1010], bay: 1038, sunX: 1259});
	assert.ok(tokenLightness(T.sky) >= 60 && tokenLightness(T.ground) >= 60 && tokenLightness(T.dusk) >= 60);
});

test('virtualset: D16, every camera at push 1.03 except the open fails the matrix', () => {
	const at103 = (id: string) => matrix('landscape', {cams: (c) => (c.id === id ? {...c, push: 1.03} : c)}).concat(matrix('vertical', {cams: (c) => (c.id === id ? {...c, push: 1.03} : c)}));
	assert.deepEqual(CAM_IDS.filter((id) => at103(id).length === 0), ['wide']);
});

test('virtualset: planted defects fail with exact messages', () => {
	// `two` pushed in: the vault's kept part leaves its 26 px edge (round C4: the other story objects now keep 64 px at
	// rest, heroArt.ts HERO_MARGIN, so a 1.03 push no longer takes them past the edge; they were planted here too)
	const two = matrix('landscape', {cams: (c) => (c.id === 'two' ? {...c, push: 1.03} : c)});
	assert.deepEqual(two.sort(), ['virtualset/landscape/two/hack: the kept part of the story object ends -9.8 px from the frame edge (pushed in) (needs 26)']);
	// Badger's close-up pushed in: outline over 6 px, and the art edge
	const badger = matrix('landscape', {cams: (c) => (c.id === 'badger' ? {...c, push: 1.03} : c)});
	assert.deepEqual(badger.sort(), [
		// (round C4: courts, launch and opsec keep 64 px at rest and no longer pass the edge pushed in)
		'virtualset/landscape/badger/hack: the kept part of the story object ends -9.8 px from the frame edge (pushed in) (needs 26)',
		'virtualset/landscape/badger: outline 5.95-6.13 px outside 3-6 px',
	]);
	// round C2: the Short two-shot pushed in by 1.1: Zoo's face leaves the safe area and the picture its frame edge
	const short = matrix('vertical', {cams: (c) => (c.id === 'short' ? {...c, push: 1.1} : c)});
	assert.deepEqual(short, [
		// C2 repair: 60 px higher with the desk (was y 820.08); C2 repair 2: S 1.42 at x 180 (was x 23.4, y 760.1; the
		// pictures' ends were -37.2, -37.2, -26.2 and 14.5)
		'virtualset/vertical/short zoo face (pushed in) leaves the safe area: {"x":15.471699999999998,"y":715.7786000000002,"w":246.796,"h":253.044}',
		'virtualset/vertical/short/hack: the kept part of the story object ends -34.3 px from the frame edge (pushed in) (needs 26)',
		'virtualset/vertical/short/courts: the story object ends -34.3 px from the frame edge (pushed in) (needs 26)',
		// C2 repair: the lower bay (base 660, was 720) scales the launch and opsec pictures down (were -37.2 and -33.3)
		'virtualset/vertical/short/launch: the story object ends -29.5 px from the frame edge (pushed in) (needs 26)',
		'virtualset/vertical/short/opsec: the story object ends 9.3 px from the frame edge (pushed in) (needs 26)',
	]);
	// the headline plate lowered to y 444 on Zoo's single: it ends 20 px or less above the picture beside him
	const plate = matrix('vertical', {slots: (c, s) => (c.id === 'shortZoo' ? {...s, lowerThird: {...s.lowerThird!, y: 444}} : s)}).filter((m) => m.includes('picture'));
	// C2 repair: with the desk at 1240 the pictures sit 60 px higher, so the lowered plate now overlaps three of them
	assert.deepEqual(plate, [
		'virtualset/vertical/shortZoo/hack: the picture rests -505.6 px above the lower third (needs 30)',
		'virtualset/vertical/shortZoo/courts: the picture starts 5.5 px below the lower third (needs 30)',
		'virtualset/vertical/shortZoo/launch: the picture rests -504.6 px above the lower third (needs 30)',
		'virtualset/vertical/shortZoo/opsec: the picture rests -506.0 px above the lower third (needs 30)',
	]);
	// §6.3's starting lower third (y 1010) starts on the desk top in the open
	const desk = matrix('landscape', {slots: (c, s) => (c.id === 'wide' ? {...s, lowerThird: {...s.lowerThird!, y: 1010, edge: 'bottom'}} : s)});
	assert.deepEqual(desk, ['virtualset/landscape/wide: the lower third (top 768) starts on the desk top (its silver surface ends at 772.3)', 'virtualset/landscape/wide: the lower third (top 768) starts on the desk top (its silver surface ends at 782.0, pushed in)']);
	// a tag row raised to y 640 (maxW 900) in the open reaches Zoo's clear zone (round 3: the home at 784 is clear of it)
	const tag = matrix('landscape', {slots: (c, s) => (c.id === 'wide' ? {...s, tagRow: {...s.tagRow, y: 640, maxW: 900}, tagRowCaptioned: {...s.tagRowCaptioned, y: 640, maxW: 900}} : s)});
	assert.deepEqual(tag, ["virtualset/landscape/wide: tag row is inside zoo's face clear zone", "virtualset/landscape/wide: tag row is inside zoo's face clear zone (pushed in)"]);
	// CV4b: a post moved behind Zoo on the end-screen wall
	const wideL = spec.camera('landscape', 'wideL', {seg: 'outroEndScreen', topic: 'neutral', hasCard: true});
	assert.deepEqual(torsoProblems(wideL, 'neutral', {...WALLS.wideL, posts: [228]}), [`virtualset/landscape/wideL/neutral: Zoo's torso stands in front of ${T.ink} (L* ${tokenLightness(T.ink).toFixed(1)}) at 5 of 45 points (CV4b keeps L* >= 60)`]);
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

test('virtualset: slots equal §6.3 with the recorded changes (SLOT_CHANGES) and the stacking rows', () => {
	// repair round 1: the uncaptioned tag row on the desk band, bottom left, as on anchor and badger (the kicker moves right)
	// round 3 (L4): one tag-row home {96, 784, 880, left} on every studio camera, wideL included, captions on or off;
	// the lower thirds hang from it (edge top at 784; were edge bottom at 1026, rows at 922 / 784 / top right)
	const home = row(96, 784, 880, 'left');
	const two = {lowerThird: lt(96, 784, 'top', 1196, 'left', 1196), tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: null, captions: LANE_L};
	const anchor = {lowerThird: lt(96, 784, 'top', 880, 'left', 880), tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: seg(1000, 54, 824), captions: LANE_L};
	const badger = {lowerThird: null, tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: seg(1190, 54, 634), captions: LANE_L};
	const lane = {x: 130, y: 1397, w: 820, h: 139}; // C2 repair: under the channel mark on the band (was y 1348, h 188; hi captions need 138.3)
	// round C2: no lower third on the two-shot (was {54, 596, top}); the headline's on Zoo's single; the lane on the desk front
	const short = {lowerThird: null, tagRow: V_ROW, tagRowCaptioned: V_ROW, developingRight: V_DEV, segmentTag: V_SEG, captions: lane};
	assert.deepEqual(slotTable(spec), {
		// wide/two: lower third y 1010 -> 1026, wide tag row maxW 900 -> 880, segment tag -> null (recorded)
		'landscape/wide:wide': two,
		'landscape/wide:two': two,
		'landscape/zooR:anchor': anchor,
		'landscape/zooL:anchor': anchor,
		'landscape/badgerR:badger': badger,
		'landscape/badgerC:badger': badger,
		'landscape/wideL:wideL': {lowerThird: null, tagRow: home, tagRowCaptioned: home, developingRight: null, segmentTag: null, captions: LANE_L},
		'landscape/none:full': {lowerThird: null, tagRow: row(1824, 54, 900, 'right'), tagRowCaptioned: row(1824, 54, 900, 'right'), developingRight: null, segmentTag: seg(96, 54, 800), captions: LANE_L},
		'vertical/two:short': short,
		'vertical/zoo:short': short,
		'vertical/badger:short': short,
		'vertical/none:board': short,
		'vertical/two:shortZoo': {...short, lowerThird: lt(54, 300, 'top', 972, 'left', 972)},
	});
	assert.equal(SLOT_CHANGES.length, 14); // C2 repair: +1 (desk 1240, channel mark, lane); C2 repair 2: +3; C4: +1 (anchor cards)
});

test('virtualset neutral city: no three neighbouring towers step one way (a rising run reads as a bar chart)', () => {
	for (const [set, towers] of Object.entries(SETS)) {
		for (let i = 0; i + 2 < towers.length; i++) {
			const [a, b, c] = [towers[i].h, towers[i + 1].h, towers[i + 2].h];
			assert.ok(!((a < b && b < c) || (a > b && b > c)), `set ${set}: towers ${i}-${i + 2} run ${a}, ${b}, ${c}`);
		}
	}
});
