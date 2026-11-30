/**
 * Shortkit: where every graphic sits on the 1080 x 1920 frame (pure), from the engine's vertical news grid
 * (studio/vertical.ts), and the checks that keep them off the two faces and inside the phone safe area.
 *
 *   y 204-288    tag row: topic tag + DEVELOPING (V_TAG_ROW)        } above the faces
 *   y 300-506    headline plate + source line (V_LOWER_THIRD)        }
 *   y 506-596    optional detail tier, up to two lines (DETAIL)       }
 *   faces        about 35-52% of the height in the outside clips (y 672-998): nothing is drawn there
 *   y 1337-1381  channel mark, right edge at x 950 (out of the Shorts buttons column), on the desk front
 *   y 1397-1536  captions (V_LANE_D, the engine's news Short caption lane), on the desk front
 *   y 1536-1920  the player's own UI: nothing but the review badges of a test render
 * The sources card at the end (V_CARD, from y 300) is sized to its rows: up to 3 sources it ends by y 760 (over the
 * top of the host's hair at most); with 4 or more it covers the held last picture on purpose (no one speaks there).
 */
import type {Box} from '../../diagram/layout.ts';
import {SAFE, SHORTS_BUTTONS, FRAME} from '../../layout/shots.ts';
import {FURNITURE_ROWS} from '../../furniture/rules.ts';
import {V_CARD, V_LANE_D, V_LOWER_THIRD, V_TAG_ROW} from '../../studio/vertical.ts';
import {t} from '../../graphics/textSpec.ts';
import {OUTLINE} from '../../graphics/theme.ts';

export const W = FRAME.vertical.width;
export const H = FRAME.vertical.height;

/** The faces' band in the outside clips, as fractions of the height (measured on the stand-in start frame). */
export const FACES_DEFAULT = {top: 0.35, bottom: 0.52} as const;

/** The channel mark's chip: right edge, top and height (its width follows the name). */
export const MARK = {right: SHORTS_BUTTONS.x, y: 1337, h: 44, maxW: 420} as const;

const R = FURNITURE_ROWS.vertical;

/**
 * The optional detail tier (onScreen.detail, e.g. a source's caveat): a second slate tier, drawn like the source tier
 * (same tone, outline and 40 px side padding), DETAIL.gap under the source tier, at most two lines of body text
 * (30 -> 24 px). Its worst case sits under a two-line plate's source: y 506-596, above the faces (y 672).
 */
export const DETAIL = {
	gap: R.gap,
	padY: 8,
	/** text width: the source tier's (sourceMaxW minus the tier's 40 px padding) */
	textW: V_LOWER_THIRD.sourceMaxW - 40,
	spec: t('body', 700, 30, 24, 2, 1.1),
	/** text height: two lines at the largest size */
	textH: 2 * 30 * 1.1,
} as const;
/** The detail tier's height for a text block `textH` px tall (worst case: two lines at 30 px). */
export const detailH = (textH: number = DETAIL.textH): number => Math.ceil(textH + 2 * OUTLINE + 2 * DETAIL.padY);
/** The detail tier's top under a plate of `lines` lines (the source tier's bottom plus the gap). */
export const detailY = (lines: 1 | 2): number => V_LOWER_THIRD.y + (lines === 1 ? R.plate1 : R.plate2) + R.source + DETAIL.gap;

/** Worst-case boxes of the furniture (a DEVELOPING row, a two-line plate, a two-line detail tier). */
export const boxes = (): Record<string, Box> => ({
	tagRow: {x: V_TAG_ROW.x, y: V_TAG_ROW.y, w: V_TAG_ROW.maxW, h: R.developing},
	lowerThird: {x: V_LOWER_THIRD.x, y: V_LOWER_THIRD.y, w: V_LOWER_THIRD.maxW, h: R.plate2 + R.gap + R.source},
	detail: {x: V_LOWER_THIRD.x, y: detailY(2), w: V_LOWER_THIRD.sourceMaxW, h: detailH()},
	channelMark: {x: MARK.right - MARK.maxW, y: MARK.y, w: MARK.maxW, h: MARK.h},
	captions: V_LANE_D,
});

/** The sources card: the engine's full Short card, sized to its rows (header 72, padding 2 x 26, footer 48, 96 a row). */
export const cardBox = (rows: number): Box => {
	const h = Math.min(V_CARD.h, 72 + 2 * 26 + 48 + Math.max(1, rows) * 96);
	return {...V_CARD, h};
};

/** Layout problems (empty when every box keeps off the faces, inside the safe area and out of the buttons column). */
export const layoutIssues = (faces: {top: number; bottom: number} = FACES_DEFAULT): string[] => {
	const out: string[] = [];
	const S = SAFE.vertical;
	const fy0 = faces.top * H;
	const fy1 = faces.bottom * H;
	for (const [name, b] of Object.entries(boxes())) {
		if (b.x < S.left || b.x + b.w > S.right || b.y < S.top || b.y + b.h > S.bottom) out.push(`${name} ${JSON.stringify(b)} leaves the safe area ${JSON.stringify(S)}`);
		if (b.y < fy1 && b.y + b.h > fy0) out.push(`${name} ${JSON.stringify(b)} crosses the faces (y ${Math.round(fy0)}-${Math.round(fy1)})`);
		if (b.y + b.h > SHORTS_BUTTONS.y && b.x + b.w > SHORTS_BUTTONS.x) out.push(`${name} ${JSON.stringify(b)} reaches into the Shorts buttons column (x > ${SHORTS_BUTTONS.x}, y > ${SHORTS_BUTTONS.y})`);
	}
	return out;
};
