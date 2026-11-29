/**
 * Design A: THE CLASSIC ANCHOR DESK (round D, designer A). Owner of this file: designer A.
 *
 * An evening-news set (owner, 2026-11-29: "I want color, I want a newscaster room like how News stations have. I want a
 * desk with a broadcasting background. I want badger sitting right next to me."). Calm and symmetrical about the pair's
 * centre line (x 165, half way between the two heads):
 *  - FAR: a big video wall in a dark bezel, showing an invented city skyline at dusk. The sky is stepped flat bands
 *    (deep indigo at the top down to a lilac band behind the heads); the buildings stand in two rows (a paler far row,
 *    a darker near row with warm windows) and leave a low "valley" right behind the anchors, so the wall behind the two
 *    faces is one calm mid-value lilac. The story picture sits in a framed window in the wall.
 *  - MIDDLE: the studio around the wall: a dark ceiling with a lighting truss and lamps, flat hard-edged light cones
 *    on the back wall, and tall backlit fins at both sides drawn as stepped bands of blue.
 *  - NEAR: a wide curved anchor desk (light top, warm amber lip, cobalt front with a curved backlit strip and an
 *    invented sunset emblem), the host's high-back chair (a light cushion behind his dark jacket) and the dog's booster
 *    seat, which lifts his head to sit beside the host's.
 *
 * Motion (stills are unaffected; the clip shows it): a slow light band climbs the side fins (8 s a lap), a few skyline
 * windows switch on and off every few seconds, and on the push-in the skyline scales back a little (parallax).
 * Colour rules: flat opaque fills, near-black or dark outlines, hard edges; no gradients, blur, filters or opacity.
 * No text in the set: the channel mark is the lab's chip, the ON AIR sign the lab's sign.
 *
 * Stage units: Zoo's ground point is (0, 0), y down, Zoo 900 tall. The desk top's back edge is y -545, as in production.
 */
import React from 'react';
import {BRAND} from '../../../../characters/palette';
import type {LabFrame, Rect, SetDesign} from '../types';

/** Palette (8 set colours plus the house near-black, off-white and teal). L* in brackets. */
const T = {
	ground: '#13234A', // navy (14.6): back wall, floor, frame ground, unlit windows
	indigo: '#2A3577', // indigo (24.9): top sky band, near skyline row, desk top
	violet: '#5B57A6', // violet (40.9): sky band, far skyline row
	lilac: '#9C8CCB', // lilac (61.8): the last sky band above the heads, mid steps of the light bands
	peach: '#FADCC0', // peach (89.5): the dusk glow low in the sky, right behind the host's head
	cobalt: '#1F4E9A', // cobalt (34.1): desk front, chair shells, fin shells, truss
	ice: '#8EC5EE', // ice blue (77.2): backlit strips and fin cores, the host's chair cushion
	amber: '#F4A53C', // amber (73.8): the warm accent (desk lip, lamp lenses, windows, story tab)
	ink: BRAND.nearBlack,
	offWhite: BRAND.offWhite,
	teal: BRAND.teal,
} as const;

/** The navy's one light tone: the flat light cones on the back wall. */
const CONE = '#1A3263';

const OUT = 3.5;
const DETAIL = 2.25;
const DESK_TOP = -545;
/** The pair's centre line: half way between Zoo's head centre (-9) and Badger's (330 - 4). */
const C = 165;
const BADGER = {x: 330, y: -350};

type Wall = {x0: number; x1: number; top: number};
const WALL: Record<'landscape' | 'vertical', Wall> = {
	landscape: {x0: -560, x1: 890, top: -1150},
	vertical: {x0: -200, x1: 530, top: -1450},
};

/** Deterministic hash in [0, 1) (no random source: frames must repeat exactly). */
const hash = (n: number) => {
	const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return s - Math.floor(s);
};

