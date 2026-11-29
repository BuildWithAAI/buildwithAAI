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
import type {Format} from '../../../types';

export type Rect = {x: number; y: number; w: number; h: number};
export type Camera = {S: number; tx: number; ty: number};

export const DESK_TOP = -545;
export const DESK_SLAB = 34;
/** Badger's ground point: the desk top meets him at his chest (as in the show's stage). */
export const BADGER_Y = DESK_TOP + 205;

/** Head boxes and eye lines (stage units, relative to each ground point), copied from src/show/layout/stage.ts. */
export const ZOO_HEAD: Rect = {x: -88, y: -901, w: 158, h: 162};
export const BADGER_HEAD: Rect = {x: -98, y: -447, w: 188, h: 127};
export const ZOO_EYES_Y = -816.5;
export const BADGER_EYES_Y = -382.1;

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
		desk: {x0: -1300, x1: 1700, joints: [-192, 168, 528]},
		signs: null,
		onAir: null,
	},
};

/** A camera that puts stage point (x, y) at screen point (sx, sy). */
export const camAt = (S: number, stage: {x: number; y: number}, screen: {x: number; y: number}): Camera => ({S, tx: screen.x - stage.x * S, ty: screen.y - stage.y * S});

export type Cast = 'zoo' | 'badger';
export type ShotName = 'two' | 'zoo' | 'point' | 'badger' | 'short' | 'shortZoo' | 'shortBadger';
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
 *   vertical   short        both anchors: the hero on top, the headline under it, captions over the desk
 *              shortZoo     Zoo's single: a larger hero, the tag row under it
 *              shortBadger  Badger's single, the same
 * A single's camera is a separate angle, as in the show: the other anchor and his chair are not drawn.
 * Every landscape shot keeps the desk slab above y 732, so the lower third (top 738-767) never crosses the desk edge.
 */
export const SHOTS: Record<ShotName, Shot> = {
	two: {format: 'landscape', camera: camAt(TWO_S, {x: AXIS, y: ZOO_EYES_Y}, {x: 960, y: 396}), cast: ['zoo', 'badger'], dressing: true, strap: 'full'},
	zoo: {format: 'landscape', camera: camAt(1.4, {x: 0, y: ZOO_EYES_Y}, {x: 430, y: 305}), cast: ['zoo'], dressing: false, strap: 'full'},
	point: {format: 'landscape', camera: camAt(1.4, {x: 0, y: ZOO_EYES_Y}, {x: 258, y: 305}), cast: ['zoo'], dressing: false, strap: 'full'},
	badger: {format: 'landscape', camera: camAt(1.4, {x: L.badgerX, y: BADGER_Y + BADGER_EYES_Y}, {x: 1360, y: 436}), cast: ['badger'], dressing: false, strap: 'full'},
	short: {format: 'vertical', camera: camAt(1.1, {x: V.badgerX / 2 - 22, y: DESK_TOP}, {x: 540, y: 1296}), cast: ['zoo', 'badger'], dressing: false, strap: 'full', hero: {x: 648, y: 410, scale: 0.78}},
	shortZoo: {format: 'vertical', camera: camAt(1.4, {x: -9, y: DESK_TOP}, {x: 540, y: 1296}), cast: ['zoo'], dressing: false, strap: 'tags', hero: {x: 742, y: 476, scale: 0.94}},
	shortBadger: {format: 'vertical', camera: camAt(1.5, {x: V.badgerX - 4, y: DESK_TOP}, {x: 540, y: 1296}), cast: ['badger'], dressing: false, strap: 'tags', hero: {x: 750, y: 540, scale: 0.94}},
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
