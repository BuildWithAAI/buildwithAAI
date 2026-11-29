/**
 * Set pieces of "The network desk", round D (owner decision 2026-11-29), in stage units: flat opaque fills, near-black
 * outlines drawn last, hard edges. No gradients, opacity, blur or filters: light is drawn as flat hard-edged bands.
 * Colours: tokens.ts D (from graphics/newsPalette.ts) and N only.
 *   <VideoWall/>     the far layer: the dusk sky in flat bands and the invented skyline (skyline.ts), windows that switch
 *                    slowly on the episode's own frame
 *   <Truss/>         the ceiling, the lighting truss and its lamps (amber lenses)
 *   <StoryScreens/>  the story screens on their rods: bezel, amber tab, the story picture (backdrops/Backdrop.tsx), and
 *                    the hard-edged wipe when the picture changes on a held shot
 *   <Chairs/>        the host's chair (cobalt shell, ice cushion) and the dog's taller seat (cobalt shell, plum cushion)
 *   <AnchorDesk/>    the curved desk: indigo top, amber lip, cobalt front with a backlit strip; in a Short the desk
 *                    front below the caption lane carries the strip, the emblem and the plum kick band
 */
import React from 'react';
import type {Lang} from '../../../episode/types';
import {useUid} from '../../set/shapes';
import type {Format} from '../../types';
import type {BackdropState, TopicId} from '../../studio/types';
import {Backdrop} from './backdrops/Backdrop';
import {buildingPath, CITY_BASE, SKY_BANDS, SKYLINE, VALLEY_TOP, windowsOf} from './skyline';
import {AXIS, BEZEL, DESK_TOP, heroCellIn, lipY, STRIP, TOP_SHINE, type Camera, type Chair, type Rect, type StudioSpec} from './studio';
import {D, W} from './tokens';
import {wipeDone, wipeRects} from './wipe';

export const VideoWall: React.FC<{spec: StudioSpec; frame: number; fps: number}> = ({spec, frame, fps}) => {
	const id = useUid('vwall');
	const {wall} = spec;
	const x0 = wall.x;
	const w = wall.w;
	return (
		<g data-part="videoWall">
			<clipPath id={id}>
				<rect x={wall.x} y={wall.y} width={wall.w} height={wall.h} />
			</clipPath>
			<g clipPath={`url(#${id})`}>
				{SKY_BANDS.map((b, i) => (
					<rect key={i} x={x0} y={b.top} width={w} height={(SKY_BANDS[i + 1]?.top ?? VALLEY_TOP) - b.top} fill={D[b.token]} />
				))}
				{/* the far row: one paler tone, no windows */}
				{SKYLINE.far.map((b, i) => (
					<path key={`f${i}`} d={buildingPath(b)} fill={D.farCity} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="miter" />
				))}
				{SKYLINE.near.map((b, i) => (
					<g key={`n${i}`}>
						<path d={buildingPath(b)} fill={D.nearCity} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="miter" />
						{windowsOf(b, i, frame, fps).map((c, k) => (
							<rect key={k} x={c.x} y={c.y} width={9} height={13} fill={c.lit ? D.window : D.room} />
						))}
					</g>
				))}
				{/* the horizon: one dark band under the valley, an amber line on its top */}
				<rect x={x0} y={VALLEY_TOP} width={w} height={CITY_BASE + 40 - VALLEY_TOP} fill={D.nearCity} />
				<rect x={x0} y={VALLEY_TOP - 4} width={w} height={6} fill={D.window} />
			</g>
			{/* the wall's frame along its top (the sides run on past every camera) */}
			<rect x={x0} y={wall.y - 22} width={w} height={22} fill={D.ink} />
		</g>
	);
};