/** The curved front edge of the desk top: y at x (a shallow arc, lowest at the centre line). */
const DESK_L = -920;
const DESK_R = 1250;
const deskFrontY = (x: number, base = -520, sag = 44) => {
	const u = (x - C) / ((DESK_R - DESK_L) / 2);
	return base + sag * (1 - u * u);
};
/** A path along the arc from xa to xb at base/sag (sampled; hard polyline with many points reads as a smooth curve). */
const arc = (xa: number, xb: number, base: number, sag: number, step = 20) => {
	const pts: string[] = [];
	const n = Math.max(2, Math.ceil(Math.abs(xb - xa) / step));
	for (let i = 0; i <= n; i++) {
		const x = xa + ((xb - xa) * i) / n;
		pts.push(`${x.toFixed(1)} ${deskFrontY(x, base, sag).toFixed(1)}`);
	}
	return pts;
};

// ----------------------------------------------------------------------------------------------------------- skyline

type Building = {x: number; w: number; top: number; set?: number};

/**
 * Buildings fill the wall from both edges toward a low valley behind the anchors (x -150..480 stays under y -690,
 * so it hides behind shoulders and desk). Heights fall toward the centre with a hashed jitter; some get a setback crown.
 */
const skyline = (wall: Wall, row: 'far' | 'near'): Building[] => {
	const out: Building[] = [];
	const narrow = wall.x1 - wall.x0 < 1000;
	// the valley: no building rises behind a head (Zoo's hair spans about x -115..95, Badger's ears about 215..445)
	const valley0 = narrow ? -120 : -150;
	const valley1 = narrow ? 450 : 480;
	const reach = narrow ? 70 : 380;
	const seed = row === 'far' ? 11 : 47;
	let x = wall.x0 - 120;
	let i = 0;
	while (x < wall.x1 + 120) {
		const w = (row === 'far' ? 70 : 56) + Math.round(hash(seed + i) * (row === 'far' ? 60 : 50));
		const mid = x + w / 2;
		// distance (0..1) from the valley toward the wall edge
		const d = mid < valley0 ? Math.min(1, (valley0 - mid) / reach) : mid > valley1 ? Math.min(1, (mid - valley1) / reach) : 0;
		const inValley = d === 0;
		const base = row === 'far' ? -760 : -690;
		const rise = row === 'far' ? 300 : 240;
		const jitter = (hash(seed * 3 + i) - 0.5) * (row === 'far' ? 90 : 70);
		const top = inValley ? (row === 'far' ? -660 : -640) : base - rise * d - jitter * d;
		out.push({x, w, top, set: !inValley && hash(seed * 7 + i) > 0.55 ? 0.2 + hash(i + 5) * 0.15 : undefined});
		x += w - (row === 'far' ? 6 : 4);
		i++;
	}
	return out;
};

const Windows: React.FC<{b: Building; idx: number; frame: number; fps: number}> = ({b, idx, frame, fps}) => {
	const cells: React.ReactNode[] = [];
	const cw = 9;
	const ch = 13;
	const gx = 22;
	const gy = 30;
	const top = b.top + (b.set ? 60 : 24);
	const cols = Math.floor((b.w - 16) / gx);
	if (cols < 1) return null;
	const left = b.x + (b.w - (cols * gx - (gx - cw))) / 2;
	for (let r = 0; top + r * gy < -560; r++) {
		for (let c = 0; c < cols; c++) {
			const k = idx * 97 + r * 13 + c;
			let lit = hash(k) > 0.62;
			// a few windows change every few seconds (slow, never a flicker)
			if (hash(k + 0.5) > 0.965) {
				const period = fps * (3 + Math.floor(hash(k + 0.7) * 3));
				lit = Math.floor((frame + hash(k + 0.9) * period) / period) % 2 === 0;
			}
			cells.push(<rect key={`${r}-${c}`} x={left + c * gx} y={top + r * gy} width={cw} height={ch} fill={lit ? T.amber : T.ground} />);
		}
	}
	return <g>{cells}</g>;
};

const BuildingShape: React.FC<{b: Building; fill: string}> = ({b, fill}) => {
	if (!b.set) return <rect x={b.x} y={b.top} width={b.w} height={-200 - b.top + 400} fill={fill} stroke={T.ink} strokeWidth={DETAIL} />;
	const inset = b.w * b.set;
	const crown = 36;
	const d = `M ${b.x} 200 V ${b.top + crown} H ${b.x + inset} V ${b.top} H ${b.x + b.w - inset} V ${b.top + crown} H ${b.x + b.w} V 200 Z`;
	return <path d={d} fill={fill} stroke={T.ink} strokeWidth={DETAIL} strokeLinejoin="miter" />;
};

