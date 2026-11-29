/**
 * "The network desk" as a news studio (pure; SPEC §6.1-§6.3, §7.1). The look's shot table (studio.ts SHOTS) behind the
 * engine's camera vocabulary: scenes keep asking for the engine's ShotNames and this file answers with the look's
 * cameras, flagging every substitution (D5).
 *  - Cameras: landscape `two` (wide, the establishing shot), `zoo` (Zoo's single with the story panel on his right;
 *    lent for zooR), `point` (zooL: he points right at the card), `badger` (badgerR; lent for badgerC); vertical
 *    `short`, `shortZoo`, `shortBadger`, `board` (C2: studio/vertical.ts picks it per scene); `full` on the flat
 *    studio ground (landscape). No wideL: the outro never comes here (R5).
 *  - Push-in is 1 on every camera (D16): the matrix has not been proven with a push yet.
 *  - Boxes: the podcast box object itself wherever the card sits on the podcast's side; the mirror (with `from`
 *    flipped) where it does not; new boxes only where §6.3 gives one.
 *  - Slots: §6.3, with the changes the matrix proved (recorded in SLOT_CHANGES).
 *  - Palette: tokens only. PALETTE_ALIASES records the palette tokens tokens.ts imports under a local alias (§6.1 (g)).
 */
import type {Format, ShowSegment} from '../../types.ts';
import {type Dressing, type ShotName} from '../../layout/shots.ts';
import {SEGMENT_BOXES, type SegmentBoxes} from '../../layout/boxes.ts';
import type {Box} from '../../diagram/layout.ts';
import {PROP_COLORS} from '../../../characters/palette.ts';
import type {CameraCtx, CameraSlots, CameraSpec, GraphicSide, StudioSpec} from '../../studio/types.ts';
import {CHANNEL_BUG} from '../../studio/types.ts';
import {V_DEVELOPING, V_LANE, V_LOWER_THIRD, V_SEGMENT_TAG, V_TAG_ROW, vCardBoxes, vHostBoxes, verticalRole} from '../../studio/vertical.ts';
import {problems} from './checks.ts';
import {BADGER_Y, DESK_SLAB, DESK_TOP, SHOTS, STUDIO, type ShotName as LookShot} from './studio.ts';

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
	short: {push: 1, anchor: {x: 174, y: 1300}},
	shortZoo: {push: 1, anchor: {x: 188, y: 1296}},
	shortBadger: {push: 1, anchor: {x: 207, y: 1295}},
	board: {push: 1, anchor: {x: 540, y: 1300}},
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
		none: r('board'),
		wide: r('short', null, false, true),
		wideL: r('short', null, false, true),
		zooR: r('shortZoo', null, false, true),
		zooL: r('shortZoo', null, false, true),
		badgerR: r('shortBadger', null, false, true),
		badgerC: r('shortBadger', null, false, true),
	},
};

const NO_DRESSING: Dressing = {logo: false, onAir: false};

/** C2: a vertical scene's role (studio/vertical.ts) overrides the intent's route: cards on the board, headlines on Zoo. */
const verticalRoute = (intent: ShotName, ctx: CameraCtx | undefined): Route => {
	const route = ROUTES.vertical[intent];
	if (!ctx) return route;
	const role = verticalRole(intent, ctx);
	if (role === 'board') return route.id === 'board' ? route : r('board', null, false, true);
	if (role === 'headline') return route.id === 'shortZoo' ? route : r('shortZoo', null, false, true);
	return route.id === 'board' ? r('short', null, false, true) : route;
};

export const newsroomCamera = (format: Format, intent: ShotName, ctx?: CameraCtx): CameraSpec => {
	const route = format === 'vertical' ? verticalRoute(intent, ctx) : ROUTES[format][intent];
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
		// the story panel (landscape) or the hero beside the anchors (vertical) is in every news shot of this set
		framesHero: true,
		// the light rail and the ON AIR sign hang in the two-shot only; no show logo plate in news mode
		dressing: {logo: false, onAir: shot.dressing},
		substitute: route.substitute,
	};
};

/** The camera each format's own intents use (one per camera id), in the look's order. */
const PRIMARY: Record<Format, ShotName[]> = {landscape: ['wide', 'zooR', 'zooL', 'badgerR', 'none'], vertical: ['two', 'zoo', 'badger', 'none']};
// vertical: short, shortZoo, shortBadger, board (the intent's own route, no scene context)

