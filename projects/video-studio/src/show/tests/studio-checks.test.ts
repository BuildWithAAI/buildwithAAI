/** The generic studio checks (studio/checks.ts), each proven clean on the podcast set and by a planted defect; the §3 table and the wipe timing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {shotFor, shotNames, type ShotName} from '../layout/shots.ts';
import {STAGE} from '../layout/stage.ts';
import {CAPTION_BAND, SEGMENT_BOXES} from '../layout/boxes.ts';
import {faces} from '../layout/checks.ts';
import {BASE_SHOT} from '../perf/plan.ts';
import {BRAND} from '../../characters/palette.ts';
import {SHOW_SEGMENTS, type Format} from '../types.ts';
import {camFaces, checkBoxes, checkCamera, checkSlots, lowerThirdEnvelope, slotItems, tagRowEnvelope, tokenLightness} from '../studio/checks.ts';
import {NEWS_STUDIO_IDS, STORY_CATEGORIES, STORY_STAGES, TAG_MAX_CHARS, TOPIC_IDS, type CameraSlots, type CameraSpec, type StoryCategory} from '../studio/types.ts';
import {CATEGORY_DEFAULTS, categoryFromIncident, TAG_LABEL_EN, topicFor} from '../studio/categories.ts';
import {EN_SHOW_UI} from '../ui.ts';
import {CARD_MIN_UP, HERO_HOLD, monitorSwitchFrame, panelProgress, WIPE_FRAMES, wipeProgress} from '../studio/wipe.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];

/** Today's shot as a camera (what U1's podcast spec returns, minus the plan flags these checks do not read). */
const podcast = (format: Format, name: ShotName): CameraSpec => {
	const s = shotFor(format, name);
	return {
		studio: 'podcast', format, intent: name, id: name, S: s.S, tx: s.tx, ty: s.ty, cast: s.cast, badgerGround: STAGE[format].badger, push: s.push, pushAnchor: s.pushAnchor,
		graphic: null, point: name === 'zooL', full: name === 'none', framesHero: false, dressing: s.dressing, substitute: false,
	};
};

/** A camera with whole-pixel faces (S 1): Zoo's face is {tx - 88, ty - 901, 158, 162}. */
const synthetic = (tx: number, ty: number): CameraSpec => ({
	studio: 'newsroom', format: 'vertical', intent: 'zoo', id: 'shortZoo', S: 1, tx, ty, cast: ['zoo'], badgerGround: {x: 380, y: -340}, push: 1, pushAnchor: {x: 540, y: 1080},
	graphic: null, point: false, full: false, framesHero: true, dressing: {logo: false, onAir: false}, substitute: false,
});

const V_SLOTS: CameraSlots = {
	lowerThird: {x: 54, y: 730, edge: 'bottom', maxW: 972, sourceAlign: 'left', sourceMaxW: 972},
	tagRow: {x: 54, y: 204, maxW: 500, align: 'left'},
	tagRowCaptioned: {x: 54, y: 204, maxW: 500, align: 'left'},
	developingRight: {right: 1026, y: 204, maxW: 440},
	segmentTag: {x: 54, y: 204, maxW: 500},
	captions: CAPTION_BAND.vertical,
};
const L_SLOTS: CameraSlots = {
	lowerThird: {x: 96, y: 1000, edge: 'bottom', maxW: 880, sourceAlign: 'left', sourceMaxW: 880},
	tagRow: {x: 96, y: 922, maxW: 880, align: 'left'},
	tagRowCaptioned: {x: 96, y: 784, maxW: 880, align: 'left'},
	developingRight: null,
	segmentTag: {x: 96, y: 54, maxW: 800},
	captions: {x: 460, y: 876, w: 1000, h: 144},
};

test('studio checks: camera faces equal the podcast layout faces, and every podcast shot is clean', () => {
	for (const f of FORMATS)
		for (const name of shotNames(f)) {
			const cam = podcast(f, name);
			assert.deepEqual(camFaces(cam), name === 'none' ? [] : faces(f, shotFor(f, name)), `${f}/${name}`);
			if (name !== 'none') assert.deepEqual(camFaces(cam, cam.push), faces(f, shotFor(f, name), cam.push), `${f}/${name} pushed`);
			assert.deepEqual(checkCamera(cam, CAPTION_BAND[f]), [], `${f}/${name}`);
		}
});

