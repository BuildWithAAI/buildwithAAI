/**
 * NEUTRAL: the channel's own picture, for the open and the close, and the fallback for any story that has no picture
 * of its own yet. A stylised city at dusk, seen as if through a window wall: a pale low sun, the far city, and towers
 * with lit windows that stand only in the open parts of the wall, the darkest and tallest at the frame edge. One
 * tower carries a small teal beacon (decoration). An invented skyline: no real building, sign or landmark.
 *
 * Where everything stands comes from the wall (walls.ts) through neutralCity.ts: the sun is never behind a head, and
 * the towers are scaled so the tallest crown stays inside the frame in every camera.
 */
import React from 'react';
import {R, T} from '../tokens';
import {Line, rect, rr, Shape} from '../draw';
import type {Wall} from '../walls';
import {placeCity, sunOf, type PlacedTower, type Tone} from './neutralCity';

const FILL: Record<Tone, string> = {near: T.slate, dark: T.dark, mid: T.mid, haze: T.dusk};

/** Lit windows: a fixed pattern (no randomness), small off-white lights on a plain tower. */
const lit = (i: number, j: number, seed: number): boolean => (i * 7 + j * 13 + seed * 5 + ((i * j) % 3)) % 5 < 2;

const TowerShape: React.FC<{p: PlacedTower; base: number; s: number}> = ({p, base, s}) => {
	const {x, w, h, top, t} = p;
	const seed = p.i + (p.set === 'a' ? 0 : 3);
	const step = t.crown === 'step' ? `M ${x + w * 0.22} ${top - 22 * s} H ${x + w * 0.78} V ${top + 4} H ${x + w * 0.22} Z` : null;
	const cw = 9 * s;
	const ch = 13 * s;
	const px = 24 * s;
	const py = 30 * s;
	const cols = Math.max(1, Math.floor((w - 20 * s) / px));
	const rows = Math.max(1, Math.floor((h - 34 * s) / py));
	const x0 = x + (w - (cols - 1) * px - cw) / 2;
	const windows: string[] = [];
	for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (lit(i, j, seed)) windows.push(rect(x0 + i * px, top + 22 * s + j * py, cw, ch));
	return (
		<g>
			{t.beacon ? (
				<>
					<Line d={`M ${x + w / 2} ${top} V ${top - 62 * s}`} sw={4} />
					<circle cx={x + w / 2} cy={top - 66 * s} r={7 * s} fill={T.teal} stroke={T.ink} strokeWidth={2.5} />
				</>
			) : null}
			{step ? <Shape d={step} fill={FILL[t.tone]} sw={3.5} /> : null}
			<Shape d={rr(x, top, w, base - top + 6, R.s)} fill={FILL[t.tone]} sw={3.5} />
			<path d={windows.join(' ')} fill={T.light} />
		</g>
	);
};

const capsule = (cx: number, cy: number, w: number, h: number): string => rr(cx - w / 2, cy - h / 2, w, h, h / 2);

/**
 * The low sun: drawn BEFORE the far city, so the city overlaps it. Where the sun stands in the open bay (every camera
 * but the open, which has its own clouds between the anchors) one long flat cloud lies over it, so the bay is a
 * picture and not an empty sky.
 */
export const NeutralSky: React.FC<{wall: Wall}> = ({wall}) => {
	const sun = sunOf(wall);
	if (!sun) return null;
	const s = wall.cityS;
	const cloud = {x: sun.x + 0.9 * sun.r, y: sun.y - 2.6 * sun.r, w: 3.6 * sun.r};
	return (
		<g data-part="sun">
			<circle cx={sun.x} cy={sun.y} r={sun.r} fill={T.light} />
			{wall.bay ? <path d={`${capsule(cloud.x, cloud.y, cloud.w, 20 * s)} ${capsule(cloud.x - 0.16 * cloud.w, cloud.y + 21 * s, cloud.w * 0.6, 15 * s)}`} fill={T.light} /> : null}
		</g>
	);
};

/** Towers and the sun's reflection: drawn AFTER the far city and the ground. */
export const NeutralCity: React.FC<{wall: Wall}> = ({wall}) => {
	const {horizon, cityS: s} = wall;
	const sun = sunOf(wall);
	const towers = placeCity(wall);
	// far to near: the hazy towers first, the dark ones on top
	const order: Tone[] = ['haze', 'mid', 'dark', 'near'];
	return (
		<g data-part="neutralCity">
			{sun ? (
				<path d={`${capsule(sun.x, horizon + 20 * s, 150 * s, 9 * s)} ${capsule(sun.x + 6 * s, horizon + 50 * s, 104 * s, 10 * s)} ${capsule(sun.x - 4 * s, horizon + 88 * s, 64 * s, 11 * s)}`} fill={T.light} />
			) : null}
			{order.map((tone) => towers.filter((p) => p.t.tone === tone).map((p) => <TowerShape key={`${p.set}${p.i}`} p={p} base={horizon} s={s} />))}
		</g>
	);
};
