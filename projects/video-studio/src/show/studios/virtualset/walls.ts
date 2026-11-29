/**
 * The wall-size screen as each camera sees it (pure data, screen px). A virtual set re-frames its picture per camera,
 * and every camera derives the same parts from the same rule, from where the anchors' heads are (cameras.ts):
 *
 *   calm     the faces' clear zones (ART_GUIDE CV4c): only sky, the low far city and the ground are drawn there
 *   post     the wall's mullion, 20 px outside the last clear zone (rounded to 10 px); the bay opens right of it
 *   bay      the free rectangle for the story object: from 28 px right of the post to 26 px inside the frame edge,
 *            from under the safe top down to a ground line 78% of the way from the horizon to the desk
 *   NEUTRAL  towers fill the outer half of the bay (tallest at the frame edge) and the sun stands in the inner half.
 *            The sun is never behind a head: only the centred open keeps it between the two anchors. Towers and sun
 *            share one picture scale (`cityS`), capped so the tallest crown stays inside the frame in every camera.
 *
 * The open (wide) has two bays, both full of towers, and no story object: a story on air uses `two`. The Short's
 * picture sits above the anchors (graphics/lanes.ts SHORT_PICTURE). Both are set by hand below; the rest is derived,
 * the end screen (wideL) included.
 * src/show/tests/studio-virtualset.test.ts checks every backdrop in every camera.
 */
import {CAMS, clearZone, type Cam, type CamId} from './cameras.ts';
import {EDGE, type Bay} from './backdrops/heroArt.ts';
import {SHORT_PICTURE, THIRD, thirdRows} from './graphics/lanes.ts';

/** The horizon sits this far above the desk's back edge (stage units): behind the anchors' chests, under their chins. */
export const HORIZON_UP = 145;
/** The NEUTRAL city in picture units: its tallest tower, a stepped crown over it, a beacon mast with its lamp. */
export const CITY = {towerMax: 420, crownUp: 22, beaconUp: 73} as const;
/** The tallest crown of the city stays this far inside the top of the frame (landscape). */
const CITY_TOP = 32;
/** The sun: radius and height of its centre over the horizon, in picture units (x cityS). */
export const SUN = {r: 76, up: 36} as const;

const POST_GAP = 20;
const BAY_PAD = 28;
const BAY_MIN = 480;
const BASE_AT = 0.78;
/** A story object is at most this many screen px per hero unit, per unit of camera scale (0.97 in Zoo's single). */
const K_PER_S = 0.69;

export type Wall = {
	W: number;
	H: number;
	/** Bottom of the wall: the desk's back edge. */
	sill: number;
	horizon: number;
	/** Picture scale: the camera's scale, so the far city and the sky bands keep their size against the anchors. */
	S: number;
	/** Scale of the NEUTRAL city and its sun: S, or less where the tallest tower would leave the frame. */
	cityS: number;
	/** Centre of the light zone (where the anchors sit). */
	glowX: number;
	/** NEUTRAL: centre x of the sun, or null when there is no room for it away from the faces. */
	sunX: number | null;
	posts: number[];
	/** The open part of the wall for the story object; null where a camera never shows one (the open). */
	bay: Bay | null;
	/**
	 * Calm x-ranges: the faces' clear zones (ART_GUIDE CV4c) where they reach above the horizon. Only sky, the low far
	 * city and ground may be drawn there.
	 */
	calm: Array<[number, number]>;
	/** Where the far city stays low: the calm ranges and the sun's range. */
	low: Array<[number, number]>;
	/** NEUTRAL only: the x-ranges that hold the city's towers, with the side its tallest tower stands on. */
	zones: Array<{x0: number; x1: number; outer: 'left' | 'right'}>;
	/** Lighter bands on the ground plane (screen y pairs): depth stripes, thin near the horizon, wider near the desk. */
	lightBands: Array<[number, number]>;
	/** Long flat clouds (centre x, y and length in px): off-white on the light sky, so they may cross a calm zone. */
	clouds: Array<{x: number; y: number; w: number}>;
};

type Overrides = Partial<Pick<Wall, 'horizon' | 'posts' | 'bay' | 'zones' | 'sunX' | 'lightBands'>> & {cityTop?: number; clouds: Wall['clouds']};

