/**
 * "The network desk": the studio in STAGE UNITS and its shot table (pure data).
 *
 * Stage units are the characters' world units, as in src/show/layout/stage.ts: Zoo's ground point is (0, 0), y grows
 * downward, Zoo is 900 units tall, and one camera transform (scale S, offset tx, ty) maps the whole stage to the
 * screen, so Zoo and Badger always share one scale. Zoo stands behind the desk as in the show (desk top at his lower
 * chest); Badger sits on his own taller seat, raised so the desk top meets his chest.
 *
 * The STORY WALL is the video wall behind the desk: flat panels in one slate frame. Landscape (the Short shows the
 * same picture as one tall panel, edge to edge: the hero on top, the anchors in front of its ground):
 *
 *        Zoo's panel   |        STORY PANEL        |   Badger's panel        (the wall runs on past both ends)
 *
 * The two anchors flank the story panel, so the picture that changes with the news sits in the middle of the two-shot
 * and is in frame in every single (right of Zoo, left of Badger). The story picture is ONE construction (backdrops/):
 * off-white sky, one horizon, a light ground band, a hero motif standing on the horizon in the story panel, and a far
 * layer of flat light-grey silhouettes that runs on behind the anchors. Only the picture changes with the story; the
 * frame, the panels, the horizon, the palette and the level of detail stay fixed.
 *
 * Contrast rules built into the layout (ART_GUIDE CV4):
 *   CV4b  the wall picture behind Zoo is off-white with far shapes no darker than L* 84, and his chair is silver;
 *   CV4c  mullions, the wall frame and the hero stay more than one head width from each head (checks.ts); the far
 *         layer is low contrast (12 L* from the sky) and still keeps 0.4 of a head width from each head box;
 *   CV4a  Badger keeps the darker chair back behind his white head; hero motifs stand on flat contact shadows.
 */
import type {Format} from '../../types.ts';
import {BADGER_EYES, BADGER_HEAD, ZOO_EYES, ZOO_HEAD} from '../../layout/stage.ts';

export type Rect = {x: number; y: number; w: number; h: number};
export type Camera = {S: number; tx: number; ty: number};

export const DESK_TOP = -545;
export const DESK_SLAB = 34;
/** Badger's ground point: the desk top meets him at his chest (as in the show's stage). */
export const BADGER_Y = DESK_TOP + 205;

/** Head boxes and eye lines (stage units, relative to each ground point): the show's own (layout/stage.ts). */
export {BADGER_HEAD, ZOO_HEAD};
export const ZOO_EYES_Y = ZOO_EYES.y;
export const BADGER_EYES_Y = BADGER_EYES.y;

/** Half width of a mullion (the slate bar between two panels). */
export const MULLION = 7;
/** The far layer keeps this share of a head width away from each head box (its own, stricter rule; checks.ts). */
export const FAR_CLEAR = 0.4;

export type Cell = {
	/** Left edge and width of the cell the hero motif is drawn in (stage units). */
	x: number;
	w: number;
	/** The line the hero stands on. */
	horizon: number;
	/** Uniform scale of the hero drawing. */
	k: number;
};

/** A free strip beside an anchor where far-layer shapes may stand: centre x and usable width. */
export type Column = {cx: number; w: number};
/** A panel beside the story panel: its inner edges, the two free columns and the bottom of its free top band. */
export type SidePanel = {x0: number; x1: number; left: Column; right: Column; band: number};

export type StudioSpec = {
	badgerX: number;
	/** Picture area of the wall (inside the frame). Its bottom is hidden by the desk. */
	wall: Rect;
	frame: number; // thickness of the wall's outer frame
	/** x of each mullion centre. */
	mullions: number[];
	/** Landscape: the story panel's inner edges and the panels beside it (Zoo's, Badger's). */
	story: {x0: number; x1: number} | null;
	sides: SidePanel[];
	zooChair: Rect & {r: number};
	badgerChair: Rect & {r: number};
	desk: {x0: number; x1: number; joints: number[]};
	/** Desk-front signs of the two-shot (landscape): the channel-name plaque and the two name supers. */
	signs: {y: number; plaque: {x: number; h: number}; names: {zoo: number; badger: number; h: number}} | null;
	/** The ON AIR sign on the wall frame: centre x, top y, height. */
	onAir: {x: number; y: number; h: number} | null;
	/** Vertical (C2 repair): where each mullion ends (stage y); null or absent: at the wall's bottom. */
	mullionEnds?: ReadonlyArray<number | null>;
	/** Vertical (C2 repair): the light rail over the wall: its stage y and the lamps' stage x. */
	lamps?: {y: number; xs: number[]};
};

