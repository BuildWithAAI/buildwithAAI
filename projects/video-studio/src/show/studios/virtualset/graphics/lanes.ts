/**
 * Where the graphics of the virtual set sit (pure data, px): the lower third per format, the Short's head column and
 * the caption lanes. One place, so the stills, the walls (walls.ts) and the layout test
 * (src/show/tests/studio-virtualset.test.ts) agree.
 *
 * Landscape lower third: on the desk front, 12 px or more under its edge line, down to the safe bottom (y 1026).
 *   Rows: topic tab + DEVELOPING (46) / headline plate (112) / source line (40), 8 px apart.
 * Short lower third: between the story picture and the anchors. It ends at y 804, one px above Zoo's clear zone.
 *
 * Captions (the show burns them into Shorts; they are off by default in landscape):
 *   Short      the show's own band (src/show/layout/boxes.ts CAPTION_BAND.vertical), over the desk, below both faces.
 *   Landscape  this look's own lane: when captions are on, the lower third collapses to ONE row (topic tab,
 *              DEVELOPING, source line) and the caption plate takes the headline row and the source row.
 */
import {CAPTION_BAND} from '../../../layout/boxes.ts';
import type {Format, Rect} from '../cameras.ts';

export const ROW_GAP = 8;

export type ThirdSpec = {
	x: number;
	y: number;
	/** Widest the headline plate may be. With `fill` it is always this wide; without, it hugs the headline. */
	w: number;
	fill: boolean;
	kickerH: number;
	plateH: number;
	sourceH: number;
	/** Largest headline size (one line); two lines are set as large as the plate allows. */
	maxSize: number;
	sourceAlign: 'left' | 'right';
	/** Widest the source line may be (the type shrinks to fit, never under 24 px). */
	sourceMaxW: number;
};

export const THIRD: Record<Format, ThirdSpec> = {
	landscape: {x: 96, y: 812, w: 1196, fill: false, kickerH: 46, plateH: 112, sourceH: 40, maxSize: 52, sourceAlign: 'left', sourceMaxW: 1196},
	// the source line stays right of Zoo's clear zone (x 583), so it is at most 440 px wide
	vertical: {x: 54, y: 596, w: 972, fill: true, kickerH: 62, plateH: 138, sourceH: 52, maxSize: 62, sourceAlign: 'right', sourceMaxW: 440},
};

export type ThirdRows = {kicker: Rect; plate: Rect; source: Rect; bottom: number};

export const thirdRows = (t: ThirdSpec): ThirdRows => {
	const plateY = t.y + t.kickerH + ROW_GAP;
	const sourceY = plateY + t.plateH + ROW_GAP;
	return {
		kicker: {x: t.x, y: t.y, w: t.w, h: t.kickerH},
		plate: {x: t.x, y: plateY, w: t.w, h: t.plateH},
		source: {x: t.sourceAlign === 'left' ? t.x : t.x + t.w - t.sourceMaxW, y: sourceY, w: t.sourceMaxW, h: t.sourceH},
		bottom: sourceY + t.sourceH,
	};
};

/** The lower third with captions on (landscape): one row only. */
export const thirdRowCaptioned = (t: ThirdSpec): Rect => ({x: t.x, y: t.y, w: t.w, h: t.kickerH});

/** Where the caption plate goes. Landscape: two lines at the show's 50 px caption size fit (2 x 56 + 24 = 136). */
export const CAPTION_LANE: Record<Format, Rect> = {
	landscape: {x: 460, y: 876, w: 1000, h: 144},
	vertical: CAPTION_BAND.vertical,
};

/** The channel bug: right-aligned on the safe edge, level with the headline plate (landscape). */
export const BUG = {right: 1824, size: 34} as const;

/** The review badge "DEV FIXTURE · not real news" (never part of a published video): bottom right in landscape. */
export const REVIEW_BADGE = {landscape: {x: 1462, y: 982, w: 362, h: 44}} as const;

/**
 * The Short's head column: the channel bug and the review badge, top left inside the safe area. The story picture
 * starts right of it.
 */
export const SHORT_HEAD: Rect = {x: 54, y: 204, w: 372, h: 118};
export const SHORT_PICTURE = {x0: SHORT_HEAD.x + SHORT_HEAD.w + 20, top: 200, base: 548, horizon: 530} as const;
