/**
 * The story pictures. Each is ONE generic object drawn in the same hero box (HERO.w x HERO.h local units), standing on
 * the box's bottom edge with one flat contact shadow, in the same construction as the characters and props: a few big
 * flat shapes, one shadow tone per colour on the lower right (key light upper left), near-black outline on top.
 * Generic imagery only: a vault, a columned front, a network, a phone with a shield. No real building, logo, seal,
 * flag, map or person, and nothing redrawn from anyone's picture. No arrows that point up: this channel makes no
 * price calls, and a rising arrow on a crypto channel reads as one.
 *
 * <Echo/> is the same topic as one pale silhouette on the horizon of the calm screen (the ground's tone on the sky,
 * no outline): a lock, a column, linked nodes, a shield. It is what changes behind the anchors and in Badger's shot.
 *
 * The neutral sign carries the channel's name (`sign.name`, from resolveChannelName; null: no name lines) measured
 * in the scene's language.
 */
import React from 'react';
import {fontFor} from '../../../../episode/i18n/fonts';
import {measureFor} from '../../../../episode/text/measure';
import type {Lang} from '../../../../episode/types';
import {C, DW, RS, SW, type Topic} from '../tokens';
import {Band, circ, crescent, Ln, P, rr, useStrokeScale} from '../kit';
import {HERO} from '../studio';

const W = HERO.w;
const H = HERO.h;

/** The flat contact shadow under a hero (the ground is the background grey, so its one shadow tone is CV2's). */
const Contact: React.FC<{cx: number; rx: number}> = ({cx, rx}) => <ellipse cx={cx} cy={H - 2} rx={rx} ry={12} fill={C.bgShadow} />;

const rightOf = (x: number) => `M ${x} -40 H ${W + 60} V ${H + 40} H ${x} Z`;

/** The channel wordmark's one style (src/branding/marks/Lockups.tsx ShowChannelName): Montserrat 800, 0.08em tracking. */
const NAME = {weight: 800, tracking: 0.08} as const;

/**
 * NEUTRAL: the channel's own sign. The name (CHANNEL_IDENTITY, in the branding kit's wordmark style) on two lines,
 * its lamp, and what the desk covers.
 */
const Neutral: React.FC<{sign: ChannelSign}> = ({sign}) => {
	const [first, ...rest] = (sign.name ?? '').split(' ');
	const second = rest.join(' ');
	const size = 74;
	const font = fontFor(sign.lang, 'heading', NAME.weight);
	const measure = measureFor(font);
	const secondW = measure(second, size) + second.length * NAME.tracking * size;
	const f = useStrokeScale();
	const line = (y: number, text: string) => (
		<text x={50} y={y} dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={NAME.weight} fontSize={size} letterSpacing={NAME.tracking * size} fill={C.offWhite}>
			{text}
		</text>
	);
	return (
		<g>
			<Contact cx={245} rx={236} />
			<P d={rr(48, 392, 394, 38, RS.m)} fill={C.silver} shade={{d: rightOf(360), fill: C.silverShadow}} />
			<P d={rr(8, 96, 474, 304, RS.l)} fill={C.slate} />
			<path d={rr(26, 114, 438, 268, RS.m)} fill="none" stroke={C.graphite} strokeWidth={DW * 1.5 * f} />
			{sign.name ? (
				<>
					{line(180, first)}
					{line(262, second)}
					<circle cx={50 + secondW + 32} cy={264} r={18} fill={C.teal} stroke={C.ink} strokeWidth={SW * f} />
				</>
			) : null}
			<rect x={50} y={316} width={390} height={4} fill={C.grey} />
			<text x={50} y={349} dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={800} fontSize={29.5} letterSpacing={3.2} fill={C.silver}>
				CRYPTO · OPSEC
			</text>
		</g>
	);
};

