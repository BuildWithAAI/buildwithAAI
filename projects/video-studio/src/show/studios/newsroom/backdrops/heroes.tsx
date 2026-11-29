/**
 * The hero motifs: one per topic, drawn in CELL units (x 0-590, y 0 = the horizon, up is negative), each centred on
 * x 295 and no taller than 392. Generic imagery only: a wire globe, an open vault, a columned court front with a
 * gavel, a calendar page beside a short chain of blocks, a phone with a shield and a padlock. No real building, logo,
 * seal, flag, map pin or person; nothing traced from anyone's picture; nothing that reads as a price (no chart, no
 * arrow, no rocket).
 * Each: 1 dominant object, at most 2 supporting ones, one small teal accent, one flat contact shadow.
 */
import React from 'react';
import type {Lang} from '../../../../episode/types';
import {N, W} from '../tokens';
import {circle, Clip, Contact, Ln, RAD, rr, Scaled, Sh, Tube, WallWordmark} from './kit';

/** Hero options: `name` puts the channel name on the wall (neutral backdrop, when the desk plaque is not in shot; null: none). */
export type HeroProps = {name: string | null; lang: Lang};

/** NEUTRAL: the channel's own identity. A wire globe rising over the horizon; the channel name over it or on the desk. */
export const NeutralHero: React.FC<HeroProps> = ({name, lang}) => {
	const cx = 295;
	const r = name ? 150 : 186;
	const cy = name ? -96 : -122;
	const half = Math.sqrt(r * r - cy * cy);
	// the part of the sphere above the horizon
	const disc = `M ${cx - half} 0 A ${r} ${r} 0 1 1 ${cx + half} 0 Z`;
	const tilt = (15 * Math.PI) / 180;
	// a parallel seen from slightly above: the front half of an ellipse, bowing down
	const parallel = (deg: number) => {
		const f = (deg * Math.PI) / 180;
		const a = r * Math.cos(f);
		const y = cy - r * Math.sin(f) * Math.cos(tilt);
		return `M ${cx - a} ${y} A ${a} ${a * Math.sin(tilt)} 0 0 0 ${cx + a} ${y}`;
	};
	const meridian = (deg: number) => {
		const a = r * Math.sin((deg * Math.PI) / 180);
		return `M ${cx} ${cy - r} A ${a} ${r} 0 0 0 ${cx} ${cy + r} A ${a} ${r} 0 0 0 ${cx} ${cy - r}`;
	};
	return (
		<>
			<Contact cx={cx} rx={half + 70} />
			<Sh d={disc} fill={N.silver} shade={{d: `M 0 -400 H 590 V 20 H 0 Z ${circle(cx - r * 0.22, cy - r * 0.16, r - 2)}`, fill: N.silverShade}} stroke={null} />
			<Clip d={disc}>
				<Ln d={`${meridian(28)} ${meridian(62)} M ${cx} ${cy - r} V ${cy + r}`} />
				<Ln d={`${parallel(-22)} ${parallel(12)} ${parallel(44)}`} />
			</Clip>
			<Ln d={disc} sw={W.outline} />
			{name ? <WallWordmark cx={cx} y={-316} size={50} color={N.slate} name={name} lang={lang} /> : null}
		</>
	);
};