const Skyline: React.FC<{wall: Wall; f: LabFrame}> = ({wall, f}) => {
	const far = skyline(wall, 'far');
	const near = skyline(wall, 'near');
	const L = wall.x0 - 200;
	const W = wall.x1 - wall.x0 + 400;
	// stepped dusk sky: hard bands, darkest at the top
	const tall = wall.top < -1200;
	const bands: Array<[number, string]> = [
		[wall.top - 300, T.indigo],
		[tall ? -1230 : -1095, T.violet],
		[tall ? -1080 : -1040, T.lilac],
		[-980, T.peach],
	];
	return (
		<g data-part="skyline">
			{bands.map(([y, c], i) => (
				<rect key={i} x={L} y={y} width={W} height={(bands[i + 1]?.[0] ?? -500) - y} fill={c} />
			))}
			{far.map((b, i) => (
				<BuildingShape key={`f${i}`} b={b} fill={T.violet} />
			))}
			{near.map((b, i) => (
				<g key={`n${i}`}>
					<BuildingShape b={b} fill={T.indigo} />
					{b.top < -700 ? <Windows b={b} idx={i} frame={f.frame} fps={f.fps} /> : null}
				</g>
			))}
			{/* the horizon line under the valley */}
			<rect x={L} y={-640} width={W} height={120} fill={T.indigo} />
			<rect x={L} y={-646} width={W} height={8} fill={T.amber} />
		</g>
	);
};

// -------------------------------------------------------------------------------------------------------- studio

/** Ceiling: a dark band, a truss (two rails and diagonal struts) and a row of lamps with flat cones. */
const Ceiling: React.FC<{wall: Wall; x0: number; x1: number}> = ({wall, x0, x1}) => {
	const bottom = wall.top - 20;
	const span = wall.x1 - wall.x0;
	// vertical: two lamps clear of the channel-mark chip, the tag row and the DEVELOPING tab
	const lamps: number[] = span > 1000 ? [0, 1, 2, 3, 4, 5].map((i) => wall.x0 + (span * (i + 0.5)) / 6) : [C - 185, C + 185];
	const struts: string[] = [];
	for (let x = x0; x < x1; x += 60) struts.push(`M ${x} ${bottom - 60} L ${x + 30} ${bottom - 24} L ${x + 60} ${bottom - 60}`);
	return (
		<g data-part="ceiling">
			<rect x={x0} y={bottom - 900} width={x1 - x0} height={900} fill={T.ink} />
			<rect x={x0} y={bottom - 64} width={x1 - x0} height={8} fill={T.cobalt} />
			<rect x={x0} y={bottom - 28} width={x1 - x0} height={8} fill={T.cobalt} />
			<path d={struts.join(' ')} fill="none" stroke={T.cobalt} strokeWidth={4} />
			{lamps.map((x) => (
				<g key={x}>
					<rect x={x - 6} y={bottom - 20} width={12} height={18} fill={T.cobalt} stroke={T.ink} strokeWidth={DETAIL} />
					<path d={`M ${x - 26} ${bottom - 2} H ${x + 26} L ${x + 20} ${bottom + 34} H ${x - 20} Z`} fill={T.cobalt} stroke={T.ink} strokeWidth={DETAIL} />
					<rect x={x - 18} y={bottom + 34} width={36} height={8} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
				</g>
			))}
		</g>
	);
};

/** Flat light cones on the back wall (the video wall covers their middle). */
const Cones: React.FC<{wall: Wall; x0: number; x1: number}> = ({wall, x0, x1}) => {
	const top = wall.top + 22;
	const xs: number[] = [];
	for (let x = x0 + 70; x < wall.x0 - 40; x += 170) xs.push(x);
	for (let x = x1 - 70; x > wall.x1 + 40; x -= 170) xs.push(x);
	return (
		<g data-part="cones">
			{xs.map((x) => (
				<path key={x} d={`M ${x - 18} ${top} H ${x + 18} L ${x + 90} ${DESK_TOP} H ${x - 90} Z`} fill={CONE} />
			))}
		</g>
	);
};

