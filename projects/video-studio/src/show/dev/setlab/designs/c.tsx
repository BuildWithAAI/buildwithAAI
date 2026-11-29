/**
 * Design C: THE SAFE-DIAL DESK (round D, designer C). Owner of this file: designer C.
 *
 * Owner, 2026-11-29: "I want color, I want a newscaster room like how News stations have. I want a desk with a
 * broadcasting background. I want badger sitting right next to me." This set keeps every news-set convention (one
 * anchor desk, a lit backdrop, a lighting rig, a story monitor) and gives it ideas that only fit this show: a deadpan
 * host and his dog who cover crypto and security news.
 *
 * The two ideas:
 *  1. THE DIAL. Behind the pair hangs a giant safe-dial ring (a combination-lock dial, drawn flat: a cobalt band with
 *     off-white ticks and one amber index at the top). Its calm cream face sits right behind the host's dark hair and
 *     jacket. The tick ring turns very slowly (the set's one quiet motion).
 *  2. TWO CO-ANCHOR SEATS. The dog has his own tall plum chair, so his head sits beside the host's, and each anchor has
 *     a plate on the desk front with his own icon instead of a name: a jellyfish for the host (his lapel pin) and a paw
 *     for the dog. No letters in the set.
 *
 * Layers (far to near, lighter and calmer with distance):
 *  - FAR: a wall of big hexagonal backlit tiles in periwinkle; the tiles inside the rig's light cones are a step
 *    lighter (light as hard-edged cells, no soft falloff). On the push-in it scales back a little (parallax).
 *  - MIDDLE: the dial, cobalt pillars with stepped backlit keyhole windows, the story monitor, the lighting truss.
 *  - NEAR: the two chairs and the anchor desk (cream top, amber lip, deep teal front, house-teal light strip, the plates).
 * House rules: flat opaque fills, near-black outlines, hard edges; no gradients, blur, filters or opacity.
 *
 * Stage units: Zoo's ground point is (0, 0), y down, Zoo 900 tall. The desk top's back edge is y -545, as in production.
 */
import React from 'react';
import {BRAND} from '../../../../characters/palette';
import type {LabFrame, Rect, SetDesign} from '../types';

/** Palette: seven set colours plus the house near-black, off-white and teal. */
const T = {
	ground: '#151A3F', // night indigo: ceiling, floor, frame ground, the gaps between wall tiles, monitor bezel
	hex: '#6F86D6', // periwinkle: the far tile wall
	seam: '#5C72C6', // the seams between tiles (one step darker)
	hexLit: '#8DA2E6', // the light cones on the wall: outer step
	hexLit2: '#AEBFF3', // the light cones: inner step
	cobalt: '#283C9C', // cobalt: pillars, dial band, truss, the host's chair shell
	cream: '#F6E6C6', // cream: the dial face, the host's cushion, keyhole cores, the desk top, plates
	amber: '#F6A531', // the warm accent: dial index, lamp lenses, desk lip, monitor tab
	plum: '#6A2C7E', // plum: the dog's chair, the paw
	deskTeal: '#11666E', // deep teal: the desk front
	ink: BRAND.nearBlack,
	offWhite: BRAND.offWhite,
	teal: BRAND.teal,
} as const;

const OUT = 3.5;
const DETAIL = 2.25;
const DESK_TOP = -545;
const BADGER = {x: 340, y: -360};
/** The pair's centre line: half way between Zoo's head centre (-9) and Badger's (340 - 4). */
const C = 165;
/** The dial: centre and radii (stage units). */
const DIAL = {x: C, y: -790, outer: 340, inner: 282};

type Fmt = 'landscape' | 'vertical';

// ----------------------------------------------------------------------------------------------------- far wall

/** Lamp x positions on the truss, per format. Each throws a flat cone down the tile wall. */
const LAMPS: Record<Fmt, number[]> = {
	landscape: [-640, -330, C, 660, 960],
	vertical: [-200, 530],
};
const TRUSS_Y: Record<Fmt, number> = {landscape: -1215, vertical: -1410};

