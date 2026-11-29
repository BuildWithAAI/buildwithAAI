/**
 * Layout checks for the style frames (pure; run with node):
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/looks/newsroom/checks.ts
 * For every frame of the look's shot table it measures, in screen px:
 *   SL5    the outline weight of the camera (3.5 x S px, 3-6 px);
 *   MO18   every on-camera head and every text plate inside the format's safe area;
 *   CV4c   the clear zone of ONE HEAD WIDTH around each on-camera head against every high-contrast set edge
 *          (mullions, the wall frame, the hero, the ON AIR sign, the desk signs) and every text plate;
 *   far    every far-layer shape of every topic stays 0.4 of a head width from each head box (its visible part: what
 *          the anchor's own chair hides does not count), and no far block or node straddles a mullion;
 *   hero   the hero stays inside the story panel (landscape) or clear of the bug and the lower third (vertical);
 *   desk   the desk slab stays above the tallest lower third (landscape); a two-line caption zone stays free over
 *          the desk front above the Shorts UI (vertical);
 *   edges  no mullion is cut by the frame edge.
 * Text plates come from layout.ts, the same numbers graphics.tsx draws with; the lower third is tested at its
 * tallest fitted size and at its maximum width (the bar cannot be wider: it has a CSS max width).
 */
import {farBox, farLandscape, farVertical, ringHits, TOPICS, type FarShape} from './backdrops/farData.ts';
import {BADGE, BADGE_UNDER_BUG, BOARD, BOARD_FOOT, BOARD_PAD_TOP, BUG, FRAME, OUTLINE, SAFE, STRAP, STRIP, strapParts, tabHeight, tagsRect, type Fmt} from './layout.ts';
import {BADGER_HEAD, BADGER_Y, DESK_SLAB, DESK_TOP, FAR_CLEAR, MULLION, SHOTS, STUDIO, ZOO_HEAD, heroCell, type Camera, type Rect, type ShotName} from './studio.ts';

type Named = {name: string; r: Rect};
type FrameCheck = {frame: string; shot: ShotName; signs: boolean; showHero: boolean; text: Named[]};

const badge = (fmt: Fmt, bottom = BADGE[fmt].bottom): Named => ({name: 'fixture badge', r: {x: BADGE[fmt].right - 420, y: bottom - BADGE[fmt].h, w: 420, h: BADGE[fmt].h}});
/** The tallest fitted lower third as its two plates: the tab row and the headline bar with its source tier. */
const strap = (fmt: Fmt): Named[] => [
	{name: 'lower third (tab row)', r: strapParts(fmt).tabs},
	{name: 'lower third', r: strapParts(fmt).bar},
];
const badgeUnderBug: Named = {name: 'fixture badge', r: {x: BADGE_UNDER_BUG.left, y: BADGE_UNDER_BUG.top, w: 420, h: BADGE.vertical.h}};
const STRIP_N: Named = {name: 'headline strip', r: STRIP};
const BUG_N: Named = {name: 'channel bug', r: {x: BUG.left, y: BUG.top, w: 310, h: BUG.size * 1.9}};
const tagsBottom = (shot: ShotName) => (SHOTS[shot].hero?.y ?? 0) + 44 + tabHeight(STRAP.vertical.tab);

const FRAMES: FrameCheck[] = [
	{frame: 'wide (opening two-shot)', shot: 'two', signs: true, showHero: true, text: [{name: 'date strap', r: {x: STRAP.landscape.left, y: STRAP.landscape.bottom - 76, w: 760, h: 76}}, STRIP_N, badge('landscape')]},
	{frame: 'story two-shot', shot: 'two', signs: false, showHero: true, text: [...strap('landscape'), STRIP_N, badge('landscape')]},
	{frame: 'anchor', shot: 'zoo', signs: false, showHero: true, text: [...strap('landscape'), STRIP_N, badge('landscape')]},
	{frame: 'graphic', shot: 'point', signs: false, showHero: false, text: [{name: 'fact board', r: {...BOARD, y: BOARD.y + BOARD_PAD_TOP, h: BOARD.h - BOARD_PAD_TOP - OUTLINE + BOARD_FOOT}}, ...strap('landscape'), STRIP_N, badge('landscape')]},
	{frame: 'badger', shot: 'badger', signs: false, showHero: true, text: [...strap('landscape'), STRIP_N, badge('landscape')]},
	{frame: 'short', shot: 'short', signs: false, showHero: true, text: [...strap('vertical'), BUG_N, badge('vertical')]},
	{frame: 'short, Zoo single', shot: 'shortZoo', signs: false, showHero: true, text: [{name: 'tag row', r: tagsRect('vertical', tagsBottom('shortZoo'))}, BUG_N, badgeUnderBug]},
	{frame: 'short, Badger single', shot: 'shortBadger', signs: false, showHero: true, text: [{name: 'tag row', r: tagsRect('vertical', tagsBottom('shortBadger'))}, BUG_N, badgeUnderBug]},
];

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

