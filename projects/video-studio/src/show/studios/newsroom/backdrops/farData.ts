/**
 * The FAR LAYER of every backdrop as pure data (stage units): what runs on behind the anchors. Large flat silhouettes
 * in ONE tone, the background's shadow grey (L* 84.4 on the off-white sky, 96.8: 12 L* apart, no line), so the wall
 * behind both hosts visibly changes with the story while nothing puts a high-contrast edge near a face (CV4c) and the
 * picture behind Zoo's dark torso stays light (CV4b, L* >= 60).
 *
 *   neutral  broadcast rings around the globe
 *   hack     blocks scattering away from the open vault
 *   courts   a colonnade: columns under one lintel
 *   launch   a level chain of linked blocks on one straight bar (nothing in it rises or falls, so nothing here can
 *            read as a price chart)
 *   opsec    a masked passcode field, a shield and a padlock
 *
 * Landscape: the shapes stand in the free columns beside each anchor and in the band above him (studio.ts sides);
 * the story panel itself holds only the hero. Vertical: the shapes stand in
 * the sky around the hero and are given in the hero's cell units.
 * This file has no React in it, so checks.ts can test every shape against the heads' clear zones.
 */
import {AXIS, CELL_W, STUDIO, type Cell, type Rect, type SidePanel} from '../studio.ts';

export type Topic = 'neutral' | 'hack' | 'courts' | 'launch' | 'opsec';
export const TOPICS: readonly Topic[] = ['neutral', 'hack', 'courts', 'launch', 'opsec'];

/** `sky`: a cut-out, drawn in the sky colour on top of a silhouette. Radii follow the house scale (4, 8, 16, round). */
export type FarShape =
	| {t: 'rect'; x: number; y: number; w: number; h: number; r: number; rot?: number; sky?: boolean}
	| {t: 'disc'; x: number; y: number; r: number; sky?: boolean}
	| {t: 'ring'; x: number; y: number; r: number; w: number}
	| {t: 'bar'; x1: number; y1: number; x2: number; y2: number; w: number; sky?: boolean}
	/** A shield: centre x, top y, width, height. */
	| {t: 'shield'; x: number; y: number; w: number; h: number}
	/** A padlock shackle: centre x, the y of its two feet, outer width, height of the straight legs, thickness. */
	| {t: 'arch'; x: number; y: number; w: number; h: number; th: number};

const block = (x: number, y: number, s: number, rot: number): FarShape => ({t: 'rect', x: x - s / 2, y: y - s / 2, w: s, h: s, r: 8, rot});

// ---------------------------------------------------------------------------------------------------------------
// Landscape: one function per topic for a side panel (0 = Zoo's, 1 = Badger's). `top` is the top of the picture.

type SideFn = (p: SidePanel, top: number, horizon: number, who: number) => FarShape[];
/**
 * A column narrower than this stays empty (Badger's right one: the strip between his chair and the two-shot's frame
 * edge): anything standing in it would hug both edges. The band above still runs across it.
 */
const wide = (c: {w: number}) => c.w >= 60;

/** [dx from the column centre, dy from the top, size, rotation] */
type Scatter = Array<[number, number, number, number]>;
const HACK_LEFT: Scatter[] = [
	[
		[-14, 62, 50, 12],
		[16, 178, 42, -18],
		[-16, 286, 50, 8],
		[14, 388, 44, -10],
	],
	[
		[-6, 62, 50, 10],
		[8, 200, 44, -16],
		[-8, 330, 52, 14],
	],
];
const HACK_RIGHT: Scatter[] = [
	[
		[0, 54, 44, -14],
		[-4, 164, 40, 20],
		[6, 254, 36, 6],
	],
	[
		[0, 58, 46, 8],
		[4, 196, 40, -20],
		[-4, 336, 48, 10],
	],
];
/** Over Badger's chair only (he sits low: the band is more than one head width above his head). */
const HACK_BAND: Array<[number, number, number, number]> = [
	[0.2, 78, 48, -8],
	[0.5, 54, 44, 16],
	[0.8, 84, 50, -12],
];

const hack: SideFn = (p, top, _h, who) => [
	...HACK_LEFT[who].map(([dx, dy, s, a]) => block(p.left.cx + dx, top + dy, s, a)),
	...(wide(p.right) ? HACK_RIGHT[who].map(([dx, dy, s, a]) => block(p.right.cx + dx, top + dy, s, a)) : []),
	...(who === 1 ? HACK_BAND.map(([f, dy, s, a]) => block(p.left.cx + (p.right.cx - p.left.cx) * f, top + dy, s, a)) : []),
];

