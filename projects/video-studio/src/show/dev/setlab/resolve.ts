/**
 * Pure part of the set lab: resolves a design's camera, the furniture defaults, and the checks every design must pass
 * before it is judged (camera scale = production line weight, seats, boxes inside the frame).
 */
import type {Format} from '../../types.ts';
import type {LowerThirdSlot, TagRowSlot, DevelopingRightSlot} from '../../studio/types.ts';
import {CHANNEL_BUG} from '../../studio/types.ts';
import {LINE} from '../../../characters/palette.ts';
import {BADGER_EYES, BADGER_HEAD, ZOO_EYES, ZOO_HEAD} from '../../layout/stage.ts';
import {CAMERA_ROLE, LAB_CAMERAS, type LabCam, type LabCameraId, type Rect, type SetDesign} from './types.ts';

export const FRAME_SIZE: Record<Format, {width: number; height: number}> = {landscape: {width: 1920, height: 1080}, vertical: {width: 1080, height: 1920}};

/** Outline width on screen must stay in 3-6 px (ART_GUIDE SL5): S in [3 / 3.5, 6 / 3.5]. */
export const S_MIN = 3 / LINE.width;
export const S_MAX = 6 / LINE.width;

/** The clip: 4 seconds at 30 fps. */
export const CLIP_FRAMES = 120;
export const FPS = 30;
export const PUSH_TO = 1.04;

/** Default furniture slots: the production newsroom's (studios/newsroom spec.slots, round C) for the nearest camera. */
const LT_LANDSCAPE: LowerThirdSlot = {x: 96, y: 784, edge: 'top', maxW: 1300, sourceAlign: 'left', sourceMaxW: 1300};
const LT_SINGLE: LowerThirdSlot = {x: 96, y: 784, edge: 'top', maxW: 880, sourceAlign: 'left', sourceMaxW: 880};
const LT_VERTICAL: LowerThirdSlot = {x: 54, y: 300, edge: 'top', maxW: 972, sourceAlign: 'left', sourceMaxW: 972};
const TAG_LANDSCAPE: TagRowSlot = {x: 96, y: 784, maxW: 880, align: 'left'};
const TAG_VERTICAL: TagRowSlot = {x: 54, y: 204, maxW: 500, align: 'left'};
export const DEVELOPING_RIGHT_V: DevelopingRightSlot = {right: 1026, y: 204, maxW: 440};

export const DEFAULT_SLOTS: Record<LabCameraId, {lowerThird: LowerThirdSlot | null; tagRow: TagRowSlot; card?: Rect; channelMark: Rect}> = {
	wide: {lowerThird: LT_LANDSCAPE, tagRow: TAG_LANDSCAPE, channelMark: {x: 1524, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h}},
	zoo: {lowerThird: LT_SINGLE, tagRow: TAG_LANDSCAPE, channelMark: {x: 1524, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h}},
	badger: {lowerThird: null, tagRow: TAG_LANDSCAPE, channelMark: {x: 1524, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h}},
	// the production full-height card (newsroom zooR: x 1000, y 138, 824 x 812); the source line goes under it
	cardWide: {lowerThird: null, tagRow: TAG_LANDSCAPE, card: {x: 1000, y: 138, w: 824, h: 812}, channelMark: {x: 96, y: CHANNEL_BUG.y, w: CHANNEL_BUG.w, h: CHANNEL_BUG.h}},
	vTwo: {lowerThird: null, tagRow: TAG_VERTICAL, channelMark: {x: 54, y: 140, w: 300, h: 44}},
	vZoo: {lowerThird: LT_VERTICAL, tagRow: TAG_VERTICAL, channelMark: {x: 54, y: 140, w: 300, h: 44}},
	vBadger: {lowerThird: null, tagRow: TAG_VERTICAL, channelMark: {x: 54, y: 140, w: 300, h: 44}},
};

export const resolveCam = (d: SetDesign, id: LabCameraId): LabCam => {
	const c = d.cameras[id];
	const role = CAMERA_ROLE[id];
	return {
		id,
		format: role.format,
		S: c.S,
		tx: c.at.x - c.look.x * c.S,
		ty: c.at.y - c.look.y * c.S,
		cast: c.cast ?? role.cast,
		badgerSeat: d.seats[role.format].badger,
		pushAnchor: c.pushAnchor ?? c.at,
		storyBox: c.storyBox,
	};
};