const WALL_TOP = -1062;
/** The horizon of the landscape picture: 55 units of ground band show above the desk top. */
const HORIZON = -600;
/** Centre axis of the story panel (and of the two-shot). */
export const AXIS = 585;
const M1 = 240;
const M2 = 2 * AXIS - M1; // 930
const SIDE = 580; // width of a side panel, mullion centre to mullion centre
const BADGER_X = 1225;
/** Half width of Badger's chair: 356 wide (the show's is 300), so its straight shadow band starts well right of his dark ear tip. */
const CHAIR = 178;

const zooExcl = ZOO_HEAD.w * FAR_CLEAR;
/** Scale of the two-shot and the stage x of its left and right frame edges (the story panel is centred in it). */
const TWO_S = 1.1;
const TWO_LEFT = AXIS - 960 / TWO_S;
const TWO_RIGHT = AXIS + 960 / TWO_S;
/** Right limit of Zoo's left column: clear of his head and 12 units clear of his chair (its left edge is x -175). */
const ZOO_LEFT_LIMIT = Math.min(ZOO_HEAD.x - zooExcl - 8, -175 - 12);

export const STUDIO: Record<Format, StudioSpec> = {
	landscape: {
		badgerX: BADGER_X,
		wall: {x: M1 - 3 * SIDE, y: WALL_TOP, w: M2 - M1 + 6 * SIDE, h: 560},
		frame: 30,
		mullions: [M1 - 2 * SIDE, M1 - SIDE, M1, M2, M2 + SIDE, M2 + 2 * SIDE],
		story: {x0: M1 + MULLION, x1: M2 - MULLION},
		sides: [
			// Zoo's panel: columns left and right of his head (0.4 of a head width clear), the band above it. The left
			// column is the part the two-shot shows (the panel runs on past the frame's left edge), 12 units clear of
			// his chair.
			{
				x0: M1 - SIDE + MULLION,
				x1: M1 - MULLION,
				left: {cx: (TWO_LEFT + 6 + ZOO_LEFT_LIMIT) / 2, w: ZOO_LEFT_LIMIT - (TWO_LEFT + 6)},
				right: {cx: (ZOO_HEAD.x + ZOO_HEAD.w + zooExcl + M1 - MULLION) / 2, w: M1 - MULLION - (ZOO_HEAD.x + ZOO_HEAD.w + zooExcl) - 16},
				band: ZOO_HEAD.y - zooExcl - 4,
			},
			// Badger's panel: columns left and right of his chair, the band above the chair. The right column is the
			// narrow strip the two-shot shows between the chair and the frame's right edge.
			{
				x0: M2 + MULLION,
				x1: M2 + SIDE - MULLION,
				left: {cx: (M2 + MULLION + BADGER_X - CHAIR) / 2, w: BADGER_X - CHAIR - (M2 + MULLION) - 16},
				right: {cx: (BADGER_X + CHAIR + 6 + TWO_RIGHT - 6) / 2, w: TWO_RIGHT - 6 - (BADGER_X + CHAIR + 6)},
				band: -908,
			},
		],
		zooChair: {x: -175, y: -770, w: 350, h: 260, r: 48},
		badgerChair: {x: BADGER_X - CHAIR, y: -900, w: 2 * CHAIR, h: 390, r: 70},
		desk: {x0: -1900, x1: 3100, joints: [M1 - 2 * SIDE, M1 - SIDE, M1, M2, M2 + SIDE, M2 + 2 * SIDE]},
		signs: {y: DESK_TOP + DESK_SLAB + 33, plaque: {x: AXIS, h: 76}, names: {zoo: -9, badger: BADGER_X - 4, h: 58}},
		onAir: {x: AXIS, y: WALL_TOP - 68, h: 62},
	},
	vertical: {
		badgerX: 380,
		// one tall picture, edge to edge and up past the top of the frame (at S 1.1 an anchor's clear zone reaches the
		// frame's right edge, so no side bar fits); the hero's cell follows the camera (heroCell)
		wall: {x: -900, y: -1900, w: 2200, h: 1400},
		frame: 30,
		mullions: [],
		story: null,
		sides: [],
		zooChair: {x: -175, y: -770, w: 350, h: 260, r: 48},
		badgerChair: {x: 380 - CHAIR, y: -900, w: 2 * CHAIR, h: 390, r: 70},
		// C2 repair 2: the front's joints outside the caption lane in every Short camera (were -192, 168, 528: a joint ran
		// down from under the caption box)
		desk: {x0: -1300, x1: 1700, joints: [-560, 660]},
		signs: null,
		// C2: the two-shot's ON AIR sign, on the wall left of the picture, above Zoo's clear zone (screen x 72-288, y 470)
		onAir: {x: (180 - 174) / 1.3, y: (470 - (1300 - DESK_TOP * 1.3)) / 1.3, h: 48},
	},
};

