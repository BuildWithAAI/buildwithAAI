/**
 * The network desk's own geometry checks (pure), round D (owner decision 2026-11-29). For one camera and one topic, in
 * screen px, at rest and pushed in:
 *   SL5    the outline weight of the camera (3.5 x S px, 3-6 px);
 *   MO18   every on-camera head inside the format's safe area;
 *   CV4c   the clear zone of ONE HEAD WIDTH around each on-camera head against every high-contrast set edge: the story
 *          screens' bezels, tabs and rods, the lamps, the wall's top frame, the ON AIR sign, any wall seam;
 *   far    every skyline building keeps 0.4 of a head width from each head box (its visible part: what the anchor's own
 *          chair hides does not count);
 *   hero   the hero stays inside its story screen, the screen inside the frame or wholly outside it (never cut by an
 *          edge); landscape: not cut by the frame's top; vertical: below the 96 px margin and inside the safe width;
 *   seat   (round D) Badger sits right next to Zoo; a single never shows a sliver of the other host: his chair and his
 *          body are wholly outside the frame;
 *   desk   (vertical) the desk top ends by V_DESK_LINE, so the caption lane fits under it above the Shorts UI.
 * Rules that need the furniture slots too (the lower third and the caption lane clear the desk, nothing covers the ON
 * AIR sign) are in setProblems; the CV4b torso backdrop is torsoTokens.
 */
import {FRAME, SAFE} from '../../layout/shots.ts';
import {BADGER_BODY, ZOO_BODY} from '../../../branding/characterFrames.ts';
import {lowerThirdEnvelope, slotItems, camWhere, type Labeled} from '../../studio/checks.ts';
import type {CameraSlots, CameraSpec, TopicId} from '../../studio/types.ts';
import {V_DESK_LINE} from '../../studio/vertical.ts';
import type {Format} from '../../types.ts';
import {SKYLINE} from './skyline.ts';
import {BADGER_HEAD, BADGER_Y, BEZEL, DESK_LIP, DESK_TOP, FAR_CLEAR, HERO_BOX, MULLION, ZOO_HEAD, heroCellIn, studioOf, type Camera, type Rect, type ShotName, type StudioSpec} from './studio.ts';
import {D} from './tokens.ts';

type Named = {name: string; r: Rect};

const toScreen = (c: Camera, r: Rect): Rect => ({x: c.tx + r.x * c.S, y: c.ty + r.y * c.S, w: r.w * c.S, h: r.h * c.S});
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const grow = (r: Rect, d: number): Rect => ({x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d});
const clip = (a: Rect, b: Rect): Rect | null => {
	const x0 = Math.max(a.x, b.x);
	const y0 = Math.max(a.y, b.y);
	const x1 = Math.min(a.x + a.w, b.x + b.w);
	const y1 = Math.min(a.y + a.h, b.y + b.h);
	return x1 > x0 && y1 > y0 ? {x: x0, y: y0, w: x1 - x0, h: y1 - y0} : null;
};
/** a minus b, as up to four rects. */
const minus = (a: Rect, b: Rect): Rect[] => {
	const c = clip(a, b);
	if (!c) return [a];
	const out: Rect[] = [];
	if (c.y > a.y) out.push({x: a.x, y: a.y, w: a.w, h: c.y - a.y});
	if (c.y + c.h < a.y + a.h) out.push({x: a.x, y: c.y + c.h, w: a.w, h: a.y + a.h - c.y - c.h});
	if (c.x > a.x) out.push({x: a.x, y: c.y, w: c.x - a.x, h: c.h});
	if (c.x + c.w < a.x + a.w) out.push({x: c.x + c.w, y: c.y, w: a.x + a.w - c.x - c.w, h: c.h});
	return out;
};
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

/** A wall seam (stage units), full height of the wall. */
export const mullionRect = (spec: StudioSpec, i: number): Rect => ({x: spec.mullions[i] - MULLION, y: spec.wall.y, w: 2 * MULLION, h: spec.wall.h});

