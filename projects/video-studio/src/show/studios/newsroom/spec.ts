/**
 * "The network desk" as a news studio (pure; SPEC §6.1-§6.3, §7.1). The look's shot table (studio.ts SHOTS) behind the
 * engine's camera vocabulary: scenes keep asking for the engine's ShotNames and this file answers with the look's
 * cameras, flagging every substitution (D5).
 *  - Cameras: landscape `two` (wide, the establishing shot), `zoo` (Zoo's single with the story panel on his right;
 *    lent for zooR), `point` (zooL: he points right at the card), `badger` (badgerR; lent for badgerC); vertical
 *    `short`, `shortZoo`, `shortBadger`; `full` on the flat studio ground. No wideL: the outro never comes here (R5).
 *  - Push-in is 1 on every camera (D16): the matrix has not been proven with a push yet.
 *  - Boxes: the podcast box object itself wherever the card sits on the podcast's side; the mirror (with `from`
 *    flipped) where it does not; new boxes only where §6.3 gives one.
 *  - Slots: §6.3, with the changes the matrix proved (recorded in SLOT_CHANGES).
 *  - Palette: tokens only. PALETTE_ALIASES records the palette tokens tokens.ts imports under a local alias (§6.1 (g)).
 */
import type {Format, ShowSegment} from '../../types.ts';
import {shotNames, type Dressing, type ShotName} from '../../layout/shots.ts';
import {SEGMENT_BOXES, type SegmentBoxes} from '../../layout/boxes.ts';
import type {Box} from '../../diagram/layout.ts';
import {PROP_COLORS} from '../../../characters/palette.ts';
import type {CameraSlots, CameraSpec, GraphicSide, StudioSpec} from '../../studio/types.ts';
import {problems} from './checks.ts';
import {BADGER_Y, SHOTS, STUDIO, type ShotName as LookShot} from './studio.ts';

/** tokens.ts: palette tokens with no show-theme token of the same value, imported under a local alias (§6.1 (g)). */
export const PALETTE_ALIASES = {ON_SLATE: 'CHART_DARK (charts/tokens.ts): N.onSlateMuted = axisText, N.slateRule = grid'} as const;

/** The chairs' tokens (Back layer). Zoo's is silver: the light shape behind his dark torso (CV4b). */
export const CHAIRS = {
	zoo: {fill: PROP_COLORS.desk, shade: PROP_COLORS.deskShadow},
	badger: {fill: PROP_COLORS.chair, shade: PROP_COLORS.chairShadow},
} as const;

export type NewsroomCamId = LookShot | 'full';

/**
 * Push-in per camera (D16: 1 until the matrix passes with the push included) and the point it scales about: the
 * screen point each shot anchors (studio.ts SHOTS).
 */
export const PUSH: Record<LookShot, {push: number; anchor: {x: number; y: number}}> = {
	two: {push: 1, anchor: {x: 960, y: 396}},
	zoo: {push: 1, anchor: {x: 430, y: 305}},
	point: {push: 1, anchor: {x: 258, y: 305}},
	badger: {push: 1, anchor: {x: 1360, y: 436}},
	short: {push: 1, anchor: {x: 540, y: 1296}},
	shortZoo: {push: 1, anchor: {x: 540, y: 1296}},
	shortBadger: {push: 1, anchor: {x: 540, y: 1296}},
};

type Route = {id: NewsroomCamId; graphic: GraphicSide; point: boolean; substitute: boolean};
const r = (id: NewsroomCamId, graphic: GraphicSide = null, point = false, substitute = false): Route => ({id, graphic, point, substitute});

