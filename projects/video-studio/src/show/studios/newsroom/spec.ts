/**
 * "The network desk" as a news studio (pure; SPEC §6.1-§6.3, §7.1). The look's shot table (studio.ts SHOTS) behind the
 * engine's camera vocabulary: scenes keep asking for the engine's ShotNames and this file answers with the look's
 * cameras, flagging every substitution (D5).
 *  - Cameras (round D, owner 2026-11-29: Badger right next to Zoo): landscape `two` (wide, the establishing shot),
 *    `zoo` (Zoo's single on the right, the card and a story screen on his left; zooR, lent for zooL), `badger`
 *    (Badger's single on the left, the card and a story screen on his right; badgerC, lent for badgerR); vertical
 *    `short`, `shortZoo`, `shortBadger`, `board` (C2: studio/vertical.ts picks it per scene); `full` on the flat
 *    studio ground (landscape). No wideL: the outro never comes here (R5). No point gesture since round D.
 *  - Push-in is 1 on every camera (D16): the matrix has not been proven with a push yet.
 *  - Boxes: the podcast box object itself where it fits (the kicker, the full-frame cards, the board's cards); the
 *    singles' cards are the round D boxes beside the host in shot.
 *  - Slots: §6.3, with the changes the matrix proved (recorded in SLOT_CHANGES).
 *  - Palette: tokens only. PALETTE_ALIASES records the palette tokens tokens.ts imports under a local alias (§6.1 (g)).
 */
import type {Format, ShowSegment} from '../../types.ts';
import {type Dressing, type ShotName} from '../../layout/shots.ts';
import {SEGMENT_BOXES, type SegmentBoxes} from '../../layout/boxes.ts';
import type {Box} from '../../diagram/layout.ts';
import {BADGER_EYES, ZOO_EYES} from '../../layout/stage.ts';
import type {CameraCtx, CameraSlots, CameraSpec, GraphicSide, StudioSpec} from '../../studio/types.ts';
import {CHANNEL_BUG} from '../../studio/types.ts';
import {V_LANE_D, V_LOWER_THIRD, V_SEGMENT_TAG, V_TAG_ROW, vCardBoxes, vHostBoxes, verticalRole} from '../../studio/vertical.ts';
import {problems, screensBehind} from './checks.ts';
import {BADGER_X, BADGER_Y, DESK_SLAB, DESK_TOP, SHOTS, STUDIO, type ShotName as LookShot} from './studio.ts';
import {D} from './tokens.ts';

/** tokens.ts: palette tokens with no show-theme token of the same value, imported under a local alias (§6.1 (g)). */
export const PALETTE_ALIASES = {ON_SLATE: 'CHART_DARK (charts/tokens.ts): N.onSlateMuted = axisText, N.slateRule = grid'} as const;

/**
 * The chairs' cushions (Back layer), the fill right behind each host (round D, owner 2026-11-29). Zoo's is ice, the
 * light shape behind his dark torso (CV4b); Badger's is plum, the dark shape behind his white head (CV4a).
 */
export const CHAIRS = {
	zoo: {fill: D.hostCushion, shade: D.shellShade},
	badger: {fill: D.dogCushion, shade: D.shellShade},
} as const;

export type NewsroomCamId = LookShot | 'full';

/**
 * Push-in per camera (D16: 1 until the matrix passes with the push included) and the point it scales about: between
 * the eyes of the hosts in shot.
 */
const eyes = (shot: LookShot): {x: number; y: number} => {
	const {S, tx, ty} = SHOTS[shot].camera;
	const zoo = {x: tx + ZOO_EYES.x * S, y: ty + ZOO_EYES.y * S};
	const badger = {x: tx + (BADGER_X + BADGER_EYES.x) * S, y: ty + (BADGER_Y + BADGER_EYES.y) * S};
	const cast = SHOTS[shot].cast;
	if (cast.length === 2) return {x: (zoo.x + badger.x) / 2, y: (zoo.y + badger.y) / 2};
	if (cast[0] === 'badger') return badger;
	if (cast[0] === 'zoo') return zoo;
	return {x: 540, y: 960};
};
export const PUSH: Record<LookShot, {push: number; anchor: {x: number; y: number}}> = {
	two: {push: 1, anchor: eyes('two')},
	zoo: {push: 1, anchor: eyes('zoo')},
	badger: {push: 1, anchor: eyes('badger')},
	short: {push: 1, anchor: eyes('short')},
	shortZoo: {push: 1, anchor: eyes('shortZoo')},
	shortBadger: {push: 1, anchor: eyes('shortBadger')},
	board: {push: 1, anchor: eyes('board')},
};