/** A coin: a slate rim around a silver face with one plain mark (no currency sign). The rim keeps it visible small. */
const Coin: React.FC<{cx: number; cy: number; r: number}> = ({cx, cy, r}) => (
	<g>
		<P d={circ(cx, cy, r)} fill={C.slate} sw={DW} />
		<circle cx={cx} cy={cy} r={r * 0.66} fill={C.silver} />
		<rect x={cx - r * 0.2} y={cy - r * 0.2} width={r * 0.4} height={r * 0.4} fill={C.slate} />
	</g>
);

/** HACK: an open vault. The round door stands open, the inside is dark and empty, a few coins lie outside. */
const Vault: React.FC = () => {
	const door = {cx: 121, cy: 214, r: 118};
	const hole = {cx: 312, cy: 214};
	const bolts = Array.from({length: 8}, (_, i) => {
		const a = (i * Math.PI) / 4 + Math.PI / 8;
		return {x: door.cx + Math.cos(a) * 100, y: door.cy + Math.sin(a) * 100};
	});
	const spokes = [90, 210, 330].map((deg) => {
		const a = (deg * Math.PI) / 180;
		return `M ${door.cx} ${door.cy} L ${door.cx + Math.cos(a) * 40} ${door.cy + Math.sin(a) * 40}`;
	});
	const f = useStrokeScale();
	return (
		<g>
			<Contact cx={250} rx={246} />
			<P d={rr(150, 394, 328, 36, RS.m)} fill={C.slate} />
			<P d={rr(158, 38, 312, 364, RS.l)} fill={C.steel} shade={{d: rightOf(402), fill: C.steelShadow}} />
			{/* the opening: a silver collar around a dark, empty inside with two bare shelves */}
			<P
				d={circ(hole.cx, hole.cy, 130)}
				fill={C.silver}
				shade={{
					d: crescent(hole.cx, hole.cy, 130, 0.14),
					fill: C.silverShadow,
					evenodd: true,
				}}
			/>
			<P
				d={circ(hole.cx, hole.cy, 104)}
				fill={C.slate}
				shade={{
					d: 'M 190 184 H 440 V 196 H 190 Z M 190 250 H 440 V 262 H 190 Z',
					fill: C.base,
				}}
			/>
			{/* hinges, then the door swung fully open: its inside face with the bolt ring and the hand wheel */}
			<P d={rr(204, 148, 58, 26, RS.s)} fill={C.slate} />
			<P d={rr(204, 254, 58, 26, RS.s)} fill={C.slate} />
			<P
				d={circ(door.cx, door.cy, door.r)}
				fill={C.silver}
				shade={{
					d: crescent(door.cx, door.cy, door.r, 0.16),
					fill: C.silverShadow,
					evenodd: true,
				}}
			/>
			<P d={circ(door.cx, door.cy, 82)} fill={C.offWhite} sw={DW} />
			{bolts.map((b, i) => (
				<circle key={i} cx={b.x} cy={b.y} r={8} fill={C.slate} />
			))}
			{spokes.map((d, i) => (
				<Band key={i} d={d} w={8} fill={C.silver} sw={DW} />
			))}
			<circle cx={door.cx} cy={door.cy} r={44} fill="none" stroke={C.ink} strokeWidth={15 + 2 * DW * f} />
			<circle cx={door.cx} cy={door.cy} r={44} fill="none" stroke={C.slate} strokeWidth={15} />
			<P d={circ(door.cx, door.cy, 15)} fill={C.silver} sw={DW} />
			{/* what is left: three coins on the floor in front of the door */}
			<Coin cx={104} cy={400} r={24} />
			<Coin cx={22} cy={406} r={20} />
			<Coin cx={58} cy={394} r={30} />
		</g>
	);
};

