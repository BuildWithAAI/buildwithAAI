/**
 * The operations desk in STAGE UNITS (pure data), the same units as src/show/layout/stage.ts: the characters' world
 * units, Zoo's ground point at (0, 0), y down, the desk's back edge at y -545 (his lower chest) and Badger raised on
 * his seat so the desk meets his chest. One camera = one transform (S, tx, ty), so Zoo and Badger always share a scale.
 *
 * THE WALL (landscape), left to right:
 *
 *   crown         a row of small monitors over everything, with the ON AIR sign over the gap between the hosts (the
 *                 wide shot only)
 *   colL          MAIN BOARD                                             colR     colR2
 *   3 small   |   story picture in the HERO SLOT   |  calm lit screen  |  3 small  3 small
 *   monitors  |   (left of Zoo's clear zone)       |  behind the pair  |  monitors (Badger's shot)
 *
 * The main board is one lit screen with one horizon. Its left part carries the story's picture; the part behind the
 * anchors stays calm (ART_GUIDE CV4c): nothing high-contrast comes within one head width of a face, and the only
 * thing that changes there with the story is a pale one-tone echo of the topic on the horizon, beside the chairs.
 * The small monitors stand at least one head width away from every head too.
 *
 * Vertical (a Short) is ONE tall board split by the headline rail: the story picture above the rail, the calm screen
 * behind the anchors below it. The lower third sits on the rail, and the desk top is high enough (y 1322 px) for the
 * show's caption band (y 1312-1500 px) to lie on the console, not on the hosts.
 */
import type {Rect} from './kit';
import {BADGER_HEAD, ZOO_HEAD} from '../../layout/stage.ts';

export const DESK_TOP = -545;
/** The hosts' name plates on the console front (stage units): top, height and each plate's width. */
export const PLATE = {y: DESK_TOP + 86, h: 48, zoo: 176, badger: 236} as const;
/** Badger's ground point: the desk top meets him at his chest (as in src/show/layout/stage.ts). */
export const BADGER_Y = DESK_TOP + 205;

/** Head boxes (stage units from each ground point): the show's own (layout/stage.ts), one source of truth. */
export {BADGER_HEAD, ZOO_HEAD};

/** The hero box every story picture is drawn in (local units): the picture stands on its bottom edge. */
export const HERO = {w: 490, h: 430} as const;
/** How far the hero's ground line sits below the horizon (local units). */
export const HERO_GROUND = 32;
/** Radius of the pale disc behind every hero (local units). */
export const HERO_DISC = 236;
/** The box a pale topic echo is drawn in (stage units): it rises from the horizon, centred on its x. */
export const ECHO = {w: 84, h: 150} as const;

export const BEZEL = 16;
export const MON = {w: 150, h: 120} as const;

export type Slot = {x: number; y: number; k: number};

export type Chair = Rect & {r: number};

export type Monitor = Rect & {group: 'L' | 'R' | 'R2' | 'top'};

export type Layout = {
	badgerX: number;
	zooChair: Chair;
	badgerChair: Chair;
	/** The main board's frame. Landscape: one lit screen. Vertical: the frame of both screens and the rail. */
	board: Rect;
	/** The horizon of the calm screen behind the anchors (in landscape it is also the picture's). */
	horizon: number;
	/** Vertical only: the headline rail across the board. The picture is above it, the calm screen below. */
	rail: {y: number; h: number} | null;
	pictureHorizon: number;
	slot: Slot;
	/** Centres (x) of the pale topic echoes on the calm screen's horizon: beside the chairs, never behind a head. */
	echo: number[];
	/** The small monitors, in reading order. */
	monitors: Monitor[];
	onAir: {x: number; y: number; h: number} | null;
	console: {x0: number; x1: number; plates: boolean; keys: Array<{x: number; w: number}>; tally: number | null; seams: number[]};
};

/**
 * Wall grid (landscape). The board runs from the hero slot's margin to one head width right of Badger's head; a
 * column of three small monitors stands on each side, and the crown row spans all of it. 1891 units wide, so the
 * wide shot shows the whole wall at S 0.985 with 28 px of room at each side.
 */
