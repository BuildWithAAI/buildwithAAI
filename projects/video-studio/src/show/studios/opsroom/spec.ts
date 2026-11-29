/**
 * "The security operations desk" as a news studio (pure; SPEC §6.1-§6.3, §7.1, D16). The look's four cameras
 * (studio.ts CAMS) behind the engine's camera vocabulary: scenes keep asking for the engine's ShotNames and this file
 * answers with the look's cameras, flagging every substitution (D5).
 *  - Cameras: landscape `wide` (both hosts, the whole wall), `anchor` (Zoo on the right, the board on his left: zooR,
 *    and lent for zooL with no point gesture, K3), `badger` (Badger's close-up: badgerC, and lent for badgerR with the
 *    card on his right); vertical `short` for every intent; `full` on the flat wall (landscape) or the Short's
 *    one-screen board (vertical). No wideL: the outro never comes here (R5), so it gets `wide` as a substitute.
 *  - Push-in (D16): 1 until the matrix passes with the push included (PUSH: the wide and the Short run at 1.03);
 *    Badger's close-up stays at 1 (6.13 px).
 *  - Boxes: the podcast box object itself where the card keeps the podcast's side; the mirror (`from` flipped) where it
 *    flips; §6.3's boxes for the headline meter and the red flag.
 *  - Slots: §6.3, with the changes the matrix proved (SLOT_CHANGES).
 *  - problems(): the designer's clear-zone check (opsroom-tools/zones.ts) over the set pieces: no monitor housing,
 *    bezel, headline rail, hero slot or tally lamp inside a face's clear zone, at rest and pushed in. Its hand-typed
 *    overlay boxes are gone: the furniture slots are checked by studio/checks.ts checkSlots.
 *  - setProblems(): the set against the furniture (T2 (5)): the landscape lower third stands on the console, the
 *    Short's lower third lies on the headline rail, and no furniture row covers the ON AIR sign.
 */
import type {Format, ShowSegment} from '../../types.ts';
import type {Box} from '../../diagram/layout.ts';
import {shotNames, type Dressing, type ShotName} from '../../layout/shots.ts';
import {SEGMENT_BOXES, type SegmentBoxes} from '../../layout/boxes.ts';
import {BADGER_EYES, ZOO_EYES} from '../../layout/stage.ts';
import {camWhere, lowerThirdEnvelope, slotItems, tokenLightness, type Labeled} from '../../studio/checks.ts';
import type {CameraCtx, CameraSlots, CameraSpec, GraphicSide, StudioSpec, TopicId} from '../../studio/types.ts';
import {V_DEVELOPING, V_LANE, V_LOWER_THIRD, V_SEGMENT_TAG, V_TAG_ROW, vCardBoxes, vHostBoxes, verticalRole} from '../../studio/vertical.ts';
import {CHANNEL_BUG, TOPIC_IDS} from '../../studio/types.ts';
import {BADGER_Y, BEZEL, CAMS, clearZone, DESK_TOP, HERO, headsOnScreen, PLATE, rectToScreen, type Cam, type Layout} from './studio.ts';
import {C} from './tokens.ts';

/** The look's cameras the engine uses (`shortBoard` is the vertical full frame's ground, not a camera). */
export type OpsCamId = 'wide' | 'anchor' | 'badger' | 'short' | 'shortZoo' | 'board';
export const CAM_IDS: readonly OpsCamId[] = ['wide', 'anchor', 'badger', 'short', 'shortZoo', 'board'];

/**
 * D16 push-in per camera, raised to 1.03 only where the whole matrix passes with it (tests/studio-opsroom.test.ts).
 * `badger` stays at 1: its outline would reach 6.13 px. `anchor` stays at 1: pushed in, the desk top (783.9) rises
 * over the lower third's top (782). The Short's margin is thin: pushed in, its lower third (bottom 746) clears the
 * headline rail's end (746.4) by 0.4 px.
 */
// C2: the Short cameras run at 1 (the redesign has not been proven pushed in)
export const PUSH: Record<OpsCamId, number> = {wide: 1.03, anchor: 1, badger: 1, short: 1, shortZoo: 1, board: 1};