type Route = {id: NewsroomCamId; graphic: GraphicSide; point: boolean; substitute: boolean};
const r = (id: NewsroomCamId, graphic: GraphicSide = null, point = false, substitute = false): Route => ({id, graphic, point, substitute});

/**
 * §6.2: shot intent -> camera. Round D: Badger sits right next to Zoo, so Zoo's single has him on the right with the
 * card on his left, and no camera gets the point gesture (his rig points screen-right only, where Badger sits): zooL
 * is Zoo's single with him glancing at the card, as at the ops desk (K3). Badger's single has him on the left with the
 * card on his right. Intents a format does not offer are answered too (camera() is total), as substitutes.
 */
const ROUTES: Record<Format, Record<ShotName, Route>> = {
	landscape: {
		wide: r('two'),
		zooR: r('zoo', 'left'),
		zooL: r('zoo', 'left', false, true),
		badgerR: r('badger', 'right', false, true),
		badgerC: r('badger'),
		// never produced by planShow (R5 sends the outro to the virtual set)
		wideL: r('two', null, false, true),
		none: r('full'),
		two: r('two', null, false, true),
		zoo: r('zoo', 'left', false, true),
		badger: r('badger', 'right', false, true),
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
		// a story screen is in every news camera of this set
		framesHero: true,
		// the ON AIR sign hangs in the two-shots only; no show logo plate in news mode
		dressing: {logo: false, onAir: shot.dressing},
		substitute: route.substitute,
	};
};

/** The camera each format's own intents use (one per camera id), in the look's order. */
const PRIMARY: Record<Format, ShotName[]> = {landscape: ['wide', 'zooR', 'badgerC', 'none'], vertical: ['two', 'zoo', 'badger', 'none']};
// vertical: short, shortZoo, shortBadger, board (the intent's own route, no scene context)

// ------------------------------------------------------------------------------------------------------------------
// Boxes (§6.3). Podcast objects by reference wherever the side matches.

const PL = SEGMENT_BOXES.landscape;
const PV = SEGMENT_BOXES.vertical;

/**
 * Round D, `zoo` (Zoo on the right): every card on his left, ending above the tag-row home (y 784), wide enough to
 * cover the left story screen (x 746-1206 with its bezel), so a card never leaves half a screen showing beside it.
 * Zoo's face clear zone starts at x 1262.
 */
const ZOO_LEFT_CARD = {x: 96, y: 138, w: 1140, h: 578};
const ZOO_LEFT_SRC = {x: 96, y: 728, w: 1140, h: 44};
const ZOO_LEFT: SegmentBoxes = {card: ZOO_LEFT_CARD, source: ZOO_LEFT_SRC, from: 'left'};
/** The Rekt Meter alone on Zoo's left, under the 60 px segment tag (D9), as wide as the other cards. */
const HEADLINE_METER: SegmentBoxes = {card: {x: 96, y: 138, w: 1140, h: 538}, source: {x: 96, y: 688, w: 1140, h: 44}, from: 'left'};
/** One Fix: the podcast's zooOneFix height (from y 180), on Zoo's left. */
const ZOO_FIX: SegmentBoxes = {card: {x: 96, y: 180, w: 1140, h: 536}, source: ZOO_LEFT_SRC, from: 'left'};
/**
 * Round D, `badger` (Badger on the left): the red flag on his right, over the right story screen (x 638-1098 with its
 * bezel), ending above the tag-row home row's height; Badger's face ends at x 371.
 */
const BADGER_FLAG: SegmentBoxes = {card: {x: 600, y: 138, w: 1224, h: 578}, source: {x: 600, y: 728, w: 1224, h: 44}, from: 'right'};

/**
 * C2, vertical: every card is the one full card on the `board` camera (studio/vertical.ts V_CARD, its source under
 * it where the segment has one); the hosts' cameras carry only the cold-open kicker (and the sign-off chip) under the
 * header strip, and (C4) the cards named after a host.
 */
