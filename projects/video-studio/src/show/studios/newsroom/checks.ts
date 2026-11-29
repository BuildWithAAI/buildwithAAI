/**
 * The network desk's own geometry checks (pure), moved from the style frames' checks.ts without their furniture rules
 * (badge, bug, strap, strip, tag rows: those are the engine kit's now, tested against the §6.3 slots in
 * tests/studio-newsroom.test.ts). For one camera and one topic, in screen px, at rest and pushed in:
 *   SL5    the outline weight of the camera (3.5 x S px, 3-6 px);
 *   MO18   every on-camera head inside the format's safe area;
 *   CV4c   the clear zone of ONE HEAD WIDTH around each on-camera head against every high-contrast set edge
 *          (mullions, the wall frame, the hero, the ON AIR sign, the desk signs);
 *   far    every far-layer shape of the topic stays 0.4 of a head width from each head box (its visible part: what
 *          the anchor's own chair hides does not count), and no far block or node straddles a mullion;
 *   hero   the hero stays inside the story panel (landscape), or inside the safe width and below the 96 px margin
 *          (vertical);
 *   desk   a two-line caption zone stays free over the desk front above the Shorts UI (vertical);
 *   edges  no mullion is cut by the frame edge.
 * Rules that need the furniture slots too (the lower third and the caption lane clear the desk, nothing covers the ON
 * AIR sign) are in setProblems; the CV4b torso backdrop is torsoTokens.
 */
import {FRAME, SAFE} from '../../layout/shots.ts';
import {ZOO_BODY} from '../../../branding/characterFrames.ts';
import {lowerThirdEnvelope, slotItems, camWhere, type Labeled} from '../../studio/checks.ts';
import type {CameraSlots, CameraSpec, TopicId} from '../../studio/types.ts';
import type {Format} from '../../types.ts';
import {farBox, farLandscape, farVertical, ringHits, type FarShape} from './backdrops/farData.ts';
import {BADGER_HEAD, BADGER_Y, DESK_SLAB, DESK_TOP, FAR_CLEAR, MULLION, SHOTS, STUDIO, ZOO_HEAD, heroCell, studioOf, type Camera, type Rect, type ShotName, type StudioSpec} from './studio.ts';
import {N} from './tokens.ts';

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

/** Mullion i of a wall (stage units): from the wall's top to its end (a Short's may stop above a face's clear zone). */
export const mullionRect = (spec: StudioSpec, i: number): Rect => {
	const m = spec.mullions[i];
	const end = spec.mullionEnds?.[i] ?? null;
	return {x: m - MULLION, y: spec.wall.y, w: 2 * MULLION, h: (end ?? spec.wall.y + spec.wall.h) - spec.wall.y};
};

/** The look's shot behind an engine camera (the camera ids are the look's shot names). */
const shotOf = (cam: CameraSpec): ShotName => cam.id as ShotName;

/** The camera transform at push-in factor k about the camera's anchor. */
const pushed = (cam: CameraSpec, k: number): Camera => ({S: cam.S * k, tx: cam.pushAnchor.x + (cam.tx - cam.pushAnchor.x) * k, ty: cam.pushAnchor.y + (cam.ty - cam.pushAnchor.y) * k});

/** The hero's box in stage units (a generic 550 x 410 cell box; the checks do not see the drawing). */
const heroRect = (shot: ShotName): Rect => {
	const hero = heroCell(SHOTS[shot]);
	return {x: hero.x + 20 * hero.k, y: hero.horizon - 400 * hero.k, w: 550 * hero.k, h: 410 * hero.k};
};

/** The ON AIR sign's plate in stage units (set/props.tsx OnAirSign: its width follows the text, 3.485 x h). */
export const onAirStage = (format: Format, shot?: ShotName): Rect | null => {
	const a = (shot ? studioOf(format, shot) : STUDIO[format]).onAir;
	if (!a) return null;
	const w = a.h * (0.38 * 2 + 0.2 * 2 + 0.3 + 0.5 * 4.05);
	return {x: a.x - w / 2, y: a.y, w, h: a.h};
};

