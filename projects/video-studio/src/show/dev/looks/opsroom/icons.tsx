/**
 * Motif icons for the small monitors and the lower third. They extend the icon language of src/show/diagram/icons.tsx
 * (flat fills, near-black outline on top, drawn in a square box) with the security vocabulary this look needs: locks,
 * a shield, network nodes, an alert, a gavel, scales, a calendar, a block stack, a checklist, a broadcast signal.
 * Corners are 4 or 8 box units (ART_GUIDE SL12). The diagram kinds (key, wallet, contract, funds, phone, plugin...) are reused as they are.
 * Generic objects only: no logo, seal, flag or person. No teal: icons carry content, teal is decoration (CV5).
 */
import React from 'react';
import {DiagramIcon} from '../../../diagram/icons';
import type {DiagramKind} from '../../../types';
import {C} from './tokens';
import {circ, rr} from './kit';

export type OwnIcon = 'lockClosed' | 'lockOpen' | 'shield' | 'nodes' | 'alert' | 'gavel' | 'scales' | 'calendar' | 'blocks' | 'checklist' | 'signal';
export type IconName = OwnIcon | DiagramKind;

type G = {sw: number};

const O: React.FC<{d: string; fill: string; sw: number}> = ({d, fill, sw}) => (
	<>
		<path d={d} fill={fill} />
		<path d={d} fill="none" stroke={C.ink} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" />
	</>
);
const L: React.FC<{d: string; sw: number; w?: number; color?: string}> = ({d, sw, w = 1, color = C.ink}) => (
	<path d={d} fill="none" stroke={color} strokeWidth={sw * w} strokeLinejoin="round" strokeLinecap="round" />
);
/** A band with an outline (a shackle): the path stroked twice. */
const B: React.FC<{d: string; sw: number; w: number; fill: string}> = ({d, sw, w, fill}) => (
	<>
		<path d={d} fill="none" stroke={C.ink} strokeWidth={w + 2 * sw} strokeLinejoin="round" strokeLinecap="round" />
		<path d={d} fill="none" stroke={fill} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
	</>
);

const LockBody: React.FC<G> = ({sw}) => (
	<>
		<O d={rr(18, 44, 64, 48, 8)} fill={C.slate} sw={sw} />
		<path d={`${circ(50, 62, 7)} M 46.5 64 H 53.5 L 55 79 H 45 Z`} fill={C.offWhite} />
	</>
);

const LockClosed: React.FC<G> = ({sw}) => (
	<>
		<B d="M 31 50 V 32 A 19 19 0 0 1 69 32 V 50" sw={sw} w={7} fill={C.silver} />
		<LockBody sw={sw} />
	</>
);

/** The shackle is lifted and its free leg hangs clear of the body. */
const LockOpen: React.FC<G> = ({sw}) => (
	<>
		<B d="M 31 50 V 23 A 19 19 0 0 1 69 23 V 31" sw={sw} w={7} fill={C.silver} />
		<LockBody sw={sw} />
	</>
);

const SHIELD = 'M 50 7 L 86 21 V 50 C 86 72 70 87 50 95 C 30 87 14 72 14 50 V 21 Z';
const Shield: React.FC<G & {id: string}> = ({sw, id}) => (
	<>
		<path d={SHIELD} fill={C.silver} />
		<clipPath id={id}>
			<path d={SHIELD} />
		</clipPath>
		<path d="M 50 0 H 100 V 100 H 50 Z" fill={C.silverShadow} clipPath={`url(#${id})`} />
		<path d={SHIELD} fill="none" stroke={C.ink} strokeWidth={sw} strokeLinejoin="round" />
		<L d="M 33 51 L 46 64 L 68 38" sw={sw} w={2.1} />
	</>
);

const Nodes: React.FC<G> = ({sw}) => (
	<>
		<L d="M 50 26 L 20 76 H 80 Z" sw={sw} w={1.3} />
		<O d={circ(50, 26, 16)} fill={C.slate} sw={sw} />
		<O d={circ(20, 76, 13)} fill={C.silver} sw={sw} />
		<O d={circ(80, 76, 13)} fill={C.offWhite} sw={sw} />
	</>
);

const Alert: React.FC<G> = ({sw}) => (
	<>
		<O d="M 50 10 L 93 86 H 7 Z" fill={C.silver} sw={sw} />
		<L d="M 50 38 V 60" sw={sw} w={2.2} />
		<circle cx={50} cy={73} r={5.5} fill={C.ink} />
	</>
);

const Gavel: React.FC<G> = ({sw}) => (
	<>
		<g transform="rotate(-38 50 50)">
			<O d={rr(45, 40, 10, 54, 4)} fill={C.silver} sw={sw} />
			<O d={rr(24, 14, 52, 28, 8)} fill={C.slate} sw={sw} />
			<L d="M 36 14 V 42 M 64 14 V 42" sw={sw} w={0.6} color={C.grey} />
		</g>
		<O d={rr(8, 82, 46, 12, 4)} fill={C.slate} sw={sw} />
	</>
);