const V_BOARD = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, vCardBoxes(seg as ShowSegment, b.source !== null)])) as Record<ShowSegment, SegmentBoxes>;
const V_HOSTS = Object.fromEntries(Object.entries(PV).map(([seg, b]) => [seg, vHostBoxes(seg as ShowSegment, b.from)])) as Record<ShowSegment, SegmentBoxes>;
/**
 * Round D: Zoo's vertical single has him on the right (x 636-862; his clear zone from x 410), so the card named after
 * him (One Fix, C4) stands on his left, over the story screen, from the header strip's line down to y 800.
 */
export const V_ZOO_HOST_CARD: SegmentBoxes = {card: {x: 54, y: 300, w: 340, h: 500}, source: {x: 54, y: 812, w: 340, h: 44}, from: 'top'};

/**
 * Round D repair (review:art r1, "cards with one or two lines look empty"): a card is sized to its lines and stands on
 * the desk line; while it is up, the story screens behind it go to the standby slate (set.tsx StoryScreens), so the
 * top of a screen above a short card never shows half a picture. The screens a landscape single's card stands over.
 */
export const cardScreens = (cam: CameraSpec): number[] => {
	if (cam.format !== 'landscape' || cam.full) return [];
	if (cam.id === 'zoo') return screensBehind('landscape', cam, ZOO_LEFT_CARD);
	if (cam.id === 'badger') return screensBehind('landscape', cam, BADGER_FLAG.card!);
	return [];
};
/** Round D repair (review:art r1, "the same picture twice"): in the two-shot the right screen shows the channel ident. */
export const IDENT_SCREEN: Partial<Record<NewsroomCamId, number>> = {two: 1};

/** The two-shot's cold-open kicker (and sign-off button chip) bottom right: the tag row holds the desk band's left. */
export const KICKER_RIGHT: SegmentBoxes = {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'};

export const newsroomBoxes = (format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes => {
	if (format === 'vertical') {
		if (cam.id === 'board') return V_BOARD[seg];
		if (cam.id === 'shortZoo' && seg === 'zooOneFix') return V_ZOO_HOST_CARD;
		return V_HOSTS[seg];
	}
	if (cam.id === 'two' && seg === 'coldOpen') return KICKER_RIGHT;
	if (cam.id === 'zoo') {
		if (seg === 'headline') return HEADLINE_METER;
		if (seg === 'zooOneFix') return ZOO_FIX;
		if (seg === 'coldOpen') return PL.coldOpen;
		return seg === 'beat' ? PL.beat : ZOO_LEFT;
	}
	if (cam.id === 'badger') return seg === 'beat' ? PL.beat : BADGER_FLAG;
	return PL[seg];
};

// ------------------------------------------------------------------------------------------------------------------
// Furniture slots (§6.3; screen px, never pushed in).

/**
 * The news caption lanes: landscape over the desk front; vertical 16 px under the desk top (it ends by y 1381 in every
 * Short camera since round D), as the ops desk's and the virtual set's: one lane for the three news studios.
 */
export const LANES: Record<Format, Box> = {
	landscape: {x: 460, y: 876, w: 1000, h: 144},
	vertical: V_LANE_D,
};

/**
 * L4: the one landscape tag-row home of the newsroom: bottom left, top at y 784, for every camera (captions on or
 * off), and the lower third hangs from it (edge top: tag tier, plate, source), so the tag never moves inside a story.
 * 784 + the 84 px row clears the caption lane (876); the tallest lower third ends at 1026 (SAFE).
 */
export const HOME_ROW = {x: 96, y: 784, maxW: 880, align: 'left'} as const;

/** Round D: the vertical header row holds the category tag and DEVELOPING side by side (one row, L4), full width. */
const V_ROW_D = V_TAG_ROW;
const vSlots = (lower: CameraSlots['lowerThird']): CameraSlots => ({lowerThird: lower, tagRow: V_ROW_D, tagRowCaptioned: V_ROW_D, developingRight: null, segmentTag: V_SEGMENT_TAG, captions: LANES.vertical});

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
		segmentTag: {x: 96, y: 54, maxW: 900},
		captions: LANES.landscape,
	},
	badger: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 600, y: 54, maxW: 900},
		captions: LANES.landscape,
	},
	short: vSlots(null),
	shortZoo: vSlots(V_LOWER_THIRD),
	shortBadger: vSlots(null),
	board: vSlots(null),
	full: {lowerThird: null, tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'}, tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'}, developingRight: null, segmentTag: {x: 96, y: 54, maxW: 800}, captions: LANES.landscape},
};
const FULL_V: CameraSlots = vSlots(null);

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
	'C2 repair 2: the red flag and the One Fix cards sized to their one line: V_CARD {54,300,972,820} -> {54,300,972,560}, source at 872 (studio/vertical.ts V_CARD_H)',
	// round D (owner decision 2026-11-29: colour, a newscaster room, Badger right next to Zoo; design A of round D)
	'round D (owner 2026-11-29): Badger seated right next to Zoo at one desk, his ground (1225, -340) -> (345, -340) in landscape and (380, -340) -> (345, -340) in vertical; the story picture moves from the wall panels to two story screens (landscape x -600..-300 and 640..940, y -1010..-780 stage) and one screen per Short camera',
	'round D: two S 1.1 -> 1.0 (the pair centred, x 960; both story screens, the truss and ON AIR in shot); zoo: Zoo on the right (head x 1483-1704, was on the left at x 307), the dog just out of frame, every card on his left {96,138,1140,578} + source {96,728,1140,44} (the meter 538 tall; were on his right from x 1000); point removed (zooL takes zoo, no point gesture: the dog sits where Zoo would point); badger: Badger on the left (head x 108-371, was right of centre), Zoo just out of frame, the red flag on his right {600,138,1224,578} (was on his left); badger segment tag {96,54,500} -> {600,54,900}; zoo segment tag {1000,54,824} -> {96,54,900}',
	'round D (Shorts): short S 1.47 -> 1.45 (both hosts at the desk, Zoo\'s shoulder 80 px in from the edge), shortZoo S 1.55 -> 1.43 (Zoo on the right, the dog out of frame; his One Fix card on his left {54,300,340,500}), shortBadger S 1.5 (Badger on the left, Zoo out of frame), board S 1.3; the desk top ends by y 1381 in every Short camera (was 1346) and the caption lane is {130,1397,820,139} as at the ops desk and the virtual set (was {130,1362,820,174}); the story screen: short {650,400,370,250}, shortZoo {64,560,316,380}, shortBadger {704,380,316,470}, board {64,312,952,850}; ON AIR in the two-shot only {160,440}',
	'round D (Shorts, all news studios): DEVELOPING rides in the tag row beside the category tag (developingRight V_DEVELOPING -> null; studio/vertical.ts V_TAG_ROW maxW 500 -> 972), so the tag and DEVELOPING share one row (L4)',
] as const;