export const problems = (format: Format, cam: CameraSpec, topic: TopicId): string[] => {
	const out: string[] = [];
	if (cam.full) return out;
	const shot = SHOTS[shotOf(cam)];
	const spec = studioOf(format, shotOf(cam));
	const size = {w: FRAME[format].width, h: FRAME[format].height};
	const safe = SAFE[format];
	const frameRect: Rect = {x: 0, y: 0, w: size.w, h: size.h};
	const hero = heroCell(shot);
	const heroBox = heroRect(shotOf(cam));
	for (const k of cam.push > 1 ? [1, cam.push] : [1]) {
		const c = pushed(cam, k);
		const where = `${camWhere(cam)}${k > 1 ? ' (pushed in)' : ''}`;
		const px = 3.5 * c.S;
		if (px < 3 || px > 6) out.push(`${where}: outline ${px.toFixed(2)} px is outside 3-6 px`);

		// --- high-contrast set pieces, in stage units (the hero is checked even where a card may hide it: held scenes show it)
		const s = spec.signs;
		// a Short shows its ON AIR sign in every camera (C2 repair, Shot.wallV)
		const dressing = cam.dressing.onAir || format === 'vertical';
		const sign = onAirStage(format, shotOf(cam));
		const set: Named[] = [
			...spec.mullions.map((m, i) => ({name: `mullion ${m}`, r: mullionRect(spec, i)})),
			{name: 'wall frame top', r: {x: spec.wall.x, y: spec.wall.y - spec.frame, w: spec.wall.w, h: spec.frame}},
			{name: 'hero motif', r: heroBox},
			...(dressing && sign ? [{name: 'ON AIR sign', r: sign}] : []),
			...(dressing && s
				? [
						{name: 'desk plaque', r: {x: s.plaque.x - s.plaque.h * 3.3, y: s.y, w: s.plaque.h * 6.6, h: s.plaque.h}},
						{name: "Zoo's name super", r: {x: s.names.zoo - 130, y: s.y + (s.plaque.h - s.names.h) / 2, w: 260, h: s.names.h}},
						{name: "Badger's name super", r: {x: s.names.badger - 130, y: s.y + (s.plaque.h - s.names.h) / 2, w: 260, h: s.names.h}},
					]
				: []),
		];
		const things = set.map((p) => ({name: p.name, r: toScreen(c, p.r)})).filter((p) => hit(p.r, frameRect));

		// --- heads: safe area and the one-head-width clear zone
		const heads: Array<{name: string; stage: Rect; chair: Rect}> = [
			...(cam.cast.includes('zoo') ? [{name: 'Zoo', stage: ZOO_HEAD, chair: spec.zooChair as Rect}] : []),
			...(cam.cast.includes('badger') ? [{name: 'Badger', stage: {...BADGER_HEAD, x: BADGER_HEAD.x + spec.badgerX, y: BADGER_HEAD.y + BADGER_Y}, chair: spec.badgerChair as Rect}] : []),
		];
		for (const h of heads) {
			const r = toScreen(c, h.stage);
			if (r.x < safe.left || r.x + r.w > safe.right || r.y < safe.top || r.y + r.h > safe.bottom) out.push(`${where}: ${h.name}'s head is outside the safe area`);
			const zone = grow(r, r.w);
			for (const t of things) if (hit(zone, t.r)) out.push(`${where}: ${t.name} is inside ${h.name}'s clear zone (one head width = ${Math.round(r.w)} px)`);
		}

		// --- the far layer of the topic against each head (0.4 of a head width; what the chair hides does not count)
		const far = format === 'landscape' ? farLandscape(topic, hero) : farVertical(topic, hero);
		for (const h of heads) {
			const zones = minus(grow(h.stage, h.stage.w * FAR_CLEAR), {...h.chair, h: 1000});
			for (const shape of far.shapes) {
				const touches = (z: Rect): boolean => {
					if (shape.t === 'ring')
						return far.clips.some((cl) => {
							const v = clip(z, cl);
							return v !== null && ringHits(shape, v);
						});
					const box = farBox(shape);
					return far.clips.some((cl) => {
						const v = clip(box, cl);
						return v !== null && hit(v, z);
					});
				};
				if (zones.some(touches)) out.push(`${where}, ${topic}: a far ${shape.t} at ${JSON.stringify(farBox(shape))} is within ${FAR_CLEAR} head widths of ${h.name}'s head`);
			}
		}
		// blocks and nodes never straddle a mullion (lintels, links and rings may run on behind it)
		const solid = (sh: FarShape) => (sh.t === 'rect' && sh.rot !== undefined) || (sh.t === 'disc' && !sh.sky) || sh.t === 'shield';
		for (const shape of far.shapes.filter(solid)) {
			spec.mullions.forEach((m, i) => {
				if (hit(farBox(shape), mullionRect(spec, i))) out.push(`${where}, ${topic}: a far ${shape.t} straddles the mullion at ${m}`);
			});
		}

		// --- the hero
		const hs = toScreen(c, heroBox);
		if (format === 'landscape' && spec.story) {
			if (heroBox.x < spec.story.x0 + 12 || heroBox.x + heroBox.w > spec.story.x1 - 12) out.push(`${where}: the hero is closer than 12 units to a mullion`);
			if (heroBox.y < spec.wall.y + 12) out.push(`${where}: the hero is closer than 12 units to the top of the picture`);
			if (hs.y < 8 && hs.y + hs.h > 0) out.push(`${where}: the hero is cut by the top of the frame (top at ${Math.round(hs.y)})`);
		} else {
			if (hs.y < 96) out.push(`${where}: the hero starts at y ${Math.round(hs.y)}, above the 96 px margin`);
			if (hs.x < safe.left || hs.x + hs.w > safe.right) out.push(`${where}: the hero leaves the safe width`);
		}

		// --- the desk: a two-line caption zone over the desk front, above the Shorts UI
		const slabBottom = c.ty + (DESK_TOP + DESK_SLAB) * c.S;
		if (format === 'vertical' && safe.bottom - slabBottom < 188) out.push(`${where}: only ${Math.round(safe.bottom - slabBottom)} px of desk front above the Shorts UI (188 needed for a two-line caption)`);

		// --- no mullion is cut by the frame edge: fully inside by 24 px, or fully outside
		for (const m of spec.mullions) {
			const x0 = c.tx + (m - MULLION) * c.S;
			const x1 = c.tx + (m + MULLION) * c.S;
			const off = x1 < 0 || x0 > size.w;
			if (!off && (x0 < 24 || x1 > size.w - 24)) out.push(`${where}: the mullion at ${m} sits on the frame edge (x ${Math.round(x0)}-${Math.round(x1)})`);
		}
	}
	return out;
};