/** The look's shot behind an engine camera (the camera ids are the look's shot names). */
const shotOf = (cam: CameraSpec): ShotName => cam.id as ShotName;

/** The camera transform at push-in factor k about the camera's anchor. */
const pushed = (cam: CameraSpec, k: number): Camera => ({S: cam.S * k, tx: cam.pushAnchor.x + (cam.tx - cam.pushAnchor.x) * k, ty: cam.pushAnchor.y + (cam.ty - cam.pushAnchor.y) * k});

/** A story screen with its bezel (stage units). */
export const bezelRect = (m: Rect): Rect => grow(m, BEZEL);

/** The hero's box on one screen (stage units; a generic box, the checks do not see the drawing). */
export const heroRectIn = (m: Rect): Rect => {
	const c = heroCellIn(m);
	return {x: c.x + HERO_BOX.x * c.k, y: c.horizon - HERO_BOX.top * c.k, w: HERO_BOX.w * c.k, h: HERO_BOX.h * c.k};
};

/** The ON AIR sign's plate in stage units (set/props.tsx OnAirSign: its width follows the text, 3.485 x h). */
export const onAirStage = (format: Format, shot?: ShotName): Rect | null => {
	const a = (shot ? studioOf(format, shot) : studioOf(format, format === 'landscape' ? 'two' : 'short')).onAir;
	if (!a) return null;
	const w = a.h * (0.38 * 2 + 0.2 * 2 + 0.3 + 0.5 * 4.05);
	return {x: a.x - w / 2, y: a.y, w, h: a.h};
};

/** The high-contrast set pieces a camera sees (stage units). */
export const setPieces = (spec: StudioSpec, withSign: boolean, sign: Rect | null): Named[] => [
	...spec.mullions.map((m, i) => ({name: `wall seam ${m}`, r: mullionRect(spec, i)})),
	{name: 'wall frame top', r: {x: spec.wall.x, y: spec.wall.y - 22, w: spec.wall.w, h: 22}},
	...spec.monitors.flatMap((m, i) => [
		{name: `story screen ${i + 1}`, r: bezelRect(m)},
		{name: `story screen ${i + 1} rods`, r: {x: m.x, y: spec.lamps.y, w: m.w, h: m.y - BEZEL - spec.lamps.y}},
	]),
	...spec.lamps.xs.map((x) => ({name: `lamp ${Math.round(x)}`, r: {x: x - 24, y: spec.lamps.y, w: 48, h: 52}})),
	...(withSign && sign ? [{name: 'ON AIR sign', r: sign}] : []),
];

/** Each head on camera (stage units) and the chair behind it. */
const headsOf = (cam: CameraSpec, spec: StudioSpec) => [
	...(cam.cast.includes('zoo') ? [{name: 'Zoo', stage: ZOO_HEAD, chair: spec.zooChair as Rect}] : []),
	...(cam.cast.includes('badger') ? [{name: 'Badger', stage: {...BADGER_HEAD, x: BADGER_HEAD.x + spec.badgerX, y: BADGER_HEAD.y + BADGER_Y}, chair: spec.badgerChair as Rect}] : []),
];

/** The off-camera host's chair and body (stage units): a single never shows any of it. */
const otherHost = (cam: CameraSpec, spec: StudioSpec): Named[] => {
	if (cam.cast.length !== 1) return [];
	return cam.cast[0] === 'zoo'
		? [
				{name: "Badger's seat", r: spec.badgerChair},
				{name: "Badger's body", r: {...BADGER_BODY, x: BADGER_BODY.x + spec.badgerX, y: BADGER_BODY.y + BADGER_Y}},
			]
		: [
				{name: "Zoo's chair", r: spec.zooChair},
				{name: "Zoo's body", r: {...ZOO_BODY, h: -ZOO_BODY.y + DESK_TOP}},
			];
};

