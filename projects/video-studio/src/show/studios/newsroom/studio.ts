/**
 * "The network desk", round D (owner decision 2026-11-29): the studio in STAGE UNITS and its shot table (pure data).
 * The owner's words: "I want color, I want a newscaster room like how News stations have. I want a desk with a
 * broadcasting background. I want badger sitting right next to me." Design A of round D ("classic anchor desk",
 * judged the winner by all three judges), built into the engine with the judges' fixes.
 *
 * Stage units are the characters' world units, as in src/show/layout/stage.ts: Zoo's ground point is (0, 0), y grows
 * downward, Zoo is 900 units tall, and one camera transform (scale S, offset tx, ty) maps the whole stage to the
 * screen, so Zoo and Badger always share one scale. Zoo and Badger sit side by side at ONE curved anchor desk: Badger's
 * ground point is (345, -340), so his head is about 160 units right of Zoo's and his eyes about 90 units lower.
 *
 * The room, back to front (landscape):
 *
 *   FAR      the video wall: an invented city at dusk in flat bands (indigo, violet, lilac, a peach glow low behind
 *            the heads), a paler far row and a darker near row of buildings with amber windows. The buildings fall to
 *            a "valley" behind the pair, so nothing with an outline stands near a face (skyline.ts, checks.ts).
 *   MIDDLE   the lighting truss under a dark ceiling, lamps with amber lenses, the ON AIR sign centred above the pair,
 *            and TWO story screens on rods, one each side of the pair (they show the same story picture, so every
 *            camera that shows a host also shows the story).
 *   NEAR     the host's chair (cobalt shell, a light ice cushion behind his dark jacket, CV4b), the dog's taller seat
 *            (cobalt shell, a dark plum cushion behind his white head, CV4a), and the curved desk (indigo top, amber
 *            lip, cobalt front with a backlit strip, a plum kick band).
 *
 * Singles: the dog sits right next to the host, so a single that showed one of them in the middle of the frame would
 * cut the other in half. The host single puts Zoo at the right with the dog just out of frame (the card and the left
 * story screen on his left); the dog single puts Badger at the left with Zoo just out of frame (the card and the
 * right story screen on his right). No sliver of the other host is ever in frame (studio-newsroom.test.ts).
 */
import type {Format} from '../../types.ts';
import {BADGER_EYES, BADGER_HEAD, ZOO_EYES, ZOO_HEAD} from '../../layout/stage.ts';

export type Rect = {x: number; y: number; w: number; h: number};
export type Camera = {S: number; tx: number; ty: number};

export const DESK_TOP = -545;
/** The desk top's depth at its ends; the front edge sags DESK_SAG lower at the centre line (a curved desk). */
export const DESK_SLAB = 34;
export const DESK_SAG = 16;
/** The lowest point of the desk top's front edge (the centre line): what the lower third and the caption lane clear. */
export const DESK_LIP = DESK_TOP + DESK_SLAB + DESK_SAG;
/** Badger's ground point: the desk top meets him at his chest (as in the show's stage). */
export const BADGER_Y = DESK_TOP + 205;
/** Round D: Badger's seat right next to Zoo's (was 1225 in landscape, beyond the story panel). */
export const BADGER_X = 345;

/** Head boxes and eye lines (stage units, relative to each ground point): the show's own (layout/stage.ts). */
export {BADGER_HEAD, ZOO_HEAD};
export const ZOO_EYES_Y = ZOO_EYES.y;
export const BADGER_EYES_Y = BADGER_EYES.y;

/** The pair's centre line (half way between Zoo's head and Badger's) and the desk's. */
export const AXIS = 170;
/** Half the curved desk's span: its front edge sags DESK_SAG at AXIS and DESK_SAG * (1 - u^2) at u = (x - AXIS) / DESK_HALF. */
export const DESK_HALF = 1300;
/** The desk's front edge (the lip): stage y at stage x, lowest at the pair's centre line. */
export const lipY = (x: number): number => {
	const u = (x - AXIS) / DESK_HALF;
	return DESK_TOP + DESK_SLAB + DESK_SAG * (1 - u * u);
};
/** The backlit strip just under the lip (stage units below the lip): an outer lilac step and an ice core. */
export const STRIP = {dy: 10, h: 20} as const;
/**
 * The flat ice reflection along the desk top's back edge (stage units below DESK_TOP). In a Short it ends higher, so at
 * least 4 px of indigo separate it from the channel mark's cap line (review:standards r1: the cap line merged into it).
 */
export const TOP_SHINE: Record<Format, {dy: number; h: number}> = {landscape: {dy: 6, h: 6}, vertical: {dy: 2, h: 3}};
/**
 * Round D repair (review:art r1, "the desk front carries no show name"): the landscape desk plate, screen px: the
 * invented emblem and the channel name on an indigo plate on the desk front, right of the caption lane and above the
 * review badge, the same place on every desk camera (the bottom-strap chip stays for full-frame cards only).
 */