/** The desk slab's bottom edge on screen (px, at rest; news cameras do not push in, D16). */
export const slabBottom = (cam: CameraSpec): number => cam.ty + (DESK_TOP + DESK_SLAB) * cam.S;

/**
 * Rules between the set and the furniture slots (SPEC §9 T2 (5)): the tallest landscape lower third sits on the desk
 * front, below the slab (it must not cross the desk edge); the caption lane sits below the slab; no furniture row covers the
 * ON AIR sign (the podcast set's header-row rule, layout/checks.ts). Worst-case boxes come from studio/checks.ts.
 */
export const setProblems = (cam: CameraSpec, slots: CameraSlots): string[] => {
	const out: string[] = [];
	if (cam.full) return out;
	const where = camWhere(cam);
	const slab = slabBottom(cam);
	// landscape: the lower third stands on the desk front (vertical: it hangs above the heads, far from the desk)
	if (slots.lowerThird && cam.format === 'landscape') {
		const top = Math.min(...lowerThirdEnvelope(cam.format, slots.lowerThird).map((b) => b.box.y));
		if (top < slab) out.push(`${where}: the tallest lower third (top ${Math.round(top)}) overlaps the desk top (bottom ${Math.round(slab)})`);
	}
	if (slots.captions.y < slab) out.push(`${where}: the caption lane (top ${Math.round(slots.captions.y)}) overlaps the desk slab (bottom ${Math.round(slab)})`);
	const sign = cam.full ? null : onAirStage(cam.format, shotOf(cam));
	if ((cam.dressing.onAir || cam.format === 'vertical') && sign) {
		const r = toScreen(cam, sign);
		const rows: Labeled[] = [...slotItems(cam.format, slots, 'lowerThird', true), ...slotItems(cam.format, slots, 'tagRow'), ...slotItems(cam.format, slots, 'captioned')];
		for (const t of rows) if (hit(t.box, r)) out.push(`${where}: the ${t.what} covers the ON AIR sign`);
	}
	return out;
};

/**
 * CV4b: the palette tokens behind Zoo's torso (from under his head to the desk top, his body's full width), in stage
 * units: his chair where it covers the torso, and the wall picture's sky, far shapes and ground band wherever it does
 * not. The chair's rounded top corners are not modelled (a box, as in the look's checks).
 */
export const torsoTokens = (format: Format, chairFill: string): Array<{what: string; token: string}> => {
	const spec = STUDIO[format];
	const torso: Rect = {x: ZOO_BODY.x, y: ZOO_HEAD.y + ZOO_HEAD.h, w: ZOO_BODY.w, h: DESK_TOP - (ZOO_HEAD.y + ZOO_HEAD.h)};
	const chair: Rect = {x: spec.zooChair.x, y: spec.zooChair.y, w: spec.zooChair.w, h: DESK_TOP + 4 - spec.zooChair.y};
	const out: Array<{what: string; token: string}> = [];
	if (hit(torso, chair)) out.push({what: "Zoo's chair", token: chairFill});
	if (minus(torso, chair).length > 0) out.push({what: 'wall sky', token: N.offWhite}, {what: 'far layer', token: N.bgShade}, {what: 'ground band', token: N.bg});
	return out;
};
