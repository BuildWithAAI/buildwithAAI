/**
 * Generic layout checks for any studio camera (pure; SPEC §9 T1, used by the studio matrices T2). Each check returns
 * one message per defect, [] when clean; tests/studio-checks.test.ts proves each with a planted defect.
 *  - checkCamera: outline 3-6 px at rest and pushed in (SL5); faces inside SAFE, off the caption lane and (Shorts)
 *    clear of the action buttons; Zoo's head width inside the §6.4 band.
 *  - checkBoxes: a segment's card and source line inside SAFE and outside the face clear zones (Zoo one head width,
 *    Badger 24 px; CV4c), and the card's slide-in path (CardIn enters from off-frame on its `from` side) never
 *    crosses a face.
 *  - checkSlots: furniture rows, segment tag and kicker inside SAFE, outside the clear zones, clear of each other, of
 *    the scene's card and source, of the caption lane, and (vertical) of the Shorts buttons.
 *  - tokenLightness: CIE L* of a palette token (CV4b: the token behind Zoo's torso keeps L* >= 60).
 * Faces come from the camera's own transform and Badger ground; furniture and cards are never pushed in, faces are.
 */
import type {Format, ShowSegment} from '../types.ts';
import type {Box} from '../diagram/layout.ts';
import type {SegmentBoxes} from '../layout/boxes.ts';
import {SAFE, SHORTS_BUTTONS, FRAME} from '../layout/shots.ts';
import {BADGER_HEAD, ZOO_HEAD} from '../layout/stage.ts';
import {clearance, grow, inside, overlap, type Face} from '../layout/checks.ts';
import type {CameraSlots, CameraSpec, DevelopingRightSlot, LowerThirdSlot, SegmentTagSlot, TagRowSlot} from './types.ts';

export type Labeled = {what: string; box: Box};

/** "studio/format/camera id", the prefix of every message. */
export const camWhere = (cam: CameraSpec): string => `${cam.studio}/${cam.format}/${cam.id}`;

/** On-camera face boxes (px) at push-in factor k about the camera's anchor (1 = no push). */
export const camFaces = (cam: CameraSpec, k = 1): Face[] => {
	if (cam.full) return [];
	const a = cam.pushAnchor;
	return cam.cast.map((who) => {
		const h = who === 'zoo' ? ZOO_HEAD : {...BADGER_HEAD, x: BADGER_HEAD.x + cam.badgerGround.x, y: BADGER_HEAD.y + cam.badgerGround.y};
		const r = {x: cam.tx + h.x * cam.S, y: cam.ty + h.y * cam.S, w: h.w * cam.S, h: h.h * cam.S};
		return {who, box: {x: a.x + (r.x - a.x) * k, y: a.y + (r.y - a.y) * k, w: r.w * k, h: r.h * k}};
	});
};

/** The face boxes at rest and pushed in, each with its clear zone. */
const zones = (cam: CameraSpec): Array<{who: Face['who']; zone: Box; at: string}> => {
	const ks = cam.push > 1 ? [1, cam.push] : [1];
	return ks.flatMap((k) => camFaces(cam, k).map((f) => ({who: f.who, zone: grow(f.box, clearance(f)), at: k > 1 ? ' (pushed in)' : ''})));
};

/** Zoo's on-screen head width (px, at rest). */
export const headWidth = (cam: CameraSpec): number => ZOO_HEAD.w * cam.S;

/** §6.4 head-size band (px); `wideL` (the end screen) is exempt, as in the podcast set. */
export const HEAD_BAND: Record<Format, {two: readonly [number, number]; zoo: readonly [number, number]}> = {
	landscape: {two: [150, 200], zoo: [210, 260]},
	vertical: {two: [165, 210], zoo: [210, 260]},
};

/**
 * C2 repair 2 (art check): a news Short's two-shot carries Zoo's head about 1.4x the round-3 size (232 px), so the
 * news studios' vertical two-shots keep this band instead of HEAD_BAND.vertical.two (the podcast set keeps its own).
 */
export const NEWS_V_TWO_BAND = [215, 245] as const;

const OUTLINE = {min: 3, max: 6, k: 3.5} as const;
const px = (n: number) => n.toFixed(2);