/** The ceiling and the lighting truss: two cobalt rails with struts, the lamps hanging under the lower rail. */
export const Truss: React.FC<{y: number; xs: number[]; x0: number; x1: number; part?: 'rails' | 'lamps'}> = ({y, xs, x0, x1, part}) => {
	const struts: string[] = [];
	for (let x = x0; x < x1; x += 60) struts.push(`M ${x} ${y - 44} L ${x + 30} ${y - 8} L ${x + 60} ${y - 44}`);
	// round D repair: the lamps are drawn after the story screens (part 'lamps'), so a screen's rod never crosses a lamp
	if (part === 'lamps')
		return (
			<g data-part="lamps">
				{xs.map((x) => (
					<g key={x}>
						<rect x={x - 6} y={y} width={12} height={16} fill={D.truss} stroke={D.ink} strokeWidth={W.detail} />
						<path d={`M ${x - 24} ${y + 14} H ${x + 24} L ${x + 18} ${y + 44} H ${x - 18} Z`} fill={D.truss} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="round" />
						<rect x={x - 16} y={y + 44} width={32} height={8} fill={D.lens} stroke={D.ink} strokeWidth={W.detail} />
					</g>
				))}
			</g>
		);
	return (
		<g data-part="truss">
			<rect x={x0} y={y - 4000} width={x1 - x0} height={4000 - 40} fill={D.ink} />
			<rect x={x0} y={y - 48} width={x1 - x0} height={8} fill={D.truss} />
			<rect x={x0} y={y - 8} width={x1 - x0} height={8} fill={D.truss} />
			<path d={struts.join(' ')} fill="none" stroke={D.truss} strokeWidth={4} />
			{part === 'rails' ? null : xs.map((x) => (
				<g key={x}>
					<rect x={x - 6} y={y} width={12} height={16} fill={D.truss} stroke={D.ink} strokeWidth={W.detail} />
					<path d={`M ${x - 24} ${y + 14} H ${x + 24} L ${x + 18} ${y + 44} H ${x - 18} Z`} fill={D.truss} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="round" />
					<rect x={x - 16} y={y + 44} width={32} height={8} fill={D.lens} stroke={D.ink} strokeWidth={W.detail} />
				</g>
			))}
		</g>
	);
};

/**
 * The story screens: a near-black bezel on two rods from the truss, an amber tab on the bezel's top left, and the story
 * picture (both screens show the same story). A wipe (`backdrop.from`) sweeps each screen left to right.
 */
/**
 * Round D repair: a screen that shows no story. `standby` (a card stands over it): the navy slate with the emblem;
 * `ident` (the two-shot's second screen): the same slate, so the wide shot never shows one picture twice.
 */
const Slate: React.FC<{m: Rect}> = ({m}) => (
	<g data-part="slate">
		<rect x={m.x} y={m.y} width={m.w} height={m.h} fill={D.roomLift} />
		<rect x={m.x} y={m.y + m.h * 0.78} width={m.w} height={m.h * 0.22} fill={D.room} />
		<rect x={m.x} y={m.y + m.h * 0.78 - 3} width={m.w} height={6} fill={D.window} />
		<Emblem x={m.x + m.w / 2} y={m.y + m.h * 0.42} r={Math.min(m.w, m.h) * 0.24} />
	</g>
);

export const StoryScreens: React.FC<{format: Format; monitors: Rect[]; railY: number; backdrop: BackdropState; heroHidden: boolean; lang: Lang; cam: Camera; slates?: number[]}> = ({format, monitors, railY, backdrop, heroHidden, lang, cam, slates = []}) => {
	const wipeId = useUid('wipe');
	const from = backdrop.from !== null && backdrop.from !== backdrop.to && !wipeDone(format, backdrop.local) ? backdrop.from : null;
	const pictures = (topic: TopicId) => monitors.map((m, i) => (slates.includes(i) ? <Slate key={i} m={m} /> : <Backdrop key={i} topic={topic} screen={m} hero={heroCellIn(m)} showHero={!heroHidden} lang={lang} />));
	return (
		<g data-part="storyScreens">
			{monitors.map((m, i) => (
				<g key={i}>
					{[m.x + Math.min(50, m.w * 0.18), m.x + m.w - Math.min(50, m.w * 0.18)].map((x) => (
						<rect key={x} x={x - 4} y={railY} width={8} height={m.y - BEZEL - railY + 2} fill={D.ink} />
					))}
					<rect x={m.x - BEZEL} y={m.y - BEZEL} width={m.w + 2 * BEZEL} height={m.h + 2 * BEZEL} rx={8} fill={D.ink} />
					<rect x={m.x - BEZEL + 16} y={m.y - BEZEL - 10} width={Math.min(110, m.w * 0.36)} height={12} fill={D.screenTab} stroke={D.ink} strokeWidth={W.detail} />
				</g>
			))}
			{from ? (
				<>
					{pictures(from)}
					<clipPath id={wipeId}>
						{wipeRects(format, monitors, cam, backdrop.local).map((r, i) => (
							<rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
						))}
					</clipPath>
					<g clipPath={`url(#${wipeId})`}>{pictures(backdrop.to)}</g>
				</>
			) : (
				pictures(backdrop.to)
			)}
			{monitors.map((m, i) => (
				<rect key={`o${i}`} x={m.x} y={m.y} width={m.w} height={m.h} fill="none" stroke={D.ink} strokeWidth={W.outline} />
			))}
		</g>
	);
};