/** D20: cameras that see the story picture. Badger's close-up shows only the echoes (the hero slot is off frame). */
export const FRAMES_HERO: Record<OpsCamId, boolean> = {wide: true, anchor: true, badger: false, short: true, shortZoo: true, board: true};

/** Who the push-in scales about: the on-camera host's eyes, or the midpoint of both pairs of eyes (as layout/shots.ts). */
const eyesAt = (c: Cam): {x: number; y: number} => {
	const zoo = {x: c.tx + ZOO_EYES.x * c.S, y: c.ty + ZOO_EYES.y * c.S};
	const badger = {x: c.tx + (c.layout.badgerX + BADGER_EYES.x) * c.S, y: c.ty + (BADGER_Y + BADGER_EYES.y) * c.S};
	if (c.cast.length === 2) return {x: (zoo.x + badger.x) / 2, y: (zoo.y + badger.y) / 2};
	return c.cast[0] === 'zoo' ? zoo : badger;
};

type Route = {id: OpsCamId | 'full'; graphic: GraphicSide; point: boolean; substitute: boolean};
const r = (id: Route['id'], graphic: GraphicSide = null, substitute = false): Route => ({id, graphic, point: false, substitute});

/**
 * §6.2: shot intent -> camera. The board is on Zoo's left, so no camera gets the point gesture (his rig points
 * screen-right only): zooL is the anchor shot with Zoo glancing at the card (K3). Intents a format does not offer
 * are answered too (camera() is total), as substitutes.
 */
const ROUTES: Record<Format, Record<ShotName, Route>> = {
	landscape: {
		wide: r('wide'),
		zooR: r('anchor', 'left'),
		zooL: r('anchor', 'left', true),
		badgerR: r('badger', 'right', true),
		badgerC: r('badger'),
		// never produced by planShow (R5 sends the outro to the virtual set)
		wideL: r('wide', null, true),
		none: r('full'),
		two: r('wide', null, true),
		zoo: r('anchor', 'left', true),
		badger: r('badger', null, true),
	},
	vertical: {
		two: r('short'),
		zoo: r('short', null, true),
		badger: r('short', null, true),
		none: r('board'),
		wide: r('short', null, true),
		zooR: r('short', null, true),
		zooL: r('short', null, true),
		badgerR: r('short', null, true),
		badgerC: r('short', null, true),
		wideL: r('short', null, true),
	},
};

/** Badger's ground point (stage units): the look's seat, right of Zoo, at the shared desk height (y -340). */
const BADGER_GROUND: Record<Format, {x: number; y: number}> = {
	landscape: {x: CAMS.wide.layout.badgerX, y: BADGER_Y},
	vertical: {x: CAMS.short.layout.badgerX, y: BADGER_Y},
};

const NO_DRESSING: Dressing = {logo: false, onAir: false};

/** C2: a vertical scene's role (studio/vertical.ts) overrides the intent's route: cards on the board, headlines on Zoo. */
const verticalRoute = (intent: ShotName, ctx: CameraCtx | undefined): Route => {
	const route = ROUTES.vertical[intent];
	if (!ctx) return route;
	const role = verticalRole(intent, ctx);
	if (role === 'board') return route.id === 'board' ? route : r('board', null, true);
	if (role === 'headline') return r('shortZoo', null, true);
	return route.id === 'board' ? r('short', null, true) : route;
};