test('studio checks: checkCamera catches outlines, head size, faces off the safe area, under the lane, at the Shorts buttons', () => {
	const wide = podcast('landscape', 'wide');
	assert.deepEqual(checkCamera({...wide, S: 0.8}, CAPTION_BAND.landscape), [
		'podcast/landscape/wide: outline 2.80-2.88 px outside 3-6 px',
		"podcast/landscape/wide: Zoo's head is 126.40 px wide (two-shots keep 150-200 px)",
	]);
	assert.deepEqual(checkCamera({...wide, push: 1.6}, CAPTION_BAND.landscape), ['podcast/landscape/wide: outline 4.02-6.44 px outside 3-6 px']);
	// the end screen is exempt from the head-size band, as in the podcast set
	assert.deepEqual(checkCamera(podcast('landscape', 'wideL'), CAPTION_BAND.landscape), []);
	assert.deepEqual(checkCamera(podcast('landscape', 'zooR'), {x: 460, y: 300, w: 1000, h: 96}), [
		'podcast/landscape/zooR zoo face is under the caption lane',
		'podcast/landscape/zooR zoo face (pushed in) is under the caption lane',
	]);
	assert.deepEqual(checkCamera(synthetic(900, 2000), CAPTION_BAND.vertical), [
		'newsroom/vertical/shortZoo zoo face reaches the Shorts buttons (x > 950)',
		"newsroom/vertical/shortZoo: Zoo's head is 158.00 px wide (Zoo singles keep 210-260 px)",
	]);
	assert.deepEqual(checkCamera(synthetic(600, 2300), CAPTION_BAND.vertical), [
		'newsroom/vertical/shortZoo zoo face leaves the safe area: {"x":512,"y":1399,"w":158,"h":162}',
		'newsroom/vertical/shortZoo zoo face is under the caption lane',
		"newsroom/vertical/shortZoo: Zoo's head is 158.00 px wide (Zoo singles keep 210-260 px)",
	]);
	// a full-frame camera has no set and no faces
	assert.deepEqual(checkCamera({...synthetic(600, 2300), full: true, cast: []}, CAPTION_BAND.vertical), []);
});

test('studio checks: checkBoxes is clean on every podcast segment and catches clear zones, the safe area and the entry path', () => {
	for (const f of FORMATS)
		for (const seg of SHOW_SEGMENTS) {
			const cases: Array<[ShotName, boolean]> = seg === 'desk' && f === 'landscape' ? [['zooR', true], ['wide', false]] : [[BASE_SHOT[f][seg], true]];
			for (const [shot, card] of cases) assert.deepEqual(checkBoxes(podcast(f, shot), seg, SEGMENT_BOXES[f][seg], card), [], `${f}/${seg}/${shot}`);
		}
	const zooR = podcast('landscape', 'zooR');
	// the howItWorked box (right of frame) on a camera with Zoo on the right
	assert.deepEqual(checkBoxes(zooR, 'howItWorked', SEGMENT_BOXES.landscape.howItWorked), [
		"podcast/landscape/zooR/howItWorked: card is inside zoo's face clear zone",
		"podcast/landscape/zooR/howItWorked: card is inside zoo's face clear zone (pushed in)",
		"podcast/landscape/zooR/howItWorked: the card enters from the right across zoo's face",
	]);
	// a mirrored box whose `from` was not flipped slides across Zoo (spec §6.3 box rule)
	assert.deepEqual(checkBoxes(zooR, 'headline', {...SEGMENT_BOXES.landscape.headline, from: 'right'}), ["podcast/landscape/zooR/headline: the card enters from the right across zoo's face"]);
	assert.deepEqual(checkBoxes(zooR, 'headline', {...SEGMENT_BOXES.landscape.headline, source: {x: 96, y: 1000, w: 900, h: 44}}), [
		'podcast/landscape/zooR/headline: source line leaves the safe area: {"x":96,"y":1000,"w":900,"h":44}',
	]);
	// no card drawn: only the source line is checked, and no entry path
	assert.deepEqual(checkBoxes(zooR, 'howItWorked', {...SEGMENT_BOXES.landscape.howItWorked, source: null}, false), []);
});