/** A chair back: a rounded shell with its shadow side, then an inset cushion (stage units; bottom under the desk top). */
const ChairShape: React.FC<{r: Chair; cushion: string; part: string}> = ({r, cushion, part}) => {
	const inset = 16;
	const bottom = DESK_TOP + 4;
	const shell = `M ${r.x} ${bottom} V ${r.y + r.r} Q ${r.x} ${r.y} ${r.x + r.r} ${r.y} H ${r.x + r.w - r.r} Q ${r.x + r.w} ${r.y} ${r.x + r.w} ${r.y + r.r} V ${bottom} Z`;
	const ir = r.r - inset;
	const ix = r.x + inset;
	const iy = r.y + inset;
	const iw = r.w - 2 * inset;
	const inner = `M ${ix} ${bottom} V ${iy + ir} Q ${ix} ${iy} ${ix + ir} ${iy} H ${ix + iw - ir} Q ${ix + iw} ${iy} ${ix + iw} ${iy + ir} V ${bottom} Z`;
	return (
		<g data-part={part}>
			<path d={shell} fill={D.shell} stroke={D.ink} strokeWidth={W.outline} strokeLinejoin="round" />
			{/* the shell's shadow side (the key light is upper left, LS1): a flat band down its right edge */}
			<path d={`M ${r.x + r.w - inset} ${bottom} V ${r.y + r.r} H ${r.x + r.w - 2} V ${bottom} Z`} fill={D.shellShade} />
			<path d={inner} fill={cushion} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="round" />
		</g>
	);
};

export const Chairs: React.FC<{spec: StudioSpec; zoo: boolean; badger: boolean}> = ({spec, zoo, badger}) => (
	<>
		{zoo ? <ChairShape r={spec.zooChair} cushion={D.hostCushion} part="hostChair" /> : null}
		{badger ? <ChairShape r={spec.badgerChair} cushion={D.dogCushion} part="dogSeat" /> : null}
	</>
);

const arc = (xa: number, xb: number, dy = 0, step = 20): string[] => {
	const n = Math.max(2, Math.ceil(Math.abs(xb - xa) / step));
	return Array.from({length: n + 1}, (_, i) => {
		const x = xa + ((xb - xa) * i) / n;
		return `${x.toFixed(1)} ${(lipY(x) + dy).toFixed(1)}`;
	});
};

/** The invented desk emblem: a sunset over two bars in a ring. No letters, no real mark. */
export const Emblem: React.FC<{x: number; y: number; r: number}> = ({x, y, r}) => (
	<g data-part="emblem">
		<circle cx={x} cy={y} r={r} fill={D.ink} />
		<circle cx={x} cy={y} r={r * 0.84} fill={D.deskTop} />
		<path d={`M ${x - r * 0.5} ${y + r * 0.05} A ${r * 0.5} ${r * 0.5} 0 0 1 ${x + r * 0.5} ${y + r * 0.05} Z`} fill={D.lens} />
		<rect x={x - r * 0.62} y={y + r * 0.18} width={r * 1.24} height={r * 0.13} fill={D.strip} />
		<rect x={x - r * 0.44} y={y + r * 0.42} width={r * 0.88} height={r * 0.13} fill={D.strip} />
	</g>
);

/**
 * The anchor desk. `cam` places the Short's dressing on the desk front below the caption lane (screen y 1556-1920):
 * the backlit strip, the emblem and the plum kick band fill the frame's lower quarter.
 */