export const opsCamera = (format: Format, intent: ShotName, ctx?: CameraCtx): CameraSpec => {
	const rt = format === 'vertical' ? verticalRoute(intent, ctx) : ROUTES[format][intent];
	if (rt.id === 'full')
		return {
			studio: 'opsroom',
			format,
			intent,
			id: 'full',
			S: 1,
			tx: 0,
			ty: 0,
			cast: [],
			badgerGround: BADGER_GROUND[format],
			push: 1,
			pushAnchor: {x: 0, y: 0},
			graphic: null,
			point: false,
			full: true,
			framesHero: false,
			dressing: NO_DRESSING,
			substitute: rt.substitute,
		};
	const c = CAMS[rt.id];
	return {
		studio: 'opsroom',
		format,
		intent,
		id: rt.id,
		S: c.S,
		tx: c.tx,
		ty: c.ty,
		cast: [...c.cast],
		badgerGround: BADGER_GROUND[format],
		push: PUSH[rt.id],
		pushAnchor: eyesAt(c),
		graphic: format === 'vertical' ? null : rt.graphic,
		point: rt.point,
		full: false,
		framesHero: FRAMES_HERO[rt.id],
		// news: no logo plate; the ON AIR sign is on the wall only in the wide
		dressing: {logo: false, onAir: c.layout.onAir !== null && rt.id === 'wide'},
		substitute: rt.substitute,
	};
};

/** The look's camera behind a news camera (null for full-frame). */
export const lookCam = (cam: CameraSpec): Cam | null => (cam.full ? null : CAMS[cam.id as OpsCamId]);

// --- boxes (§6.3)

const L = SEGMENT_BOXES.landscape;
const V = SEGMENT_BOXES.vertical;
/** The headline's Rekt Meter on Zoo's left, under the segment tag, above the lower third. */
const METER: SegmentBoxes = {card: {x: 96, y: 138, w: 900, h: 538}, source: {x: 96, y: 688, w: 900, h: 44}, from: 'left'};
/** howItWorked: the podcast's right-hand card moves to Zoo's left, as the podcast's own left card and source (BY REFERENCE). */
const HOW_LEFT: SegmentBoxes = {card: L.headline.card, source: L.headline.source, from: 'left'};
/** zooOneFix mirrored: Zoo is on the right here. */
const FIX_LEFT: SegmentBoxes = {card: {x: 96, y: 180, w: 900, h: 660}, source: {x: 96, y: 856, w: 900, h: 44}, from: 'left'};
/**
 * C3: the hosted Scam of the Week on Zoo's left: its name strip, the scam's name and three rows (how it works, the
 * tell, the fix). It ends beside the right-hand tag-row home (clearOfHome narrows it), its source under it.
 */
const SCAM_LEFT: SegmentBoxes = {card: {x: 96, y: 138, w: 900, h: 702}, source: {x: 96, y: 852, w: 900, h: 44}, from: 'left'};
/** The red flag on Badger's right (his close-up sits left of centre). */
// round 3 (L4): it ends above the right-hand tag-row home (y 784; was h 700 with its source at 850)
const RED_FLAG: SegmentBoxes = {card: {x: 1200, y: 138, w: 624, h: 578}, source: {x: 1200, y: 728, w: 624, h: 44}, from: 'right'};
/** C2, vertical: every card is the one full card on the board; the hosts' cameras carry only the kicker and chip. */
const V_BOARD = Object.fromEntries(Object.entries(V).map(([seg, b]) => [seg, vCardBoxes(seg as ShowSegment, b.source !== null)])) as Record<ShowSegment, SegmentBoxes>;
const V_HOSTS = Object.fromEntries(Object.entries(V).map(([seg, b]) => [seg, vHostBoxes(seg as ShowSegment, b.from)])) as Record<ShowSegment, SegmentBoxes>;

/**
 * Round 3 (L4): a left-hand card that reaches down beside the right-hand tag-row home (x from 944, y from 784) ends
 * 12 px short of it (x 932), its source line with it; a card that ends above the home keeps its width.
 */
const HOME_CLEAR_X = 1824 - 880 - 12;
const clearOfHome = (b: SegmentBoxes): SegmentBoxes => {
	const reaches = (r: Box | null) => !!r && r.x < HOME_CLEAR_X && r.x + r.w > HOME_CLEAR_X && r.y + r.h > 784 - 12;
	if (!reaches(b.card) && !reaches(b.source)) return b;
	const cut = (r: Box | null) => (r && r.x + r.w > HOME_CLEAR_X ? {...r, w: HOME_CLEAR_X - r.x} : r);
	return {card: cut(b.card), source: cut(b.source), from: b.from};
};

