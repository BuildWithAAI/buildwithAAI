/**
 * Cameras of the virtual set (pure data). Same stage units as the show (src/show/layout/stage.ts: Zoo's ground point
 * is the origin, the desk top is at y -545, Badger sits 483 units to screen right in landscape and 380 in a Short), and
 * ONE scale per shot for both characters, so their relative size never changes. Outlines are 3.5 x S px: 4.0 to 6.0 px
 * here (ART_GUIDE SL5).
 *
 *   wide    the opening two-shot, pair centred
 *   two     the two-shot while a story is on air: the pair moves left, so the wall opens on the story side
 *   anchor  Zoo on the left third; the story picture fills the wall to his right
 *   badger  Badger's reaction close-up, a little left of centre; the story picture stays on the right
 *   short     the vertical two-shot (C2): the hosts larger at the desk (top y 1300), the story picture top right
 *   shortZoo  Zoo's vertical single (C2): the headline plate across the top, the picture beside him
 *   board     the vertical wall with no hosts (C2): the picture large; a Short's card sits over it
 *   wideL   the end screen: both anchors on the left half, at the show's end-screen framing (layout/shots.ts wideL:
 *           S 1.0, the pair at (470, 560)); the end card and its zones cover the right half
 *
 * In this look the anchors always sit screen-left of the story picture: the story objects are drawn for an open bay
 * on the right (key light upper left, shadows on the right). Right-side singles (the show's zooR and badgerR),
 * vertical singles and full-frame graphics are NOT part of this look yet.
 *
 * Pure data (node can load it): src/show/tests/studio-virtualset.test.ts checks every backdrop in every camera.
 */
import {BADGER_EYES, BADGER_HEAD, STAGE, ZOO_EYES, ZOO_HEAD, type Rect} from '../../layout/stage.ts';
import {SAFE} from '../../layout/shots.ts';

export type CamId = 'wide' | 'two' | 'anchor' | 'badger' | 'short' | 'shortZoo' | 'board' | 'wideL';
export type Format = 'landscape' | 'vertical';
export type Cast = 'zoo' | 'badger';
export type {Rect};

export type Cam = {
	id: CamId;
	format: Format;
	W: number;
	H: number;
	S: number;
	tx: number;
	ty: number;
	cast: Cast[];
	/** Where the shot's anchor point sits on screen (Zoo's eyes, Badger's eyes, or the midpoint of the pair). */
	at: {x: number; y: number};
	/** Screen y of the desk's back edge: the story backdrop ends here. */
	sill: number;
	/** Head boxes on screen (px) of the cast in shot. */
	heads: Partial<Record<Cast, Rect>>;
	safe: {left: number; right: number; top: number; bottom: number};
};

const DESK_TOP = STAGE.landscape.deskTop;

const make = (id: CamId, format: Format, S: number, anchor: 'zoo' | 'badger' | 'pair', at: {x: number; y: number}, cast: Cast[]): Cam => {
	const st = STAGE[format];
	const zoo = ZOO_EYES;
	const badger = {x: st.badger.x + BADGER_EYES.x, y: st.badger.y + BADGER_EYES.y};
	const p = anchor === 'zoo' ? zoo : anchor === 'badger' ? badger : {x: (zoo.x + badger.x) / 2, y: (zoo.y + badger.y) / 2};
	const tx = at.x - p.x * S;
	const ty = at.y - p.y * S;
	const box = (r: Rect, dx = 0, dy = 0): Rect => ({x: tx + (r.x + dx) * S, y: ty + (r.y + dy) * S, w: r.w * S, h: r.h * S});
	const heads: Cam['heads'] = {};
	if (cast.includes('zoo')) heads.zoo = box(ZOO_HEAD);
	if (cast.includes('badger')) heads.badger = box(BADGER_HEAD, st.badger.x, st.badger.y);
	const [W, H] = format === 'landscape' ? [1920, 1080] : [1080, 1920];
	return {id, format, W, H, S, tx, ty, cast, at, sill: ty + DESK_TOP * S, heads, safe: SAFE[format]};
};