test('studio checks: furniture envelopes follow the slot anchors', () => {
	assert.deepEqual(tagRowEnvelope('landscape', {x: 1824, y: 54, maxW: 900, align: 'right'}), {x: 924, y: 54, w: 900, h: 84});
	assert.deepEqual(lowerThirdEnvelope('landscape', {x: 96, y: 1000, edge: 'bottom', maxW: 880, sourceAlign: 'left', sourceMaxW: 880}), [
		{what: 'lower third', box: {x: 96, y: 758, w: 880, h: 194}},
		{what: 'lower-third source', box: {x: 96, y: 952, w: 880, h: 48}},
	]);
	assert.deepEqual(lowerThirdEnvelope('vertical', {x: 54, y: 596, edge: 'top', maxW: 972, sourceAlign: 'right', sourceMaxW: 440}), [
		{what: 'lower third', box: {x: 54, y: 596, w: 972, h: 150}},
		{what: 'lower-third source', box: {x: 586, y: 746, w: 440, h: 44}},
	]);
	// a row that may stack (TagRowSlot.stack) also covers the tag's own line: under it ('down') or above it ('up')
	assert.deepEqual(tagRowEnvelope('landscape', {x: 1824, y: 54, maxW: 740, align: 'right', stack: 'down'}), {x: 1084, y: 54, w: 740, h: 140});
	assert.deepEqual(tagRowEnvelope('landscape', {x: 96, y: 922, maxW: 780, align: 'left', stack: 'up'}), {x: 96, y: 866, w: 780, h: 140});
	assert.deepEqual(tagRowEnvelope('vertical', {x: 54, y: 204, maxW: 500, align: 'left', stack: 'down'}), {x: 54, y: 204, w: 500, h: 144});
	// the vertical lower third has no tag tier: the header row is drawn with it
	assert.deepEqual(slotItems('vertical', {...V_SLOTS, developingRight: null}, 'lowerThird').map((t) => t.what), ['lower third', 'lower-third source', 'tag row']);
	assert.deepEqual(slotItems('landscape', L_SLOTS, 'captioned', true), [
		{what: 'tag row', box: {x: 96, y: 784, w: 880, h: 84}},
		{what: 'segment tag', box: {x: 96, y: 54, w: 800, h: 60}},
	]);
});

test('studio checks: checkSlots catches overlaps, the caption lane, clear zones, the safe area and the Shorts buttons', () => {
	const two = podcast('vertical', 'two');
	const zooR = podcast('landscape', 'zooR');
	assert.deepEqual(checkSlots(two, slotItems('vertical', V_SLOTS, 'lowerThird'), {lane: CAPTION_BAND.vertical}), []);
	assert.deepEqual(checkSlots(zooR, slotItems('landscape', L_SLOTS, 'lowerThird')), []);
	assert.deepEqual(checkSlots(zooR, slotItems('landscape', L_SLOTS, 'captioned'), {lane: L_SLOTS.captions}), []);
	// the uncollapsed tag row sits in the caption lane: with captions on it must collapse (F4)
	assert.deepEqual(checkSlots(zooR, slotItems('landscape', L_SLOTS, 'tagRow'), {lane: L_SLOTS.captions}), ['podcast/landscape/zooR: tag row overlaps the caption lane']);
	assert.deepEqual(checkSlots(two, slotItems('vertical', {...V_SLOTS, tagRow: {x: 54, y: 204, maxW: 600, align: 'left'}}, 'tagRow'), {lane: CAPTION_BAND.vertical}), ['podcast/vertical/two: tag row overlaps DEVELOPING']);
	assert.deepEqual(checkSlots(two, slotItems('vertical', V_SLOTS, 'tagRow', true), {against: [{what: 'card', box: {x: 54, y: 250, w: 972, h: 392}}]}), [
		'podcast/vertical/two: tag row overlaps segment tag',
		'podcast/vertical/two: tag row overlaps the card',
		'podcast/vertical/two: DEVELOPING overlaps the card',
		'podcast/vertical/two: segment tag overlaps the card',
	]);
	assert.deepEqual(checkSlots(two, slotItems('vertical', {...V_SLOTS, lowerThird: {x: 54, y: 1400, edge: 'bottom', maxW: 972, sourceAlign: 'left', sourceMaxW: 972}}, 'lowerThird'), {lane: CAPTION_BAND.vertical}), [
		"podcast/vertical/two: lower third is inside zoo's face clear zone",
		"podcast/vertical/two: lower third is inside badger's face clear zone",
		"podcast/vertical/two: lower third is inside zoo's face clear zone (pushed in)",
		"podcast/vertical/two: lower third is inside badger's face clear zone (pushed in)",
		'podcast/vertical/two: lower third overlaps the caption lane',
		'podcast/vertical/two: lower third reaches the Shorts buttons (x > 950, y > 960)',
		"podcast/vertical/two: lower-third source is inside zoo's face clear zone",
		"podcast/vertical/two: lower-third source is inside zoo's face clear zone (pushed in)",
		'podcast/vertical/two: lower-third source overlaps the caption lane',
		'podcast/vertical/two: lower-third source reaches the Shorts buttons (x > 950, y > 960)',
	]);
	assert.deepEqual(checkSlots(zooR, [{what: 'tag row', box: tagRowEnvelope('landscape', {x: 1824, y: 20, maxW: 760, align: 'right'})}]), [
		'podcast/landscape/zooR: tag row leaves the safe area: {"x":1064,"y":20,"w":760,"h":84}',
		"podcast/landscape/zooR: tag row is inside zoo's face clear zone",
		"podcast/landscape/zooR: tag row is inside zoo's face clear zone (pushed in)",
	]);
});