export const runChecks = (): string[] => {
	const problems: string[] = [];
	for (const f of FRAMES) {
		const shot = SHOTS[f.shot];
		const fmt = shot.format;
		const spec = STUDIO[fmt];
		const cam = shot.camera;
		const size = FRAME[fmt];
		const safe = SAFE[fmt];
		const frameRect: Rect = {x: 0, y: 0, w: size.w, h: size.h};
		const hero = heroCell(shot);
		const px = 3.5 * cam.S;
		if (px < 3 || px > 6) problems.push(`${f.frame}: outline ${px.toFixed(2)} px is outside 3-6 px`);

		// --- high-contrast set pieces, in stage units
		const heroRect: Rect = {x: hero.x + 20 * hero.k, y: hero.horizon - 400 * hero.k, w: 550 * hero.k, h: 410 * hero.k};
		const s = spec.signs;
		const dressing = shot.dressing;
		const set: Named[] = [
			...spec.mullions.map((m) => ({name: `mullion ${m}`, r: {x: m - MULLION, y: spec.wall.y, w: 2 * MULLION, h: spec.wall.h}})),
			{name: 'wall frame top', r: {x: spec.wall.x, y: spec.wall.y - spec.frame, w: spec.wall.w, h: spec.frame}},
			...(f.showHero ? [{name: 'hero motif', r: heroRect}] : []),
			...(dressing && spec.onAir ? [{name: 'ON AIR sign', r: {x: spec.onAir.x - spec.onAir.h * 1.75, y: spec.onAir.y, w: spec.onAir.h * 3.5, h: spec.onAir.h}}] : []),
			...(dressing && f.signs && s
				? [
						{name: 'desk plaque', r: {x: s.plaque.x - s.plaque.h * 3.3, y: s.y, w: s.plaque.h * 6.6, h: s.plaque.h}},
						{name: "Zoo's name super", r: {x: s.names.zoo - 130, y: s.y + (s.plaque.h - s.names.h) / 2, w: 260, h: s.names.h}},
						{name: "Badger's name super", r: {x: s.names.badger - 130, y: s.y + (s.plaque.h - s.names.h) / 2, w: 260, h: s.names.h}},
					]
				: []),
		];
		const things: Named[] = [...set.map((p) => ({name: p.name, r: toScreen(cam, p.r)})).filter((p) => hit(p.r, frameRect)), ...f.text];

		// --- heads: safe area and the one-head-width clear zone
		const zooHead: Rect | null = shot.cast.includes('zoo') ? ZOO_HEAD : null;
		const badgerHead: Rect | null = shot.cast.includes('badger') ? {...BADGER_HEAD, x: BADGER_HEAD.x + spec.badgerX, y: BADGER_HEAD.y + BADGER_Y} : null;
		const heads: Array<{name: string; stage: Rect; chair: Rect}> = [...(zooHead ? [{name: 'Zoo', stage: zooHead, chair: spec.zooChair as Rect}] : []), ...(badgerHead ? [{name: 'Badger', stage: badgerHead, chair: spec.badgerChair as Rect}] : [])];
		for (const h of heads) {
			const r = toScreen(cam, h.stage);
			if (r.x < safe.x0 || r.x + r.w > safe.x1 || r.y < safe.y0 || r.y + r.h > safe.y1) problems.push(`${f.frame}: ${h.name}'s head is outside the safe area`);
			const zone = grow(r, r.w);
			for (const t of things) if (hit(zone, t.r)) problems.push(`${f.frame}: ${t.name} is inside ${h.name}'s clear zone (one head width = ${Math.round(r.w)} px)`);
		}
		for (const t of f.text) {
			if (t.r.x < safe.x0 || t.r.x + t.r.w > safe.x1 || t.r.y < safe.y0 || t.r.y + t.r.h > safe.y1) problems.push(`${f.frame}: ${t.name} leaves the safe area`);
		}

		// --- the far layer of every topic against each head (0.4 of a head width; what the chair hides does not count)
		for (const topic of TOPICS) {
			const far = fmt === 'landscape' ? farLandscape(topic, hero) : farVertical(topic, hero);
			for (const h of heads) {
				const zones = minus(grow(h.stage, h.stage.w * FAR_CLEAR), {...h.chair, h: 1000});
				for (const shape of far.shapes) {
					const clips = far.clips;
					const touches = (z: Rect): boolean => {
						if (shape.t === 'ring') return clips.some((c) => {
							const v = clip(z, c);
							return v !== null && ringHits(shape, v);
						});
						const box = farBox(shape);
						return clips.some((c) => {
							const v = clip(box, c);
							return v !== null && hit(v, z);
						});
					};
					if (zones.some(touches)) problems.push(`${f.frame}, ${topic}: a far ${shape.t} at ${JSON.stringify(farBox(shape))} is within ${FAR_CLEAR} head widths of ${h.name}'s head`);
				}
			}
			// blocks and nodes never straddle a mullion (lintels, links and rings may run on behind it)
			const solid = (sh: FarShape) => (sh.t === 'rect' && sh.rot !== undefined) || (sh.t === 'disc' && !sh.sky) || sh.t === 'shield';
			for (const shape of far.shapes.filter(solid)) {
				for (const m of spec.mullions) if (hit(farBox(shape), {x: m - MULLION, y: spec.wall.y, w: 2 * MULLION, h: spec.wall.h})) problems.push(`${f.frame}, ${topic}: a far ${shape.t} straddles the mullion at ${m}`);
			}
		}

		// --- the hero
		if (f.showHero) {
			const hs = toScreen(cam, heroRect);
			if (fmt === 'landscape' && spec.story) {
				if (heroRect.x < spec.story.x0 + 12 || heroRect.x + heroRect.w > spec.story.x1 - 12) problems.push(`${f.frame}: the hero is closer than 12 units to a mullion`);
				if (heroRect.y < spec.wall.y + 12) problems.push(`${f.frame}: the hero is closer than 12 units to the top of the picture`);
				if (hs.y < 8 && hs.y + hs.h > 0) problems.push(`${f.frame}: the hero is cut by the top of the frame (top at ${Math.round(hs.y)})`);
			} else {
				for (const t of f.text) if (hit(hs, t.r)) problems.push(`${f.frame}: the hero overlaps the ${t.name}`);
				const lt = f.text.find((t) => t.name === 'lower third (tab row)' || t.name === 'tag row');
				const ground = lt ? lt.r.y - (cam.ty + hero.horizon * cam.S) : 99;
				if (ground < 40) problems.push(`${f.frame}: only ${Math.round(ground)} px of ground band under the hero (40 needed)`);
				if (hs.y < 96) problems.push(`${f.frame}: the hero starts at y ${Math.round(hs.y)}, above the 96 px margin`);
				if (hs.x < safe.x0 || hs.x + hs.w > safe.x1) problems.push(`${f.frame}: the hero leaves the safe width`);
			}
		}

		// --- the desk edge
		const slabBottom = cam.ty + (DESK_TOP + DESK_SLAB) * cam.S;
		if (fmt === 'landscape') {
			const lt = f.text.find((t) => t.name === 'lower third (tab row)');
			if (lt && lt.r.y < slabBottom) problems.push(`${f.frame}: the tallest lower third (top ${Math.round(lt.r.y)}) overlaps the desk top (bottom ${Math.round(slabBottom)})`);
		} else if (safe.y1 - slabBottom < 188) {
			problems.push(`${f.frame}: only ${Math.round(safe.y1 - slabBottom)} px of desk front above the Shorts UI (188 needed for a two-line caption)`);
		}

		// --- no mullion is cut by the frame edge: fully inside by 24 px, or fully outside
		for (const m of spec.mullions) {
			const x0 = cam.tx + (m - MULLION) * cam.S;
			const x1 = cam.tx + (m + MULLION) * cam.S;
			const off = x1 < 0 || x0 > size.w;
			if (!off && (x0 < 24 || x1 > size.w - 24)) problems.push(`${f.frame}: the mullion at ${m} sits on the frame edge (x ${Math.round(x0)}-${Math.round(x1)})`);
		}
	}
	return problems;
};

if (process.argv[1]?.endsWith('checks.ts')) {
	const problems = runChecks();
	console.log(problems.length ? problems.join('\n') : `layout checks: ${FRAMES.length} frames x ${TOPICS.length} topics, 0 problems`);
	process.exitCode = problems.length ? 1 : 0;
}