/** C2: a vertical camera set by where Zoo's desk point (0, deskTop) lands on screen, as the other news studios set theirs. */
const atDesk = (id: CamId, S: number, zooX: number, deskY: number, cast: Cast[]): Cam => {
	const st = STAGE.vertical;
	const tx = zooX;
	const ty = deskY - DESK_TOP * S;
	const box = (r: Rect, dx = 0, dy = 0): Rect => ({x: tx + (r.x + dx) * S, y: ty + (r.y + dy) * S, w: r.w * S, h: r.h * S});
	const heads: Cam['heads'] = {};
	if (cast.includes('zoo')) heads.zoo = box(ZOO_HEAD);
	if (cast.includes('badger')) heads.badger = box(BADGER_HEAD, st.badger.x, st.badger.y);
	const eyes = cast.includes('badger') && cast.includes('zoo') ? {x: (ZOO_EYES.x + st.badger.x + BADGER_EYES.x) / 2, y: (ZOO_EYES.y + st.badger.y + BADGER_EYES.y) / 2} : ZOO_EYES;
	return {id, format: 'vertical', W: 1080, H: 1920, S, tx, ty, cast, at: {x: tx + eyes.x * S, y: ty + eyes.y * S}, sill: deskY, heads, safe: SAFE.vertical};
};

export const CAMS: Record<CamId, Cam> = {
	wide: make('wide', 'landscape', 1.15, 'pair', {x: 960, y: 450}, ['zoo', 'badger']),
	// 8 px higher than the open: the desk front then starts at y 796.5, so the lower third (y 812) hangs clear of its edge line
	two: make('two', 'landscape', 1.15, 'pair', {x: 700, y: 442}, ['zoo', 'badger']),
	anchor: make('anchor', 'landscape', 1.4, 'zoo', {x: 430, y: 300}, ['zoo']),
	badger: make('badger', 'landscape', 1.7, 'badger', {x: 700, y: 470}, ['badger']),
	// C2 repair: the desk top at 1240 (was 1300; the other studios' stay near 1300), so the teal-ruled band starts by
	// y 1362 and holds the channel mark above the caption lane (spec.ts LANE_V, bandMarkBox). Zoo's single keeps its
	// clear zone (top 494.7) under the headline plate (bottom 494).
	// C2 repair 2: the two-shot at S 1.42 (Zoo's head 224 px, 1.35x round 3; was 1.3): the desk stays at 1240 for the
	// band and its caption lane, so Badger's clear zone (from y 629) leaves the picture a 310 px tall bay
	short: atDesk('short', 1.42, 180, 1240, ['zoo', 'badger']),
	shortZoo: atDesk('shortZoo', 1.45, 188, 1240, ['zoo']),
	board: atDesk('board', 1.3, 174, 1240, []),
	// the show's end-screen numbers, so the outro frames the pair as the podcast set does (head width 158: exempt from the band)
	wideL: make('wideL', 'landscape', 1.0, 'pair', {x: 470, y: 560}, ['zoo', 'badger']),
};
export const CAM_IDS: readonly CamId[] = ['wide', 'two', 'anchor', 'badger', 'short', 'shortZoo', 'board', 'wideL'];

/** Stage point to screen px. */
export const toScreen = (cam: Cam, p: {x: number; y: number}): {x: number; y: number} => ({x: cam.tx + p.x * cam.S, y: cam.ty + p.y * cam.S});

/** The calm zone of a face: its head box grown by one head width on every side (ART_GUIDE CV4c). */
export const clearZone = (head: Rect): Rect => ({x: head.x - head.w, y: head.y - head.w, w: head.w * 3, h: head.h + 2 * head.w});

/** Stage y of the desk front's top edge (the desk top is 56 units deep, its slate edge 28): set/AnchorDesk.tsx draws from it. */
export const DESK_GEOMETRY = {surface: 56, edge: 28, inlay: 6} as const;
export const deskFrontY = (cam: Cam): number => cam.ty + (DESK_TOP + DESK_GEOMETRY.surface + DESK_GEOMETRY.edge) * cam.S;