const opsBoxes = (format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes => {
	if (format === 'vertical') return cam.full ? V[seg] : cam.id === 'board' ? V_BOARD[seg] : V_HOSTS[seg];
	if (cam.id === 'anchor') {
		if (seg === 'headline') return METER;
		if (seg === 'howItWorked') return clearOfHome(HOW_LEFT);
		if (seg === 'zooOneFix') return clearOfHome(FIX_LEFT);
		if (seg === 'scamOfTheWeek') return clearOfHome(SCAM_LEFT);
		return clearOfHome(L[seg]);
	}
	if (cam.id === 'badger' && seg === 'badgerRedFlag') return RED_FLAG;
	// correction and desk keep the podcast's left card (Zoo is on the right, as in zooR)
	return L[seg];
};

// --- slots (§6.3)

/**
 * Where §6.3's starting values were changed (px) and why (tests/studio-opsroom.test.ts plants the starting values):
 *  - wide lowerThird.y 958 -> 1000: at 958 the tallest lower third starts at y 716, above the desk top (742), over Zoo's
 *    body; at 1000 it starts at 758, on the console.
 *  - anchor lowerThird.y 1000 -> 1024: at 1000 it starts at 758, above the desk top (773); at 1024 it starts at 782.
 *  - wide tagRow/tagRowCaptioned {1824, 54, right} -> {96, 54, left}: top right covers the ON AIR sign (x 1157-1335,
 *    y 76-127), which only the wide shows. Top left lies over the crown monitors, clear of the sign and both faces.
 *  - wide segmentTag -> null: no news segment draws a segment tag on a two-shot (§7.1), and it would share the tag
 *    row's place.
 */
export const SLOT_CHANGES = [
	'wide lowerThird.y 958 -> 1000 (above the desk top, over Zoo)',
	'anchor lowerThird.y 1000 -> 1024 (above the desk top)',
	'wide tagRow {1824, 54, right} -> {96, 54, left} (covers the ON AIR sign)',
	'wide segmentTag -> null (never drawn on a two-shot)',
	'wide tagRow {96, 54, left} -> {1824, 922, right, stack up} (repair round 1: the anchor\'s place on the console, not over the crown monitors)',
	'round 3 (L4): one tag-row home for every camera, captions on or off: {1824, 784, 880, right}, under Zoo on the console (was {1824, 922} stack up, badger {96, 922} left, captioned {96, 54} or {1824, 784}); the lower thirds hang from it on the right (edge top at 784, align right, source right; were left, edge bottom at 1000 / 1024); the badger red flag ends at 716 (source 728)',
	'round C2 (Shorts redesign, studio/vertical.ts): short S 1.08 -> 1.3 (Zoo at x 174, desk top 1322 -> 1300), push 1.03 -> 1; one board from y 300 behind the desk (no headline rail, no black slab), hero 404 px tall top right (x 554-1014, y 330-734); its lower third {66,746,bottom} -> none (the headline takes shortZoo); caption lane CAPTION_BAND (1312) -> V_LANE {130,1348,820,188}',
	'round C2: new shortZoo (S 1.45, Zoo at x 188, desk top 1296): the headline rail along the board top (y 288-506), the lower third {54,300,top,972} on it, the picture under it, hero x 536-1014, y 640-1060',
	'round C2: new board (no hosts, S 1.3): the whole board in frame (x 30-1050, from y 300), hero x 160-920, y 380-1047, for every card scene and the full-frame intent; every vertical card is V_CARD {54,300,972,820} + source {54,1132,972,44} (was V_TWO on the two-shot, V_FULL full frame)',
	"C2 repair (art check): board C's icon column in every Short camera: short two tiles {54,392|514, 138x110} under the kicker and above Zoo's clear zone; shortZoo two tiles {607|797, 1100, 146x117} under the picture; board three tiles {54, 330|467|604, 146x117} and the board narrowed to x 216-1050 (hero x 250-1010)",
	"C2 repair: every vertical board starts at y 304 (was 300 / 288), 16 px under the header strip; shortZoo's rail y 288-506 -> 304-526 and its lower third y 300 -> 316 (12 px inside the rail, 16 px clear of the light screen)",
	"C2 repair 2 (art check, all Shorts): short S 1.3 -> 1.45 (Zoo's head 205 -> 229 px, NEWS_V_TWO_BAND), Zoo at x 174 -> 200, desk top 1300 -> 1272; hero 404 px tall at {553.6,330} -> 330 px at {560,310} (right of Zoo's clear zone, x 531, above Badger's, y 649); the board's right bezel 1061 -> 1180 (off frame: at 1.45 it stood in Badger's zone); icon tiles {54,392},{54,514} -> {54,392},{206,392} (a row above Zoo's zone, from y 527)",
	"C2 repair 2: every Short camera ends the console's slate lip by 1381 (shortZoo desk 1296 -> 1273, board 1300 -> 1281); the caption lane V_LANE {130,1348,820,188} -> {130,1397,820,139}, 16 px under the lip (it ran to 1404 over the lane); the console's bay seams at screen x 70 and 1010, outside the lane (were -212, 220, 652 stage: one ran down from under the caption); the channel mark on the lip in every Short camera (L5, studio/ShortMark.tsx)",
	'C2 repair 2: the red flag and the One Fix cards sized to their one line: V_CARD {54,300,972,820} -> {54,300,972,560}, source at 872 (studio/vertical.ts V_CARD_H)',
] as const;

/** L4: the one landscape tag-row home of the ops desk: bottom right, on the console under Zoo, top at y 784. */
export const HOME_ROW = {x: 1824, y: 784, maxW: 880, align: 'right'} as const;

/** The news caption lanes: landscape §6.3's lane over the console; vertical the show's own band (it lies on the console). */
// C2 repair 2: a Short's lane starts 16 px under the console's slate lip (it ends by 1381), as the virtual set's
// (139 px holds two caption lines at the 44 px floor)
export const CAPTION_LANE: Record<Format, Box> = {landscape: {x: 460, y: 876, w: 1000, h: 144}, vertical: {x: V_LANE.x, y: 1397, w: V_LANE.w, h: 1536 - 1397}};

const LANE_L = CAPTION_LANE.landscape;
const LANE_V = CAPTION_LANE.vertical;

const SLOTS: Record<OpsCamId | 'fullL' | 'fullV', CameraSlots> = {
	wide: {
		lowerThird: {x: 1824 - 1150, y: HOME_ROW.y, edge: 'top', maxW: 1150, sourceAlign: 'right', sourceMaxW: 1150, align: 'right'},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: null,
		captions: LANE_L,
	},
	anchor: {
		lowerThird: {x: 1824 - 900, y: HOME_ROW.y, edge: 'top', maxW: 900, sourceAlign: 'right', sourceMaxW: 900, align: 'right'},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 900},
		captions: LANE_L,
	},
	badger: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 1200, y: 54, maxW: 624},
		captions: LANE_L,
	},
	short: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	// C2 repair: the plate 12 px inside the rail (y 304-526), 16 px clear of the light screen and of DEVELOPING
	shortZoo: {lowerThird: {...V_LOWER_THIRD, y: 316}, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	board: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	fullL: {
		lowerThird: null,
		tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'},
		tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'},
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 800},
		captions: LANE_L,
	},
	fullV: {
		lowerThird: null,
		tagRow: {x: 54, y: 204, maxW: 500, align: 'left'},
		tagRowCaptioned: {x: 54, y: 204, maxW: 500, align: 'left'},
		developingRight: {right: 1026, y: 204, maxW: 440},
		segmentTag: {x: 54, y: 204, maxW: 500},
		captions: LANE_V,
	},
};