// ------------------------------------------------------------------------------------------------------------------
// Boxes (§6.3). Podcast objects by reference wherever the side matches.

const PL = SEGMENT_BOXES.landscape;
const PV = SEGMENT_BOXES.vertical;
/** L_LEFT + L_SRC_LEFT mirrored: the podcast's own right-hand card and source (howItWorked's), entering from the right. */
const L_RIGHT_MIRROR: SegmentBoxes = {card: PL.howItWorked.card, source: PL.howItWorked.source, from: 'right'};
/** `zoo`: the Rekt Meter alone, below the 60 px segment tag (D9). */
const HEADLINE_METER: SegmentBoxes = {card: {x: 1000, y: 138, w: 824, h: 538}, source: {x: 1000, y: 688, w: 824, h: 44}, from: 'right'};
/** `point`: the fingertip ends near x 790, so the right-hand cards start at 900 and are 100 px wider than the podcast's. */
// round 3 (L4): they end above the tag-row home (y 784), which runs to x 976 (were h 812 / 660, sources at 966 / 856)
const POINT_HOW: SegmentBoxes = {card: {x: 900, y: 138, w: 924, h: 578}, source: {x: 900, y: 728, w: 924, h: 44}, from: 'right'};
const POINT_FIX: SegmentBoxes = {card: {x: 900, y: 180, w: 924, h: 536}, source: {x: 900, y: 728, w: 924, h: 44}, from: 'right'};
/** `badger`: the red flag on Badger's left, ending above the tag-row home (round 3, L4; the podcast's ran to y 958). */
const BADGER_FLAG: SegmentBoxes = {card: {x: 96, y: 138, w: 860, h: 578}, source: {x: 96, y: 728, w: 860, h: 44}, from: 'left'};

/**
 * C2, vertical: every card is the one full card on the `board` camera (studio/vertical.ts V_CARD, its source under
 * it where the segment has one); the hosts' cameras carry only the cold-open kicker (and the sign-off chip) under the
 * header strip.
 */
const V_BOARD = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, vCardBoxes(seg as ShowSegment, b.source !== null)])) as Record<ShowSegment, SegmentBoxes>;
const V_HOSTS = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, vHostBoxes(seg as ShowSegment, b.from)])) as Record<ShowSegment, SegmentBoxes>;

/** The two-shot's cold-open kicker (and sign-off button chip) bottom right: the tag row holds the desk band's left. */
export const KICKER_RIGHT: SegmentBoxes = {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'};

export const newsroomBoxes = (format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes => {
	if (format === 'vertical') return cam.id === 'board' ? V_BOARD[seg] : V_HOSTS[seg];
	if (cam.id === 'two' && seg === 'coldOpen') return KICKER_RIGHT;
	if (cam.id === 'zoo') {
		if (seg === 'headline') return HEADLINE_METER;
		// C3: a hosted Scam of the Week staged here (a studio override) takes the desk card's place
		if (seg === 'correction' || seg === 'desk' || seg === 'scamOfTheWeek') return L_RIGHT_MIRROR;
	}
	if (cam.id === 'point') {
		if (seg === 'howItWorked') return POINT_HOW;
		if (seg === 'zooOneFix') return POINT_FIX;
	}
	if (cam.id === 'badger' && seg === 'badgerRedFlag') return BADGER_FLAG;
	return PL[seg];
};

// ------------------------------------------------------------------------------------------------------------------
// Furniture slots (§6.3; screen px, never pushed in).

/** The news caption lanes: landscape over the desk front; vertical the shared lane below the desk slab (ends by y 1346). */
export const LANES: Record<Format, Box> = {
	landscape: {x: 460, y: 876, w: 1000, h: 144},
	vertical: V_LANE,
};

/**
 * L4: the one landscape tag-row home of the newsroom: bottom left, top at y 784, for every camera (captions on or
 * off), and the lower third hangs from it (edge top: tag tier, plate, source), so the tag never moves inside a story.
 * 784 + the 84 px row clears the caption lane (876); the tallest lower third ends at 1026 (SAFE).
 */
export const HOME_ROW = {x: 96, y: 784, maxW: 880, align: 'left'} as const;

const SLOTS: Record<NewsroomCamId, CameraSlots> = {
	two: {
		lowerThird: {x: 96, y: HOME_ROW.y, edge: 'top', maxW: 1300, sourceAlign: 'left', sourceMaxW: 1300},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 740},
		captions: LANES.landscape,
	},
	zoo: {
		lowerThird: {x: 96, y: HOME_ROW.y, edge: 'top', maxW: 880, sourceAlign: 'left', sourceMaxW: 880},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 1000, y: 54, maxW: 824},
		captions: LANES.landscape,
	},
	point: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 900, y: 54, maxW: 924},
		captions: LANES.landscape,
	},
	badger: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 500},
		captions: LANES.landscape,
	},
	short: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical},
	shortZoo: {lowerThird: V_LOWER_THIRD, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical},
	shortBadger: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical},
	board: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical},
	full: {lowerThird: null, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'}, tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'}, developingRight: null, segmentTag: {x: 96, y: 54, maxW: 800}, captions: LANES.landscape},
};
const FULL_V: CameraSlots = {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical};

