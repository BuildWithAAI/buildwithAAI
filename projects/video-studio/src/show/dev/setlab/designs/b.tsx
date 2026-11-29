/**
 * Design B: THE MODERN NEWSROOM (round D, designer B). A bright, energetic colour set: an angular navy anchor desk with
 * a red chevron and an amber light strip, a pale backlit panel behind the host, a cobalt panel and a dog seat behind
 * Badger, a framed video wall for the story, a wall of small screens and an invented dotted map at the back, and a
 * lighting truss with flat light cones.
 *
 * Stage units (../types.ts): Zoo's ground point is (0, 0), y down, Zoo 900 tall. The desk top is y -545.
 *
 * Layers, far to near (each one darker, stronger and more detailed than the one behind it):
 *   FAR   haze-blue back wall, flat light cones from the truss, the dotted map (no outlines).
 *   MID   the backlit panel (pale) behind Zoo, the cobalt panel behind Badger, red angled blades, the wall of screens,
 *         the video wall (story), the truss (thin dark outlines).
 *   NEAR  Badger's seat back (behind him) and the anchor desk (in Front), with near-black outlines.
 * On the 4-second push-in the far layer grows less than the middle one, and the middle less than the desk (parallax).
 * One slow motion: a light band sweeps across the cobalt panels once every 9 seconds.
 *
 * The two formats share the kit but not the layout: landscape hangs the video wall to the host's left; vertical hangs
 * it above the pair, so the phone frame stacks story, faces and desk.
 *
 * House rules: flat opaque fills, hard edges, near-black or dark outlines. No gradients, blur, filters, opacity tricks
 * or texture. No text in the set (the lab draws the ON AIR sign and the channel mark). The map is invented blobs, not
 * real coastlines; the small screens show only rings, dots and diagonals (no bars, lines that rise, or candles).
 */
import React from 'react';
import {useUid} from '../../../set/shapes';
import type {Format} from '../../../types';
import type {LabFrame, Rect, SetDesign} from '../types';

/** Palette: two hues (cobalt blue, signal red) with their light and dark steps, one warm accent (amber). */
const T = {
	ground: '#16214D', // frame fill behind everything (= navy)
	ink: '#0B0C0F', // near-black outlines (house)
	offWhite: '#F4F6F8', // desk top (house)
	teal: '#29B8AD', // house accent (ON AIR lamp, one desk pin light)
	navy: '#16214D', // desk body, truss, bezels, floor
	navyLift: '#22306A', // desk facets, truss lamp heads
	haze: '#6E87CC', // far back wall (light, calm)
	hazeLift: '#8099D8', // far wall: light cones, map dots
	cobalt: '#2D58D2', // hue 1: big middle panels
	cobaltLift: '#4A74E6', // hue 1: the slow light band on the cobalt panels, screen shapes
	sky: '#D9E5FB', // backlit panel behind the host (the brightest wall area)
	skyStep: '#BFD2F6', // stepped light bands on the backlit panel
	red: '#D8304E', // hue 2: angled blades, desk chevron
	redDeep: '#A82340', // hue 2 shade
	amber: '#FFB23E', // warm accent: thin light strips only
} as const;

const DESK_TOP = -545;
const L_TRUSS = -1200;
const V_TRUSS = -1560;
const OUT = 3.5;
const THIN = 2.5;

/** Badger's seat (his ground point): his head sits beside Zoo's, slightly lower, as a co-anchor. */
const BADGER = {x: 360, y: -345};

/** The video wall's picture area per format (= every camera's storyBox in that format). */
const MONITOR: Record<Format, Rect> = {
	landscape: {x: -790, y: -1100, w: 580, h: 340},
	vertical: {x: -205, y: -1268, w: 690, h: 260},
};

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

const poly = (pts: Array<[number, number]>) => `M ${pts.map(([x, y]) => `${x} ${y}`).join(' L ')} Z`;