/** COURTS: a columned front on three steps (a generic courthouse; the pediment is plain: no seal, no lettering). */
const Court: React.FC = () => {
	const cols = [104, 198, 292, 386];
	return (
		<g>
			<Contact cx={245} rx={246} />
			{/* the porch behind the columns, with its dark door; the steps are drawn over their feet */}
			<P d="M 70 146 H 420 V 352 H 70 Z" fill={C.steel} />
			<P d={rr(218, 222, 54, 134, RS.s)} fill={C.slate} sw={DW} />
			<P d={rr(4, 396, 482, 34, RS.s)} fill={C.silver} shade={{d: rightOf(400), fill: C.silverShadow}} />
			<P d={rr(28, 368, 434, 32, RS.s)} fill={C.silver} shade={{d: rightOf(388), fill: C.silverShadow}} />
			<P d={rr(52, 340, 386, 32, RS.s)} fill={C.silver} shade={{d: rightOf(376), fill: C.silverShadow}} />
			{cols.map((cx) => (
				<g key={cx}>
					<P d={`M ${cx - 20} 160 H ${cx + 20} V 334 H ${cx - 20} Z`} fill={C.offWhite} shade={{d: rightOf(cx + 6), fill: C.offWhiteShadow}} />
					<P d={rr(cx - 28, 148, 56, 18, RS.s)} fill={C.offWhite} />
					<P d={rr(cx - 28, 326, 56, 18, RS.s)} fill={C.offWhite} />
				</g>
			))}
			<P d="M 26 124 L 245 22 L 464 124 Z" fill={C.silver} shade={{d: 'M 245 0 L 500 118 V 140 H 245 Z', fill: C.silverShadow}} />
			<P d="M 104 106 L 245 46 L 386 106 Z" fill={C.offWhite} sw={DW} />
			<P d={rr(44, 114, 402, 38, RS.s)} fill={C.silver} shade={{d: rightOf(380), fill: C.silverShadow}} />
		</g>
	);
};

/**
 * LAUNCH: a network around a stack of blocks. A new block is being seated on the stack (two guide pins show where it
 * lands) and one new node is joining the network. Nothing in it points up.
 */
const Network: React.FC = () => {
	const hub = {x: 245, y: 236};
	const n = {
		a: {x: 70, y: 160, r: 34},
		b: {x: 420, y: 150, r: 34},
		c: {x: 46, y: 314, r: 30},
		d: {x: 444, y: 314, r: 30},
		e: {x: 150, y: 392, r: 34},
		f: {x: 340, y: 392, r: 34},
	};
	const block = (y: number) => rr(hub.x - 74, y, 148, 50, RS.m);
	return (
		<g>
			<Contact cx={245} rx={176} />
			{/* links first, from the stack's edge (never through the gaps between its blocks); the new node's link is two
			    separate dashes: it is still joining */}
			<Ln d={`M ${hub.x - 70} 188 L ${n.a.x} ${n.a.y} M ${hub.x - 70} 290 L ${n.c.x} ${n.c.y} M ${hub.x + 70} 290 L ${n.d.x} ${n.d.y} M ${hub.x - 40} 314 L ${n.e.x} ${n.e.y} M ${hub.x + 40} 314 L ${n.f.x} ${n.f.y}`} w={6} />
			<Ln d={`M ${n.a.x} ${n.a.y} L ${n.c.x} ${n.c.y} L ${n.e.x} ${n.e.y} L ${n.f.x} ${n.f.y} L ${n.d.x} ${n.d.y}`} w={6} />
			<Ln d="M 334 190 L 348 184 M 362 177 L 376 171" w={6} />
			<P
				d={circ(n.a.x, n.a.y, n.a.r)}
				fill={C.silver}
				shade={{
					d: crescent(n.a.x, n.a.y, n.a.r),
					fill: C.silverShadow,
					evenodd: true,
				}}
			/>
			<P
				d={circ(n.c.x, n.c.y, n.c.r)}
				fill={C.offWhite}
				shade={{
					d: crescent(n.c.x, n.c.y, n.c.r),
					fill: C.offWhiteShadow,
					evenodd: true,
				}}
			/>
			<P
				d={circ(n.d.x, n.d.y, n.d.r)}
				fill={C.silver}
				shade={{
					d: crescent(n.d.x, n.d.y, n.d.r),
					fill: C.silverShadow,
					evenodd: true,
				}}
			/>
			<P
				d={circ(n.e.x, n.e.y, n.e.r)}
				fill={C.steel}
				shade={{
					d: crescent(n.e.x, n.e.y, n.e.r),
					fill: C.steelShadow,
					evenodd: true,
				}}
			/>
			<P
				d={circ(n.f.x, n.f.y, n.f.r)}
				fill={C.steel}
				shade={{
					d: crescent(n.f.x, n.f.y, n.f.r),
					fill: C.steelShadow,
					evenodd: true,
				}}
			/>
			{/* the new node: an open ring with a plus */}
			<P d={circ(n.b.x, n.b.y, n.b.r)} fill={C.offWhite} />
			<Ln d={`M ${n.b.x - 15} ${n.b.y} H ${n.b.x + 15} M ${n.b.x} ${n.b.y - 15} V ${n.b.y + 15}`} w={8} />
			{/* the stack: three seated blocks, and the new one coming down onto its two guide pins */}
			{[268, 212, 156].map((y) => (
				<P key={y} d={block(y)} fill={C.silver} shade={{d: rightOf(hub.x + 44), fill: C.silverShadow}} />
			))}
			<Ln d={`M ${hub.x - 44} 132 V 152 M ${hub.x + 44} 132 V 152`} w={7} />
			<P d={block(72)} fill={C.slate} />
			<rect x={hub.x - 50} y={93} width={100} height={8} rx={4} fill={C.offWhite} />
		</g>
	);
};