const column = (cx: number, w: number, y0: number, y1: number): FarShape[] => [
	{t: 'rect', x: cx - w / 2 - 13, y: y0, w: w + 26, h: 18, r: 4},
	{t: 'rect', x: cx - w / 2, y: y0 + 10, w, h: y1 - y0 - 20, r: 4},
	{t: 'rect', x: cx - w / 2 - 13, y: y1 - 22, w: w + 26, h: 22, r: 4},
];
const shaftW = (colW: number) => Math.max(44, Math.min(66, colW - 46));
const courts: SideFn = (p, top, horizon) => [
	{t: 'rect', x: p.x0 - 20, y: top + 22, w: p.x1 - p.x0 + 40, h: 48, r: 4},
	...column(p.left.cx, shaftW(p.left.w), top + 70, horizon),
	...(wide(p.right) ? column(p.right.cx, shaftW(p.right.w), top + 70, horizon) : []),
];

/** An upright block of a chain (rot 0 marks it as a solid piece for the mullion check). */
const link = (x: number, y: number, s: number): FarShape => ({t: 'rect', x: x - s / 2, y: y - s / 2, w: s, h: s, r: 8, rot: 0});
/**
 * A level chain of linked blocks: upright squares on one straight bar, from `xa` to `xb`, one of them centred on
 * `first`. One straight line at one height: nothing in it climbs or falls, so it cannot read as a chart line.
 */
const chain = (xa: number, xb: number, first: number, step: number, y: number, size: number, w: number): FarShape[] => {
	const xs: number[] = [];
	for (let x = first; x + size / 2 < xb - 6; x += step) xs.push(x);
	for (let x = first - step; x - size / 2 > xa + 6; x -= step) xs.unshift(x);
	return [{t: 'bar', x1: xa - 20, y1: y, x2: xb + 20, y2: y, w}, ...xs.map((x) => link(x, y, size))];
};
const launch: SideFn = (p, top) => {
	const y = top + 52;
	const step = (p.right.cx - p.left.cx) / 5;
	// a short side chain hangs in each free column: two blocks in the left one, one in the right one (which ends at
	// Zoo's chair)
	const drop = (cx: number, sizes: number[], dys: number[]): FarShape[] => [{t: 'bar', x1: cx, y1: y, x2: cx, y2: top + dys[dys.length - 1], w: 10}, ...sizes.map((size, j) => link(cx, top + dys[j], size))];
	return [...chain(p.x0, p.x1, p.left.cx, step, y, 46, 10), ...drop(p.left.cx, [56, 44], [226, 350]), ...(wide(p.right) ? drop(p.right.cx, [46], [206]) : [])];
};

/** A shield with a check cut out of it. */
const shield = (cx: number, y: number, w: number): FarShape[] => {
	const h = w * 1.22;
	const th = w * 0.11;
	return [
		{t: 'shield', x: cx, y, w, h},
		{t: 'bar', x1: cx - w * 0.2, y1: y + h * 0.5, x2: cx - w * 0.04, y2: y + h * 0.63, w: th, sky: true},
		{t: 'bar', x1: cx - w * 0.04, y1: y + h * 0.63, x2: cx + w * 0.22, y2: y + h * 0.36, w: th, sky: true},
	];
};
/** A closed padlock with a keyhole cut out of it: centre x, top of the body, body width. */
const padlock = (cx: number, y: number, w: number): FarShape[] => {
	const h = w * 0.8;
	return [
		{t: 'arch', x: cx, y: y + 2, w: w * 0.66, h: w * 0.2, th: w * 0.16},
		{t: 'rect', x: cx - w / 2, y, w, h, r: 8},
		{t: 'disc', x: cx, y: y + h * 0.42, r: w * 0.11, sky: true},
		{t: 'bar', x1: cx, y1: y + h * 0.42, x2: cx, y2: y + h * 0.72, w: w * 0.1, sky: true},
	];
};
/** A masked passcode field: a pill with round cut-outs and a caret. */
const passcode = (x: number, y: number, w: number, h: number): FarShape[] => {
	const r = h * 0.21;
	const step = r * 4.8;
	const n = Math.max(3, Math.floor((w - h - 44) / step));
	const first = x + h * 0.5 + r;
	return [
		{t: 'rect', x, y, w, h, r: h / 2},
		...Array.from({length: n}, (_, j): FarShape => ({t: 'disc', x: first + j * step, y: y + h / 2, r, sky: true})),
		{t: 'bar', x1: first + n * step - r, y1: y + h * 0.28, x2: first + n * step - r, y2: y + h * 0.72, w: h * 0.1, sky: true},
	];
};
const opsec: SideFn = (p, top) => [
	...passcode(p.x0 + 22, top + 24, p.x1 - p.x0 - 44, 56),
	...shield(p.left.cx, top + 168, Math.min(p.left.w - 22, 124)),
	...(wide(p.right) ? padlock(p.right.cx, top + 204, Math.min(p.right.w - 20, 72)) : []),
];