export const DESK_PLATE = {x: 1476, y: 790, w: 348, h: 72} as const;
/** Half width of a video-wall seam (a thin near-black bar between two wall tiles). */
export const MULLION = 2;
/** The skyline keeps this share of a head width away from each head box (checks.ts; what a chair hides does not count). */
export const FAR_CLEAR = 0.4;
/** The story screens' bezel (stage units). */
export const BEZEL = 14;

export type Cell = {
	/** Left edge and width of the cell the hero motif is drawn in (stage units). */
	x: number;
	w: number;
	/** The line the hero stands on. */
	horizon: number;
	/** Uniform scale of the hero drawing. */
	k: number;
};

export type Chair = Rect & {r: number};

export type StudioSpec = {
	badgerX: number;
	/** The video wall's picture area (the skyline), stage units. Its bottom is hidden by the desk. */
	wall: Rect;
	/** x of each wall seam (none may stand in a face's clear zone, checks.ts). */
	mullions: number[];
	/** The story screens (picture area inside the bezel), stage units. */
	monitors: Rect[];
	zooChair: Chair;
	badgerChair: Chair;
	/** The curved desk: its ends (stage x). */
	desk: {x0: number; x1: number};
	/** The ON AIR sign: centre x, top y, height (stage); null: not in this camera. */
	onAir: {x: number; y: number; h: number} | null;
	/** The lighting truss: the stage y of its lower rail and the lamps' stage x. */
	lamps: {y: number; xs: number[]};
	/** Desk signs: none since round D (the channel mark is the bottom-strap chip in landscape, the desk mark in a Short). */
	signs: null;
};

const CHAIRS = {
	zoo: {x: -170, y: -770, w: 340, h: DESK_TOP + 4 - -770, r: 48},
	// 60 units taller than Zoo's: its plum cushion stands behind Badger's white head (CV4a), which is lower than Zoo's
	badger: {x: BADGER_X - 120, y: -830, w: 240, h: DESK_TOP + 4 - -830, r: 48},
} as const;

/** The two landscape story screens, mirrored about the pair's centre line, each clear of the nearer head's zone. */
const MONITOR_W = 300;
const MONITOR_H = 230;
const MONITOR_Y = -905;
const M_RIGHT = 640;

export const STUDIO: Record<Format, StudioSpec> = {
	landscape: {
		badgerX: BADGER_X,
		wall: {x: -1300, y: -1150, w: 2940, h: 640},
		mullions: [],
		monitors: [
			{x: 2 * AXIS - M_RIGHT - MONITOR_W, y: MONITOR_Y, w: MONITOR_W, h: MONITOR_H},
			{x: M_RIGHT, y: MONITOR_Y, w: MONITOR_W, h: MONITOR_H},
		],
		zooChair: CHAIRS.zoo,
		badgerChair: CHAIRS.badger,
		desk: {x0: AXIS - DESK_HALF, x1: AXIS + DESK_HALF},
		onAir: {x: AXIS, y: -1138, h: 50},
		lamps: {y: -1170, xs: [-1060, -830, -150, 490, 1170, 1400]},
		signs: null,
	},
	vertical: {
		badgerX: BADGER_X,
		// one tall wall up past the top of every Short frame; each camera adds its own screen, sign and lamps (studioOf)
		wall: {x: -1300, y: -2400, w: 2940, h: 1890},
		mullions: [],
		monitors: [],
		zooChair: CHAIRS.zoo,
		badgerChair: CHAIRS.badger,
		desk: {x0: AXIS - DESK_HALF, x1: AXIS + DESK_HALF},
		onAir: null,
		lamps: {y: -2400, xs: []},
		signs: null,
	},
};

/** A camera that puts stage point (x, y) at screen point (sx, sy). */
export const camAt = (S: number, stage: {x: number; y: number}, screen: {x: number; y: number}): Camera => ({S, tx: screen.x - stage.x * S, ty: screen.y - stage.y * S});

export type Cast = 'zoo' | 'badger';
export type ShotName = 'two' | 'zoo' | 'badger' | 'short' | 'shortZoo' | 'shortBadger' | 'board';
export type Shot = {
	format: Format;
	camera: Camera;
	cast: Cast[];
	/** Two-shot dressing: the ON AIR sign. */
	dressing: boolean;
	/** The lower third of this shot: 'full' (tabs, headline, source), 'tags' (the tab row only), or none. */
	strap: 'full' | 'tags' | null;
	/**
	 * Vertical, screen px: this camera's story screen(s), its ON AIR sign (two-shot only) and the lamps of the truss
	 * along the frame's top (y V_RAIL_Y). Landscape cameras see the one landscape room (STUDIO.landscape).
	 */
	wallV?: {monitors: Rect[]; onAir: {x: number; y: number; h: number} | null; lamps: number[]};
};

/** The vertical truss's lower rail (screen y): its lamps hang to about y 120, clear of the header strip at 204. */
export const V_RAIL_Y = 60;
const V_LAMPS = [150, 400, 680, 930];

