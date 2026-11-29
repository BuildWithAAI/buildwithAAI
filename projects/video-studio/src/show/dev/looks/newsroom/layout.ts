/**
 * Screen layout of the graphics package as pure numbers (frame px), shared by graphics.tsx (which draws with them)
 * and checks.ts (which tests them), so the checks measure what is drawn.
 */
import type {Rect} from '../../../studios/newsroom/studio.ts';

export type Fmt = 'landscape' | 'vertical';

/** House outline for screen graphics at 1080p (SL4) and the corner-radius scale (SL12). */
export const OUTLINE = 4;
export const R = {s: 4, m: 8, l: 16} as const;

export const FRAME: Record<Fmt, {w: number; h: number}> = {landscape: {w: 1920, h: 1080}, vertical: {w: 1080, h: 1920}};
/** Safe areas: landscape MO18 margins; vertical keeps faces and text out of the Shorts UI (top 10%, bottom 20%). */
export const SAFE: Record<Fmt, {x0: number; x1: number; y0: number; y1: number}> = {
	landscape: {x0: 96, x1: 1824, y0: 54, y1: 1026},
	vertical: {x0: 54, x1: 1026, y0: 192, y1: 1536},
};

/** The slim headline strip along the bottom of the landscape frame. */
export const STRIP: Rect = {x: 96, y: 970, w: 1728, h: 56};

/**
 * The lower third. Landscape: the bar is as wide as its headline, between minW and maxW; a headline that does not
 * fit on one line steps down through `sizes`, then wraps to two balanced lines at the first of `wrapSizes` that fits.
 * Vertical: the bar has a fixed width (minW = maxW) and the headline normally takes two lines.
 */
export type StrapSpec = {left: number; bottom: number; tab: number; source: number; sizes: number[]; wrapSizes: number[]; minW: number; maxW: number};
export const STRAP: Record<Fmt, StrapSpec> = {
	landscape: {left: 96, bottom: 960, tab: 30, source: 30, sizes: [46, 44, 42, 40], wrapSizes: [38, 36], minW: 640, maxW: 1300},
	vertical: {left: 54, bottom: 730, tab: 30, source: 30, sizes: [54], wrapSizes: [54, 50, 46, 42], minW: 972, maxW: 972},
};

export const tabHeight = (tab: number) => Math.round(tab * 1.84);
export const sourceHeight = (source: number) => Math.round(source * 1.76);
export const lineHeight = (size: number) => Math.round(size * 1.16);
export const barPadX = (size: number) => Math.round(size * 0.6);
export const barPadY = (size: number) => Math.round(size * 0.34);
export const barHeight = (size: number, lines: number) => lines * lineHeight(size) + 2 * barPadY(size) + 2 * OUTLINE;
/** Tabs, bar and source tier; neighbours share one outline. */
export const strapHeight = (size: number, lines: number, tab: number, source: number) => tabHeight(tab) + barHeight(size, lines) + sourceHeight(source) - 2 * OUTLINE;

/** The lower third's box for a headline size and line count: its width is the bar's upper bound (maxW). */
export const strapRect = (fmt: Fmt, size: number, lines: number): Rect => {
	const s = STRAP[fmt];
	const h = strapHeight(size, lines, s.tab, s.source);
	return {x: s.left, y: s.bottom - h, w: s.maxW, h};
};
/** The tallest lower third a format can show (the smallest two-line wrap is never taller than the first). */
export const strapTallest = (fmt: Fmt): Rect => {
	const s = STRAP[fmt];
	const sizes = [...s.sizes.map((z) => ({z, n: 1})), ...s.wrapSizes.map((z) => ({z, n: 2}))];
	return sizes.map(({z, n}) => strapRect(fmt, z, n)).reduce((a, b) => (b.h > a.h ? b : a));
};
/**
 * The same lower third as its two plates: the tab row (a topic tag and the DEVELOPING flag: `TABS_MAX` is the width
 * the layout allows for; the fixture's widest row, HACK with the flag, measures 834 px on the stills) and the
 * headline bar with its source tier under it. A longer tag with the flag would pass 860 px: see the look's notes.
 */
export const TABS_MAX: Record<Fmt, number> = {landscape: 860, vertical: 972};
export const strapParts = (fmt: Fmt): {tabs: Rect; bar: Rect} => {
	const s = STRAP[fmt];
	const all = strapTallest(fmt);
	const th = tabHeight(s.tab);
	return {tabs: {x: all.x, y: all.y, w: TABS_MAX[fmt], h: th}, bar: {x: all.x, y: all.y + th - OUTLINE, w: all.w, h: all.h - th + OUTLINE}};
};
/** The tab row on its own (the Shorts' singles). */
export const tagsRect = (fmt: Fmt, bottom: number): Rect => {
	const s = STRAP[fmt];
	return {x: s.left, y: bottom - tabHeight(s.tab), w: TABS_MAX[fmt], h: tabHeight(s.tab)};
};

/** The review badge: bottom-aligned with the lower third, at the right safe edge. */
export const BADGE: Record<Fmt, {size: number; h: number; right: number; bottom: number}> = {
	landscape: {size: 24, h: 44, right: 1824, bottom: 960},
	vertical: {size: 26, h: 48, right: 1026, bottom: 730},
};

/** The channel bug of the Short and the story board of the `point` shot. */
export const BUG = {left: 54, top: 200, size: 30} as const;
/** In a Short's single the review badge sits under the bug (the tag row has no free end). */
export const BADGE_UNDER_BUG = {left: BUG.left, top: BUG.top + BUG.size * 1.9 + 8} as const;
/**
 * The story board hangs from the top of the frame (its top edge and corners are above the frame), so nothing of the
 * wall shows over it; its content starts inside the safe area (BOARD_PAD_TOP).
 */
export const BOARD: Rect = {x: 824, y: -24, w: 1000, h: 722};
export const BOARD_PAD_TOP = 110;
export const BOARD_FOOT = 56;