export const checkCamera = (cam: CameraSpec, lane: Box): string[] => {
	const out: string[] = [];
	if (cam.full) return out;
	const where = camWhere(cam);
	const lo = OUTLINE.k * cam.S;
	const hi = lo * Math.max(1, cam.push);
	if (lo < OUTLINE.min - 1e-9 || hi > OUTLINE.max + 1e-9) out.push(`${where}: outline ${px(lo)}-${px(hi)} px outside ${OUTLINE.min}-${OUTLINE.max} px`);
	for (const k of cam.push > 1 ? [1, cam.push] : [1])
		for (const f of camFaces(cam, k)) {
			const at = `${where} ${f.who} face${k > 1 ? ' (pushed in)' : ''}`;
			if (!inside(f.box, SAFE[cam.format])) out.push(`${at} leaves the safe area: ${JSON.stringify(f.box)}`);
			if (overlap(f.box, lane)) out.push(`${at} is under the caption lane`);
			if (cam.format === 'vertical' && f.box.y + f.box.h > SHORTS_BUTTONS.y && f.box.x + f.box.w > SHORTS_BUTTONS.x) out.push(`${at} reaches the Shorts buttons (x > ${SHORTS_BUTTONS.x})`);
		}
	const kind = cam.cast.length === 2 ? 'two' : cam.cast.length === 1 && cam.cast[0] === 'zoo' ? 'zoo' : null;
	if (kind && cam.id !== 'wideL' && cam.intent !== 'wideL') {
		const [a, b] = kind === 'two' && cam.format === 'vertical' && cam.studio !== 'podcast' ? NEWS_V_TWO_BAND : HEAD_BAND[cam.format][kind];
		const w = headWidth(cam);
		if (w < a || w > b) out.push(`${where}: Zoo's head is ${px(w)} px wide (${kind === 'two' ? 'two-shots' : 'Zoo singles'} keep ${a}-${b} px)`);
	}
	return out;
};

/** The region a card sweeps while it slides in from off-frame on its `from` side (parts.tsx Enter). */
const entryPath = (b: Box, from: SegmentBoxes['from'], format: Format): Box => {
	const F = FRAME[format];
	if (from === 'left') return {x: 0, y: b.y, w: b.x + b.w, h: b.h};
	if (from === 'right') return {x: b.x, y: b.y, w: F.width - b.x, h: b.h};
	if (from === 'top') return {x: b.x, y: 0, w: b.w, h: b.y + b.h};
	return {x: b.x, y: b.y, w: b.w, h: F.height - b.y};
};

/** `hasCard` false: the scene draws no card (only its source line, if any, is checked). */
export const checkBoxes = (cam: CameraSpec, seg: ShowSegment, b: SegmentBoxes, hasCard = true): string[] => {
	const out: string[] = [];
	const where = `${camWhere(cam)}/${seg}`;
	const items: Labeled[] = [];
	if (b.card && seg !== 'beat' && hasCard) items.push({what: 'card', box: b.card});
	if (b.source) items.push({what: 'source line', box: b.source});
	const zs = zones(cam);
	for (const t of items) {
		if (!inside(t.box, SAFE[cam.format])) out.push(`${where}: ${t.what} leaves the safe area: ${JSON.stringify(t.box)}`);
		for (const z of zs) if (overlap(z.zone, t.box)) out.push(`${where}: ${t.what} is inside ${z.who}'s face clear zone${z.at}`);
	}
	if (b.card && seg !== 'beat' && hasCard) {
		const path = entryPath(b.card, b.from, cam.format);
		for (const f of camFaces(cam)) if (overlap(path, f.box)) out.push(`${where}: the card enters from the ${b.from} across ${f.who}'s face`);
	}
	return out;
};

/**
 * Fixed heights (px) of the furniture rows at their tallest (§6.3 "Fixed heights"); widths are the slots' maxW.
 * `tag` and `gap` are the topic tag alone and the gap to DEVELOPING, for a row that stacks (TagRowSlot.stack).
 */
export const FURNITURE_H = {
	segmentTag: 60,
	landscape: {tagRow: 84, tagTier: 84, plate: 110, source: 48, tag: 44, gap: 12},
	vertical: {tagRow: 84, tagTier: 0, plate: 150, source: 44, tag: 48, gap: 12},
} as const;

/**
 * The tag row's worst-case box: maxW wide from its aligned edge, as tall as the DEVELOPING tab with "as of"; a row
 * that may stack also covers the tag's own line under it ('down') or above it ('up').
 */
export const tagRowEnvelope = (format: Format, s: TagRowSlot): Box => {
	const H = FURNITURE_H[format];
	const x = s.align === 'left' ? s.x : s.x - s.maxW;
	if (!s.stack) return {x, y: s.y, w: s.maxW, h: H.tagRow};
	const h = H.tag + H.gap + H.tagRow;
	return {x, y: s.stack === 'down' ? s.y : s.y - H.tag - H.gap, w: s.maxW, h};
};