/** Scale a layer about the push-in anchor (stage units) so it grows less than the desk: k = push^-amount. */
const parallax = (f: LabFrame, amount: number): string | undefined => {
	if (f.push === 1) return undefined;
	const {cam} = f;
	const ax = (cam.pushAnchor.x - cam.tx) / cam.S;
	const ay = (cam.pushAnchor.y - cam.ty) / cam.S;
	const k = Math.pow(f.push, -amount);
	return `translate(${ax} ${ay}) scale(${k}) translate(${-ax} ${-ay})`;
};

/** The invented dotted map: dots on a grid, kept where they fall inside a few made-up blobs (not real coastlines). */
const MAP_BLOBS: Array<[number, number, number, number]> = [
	// cx, cy, rx, ry in a 0-1000 x 0-500 box
	[170, 150, 130, 80],
	[250, 250, 70, 60],
	[300, 380, 60, 90],
	[520, 120, 110, 60],
	[560, 270, 80, 110],
	[740, 150, 170, 80],
	[800, 280, 70, 60],
	[880, 400, 80, 45],
];
const MAP_STEP = 25;
const MAP_DOTS: Array<[number, number]> = (() => {
	const out: Array<[number, number]> = [];
	for (let y = 12; y <= 488; y += MAP_STEP) {
		for (let x = 12; x <= 988; x += MAP_STEP) {
			if (MAP_BLOBS.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)) out.push([x, y]);
		}
	}
	return out;
})();

/** The map in a box of width w (height w / 2), dots of one flat colour. */
const DotMap: React.FC<{x: number; y: number; w: number; fill: string}> = ({x, y, w, fill}) => {
	const k = w / 1000;
	return (
		<g data-part="dotMap">
			{MAP_DOTS.map(([dx, dy]) => (
				<circle key={`${dx}-${dy}`} cx={x + dx * k} cy={y + dy * k} r={MAP_STEP * 0.3 * k} fill={fill} />
			))}
		</g>
	);
};

/** A flat light cone from a truss lamp: one lighter triangle on the far wall, hard edges. */
const Cone: React.FC<{x: number; top: number; bottom: number; spread: number}> = ({x, top, bottom, spread}) => (
	<path d={poly([[x - 26, top], [x + 26, top], [x + spread, bottom], [x - spread, bottom]])} fill={T.hazeLift} />
);

/** The truss across the top with lamp heads. */
const Truss: React.FC<{y: number; x0: number; x1: number; lamps: number[]}> = ({y, x0, x1, lamps}) => (
	<g data-part="truss">
		<rect x={x0} y={y - 22} width={x1 - x0} height={44} fill={T.navy} stroke={T.ink} strokeWidth={THIN} />
		{lamps.map((lx) => (
			<g key={lx}>
				<path d={poly([[lx - 30, y + 18], [lx + 30, y + 18], [lx + 22, y + 70], [lx - 22, y + 70]])} fill={T.navyLift} stroke={T.ink} strokeWidth={THIN} />
				<rect x={lx - 22} y={y + 66} width={44} height={10} fill={T.amber} stroke={T.ink} strokeWidth={THIN} />
			</g>
		))}
	</g>
);

