/**
 * Rekt Meter dial geometry (pure). A half dial: fraction 0 at the left end, 1 at the right end, over the top.
 * Screen coordinates (y down). Angles are in radians, pi at the left end, 0 at the right end.
 */

/** Frames the Rekt Meter needle takes to sweep to its reading (one sweep, eased in and out, no overshoot). */
export const SWEEP_FRAMES = 24;

export const angleOf = (fraction: number): number => Math.PI * (1 - Math.max(0, Math.min(1, fraction)));

export const dialPoint = (cx: number, cy: number, r: number, fraction: number): {x: number; y: number} => {
	const a = angleOf(fraction);
	return {x: cx + r * Math.cos(a), y: cy - r * Math.sin(a)};
};

const n = (v: number) => Number(v.toFixed(2));

/** Annular sector between radii r0 < r1 from fraction f0 to f1 (f0 < f1), as an SVG path. */
export const bandPath = (cx: number, cy: number, r0: number, r1: number, f0: number, f1: number): string => {
	const a = dialPoint(cx, cy, r1, f0);
	const b = dialPoint(cx, cy, r1, f1);
	const c = dialPoint(cx, cy, r0, f1);
	const d = dialPoint(cx, cy, r0, f0);
	return `M ${n(a.x)} ${n(a.y)} A ${r1} ${r1} 0 0 1 ${n(b.x)} ${n(b.y)} L ${n(c.x)} ${n(c.y)} A ${r0} ${r0} 0 0 0 ${n(d.x)} ${n(d.y)} Z`;
};

/** A tapered needle from the hub to radius `len`, base half-width `w0`, tip half-width `w1`. */
export const needlePath = (cx: number, cy: number, len: number, fraction: number, w0: number, w1: number): string => {
	const a = angleOf(fraction);
	const ux = Math.cos(a);
	const uy = -Math.sin(a);
	const px = -uy;
	const py = ux;
	const tip = {x: cx + ux * len, y: cy + uy * len};
	const pts = [
		{x: cx + px * w0, y: cy + py * w0},
		{x: tip.x + px * w1, y: tip.y + py * w1},
		{x: tip.x - px * w1, y: tip.y - py * w1},
		{x: cx - px * w0, y: cy - py * w0},
	];
	return `M ${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join(' L ')} Z`;
};

/** A small triangle marker pointing at the dial from outside radius r (for a second outlet's figure). */
export const markerPath = (cx: number, cy: number, r: number, fraction: number, size: number): string => {
	const a = angleOf(fraction);
	const ux = Math.cos(a);
	const uy = -Math.sin(a);
	const px = -uy;
	const py = ux;
	const tip = {x: cx + ux * r, y: cy + uy * r};
	const base = {x: cx + ux * (r + size * 1.2), y: cy + uy * (r + size * 1.2)};
	return `M ${n(tip.x)} ${n(tip.y)} L ${n(base.x + px * size * 0.7)} ${n(base.y + py * size * 0.7)} L ${n(base.x - px * size * 0.7)} ${n(base.y - py * size * 0.7)} Z`;
};

type Rect = {x: number; y: number; w: number; h: number};

/** The tall layout's fixed sizes (px): tick labels, the gap from the band to a label, the figure block's rows. */
export const TALL = {tick: 26, labelGap: 20, noteH: 30, amountH: 104, lineH: 36, textGap: 24, rMax: 300} as const;

/**
 * A tick label's box at radius r: its centre goes out along the tick's direction until the box's nearest point is
 * r + gap from the dial's centre, so a label never meets its tick, the band or the arc beside it.
 */
export const tickLabelBox = (cx: number, cy: number, r: number, fraction: number, w: number, h: number, gap: number = TALL.labelGap): Rect => {
	const a = angleOf(fraction);
	const ux = Math.cos(a);
	const uy = -Math.sin(a);
	const near = (t: number) => Math.hypot(Math.max(0, Math.abs(t * ux) - w / 2), Math.max(0, Math.abs(t * uy) - h / 2));
	let t = r + gap;
	while (near(t) < r + gap) t += 0.5;
	return {x: cx + t * ux - w / 2, y: cy + t * uy - h / 2, w, h};
};

export type TallMeter = {cx: number; cy: number; r: number; labels: Rect[]; note: Rect; amount: Rect; lines: Rect[]};

/**
 * The Rekt Meter's tall layout (a Short's full card, news mode): the dial on its own row, full width, its tick labels
 * outside the band at their measured widths; the figure, the attribution and the second report under it, full width.
 * `labels`: each tick's fraction and label size (px). The dial is as large as fits the box, at most TALL.rMax.
 */
export const tallMeterLayout = (box: Rect, labels: Array<{fraction: number; w: number; h: number}>, alt: boolean): TallMeter => {
	const hub = (r: number) => r * 0.11;
	const textH = TALL.amountH + TALL.lineH * 2 + (alt ? TALL.lineH * 2 : 0);
	// how far the dial block reaches above the centre, and below it (hub, scale note, gap, figure block)
	const at = (r: number) => labels.map((l) => tickLabelBox(0, 0, r, l.fraction, l.w, l.h));
	const above = (r: number) => Math.max(r, ...at(r).map((b) => -b.y));
	const below = (r: number) => hub(r) + 8 + TALL.noteH + TALL.textGap + textH;
	const fitsW = (r: number) => at(r).every((b) => b.x >= -box.w / 2 && b.x + b.w <= box.w / 2);
	let r = TALL.rMax;
	while (r > 40 && (!fitsW(r) || above(r) + below(r) > box.h)) r -= 1;
	const top = box.y + Math.max(0, (box.h - above(r) - below(r)) / 2);
	const cx = box.x + box.w / 2;
	const cy = top + above(r);
	const textY = cy + hub(r) + 8 + TALL.noteH + TALL.textGap;
	const lines = [{x: box.x, y: textY + TALL.amountH, w: box.w, h: TALL.lineH * 2}, ...(alt ? [{x: box.x, y: textY + TALL.amountH + TALL.lineH * 2, w: box.w, h: TALL.lineH * 2}] : [])];
	return {
		cx,
		cy,
		r,
		labels: labels.map((l) => tickLabelBox(cx, cy, r, l.fraction, l.w, l.h)),
		note: {x: box.x, y: cy + hub(r) + 8, w: box.w, h: TALL.noteH},
		amount: {x: box.x, y: textY, w: box.w, h: TALL.amountH},
		lines,
	};
};