const SIDE_FNS: Record<Exclude<Topic, 'neutral'>, SideFn> = {hack, courts, launch, opsec};

/** Neutral: ring bands around the globe. The radii skip everything that would cross a head (checks.ts tests them). */
const neutralRings = (cx: number, horizon: number): FarShape[] => [
	{t: 'ring', x: cx, y: horizon, r: 841, w: 34},
	{t: 'ring', x: cx, y: horizon, r: 908, w: 22},
	{t: 'ring', x: cx, y: horizon, r: 1010, w: 30},
	{t: 'ring', x: cx, y: horizon, r: 1190, w: 30},
];

const shift = (s: FarShape, dx: number): FarShape => {
	if (s.t === 'bar') return {...s, x1: s.x1 + dx, x2: s.x2 + dx};
	return {...s, x: s.x + dx};
};

/** Landscape far layer: the shapes and the clip rects (the side panels' inner areas, or the whole sky for the rings). */
export const farLandscape = (topic: Topic, hero: Cell): {shapes: FarShape[]; clips: Rect[]} => {
	const spec = STUDIO.landscape;
	const top = spec.wall.y;
	const sky: Rect = {x: spec.wall.x, y: top, w: spec.wall.w, h: hero.horizon - top};
	if (topic === 'neutral') return {shapes: neutralRings(AXIS, hero.horizon), clips: [sky]};
	const fn = SIDE_FNS[topic];
	const [zoo, badger] = spec.sides;
	const pitch = zoo.x1 - zoo.x0 + 14;
	const z = fn(zoo, top, hero.horizon, 0);
	const b = fn(badger, top, hero.horizon, 1);
	// the wall runs on: the panels beyond repeat their neighbour's arrangement
	const shapes = [...z, ...b, ...z.map((s) => shift(s, -pitch)), ...b.map((s) => shift(s, pitch))];
	const clips = [zoo, badger, {x0: zoo.x0 - pitch, x1: zoo.x1 - pitch}, {x0: badger.x0 + pitch, x1: badger.x1 + pitch}].map((p) => ({x: p.x0, y: top, w: p.x1 - p.x0, h: hero.horizon - top}));
	return {shapes, clips};
};

// ---------------------------------------------------------------------------------------------------------------
// Vertical: shapes in the hero's CELL units (x 0-590 is the hero, y 0 the horizon). The sky runs from about x -500
// to 820 and up to y -440; the channel bug covers x -470..-70, y -275..-200 of it.

const V_SHAPES: Record<Topic, FarShape[]> = {
	neutral: [
		{t: 'ring', x: CELL_W / 2, y: 0, r: 440, w: 24},
		{t: 'ring', x: CELL_W / 2, y: 0, r: 600, w: 24},
		{t: 'ring', x: CELL_W / 2, y: 0, r: 760, w: 24},
	],
	hack: [block(-110, -128, 54, 12), block(-246, -58, 46, -16), block(-380, -118, 58, 8), block(-462, -52, 42, -10), block(-160, -370, 46, 14), block(-350, -392, 50, -12), block(668, -300, 48, 10), block(742, -176, 54, -14), block(690, -62, 42, 18), block(770, -396, 46, -6)],
	courts: [
		{t: 'rect', x: -520, y: -150, w: 500, h: 32, r: 4},
		...column(-430, 44, -118, 0),
		...column(-290, 44, -118, 0),
		...column(-150, 44, -118, 0),
		{t: 'rect', x: 596, y: -150, w: 260, h: 32, r: 4},
		...column(668, 44, -118, 0),
		...column(790, 44, -118, 0),
	],
	launch: [...chain(-540, -40, -470, 100, -128, 50, 11), {t: 'bar', x1: -370, y1: -128, x2: -370, y2: -44, w: 11}, link(-370, -44, 56), ...chain(606, 870, 668, 100, -128, 50, 11), {t: 'bar', x1: 768, y1: -128, x2: 768, y2: -300, w: 11}, link(768, -300, 56)],
	opsec: [...passcode(-496, -172, 440, 52), ...padlock(-380, -78, 78), ...shield(712, -330, 120), ...padlock(716, -86, 74)],
};