/** The lower third's worst-case rows: tag tier + two-line plate (one block, maxW wide), then the source tier. */
export const lowerThirdEnvelope = (format: Format, s: LowerThirdSlot): Labeled[] => {
	const H = FURNITURE_H[format];
	const top = s.edge === 'top' ? s.y : s.y - (H.tagTier + H.plate + H.source);
	const srcX = s.sourceAlign === 'left' ? s.x : s.x + s.maxW - s.sourceMaxW;
	return [
		{what: 'lower third', box: {x: s.x, y: top, w: s.maxW, h: H.tagTier + H.plate}},
		{what: 'lower-third source', box: {x: srcX, y: top + H.tagTier + H.plate, w: s.sourceMaxW, h: H.source}},
	];
};

export const developingRightBox = (format: Format, s: DevelopingRightSlot): Box => ({x: s.right - s.maxW, y: s.y, w: s.maxW, h: FURNITURE_H[format].tagRow});
export const segmentTagBox = (s: SegmentTagSlot): Box => ({x: s.x, y: s.y, w: s.maxW, h: FURNITURE_H.segmentTag});

/**
 * The furniture a camera draws in one mode, as worst-case boxes: `lowerThird` (headline scenes; in vertical the header
 * row's tag row too, since the vertical lower third has no tag tier), `tagRow` (every other scene, plus the segment tag
 * when `segmentTag`), `captioned` (landscape with captions on: the collapsed tag row).
 */
export const slotItems = (format: Format, s: CameraSlots, mode: 'lowerThird' | 'tagRow' | 'captioned', segmentTag = false): Labeled[] => {
	const out: Labeled[] = [];
	if (mode === 'lowerThird' && s.lowerThird) {
		out.push(...lowerThirdEnvelope(format, s.lowerThird));
		if (format === 'vertical') out.push({what: 'tag row', box: tagRowEnvelope(format, s.tagRow)});
	} else out.push({what: 'tag row', box: tagRowEnvelope(format, mode === 'captioned' ? s.tagRowCaptioned : s.tagRow)});
	if (s.developingRight) out.push({what: 'DEVELOPING', box: developingRightBox(format, s.developingRight)});
	if (segmentTag && s.segmentTag) out.push({what: 'segment tag', box: segmentTagBox(s.segmentTag)});
	return out;
};

/**
 * `items` are drawn together and must clear each other; `against` (the scene's card, source, kicker) and `lane` (the
 * caption lane, when captions are on) must clear every item.
 */
export const checkSlots = (cam: CameraSpec, items: Labeled[], o: {against?: Labeled[]; lane?: Box | null} = {}): string[] => {
	const out: string[] = [];
	const where = camWhere(cam);
	const zs = zones(cam);
	items.forEach((t, i) => {
		if (!inside(t.box, SAFE[cam.format])) out.push(`${where}: ${t.what} leaves the safe area: ${JSON.stringify(t.box)}`);
		for (const z of zs) if (overlap(z.zone, t.box)) out.push(`${where}: ${t.what} is inside ${z.who}'s face clear zone${z.at}`);
		for (const u of items.slice(i + 1)) if (overlap(t.box, u.box)) out.push(`${where}: ${t.what} overlaps ${u.what}`);
		for (const u of o.against ?? []) if (overlap(t.box, u.box)) out.push(`${where}: ${t.what} overlaps the ${u.what}`);
		if (o.lane && overlap(t.box, o.lane)) out.push(`${where}: ${t.what} overlaps the caption lane`);
		if (cam.format === 'vertical' && t.box.x + t.box.w > SHORTS_BUTTONS.x && t.box.y + t.box.h > SHORTS_BUTTONS.y) out.push(`${where}: ${t.what} reaches the Shorts buttons (x > ${SHORTS_BUTTONS.x}, y > ${SHORTS_BUTTONS.y})`);
	});
	return out;
};

/** No furniture row, card or source line enters the review badges' band (news mode, layout/boxes.ts REVIEW_NEWS). */
export const checkReviewBand = (cam: CameraSpec, items: Labeled[], band: Box): string[] =>
	items.filter((t) => overlap(t.box, band)).map((t) => `${camWhere(cam)}: ${t.what} overlaps the review badges`);

/** CIE L* (D65) of a palette token '#RRGGBB' (sRGB). */
export const tokenLightness = (token: string): number => {
	const m = /^#([0-9a-f]{6})$/i.exec(token);
	if (!m) throw new Error(`tokenLightness: "${token}" is not a #RRGGBB palette token`);
	const lin = [0, 2, 4].map((i) => {
		const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	const Y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
	return Y > 216 / 24389 ? 116 * Math.cbrt(Y) - 16 : (24389 / 27) * Y;
};