const SHIELD = 'M 350 168 L 452 204 V 290 C 452 352 404 392 350 414 C 296 392 248 352 248 290 V 204 Z';

/** OPSEC: a phone with a locked screen behind a shield with a tick, and a key on the ground. */
const PhoneShield: React.FC = () => {
	const f = useStrokeScale();
	return (
		<g>
			<Contact cx={250} rx={236} />
			<P d={rr(112, 30, 208, 396, RS.l)} fill={C.slate} />
			<P d={rr(128, 62, 176, 320, RS.m)} fill={C.offWhite} sw={DW} />
			<Ln d="M 196 46 H 236" w={6} color={C.grey} />
			{/* lock screen: a padlock and four entry dots */}
			<Band d="M 190 150 V 128 A 26 26 0 0 1 242 128 V 150" w={9} fill={C.silver} sw={DW} />
			<P d={rr(174, 146, 84, 66, RS.m)} fill={C.slate} sw={DW} />
			<circle cx={216} cy={179} r={9} fill={C.offWhite} />
			{[150, 176, 202, 228].map((x) => (
				<circle key={x} cx={x} cy={258} r={9} fill={C.ink} />
			))}
			{/* the shield in front */}
			<P d={SHIELD} fill={C.silver} shade={{d: 'M 350 100 H 520 V 460 H 350 Z', fill: C.silverShadow}} />
			<Ln d="M 304 290 L 338 324 L 398 252" w={20} />
			{/* a key on the floor */}
			<P d="M 34 398 H 96 V 414 H 80 V 426 H 66 V 414 H 58 V 422 H 46 V 414 H 34 Z" fill={C.slate} sw={DW} />
			<P d={circ(22, 406, 20)} fill={C.silver} sw={DW} />
			<circle cx={22} cy={406} r={7} fill={C.bg} stroke={C.ink} strokeWidth={DW * f} />
		</g>
	);
};

/** The channel's name on the neutral sign (null: none) and the language it is measured in. */
export type ChannelSign = {name: string | null; lang: Lang};

const HEROES: Record<Topic, React.FC<{sign: ChannelSign}>> = {
	neutral: Neutral,
	hack: Vault,
	courts: Court,
	launch: Network,
	opsec: PhoneShield,
};