const derive = (cam: Cam, o: Overrides): Wall => {
	const horizon = o.horizon ?? cam.sill - HORIZON_UP * cam.S;
	// a clear zone is a calm range of the picture only where the picture reaches it: where it starts above the horizon
	// (in a Short the picture stands above the anchors, so their zones do not touch it)
	const calm = Object.values(cam.heads)
		.map(clearZone)
		.filter((z) => z.y < horizon)
		.map((z): [number, number] => [z.x, z.x + z.w]);
	const depth = cam.sill - horizon;
	const cityS = Math.min(cam.S, (horizon - (o.cityTop ?? CITY_TOP)) / (CITY.towerMax + CITY.crownUp));
	const post = calm.length ? Math.round((Math.max(...calm.map(([, b]) => b)) + POST_GAP) / 10) * 10 : cam.W;
	const open = cam.W - post >= BAY_MIN;
	const bay = o.bay !== undefined ? o.bay : open ? {x0: post + BAY_PAD, x1: cam.W - EDGE, top: cam.safe.top + 10, base: horizon + BASE_AT * depth, kMax: K_PER_S * cam.S} : null;
	// NEUTRAL: towers in the outer half of the bay, the sun in the middle of the inner half if it fits there
	const r = SUN.r * cityS;
	const half = bay ? Math.round(bay.x0 + (cam.W - bay.x0) / 2) : cam.W;
	const zones = o.zones ?? (bay ? [{x0: half, x1: cam.W, outer: 'right' as const}] : []);
	const sunX = o.sunX !== undefined ? o.sunX : bay && half - bay.x0 >= 2 * r + 60 ? Math.round((bay.x0 + half) / 2) : null;
	return {
		W: cam.W,
		H: cam.H,
		sill: cam.sill,
		horizon,
		S: cam.S,
		cityS,
		glowX: cam.at.x,
		sunX,
		posts: o.posts ?? (open ? [post] : []),
		bay,
		calm,
		low: sunX === null ? calm : [...calm, [sunX - r - 24, sunX + r + 24]],
		zones,
		lightBands:
			o.lightBands ??
			[
				[0.2, 0.27],
				[0.5, 0.68],
			].map(([a, b]): [number, number] => [horizon + depth * a, horizon + depth * b]),
		clouds: o.clouds,
	};
};

/**
 * The Short looks down a longer ground: the horizon is high and the story object stands on it, above the anchors.
 * The ground tone runs from the horizon down to the headline plate's bottom edge (the step hides behind the plate);
 * from there to the desk the ground is the light tone, so the anchors sit on BRAND.background (CV4b), with three
 * ground-tone stripes running behind them (low contrast, allowed in the calm zones): two above the heads and a wide
 * one behind the chests, none through a face.
 */
const shortWall = (): Wall => {
	const cam = CAMS.short;
	const plate = thirdRows(THIRD.vertical).plate;
	const step = plate.y + plate.h - 2;
	return derive(cam, {
		horizon: SHORT_PICTURE.horizon,
		cityTop: SHORT_PICTURE.top,
		posts: [],
		bay: {x0: SHORT_PICTURE.x0, x1: cam.W - EDGE, top: SHORT_PICTURE.top, base: SHORT_PICTURE.base, kMax: K_PER_S * cam.S},
		lightBands: [
			[step, step + 44],
			[step + 56, step + 104],
			[step + 128, cam.sill - 110],
			[cam.sill - 58, cam.sill + 2],
		],
		clouds: [{x: 250, y: 400, w: 250}],
	});
};

export const WALLS: Record<CamId, Wall> = {
	// the open: the pair is centred, both side bays hold the city, the sun stands between the two anchors
	wide: derive(CAMS.wide, {
		posts: [340, 1580],
		bay: null,
		zones: [
			{x0: 0, x1: 390, outer: 'left'},
			{x0: 1566, x1: 1920, outer: 'right'},
		],
		sunX: CAMS.wide.at.x,
		clouds: [
			{x: 500, y: 250, w: 280},
			{x: 1350, y: 176, w: 330},
		],
	}),
	two: derive(CAMS.two, {
		clouds: [
			{x: 250, y: 232, w: 260},
			{x: 1090, y: 162, w: 300},
		],
	}),
	anchor: derive(CAMS.anchor, {clouds: [{x: 196, y: 150, w: 250}]}),
	badger: derive(CAMS.badger, {clouds: [{x: 210, y: 210, w: 290}]}),
	short: shortWall(),
	// the end screen: derived like the singles (bay right of Badger); the end card covers that bay on air
	wideL: derive(CAMS.wideL, {
		clouds: [
			{x: 330, y: 190, w: 260},
			{x: 790, y: 150, w: 300},
		],
	}),
};
