/**
 * Drawing helpers of the look, in the house construction (ART_GUIDE SL4, LS3): a flat fill, at most one flat shadow
 * shape clipped to the same path, then the near-black outline drawn LAST as the same path with fill="none".
 * No gradients, filters, patterns or opacity.
 */
import React from 'react';
import {rr, useUid} from '../../../set/shapes';
import {C, SW} from './tokens';

export {rr, useUid};

export type Rect = {x: number; y: number; w: number; h: number};

/** A full circle as a path (so it can be clipped and outlined like any other part). */
export const circ = (cx: number, cy: number, r: number): string => `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`;

export type Shade = {d: string; fill: string; evenodd?: boolean};

/**
 * Outline compensation for a scaled group. A story picture is drawn in its own box and placed with scale k (0.85 on
 * the main board, 0.78 in a Short); its outlines are drawn 1/k wider, so they stay the set's 3.5 stage units and never
 * fall under 3 px on screen (ART_GUIDE SL5).
 */
const StrokeScale = React.createContext(1);
export const StrokeScaleProvider = StrokeScale.Provider;
export const useStrokeScale = (): number => React.useContext(StrokeScale);

/** One part: fill, optional clipped shadow shape, outline on top. `sw` 0 draws no outline. */
export const P: React.FC<{d: string; fill: string; shade?: Shade; sw?: number; line?: string}> = ({d, fill, shade, sw: width = SW, line = C.ink}) => {
	const id = useUid('ops');
	const sw = width * useStrokeScale();
	return (
		<g>
			<path d={d} fill={fill} />
			{shade ? (
				<>
					<clipPath id={id}>
						<path d={d} />
					</clipPath>
					<path d={shade.d} fill={shade.fill} fillRule={shade.evenodd ? 'evenodd' : undefined} clipPath={`url(#${id})`} />
				</>
			) : null}
			{sw > 0 ? <path d={d} fill="none" stroke={line} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" /> : null}
		</g>
	);
};

/** A plain line (seams, links, glyph strokes). */
export const Ln: React.FC<{d: string; w?: number; color?: string; cap?: 'round' | 'butt'}> = ({d, w = SW, color = C.ink, cap = 'round'}) => (
	<path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap={cap} strokeLinejoin="round" />
);

/** A stroked band with the house outline: the path stroked twice (outline width, then the fill width). */
export const Band: React.FC<{d: string; w: number; fill: string; sw?: number}> = ({d, w, fill, sw: width = SW}) => {
	const sw = width * useStrokeScale();
	return (
		<g>
			<path d={d} fill="none" stroke={C.ink} strokeWidth={w + 2 * sw} strokeLinecap="round" strokeLinejoin="round" />
			<path d={d} fill="none" stroke={fill} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
		</g>
	);
};

/** The shadow side of a round form lit from the upper left: everything of `box` outside a circle shifted up-left. */
export const crescent = (cx: number, cy: number, r: number, shift = 0.3): string =>
	`M ${cx - 2 * r} ${cy - 2 * r} H ${cx + 2 * r} V ${cy + 2 * r} H ${cx - 2 * r} Z ${circ(cx - r * shift, cy - r * shift, r)}`;