/** A tall backlit fin: stepped bands of blue around an ice core, with a slow light band climbing it. */
const Fin: React.FC<{x: number; w: number; top: number; f: LabFrame; phase: number}> = ({x, w, top, f, phase}) => {
	const h = DESK_TOP + 200 - top;
	const lap = f.fps * 8;
	const t = ((f.frame + phase * lap) % lap) / lap;
	const bandH = 150;
	const by = top + h - t * (h + bandH);
	const core = w * 0.34;
	const inner = w * 0.68;
	return (
		<g data-part="fin">
			<rect x={x} y={top} width={w} height={h} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
			<rect x={x + w * 0.16} y={top + 14} width={w * 0.68} height={h - 28} fill={T.lilac} />
			<rect x={x + (w - core) / 2} y={top + 14} width={core} height={h - 28} fill={T.ice} />
			{/* the climbing light band: one hard-edged lighter step, clipped to the fin by geometry */}
			{by > top + 14 && by + bandH < top + h - 14 ? (
				<>
					<rect x={x + (w - inner) / 2} y={by} width={inner} height={bandH} fill={T.ice} />
					<rect x={x + (w - core) / 2} y={by + 50} width={core} height={bandH - 100} fill={T.offWhite} />
				</>
			) : null}
		</g>
	);
};

const VideoWall: React.FC<{wall: Wall; f: LabFrame; children: React.ReactNode}> = ({wall, f, children}) => {
	const id = `a-wall-${f.cam.id}`;
	const w = wall.x1 - wall.x0;
	const h = DESK_TOP + 60 - wall.top;
	// parallax on the push-in: the far picture scales back about the push anchor (stage units)
	const ax = (f.cam.pushAnchor.x - f.cam.tx) / f.cam.S;
	const ay = (f.cam.pushAnchor.y - f.cam.ty) / f.cam.S;
	const k = 1 / Math.sqrt(f.push);
	// tile seams: vertical only, placed between and beside the heads (never through a face)
	const seams = [C - 430, C - 14, C + 430].filter((x) => x > wall.x0 + 30 && x < wall.x1 - 30);
	return (
		<g data-part="videoWall">
			<rect x={wall.x0 - 22} y={wall.top - 22} width={w + 44} height={h + 44} fill={T.ink} stroke={T.ink} strokeWidth={OUT} />
			<clipPath id={id}>
				<rect x={wall.x0} y={wall.top} width={w} height={h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				<g transform={`translate(${ax} ${ay}) scale(${k}) translate(${-ax} ${-ay})`}>{children}</g>
				{seams.map((x) => (
					<rect key={x} x={x - 2} y={wall.top} width={4} height={h} fill={T.ink} />
				))}
			</g>
			<rect x={wall.x0} y={wall.top} width={w} height={h} fill="none" stroke={T.ink} strokeWidth={OUT} />
		</g>
	);
};

/** The story window in the wall: a dark frame with a small amber tab, then the picture. */
const StoryWindow: React.FC<{box: Rect; story: React.ReactNode}> = ({box, story}) => {
	const pad = 12;
	return (
		<g data-part="storyWindow">
			<rect x={box.x - pad} y={box.y - pad} width={box.w + pad * 2} height={box.h + pad * 2} fill={T.ink} stroke={T.ink} strokeWidth={OUT} />
			<rect x={box.x - pad} y={box.y - pad - 14} width={Math.min(120, box.w * 0.4)} height={14} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
			{story ?? <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={T.indigo} />}
			<rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke={T.ink} strokeWidth={OUT} />
		</g>
	);
};

/** The host's high-back chair: cobalt shell, ice cushion (a light ground behind his dark jacket). */
const HostChair: React.FC = () => (
	<g data-part="hostChair">
		<path d={`M -190 ${DESK_TOP} V -690 Q -190 -735 -145 -735 H 135 Q 180 -735 180 -690 V ${DESK_TOP} Z`} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
		<path d={`M -165 ${DESK_TOP} V -685 Q -165 -712 -138 -712 H 128 Q 155 -712 155 -685 V ${DESK_TOP} Z`} fill={T.ice} />
	</g>
);

/**
 * The dog's booster seat: a high cobalt back that rises behind his head (a darker ground behind his white head, while
 * the host's dark hair reads against the peach sky), with an ice piping line.
 */
const BoosterSeat: React.FC = () => {
	const x = BADGER.x + 4;
	const w = 150;
	const top = -862;
	return (
		<g data-part="boosterSeat">
			<path d={`M ${x - w} ${DESK_TOP} V ${top + 60} Q ${x - w} ${top} ${x - w + 60} ${top} H ${x + w - 60} Q ${x + w} ${top} ${x + w} ${top + 60} V ${DESK_TOP} Z`} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} />
			<path d={`M ${x - w + 22} ${DESK_TOP} V ${top + 70} Q ${x - w + 22} ${top + 22} ${x - w + 70} ${top + 22} H ${x + w - 70} Q ${x + w - 22} ${top + 22} ${x + w - 22} ${top + 70} V ${DESK_TOP}`} fill="none" stroke={T.ice} strokeWidth={5} />
		</g>
	);
};