const slotsOf = (format: Format, cam: CameraSpec): CameraSlots => SLOTS[cam.full ? (format === 'landscape' ? 'fullL' : 'fullV') : (cam.id as OpsCamId)];

// --- the look's geometry rules

type Named = {name: string; r: Box};

/** A screen box pushed in by k about the camera's anchor. */
const pushBox = (cam: CameraSpec, b: Box, k: number): Box => {
	const a = cam.pushAnchor;
	return {x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: b.w * k, h: b.h * k};
};
const pushY = (cam: CameraSpec, y: number, k: number): number => cam.pushAnchor.y + (y - cam.pushAnchor.y) * k;
const hit = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));

/** The high-contrast set pieces of a layout, in stage units (zones.ts's list). */
export const setPieces = (layout: Layout): Named[] => {
	const b = layout.board;
	const seen: Record<string, number> = {};
	// monitors are named by group and row: L1 is the top of the left column, top1 the crown's first
	const out: Named[] = layout.monitors.map((m) => {
		seen[m.group] = (seen[m.group] ?? 0) + 1;
		return {name: `monitor ${m.group}${seen[m.group]}`, r: m};
	});
	out.push({name: 'bezel top', r: {x: b.x, y: b.y, w: b.w, h: BEZEL}});
	out.push({name: 'bezel left', r: {x: b.x, y: b.y, w: BEZEL, h: b.h}});
	out.push({name: 'bezel right', r: {x: b.x + b.w - BEZEL, y: b.y, w: BEZEL, h: b.h}});
	if (layout.rail) out.push({name: 'headline rail', r: {x: b.x, y: layout.rail.y, w: b.w, h: layout.rail.h}});
	out.push({name: 'hero slot', r: {x: layout.slot.x, y: layout.slot.y, w: HERO.w * layout.slot.k, h: HERO.h * layout.slot.k}});
	if (layout.console.tally !== null) out.push({name: 'tally lamp', r: {x: layout.console.tally, y: DESK_TOP - 26, w: 58, h: 30}});
	return out;
};