export const AnchorDesk: React.FC<{spec: StudioSpec; cam: Camera; format: Format}> = ({spec, cam, format}) => {
	const {x0, x1} = spec.desk;
	const floor = 900;
	const lip = arc(x0, x1);
	const front = `M ${lip.join(' L ')} L ${x1 - 70} ${floor} H ${x0 + 70} Z`;
	// the top: a flat back edge at DESK_TOP, the curved lip in front
	const top = `M ${x0 + 30} ${DESK_TOP} H ${x1 - 30} L ${[...lip].reverse().join(' L ')} Z`;
	const band = (dy: number, h: number) => `M ${arc(x0 + 12, x1 - 12, dy).join(' L ')} L ${arc(x1 - 12, x0 + 12, dy + h).join(' L ')} Z`;
	const sy = (screenY: number) => (screenY - cam.ty) / cam.S;
	const vertical = format === 'vertical';
	const seamTop = vertical ? sy(1540) : 0;
	const DX = [-760, -560, -300, 300, 560, 760];
	// landscape: each seam starts on the backlit strip's lower edge, so it meets the strip (review:art r1)
	const seamY0 = (dx: number) => (vertical ? seamTop : lipY(AXIS + dx) + STRIP.dy + STRIP.h - 1);
	/** A seam's x at stage y (it leans out a little towards the floor). */
	const seamX = (dx: number, y: number) => AXIS + dx + dx * (0.02 + (0.08 * (y - seamY0(dx))) / (floor - seamY0(dx)));
	const seams = DX.map((dx) => `M ${seamX(dx, seamY0(dx))} ${seamY0(dx)} L ${seamX(dx, floor)} ${floor}`);
	// round D repair (landscape): a recessed inset in each front panel and the emblem on the centre one, so the desk
	// front reads as a built anchor desk, not a flat block (review:art r1)
	const edges = [-1240, ...DX, 1240];
	const insets = vertical
		? []
		: edges.slice(0, -1).map((a, i) => {
				const b = edges[i + 1];
				const y0 = lipY(AXIS) + 70;
				const y1 = y0 + 190;
				const xa = (y: number) => (a <= -1240 ? AXIS + a : seamX(a, y)) + 22;
				const xb = (y: number) => (b >= 1240 ? AXIS + b : seamX(b, y)) - 22;
				return `M ${xa(y0)} ${y0} L ${xb(y0)} ${y0} L ${xb(y1)} ${y1} L ${xa(y1)} ${y1} Z`;
			});
	return (
		<g data-part="desk">
			<path d={front} fill={D.deskFront} stroke={D.ink} strokeWidth={W.outline} strokeLinejoin="round" />
			{/* the backlit strip just under the lip: an outer lilac step, an ice core (flat bands, no glow) */}
			<path d={band(STRIP.dy, STRIP.h)} fill={D.stripOuter} />
			<path d={band(STRIP.dy + 5, STRIP.h - 10)} fill={D.strip} />
			<path d={seams.join(' ')} stroke={D.ink} strokeWidth={W.detail + 1} fill="none" />
			{insets.length ? (
				<>
					<path d={insets.join(' ')} fill={D.shellShade} stroke={D.ink} strokeWidth={W.detail} strokeLinejoin="round" />
					{/* the emblem only where the desk's centre panel is well inside the frame (the two-shot); a single sees the
					    desk's centre at its edge, where half an emblem would crowd the desk plate and the review badge */}
					{cam.tx + AXIS * cam.S > 400 && cam.tx + AXIS * cam.S < 1520 ? <Emblem x={AXIS} y={lipY(AXIS) + 165} r={70} /> : null}
					{/* the kick band along the floor of the front */}
					<rect x={x0} y={lipY(AXIS) + 300} width={x1 - x0} height={200} fill={D.kick} />
					<rect x={x0} y={lipY(AXIS) + 296} width={x1 - x0} height={4} fill={D.ink} />
				</>
			) : null}
			{vertical ? (
				<>
					<rect x={-4000} y={sy(1556)} width={8000} height={28 / cam.S} fill={D.stripOuter} />
					<rect x={-4000} y={sy(1563)} width={8000} height={14 / cam.S} fill={D.strip} />
					<Emblem x={(540 - cam.tx) / cam.S} y={sy(1722)} r={96 / cam.S} />
					<rect x={-4000} y={sy(1862)} width={8000} height={100 / cam.S} fill={D.kick} />
					<rect x={-4000} y={sy(1858)} width={8000} height={4 / cam.S} fill={D.ink} />
				</>
			) : null}
			{/* the warm lip, then the top with a flat ice reflection along its back edge */}
			<path d={band(-6, 10)} fill={D.deskLip} stroke={D.ink} strokeWidth={W.detail} />
			<path d={top} fill={D.deskTop} stroke={D.ink} strokeWidth={W.outline} strokeLinejoin="round" />
			<rect x={x0 + 40} y={DESK_TOP + TOP_SHINE[format].dy} width={x1 - x0 - 80} height={TOP_SHINE[format].h} fill={D.strip} />
		</g>
	);
};

/**
 * Round D repair: the landscape desk plate (studio.ts DESK_PLATE, screen px): an indigo plate with a near-black outline,
 * the emblem at its left, the channel name in off-white (measured; shrunk to fit a long name, never under 22 px).
 */
export const DeskPlate: React.FC<{box: {x: number; y: number; w: number; h: number}; name: string; font: {fontFamily: string; fontWeight: number}; measure: (t: string, size: number) => number}> = ({box, name, font, measure}) => {
	const r = box.h * 0.36;
	const cx = box.x + 14 + r;
	const textX = cx + r + 14;
	const room = box.x + box.w - 18 - textX;
	const size = Math.max(22, Math.min(32, (32 * room) / Math.max(1, measure(name, 32))));
	return (
		<g data-part="deskPlate">
			<rect x={box.x} y={box.y} width={box.w} height={box.h} rx={10} fill={D.deskTop} stroke={D.ink} strokeWidth={4} />
			<rect x={box.x + 12} y={box.y + box.h - 12} width={box.w - 24} height={4} fill={D.deskLip} />
			<Emblem x={cx} y={box.y + box.h / 2 - 2} r={r} />
			<text x={textX} y={box.y + box.h / 2 - 2} dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={font.fontWeight} fontSize={size} fill={D.offWhite}>
				{name}
			</text>
		</g>
	);
};