const BADGER_X = 440;
const BOARD: Rect = {x: -815, y: -1095, w: 1555, h: 640};
const COL_GAP = 18;
const WALL_X0 = BOARD.x - COL_GAP - MON.w;
const WALL_X1 = BOARD.x + BOARD.w + COL_GAP + MON.w;
const ROW_PITCH = MON.h + 30;
const column = (x: number, group: 'L' | 'R' | 'R2'): Monitor[] => [0, 1, 2].map((i) => ({x, y: BOARD.y + i * ROW_PITCH, w: MON.w, h: MON.h, group}));
/** 40 units over the board, so the anchor shot's top edge (36 px of wall over the bezel) leaves the row out. */
const CROWN_Y = BOARD.y - 40 - MON.h;
const CROWN_SLOTS = 7;
const CROWN_PITCH = (WALL_X1 - WALL_X0 - MON.w) / (CROWN_SLOTS - 1);
/** The crown's slot over the gap between the two hosts carries the ON AIR sign instead of a monitor. */
const ON_AIR_SLOT = 4;
const crown: Monitor[] = Array.from({length: CROWN_SLOTS}, (_, i) => i)
	.filter((i) => i !== ON_AIR_SLOT)
	.map((i) => ({x: WALL_X0 + i * CROWN_PITCH, y: CROWN_Y, w: MON.w, h: MON.h, group: 'top' as const}));

const HORIZON = -612;
const slotAt = (x: number, horizon: number, k: number): Slot => ({x, y: horizon + HERO_GROUND * k - HERO.h * k, k});

export const LANDSCAPE: Layout = {
	badgerX: BADGER_X,
	zooChair: {x: -175, y: -770, w: 350, h: 260, r: 48},
	badgerChair: {x: BADGER_X - 150, y: -900, w: 300, h: 390, r: 70},
	// the board ends one head width right of Badger's head (his head ends at 530, one head width is 188)
	board: BOARD,
	horizon: HORIZON,
	rail: null,
	pictureHorizon: HORIZON,
	// the hero at 0.85: 68 units of calm screen on each side of it (the lit edge at -799, Zoo's clear zone at -246)
	slot: slotAt(-731, HORIZON, 0.85),
	// between the chairs and right of Badger's chair (the hero itself stands left of Zoo)
	echo: [232, 657],
	monitors: [...crown, ...column(WALL_X0, 'L'), ...column(WALL_X1 - MON.w, 'R'), ...column(WALL_X1 + 40, 'R2')],
	onAir: {x: WALL_X0 + ON_AIR_SLOT * CROWN_PITCH + MON.w / 2, y: CROWN_Y + (MON.h - 52) / 2, h: 52},
	console: {
		x0: -1500,
		x1: 1700,
		plates: true,
		keys: [
			{x: -900, w: 228},
			{x: 640, w: 228},
		],
		// the tally lamp stands left of Zoo's chair: below his clear zone and more than a head width from Badger's head
		tally: -256,
		// no bay seams in landscape: the lower third, the story tag and the date strap all sit on the front
		seams: [],
	},
};

const V_BADGER = 380;
const V_X0 = -263;
const V_K = 0.78;
const V_HORIZON = -1350;
/** The hero's centre in the Short: right of the channel bug's column. */
const V_HERO_X = 410;
export const VERTICAL: Layout = {
	badgerX: V_BADGER,
	zooChair: {x: -175, y: -770, w: 350, h: 260, r: 48},
	badgerChair: {x: V_BADGER - 150, y: -900, w: 300, h: 390, r: 70},
	// from just under the frame's top edge to behind the desk
	board: {x: V_X0, y: -1747, w: 944, h: 1293},
	horizon: HORIZON,
	// 250 px tall on screen (y 507-756 px): it ends one head width above Zoo's head, the show's 1.025 push-in included
	rail: {y: -1300, h: 231},
	pictureHorizon: V_HORIZON,
	slot: slotAt(V_HERO_X - (HERO.w * V_K) / 2, V_HORIZON, V_K),
	echo: [],
	// a Short's frame is too narrow for small monitors beside the board: the lower third's icon bay carries the motif
	monitors: [],
	onAir: null,
	// vertical: the desk front is the caption zone and the Shorts UI, so it carries no plates and no text
	console: {x0: -900, x1: 1400, plates: false, keys: [], tally: null, seams: [-212, 220, 652]},
};