/**
 * CV4c, the designer's zones.ts as a check: no set piece in the frame lies inside a face's clear zone (one head width
 * around the head) closer than 0.995 head widths, at rest and pushed in (set and hosts scale together). The pale
 * echoes are not set pieces: one tone, no outline, they may stand in a zone (Board.tsx).
 */
const opsProblems = (format: Format, cam: CameraSpec, _topic: TopicId, layout?: Layout): string[] => {
	const c = lookCam(cam);
	if (!c) return [];
	const L = layout ?? c.layout;
	const out: string[] = [];
	const frame: Box = {x: 0, y: 0, w: c.W, h: c.H};
	const pieces = setPieces(L).map((p) => ({name: p.name, r: rectToScreen(c, p.r)}));
	const heads = headsOnScreen({...c, layout: L});
	for (const k of cam.push > 1 ? [1, cam.push] : [1])
		for (const [who, h0] of Object.entries(heads)) {
			const head = pushBox(cam, h0!, k);
			const zone = clearZone(head);
			for (const p of pieces) {
				const r = pushBox(cam, p.r, k);
				if (!hit(frame, r)) continue;
				const d = gap(head, r) / head.w;
				if (hit(zone, r) && d < 0.995) out.push(`opsroom/${format}/${cam.id}: the ${p.name} is ${d.toFixed(2)} head widths from ${who}'s face${k > 1 ? ' (pushed in)' : ''} (CV4c keeps one)`);
			}
		}
	return out;
};

/** The ON AIR sign on the wall (stage units; layout/stage.ts onAirRect's proportions). */
const onAirRect = (layout: Layout): Box | null => {
	const a = layout.onAir;
	if (!a) return null;
	const w = a.h * (0.38 * 2 + 0.2 * 2 + 0.3 + 0.5 * 4.05);
	return {x: a.x - w / 2, y: a.y, w, h: a.h};
};

/** Screen y of the desk top (the console's back edge) at rest. */
export const deskTopY = (cam: CameraSpec): number => cam.ty + DESK_TOP * cam.S;
/** The console's slate lip (set.tsx Console: from 46 to 74 units under the desk top), screen px at rest. */
export const lipBand = (cam: CameraSpec): {y0: number; y1: number} => ({y0: cam.ty + (DESK_TOP + 46) * cam.S, y1: cam.ty + (DESK_TOP + 74) * cam.S});
/** L5 in a Short (C2 repair 2): the channel mark's centre line, on the lip (studio/ShortMark.tsx). */
export const shortMarkY = (cam: CameraSpec): number => {
	const l = lipBand(cam);
	return (l.y0 + l.y1) / 2;
};

