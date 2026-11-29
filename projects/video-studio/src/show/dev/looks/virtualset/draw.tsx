/**
 * Drawing helpers for the virtual set, in the house style (ART_GUIDE SL4, LS3): a flat fill, at most one flat shadow
 * shape clipped to the same path, then the near-black outline drawn LAST as the same path with fill="none". No
 * gradients, filters, patterns or opacity tints. Reuses the show's <Outlined/> (src/show/set/shapes.tsx, read-only).
 */
import React from 'react';
import {Outlined, rr, useUid} from '../../../set/shapes';
import {T} from './tokens';

export {rr};

const n = (v: number) => Math.round(v * 100) / 100;

/** Ellipse as a closed path (so it can carry a clipped shadow and the outline-last construction). */
export const ell = (cx: number, cy: number, rx: number, ry: number = rx): string =>
	`M ${n(cx - rx)} ${n(cy)} A ${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)} A ${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)} Z`;

export const rect = (x: number, y: number, w: number, h: number): string => `M ${n(x)} ${n(y)} H ${n(x + w)} V ${n(y + h)} H ${n(x)} Z`;

export const poly = (pts: Array<[number, number]>): string => `M ${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L ')} Z`;

/** Fill, optional clipped shadow, outline on top. `sw` is the outline width in the local units of the group. */
export const Shape: React.FC<{d: string; fill: string; sw: number; shadow?: {d: string; fill: string}; color?: string}> = ({d, fill, sw, shadow, color}) => {
	const id = useUid('vs');
	return <Outlined id={id} d={d} fill={fill} shadow={shadow} stroke={sw} color={color} />;
};

/** An open detail line (seams, spokes, struts). */
export const Line: React.FC<{d: string; sw: number; color?: string; dash?: string}> = ({d, sw, color = T.ink, dash}) => (
	<path d={d} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
);

/** A band drawn as a stroke with a near-black outline (a ring, a shackle): the outline stroke first, the fill stroke on top. */
export const Band: React.FC<{d: string; w: number; sw: number; fill: string}> = ({d, w, sw, fill}) => (
	<>
		<path d={d} fill="none" stroke={T.ink} strokeWidth={w + 2 * sw} strokeLinecap="round" strokeLinejoin="round" />
		<path d={d} fill="none" stroke={fill} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
	</>
);

/** A flat contact shadow on the ground under a story object (no outline, no blur, ART_GUIDE LS4). */
export const GroundShadow: React.FC<{cx: number; cy: number; rx: number; ry: number}> = ({cx, cy, rx, ry}) => <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={T.dusk} />;

/** What every story object is drawn with: outline and detail widths and the house corner radii, all in hero units. */
export type HeroProps = {sw: number; dw: number; r: {s: number; m: number; l: number}};