/** HACK or exploit: a vault standing open, its round door swung aside, the alarm lamp on. */
export const HackHero: React.FC = () => {
	const door = {x: 170, y: -163, r: 124};
	const hole = {x: 348, y: -163};
	const bolts = Array.from({length: 8}, (_, i) => {
		const a = (i * Math.PI) / 4 + Math.PI / 8;
		return [door.x + Math.cos(a) * 108, door.y + Math.sin(a) * 108] as const;
	});
	const spoke = (deg: number) => {
		const a = (deg * Math.PI) / 180;
		return `M ${door.x} ${door.y} L ${door.x + Math.cos(a) * 44} ${door.y + Math.sin(a) * 44}`;
	};
	return (
		<g transform="translate(-14 0)">
			<Contact cx={318} rx={262} />
			{/* the vault body */}
			<Sh d={rr(162, -326, 372, 326, RAD.l)} fill={N.silver} shade={{d: 'M 462 -340 H 560 V 10 H 462 Z', fill: N.silverShade}} />
			{/* alarm lamp: the one teal accent */}
			<Sh d="M 420 -338 A 22 22 0 0 1 464 -338 Z" fill={N.teal} />
			<Sh d={rr(410, -340, 64, 14, RAD.s)} fill={N.slate} />
			<Ln d="M 442 -372 V -386 M 408 -364 L 396 -376 M 476 -364 L 488 -376" sw={W.outline} />
			{/* the opening: a jamb ring and the dark, empty inside (two bare shelves) */}
			<Sh d={circle(hole.x, hole.y, 130)} fill={N.silverShade} />
			<Sh d={circle(hole.x, hole.y, 104)} fill={N.slate} shade={{d: 'M 230 -200 H 470 V -193 H 230 Z M 230 -136 H 470 V -129 H 230 Z', fill: N.mid}} />
			{/* the door, swung open to the left */}
			<Sh d={circle(door.x, door.y, door.r)} fill={N.offWhite} shade={{d: `M 0 -320 H 320 V 0 H 0 Z ${circle(door.x - 30, door.y - 22, door.r - 6)}`, fill: N.offWhiteShade}} />
			<Ln d={circle(door.x, door.y, 92)} />
			{bolts.map(([x, y], i) => (
				<Sh key={i} d={circle(x, y, 7)} fill={N.mid} sw={W.detail} />
			))}
			<Tube d={`${spoke(-90)} ${spoke(30)} ${spoke(150)}`} width={9} fill={N.mid} />
			<Tube d={circle(door.x, door.y, 44)} width={9} fill={N.mid} />
			<Sh d={circle(door.x, door.y, 15)} fill={N.slate} />
			{/* hinges */}
			<Sh d={rr(268, -238, 44, 22, RAD.s)} fill={N.slate} />
			<Sh d={rr(268, -110, 44, 22, RAD.s)} fill={N.slate} />
			{/* a warning sign in front */}
			<Ln d="M 470 -22 L 464 0 M 548 -22 L 554 0" sw={W.outline} />
			<Sh d="M 509 -132 L 570 -22 H 448 Z" fill={N.offWhite} />
			<path d={rr(503, -100, 12, 44, 12 / 2)} fill={N.ink} />
			<circle cx={509} cy={-39} r={7.5} fill={N.ink} />
		</g>
	);
};