const Back: React.FC<LabFrame> = (f) => {
	const vertical = f.cam.format === 'vertical';
	const wall = WALL[f.cam.format];
	const x0 = wall.x0 - 900;
	const x1 = wall.x1 + 900;
	const finW = vertical ? 60 : 120;
	const finGap = vertical ? 16 : 40;
	return (
		<g>
			<rect x={x0} y={-4000} width={x1 - x0} height={6000} fill={T.ground} />
			<Cones wall={wall} x0={x0} x1={x1} />
			{/* backlit fins: two each side in landscape, one each side in vertical */}
			<Fin x={wall.x0 - finGap - finW} w={finW} top={wall.top + 40} f={f} phase={0} />
			<Fin x={wall.x1 + finGap} w={finW} top={wall.top + 40} f={f} phase={0.12} />
			{vertical ? null : (
				<>
					<Fin x={wall.x0 - 2 * (finGap + finW) - 20} w={finW} top={wall.top + 90} f={f} phase={0.06} />
					<Fin x={wall.x1 + 2 * finGap + finW + 20} w={finW} top={wall.top + 90} f={f} phase={0.18} />
				</>
			)}
			<VideoWall wall={wall} f={f}>
				<Skyline wall={wall} f={f} />
			</VideoWall>
			{f.cam.storyBox ? <StoryWindow box={f.cam.storyBox} story={f.story} /> : null}
			<Ceiling wall={wall} x0={x0} x1={x1} />
			<HostChair />
			<BoosterSeat />
		</g>
	);
};

// ----------------------------------------------------------------------------------------------------------- desk

/** The invented emblem on the desk front: a sunset over two bands, in a ring. No letters, no real mark. */
const Emblem: React.FC<{x: number; y: number; r: number}> = ({x, y, r}) => (
	<g data-part="emblem">
		<circle cx={x} cy={y} r={r} fill={T.ink} stroke={T.ink} strokeWidth={OUT} />
		<circle cx={x} cy={y} r={r - 12} fill={T.indigo} />
		<path d={`M ${x - r * 0.5} ${y + 4} A ${r * 0.5} ${r * 0.5} 0 0 1 ${x + r * 0.5} ${y + 4} Z`} fill={T.amber} />
		<rect x={x - r * 0.68} y={y + 14} width={r * 1.36} height={10} fill={T.ice} />
		<rect x={x - r * 0.5} y={y + 32} width={r * 1} height={10} fill={T.ice} />
	</g>
);