/**
 * The far wall: big hexagonal tiles (a quiet "secure mesh"), one calm periwinkle with seams one step darker, and the
 * rig's light drawn on it as flat stepped cones (two hard-edged steps, no soft falloff).
 */
const HexWall: React.FC<{fmt: Fmt; f: LabFrame}> = ({fmt, f}) => {
	const r = 118;
	const gap = 6;
	const dx = r * 1.5;
	const dy = r * Math.sqrt(3);
	const x0 = -1400;
	const x1 = 1800;
	const y0 = TRUSS_Y[fmt] - 160;
	const y1 = -200;
	const rr = r - gap / 2;
	const tiles: string[] = [];
	let col = 0;
	for (let x = x0; x < x1; x += dx, col++) {
		const off = col % 2 ? dy / 2 : 0;
		for (let y = y0 + off; y < y1; y += dy) {
			const pts = [0, 1, 2, 3, 4, 5].map((k) => `${(x + rr * Math.cos((k * Math.PI) / 3)).toFixed(1)} ${(y + rr * Math.sin((k * Math.PI) / 3)).toFixed(1)}`);
			tiles.push(`M ${pts.join(' L ')} Z`);
		}
	}
	const top = TRUSS_Y[fmt] + 58;
	const cone = (lx: number, w0: number, spread: number) => `M ${lx - w0} ${top} H ${lx + w0} L ${lx + w0 + spread} ${DESK_TOP} H ${lx - w0 - spread} Z`;
	// parallax on the push-in: the far wall scales back about the push anchor (stage units)
	const ax = (f.cam.pushAnchor.x - f.cam.tx) / f.cam.S;
	const ay = (f.cam.pushAnchor.y - f.cam.ty) / f.cam.S;
	const k = 1 / Math.sqrt(f.push);
	return (
		<g data-part="hexWall" transform={`translate(${ax} ${ay}) scale(${k}) translate(${-ax} ${-ay})`}>
			<rect x={x0 - 200} y={y0 - 200} width={x1 - x0 + 400} height={y1 - y0 + 600} fill={T.seam} />
			<path d={tiles.join(' ')} fill={T.hex} />
			{LAMPS[fmt].map((lx) => (
				<g key={lx}>
					<path d={cone(lx, 26, 190)} fill={T.hexLit} />
					<path d={cone(lx, 12, 80)} fill={T.hexLit2} />
				</g>
			))}
		</g>
	);
};

// ---------------------------------------------------------------------------------------------------- middle

/** A keyhole: a circle over a tapering foot. (cx, cy) is the circle's centre. */
const keyhole = (cx: number, cy: number, r: number) => {
	const footTop = cy + r * 0.55;
	const footBottom = cy + r * 2.6;
	const a = Math.asin(0.55);
	const sx = r * Math.cos(a);
	return `M ${cx - sx} ${footTop} A ${r} ${r} 0 1 1 ${cx + sx} ${footTop} L ${cx + r * 0.75} ${footBottom} H ${cx - r * 0.75} Z`;
};

/** A cobalt pillar with backlit keyhole windows (stepped light: teal rim, cream core). */
const KeyPillar: React.FC<{x: number; w: number; top: number; holes: number}> = ({x, w, top, holes}) => {
	const h = DESK_TOP + 120 - top;
	const r = w * 0.2;
	const step = (h - 80) / holes;
	return (
		<g data-part="keyPillar">
			<rect x={x} y={top} width={w} height={h} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
			<rect x={x + 14} y={top + 14} width={w - 28} height={10} fill={T.amber} />
			{Array.from({length: holes}, (_, i) => {
				const cy = top + 60 + step * i + r * 1.3;
				return (
					<g key={i}>
						<path d={keyhole(x + w / 2, cy, r * 1.45)} fill={T.teal} stroke={T.ink} strokeWidth={DETAIL} />
						<path d={keyhole(x + w / 2, cy + r * 0.12, r * 0.85)} fill={T.cream} />
					</g>
				);
			})}
		</g>
	);
};