/** Round D repair: the indices of the story screens whose bezel a card box covers in this camera (unpushed). */
export const screensBehind = (format: Format, cam: CameraSpec, box: Rect): number[] => {
	if (cam.full) return [];
	return studioOf(format, shotOf(cam))
		.monitors.map((m, i) => (hit(toScreen(pushed(cam, 1), bezelRect(m)), box) ? i : -1))
		.filter((i) => i >= 0);
};

export const problems = (format: Format, cam: CameraSpec, topic: TopicId): string[] => {
	void topic; // the story picture is the same construction for every topic (one hero box per screen)
	const out: string[] = [];
	if (cam.full) return out;
	const spec = studioOf(format, shotOf(cam));
	const size = {w: FRAME[format].width, h: FRAME[format].height};
	const safe = SAFE[format];
	const frameRect: Rect = {x: 0, y: 0, w: size.w, h: size.h};
	for (const k of cam.push > 1 ? [1, cam.push] : [1]) {
		const c = pushed(cam, k);
		const where = `${camWhere(cam)}${k > 1 ? ' (pushed in)' : ''}`;
		const px = 3.5 * c.S;
		if (px < 3 || px > 6) out.push(`${where}: outline ${px.toFixed(2)} px is outside 3-6 px`);

		const things = setPieces(spec, cam.dressing.onAir, onAirStage(format, shotOf(cam)))
			.map((p) => ({name: p.name, r: toScreen(c, p.r)}))
			.filter((p) => hit(p.r, frameRect));

		// --- heads: safe area and the one-head-width clear zone
		const heads = headsOf(cam, spec);
		for (const h of heads) {
			const r = toScreen(c, h.stage);
			if (r.x < safe.left || r.x + r.w > safe.right || r.y < safe.top || r.y + r.h > safe.bottom) out.push(`${where}: ${h.name}'s head is outside the safe area`);
			const zone = grow(r, r.w);
			for (const t of things) if (hit(zone, t.r)) out.push(`${where}: ${t.name} is inside ${h.name}'s clear zone (one head width = ${Math.round(r.w)} px)`);
		}

		// --- the skyline against each head (0.4 of a head width; what the chair hides does not count)
		for (const h of heads) {
			const zones = minus(grow(h.stage, h.stage.w * FAR_CLEAR), {...h.chair, h: 1000});
			for (const b of [...SKYLINE.far, ...SKYLINE.near]) {
				const box: Rect = {x: b.x, y: b.top, w: b.w, h: DESK_TOP - b.top};
				if (box.h > 0 && zones.some((z) => hit(z, box))) out.push(`${where}: a skyline building at x ${b.x} (top ${b.top}) is within ${FAR_CLEAR} head widths of ${h.name}'s head`);
			}
		}

		// --- the story screens and their heroes
		spec.monitors.forEach((m, i) => {
			const bz = toScreen(c, bezelRect(m));
			if (hit(bz, frameRect) && !inside(bz, frameRect)) out.push(`${where}: story screen ${i + 1} is cut by the frame edge (x ${Math.round(bz.x)}-${Math.round(bz.x + bz.w)}, y ${Math.round(bz.y)}-${Math.round(bz.y + bz.h)})`);
			const hb = heroRectIn(m);
			if (!inside(hb, m)) out.push(`${where}: the hero leaves story screen ${i + 1}`);
			const hs = toScreen(c, hb);
			if (!hit(hs, frameRect)) return;
			if (format === 'landscape') {
				if (hs.y < 8) out.push(`${where}: the hero is cut by the top of the frame (top at ${Math.round(hs.y)})`);
			} else {
				if (hs.y < 96) out.push(`${where}: the hero starts at y ${Math.round(hs.y)}, above the 96 px margin`);
				if (hs.x < safe.left || hs.x + hs.w > safe.right) out.push(`${where}: the hero leaves the safe width`);
			}
		});
		if (cam.framesHero && !spec.monitors.some((m) => inside(toScreen(c, bezelRect(m)), frameRect))) out.push(`${where}: no story screen is in frame (framesHero)`);

		// --- seat: no sliver of the other host in a single
		for (const t of otherHost(cam, spec)) {
			const r = toScreen(c, t.r);
			if (hit(r, frameRect)) out.push(`${where}: ${t.name} shows in this single (x ${Math.round(r.x)}-${Math.round(r.x + r.w)})`);
		}

		// --- the desk (vertical): the desk top ends by V_DESK_LINE, so the caption lane fits under it above the Shorts UI
		const lip = c.ty + DESK_LIP * c.S;
		if (format === 'vertical' && lip > V_DESK_LINE + 0.5) out.push(`${where}: the desk top ends at y ${Math.round(lip)}, below the vertical desk line (${V_DESK_LINE})`);
	}
	return out;
};

