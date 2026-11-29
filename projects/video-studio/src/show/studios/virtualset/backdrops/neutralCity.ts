/**
 * NEUTRAL, the layout part (pure data): the towers of the channel's own city and its low sun, placed for one wall.
 * An invented skyline: no real building, sign or landmark. backdrops/Neutral.tsx draws what this returns.
 *
 * Towers are listed from the frame edge inward: the tallest first, then mixed heights that never step one way (a run
 * of rising towers reads as a bar chart), lower and hazier further in, so a narrow bay shows a dense edge cluster and a wide bay thins out toward the anchor instead of becoming a wall of
 * dark towers. Everything is scaled by the wall's `cityS`, so the tallest crown stays inside the frame in every
 * camera (review 2026-11-29: in Zoo's single three towers ran out of the top of the frame).
 */
import {CITY, SUN, type Wall} from '../walls.ts';

export type Tone = 'near' | 'dark' | 'mid' | 'haze';
export type Tower = {w: number; h: number; tone: Tone; gap?: number; beacon?: boolean; crown?: 'step' | 'flat'};

export const SETS: Record<'a' | 'b', Tower[]> = {
	// heights never run in one direction across a cluster (tall, short, mid, tall, ...): towers stepping up toward
	// the edge read as a rising bar chart at phone size (review, repair round 2)
	a: [
		{w: 118, h: CITY.towerMax, tone: 'near', gap: -34, crown: 'step'},
		{w: 74, h: 196, tone: 'haze', gap: -8},
		{w: 76, h: 352, tone: 'dark', gap: -8, beacon: true},
		{w: 60, h: 128, tone: 'haze', gap: -6},
		{w: 86, h: 268, tone: 'mid', gap: -8, crown: 'step'},
		// further in: lower and hazier
		{w: 58, h: 104, tone: 'haze', gap: 22},
		{w: 92, h: 232, tone: 'mid', gap: -8},
		{w: 60, h: 84, tone: 'haze', gap: -6},
		{w: 70, h: 164, tone: 'haze', gap: 34, crown: 'step'},
		{w: 84, h: 146, tone: 'haze', gap: -6},
	],
	b: [
		{w: 106, h: 384, tone: 'near', gap: -30},
		{w: 56, h: 140, tone: 'haze', gap: -6},
		{w: 84, h: 300, tone: 'mid', gap: -8, crown: 'step'},
		{w: 78, h: 214, tone: 'haze', gap: -8, crown: 'step'},
		{w: 70, h: 340, tone: 'dark', gap: -8},
		{w: 56, h: 98, tone: 'haze', gap: 22},
		{w: 88, h: 226, tone: 'mid', gap: -8},
		{w: 72, h: 158, tone: 'haze', gap: -6},
	],
};

export type PlacedTower = {x: number; w: number; h: number; top: number; t: Tower; i: number; set: 'a' | 'b'};

/** C3 (board B): a cluster at the frame edge starts this far inside it, so no tower is cut by the edge (px). */
export const EDGE_INSET = 28;

/** One zone of the wall, filled from its outer edge inward until the next tower would not fit (screen px). */
export const placeCluster = (wall: Wall, zone: Wall['zones'][number], set: 'a' | 'b'): PlacedTower[] => {
	const s = wall.cityS;
	const dir = zone.outer === 'left' ? 1 : -1;
	// a zone that reaches the frame edge starts EDGE_INSET inside it, its first tower whole (no overlap gap)
	const atFrame = zone.outer === 'left' ? zone.x0 <= EDGE_INSET : zone.x1 >= wall.W - EDGE_INSET;
	let edge = zone.outer === 'left' ? (atFrame ? Math.max(zone.x0, EDGE_INSET) : zone.x0) : atFrame ? Math.min(zone.x1, wall.W - EDGE_INSET) : zone.x1;
	const placed: PlacedTower[] = [];
	SETS[set].some((t, i) => {
		const w = t.w * s;
		const start = edge + dir * (i === 0 && atFrame ? 0 : (t.gap ?? 0)) * s;
		const x = dir === 1 ? start : start - w;
		const inner = dir === 1 ? x + w : x;
		if (dir === 1 ? inner > zone.x1 : inner < zone.x0) return true;
		placed.push({x, w, h: t.h * s, top: wall.horizon - t.h * s, t, i, set});
		edge = inner;
		return false;
	});
	return placed;
};

export const placeCity = (wall: Wall): PlacedTower[] => wall.zones.flatMap((z, i) => placeCluster(wall, z, i % 2 === 0 ? 'a' : 'b'));

/** The highest point a tower reaches on screen: its crown or its beacon. */
export const towerTop = (wall: Wall, p: PlacedTower): number => p.top - (p.t.beacon ? CITY.beaconUp : p.t.crown === 'step' ? CITY.crownUp : 0) * wall.cityS;

/** The low sun, or null where the wall has no room for it away from the faces. */
export const sunOf = (wall: Wall): {x: number; y: number; r: number} | null => (wall.sunX === null ? null : {x: wall.sunX, y: wall.horizon - SUN.up * wall.cityS, r: SUN.r * wall.cityS});
