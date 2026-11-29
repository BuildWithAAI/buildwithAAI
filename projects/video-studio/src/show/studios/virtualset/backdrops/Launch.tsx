/**
 * LAUNCH or protocol upgrade: a network going live. A mast carries a hub node; links run to the nodes around it, two
 * new nodes are joining on dashed links, and the big ring around the whole network is a progress ring, three-quarters
 * done: the rollout is under way. No rocket, no arrow, no chart: nothing that could read as a price going up.
 * Teal is decoration only (the progress ring, the hub's ring and two small cores).
 * Drawn in the hero box (1000 x 600, ground line y = 600); `r` holds the house corner radii.
 */
import React from 'react';
import {T} from '../tokens';
import {Band, ell, GroundShadow, Line, poly, rr, Shape, type HeroProps} from '../draw';

const HUB = {x: 520, y: 236};
const RING = 206;
type Node = {x: number; y: number; r: number; fill: string};
const NODES: Node[] = [
	{x: 196, y: 126, r: 40, fill: T.silver},
	{x: 120, y: 338, r: 34, fill: T.light},
	{x: 306, y: 452, r: 44, fill: T.mid},
	{x: 606, y: 52, r: 30, fill: T.light},
	{x: 856, y: 118, r: 38, fill: T.mid},
	{x: 900, y: 346, r: 46, fill: T.silver},
	{x: 742, y: 468, r: 34, fill: T.light},
];
/** Links between neighbours (indices into NODES). */
const LINKS: Array<[number, number]> = [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5], [5, 6]];
/** Two nodes that are joining: dashed links, a small teal core. */
const JOINING: Array<{x: number; y: number; to: number}> = [
	{x: 44, y: 520, to: 2},
	{x: 962, y: 538, to: 6},
];

export const LaunchHero: React.FC<HeroProps> = ({sw, dw, r}) => (
	<g data-hero="launch">
		<GroundShadow cx={520} cy={600} rx={170} ry={14} />
		{/* the inner pulse ring, the outer ring's track, then the progress arc: from 12 o'clock clockwise to 9 o'clock */}
		<Line d={ell(HUB.x, HUB.y, 148)} sw={6} color={T.dusk} />
		<Line d={ell(HUB.x, HUB.y, RING)} sw={6} color={T.dusk} />
		<Band d={`M ${HUB.x} ${HUB.y - RING} A ${RING} ${RING} 0 1 1 ${HUB.x - RING} ${HUB.y}`} w={9} sw={dw} fill={T.teal} />
		{/* links first, so every node sits on top of its lines */}
		{LINKS.map(([a, b]) => (
			<Line key={`r${a}${b}`} d={`M ${NODES[a].x} ${NODES[a].y} L ${NODES[b].x} ${NODES[b].y}`} sw={5} />
		))}
		{NODES.map((nd, i) => (
			<Line key={`h${i}`} d={`M ${HUB.x} ${HUB.y} L ${nd.x} ${nd.y}`} sw={5} />
		))}
		{JOINING.map((j) => (
			<Line key={`j${j.to}`} d={`M ${j.x} ${j.y} L ${NODES[j.to].x} ${NODES[j.to].y}`} sw={5} dash="14 12" />
		))}
		{/* the mast */}
		<Shape d={poly([[484, 596], [506, 300], [534, 300], [556, 596]])} fill={T.slate} sw={sw} />
		<Line d="M 499 500 H 541 M 503 420 H 537" sw={dw * 1.6} color={T.silver} />
		<Shape d={rr(456, 580, 128, 22, r.s)} fill={T.dark} sw={sw} />
		{/* nodes */}
		{NODES.map((nd, i) => (
			<Shape key={i} d={ell(nd.x, nd.y, nd.r)} fill={nd.fill} sw={sw} />
		))}
		{JOINING.map((j) => (
			<g key={`n${j.to}`}>
				<Shape d={ell(j.x, j.y, 24)} fill={T.light} sw={sw} />
				<circle cx={j.x} cy={j.y} r={9} fill={T.teal} />
			</g>
		))}
		{/* the hub: a dark disc, a teal ring three-quarters complete, a light core */}
		<Shape d={ell(HUB.x, HUB.y, 84)} fill={T.slate} sw={sw} />
		<path d={`M ${HUB.x} ${HUB.y - 54} A 54 54 0 1 1 ${HUB.x - 54} ${HUB.y}`} fill="none" stroke={T.teal} strokeWidth={15} strokeLinecap="round" />
		<circle cx={HUB.x} cy={HUB.y} r={17} fill={T.light} />
	</g>
);