/** §6.2: shot intent -> camera. Intents a format does not offer are answered too (camera() is total), as substitutes. */
const ROUTES: Record<Format, Record<ShotName, Route>> = {
	landscape: {
		wide: r('two'),
		zooR: r('zoo', 'right', false, true),
		zooL: r('point', 'right', true),
		badgerR: r('badger', 'left'),
		badgerC: r('badger', null, false, true),
		// never produced by planShow (R5 sends the outro to the virtual set)
		wideL: r('two', null, false, true),
		none: r('full'),
		two: r('two', null, false, true),
		zoo: r('zoo', 'right', false, true),
		badger: r('badger', 'left', false, true),
	},
	vertical: {
		two: r('short'),
		zoo: r('shortZoo'),
		badger: r('shortBadger'),
		none: r('full'),
		wide: r('short', null, false, true),
		wideL: r('short', null, false, true),
		zooR: r('shortZoo', null, false, true),
		zooL: r('shortZoo', null, false, true),
		badgerR: r('shortBadger', null, false, true),
		badgerC: r('shortBadger', null, false, true),
	},
};

const NO_DRESSING: Dressing = {logo: false, onAir: false};

export const newsroomCamera = (format: Format, intent: ShotName): CameraSpec => {
	const route = ROUTES[format][intent];
	const badgerGround = {x: STUDIO[format].badgerX, y: BADGER_Y};
	if (route.id === 'full')
		return {studio: 'newsroom', format, intent, id: 'full', S: 1, tx: 0, ty: 0, cast: [], badgerGround, push: 1, pushAnchor: {x: 0, y: 0}, graphic: null, point: false, full: true, framesHero: false, dressing: NO_DRESSING, substitute: route.substitute};
	const shot = SHOTS[route.id];
	const {S, tx, ty} = shot.camera;
	const p = PUSH[route.id];
	return {
		studio: 'newsroom',
		format,
		intent,
		id: route.id,
		S,
		tx,
		ty,
		cast: shot.cast,
		badgerGround,
		push: p.push,
		pushAnchor: p.anchor,
		graphic: format === 'vertical' ? null : route.graphic,
		point: route.point,
		full: false,
		// the story panel (landscape) or the hero above the anchors (vertical) is in every news shot of this set
		framesHero: true,
		// the light rail and the ON AIR sign hang in the two-shot only; no show logo plate in news mode
		dressing: {logo: false, onAir: shot.dressing},
		substitute: route.substitute,
	};
};

/** The camera each format's own intents use (one per camera id), in the look's order. */
const PRIMARY: Record<Format, ShotName[]> = {landscape: ['wide', 'zooR', 'zooL', 'badgerR', 'none'], vertical: ['two', 'zoo', 'badger', 'none']};

// ------------------------------------------------------------------------------------------------------------------
// Boxes (§6.3). Podcast objects by reference wherever the side matches.

const PL = SEGMENT_BOXES.landscape;
const PV = SEGMENT_BOXES.vertical;
/** L_LEFT + L_SRC_LEFT mirrored: the podcast's own right-hand card and source (howItWorked's), entering from the right. */
const L_RIGHT_MIRROR: SegmentBoxes = {card: PL.howItWorked.card, source: PL.howItWorked.source, from: 'right'};
/** `zoo`: the Rekt Meter alone, below the 60 px segment tag (D9). */
const HEADLINE_METER: SegmentBoxes = {card: {x: 1000, y: 138, w: 824, h: 538}, source: {x: 1000, y: 688, w: 824, h: 44}, from: 'right'};
/** `point`: the fingertip ends near x 790, so the right-hand cards start at 900 and are 100 px wider than the podcast's. */
const POINT_HOW: SegmentBoxes = {card: {x: 900, y: 138, w: 924, h: 812}, source: {x: 900, y: 966, w: 924, h: 44}, from: 'right'};
const POINT_FIX: SegmentBoxes = {card: {x: 900, y: 180, w: 924, h: 660}, source: {x: 900, y: 856, w: 924, h: 44}, from: 'right'};

