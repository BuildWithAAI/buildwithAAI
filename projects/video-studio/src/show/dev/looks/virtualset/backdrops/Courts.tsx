/**
 * COURTS and regulation: a generic courthouse portico. Four columns on three steps, a plain pediment with a balance
 * scale, a dark interior behind the columns. Not any real building: no inscription, seal, flag or statue.
 * Drawn in the hero box (1000 x 600, ground line y = 600); `r` holds the house corner radii.
 */
import React from 'react';
import {T} from '../tokens';
import {ell, GroundShadow, Line, poly, rect, rr, Shape, type HeroProps} from '../draw';

const COLUMNS = [215, 405, 595, 785];

export const CourtsHero: React.FC<HeroProps> = ({sw, dw, r}) => (
	<g data-hero="courts">
		<GroundShadow cx={524} cy={600} rx={500} ry={16} />
		{/* a tree on the open side: the dark shape away from the anchor */}
		<Shape d={rect(946, 452, 18, 150)} fill={T.slate} sw={sw} />
		<Shape d={ell(955, 400, 76)} fill={T.mid} sw={sw} shadow={{d: `${rect(800, 240, 320, 320)} ${ell(938, 384, 76)}`, fill: T.midShadow}} />
		{/* the interior behind the columns, and its doorway */}
		<Shape d={rect(150, 196, 700, 292)} fill={T.slate} sw={sw} />
		<Shape d={rr(450, 300, 100, 190, r.s)} fill={T.dark} sw={dw} />
		{/* steps */}
		<Shape d={rr(30, 556, 940, 46, r.s)} fill={T.silver} sw={sw} />
		<Shape d={rr(74, 518, 852, 42, r.s)} fill={T.sky} sw={sw} />
		<Shape d={rr(116, 482, 768, 40, r.s)} fill={T.light} sw={sw} />
		{/* columns: shaft with the shadow tone on the screen-right side, two flutes, capital and base */}
		{COLUMNS.map((cx) => (
			<g key={cx}>
				<Shape d={rect(cx - 39, 214, 78, 256)} fill={T.light} sw={sw} shadow={{d: rect(cx + 11, 200, 40, 290), fill: T.silver}} />
				<Line d={`M ${cx - 17} 232 V 452 M ${cx - 3} 232 V 452`} sw={dw} color={T.dusk} />
				<Shape d={rr(cx - 54, 194, 108, 26, r.s)} fill={T.light} sw={sw} shadow={{d: rect(cx + 11, 180, 60, 60), fill: T.silver}} />
				<Shape d={rr(cx - 54, 460, 108, 26, r.s)} fill={T.light} sw={sw} shadow={{d: rect(cx + 11, 450, 60, 60), fill: T.silver}} />
			</g>
		))}
		{/* entablature and pediment */}
		<Shape d={rr(104, 148, 792, 50, r.s)} fill={T.light} sw={sw} shadow={{d: rect(90, 178, 820, 30), fill: T.silver}} />
		<Shape d={poly([[80, 150], [500, 30], [920, 150]])} fill={T.light} sw={sw} />
		<Shape d={poly([[204, 136], [500, 52], [796, 136]])} fill={T.silver} sw={dw} />
		{/* a balance scale: the generic sign of a court */}
		<Line d="M 500 74 V 126 M 482 128 H 518 M 456 86 H 544" sw={7} />
		<Line d="M 456 86 L 440 106 M 456 86 L 472 106 M 544 86 L 528 106 M 544 86 L 560 106" sw={dw} />
		<path d="M 436 106 H 476 Q 456 124 436 106 Z M 524 106 H 564 Q 544 124 524 106 Z" fill={T.ink} stroke={T.ink} strokeWidth={dw} strokeLinejoin="round" />
	</g>
);