/** The truss with its lamps, over a night-indigo ceiling. */
const Rig: React.FC<{fmt: Fmt}> = ({fmt}) => {
	const y = TRUSS_Y[fmt];
	const x0 = -1500;
	const x1 = 1900;
	const struts: string[] = [];
	for (let x = x0; x < x1; x += 56) struts.push(`M ${x} ${y - 34} L ${x + 28} ${y - 4} L ${x + 56} ${y - 34}`);
	return (
		<g data-part="rig">
			<rect x={x0} y={y - 1200} width={x1 - x0} height={1166} fill={T.ground} />
			<rect x={x0} y={y - 40} width={x1 - x0} height={8} fill={T.cobalt} />
			<rect x={x0} y={y - 6} width={x1 - x0} height={8} fill={T.cobalt} />
			<path d={struts.join(' ')} fill="none" stroke={T.cobalt} strokeWidth={4} />
			{LAMPS[fmt].map((lx) => (
				<g key={lx}>
					<rect x={lx - 7} y={y} width={14} height={16} fill={T.cobalt} stroke={T.ink} strokeWidth={DETAIL} />
					<path d={`M ${lx - 30} ${y + 14} H ${lx + 30} L ${lx + 22} ${y + 50} H ${lx - 22} Z`} fill={T.cobalt} stroke={T.ink} strokeWidth={DETAIL} />
					<rect x={lx - 20} y={y + 50} width={40} height={9} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
				</g>
			))}
		</g>
	);
};

/** The safe dial behind the pair: cream face, cobalt band, turning ticks, a fixed amber index at the top. */
const Dial: React.FC<{f: LabFrame}> = ({f}) => {
	const {x, y, outer, inner} = DIAL;
	// one degree every 2 seconds: visible over a shot, never busy
	const turn = (f.frame / f.fps) * 0.5;
	const ticks: string[] = [];
	const major: string[] = [];
	for (let i = 0; i < 60; i++) {
		const a = ((i * 6 + turn - 90) * Math.PI) / 180;
		const long = i % 5 === 0;
		const r0 = inner + 10;
		const r1 = long ? outer - 12 : outer - 30;
		const seg = `M ${(x + r0 * Math.cos(a)).toFixed(1)} ${(y + r0 * Math.sin(a)).toFixed(1)} L ${(x + r1 * Math.cos(a)).toFixed(1)} ${(y + r1 * Math.sin(a)).toFixed(1)}`;
		(long ? major : ticks).push(seg);
	}
	return (
		<g data-part="dial">
			<circle cx={x} cy={y} r={outer + 18} fill={T.ground} stroke={T.ink} strokeWidth={OUT} />
			<circle cx={x} cy={y} r={outer} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
			<path d={ticks.join(' ')} stroke={T.offWhite} strokeWidth={4} />
			<path d={major.join(' ')} stroke={T.offWhite} strokeWidth={8} />
			<circle cx={x} cy={y} r={inner} fill={T.cream} stroke={T.ink} strokeWidth={OUT} />
			{/* the fixed index: an amber notch at the top of the band */}
			<path d={`M ${x - 22} ${y - outer - 20} H ${x + 22} L ${x} ${y - outer + 16} Z`} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} strokeLinejoin="round" />
		</g>
	);
};