/** Where these slots and boxes differ from §6.3's starting values, and why (the matrix, tests/studio-newsroom.test.ts). */
export const SLOT_CHANGES = [
	'two: lower third bottom y 960 -> 1000 (at 960 its tallest top, 718, crossed the desk slab, which ends at 732; 1000 is also the zoo camera lower third, so the plate does not jump on a cut)',
	'two: tag row maxW 900 -> 740 (wider, it would cover the ON AIR sign, which ends at x 1079; 740 still holds the 732 px estimate)',
	'two: segment tag maxW 800 -> 740 (wider, it would reach the ON AIR sign, which starts at x 840; no news scene on this camera draws one today)',
	'shortZoo: V_ZOO {54,300,972,320} + source at 632 -> card {54,300,972,216} + source {54,528,972,44} (Zoo clear zone starts at y 576)',
	'two: tag row {1824, 54, right} -> {96, 922, left} and the kicker to the right {1264, 930} (repair round 1: one tag place on the desk band, as the singles; not hung from the light rail)',
	'round 3 (L4): one tag-row home for every camera, captions on or off: {96, 784, 880, left} (was {96, 922} with stack up, captioned {96, 784} or {1824, 54}; badger {1824, 922, right}); the lower thirds hang from it (edge top at 784; were edge bottom at 1000)',
	'round 3 (L4): point howItWorked/zooOneFix cards end at 716 with their source at 728 (were 950 / 840), badger red flag {96,138,860,578} + source 728 (was the podcast box to 898): they clear the home row',
	'round C2 (Shorts redesign, studio/vertical.ts): short S 1.1 -> 1.3 (Zoo at x 174, desk top y 1296 -> 1300; slab ends 1344), hero {648,410,0.78} -> {748,728,0.84} (right of Zoo\'s clear zone, above Badger\'s, under the kicker); its lower third {54,730,bottom} -> none (the headline takes shortZoo)',
	'round C2: shortZoo S 1.4 -> 1.45 (Zoo at x 188, desk top y 1296, slab ends 1345), hero {742,476,0.94} -> {778,1050,0.88} (beside Zoo, under the plate); lower third none -> {54,300,top,972} (the headline scene: the plate ends at 494, Zoo\'s clear zone starts at 551)',
	'round C2: shortBadger S 1.5 (Badger moved from the centre to the left, x 207, desk top 1295), hero {750,540,0.94} -> {780,628,0.82} (above and right of his clear zone)',
	'round C2: new board camera (no hosts, S 1.3, desk top 1300): the wall as one picture, hero {540,1010,1.45} (797 px wide), for every card scene and the full-frame intent; every vertical card is V_CARD {54,300,972,820} + source {54,1132,972,44} (was V_TWO/V_ZOO/V_BADGER/V_FULL over the hosts, SHORT_TWO {54,300,972,360} on short, SHORT_ZOO {54,300,972,216} on shortZoo)',
	'C2 repair (art check): every Short camera draws the windows and lamps of board A (studio.ts Shot.wallV): mullions (short x 530 to y 720 and x 1040; shortZoo x 1040; shortBadger x 60 and 1020; board x 80 and 1000), the ON AIR sign (short {180,470}, shortZoo {880,512}, shortBadger {190,316}, board {833,1196}) and a light rail with four lamps over the top edge (y 36)',
	"C2 repair: shortBadger centred: Badger's head centre x 207 -> 540 (tx -363 -> -24), the picture above him {610,612,0.86} (was {780,628,0.82} top right)",
	"C2 repair 2 (art check, all Shorts): short S 1.3 -> 1.47 (Zoo's head 205 -> 232 px, 1.4x round 3; NEWS_V_TWO_BAND 215-245 replaces HEAD_BAND.vertical.two 165-210 for news two-shots), Zoo at x 174 -> 200, desk top 1300 -> 1296 (slab ends 1346); hero {748,728,0.84} -> {782,650,0.86} (right of Zoo's clear zone, x 535, above Badger's, y 664); mullions {530,y1 720} + {1040} -> {1040, y1 640} (at 1.47 the x 530 mullion stood in Zoo's zone)",
	"C2 repair 2: shortZoo S 1.45 -> 1.55 (Zoo's head 229 -> 245 px), Zoo at x 188 -> 200, desk top 1296 -> 1293 (slab ends 1346; his clear zone starts at y 496, under the plate, which ends at 494); hero {778,1050,0.88} -> {795,1080,0.84}",
	'C2 repair 2: the Short caption lane V_LANE {130,1348,820,188} -> {130,1362,820,174}, 16 px under the desk slab; the desk front joints [-192,168,528] -> [-560,660] (outside the lane in every Short camera); the channel mark on the slab in every Short camera (L5, studio/ShortMark.tsx), the wall name above the globe off in a Short (one name per frame)',
	'C2 repair 2: the red flag and the One Fix cards sized to their one line: V_CARD {54,300,972,820} -> {54,300,972,560}, source at 872 (studio/vertical.ts V_CARD_H); the card title is the segment name when the scene has none',
] as const;