/** A camera that puts stage point (x, y) at screen point (sx, sy). */
export const camAt = (S: number, stage: {x: number; y: number}, screen: {x: number; y: number}): Camera => ({S, tx: screen.x - stage.x * S, ty: screen.y - stage.y * S});

export type Cast = 'zoo' | 'badger';
export type ShotName = 'two' | 'zoo' | 'point' | 'badger' | 'short' | 'shortZoo' | 'shortBadger' | 'board';
export type Shot = {
	format: Format;
	camera: Camera;
	cast: Cast[];
	/** Two-shot dressing: the ON AIR sign and the light rail (a single would crop them). */
	dressing: boolean;
	/** The lower third of this shot: 'full' (tabs, headline, source), 'tags' (the tab row only), or none. */
	strap: 'full' | 'tags' | null;
	/** Vertical: where the hero stands on screen (centre x, horizon y) and its on-screen scale (k x S). */
	hero?: {x: number; y: number; scale: number};
	/**
	 * Vertical (C2 repair), screen px: the newsroom's windows and lamps in every Short camera (board A): the mullions
	 * (centre x; y1 where one stops above a face's clear zone), the ON AIR sign (centre x, top y, height) and the lamps
	 * of the light rail over the top edge.
	 */
	wallV?: {mullions: Array<{x: number; y1?: number}>; onAir: {x: number; y: number; h: number}; lamps: number[]};
};

const L = STUDIO.landscape;
const V = STUDIO.vertical;

/**
 * The shot table of this look. Outlines are 3.5 x S px on screen: S 1.1-1.5 gives 3.9-5.3 px (SL5).
 *
 *   landscape  two     both anchors, the story panel between them, the wall frame, light rail and ON AIR sign on top;
 *                      three panels fill the width exactly (the outer mullions are off screen)
 *              zoo     Zoo's single: Zoo on the left third, the story panel large on the right
 *              point   Zoo further left, pointing at a story board that takes over the story panel
 *              badger  Badger's reaction single: Badger on the right third, the story panel on the left
 *              (the outro uses `two` with the end-screen cards over the story panel; a full-frame graphic has no set)
 *   vertical   short        both anchors at the desk (desk top y 1300, the front from y 1344), Zoo on the left; the
 *                           hero right of Zoo's clear zone, above Badger's, under the kicker's place
 *              shortZoo     Zoo's single, larger: the headline plate across the top, the hero beside him on the right
 *              shortBadger  Badger's single, left; the hero above and right of him
 *              board        no hosts: the wall as one large picture over the empty desk; every card of a Short sits
 *                           over it (C2: one full-card treatment), after the picture is held (D20)
 * A single's camera is a separate angle, as in the show: the other anchor and his chair are not drawn.
 * Every landscape shot keeps the desk slab above y 732, so the lower third (top 738-767) never crosses the desk edge.
 * Every vertical shot ends the desk slab by y 1346 (studio/vertical.ts V_DESK_LINE), over the caption lane.
 */
