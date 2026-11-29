/**
 * HACK or exploit: a vault standing open. A steel wall with its round door swung open and a padlock lying open on
 * the ground. The picture says "opened", not "emptied": the opening is plain and dark, with no shelves and nothing
 * leaving, so it does not claim more than a partial or still-developing loss supports (review 2026-11-29).
 * Generic imagery only: no logo, no real building. The dark masses stand on the open side of the wall, away from Zoo,
 * and the wall is drawn to run off the frame on that side (heroArt.ts: bleed).
 * Drawn in the hero box (1000 x 600, ground line y = 600); `sw` is the outline width in these units, `dw` the detail
 * width, `r` the house corner radii (4, 8, 16 px on screen).
 */
import React from 'react';
import {T} from '../tokens';
import {Band, ell, GroundShadow, Line, rect, rr, Shape, type HeroProps} from '../draw';

/** A shadow crescent on the screen-right and lower side of a round form (key light upper left, ART_GUIDE LS1/LS2). */
const crescent = (cx: number, cy: number, rx: number, ry: number, dx: number, dy: number): string => `${rect(cx - rx * 2, cy - ry * 2, rx * 4, ry * 4)} ${ell(cx - dx, cy - dy, rx, ry)}`;

export const HackHero: React.FC<HeroProps> = ({sw, dw, r}) => (
	<g data-hero="hack">
		<GroundShadow cx={700} cy={600} rx={524} ry={16} />
		{/* the vault wall: one mid-grey slab between a dark cornice and a dark plinth; it bleeds off the open side */}
		<Shape d={rr(196, 50, 920, 540, r.m)} fill={T.mid} sw={sw} shadow={{d: rect(196, 430, 920, 200), fill: T.midShadow}} />
		<Shape d={rr(172, 26, 968, 44, r.m)} fill={T.dark} sw={sw} />
		<Shape d={rr(172, 552, 968, 50, r.s)} fill={T.dark} sw={sw} />
		{/* the door frame, then the opening: dark, with one inner lip so it reads as depth */}
		<Shape d={ell(480, 312, 232)} fill={T.silver} sw={sw} shadow={{d: crescent(480, 312, 232, 232, 22, 16), fill: T.dusk}} />
		<Shape d={ell(480, 312, 192)} fill={T.slate} sw={sw} />
		<Line d={ell(494, 322, 150)} sw={dw * 1.4} color={T.dark} />
		{/* hinges on the open side */}
		<Shape d={rr(694, 196, 84, 40, r.s)} fill={T.dark} sw={sw} />
		<Shape d={rr(694, 388, 84, 40, r.s)} fill={T.dark} sw={sw} />
		{/* the door, swung open and seen at an angle: its rim, then its face with the wheel */}
		<Shape d={ell(850, 312, 110, 230)} fill={T.midShadow} sw={sw} />
		<Shape d={ell(818, 312, 110, 230)} fill={T.silver} sw={sw} shadow={{d: crescent(818, 312, 110, 230, 26, 14), fill: T.dusk}} />
		<Line d={ell(818, 312, 82, 178)} sw={dw} />
		<Band d={ell(818, 312, 42, 92)} w={13} sw={sw * 0.7} fill={T.slate} />
		<Line d="M 818 222 V 402 M 782 268 L 854 356 M 782 356 L 854 268" sw={7} />
		<Shape d={ell(818, 312, 15, 31)} fill={T.silver} sw={sw * 0.8} />
		{/* the padlock, open, on the ground */}
		<g transform="rotate(-13 262 566)">
			<Band d="M 232 538 V 502 A 30 30 0 0 1 292 502 V 512" w={11} sw={sw * 0.7} fill={T.silver} />
			<Shape d={rr(214, 530, 98, 70, r.m)} fill={T.silver} sw={sw} shadow={{d: rect(280, 520, 60, 90), fill: T.dusk}} />
			<path d={`${ell(260, 558, 9)} ${rect(256, 558, 8, 22)}`} fill={T.ink} />
		</g>
	</g>
);