test('studio checks: tokenLightness gives CIE L* of a palette token', () => {
	const L = (t: string) => Math.round(tokenLightness(t) * 10) / 10;
	assert.equal(L('#FFFFFF'), 100);
	assert.equal(L('#000000'), 0);
	// the values the looks' token files note (VS/tokens.ts, graphics/newsPalette.ts)
	assert.equal(L(BRAND.nearBlack), 3.3);
	assert.equal(L(BRAND.slate), 9.2);
	assert.equal(L(BRAND.offWhite), 96.8);
	assert.ok(tokenLightness(BRAND.silver) >= 60, 'CV4b: silver behind Zoo reads light');
	assert.throws(() => tokenLightness('teal'), {message: 'tokenLightness: "teal" is not a #RRGGBB palette token'});
	assert.throws(() => tokenLightness('#FFF'), {message: 'tokenLightness: "#FFF" is not a #RRGGBB palette token'});
});

test('studio contract: the §3 table, categoryFromIncident, topicFor and the wipe timing', () => {
	for (const c of STORY_CATEGORIES) assert.ok((NEWS_STUDIO_IDS as readonly string[]).includes(CATEGORY_DEFAULTS[c].studio), `${c}: a news studio, never the podcast set`);
	for (const [k, w] of Object.entries(TAG_LABEL_EN)) assert.ok(w.length <= TAG_MAX_CHARS, `${k}: "${w}" fits the tag budget`);
	// the §3 table, written out: category -> studio, backdrop at a final stage, tag key, drawn, final stages
	const table = Object.fromEntries(STORY_CATEGORIES.map((c) => [c, [CATEGORY_DEFAULTS[c].studio, CATEGORY_DEFAULTS[c].topic, CATEGORY_DEFAULTS[c].tag, CATEGORY_DEFAULTS[c].drawn, CATEGORY_DEFAULTS[c].finalStages ?? null]]));
	assert.deepEqual(table, {
		hack: ['opsroom', 'hack', 'tagHack', true, null],
		scam: ['opsroom', 'neutral', 'tagScam', false, null],
		'ai-security': ['opsroom', 'neutral', 'tagAiSecurity', false, null],
		'opsec-tip': ['virtualset', 'opsec', 'tagOpsecTip', true, null],
		// repair round 2: a rule is not a ruling (no courthouse); a settlement is not a ruling either
		regulation: ['newsroom', 'neutral', 'tagRegulation', true, null],
		enforcement: ['newsroom', 'courts', 'tagEnforcement', true, ['decided']],
		launch: ['virtualset', 'launch', 'tagLaunch', true, ['announced', 'live']],
		company: ['newsroom', 'neutral', 'tagCompany', false, null],
		correction: ['newsroom', 'neutral', 'tagCorrection', false, null],
		neutral: ['newsroom', 'neutral', null, true, null],
	});
	// the English tag words (D15: the kind of story, never a verdict), and EN_SHOW_UI carries the same words
	assert.deepEqual(TAG_LABEL_EN, {
		tagHack: 'INCIDENT',
		tagScam: 'SCAM WATCH',
		tagAiSecurity: 'AI SECURITY',
		tagOpsecTip: 'OPSEC TIP',
		tagRegulation: 'REGULATION',
		tagEnforcement: 'ENFORCEMENT',
		tagLaunch: 'LAUNCHES',
		tagCompany: 'INDUSTRY',
		tagCorrection: 'CORRECTION',
	});
	for (const [k, w] of Object.entries(TAG_LABEL_EN)) assert.equal(EN_SHOW_UI[k as keyof typeof EN_SHOW_UI], w, k);
	// a rug is an INCIDENT, never SCAM WATCH (D15)
	const crypto = {exploit: 'hack', 'key-compromise': 'hack', bridge: 'hack', oracle: 'hack', governance: 'hack', rug: 'hack', other: 'hack', phishing: 'scam', drainer: 'scam', 'social-engineering': 'scam'};
	const ai = {'ai-phishing': 'scam', 'deepfake-fraud': 'scam', 'prompt-injection': 'ai-security', 'ai-agent-exploit': 'ai-security', 'malicious-ai-tool': 'ai-security', 'model-supply-chain': 'ai-security', 'ai-data-exposure': 'ai-security', 'ai-assisted-attack': 'ai-security', 'ai-washing': 'company'};
	for (const [type, cat] of Object.entries(crypto)) assert.equal(categoryFromIncident({lane: 'crypto', type}), cat, type);
	for (const [type, cat] of Object.entries(ai)) assert.equal(categoryFromIncident({lane: 'ai', type}), cat, type);
	for (const cat of ['regulation', 'enforcement', 'launch', 'company']) assert.equal(categoryFromIncident({lane: 'general', category: cat}), cat);
	assert.equal(categoryFromIncident({lane: 'general', category: 'constructor'}), 'neutral');
	assert.equal(categoryFromIncident({lane: 'crypto', type: 'toString'}), 'neutral');
	assert.equal(categoryFromIncident({}), 'neutral');
	// courts and launch art only at a final stage; a missing or unknown stage is the least final
	const final: Record<string, [string[], string]> = {regulation: [[], 'courts'], enforcement: [['decided'], 'courts'], launch: [['announced', 'live'], 'launch']};
	for (const [cat, [stages, art]] of Object.entries(final))
		for (const s of [...STORY_STAGES, undefined, 'soon']) assert.equal(topicFor(cat as StoryCategory, s), s && stages.includes(s) ? art : 'neutral', `${cat}/${s}`);
	assert.equal(topicFor('hack'), 'hack');
	assert.equal(topicFor('opsec-tip', 'proposed'), 'opsec');
	for (const c of ['scam', 'ai-security', 'company', 'correction', 'neutral'] as const) assert.equal(topicFor(c, 'live'), 'neutral', c);
	for (const c of STORY_CATEGORIES) assert.ok((TOPIC_IDS as readonly string[]).includes(topicFor(c, 'live')));
	// the wipe: hard edges at whole frames, every newsroom panel done by WIPE_FRAMES, monitors switching inside it
	assert.equal(wipeProgress(0), 0);
	assert.equal(wipeProgress(WIPE_FRAMES), 1);
	for (let i = 0; i < 3; i++) assert.equal(panelProgress(WIPE_FRAMES, i), 1, `panel ${i}`);
	assert.deepEqual([0, 1, 2, 3].map((i) => monitorSwitchFrame(i, 4)), [0, 3, 6, 9]);
	assert.ok(HERO_HOLD + WIPE_FRAMES + CARD_MIN_UP <= 93, 'a held scene of 93 frames fits the hold, the wipe and the card');
});