/** COURTS and regulation: a generic columned court front and a gavel at rest. */
export const CourtsHero: React.FC = () => {
	const cx = 232;
	const cols = [cx - 144, cx - 52, cx + 52, cx + 144];
	return (
		// 0.92 of the cell: the steps and the gavel keep clear of both mullions
		<Scaled k={0.92} dx={30}>
			<Contact cx={300} rx={285} />
			{/* the wall behind the columns and its door */}
			<Sh d={`M ${cx - 164} -70 V -264 H ${cx + 164} V -70 Z`} fill={N.silverShade} />
			<Sh d={`M ${cx - 24} -70 V -160 A 24 24 0 0 1 ${cx + 24} -160 V -70 Z`} fill={N.slate} />
			{cols.map((x) => (
				<g key={x}>
					<Sh d={rr(x - 20, -252, 40, 180, RAD.s)} fill={N.offWhite} shade={{d: `M ${x + 7} -260 H ${x + 30} V -60 H ${x + 7} Z`, fill: N.offWhiteShade}} />
					<Sh d={rr(x - 27, -264, 54, 14, RAD.s)} fill={N.silver} />
					<Sh d={rr(x - 27, -84, 54, 12, RAD.s)} fill={N.silver} />
				</g>
			))}
			{/* steps */}
			<Sh d={rr(cx - 181, -74, 362, 26, RAD.s)} fill={N.silver} />
			<Sh d={rr(cx - 203, -50, 406, 26, RAD.s)} fill={N.offWhite} />
			<Sh d={rr(cx - 225, -26, 450, 28, RAD.s)} fill={N.silver} />
			{/* entablature and pediment */}
			<Sh d={rr(cx - 181, -298, 362, 36, RAD.s)} fill={N.offWhite} />
			<Ln d={`M ${cx - 181} -280 H ${cx + 181}`} />
			<Sh d={`M ${cx - 199} -298 L ${cx} -394 L ${cx + 199} -298 Z`} fill={N.silver} shade={{d: `M ${cx} -400 L ${cx + 210} -290 H ${cx} Z`, fill: N.silverShade}} />
			<Ln d={`M ${cx - 138} -308 L ${cx} -374 L ${cx + 138} -308 Z`} />
			{/* the gavel, raised over its block: handle to the lower right, teal bands on the head */}
			<Sh d={rr(380, -22, 124, 24, RAD.m)} fill={N.mid} shade={{d: 'M 470 -30 H 520 V 10 H 470 Z', fill: N.midShade}} />
			<g transform="translate(472 -100) rotate(38)">
				<Sh d={rr(8, -7, 108, 14, 14 / 2)} fill={N.silver} />
				<Sh d={rr(-27, -50, 54, 100, RAD.m)} fill={N.slate} shade={{d: 'M -30 -31 H 30 V -20 H -30 Z M -30 20 H 30 V 31 H -30 Z', fill: N.teal}} />
				<Sh d={rr(-34, -60, 68, 19, RAD.m)} fill={N.slate} />
				<Sh d={rr(-34, 41, 68, 19, RAD.m)} fill={N.slate} />
			</g>
		</Scaled>
	);
};

/**
 * LAUNCH or protocol upgrade: a calendar page with one marked day, beside a short chain of blocks whose newest block
 * is the light one. A date and a chain: no rocket, no arrow, nothing that climbs.
 */
export const LaunchHero: React.FC = () => {
	const px = 77; // page left
	const pw = 288;
	const top = -356;
	const head = 74;
	const cell = 40;
	const gap = 12;
	const gx = px + (pw - (5 * cell + 4 * gap)) / 2;
	const gy = top + head + 22;
	const marked = {row: 1, col: 3};
	const page = rr(px, top, pw, -top - 24, RAD.l);
	const blocks = [
		{x: 297, s: 60, fill: N.silver},
		{x: 367, s: 60, fill: N.silver},
		{x: 437, s: 92, fill: N.offWhite},
	];
	return (
		<>
			<Contact cx={298} rx={262} />
			{/* the stand and the page */}
			<Sh d={rr(px - 16, -26, pw + 32, 26, RAD.m)} fill={N.mid} shade={{d: `M ${px + pw - 40} -30 H ${px + pw + 20} V 4 H ${px + pw - 40} Z`, fill: N.midShade}} />
			<Sh d={page} fill={N.offWhite} shade={{d: `M ${px + pw - 34} ${top - 10} H ${px + pw + 10} V 0 H ${px + pw - 34} Z`, fill: N.offWhiteShade}} />
			{/* the slate header band, clipped to the page, and the page outline again on top */}
			<Clip d={page}>
				<path d={`M ${px - 4} ${top - 4} H ${px + pw + 4} V ${top + head} H ${px - 4} Z`} fill={N.slate} />
				<Ln d={`M ${px} ${top + head} H ${px + pw}`} sw={W.outline} />
			</Clip>
			<Ln d={page} sw={W.outline} />
			{/* binder rings */}
			<Tube d={`M ${px + 72} ${top - 22} V ${top + 22}`} width={13} fill={N.silver} />
			<Tube d={`M ${px + pw - 72} ${top - 22} V ${top + 22}`} width={13} fill={N.silver} />
			{/* the days: flat tiles, one marked in teal */}
			{Array.from({length: 4}, (_, row) =>
				Array.from({length: 5}, (_, col) => {
					const x = gx + col * (cell + gap);
					const y = gy + row * (cell + gap);
					const on = row === marked.row && col === marked.col;
					return on ? <Sh key={`${row}-${col}`} d={rr(x - 5, y - 5, cell + 10, cell + 10, RAD.m)} fill={N.teal} /> : <path key={`${row}-${col}`} d={rr(x, y, cell, cell, RAD.s)} fill={col > 2 && row > 2 ? N.bg : N.silver} />;
				}),
			)}
			{/* the chain: three linked blocks on the ground, the newest one light with a slate mark */}
			<Ln d="M 327 -30 H 480" sw={12} />
			{blocks.map((b) => (
				<Sh key={b.x} d={rr(b.x, -b.s, b.s, b.s, RAD.m)} fill={b.fill} shade={b.fill === N.silver ? {d: `M ${b.x + b.s - 14} ${-b.s - 4} H ${b.x + b.s + 4} V 4 H ${b.x + b.s - 14} Z`, fill: N.silverShade} : undefined} />
			))}
			<path d={rr(437 + 30, -92 + 30, 32, 32, RAD.s)} fill={N.slate} />
		</>
	);
};