/** One small screen of the screen wall: a bezel and an abstract motif (rings, dots or diagonals). */
const SmallScreen: React.FC<{r: Rect; motif: 'rings' | 'dots' | 'diag' | 'globe'; tone: 'cobalt' | 'red'}> = ({r, motif, tone}) => {
	const id = useUid('bscr');
	const bg = tone === 'cobalt' ? T.cobalt : T.redDeep;
	const fg = tone === 'cobalt' ? T.cobaltLift : T.red;
	const cx = r.x + r.w / 2;
	const cy = r.y + r.h / 2;
	const m = Math.min(r.w, r.h);
	return (
		<g>
			<rect x={r.x - 12} y={r.y - 12} width={r.w + 24} height={r.h + 24} fill={T.navy} stroke={T.ink} strokeWidth={THIN} />
			<clipPath id={id}>
				<rect x={r.x} y={r.y} width={r.w} height={r.h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={bg} />
				{motif === 'rings' ? (
					<>
						<circle cx={cx} cy={cy} r={m * 0.42} fill="none" stroke={fg} strokeWidth={m * 0.07} />
						<circle cx={cx} cy={cy} r={m * 0.24} fill="none" stroke={fg} strokeWidth={m * 0.07} />
						<circle cx={cx} cy={cy} r={m * 0.07} fill={T.amber} />
					</>
				) : null}
				{motif === 'dots'
					? [0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((j) => <circle key={`${i}${j}`} cx={r.x + r.w * (0.2 + i * 0.2)} cy={r.y + r.h * (0.25 + j * 0.25)} r={m * 0.06} fill={fg} />))
					: null}
				{motif === 'diag'
					? [-2, -1, 0, 1, 2].map((i) => (
							<path key={i} d={poly([[cx + i * r.w * 0.3 - r.h * 0.5, r.y + r.h], [cx + i * r.w * 0.3 - r.h * 0.5 + r.w * 0.12, r.y + r.h], [cx + i * r.w * 0.3 + r.h * 0.5 + r.w * 0.12, r.y], [cx + i * r.w * 0.3 + r.h * 0.5, r.y]])} fill={fg} />
						))
					: null}
				{motif === 'globe' ? (
					<>
						<circle cx={cx} cy={cy} r={m * 0.38} fill={fg} />
						<ellipse cx={cx} cy={cy} rx={m * 0.16} ry={m * 0.38} fill="none" stroke={bg} strokeWidth={m * 0.04} />
						<path d={`M ${cx - m * 0.38} ${cy} H ${cx + m * 0.38}`} stroke={bg} strokeWidth={m * 0.04} />
					</>
				) : null}
			</g>
		</g>
	);
};

/** The video wall: a thick navy bezel, a red base bar with an amber strip, and the story (or an idle motif). */
const VideoWall: React.FC<{r: Rect; story: React.ReactNode}> = ({r, story}) => {
	const b = 22;
	return (
		<g data-part="videoWall">
			<rect x={r.x - b} y={r.y - b} width={r.w + 2 * b} height={r.h + 2 * b} fill={T.navy} stroke={T.ink} strokeWidth={OUT} />
			{/* idle picture under the story: cobalt with rings, visible when no story is on air */}
			<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={T.cobalt} />
			<circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={r.h * 0.34} fill="none" stroke={T.cobaltLift} strokeWidth={r.h * 0.06} />
			<circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={r.h * 0.14} fill={T.cobaltLift} />
			{story}
			<rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={T.ink} strokeWidth={THIN} />
			<rect x={r.x - b} y={r.y + r.h + b} width={r.w + 2 * b} height={26} fill={T.red} stroke={T.ink} strokeWidth={THIN} />
			<rect x={r.x + r.w * 0.08} y={r.y + r.h + b + 8} width={r.w * 0.22} height={10} fill={T.amber} />
		</g>
	);
};

// ---------------------------------------------------------------------------------------------------------------
// Back: everything behind the characters

/** The slow light band on the cobalt panels: one pass every 9 s, left to right, flat and hard-edged. */
const SWEEP_PERIOD_S = 9;

const Back: React.FC<LabFrame> = (f) => {
	const vertical = f.cam.format === 'vertical';
	const mon = MONITOR[f.cam.format];
	const sweepId = useUid('bsweep');
	const t = (f.frame / f.fps / SWEEP_PERIOD_S + 0.35) % 1;
	const sweepX = -200 + t * 1700;
	const far = parallax(f, 0.6);
	const mid = parallax(f, 0.3);

	// cobalt panel behind Badger and to his right (angled top), the region the light band sweeps
	const cobaltPanel = vertical
		? poly([[195, -930], [1300, -930], [1300, DESK_TOP], [215, DESK_TOP]])
		: poly([[185, -1000], [700, -1070], [720, DESK_TOP], [215, DESK_TOP]]);
	const backlit = vertical ? {x: -420, y: -930, w: 615, h: 400} : {x: -190, y: -1045, w: 375, h: 515};

	return (
		<g>
			{/* FAR: haze wall, light cones, dotted map */}
			<g data-layer="far" transform={far}>
				<rect x={-3000} y={-3000} width={7000} height={3060} fill={T.haze} />
				{vertical ? (
					<>
						<Cone x={-150} top={V_TRUSS + 76} bottom={-560} spread={260} />
						<Cone x={430} top={V_TRUSS + 76} bottom={-560} spread={260} />
						<DotMap x={-210} y={-1555} w={720} fill={T.hazeLift} />
					</>
				) : (
					<>
						<Cone x={-520} top={L_TRUSS + 76} bottom={-560} spread={240} />
						<Cone x={1010} top={L_TRUSS + 76} bottom={-560} spread={240} />
					</>
				)}
				{/* floor */}
				<rect x={-3000} y={-60} width={7000} height={3000} fill={T.navy} />
			</g>

			{/* MID: panels, blades, screens, video wall, truss */}
			<g data-layer="mid" transform={mid}>
				{vertical ? (
					<>
						{/* red blades at the frame sides */}
						<path d={poly([[-520, -1700], [-380, -1700], [-300, DESK_TOP], [-440, DESK_TOP]])} fill={T.red} stroke={T.navy} strokeWidth={THIN} />
						<path d={poly([[700, -1700], [840, -1700], [760, DESK_TOP], [620, DESK_TOP]])} fill={T.red} stroke={T.navy} strokeWidth={THIN} />
					</>
				) : (
					<>
						{/* left wing: red blade and a red column under the video wall */}
						<path d={poly([[-1180, -1400], [-1040, -1400], [-960, DESK_TOP], [-1100, DESK_TOP]])} fill={T.red} stroke={T.navy} strokeWidth={THIN} />
						{/* console under the video wall: navy with two backlit boxes and an amber strip */}
						<rect x={-812} y={-694} width={624} height={150} fill={T.navyLift} stroke={T.ink} strokeWidth={THIN} />
						<rect x={-780} y={-664} width={180} height={70} fill={T.skyStep} stroke={T.navy} strokeWidth={THIN} />
						<rect x={-580} y={-664} width={180} height={70} fill={T.cobaltLift} stroke={T.navy} strokeWidth={THIN} />
						<rect x={-812} y={-584} width={624} height={10} fill={T.amber} />
						{/* right wing: red blade, then the screen wall */}
						<path d={poly([[730, -1110], [840, -1110], [860, DESK_TOP], [750, DESK_TOP]])} fill={T.red} stroke={T.navy} strokeWidth={THIN} />
						{/* the wall of screens: two columns in a navy frame */}
						<rect x={882} y={-1068} width={640} height={490} fill={T.navy} stroke={T.ink} strokeWidth={THIN} />
						<SmallScreen r={{x: 912, y: -1040, w: 160, h: 120}} motif="globe" tone="cobalt" />
						<SmallScreen r={{x: 912, y: -880, w: 160, h: 120}} motif="dots" tone="cobalt" />
						<SmallScreen r={{x: 912, y: -720, w: 160, h: 110}} motif="rings" tone="cobalt" />
						<SmallScreen r={{x: 1112, y: -1040, w: 160, h: 120}} motif="rings" tone="red" />
						<SmallScreen r={{x: 1112, y: -880, w: 160, h: 120}} motif="diag" tone="cobalt" />
						<SmallScreen r={{x: 1112, y: -720, w: 160, h: 110}} motif="globe" tone="red" />
						<rect x={882} y={-578} width={640} height={12} fill={T.amber} />
						{/* plinth under the screen wall, down to the floor */}
						<rect x={882} y={-566} width={640} height={566} fill={T.navyLift} stroke={T.ink} strokeWidth={THIN} />
						<rect x={882} y={-330} width={640} height={60} fill={T.redDeep} stroke={T.ink} strokeWidth={THIN} />
					</>
				)}

				{/* the backlit panel behind the host: the brightest wall area, with flat stepped light bands */}
				<rect x={backlit.x} y={backlit.y} width={backlit.w} height={backlit.h} fill={T.sky} stroke={T.navy} strokeWidth={THIN} />
				<rect x={backlit.x} y={backlit.y + backlit.h - 70} width={backlit.w} height={70} fill={T.skyStep} />
				<rect x={backlit.x} y={backlit.y + 26} width={backlit.w} height={18} fill={T.skyStep} />

				{/* the cobalt panel behind Badger, and the slow light band across it */}
				<path d={cobaltPanel} fill={T.cobalt} stroke={T.navy} strokeWidth={THIN} />
				<clipPath id={sweepId}>
					<path d={cobaltPanel} />
				</clipPath>
				<g clipPath={`url(#${sweepId})`}>
					<path d={poly([[sweepX, -1400], [sweepX + 70, -1400], [sweepX - 130, DESK_TOP], [sweepX - 200, DESK_TOP]])} fill={T.cobaltLift} />
					{/* the invented dotted map on the panel's upper part, clear of Badger's head */}
					{vertical ? null : <DotMap x={250} y={-1062} w={450} fill={T.hazeLift} />}
				</g>
				<rect x={vertical ? 195 : 200} y={-620} width={vertical ? 1100 : 515} height={12} fill={T.amber} />

				<VideoWall r={mon} story={f.story} />

				{vertical ? <Truss y={V_TRUSS} x0={-700} x1={1000} lamps={[-150, 430]} /> : <Truss y={L_TRUSS} x0={-1600} x1={2000} lamps={[-520, 1010]} />}
			</g>

			{/* NEAR (behind the characters): Badger's seat back, navy, so his white coat reads against it */}
			<g data-part="badgerSeat">
				<path d={`M ${BADGER.x - 165} ${DESK_TOP} V ${BADGER.y - 290} Q ${BADGER.x - 165} ${BADGER.y - 330} ${BADGER.x - 125} ${BADGER.y - 330} H ${BADGER.x + 125} Q ${BADGER.x + 165} ${BADGER.y - 330} ${BADGER.x + 165} ${BADGER.y - 290} V ${DESK_TOP} Z`} fill={T.navy} stroke={T.ink} strokeWidth={OUT} />
				<rect x={BADGER.x - 120} y={BADGER.y - 300} width={240} height={14} fill={T.red} />
			</g>
		</g>
	);
};

// ---------------------------------------------------------------------------------------------------------------
// Front: the anchor desk

const Front: React.FC<LabFrame> = (f) => {
	const vertical = f.cam.format === 'vertical';
	// one desk, angular: wider at the top, tapering toward the floor; vertical runs it past the frame edges
	const x0 = vertical ? -700 : -660;
	const x1 = vertical ? 1000 : 860;
	const bottom = 40;
	const inset = 90;
	const topBack = DESK_TOP - 30;
	const front = poly([[x0, DESK_TOP], [x1, DESK_TOP], [x1 - inset, bottom], [x0 + inset, bottom]]);
	const mid = (x0 + x1) / 2;
	// the red chevron across the desk front, pointing down at the pair's centre
	const cy = DESK_TOP + 150;
	const chevron = poly([
		[x0 + 14, cy],
		[mid - 40, cy + 70],
		[x1 - 14, cy],
		[x1 - 24, cy + 64],
		[mid - 40, cy + 134],
		[x0 + 24, cy + 64],
	]);
	return (
		<g data-part="desk">
			<path d={front} fill={T.navy} stroke={T.ink} strokeWidth={OUT} />
			{/* facets: a lighter navy panel on each side */}
			<path d={poly([[x0 + 30, DESK_TOP + 40], [x0 + 260, DESK_TOP + 40], [x0 + 300, bottom], [x0 + 110, bottom]])} fill={T.navyLift} />
			<path d={poly([[x1 - 260, DESK_TOP + 40], [x1 - 30, DESK_TOP + 40], [x1 - 110, bottom], [x1 - 300, bottom]])} fill={T.navyLift} />
			{/* lit fascia: a row of backlit boxes across the desk front, flat sky and cobalt-lift */}
			{Array.from({length: Math.floor((x1 - x0 - 120) / 150)}, (_, i) => {
				const bx = x0 + 60 + i * 150;
				return <rect key={i} x={bx} y={DESK_TOP + 44} width={132} height={56} fill={i % 3 === 1 ? T.cobaltLift : T.skyStep} stroke={T.ink} strokeWidth={THIN} />;
			})}
			<path d={chevron} fill={T.red} stroke={T.ink} strokeWidth={THIN} />
			{/* amber light strip under the top, and a cobalt kick band at the foot */}
			<rect x={x0 + 8} y={DESK_TOP + 10} width={x1 - x0 - 16} height={12} fill={T.amber} />
			<path d={poly([[x0 + inset * 0.55, bottom - 250], [x1 - inset * 0.55, bottom - 250], [x1 - inset, bottom], [x0 + inset, bottom]])} fill={T.cobalt} stroke={T.ink} strokeWidth={THIN} />
			{/* desk top: off-white slab seen slightly from above */}
			<path d={poly([[x0 + 30, topBack], [x1 - 30, topBack], [x1, DESK_TOP], [x0, DESK_TOP]])} fill={T.offWhite} stroke={T.ink} strokeWidth={OUT} />
			<path d={`M ${x0} ${DESK_TOP} H ${x1}`} stroke={T.ink} strokeWidth={OUT} />
		</g>
	);
};

// ---------------------------------------------------------------------------------------------------------------

const LT_SINGLE_NARROW = {x: 96, y: 784, edge: 'top', maxW: 740, sourceAlign: 'left', sourceMaxW: 740} as const;
const LT_V_DESK = {x: 54, y: 1530, edge: 'bottom', maxW: 972, sourceAlign: 'left', sourceMaxW: 972} as const;
const MARK_L = {x: 1524, y: 980, w: 300, h: 44};
const MARK_V = {x: 54, y: 140, w: 300, h: 44};

export const design: SetDesign = {
	name: 'b: the modern newsroom',
	tokens: T,
	furnitureTone: 'onDark',
	seats: {landscape: {badger: BADGER}, vertical: {badger: BADGER}},
	cameras: {
		wide: {S: 1.0, look: {x: 0, y: -816}, at: {x: 830, y: 400}, storyBox: MONITOR.landscape, onAir: {x: 180, y: -1120, h: 50}, channelMark: MARK_L},
		zoo: {S: 1.4, look: {x: 0, y: -816}, at: {x: 1150, y: 400}, cast: ['zoo', 'badger'], storyBox: MONITOR.landscape, onAir: null, channelMark: MARK_L, lowerThird: {...LT_SINGLE_NARROW}},
		badger: {S: 1.6, look: {x: 360, y: -722}, at: {x: 440, y: 480}, cast: ['zoo', 'badger'], storyBox: MONITOR.landscape, onAir: null, channelMark: MARK_L},
		cardWide: {S: 1.0, look: {x: 0, y: -816}, at: {x: 380, y: 400}, storyBox: null, onAir: {x: 180, y: -1120, h: 50}, channelMark: {x: 96, y: 980, w: 300, h: 44}},
		vTwo: {S: 1.3, look: {x: 140, y: -545}, at: {x: 540, y: 1340}, storyBox: MONITOR.vertical, onAir: {x: 140, y: -1370, h: 50}, channelMark: MARK_V},
		vZoo: {S: 1.45, look: {x: 0, y: -545}, at: {x: 340, y: 1340}, cast: ['zoo', 'badger'], storyBox: MONITOR.vertical, onAir: null, channelMark: MARK_V, lowerThird: {...LT_V_DESK}},
		vBadger: {S: 1.5, look: {x: 360, y: -545}, at: {x: 700, y: 1420}, cast: ['zoo', 'badger'], storyBox: MONITOR.vertical, onAir: null, channelMark: MARK_V},
	},
	Back,
	Front,
	notes:
		'Palette: navy #16214D, haze #6E87CC, cobalt #2D58D2, sky #D9E5FB, red #D8304E, amber #FFB23E (+ near-black, off-white, teal). The channel mark is the lab chip. Motion: one light band sweeps the cobalt panels every 9 s; far, middle and desk layers push in at different rates. The vertical host single carries its lower third on the desk front (bottom edge at y 1530, inside the Shorts safe area).',
};