const Scales: React.FC<G> = ({sw}) => (
	<>
		<L d="M 50 18 V 82 M 18 28 H 82" sw={sw} w={1.5} />
		<L d="M 18 28 L 7 58 M 18 28 L 29 58 M 82 28 L 71 58 M 82 28 L 93 58" sw={sw} w={0.7} />
		<O d="M 4 58 H 32 A 14 11 0 0 1 4 58 Z" fill={C.silver} sw={sw} />
		<O d="M 68 58 H 96 A 14 11 0 0 1 68 58 Z" fill={C.silver} sw={sw} />
		<O d={rr(30, 82, 40, 11, 4)} fill={C.slate} sw={sw} />
		<O d={circ(50, 17, 6.5)} fill={C.slate} sw={sw} />
	</>
);

const Calendar: React.FC<G> = ({sw}) => (
	<>
		<O d={rr(12, 20, 76, 68, 8)} fill={C.offWhite} sw={sw} />
		<path d="M 12 42 V 28 A 8 8 0 0 1 20 20 H 80 A 8 8 0 0 1 88 28 V 42 Z" fill={C.slate} />
		<path d={rr(12, 20, 76, 68, 8)} fill="none" stroke={C.ink} strokeWidth={sw} strokeLinejoin="round" />
		<L d="M 32 11 V 27 M 68 11 V 27" sw={sw} w={1.6} />
		<O d={rr(40, 52, 21, 21, 4)} fill={C.slate} sw={sw * 0.7} />
		<L d="M 24 58 H 31 M 70 58 H 77 M 24 74 H 31 M 70 74 H 77" sw={sw} w={0.9} color={C.midLine} />
	</>
);

/** A stack of blocks with a new one seated on top (the new block is the dark one, with a plain bar: no arrow). */
const Blocks: React.FC<G> = ({sw}) => (
	<>
		<L d="M 50 30 V 70" sw={sw} w={1.2} />
		<O d={rr(24, 66, 52, 26, 8)} fill={C.silver} sw={sw} />
		<O d={rr(24, 37, 52, 26, 8)} fill={C.silver} sw={sw} />
		<O d={rr(24, 8, 52, 26, 8)} fill={C.slate} sw={sw} />
		<L d="M 39 21 H 61" sw={sw} w={1.3} color={C.offWhite} />
	</>
);

const Checklist: React.FC<G> = ({sw}) => (
	<>
		<O d={rr(18, 8, 64, 84, 8)} fill={C.offWhite} sw={sw} />
		<L d="M 28 28 L 34 34 L 44 22 M 28 50 L 34 56 L 44 44 M 28 72 L 34 78 L 44 66" sw={sw} w={1.25} />
		<L d="M 54 29 H 70 M 54 51 H 70 M 54 73 H 66" sw={sw} w={1} color={C.midLine} />
	</>
);

/** A broadcast point: a dot with a wave on each side (not the stacked arcs of a wireless-network symbol). */
const Signal: React.FC<G> = ({sw}) => (
	<>
		<L d="M 32 32 A 26 26 0 0 0 32 68 M 68 32 A 26 26 0 0 1 68 68" sw={sw} w={1.7} />
		<L d="M 17 18 A 46 46 0 0 0 17 82 M 83 18 A 46 46 0 0 1 83 82" sw={sw} w={1.7} />
		<O d={circ(50, 50, 11)} fill={C.slate} sw={sw} />
	</>
);

const OWN: Record<OwnIcon, React.FC<G & {id: string}>> = {
	lockClosed: LockClosed,
	lockOpen: LockOpen,
	shield: Shield,
	nodes: Nodes,
	alert: Alert,
	gavel: Gavel,
	scales: Scales,
	calendar: Calendar,
	blocks: Blocks,
	checklist: Checklist,
	signal: Signal,
};

const isOwn = (n: IconName): n is OwnIcon => n in OWN;

/**
 * One icon, `size` units square, top-left at (x, y), inside a parent <svg>. `stroke` is the outline weight in the
 * parent's units (stage units on the wall, px in a screen-space graphic).
 */
export const OpsIcon: React.FC<{name: IconName; x: number; y: number; size: number; stroke?: number}> = ({name, x, y, size, stroke = 3.5}) => {
	const id = `opsic${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
	if (!isOwn(name)) {
		// the show's diagram icons draw a 4-unit outline at any size: scale the group so it becomes `stroke`
		const k = stroke / 4;
		return (
			<g transform={`translate(${x} ${y}) scale(${k})`}>
				<DiagramIcon kind={name} x={0} y={0} size={size / k} />
			</g>
		);
	}
	const Icon = OWN[name];
	return (
		<svg x={x} y={y} width={size} height={size} viewBox="0 0 100 100" overflow="visible">
			<Icon sw={(stroke * 100) / size} id={id} />
		</svg>
	);
};