/**
 * Vertical, full-board graphic (no hosts): the same frame and console as the Short, but the board is one screen from
 * the top to the desk, for a graphic that needs more room than the picture screen has (How it worked, Sources, Scam
 * of the Week). The horizon sits a little higher, so the source strip under the graphic clears the desk.
 */
export const VERTICAL_FULL: Layout = {...VERTICAL, rail: null, horizon: -645, pictureHorizon: -645};

/** A camera: stage point (x, y) -> screen (tx + x S, ty + y S). */
export type Cam = {id: 'wide' | 'anchor' | 'badger' | 'short' | 'shortBoard'; S: number; tx: number; ty: number; W: number; H: number; cast: Array<'zoo' | 'badger'>; layout: Layout};

const cam = (id: Cam['id'], S: number, zooX: number, deskTopY: number, cast: Cam['cast'], layout: Layout, W = 1920, H = 1080): Cam => ({
	id,
	S,
	tx: zooX,
	ty: deskTopY - DESK_TOP * S,
	W,
	H,
	cast,
	layout,
});

/**
 * The four cameras. Outline on screen = 3.5 x S: 3.45 px (wide) to 5.95 px (Badger's close-up), inside SL5's 3-6 px.
 *   wide    both anchors and the whole wall with its crown row and the ON AIR sign
 *   anchor  Zoo on the right third, the story picture over his shoulder, the left column of small monitors; 36 px
 *           of wall above the board's bezel. The desk top (y 773) stays clear of the lower third's edges (748, 796)
 *   badger  Badger's reaction shot: his chair, the calm screen with the topic's echo, two columns of small monitors
 *   short   vertical: the story picture, the headline rail, both anchors, then the desk under the caption band
 *   shortBoard  vertical, no hosts: the Short's own framing with the board as one screen for a full graphic
 * A single is its own angle, as in the show (src/show/layout/shots.ts): the other host and his chair are not drawn.
 *
 * Not built yet, and how each would be done with this geometry (for the engine integration):
 *   Zoo-left single   not needed: every graphic of this look is on the board at Zoo's left (the anchor camera). If a
 *                     second angle is wanted, the board has room for a right-hand slot at x 273-690 (hero at 0.85),
 *                     but Zoo's point gesture reaches into it (his hand ends near x 357), so he would look, not point
 *   vertical singles  the Short's split board through a tighter camera (S about 1.35) centred on one host
 *   outro             the wide camera with the show's end-screen card over the right half of the frame
 *   landscape board   the anchor camera without Zoo, the trace at a larger scale, the status strip kept
 */
export const CAMS: Record<Cam['id'], Cam> = {
	wide: cam('wide', 0.985, 997, 742, ['zoo', 'badger'], LANDSCAPE),
	anchor: cam('anchor', 1.34, 1380, 773, ['zoo'], LANDSCAPE),
	badger: cam('badger', 1.7, 720 - BADGER_X * 1.7, 710, ['badger'], LANDSCAPE),
	short: cam('short', 1.08, 314, 1322, ['zoo', 'badger'], VERTICAL, 1080, 1920),
	shortBoard: cam('shortBoard', 1.08, 314, 1322, [], VERTICAL_FULL, 1080, 1920),
};

export const rectToScreen = (c: Cam, r: Rect): Rect => ({x: c.tx + r.x * c.S, y: c.ty + r.y * c.S, w: r.w * c.S, h: r.h * c.S});

/** Head boxes on screen for a camera's cast. */
export const headsOnScreen = (c: Cam): Partial<Record<'zoo' | 'badger', Rect>> => {
	const out: Partial<Record<'zoo' | 'badger', Rect>> = {};
	if (c.cast.includes('zoo')) out.zoo = rectToScreen(c, ZOO_HEAD);
	if (c.cast.includes('badger')) out.badger = rectToScreen(c, {...BADGER_HEAD, x: BADGER_HEAD.x + c.layout.badgerX, y: BADGER_HEAD.y + BADGER_Y});
	return out;
};

/** The calm zone around a head: one head width on every side (ART_GUIDE CV4c). */
export const clearZone = (head: Rect): Rect => ({x: head.x - head.w, y: head.y - head.w, w: head.w * 3, h: head.h + 2 * head.w});