/** `short`: V_TWO ends above Zoo's clear zone (it starts at y 730 here; today's V_TWO source would end at 748). */
const SHORT_TWO: Box = {x: 54, y: 300, w: 972, h: 360};
const SHORT_TWO_SRC: Box = {x: 54, y: 672, w: 972, h: 44};
const shortTwo = (b: SegmentBoxes): SegmentBoxes => (b.card === PV.headline.card ? {card: SHORT_TWO, source: b.source ? SHORT_TWO_SRC : null, from: b.from} : b);
const SHORT_BOXES = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, shortTwo(b)])) as Record<ShowSegment, SegmentBoxes>;
/**
 * `shortZoo`: V_ZOO (300-620) would reach Zoo's clear zone, which starts at y 576 in this camera (his head top is at
 * 798, one head width 221 above that); the card ends at 516 and its source at 572 (§6.3 changed, SLOT_CHANGES).
 */
const SHORT_ZOO_CARD: Box = {x: 54, y: 300, w: 972, h: 216};
const SHORT_ZOO_SRC: Box = {x: 54, y: 528, w: 972, h: 44};
const shortZoo = (b: SegmentBoxes): SegmentBoxes => (b.card === PV.zooOneFix.card ? {card: SHORT_ZOO_CARD, source: b.source ? SHORT_ZOO_SRC : null, from: b.from} : b);
const SHORT_ZOO_BOXES = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, shortZoo(b)])) as Record<ShowSegment, SegmentBoxes>;

/** The two-shot's cold-open kicker (and sign-off button chip) bottom right: the tag row holds the desk band's left. */
export const KICKER_RIGHT: SegmentBoxes = {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'};

export const newsroomBoxes = (format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes => {
	if (format === 'vertical') {
		if (cam.id === 'short') return SHORT_BOXES[seg];
		if (cam.id === 'shortZoo') return SHORT_ZOO_BOXES[seg];
		return PV[seg];
	}
	if (cam.id === 'two' && seg === 'coldOpen') return KICKER_RIGHT;
	if (cam.id === 'zoo') {
		if (seg === 'headline') return HEADLINE_METER;
		if (seg === 'correction' || seg === 'desk') return L_RIGHT_MIRROR;
	}
	if (cam.id === 'point') {
		if (seg === 'howItWorked') return POINT_HOW;
		if (seg === 'zooOneFix') return POINT_FIX;
	}
	return PL[seg];
};

// ------------------------------------------------------------------------------------------------------------------
// Furniture slots (§6.3; screen px, never pushed in).

/** The news caption lanes: landscape over the desk front; vertical below the desk slab, which ends at y 1347. */
export const LANES: Record<Format, Box> = {
	landscape: {x: 460, y: 876, w: 1000, h: 144},
	vertical: {x: 130, y: 1348, w: 820, h: 188},
};

const V_DEV = {right: 1026, y: 204, maxW: 440};
const V_TAG = {x: 54, y: 204, maxW: 500, align: 'left'} as const;
const V_SEG = {x: 54, y: 204, maxW: 500};

const SLOTS: Record<NewsroomCamId, CameraSlots> = {
	two: {
		lowerThird: {x: 96, y: 1000, edge: 'bottom', maxW: 1300, sourceAlign: 'left', sourceMaxW: 1300},
		tagRow: {x: 96, y: 922, maxW: 880, align: 'left', stack: 'up'},
		tagRowCaptioned: {x: 1824, y: 54, maxW: 740, align: 'right', stack: 'down'},
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 740},
		captions: LANES.landscape,
	},
	zoo: {
		lowerThird: {x: 96, y: 1000, edge: 'bottom', maxW: 880, sourceAlign: 'left', sourceMaxW: 880},
		tagRow: {x: 96, y: 922, maxW: 880, align: 'left', stack: 'up'},
		tagRowCaptioned: {x: 96, y: 784, maxW: 880, align: 'left', stack: 'up'},
		developingRight: null,
		segmentTag: {x: 1000, y: 54, maxW: 824},
		captions: LANES.landscape,
	},
	point: {
		lowerThird: null,
		tagRow: {x: 96, y: 922, maxW: 780, align: 'left', stack: 'up'},
		tagRowCaptioned: {x: 96, y: 784, maxW: 780, align: 'left', stack: 'up'},
		developingRight: null,
		segmentTag: {x: 900, y: 54, maxW: 924},
		captions: LANES.landscape,
	},
	badger: {
		lowerThird: null,
		tagRow: {x: 1824, y: 922, maxW: 760, align: 'right', stack: 'up'},
		tagRowCaptioned: {x: 1824, y: 784, maxW: 760, align: 'right', stack: 'up'},
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 500},
		captions: LANES.landscape,
	},
	short: {lowerThird: {x: 54, y: 730, edge: 'bottom', maxW: 972, sourceAlign: 'left', sourceMaxW: 972}, tagRow: V_TAG, tagRowCaptioned: V_TAG, developingRight: V_DEV, segmentTag: V_SEG, captions: LANES.vertical},
	shortZoo: {lowerThird: null, tagRow: V_TAG, tagRowCaptioned: V_TAG, developingRight: V_DEV, segmentTag: V_SEG, captions: LANES.vertical},
	shortBadger: {lowerThird: null, tagRow: V_TAG, tagRowCaptioned: V_TAG, developingRight: V_DEV, segmentTag: V_SEG, captions: LANES.vertical},
	full: {lowerThird: null, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'}, tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'}, developingRight: null, segmentTag: {x: 96, y: 54, maxW: 800}, captions: LANES.landscape},
};
const FULL_V: CameraSlots = {lowerThird: null, tagRow: V_TAG, tagRowCaptioned: V_TAG, developingRight: V_DEV, segmentTag: V_SEG, captions: LANES.vertical};

