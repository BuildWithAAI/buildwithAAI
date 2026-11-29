/**
 * Set pieces of the operations desk, in stage units, in the house construction (flat fill, one shadow tone on the
 * lower right, near-black outline on top). Colours are palette tokens only (tokens.ts); corners are 4 / 8 / 16 stage
 * units or fully round (tokens.ts RS).
 *
 *   SmallMonitor   a wall monitor with a lit screen and one motif icon
 *   MonitorWall    the studio wall, the main board and the small monitors around it. On a topic change (§8.2) the
 *                  board wipes and the monitors switch motif one by one, left to right, at monitorSwitchFrame
 *   Console        the anchor desk as a control console: a light worktop with key panels and a tally lamp, a slate
 *                  lip, a light front with bay seams and the hosts' name plates. No microphones stand on it: a
 *                  news desk, not a podcast table (and nothing dark inside a face's clear zone)
 *
 * The chairs are the show's own (src/show/set/props.tsx ChairBack, read-only): Zoo's silver one keeps light behind
 * his dark clothes (CV4b), Badger's taller grey one is the darker shape behind his white head (CV4a).
 */
import React from 'react';
import {ChairBack, OnAirSign} from '../../set/props';
import {monitorSwitchFrame} from '../../studio/wipe';
import type {BackdropState} from '../../studio/types';
import {C, DW, RS, SW} from './tokens';
import {F} from './fonts';
import {Ln, P, rr, type Rect} from './kit';
import {OpsIcon, type IconName} from './icons';
import {Board, SplitBoard} from './backdrops/Board';
import type {ChannelSign} from './backdrops/heroes';
import {MOTIFS} from './motifs';
import {DESK_TOP, PLATE, type Layout} from './studio';

/** A wall monitor: slate housing, lit off-white screen, one icon. The housing is thicker at the foot. */
export const SmallMonitor: React.FC<{r: Rect; icon: IconName}> = ({r, icon}) => {
	const b = 9;
	const foot = 15;
	const sh = r.h - b - foot;
	const sw = r.w - 2 * b;
	const size = Math.min(sh - 14, sw - 20);
	return (
		<g data-part="monitor">
			<P d={rr(r.x, r.y, r.w, r.h, RS.m)} fill={C.slate} />
			<path d={rr(r.x + b, r.y + b, sw, sh, RS.s)} fill={C.offWhite} />
			<rect x={r.x + r.w / 2 - 12} y={r.y + r.h - foot / 2 - 2.5} width={24} height={5} rx={2.5} fill={C.grey} />
			<OpsIcon name={icon} x={r.x + r.w / 2 - size / 2} y={r.y + b + (sh - size) / 2} size={size} stroke={SW} />
		</g>
	);
};

export type WallProps = {
	layout: Layout;
	/** The topic on air, and the one it wipes from (§8.2). */
	backdrop: BackdropState;
	/** A card is up: the board drops its picture (the echoes and the monitors stay). */
	heroHidden?: boolean;
	sign: ChannelSign;
	/** Stage x -> the stage x of the nearest whole screen px (the wipe's edge). */
	snap?: (x: number) => number;
	onAir: boolean;
	/** A story graphic drawn on the main board in place of the picture (stage units). */
	graphic?: React.ReactNode;
	/** Monitor groups left dark (wall only): a card on that side covers most of them, so no piece of one peeks out. */
	hidden?: ReadonlyArray<'L' | 'R' | 'R2' | 'top'>;
};

/** Where each group of monitors starts in the topic's motif list, so neighbouring monitors never repeat. */
const MOTIF_START: Record<string, number> = {L: 0, R: 3, R2: 6, top: 6};

/** Monitor i's place in the left-to-right order the motif switch follows (§8.2). */
const switchOrder = (monitors: Layout['monitors']): number[] => {
	const byX = monitors.map((m, i) => ({i, x: m.x, y: m.y})).sort((a, b) => a.x - b.x || a.y - b.y);
	const rank: number[] = [];
	byX.forEach((m, k) => (rank[m.i] = k));
	return rank;
};

/** The wall behind the anchors: the studio wall, the main board and the small monitors. */
export const MonitorWall: React.FC<WallProps> = ({layout, backdrop, heroHidden, sign, snap, onAir, graphic, hidden = []}) => {
	const {to, from, local} = backdrop;
	const seen: Record<string, number> = {};
	const order = switchOrder(layout.monitors);
	// the channel's sign hides the disc but for two stray arcs: the neutral backdrop has none (Screen)
	const disc = !graphic;
	return (
		<g data-part="wall">
			<rect x={-4000} y={-3000} width={8000} height={3400} fill={C.wall} />
			{layout.rail ? (
				<SplitBoard rect={layout.board} rail={layout.rail} pictureHorizon={layout.pictureHorizon} slot={layout.slot} horizon={layout.horizon} backdrop={backdrop} heroHidden={heroHidden} sign={sign} snap={snap} echo={layout.echo} disc={disc}>
					{graphic}
				</SplitBoard>
			) : (
				<Board rect={layout.board} horizon={layout.horizon} slot={layout.slot} backdrop={backdrop} heroHidden={heroHidden} sign={sign} snap={snap} echo={layout.echo} disc={disc}>
					{graphic}
				</Board>
			)}
			{layout.monitors.map((m, i) => {
				const k = seen[m.group] ?? 0;
				seen[m.group] = k + 1;
				// each monitor keeps the old topic's motif until its own switch frame (a hard switch, no fade)
				const topic = from !== null && from !== to && local < monitorSwitchFrame(order[i], layout.monitors.length) ? from : to;
				const motifs = MOTIFS[topic];
				if (hidden.includes(m.group)) return null;
				return <SmallMonitor key={i} r={m} icon={motifs[(MOTIF_START[m.group] + k) % motifs.length]} />;
			})}
			{layout.onAir ? <OnAirSign x={layout.onAir.x} y={layout.onAir.y} h={layout.onAir.h} on={onAir} /> : null}
		</g>
	);
};