export const newsroomSlots = (format: Format, cam: CameraSpec): CameraSlots => (cam.full && format === 'vertical' ? FULL_V : SLOTS[cam.id as NewsroomCamId]);

/**
 * The desk signs the two-shot draws (set.tsx NewsDesk: the channel plaque and the two name supers), screen px, so the
 * engine drops them where the furniture would cover one (round 3: the tag-row home at y 784 runs over the desk front).
 * The name supers are fitted to their text; their boxes are the widest a name super is drawn (240 stage units).
 */
export const newsroomSignBoxes = (format: Format, cam: CameraSpec): Box[] => {
	const s = STUDIO[format].signs;
	if (!s || cam.full || !cam.dressing.onAir) return [];
	const scr = (x: number, y: number, w: number, h: number): Box => ({x: cam.tx + x * cam.S, y: cam.ty + y * cam.S, w: w * cam.S, h: h * cam.S});
	const nameY = s.y + (s.plaque.h - s.names.h) / 2;
	return [scr(s.plaque.x - s.plaque.h * 3.3, s.y, s.plaque.h * 6.6, s.plaque.h), scr(s.names.zoo - 120, nameY, 240, s.names.h), scr(s.names.badger - 120, nameY, 240, s.names.h)];
};

/** L5 in a Short (C2 repair 2): the channel mark's centre line, on the desk slab (studio/ShortMark.tsx), screen px. */
export const shortMarkY = (cam: CameraSpec): number => cam.ty + (DESK_TOP + DESK_SLAB / 2) * cam.S;

export const newsroomSpec: StudioSpec = {
	id: 'newsroom',
	topics: ['neutral', 'hack', 'courts', 'launch', 'opsec'],
	badgerGround: {landscape: {x: STUDIO.landscape.badgerX, y: BADGER_Y}, vertical: {x: STUDIO.vertical.badgerX, y: BADGER_Y}},
	furnitureTone: 'onLight',
	cameras: (format) => PRIMARY[format].map((s) => newsroomCamera(format, s)),
	camera: (format, intent, ctx) => newsroomCamera(format, intent, ctx),
	boxes: newsroomBoxes,
	slots: newsroomSlots,
	captionBand: (format, cam) => newsroomSlots(format, cam).captions,
	signBoxes: newsroomSignBoxes,
	// right end of the bottom strap, as on board A (the lower thirds hang from the tag home on the left)
	channelBug: (format) => (format === 'landscape' ? {x: 1824 - CHANNEL_BUG.w, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h} : null),
	problems,
};