/** The story monitor: night bezel, amber tab, the picture (or a calm idle screen of three stepped bands). */
const Monitor: React.FC<{box: Rect; story: React.ReactNode; hangFrom: number}> = ({box, story, hangFrom}) => {
	const pad = 16;
	// it hangs from the truss on two rods, so nothing stands between the anchors
	const rods = [box.x + box.w * 0.2, box.x + box.w * 0.8];
	return (
		<g data-part="monitor">
			{rods.map((x) => (
				<rect key={x} x={x - 6} y={hangFrom} width={12} height={box.y - pad - hangFrom} fill={T.cobalt} stroke={T.ink} strokeWidth={DETAIL} />
			))}
			<rect x={box.x - pad} y={box.y - pad} width={box.w + pad * 2} height={box.h + pad * 2} rx={10} fill={T.ground} stroke={T.ink} strokeWidth={OUT} />
			<rect x={box.x - pad + 18} y={box.y - pad - 12} width={Math.min(110, box.w * 0.35)} height={12} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
			{story ?? (
				<g>
					<rect x={box.x} y={box.y} width={box.w} height={box.h} fill={T.cobalt} />
					<rect x={box.x} y={box.y + box.h * 0.55} width={box.w} height={box.h * 0.45} fill={T.hex} />
				</g>
			)}
			<rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke={T.ink} strokeWidth={OUT} />
		</g>
	);
};

/** The host's chair: cobalt shell, cream cushion (a light ground behind his dark jacket). */
const HostChair: React.FC = () => (
	<g data-part="hostChair">
		<path d={`M -195 ${DESK_TOP} V -700 Q -195 -748 -147 -748 H 137 Q 185 -748 185 -700 V ${DESK_TOP} Z`} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
		<path d={`M -170 ${DESK_TOP} V -695 Q -170 -724 -141 -724 H 131 Q 160 -724 160 -695 V ${DESK_TOP} Z`} fill={T.cream} />
	</g>
);

/** The dog's own chair: a tall plum back that rises behind his head (a dark ground behind his white head). */
const DogChair: React.FC = () => {
	const x = BADGER.x - 4;
	const w = 128;
	const top = -872;
	return (
		<g data-part="dogChair">
			<path d={`M ${x - w} ${DESK_TOP} V ${top + 70} Q ${x - w} ${top} ${x - w + 70} ${top} H ${x + w - 70} Q ${x + w} ${top} ${x + w} ${top + 70} V ${DESK_TOP} Z`} fill={T.plum} stroke={T.ink} strokeWidth={OUT} />
			<path d={`M ${x - w + 20} ${DESK_TOP} V ${top + 76} Q ${x - w + 20} ${top + 20} ${x - w + 76} ${top + 20} H ${x + w - 76} Q ${x + w - 20} ${top + 20} ${x + w - 20} ${top + 76} V ${DESK_TOP}`} fill="none" stroke={T.amber} strokeWidth={5} />
		</g>
	);
};

/** Where the monitor sits when a camera shows no story (cardWide): the landscape one. */
const IDLE_MONITOR: Record<Fmt, Rect> = {
	landscape: {x: 610, y: -1080, w: 400, h: 250},
	vertical: {x: -60, y: -1370, w: 450, h: 250},
};

const Back: React.FC<LabFrame> = (f) => {
	const fmt = f.cam.format;
	const vertical = fmt === 'vertical';
	const mon = f.cam.storyBox ?? IDLE_MONITOR[fmt];
	return (
		<g>
			<rect x={-3000} y={-4000} width={7000} height={6000} fill={T.ground} />
			<HexWall fmt={fmt} f={f} />
			{vertical ? null : <KeyPillar x={-640} w={190} top={-1060} holes={2} />}
			<Dial f={f} />
			<Monitor box={mon} story={f.story} hangFrom={TRUSS_Y[fmt]} />
			<Rig fmt={fmt} />
			<HostChair />
			<DogChair />
		</g>
	);
};

// ------------------------------------------------------------------------------------------------------ near

/** The host's plate icon: a jellyfish (his lapel pin, drawn big and flat). */
const Jelly: React.FC<{x: number; y: number; s: number}> = ({x, y, s}) => {
	const tent = [-16, 0, 16].map((dx) => `M ${x + dx * s} ${y + 4 * s} q ${6 * s} ${10 * s} 0 ${20 * s} q ${-6 * s} ${10 * s} 0 ${20 * s}`);
	return (
		<g data-part="jelly">
			<path d={tent.join(' ')} fill="none" stroke={T.deskTeal} strokeWidth={6} strokeLinecap="round" />
			<path d={`M ${x - 30 * s} ${y + 6 * s} A ${30 * s} ${28 * s} 0 0 1 ${x + 30 * s} ${y + 6 * s} Z`} fill={T.teal} stroke={T.ink} strokeWidth={DETAIL} strokeLinejoin="round" />
		</g>
	);
};