const toStage = (s: FarShape, c: Cell): FarShape => {
	const X = (x: number) => c.x + x * c.k;
	const Y = (y: number) => c.horizon + y * c.k;
	switch (s.t) {
		case 'rect':
			return {...s, x: X(s.x), y: Y(s.y), w: s.w * c.k, h: s.h * c.k};
		case 'disc':
			return {...s, x: X(s.x), y: Y(s.y), r: s.r * c.k};
		case 'ring':
			return {...s, x: X(s.x), y: Y(s.y), r: s.r * c.k, w: s.w * c.k};
		case 'bar':
			return {...s, x1: X(s.x1), y1: Y(s.y1), x2: X(s.x2), y2: Y(s.y2), w: s.w * c.k};
		case 'shield':
			return {...s, x: X(s.x), y: Y(s.y), w: s.w * c.k, h: s.h * c.k};
		case 'arch':
			return {...s, x: X(s.x), y: Y(s.y), w: s.w * c.k, h: s.h * c.k, th: s.th * c.k};
	}
};

/** Vertical far layer in stage units, for a hero cell (which follows the camera): clipped to the sky. */
/**
 * Vertical: the far layer stays inside the hero cell's width (C2: the hosts sit left of the picture in every Short
 * camera, so nothing of it stands beside their heads, and nothing is cut by the frame edge); a shape that would cross
 * a cell edge is left out (rings are arcs anyway and run on to it).
 */
export const farVertical = (topic: Topic, hero: Cell): {shapes: FarShape[]; clips: Rect[]} => {
	const wall = STUDIO.vertical.wall;
	const shapes = V_SHAPES[topic].map((s) => toStage(s, hero)).filter((s) => s.t === 'ring' || (farBox(s).x >= hero.x && farBox(s).x + farBox(s).w <= hero.x + hero.w));
	return {shapes, clips: [{x: hero.x, y: wall.y, w: hero.w, h: hero.horizon - wall.y}]};
};

// ---------------------------------------------------------------------------------------------------------------
// Geometry for the layout checks.

/** Bounding box of a shape (a ring's box is its whole circle; use ringHits for rings). */
export const farBox = (s: FarShape): Rect => {
	switch (s.t) {
		case 'rect': {
			if (!s.rot) return {x: s.x, y: s.y, w: s.w, h: s.h};
			const a = (Math.abs(s.rot) * Math.PI) / 180;
			const w = s.w * Math.cos(a) + s.h * Math.sin(a);
			const h = s.w * Math.sin(a) + s.h * Math.cos(a);
			return {x: s.x + s.w / 2 - w / 2, y: s.y + s.h / 2 - h / 2, w, h};
		}
		case 'disc':
			return {x: s.x - s.r, y: s.y - s.r, w: 2 * s.r, h: 2 * s.r};
		case 'ring':
			return {x: s.x - s.r - s.w / 2, y: s.y - s.r - s.w / 2, w: 2 * s.r + s.w, h: 2 * s.r + s.w};
		case 'bar':
			return {x: Math.min(s.x1, s.x2) - s.w / 2, y: Math.min(s.y1, s.y2) - s.w / 2, w: Math.abs(s.x2 - s.x1) + s.w, h: Math.abs(s.y2 - s.y1) + s.w};
		case 'shield':
			return {x: s.x - s.w / 2, y: s.y, w: s.w, h: s.h};
		case 'arch':
			return {x: s.x - s.w / 2, y: s.y - s.h - s.w / 2, w: s.w, h: s.h + s.w / 2};
	}
};

/** Whether a ring band passes through a rect: the band's radii against the rect's nearest and farthest points. */
export const ringHits = (s: Extract<FarShape, {t: 'ring'}>, r: Rect): boolean => {
	const dx = Math.max(r.x - s.x, 0, s.x - (r.x + r.w));
	const dy = Math.max(r.y - s.y, 0, s.y - (r.y + r.h));
	const near = Math.hypot(dx, dy);
	const far = Math.hypot(Math.max(Math.abs(r.x - s.x), Math.abs(r.x + r.w - s.x)), Math.max(Math.abs(r.y - s.y), Math.abs(r.y + r.h - s.y)));
	return s.r + s.w / 2 > near && s.r - s.w / 2 < far;
};