/**
 * T2 (5), the set against the furniture slots, at rest and pushed in (furniture is never pushed):
 *  - landscape: the tallest lower third starts on the console (at or below the desk top), so it never covers a host
 *    above the desk or the board behind them;
 *  - vertical: the Short's lower third lies on the headline rail (the look's design), off the picture and the heads;
 *  - no furniture row covers the ON AIR sign.
 */
export const setProblems = (cam: CameraSpec, slots: CameraSlots, layout?: Layout): string[] => {
	const c = lookCam(cam);
	if (!c) return [];
	const L = layout ?? c.layout;
	const out: string[] = [];
	const where = camWhere(cam);
	const ks = cam.push > 1 ? [1, cam.push] : [1];
	const at = (k: number) => (k > 1 ? ', pushed in' : '');
	if (slots.lowerThird) {
		const env = lowerThirdEnvelope(cam.format, slots.lowerThird);
		const top = Math.min(...env.map((e) => e.box.y));
		const bottom = Math.max(...env.map((e) => e.box.y + e.box.h));
		for (const k of ks) {
			if (cam.format === 'landscape') {
				const desk = pushY(cam, deskTopY(cam), k);
				if (top < desk) out.push(`${where}: the lower third (top ${Math.round(top)}) starts above the desk top (${desk.toFixed(1)}${at(k)})`);
			} else if (L.rail) {
				const r0 = pushY(cam, c.ty + L.rail.y * c.S, k);
				const r1 = pushY(cam, c.ty + (L.rail.y + L.rail.h) * c.S, k);
				if (top < r0 || bottom > r1) out.push(`${where}: the lower third (y ${Math.round(top)}-${Math.round(bottom)}) leaves the headline rail (${r0.toFixed(1)}-${r1.toFixed(1)}${at(k)})`);
			}
		}
	}
	const sign = onAirRect(L);
	if (cam.dressing.onAir && sign) {
		const rows: Labeled[] = [...slotItems(cam.format, slots, 'lowerThird', true), ...slotItems(cam.format, slots, 'tagRow'), ...slotItems(cam.format, slots, 'captioned')];
		for (const k of ks) {
			const s = pushBox(cam, rectToScreen(c, sign), k);
			for (const t of rows) if (hit(t.box, s)) out.push(`${where}: the ${t.what} covers the ON AIR sign${k > 1 ? ' (pushed in)' : ''}`);
		}
	}
	return [...new Set(out)];
};

// --- CV4b: what stands behind Zoo's torso

/** Zoo's torso in stage units: the rig's shoulder width (246), from his chin down to the desk top. */
export const ZOO_TORSO = {x: -123, y: -739, w: 246, h: 194} as const;

const within = (x: number, y: number, b: Box): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/**
 * The palette token behind stage point (x, y) of a layout: Zoo's chair (`chair`, the look's silver; null: the set
 * behind the chair), the hero slot as its darkest token (ink), the bezel, rail and monitors (slate), the lit screen
 * (off-white sky over the background ground), else the studio wall. Echoes and the disc are the ground's tone, so
 * they count as the screen.
 */
export const backdropTokenAt = (layout: Layout, x: number, y: number, chair: string | null = C.silver): string => {
	const ch = layout.zooChair;
	if (chair !== null && within(x, y, {x: ch.x, y: ch.y, w: ch.w, h: DESK_TOP + 4 - ch.y})) return chair;
	const s = layout.slot;
	if (within(x, y, {x: s.x, y: s.y, w: HERO.w * s.k, h: HERO.h * s.k})) return C.ink;
	for (const m of layout.monitors) if (within(x, y, m)) return C.slate;
	const b = layout.board;
	const lit = {x: b.x + BEZEL, y: b.y + BEZEL, w: b.w - 2 * BEZEL, h: b.h - 2 * BEZEL};
	if (!within(x, y, b)) return C.wall;
	if (!within(x, y, lit)) return C.slate;
	if (layout.rail && y >= layout.rail.y && y <= layout.rail.y + layout.rail.h) return C.slate;
	const horizon = layout.rail && y < layout.rail.y ? layout.pictureHorizon : layout.horizon;
	return y < horizon ? C.offWhite : C.bg;
};

