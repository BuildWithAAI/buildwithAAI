/**
 * The ONE construction every story backdrop shares. The whole back of the studio is a wall-size screen; a backdrop is
 * the picture on it. Fixed for every topic (so a story change reads as "the picture behind them changed", never as a
 * different studio):
 *
 *   1. Sky: flat stepped bands arching over a light zone that sits where the anchors sit (ART_GUIDE LS5 light pool,
 *      hard edges, no gradient). Directly behind Zoo is always BRAND.background, L* 91.9 (CV4b).
 *   2. Far city: one hazy silhouette in the ground tone, the same skyline in every backdrop. No outline and low
 *      contrast (dL* 7.5), because it runs behind the anchors. Inside their calm zones it is capped low, so its
 *      roofline comes out from behind their shoulders and never runs through a neck (CV4c).
 *   3. Horizon and ground: one flat plane with lighter depth stripes.
 *   4. The story object ("hero"): the topic's picture, standing on the ground in the open bay of the wall, never in
 *      a calm zone. House outline, one shadow tone per colour, one flat contact shadow. Fitted by its real extent
 *      (heroArt.ts), so no camera cuts it by accident.
 *   5. Posts: the wall's near-black mullions, placed outside the calm zones. They never move with the story.
 *
 * Everything is drawn in screen px for one camera (walls.ts): a virtual set re-frames its picture per camera, so
 * the open part of the wall always holds the story object and the calm part always holds the anchor.
 */
import React from 'react';
import {random} from 'remotion';
import {T} from '../tokens';
import {rect, rr} from '../draw';
import type {Wall} from '../walls';

const inRanges = (ranges: Array<[number, number]>, x0: number, x1: number): boolean => ranges.some(([a, b]) => x0 < b && a < x1);

const capsule = (cx: number, cy: number, w: number, h: number): string => rr(cx - w / 2, cy - h / 2, w, h, h / 2);

/** Sky bands: dusk outside, then the ground tone, then the light zone around the anchors. Then the clouds. */
export const Sky: React.FC<{wall: Wall}> = ({wall}) => {
	const rx = Math.max(wall.W, 1400);
	const {S} = wall;
	return (
		<g data-part="sky">
			<rect x={0} y={0} width={wall.W} height={wall.sill + 2} fill={T.dusk} />
			<ellipse cx={wall.glowX} cy={wall.horizon} rx={rx * 1.04} ry={388 * S} fill={T.ground} />
			<ellipse cx={wall.glowX} cy={wall.horizon} rx={rx} ry={290 * S} fill={T.sky} />
			{wall.clouds.map((c, i) => (
				<path key={i} d={`${capsule(c.x, c.y, c.w, 20 * S)} ${capsule(c.x + (i % 2 === 0 ? 0.2 : -0.16) * c.w, c.y + 21 * S, c.w * 0.6, 15 * S)}`} fill={T.light} />
			))}
		</g>
	);
};

/** The far city: one silhouette, the same in every backdrop (a fixed seed), anchored to the light zone. */
export const farCityPath = (wall: Wall): string => {
	const {S, horizon, W, glowX} = wall;
	let x = glowX - 2400 * S;
	let d = `M ${x.toFixed(1)} ${horizon + 2}`;
	for (let i = 0; x < W + 40; i++) {
		const w = (44 + Math.round(random(`vs-city-w-${i}`) * 70)) * S;
		const tall = random(`vs-city-t-${i}`) > 0.72;
		let h = (tall ? 62 + random(`vs-city-h-${i}`) * 30 : 28 + random(`vs-city-h-${i}`) * 36) * S;
		// behind the anchors (and under the NEUTRAL sun) the city stays low: 12 to 22 units
		if (inRanges(wall.low, x - 4, x + w + 4)) h = Math.min(h, (12 + random(`vs-city-c-${i}`) * 10) * S);
		const top = horizon - h;
		d += ` V ${top.toFixed(1)} H ${(x + w).toFixed(1)}`;
		x += w;
	}
	return `${d} V ${horizon + 2} Z`;
};

export const FarCity: React.FC<{wall: Wall}> = ({wall}) => <path data-part="farCity" d={farCityPath(wall)} fill={T.ground} />;

/** The ground plane with its lighter depth stripes (thin near the horizon, wider near the desk). */
export const Ground: React.FC<{wall: Wall}> = ({wall}) => (
	<g data-part="ground">
		<rect x={0} y={wall.horizon} width={wall.W} height={wall.sill - wall.horizon + 2} fill={T.ground} />
		{wall.lightBands.map(([a, b]) => (
			<path key={a} d={rect(0, a, wall.W, b - a)} fill={T.sky} />
		))}
	</g>
);

/** The wall's mullions: near-black posts from the top of the frame to the desk. */
export const Posts: React.FC<{wall: Wall}> = ({wall}) => (
	<g data-part="posts">
		{wall.posts.map((x) => (
			<rect key={x} x={x - 5} y={-2} width={10} height={wall.sill + 4} fill={T.ink} />
		))}
	</g>
);