/** OPSEC tip (personal security): a phone showing a shield with a check, and a closed padlock. */
export const OpsecHero: React.FC = () => {
	const px = 88; // phone left
	const pw = 216;
	const top = -384;
	const cx = px + pw / 2;
	const shield = `M ${cx} ${top + 90} L ${cx + 66} ${top + 114} V ${top + 164} C ${cx + 66} ${top + 208} ${cx + 36} ${top + 236} ${cx} ${top + 252} C ${cx - 36} ${top + 236} ${cx - 66} ${top + 208} ${cx - 66} ${top + 164} V ${top + 114} Z`;
	const lock = {x: 341, w: 161, h: 136};
	const lcx = lock.x + lock.w / 2;
	return (
		<>
			<Contact cx={296} rx={258} />
			{/* phone */}
			<Sh d={rr(px, top, pw, -top, RAD.l)} fill={N.slate} />
			<Sh d={rr(px + 15, top + 26, pw - 30, -top - 52, RAD.m)} fill={N.offWhite} sw={W.detail} />
			<path d={rr(cx - 22, top + 10, 44, 7, 7 / 2)} fill={N.mid} />
			{/* shield with the teal check */}
			<Sh d={shield} fill={N.silver} shade={{d: `M ${cx} ${top + 70} H ${cx + 80} V ${top + 270} H ${cx} Z`, fill: N.silverShade}} />
			<Tube d={`M ${cx - 29} ${top + 168} L ${cx - 8} ${top + 189} L ${cx + 31} ${top + 140}`} width={12} fill={N.teal} />
			{/* a masked passcode */}
			<Sh d={rr(cx - 70, -108, 140, 44, 44 / 2)} fill={N.bg} sw={W.detail} />
			{[-39, -13, 13, 39].map((dx) => (
				<circle key={dx} cx={cx + dx} cy={-86} r={7} fill={N.ink} />
			))}
			{/* padlock */}
			<Tube d={`M ${lcx - 46} ${-lock.h + 12} V ${-lock.h - 48} A 46 46 0 0 1 ${lcx + 46} ${-lock.h - 48} V ${-lock.h + 12}`} width={20} fill={N.slate} cap="butt" />
			<Sh d={rr(lock.x, -lock.h, lock.w, lock.h, RAD.l)} fill={N.silver} shade={{d: `M ${lock.x + lock.w - 48} ${-lock.h - 10} H ${lock.x + lock.w + 10} V 10 H ${lock.x + lock.w - 48} Z`, fill: N.silverShade}} />
			<path d={circle(lcx, -80, 17)} fill={N.slate} />
			<path d={`M ${lcx - 7} -72 L ${lcx - 13} -34 H ${lcx + 13} L ${lcx + 7} -72 Z`} fill={N.slate} />
		</>
	);
};