/**
 * The shot table. Outlines are 3.5 x S px on screen: S 1.0-1.5 gives 3.5-5.25 px (SL5).
 *
 *   landscape  two          both anchors at the desk (S 1.0, the pair's centre line at x 960), both story screens,
 *                           the truss, the lamps and the ON AIR sign
 *              zoo          Zoo's single: Zoo on the right (head x 1483-1704), the dog just out of frame (his seat
 *                           starts at x 1935); the left story screen and the card on Zoo's left
 *              badger       Badger's single: Badger on the left (head x 108-371), Zoo just out of frame (his chair ends
 *                           at x 0); the right story screen and the card on Badger's right
 *   vertical   short        both anchors (S 1.45, Zoo's shoulder 80 px in from the left edge); the story screen in the
 *                           corner both faces' clear zones leave (top right); the ON AIR sign top left
 *              shortZoo     Zoo's single for a headline: Zoo on the right under the headline plate, the dog out of
 *                           frame, the story screen on his left
 *              shortBadger  Badger's single: Badger on the left, Zoo out of frame, the story screen on his right
 *              board        no hosts: one large story screen over the empty desk; every card of a Short sits over it
 * Every landscape shot keeps the desk's front edge above the tag-row home (y 784). Every vertical shot ends the desk top
 * by y 1381 (studio/vertical.ts V_DESK_LINE); the caption lane starts 16 px under it, and the desk front fills the
 * frame below the lane with the backlit strip and the desk emblem.
 */
export const SHOTS: Record<ShotName, Shot> = {
	two: {format: 'landscape', camera: camAt(1.0, {x: AXIS, y: ZOO_EYES_Y}, {x: 960, y: 393.5}), cast: ['zoo', 'badger'], dressing: true, strap: 'full'},
	zoo: {format: 'landscape', camera: {S: 1.4, tx: 1606, ty: 1434}, cast: ['zoo'], dressing: false, strap: 'full'},
	badger: {format: 'landscape', camera: {S: 1.4, tx: -238, ty: 1434}, cast: ['badger'], dressing: false, strap: 'full'},
	short: {
		format: 'vertical',
		camera: {S: 1.45, tx: 293.5, ty: 2098},
		cast: ['zoo', 'badger'],
		dressing: true,
		strap: null,
		wallV: {monitors: [{x: 650, y: 400, w: 370, h: 250}], onAir: {x: 160, y: 440, h: 48}, lamps: V_LAMPS},
	},
	shortZoo: {
		format: 'vertical',
		camera: {S: 1.43, tx: 762, ty: 2011},
		cast: ['zoo'],
		dressing: false,
		strap: 'full',
		wallV: {monitors: [{x: 64, y: 560, w: 316, h: 380}], onAir: null, lamps: V_LAMPS},
	},
	shortBadger: {
		format: 'vertical',
		camera: {S: 1.5, tx: -255, ty: 2123.5},
		cast: ['badger'],
		dressing: false,
		strap: 'tags',
		wallV: {monitors: [{x: 704, y: 380, w: 316, h: 470}], onAir: null, lamps: V_LAMPS},
	},
	board: {
		format: 'vertical',
		camera: {S: 1.3, tx: 319, ty: 2024.5},
		cast: [],
		dressing: false,
		strap: null,
		wallV: {monitors: [{x: 64, y: 312, w: 952, h: 850}], onAir: null, lamps: V_LAMPS},
	},
};

/** Width of a hero drawing's cell in its own units (heroes are drawn in x 0-590, y 0 = the horizon). */
export const CELL_W = 590;
/** The hero box inside its cell (cell units): checks.ts uses it; the drawings stay inside it. */
export const HERO_BOX = {x: 20, w: 550, top: 400, h: 410} as const;

/** The hero's cell inside one story screen: centred, standing on a horizon 16% above the screen's bottom. */
export const heroCellIn = (m: Rect): Cell => {
	const k = Math.min((m.w * 0.9) / CELL_W, (m.h * 0.74) / HERO_BOX.top);
	const w = CELL_W * k;
	return {x: m.x + (m.w - w) / 2, w, horizon: m.y + m.h * 0.84, k};
};

export const toScreen = (c: Camera, p: {x: number; y: number}) => ({x: c.tx + p.x * c.S, y: c.ty + p.y * c.S});
export const rectToScreen = (c: Camera, r: Rect): Rect => ({x: c.tx + r.x * c.S, y: c.ty + r.y * c.S, w: r.w * c.S, h: r.h * c.S});

/**
 * The studio as one camera sees it: the landscape room as is; a Short's wall with that camera's story screen, ON AIR
 * sign and truss (Shot.wallV), converted from screen px to stage units.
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
		monitors: v.monitors.map((m) => ({x: sx(m.x), y: sy(m.y), w: m.w / S, h: m.h / S})),
		onAir: v.onAir ? {x: sx(v.onAir.x), y: sy(v.onAir.y), h: v.onAir.h / S} : null,
		lamps: {y: sy(V_RAIL_Y), xs: v.lamps.map(sx)},
	};
};

/** The hero cells of one camera: one per story screen it sees. */
export const heroCells = (format: Format, shot: ShotName): Cell[] => studioOf(format, shot).monitors.map(heroCellIn);