export const Chairs: React.FC<{layout: Layout; zoo: boolean; badger: boolean}> = ({layout, zoo, badger}) => (
	<>
		{zoo ? <ChairBack r={layout.zooChair} fill={C.silver} shade={C.silverShadow} bottom={DESK_TOP + 4} /> : null}
		{badger ? <ChairBack r={layout.badgerChair} fill={C.grey} shade={C.greyShadow} bottom={DESK_TOP + 4} /> : null}
	</>
);

const WORKTOP = 50;
const LIP = 28;
/** Where a host's name plate hangs on the front (below the lip). */
const PLATE_Y = PLATE.y;

/** The console front's two finishes: the light one (the look's own) and the darker equipment grey (the alternative). */
export type Front = 'silver' | 'steel';
const FRONT: Record<Front, {fill: string; shade: string}> = {
	silver: {fill: C.silver, shade: C.silverShadow},
	steel: {fill: C.steel, shade: C.steelShadow},
};

export type ConsoleProps = {
	layout: Layout;
	zoo: boolean;
	badger: boolean;
	onAir: boolean;
	front?: Front;
	/**
	 * Draw the console's dressing under the lower third's place: the hosts' name plates and the worktop's key panels.
	 * Off while a full lower third is up (it names the story and covers that part of the console; nothing peeks out).
	 */
	plates?: boolean;
};

/**
 * The console. Front view: the worktop is a shallow light band (we look slightly down on it), then the slate lip,
 * then the front. A flat contact shadow lies on the worktop under each host (CV4a, LS4): Badger's white chest
 * meets a darker shape, never the light worktop.
 */
export const Console: React.FC<ConsoleProps> = ({layout, zoo, badger, onAir, front = 'silver', plates = true}) => {
	const {x0, x1, keys, tally, seams} = layout.console;
	const w = x1 - x0;
	const top = DESK_TOP;
	const lipY = top + WORKTOP - 4;
	const frontY = lipY + LIP - 4;
	const worktop = `M ${x0} ${top} H ${x1} V ${top + WORKTOP} H ${x0} Z`;
	const contact = [zoo ? `M -168 ${top} a 168 22 0 1 0 336 0 Z` : '', badger ? `M ${layout.badgerX - 118} ${top} a 118 20 0 1 0 236 0 Z` : ''].join(' ');
	const f = FRONT[front];
	return (
		<g data-part="console">
			{/* front: one shadow band at the foot, bay seams */}
			<P d={`M ${x0} ${frontY} H ${x1} V 60 H ${x0} Z`} fill={f.fill} shade={{d: `M ${x0} -96 H ${x1} V 80 H ${x0} Z`, fill: f.shade}} />
			{seams.map((x) => (
				<Ln key={x} d={`M ${x} ${frontY + 4} V 40`} w={DW} />
			))}
			{/* worktop with the contact shadows */}
			<P d={worktop} fill={C.silver} shade={contact.trim() ? {d: contact, fill: C.silverShadow} : undefined} />
			{(plates ? keys : []).map((k) => (
				<g key={k.x}>
					<P d={rr(k.x, top + 15, k.w, 24, RS.m)} fill={C.slate} sw={DW} />
					{Array.from({length: Math.floor((k.w - 24) / 22)}, (_, i) => (
						<rect key={i} x={k.x + 14 + i * 22} y={top + 21.5} width={14} height={11} rx={RS.s} fill={i % 5 === 2 ? C.grey : C.silver} />
					))}
				</g>
			))}
			{/* the tally lamp: lit teal while the desk is on air (decoration-size accent) */}
			{tally !== null ? (
				<>
					<P d={rr(tally, top - 26, 58, 30, RS.m)} fill={C.slate} sw={DW} />
					<circle cx={tally + 29} cy={top - 11} r={8} fill={onAir ? C.teal : C.grey} stroke={C.ink} strokeWidth={DW} />
				</>
			) : null}
			{/* lip */}
			<P d={rr(x0, lipY, w, LIP, LIP / 2)} fill={C.slate} />
			{layout.console.plates && plates ? (
				<>
					{zoo ? <Plate x={0} y={PLATE_Y} w={PLATE.zoo} name="Zoo" /> : null}
					{badger ? <Plate x={layout.badgerX} y={PLATE_Y} w={PLATE.badger} name="Badger" /> : null}
				</>
			) : null}
		</g>
	);
};

/** A host's name plate on the console front (names keep their case: "Zoo", never upper-cased). */
const Plate: React.FC<{x: number; y: number; w: number; name: string}> = ({x, y, w, name}) => (
	<g data-part="nameplate">
		<P d={rr(x - w / 2, y, w, PLATE.h, RS.m)} fill={C.slate} />
		<text x={x} y={y + 25} textAnchor="middle" dominantBaseline="central" fontFamily={F.heading} fontWeight={900} fontSize={29} letterSpacing={0.6} fill={C.offWhite}>
			{name}
		</text>
	</g>
);