/** The desk top's lowest edge on screen (px, at rest; news cameras do not push in, D16). */
export const slabBottom = (cam: CameraSpec): number => cam.ty + DESK_LIP * cam.S;

/**
 * Rules between the set and the furniture slots (SPEC §9 T2 (5)): the tallest landscape lower third sits on the desk
 * front, below the desk top (it must not cross the desk edge); the caption lane sits below the desk top; no furniture
 * row covers the ON AIR sign (the podcast set's header-row rule, layout/checks.ts). Worst-case boxes come from
 * studio/checks.ts.
 */
export const setProblems = (cam: CameraSpec, slots: CameraSlots): string[] => {
	const out: string[] = [];
	if (cam.full) return out;
	const where = camWhere(cam);
	const slab = slabBottom(cam);
	if (slots.lowerThird && cam.format === 'landscape') {
		const top = Math.min(...lowerThirdEnvelope(cam.format, slots.lowerThird).map((b) => b.box.y));
		if (top < slab) out.push(`${where}: the tallest lower third (top ${Math.round(top)}) overlaps the desk top (bottom ${Math.round(slab)})`);
	}
	if (slots.captions.y < slab) out.push(`${where}: the caption lane (top ${Math.round(slots.captions.y)}) overlaps the desk top (bottom ${Math.round(slab)})`);
	const sign = onAirStage(cam.format, shotOf(cam));
	if (cam.dressing.onAir && sign) {
		const r = toScreen(cam, sign);
		const rows: Labeled[] = [...slotItems(cam.format, slots, 'lowerThird', true), ...slotItems(cam.format, slots, 'tagRow'), ...slotItems(cam.format, slots, 'captioned')];
		for (const t of rows) if (hit(t.box, r)) out.push(`${where}: the ${t.what} covers the ON AIR sign`);
	}
	return out;
};

/**
 * CV4b: the palette tokens behind Zoo's torso (from under his head to the desk top, his body's full width), in stage
 * units: his chair's cushion where it covers the torso, and the video wall's glow band wherever it does not.
 */
export const torsoTokens = (format: Format, cushionFill: string): Array<{what: string; token: string}> => {
	const spec = studioOf(format, format === 'landscape' ? 'two' : 'short');
	const torso: Rect = {x: ZOO_BODY.x, y: ZOO_HEAD.y + ZOO_HEAD.h, w: ZOO_BODY.w, h: DESK_TOP - (ZOO_HEAD.y + ZOO_HEAD.h)};
	const ch = spec.zooChair;
	const cushion: Rect = {x: ch.x + 16, y: ch.y + 16, w: ch.w - 32, h: DESK_TOP + 4 - ch.y - 16};
	const out: Array<{what: string; token: string}> = [];
	if (hit(torso, cushion)) out.push({what: "Zoo's chair", token: cushionFill});
	if (minus(torso, cushion).length > 0) out.push({what: 'wall glow', token: D.glow}, {what: "Zoo's chair shell", token: D.shell});
	return out;
};