/** The dog's plate icon: a paw. */
const Paw: React.FC<{x: number; y: number; s: number}> = ({x, y, s}) => (
	<g data-part="paw">
		<ellipse cx={x} cy={y + 14 * s} rx={22 * s} ry={18 * s} fill={T.plum} stroke={T.ink} strokeWidth={DETAIL} />
		{[
			[-26, -10],
			[-10, -24],
			[10, -24],
			[26, -10],
		].map(([dx, dy]) => (
			<ellipse key={dx} cx={x + dx * s} cy={y + dy * s} rx={9 * s} ry={11 * s} fill={T.plum} stroke={T.ink} strokeWidth={DETAIL} />
		))}
	</g>
);

const Plate: React.FC<{x: number; y: number; w: number; h: number; children: React.ReactNode}> = ({x, y, w, h, children}) => (
	<g data-part="plate">
		<rect x={x - w / 2} y={y} width={w} height={h} rx={12} fill={T.ink} />
		<rect x={x - w / 2 + 8} y={y + 8} width={w - 16} height={h - 16} rx={8} fill={T.cream} />
		{children}
	</g>
);

const DESK = {x0: -720, x1: 1060};

/** A row of vault-door bolts across the desk front (round heads, cream with a dark ring). */
const Bolts: React.FC<{x0: number; x1: number; y: number; r: number}> = ({x0, x1, y, r}) => {
	const xs: number[] = [];
	for (let x = x0; x <= x1; x += r * 5.2) xs.push(x);
	return (
		<g data-part="bolts">
			{xs.map((x) => (
				<g key={x}>
					<circle cx={x} cy={y} r={r} fill={T.cream} stroke={T.ink} strokeWidth={DETAIL} />
					<rect x={x - r * 0.55} y={y - 2} width={r * 1.1} height={4} fill={T.deskTeal} />
				</g>
			))}
		</g>
	);
};

const Front: React.FC<LabFrame> = (f) => {
	const vertical = f.cam.format === 'vertical';
	const {x0, x1} = DESK;
	const bottom = 700;
	const plateY = vertical ? -450 : -470;
	const plateH = vertical ? 130 : 94;
	// desk signs give way where the furniture sits on them: the lower third in the landscape host single (both plates:
	// the dog's would be cut by the frame edge), the tag row in the landscape dog single and the card shot (the host's)
	const hideHostPlate = (f.lowerThirdUp && f.cam.id === 'zoo') || f.cam.id === 'badger' || f.cam.id === 'cardWide';
	const hideDogPlate = f.lowerThirdUp && f.cam.id === 'zoo';
	const boltY = vertical ? -262 : -300;
	return (
		<g data-part="desk">
			{/* front */}
			<path d={`M ${x0} -515 H ${x1} L ${x1 - 50} ${bottom} H ${x0 + 50} Z`} fill={T.deskTeal} stroke={T.ink} strokeWidth={OUT} strokeLinejoin="round" />
			{/* the light strip right under the lip: stepped, house teal then off-white core */}
			<rect x={x0 + 4} y={-510} width={x1 - x0 - 8} height={30} fill={T.teal} />
			<rect x={x0 + 4} y={-501} width={x1 - x0 - 8} height={12} fill={T.offWhite} />
			<rect x={x0 + 4} y={-480} width={x1 - x0 - 8} height={4} fill={T.ink} />
			{/* panel seams */}
			<path d={[-380, C - 2, 700].map((x) => (vertical ? `M ${x} -476 V ${boltY - 28} M ${x} ${boltY + 28} V -205` : `M ${x} -476 V -205`)).join(' ')} stroke={T.ink} strokeWidth={4} />
			{vertical ? <Bolts x0={x0 + 50} x1={x1 - 40} y={boltY} r={16} /> : null}
			{/* kick band */}
			<rect x={x0 + 30} y={-200} width={x1 - x0 - 60} height={40} fill={T.ink} />
			<rect x={x0 + 30} y={-186} width={x1 - x0 - 60} height={10} fill={T.amber} />
			{/* the two plates: the host's jellyfish, the dog's paw */}
			{hideHostPlate ? null : (
				<Plate x={0} y={plateY} w={150} h={plateH}>
					<Jelly x={0} y={plateY + plateH * 0.36} s={vertical ? 1.15 : 1} />
				</Plate>
			)}
			{hideDogPlate ? null : (
				<Plate x={BADGER.x - 4} y={plateY} w={150} h={plateH}>
					<Paw x={BADGER.x - 4} y={plateY + plateH * 0.52} s={vertical ? 1.15 : 1} />
				</Plate>
			)}
			{/* lip and top */}
			<rect x={x0} y={-527} width={x1 - x0} height={14} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
			<rect x={x0 - 14} y={DESK_TOP - 4} width={x1 - x0 + 28} height={22} rx={6} fill={T.cream} stroke={T.ink} strokeWidth={OUT} />
		</g>
	);
};