const Front: React.FC<LabFrame> = (f) => {
	const topBack = arc(DESK_L + 40, DESK_R - 40, DESK_TOP - 3, 0);
	const lip = arc(DESK_L, DESK_R, -520, 44);
	const bottomY = 600;
	// the desk front's outline: under the lip, sides tapering slightly inward toward the floor
	const frontPath = `M ${DESK_L} -520 L ${lip.slice(1).join(' L ')} L ${DESK_R - 60} ${bottomY} H ${DESK_L + 60} Z`;
	const topPath = `M ${topBack[0]} L ${topBack.slice(1).join(' L ')} L ${DESK_R} -520 L ${[...lip].reverse().slice(1).join(' L ')} Z`;
	const band = (base: number, sag: number, h: number) => {
		const a = arc(DESK_L + 30, DESK_R - 30, base, sag);
		const b = arc(DESK_R - 30, DESK_L + 30, base + h, sag);
		return `M ${a.join(' L ')} L ${b.join(' L ')} Z`;
	};
	// panel seams fan slightly outward toward the floor (a curved desk seen from the front)
	const seams = [C - 865, C - 570, C - 315, C + 315, C + 570, C + 865].map((x) => {
		const y0 = deskFrontY(x, -520, 44) + 16;
		const xb = C + (x - C) * 1.08;
		return `M ${x} ${y0} L ${xb} ${bottomY}`;
	});
	return (
		<g data-part="desk">
			<path d={frontPath} fill={T.cobalt} stroke={T.ink} strokeWidth={OUT} strokeLinejoin="round" />
			{/* stepped backlit strip across the front: blue, ice, blue */}
			<path d={band(-412, 44, 52)} fill={T.lilac} />
			<path d={band(-400, 44, 28)} fill={T.ice} />
			{/* kick band at the foot */}
			<path d={band(-150, 44, 40)} fill={T.ink} />
			<path d={seams.join(' ')} stroke={T.ink} strokeWidth={4} fill="none" />
			{/* the warm lip under the desk top */}
			<path d={band(-522, 44, 16)} fill={T.amber} stroke={T.ink} strokeWidth={DETAIL} />
			<path d={topPath} fill={T.indigo} stroke={T.ink} strokeWidth={OUT} strokeLinejoin="round" />
			{/* a flat ice reflection along the back of the desk top */}
			<path d={band(DESK_TOP + 6, 0, 8)} fill={T.ice} />
			<Emblem x={C} y={f.cam.format === 'vertical' ? -330 : -250} r={74} />
		</g>
	);
};

// -------------------------------------------------------------------------------------------------------- design

const MARK_L = {x: 1524, y: 980, w: 300, h: 44};
const MARK_V = {x: 54, y: 140, w: 300, h: 44};
const ON_AIR_L = {x: C, y: -1140, h: 50};

export const design: SetDesign = {
	name: 'a: classic anchor desk (dusk skyline wall)',
	tokens: T,
	furnitureTone: 'onDark',
	seats: {landscape: {badger: BADGER}, vertical: {badger: BADGER}},
	cameras: {
		wide: {S: 1.0, look: {x: C, y: -760}, at: {x: 960, y: 450}, storyBox: {x: 540, y: -1090, w: 330, h: 250}, onAir: ON_AIR_L, channelMark: MARK_L},
		zoo: {S: 1.4, look: {x: 0, y: -800}, at: {x: 600, y: 445}, cast: ['zoo', 'badger'], storyBox: {x: 540, y: -1090, w: 330, h: 250}, onAir: null, channelMark: MARK_L},
		badger: {S: 1.7, look: {x: BADGER.x, y: -760}, at: {x: 430, y: 400}, cast: ['zoo', 'badger'], storyBox: {x: 540, y: -975, w: 320, h: 210}, onAir: null, channelMark: MARK_L},
		cardWide: {S: 1.0, look: {x: C, y: -760}, at: {x: 500, y: 450}, storyBox: null, onAir: ON_AIR_L, channelMark: {x: 96, y: 980, w: 300, h: 44}},
		vTwo: {S: 1.3, look: {x: C, y: -545}, at: {x: 540, y: 1360}, storyBox: {x: -55, y: -1360, w: 440, h: 320}, onAir: {x: C, y: -1530, h: 50}, channelMark: MARK_V},
		vZoo: {S: 1.55, look: {x: 0, y: -545}, at: {x: 330, y: 1420}, cast: ['zoo', 'badger'], storyBox: {x: 190, y: -1140, w: 270, h: 200}, onAir: null, channelMark: MARK_V},
		vBadger: {S: 1.5, look: {x: BADGER.x, y: -545}, at: {x: 700, y: 1420}, cast: ['zoo', 'badger'], storyBox: {x: 70, y: -1300, w: 440, h: 300}, onAir: null, channelMark: MARK_V},
	},
	Back,
	Front,
	notes:
		'Classic anchor desk. Channel mark: the lab chip (bottom right on the desk front in landscape, top left on the ceiling in vertical); the set carries no text. Motion: a light band climbs the side fins (8 s a lap), a few skyline windows switch every 3-5 s, the skyline scales back on the push-in.',
};