/**
 * CV4b on a 9 x 5 grid over Zoo's torso box. [] = clean. Two passes, because Zoo's chair covers the whole box:
 *  - what stands right behind him (the chair, so this pass checks the chair's token);
 *  - the set behind the chair over the same box (wall, board, monitors, hero slot), so a dark board, monitor or
 *    story picture moved behind Zoo is caught although the chair hides it at rest.
 * The set does not change with the topic (the story picture's slot counts as ink for every topic).
 */
export const torsoProblems = (cam: CameraSpec, topic: TopicId, o: {layout?: Layout; chair?: string} = {}): string[] => {
	const c = lookCam(cam);
	if (!c || !cam.cast.includes('zoo')) return [];
	const L = o.layout ?? c.layout;
	const pass = (chair: string | null): Map<string, number> => {
		const found = new Map<string, number>();
		for (let i = 0; i <= 8; i++)
			for (let j = 0; j <= 4; j++) {
				const tk = backdropTokenAt(L, ZOO_TORSO.x + (ZOO_TORSO.w * i) / 8, ZOO_TORSO.y + (ZOO_TORSO.h * j) / 4, chair);
				if (tokenLightness(tk) < 60) found.set(tk, (found.get(tk) ?? 0) + 1);
			}
		return found;
	};
	const where = `opsroom/${cam.format}/${cam.id}/${topic}`;
	return [
		...[...pass(o.chair ?? C.silver)].map(([tk, count]) => `${where}: Zoo's torso stands in front of ${tk} (L* ${tokenLightness(tk).toFixed(1)}) at ${count} of 45 points (CV4b keeps L* >= 60)`),
		...[...pass(null)].map(([tk, count]) => `${where}: the set behind Zoo's chair is ${tk} (L* ${tokenLightness(tk).toFixed(1)}) at ${count} of 45 torso points (CV4b keeps L* >= 60)`),
	];
};

/** The hosts' name plates on the console front in this camera (screen px; set.tsx Console draws them). */
export const plateBoxes = (cam: CameraSpec): Box[] => {
	const c = lookCam(cam);
	if (!c || !c.layout.console.plates) return [];
	const out: Box[] = [];
	if (cam.cast.includes('zoo')) out.push(rectToScreen(c, {x: -PLATE.zoo / 2, y: PLATE.y, w: PLATE.zoo, h: PLATE.h}));
	if (cam.cast.includes('badger')) out.push(rectToScreen(c, {x: c.layout.badgerX - PLATE.badger / 2, y: PLATE.y, w: PLATE.badger, h: PLATE.h}));
	return out;
};

export const opsroomSpec: StudioSpec = {
	id: 'opsroom',
	topics: TOPIC_IDS,
	badgerGround: BADGER_GROUND,
	furnitureTone: 'onDark',
	cameras: (format) => {
		const out: CameraSpec[] = [];
		for (const intent of shotNames(format)) {
			const cam = opsCamera(format, intent);
			if (!out.some((o) => o.intent === cam.intent && o.id === cam.id)) out.push(cam);
		}
		// C2: the Zoo single a Short's headline takes (no intent routes there without the scene)
		if (format === 'vertical') out.push(opsCamera(format, 'two', {seg: 'headline', topic: 'neutral', hasCard: false}));
		return out;
	},
	camera: (format, intent, ctx) => opsCamera(format, intent, ctx),
	boxes: opsBoxes,
	slots: slotsOf,
	captionBand: (format) => CAPTION_LANE[format],
	signBoxes: (_format, cam) => plateBoxes(cam),
	// left end of the bottom strap (the lower thirds hang from the tag home on the right, under Zoo)
	channelBug: (format) => (format === 'landscape' ? {x: 96, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h} : null),
	problems: (format, cam, topic) => opsProblems(format, cam, topic),
};

/** problems() against another layout (tests plant defects in the set). */
export const problemsWith = (cam: CameraSpec, layout: Layout): string[] => opsProblems(cam.format, cam, 'neutral', layout);