/** Stage rect -> screen rect through a camera. */
export const toScreen = (cam: Pick<LabCam, 'S' | 'tx' | 'ty'>, r: Rect): Rect => ({x: cam.tx + r.x * cam.S, y: cam.ty + r.y * cam.S, w: r.w * cam.S, h: r.h * cam.S});

/** Each character's head box and a shoulder box under it, in screen px (for the measure step and the checks). */
export const castBoxes = (cam: LabCam): Partial<Record<'zoo' | 'badger', {head: Rect; shoulders: Rect}>> => {
	const out: Partial<Record<'zoo' | 'badger', {head: Rect; shoulders: Rect}>> = {};
	if (cam.cast.includes('zoo')) {
		const head = toScreen(cam, ZOO_HEAD);
		// Zoo's shoulders: about 2.4 head widths wide, from his chin down 0.9 head heights
		const sw = ZOO_HEAD.w * 2.4;
		const shoulders = toScreen(cam, {x: ZOO_HEAD.x + ZOO_HEAD.w / 2 - sw / 2, y: ZOO_HEAD.y + ZOO_HEAD.h, w: sw, h: ZOO_HEAD.h * 0.9});
		out.zoo = {head, shoulders};
	}
	if (cam.cast.includes('badger')) {
		const b = cam.badgerSeat;
		const h = {x: b.x + BADGER_HEAD.x, y: b.y + BADGER_HEAD.y, w: BADGER_HEAD.w, h: BADGER_HEAD.h};
		const sw = BADGER_HEAD.w * 1.5;
		out.badger = {head: toScreen(cam, h), shoulders: toScreen(cam, {x: h.x + h.w / 2 - sw / 2, y: h.y + h.h, w: sw, h: BADGER_HEAD.h * 0.9})};
	}
	return out;
};

const inside = (r: Rect, f: {width: number; height: number}) => r.x >= 0 && r.y >= 0 && r.x + r.w <= f.width && r.y + r.h <= f.height;

/**
 * Problems of a design ([] = clean). Hard rules only: production line weight (S), every camera present, Badger's
 * head beside Zoo's (eye lines within 0.75 of a Zoo head height, heads not overlapping, gap under 1.5 Zoo head widths),
 * the heads inside the frame, the card and channel mark inside the frame.
 */
export const designProblems = (d: SetDesign): string[] => {
	const p: string[] = [];
	for (const f of ['landscape', 'vertical'] as const) {
		const b = d.seats[f].badger;
		const zooEye = ZOO_EYES.y;
		const badgerEye = b.y + BADGER_EYES.y;
		if (Math.abs(zooEye - badgerEye) > ZOO_HEAD.h * 0.75) p.push(`${f}: Badger's eyes are ${Math.round(Math.abs(zooEye - badgerEye))} units from Zoo's eye line (max ${Math.round(ZOO_HEAD.h * 0.75)})`);
		const gap = b.x + BADGER_HEAD.x - (ZOO_HEAD.x + ZOO_HEAD.w);
		if (gap < 0) p.push(`${f}: Badger's head overlaps Zoo's (gap ${Math.round(gap)} units)`);
		if (gap > ZOO_HEAD.w * 1.5) p.push(`${f}: Badger sits ${Math.round(gap)} units from Zoo's head; "right next to me" means under ${Math.round(ZOO_HEAD.w * 1.5)}`);
	}
	for (const id of LAB_CAMERAS) {
		const c = d.cameras[id];
		if (!c) {
			p.push(`${id}: camera missing`);
			continue;
		}
		if (c.S < S_MIN - 1e-9 || c.S > S_MAX + 1e-9) p.push(`${id}: S ${c.S} gives a ${(c.S * LINE.width).toFixed(2)} px outline (allowed 3-6 px: S ${S_MIN.toFixed(3)}-${S_MAX.toFixed(3)})`);
		const cam = resolveCam(d, id);
		const fr = FRAME_SIZE[cam.format];
		const boxes = castBoxes(cam);
		for (const who of CAMERA_ROLE[id].cast) {
			const b = boxes[who];
			if (!b) p.push(`${id}: ${who} is not drawn`);
			else if (!inside(b.head, fr)) p.push(`${id}: ${who}'s head leaves the frame`);
		}
		if (id === 'cardWide' && c.card && !inside(c.card, fr)) p.push(`${id}: the card leaves the frame`);
		if (c.channelMark && !inside(c.channelMark, fr)) p.push(`${id}: the channel mark leaves the frame`);
	}
	return p;
};
