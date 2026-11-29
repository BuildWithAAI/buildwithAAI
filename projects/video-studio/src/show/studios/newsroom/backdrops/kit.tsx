/**
 * Drawing kit for the story backdrops. One construction for every topic, so a story change reads as "the picture on
 * the wall changed":
 *   - sky: ice; ground: lilac under ONE horizon; contact shadows in violet (round D, the coloured screens);
 *   - a HERO motif of 1 dominant object + at most 2 supporting ones, flat fills with at most one shadow tone each
 *     (LS3: fill, shadow clipped to the same path, near-black outline last), one small teal accent;
 *   - (round D) no far layer on the screens: the video wall's skyline is the room's far layer (../skyline.ts).
 * Heroes are drawn in CELL units: x from 0 to 590 (left to right), y from 0 (the horizon) upward as negative numbers.
 * Corner radii come from the house scale only: 4, 8, 16 or fully round (ART_GUIDE SL12).
 */
import React from 'react';
import {fontFor} from '../../../../episode/i18n/fonts';
import type {Lang} from '../../../../episode/types';
import {measureFor} from '../../../../episode/text/measure';
import {useUid} from '../../../set/shapes';
import type {Cell} from '../studio';
import {D, N, W} from '../tokens';
import type {Topic} from './topics';

export type {Topic};

/** The house corner radii (SL12), in the units of whatever is being drawn. */
export const RAD = {s: 4, m: 8, l: 16} as const;

/** Line multiplier inside a scaled hero cell: strokes are divided by the cell's scale so they keep their weight. */
const LineCtx = React.createContext(1);
export const useLine = () => React.useContext(LineCtx);

export const rr = (x: number, y: number, w: number, h: number, r: number): string => {
	const k = Math.max(0, Math.min(r, w / 2, h / 2));
	return `M ${x + k} ${y} H ${x + w - k} A ${k} ${k} 0 0 1 ${x + w} ${y + k} V ${y + h - k} A ${k} ${k} 0 0 1 ${x + w - k} ${y + h} H ${x + k} A ${k} ${k} 0 0 1 ${x} ${y + h - k} V ${y + k} A ${k} ${k} 0 0 1 ${x + k} ${y} Z`;
};
export const circle = (cx: number, cy: number, r: number): string => `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`;

/** Fill, one clipped shadow shape, outline on top. */
export const Sh: React.FC<{d: string; fill: string; shade?: {d: string; fill: string}; sw?: number; stroke?: string | null}> = ({d, fill, shade, sw = W.outline, stroke = N.ink}) => {
	const id = useUid('nr');
	const lw = useLine();
	return (
		<g>
			<path d={d} fill={fill} />
			{shade ? (
				<>
					<clipPath id={id}>
						<path d={d} />
					</clipPath>
					<path d={shade.d} fill={shade.fill} fillRule="evenodd" clipPath={`url(#${id})`} />
				</>
			) : null}
			{stroke ? <path d={d} fill="none" stroke={stroke} strokeWidth={sw * lw} strokeLinejoin="round" strokeLinecap="round" /> : null}
		</g>
	);
};

/** Clips its children to a path (lines drawn inside a shape). */
export const Clip: React.FC<{d: string; children: React.ReactNode}> = ({d, children}) => {
	const id = useUid('nrc');
	return (
		<g>
			<clipPath id={id}>
				<path d={d} />
			</clipPath>
			<g clipPath={`url(#${id})`}>{children}</g>
		</g>
	);
};

/** A detail line (seams, spokes, rules). */
export const Ln: React.FC<{d: string; sw?: number; stroke?: string}> = ({d, sw = W.detail, stroke = N.ink}) => {
	const lw = useLine();
	return <path d={d} fill="none" stroke={stroke} strokeWidth={sw * lw} strokeLinejoin="round" strokeLinecap="round" />;
};

/** A coloured tube with the house outline: the path stroked near-black, then in its colour on top. */
export const Tube: React.FC<{d: string; width: number; fill: string; cap?: 'round' | 'butt'}> = ({d, width, fill, cap = 'round'}) => {
	const lw = useLine();
	return (
		<g>
			<path d={d} fill="none" stroke={N.ink} strokeWidth={width + 2 * W.outline * lw} strokeLinecap={cap} strokeLinejoin="round" />
			<path d={d} fill="none" stroke={fill} strokeWidth={width} strokeLinecap={cap} strokeLinejoin="round" />
		</g>
	);
};

/** The flat contact shadow of a hero object on the ground band (LS4). */
// round D: the screens' ground band is lilac, so the contact shadow is its one shadow tone, violet
export const Contact: React.FC<{cx: number; rx: number; ry?: number}> = ({cx, rx, ry = 13}) => <ellipse cx={cx} cy={5} rx={rx} ry={ry} fill={D.sky2} />;

/** Places hero art in its cell: origin at the cell's left end of the horizon, scaled by the cell's k. */
export const InCell: React.FC<{cell: Cell; children: React.ReactNode}> = ({cell, children}) => (
	<LineCtx.Provider value={1 / cell.k}>
		<g transform={`translate(${cell.x} ${cell.horizon}) scale(${cell.k})`}>{children}</g>
	</LineCtx.Provider>
);

/** A scaled group inside a hero drawing that keeps the line weights (the same compensation as InCell). */
export const Scaled: React.FC<{k: number; dx?: number; dy?: number; children: React.ReactNode}> = ({k, dx = 0, dy = 0, children}) => {
	const lw = useLine();
	return (
		<LineCtx.Provider value={lw / k}>
			<g transform={`translate(${dx} ${dy}) scale(${k})`}>{children}</g>
		</LineCtx.Provider>
	);
};

/**
 * The channel wordmark as SVG (set dressing on the wall and the desk): a small plain teal square, then the name. `name`
 * is the channel's name (show/channel.ts resolveChannelName), a proper name, never localized.
 */
export const WallWordmark: React.FC<{cx: number; y: number; size: number; color: string; name: string; lang: Lang}> = ({cx, y, size, color, name, lang}) => {
	// measured with the browser's own metrics (the show renders only after loadLangFonts(lang) has resolved)
	const font = fontFor(lang, 'heading', 900);
	const sq = size * 0.42;
	const gap = size * 0.3;
	const textW = measureFor(font)(name, size) + size * 0.01 * name.length;
	const left = cx - (sq + gap + textW) / 2;
	return (
		<g>
			<rect x={left} y={y - sq / 2} width={sq} height={sq} fill={N.teal} />
			<text x={left + sq + gap} y={y + size * 0.02} dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={font.fontWeight} fontSize={size} letterSpacing={size * 0.01} fill={color}>
				{name}
			</text>
		</g>
	);
};