export const newsroomSlots = (format: Format, cam: CameraSpec): CameraSlots => (cam.full && format === 'vertical' ? FULL_V : SLOTS[cam.id as NewsroomCamId]);

/** Round D: no desk signs (no plaque, no name supers); the channel mark is the strap chip (landscape) or the desk mark. */
export const newsroomSignBoxes = (): Box[] => [];

/** L5 in a Short (C2 repair 2): the channel mark's centre line, on the desk top (studio/ShortMark.tsx), screen px. */
export const shortMarkY = (cam: CameraSpec): number => cam.ty + (DESK_TOP + DESK_SLAB / 2) * cam.S;

export const newsroomSpec: StudioSpec = {
	id: 'newsroom',
	topics: ['neutral', 'hack', 'courts', 'launch', 'opsec'],
	badgerGround: {landscape: {x: STUDIO.landscape.badgerX, y: BADGER_Y}, vertical: {x: STUDIO.vertical.badgerX, y: BADGER_Y}},
	// round D: the dark coloured room takes the off-white plates (owner 2026-11-29)
	furnitureTone: 'onDark',
	cameras: (format) => PRIMARY[format].map((s) => newsroomCamera(format, s)),
	camera: (format, intent, ctx) => newsroomCamera(format, intent, ctx),
	boxes: newsroomBoxes,
	slots: newsroomSlots,
	captionBand: (format, cam) => newsroomSlots(format, cam).captions,
	signBoxes: newsroomSignBoxes,
	// right end of the bottom strap, as on board A (the lower thirds hang from the tag home on the left); round D repair:
	// only on a full-frame card, since every desk camera carries the name on the desk plate (DESK_PLATE): one name a frame
	channelBug: (format, cam) => (format === 'landscape' && cam.full ? {x: 1824 - CHANNEL_BUG.w, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h} : null),
	problems,
};