/** The story picture of a topic, drawn in the hero box at (0, 0). */
export const Hero: React.FC<{topic: Topic; sign: ChannelSign}> = ({topic, sign}) => {
	const Pic = HEROES[topic];
	return <Pic sign={sign} />;
};

/**
 * The topic's pale echo: one silhouette up to 84 x 150 stage units, centred on x and rising from the horizon. One
 * tone only (the ground's grey on the off-white sky, delta L* 5) with sky-coloured cut-outs: no outline, no shadow,
 * so it may stand inside a face's clear zone. The neutral backdrop has none.
 */
type EchoProps = {x: number; horizon: number};
const tone = C.bg;
const cut = C.offWhite;

/** An open padlock: the shackle's free leg hangs clear of the body. */
const LockEcho: React.FC<EchoProps> = ({x, horizon: h}) => (
	<g data-part="echo">
		<path d={`M ${x - 23} ${h - 74} V ${h - 110} A 23 23 0 0 1 ${x + 23} ${h - 110} V ${h - 96}`} fill="none" stroke={tone} strokeWidth={15} strokeLinecap="round" />
		<path d={rr(x - 41, h - 78, 82, 90, RS.m)} fill={tone} />
		<path d={`${circ(x, h - 46, 9)} M ${x - 5} ${h - 42} H ${x + 5} L ${x + 7} ${h - 20} H ${x - 7} Z`} fill={cut} />
	</g>
);

/** One fluted column. */
const ColumnEcho: React.FC<EchoProps> = ({x, horizon: h}) => (
	<g data-part="echo">
		<path d={`${rr(x - 41, h - 148, 82, 18, RS.s)} M ${x - 27} ${h - 132} H ${x + 27} V ${h - 12} H ${x - 27} Z ${rr(x - 41, h - 16, 82, 26, RS.s)}`} fill={tone} />
		<path d={`M ${x - 9} ${h - 122} V ${h - 26} M ${x + 9} ${h - 122} V ${h - 26}`} fill="none" stroke={cut} strokeWidth={5} strokeLinecap="round" />
	</g>
);

/** Three linked nodes. */
const NodesEcho: React.FC<EchoProps> = ({x, horizon: h}) => (
	<g data-part="echo">
		<path d={`M ${x} ${h - 118} L ${x - 23} ${h - 34} H ${x + 23} Z`} fill="none" stroke={tone} strokeWidth={9} strokeLinejoin="round" />
		<path d={`${circ(x, h - 118, 25)} ${circ(x - 23, h - 34, 19)} ${circ(x + 23, h - 34, 19)}`} fill={tone} />
	</g>
);

/** A shield with a tick. */
const ShieldEcho: React.FC<EchoProps> = ({x, horizon: h}) => (
	<g data-part="echo">
		<path d={`M ${x} ${h - 146} L ${x + 41} ${h - 130} V ${h - 84} C ${x + 41} ${h - 50} ${x + 22} ${h - 26} ${x} ${h - 14} C ${x - 22} ${h - 26} ${x - 41} ${h - 50} ${x - 41} ${h - 84} V ${h - 130} Z`} fill={tone} />
		<path d={`M ${x - 18} ${h - 82} L ${x - 5} ${h - 68} L ${x + 19} ${h - 100}`} fill="none" stroke={cut} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
	</g>
);

/** Every topic names its echo (null: none); a new topic does not typecheck until it has one. */
export const ECHOES: Record<Topic, React.FC<EchoProps> | null> = {
	neutral: null,
	hack: LockEcho,
	courts: ColumnEcho,
	launch: NodesEcho,
	opsec: ShieldEcho,
};

export const Echo: React.FC<{topic: Topic} & EchoProps> = ({topic, x, horizon}) => {
	const E = ECHOES[topic];
	return E ? <E x={x} horizon={horizon} /> : null;
};