export const SHOTS: Record<ShotName, Shot> = {
	two: {format: 'landscape', camera: camAt(TWO_S, {x: AXIS, y: ZOO_EYES_Y}, {x: 960, y: 396}), cast: ['zoo', 'badger'], dressing: true, strap: 'full'},
	zoo: {format: 'landscape', camera: camAt(1.4, {x: 0, y: ZOO_EYES_Y}, {x: 430, y: 305}), cast: ['zoo'], dressing: false, strap: 'full'},
	point: {format: 'landscape', camera: camAt(1.4, {x: 0, y: ZOO_EYES_Y}, {x: 258, y: 305}), cast: ['zoo'], dressing: false, strap: 'full'},
	badger: {format: 'landscape', camera: camAt(1.4, {x: L.badgerX, y: BADGER_Y + BADGER_EYES_Y}, {x: 1360, y: 436}), cast: ['badger'], dressing: false, strap: 'full'},
	// round C2: the Shorts redesign (spec.ts SLOT_CHANGES); stage (0, DESK_TOP) is Zoo's desk point
	// C2 repair 2: the hosts 1.4x the round-3 size (Zoo's head 232 px; was S 1.3, 205 px), desk top 1296 (slab ends 1346)
	short: {
		format: 'vertical',
		camera: camAt(1.47, {x: 0, y: DESK_TOP}, {x: 200, y: 1296}),
		cast: ['zoo', 'badger'],
		dressing: true,
		strap: null,
		// the picture in the one corner both clear zones leave: right of Zoo's (x 535), above Badger's (y 664)
		hero: {x: 782, y: 650, scale: 0.86},
		// one mullion at the right edge, stopping above Badger's clear zone; ON AIR over Zoo's zone (it starts at y 541)
		wallV: {mullions: [{x: 1040, y1: 640}], onAir: {x: 180, y: 470, h: 48}, lamps: [150, 400, 700, 950]},
	},
	// C2 repair 2: Zoo's single at S 1.55 (head 245 px; was 1.45), desk top 1293 (slab ends 1346): his clear zone starts at y 496, under the plate (ends 494)
	shortZoo: {
		format: 'vertical',
		camera: camAt(1.55, {x: 0, y: DESK_TOP}, {x: 200, y: 1293}),
		cast: ['zoo'],
		dressing: false,
		strap: 'full',
		hero: {x: 795, y: 1080, scale: 0.84},
		// the right-hand mullion; ON AIR at the right between the plate (ends 494) and the picture, clear of Zoo's zone
		wallV: {mullions: [{x: 1040}], onAir: {x: 880, y: 512, h: 44}, lamps: [150, 400, 700, 950]},
	},
	// C2 repair: Badger in the middle (head centre x 540), the picture above him (round C2 had him left, x 207, with
	// the picture top right and the right half of the frame empty)
	shortBadger: {
		format: 'vertical',
		camera: camAt(1.5, {x: V.badgerX, y: DESK_TOP}, {x: 546, y: 1295}),
		cast: ['badger'],
		dressing: false,
		strap: 'tags',
		hero: {x: 610, y: 612, scale: 0.86},
		// both mullions outside his clear zone (x 117-963); ON AIR top left, beside the picture
		wallV: {mullions: [{x: 60}, {x: 1020}], onAir: {x: 190, y: 316, h: 44}, lamps: [150, 400, 700, 950]},
	},
	board: {
		format: 'vertical',
		camera: camAt(1.3, {x: 0, y: DESK_TOP}, {x: 174, y: 1300}),
		cast: [],
		dressing: false,
		strap: null,
		hero: {x: 540, y: 1010, scale: 1.45},
		// two mullions frame the picture; ON AIR under a card's source line, over the wall's ground (x 750-917)
		wallV: {mullions: [{x: 80}, {x: 1000}], onAir: {x: 833, y: 1196, h: 48}, lamps: [150, 400, 700, 950]},
	},
};

/** Width of a hero drawing's cell in its own units (heroes are drawn in x 0-590, y 0 = the horizon). */
export const CELL_W = 590;

/** The hero's cell in a shot: the story panel in landscape; in a Short it follows the camera. */
export const heroCell = (shot: Shot): Cell => {
	if (shot.format === 'landscape' || !shot.hero) {
		const k = 1.05;
		return {x: AXIS - (CELL_W * k) / 2, w: CELL_W * k, horizon: HORIZON, k};
	}
	const {S, tx, ty} = shot.camera;
	const k = shot.hero.scale / S;
	const w = CELL_W * k;
	return {x: (shot.hero.x - tx) / S - w / 2, w, horizon: (shot.hero.y - ty) / S, k};
};

export const toScreen = (c: Camera, p: {x: number; y: number}) => ({x: c.tx + p.x * c.S, y: c.ty + p.y * c.S});
export const rectToScreen = (c: Camera, r: Rect): Rect => ({x: c.tx + r.x * c.S, y: c.ty + r.y * c.S, w: r.w * c.S, h: r.h * c.S});

/** The light rail's screen y in a Short (its lamps hang to about y 130, clear of the header strip at 204). */
const V_RAIL_Y = 36;

/**
 * The studio as one camera sees it: the landscape studio as is; a Short's wall with that camera's mullions, ON AIR sign
 * and lamps (Shot.wallV), converted from screen px to stage units.
 */
export const studioOf = (format: Format, shot: ShotName): StudioSpec => {
	const base = STUDIO[format];
	const v = SHOTS[shot].wallV;
	if (format === 'landscape' || !v) return base;
	const {S, tx, ty} = SHOTS[shot].camera;
	const sx = (x: number) => (x - tx) / S;
	const sy = (y: number) => (y - ty) / S;
	return {
		...base,
		mullions: v.mullions.map((m) => sx(m.x)),
		mullionEnds: v.mullions.map((m) => (m.y1 === undefined ? null : sy(m.y1))),
		onAir: {x: sx(v.onAir.x), y: sy(v.onAir.y), h: v.onAir.h / S},
		lamps: {y: sy(V_RAIL_Y), xs: v.lamps.map(sx)},
	};
};