/** Where these slots and boxes differ from §6.3's starting values, and why (the matrix, tests/studio-newsroom.test.ts). */
export const SLOT_CHANGES = [
	'two: lower third bottom y 960 -> 1000 (at 960 its tallest top, 718, crossed the desk slab, which ends at 732; 1000 is also the zoo camera lower third, so the plate does not jump on a cut)',
	'two: tag row maxW 900 -> 740 (wider, it would cover the ON AIR sign, which ends at x 1079; 740 still holds the 732 px estimate)',
	'two: segment tag maxW 800 -> 740 (wider, it would reach the ON AIR sign, which starts at x 840; no news scene on this camera draws one today)',
	'shortZoo: V_ZOO {54,300,972,320} + source at 632 -> card {54,300,972,216} + source {54,528,972,44} (Zoo clear zone starts at y 576)',
	'two: tag row {1824, 54, right} -> {96, 922, left} and the kicker to the right {1264, 930} (repair round 1: one tag place on the desk band, as the singles; not hung from the light rail)',
] as const;

export const newsroomSlots = (format: Format, cam: CameraSpec): CameraSlots => (cam.full && format === 'vertical' ? FULL_V : SLOTS[cam.id as NewsroomCamId]);

export const newsroomSpec: StudioSpec = {
	id: 'newsroom',
	topics: ['neutral', 'hack', 'courts', 'launch', 'opsec'],
	badgerGround: {landscape: {x: STUDIO.landscape.badgerX, y: BADGER_Y}, vertical: {x: STUDIO.vertical.badgerX, y: BADGER_Y}},
	furnitureTone: 'onLight',
	cameras: (format) => PRIMARY[format].map((s) => newsroomCamera(format, s)),
	camera: (format, intent) => newsroomCamera(format, intent),
	boxes: newsroomBoxes,
	slots: newsroomSlots,
	captionBand: (format, cam) => newsroomSlots(format, cam).captions,
	problems,
};

/** Every intent a format offers (the matrix walks these, substitutes included). */
export const intentsOf = (format: Format): ShotName[] => shotNames(format);