// -------------------------------------------------------------------------------------------------- design

const MARK_L = {x: 1524, y: 980, w: 300, h: 44};
const MARK_V = {x: 54, y: 140, w: 300, h: 44};
const STORY_L: Rect = IDLE_MONITOR.landscape;
const STORY_V: Rect = IDLE_MONITOR.vertical;
const ON_AIR_L = {x: -545, y: -1135, h: 50};

export const design: SetDesign = {
	name: 'c: safe-dial desk (co-anchor seats)',
	tokens: T,
	furnitureTone: 'onDark',
	seats: {landscape: {badger: BADGER}, vertical: {badger: BADGER}},
	cameras: {
		wide: {S: 1.0, look: {x: C, y: -780}, at: {x: 960, y: 460}, storyBox: STORY_L, onAir: ON_AIR_L, channelMark: MARK_L},
		zoo: {S: 1.4, look: {x: 0, y: -800}, at: {x: 460, y: 520}, cast: ['zoo', 'badger'], storyBox: STORY_L, onAir: null, channelMark: MARK_L},
		badger: {S: 1.6, look: {x: BADGER.x, y: -740}, at: {x: 760, y: 430}, cast: ['zoo', 'badger'], storyBox: STORY_L, onAir: null, channelMark: MARK_L, tagRow: {x: 96, y: 900, maxW: 880, align: 'left'}},
		cardWide: {S: 1.0, look: {x: C, y: -780}, at: {x: 590, y: 460}, storyBox: null, onAir: ON_AIR_L, channelMark: {x: 96, y: 980, w: 300, h: 44}},
		vTwo: {S: 1.3, look: {x: C, y: -545}, at: {x: 540, y: 1400}, storyBox: STORY_V, onAir: {x: -140, y: -1060, h: 46}, channelMark: MARK_V},
		vZoo: {S: 1.55, look: {x: 0, y: -545}, at: {x: 380, y: 1420}, cast: ['zoo', 'badger'], storyBox: null, onAir: null, channelMark: MARK_V},
		vBadger: {S: 1.5, look: {x: BADGER.x, y: -545}, at: {x: 640, y: 1560}, cast: ['zoo', 'badger'], storyBox: STORY_V, onAir: null, channelMark: MARK_V},
	},
	Back,
	Front,
	notes:
		'Safe-dial desk. Channel mark: the lab chip (bottom right on the desk front in landscape, top left in vertical); the set carries no text. Motion: the dial ticks turn one degree every two seconds; the tile wall scales back on the push-in.',
};
