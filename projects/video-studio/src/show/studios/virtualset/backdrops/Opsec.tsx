/**
 * OPSEC tip (personal security): a phone with a shield. A large phone stands on the ground, a shield with a check on
 * its screen over a passcode row; a closed padlock in front of it and a key beside it. No brand of phone, no app, no
 * logo. Teal is decoration only (the check). Drawn in the hero box (1000 x 600, ground line y = 600); `r` holds the
 * house corner radii (the phone body takes the largest, its screen the next; pills are fully round).
 */
import React from 'react';
import {T} from '../tokens';
import {Band, ell, GroundShadow, Line, rect, rr, Shape, type HeroProps} from '../draw';

const SHIELD = 'M 505 138 L 592 170 V 236 C 592 294 552 332 505 352 C 458 332 418 294 418 236 V 170 Z';

export const OpsecHero: React.FC<HeroProps> = ({sw, dw, r}) => (
	<g data-hero="opsec">
		<GroundShadow cx={540} cy={600} rx={410} ry={16} />
		{/* the phone: slate body, off-white screen */}
		<Shape d={rr(656, 176, 12, 78, r.s)} fill={T.ink} sw={dw} />
		<Shape d={rr(356, 22, 298, 580, r.l)} fill={T.slate} sw={sw} />
		<Shape d={rr(378, 48, 254, 528, r.m)} fill={T.light} sw={dw} />
		<path d={rr(466, 62, 78, 16, 8)} fill={T.slate} />
		{/* the shield: slate, its shadow tone on the screen-right half, a teal check */}
		<Shape d={SHIELD} fill={T.mid} sw={sw} shadow={{d: rect(505, 120, 120, 260), fill: T.midShadow}} />
		<path d="M 466 244 L 494 272 L 546 212" fill="none" stroke={T.ink} strokeWidth={26} strokeLinecap="round" strokeLinejoin="round" />
		<path d="M 466 244 L 494 272 L 546 212" fill="none" stroke={T.teal} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
		{/* a passcode row: a fully round pill */}
		<Line d="M 420 378 H 590" sw={dw} color={T.silver} />
		<Shape d={rr(410, 404, 190, 58, 29)} fill={T.sky} sw={dw} />
		{[446, 486, 526, 566].map((cx) => (
			<circle key={cx} cx={cx} cy={433} r={10} fill={T.ink} />
		))}
		<path d={rr(455, 540, 100, 10, 5)} fill={T.silver} />
		{/* the padlock, closed, in front */}
		<Band d="M 172 430 V 372 A 58 58 0 0 1 288 372 V 430" w={20} sw={sw} fill={T.silver} />
		<Shape d={rr(130, 420, 200, 180, r.l)} fill={T.silver} sw={sw} shadow={{d: `${rect(60, 380, 340, 260)} ${ell(176, 468, 132, 146)}`, fill: T.dusk}} />
		<path d={`${ell(230, 492, 20)} M 220 496 H 240 L 246 550 H 214 Z`} fill={T.slate} stroke={T.ink} strokeWidth={dw} strokeLinejoin="round" />
		{/* the key, on the ground beside the phone */}
		<g transform="rotate(-16 800 536)">
			<Shape d="M 838 522 H 968 V 550 H 950 V 574 H 930 V 550 H 912 V 566 H 894 V 550 H 838 Z" fill={T.silver} sw={sw} />
			<Shape d={ell(800, 536, 52)} fill={T.silver} sw={sw} shadow={{d: `${rect(700, 430, 220, 220)} ${ell(788, 526, 52)}`, fill: T.dusk}} />
			<Shape d={ell(790, 536, 17)} fill={T.slate} sw={dw} />
		</g>
	</g>
);
