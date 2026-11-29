// Copy of scratchpad/newslook/opsroom-tools/zones.ts (kept for U4's port; the scratch original may be cleared). Two changes:
// its absolute import of the look's studio.ts is now relative, and `shortBoard` (a camera added after the tool; no hosts,
// so it is never read) gets an empty overlay list so the file typechecks. Run: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/tests/fixtures/opsroom-zones.ts
// Clear-zone check (ART_GUIDE CV4c) for the opsroom cameras: prints, per camera and head, the distance in head widths
// from the head box to the nearest high-contrast set piece (monitor housings, board bezel, headline rail, hero slot,
// tally lamp) and to the screen-space graphics used by Frames.tsx. Also with the show's push-in (1.03 landscape,
// 1.025 vertical, about the head's own centre: the set scales, the graphics do not).
import {BEZEL, CAMS, DESK_TOP, HERO, clearZone, headsOnScreen, rectToScreen, type Cam} from '../../dev/looks/opsroom/studio.ts';

type R = {x: number; y: number; w: number; h: number};
const gap = (a: R, b: R) => {
	const dx = Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
	const dy = Math.max(0, Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));
	return Math.hypot(dx, dy);
};
const inside = (z: R, r: R) => !(r.x >= z.x + z.w || r.x + r.w <= z.x || r.y >= z.y + z.h || r.y + r.h <= z.y);
const overlays: Record<Cam['id'], Array<[string, R]>> = {
	wide: [['date strap', {x: 96, y: 856, w: 552, h: 58}], ['status strip', {x: 0, y: 970, w: 1920, h: 110}], ['fixture badge', {x: 1456, y: 908, w: 368, h: 44}]],
	anchor: [['lower third', {x: 96, y: 748, w: 1150, h: 210}], ['status strip', {x: 0, y: 970, w: 1920, h: 110}], ['fixture badge', {x: 1456, y: 784, w: 368, h: 44}]],
	badger: [['tag row', {x: 1044, y: 906, w: 780, h: 52}], ['status strip', {x: 0, y: 970, w: 1920, h: 110}], ['fixture badge', {x: 96, y: 910, w: 368, h: 44}]],
	shortBoard: [],
	// C2's Short cameras: their furniture is checked by the studio matrix (studio/checks.ts), not by this copy
	shortZoo: [],
	board: [],
	short: [['masthead', {x: 66, y: 198, w: 368, h: 101}], ['fixture badge', {x: 66, y: 311, w: 368, h: 44}], ['lower third', {x: 66, y: 516, w: 948, h: 230}]],
};
let bad = 0;
for (const cam of Object.values(CAMS)) {
	const L = cam.layout;
	const frame = {x: 0, y: 0, w: cam.W, h: cam.H};
	const set: Array<[string, R]> = [];
	for (const m of L.monitors) set.push([`monitor ${m.group}`, rectToScreen(cam, m)]);
	const b = L.board;
	set.push(['bezel top', rectToScreen(cam, {x: b.x, y: b.y, w: b.w, h: BEZEL})]);
	set.push(['bezel left', rectToScreen(cam, {x: b.x, y: b.y, w: BEZEL, h: b.h})]);
	set.push(['bezel right', rectToScreen(cam, {x: b.x + b.w - BEZEL, y: b.y, w: BEZEL, h: b.h})]);
	if (L.rail) set.push(['headline rail', rectToScreen(cam, {x: b.x, y: L.rail.y, w: b.w, h: L.rail.h})]);
	set.push(['hero slot', rectToScreen(cam, {x: L.slot.x, y: L.slot.y, w: HERO.w * L.slot.k, h: HERO.h * L.slot.k})]);
	if (L.console.tally !== null) set.push(['tally lamp', rectToScreen(cam, {x: L.console.tally, y: DESK_TOP - 26, w: 58, h: 30})]);
	for (const [who, head0] of Object.entries(headsOnScreen(cam))) {
		for (const push of [1, cam.id === 'short' ? 1.025 : 1.03]) {
			// push-in about the head's centre: set pieces move away by `push`, the head grows by `push`, graphics stay
			const c = {x: head0!.x + head0!.w / 2, y: head0!.y + head0!.h / 2};
			const sc = (r: R): R => ({x: c.x + (r.x - c.x) * push, y: c.y + (r.y - c.y) * push, w: r.w * push, h: r.h * push});
			const head = sc(head0!);
			const z = clearZone(head);
			let worst = ['-', Infinity] as [string, number];
			const pieces: Array<[string, R]> = [...set.map(([n, r]) => [n, sc(r)] as [string, R]), ...overlays[cam.id]];
			for (const [name, r] of pieces) {
				if (!inside(frame, r)) continue;
				const d = gap(head, r) / head.w;
				if (d < worst[1]) worst = [name, d];
				if (inside(z, r) && d < 0.995) {
					bad++;
					console.log(`  ${cam.id} ${who} push ${push}: ${name} at ${d.toFixed(2)} head widths`);
				}
			}
			console.log(`${cam.id.padEnd(7)} ${who.padEnd(6)} push ${String(push).padEnd(5)} head ${Math.round(head.x)},${Math.round(head.y)} ${Math.round(head.w)}x${Math.round(head.h)}  nearest: ${worst[0]} at ${worst[1].toFixed(2)} head widths; outline ${(3.5 * cam.S * push).toFixed(2)} px`);
		}
	}
}
console.log(bad ? `${bad} piece(s) inside a clear zone` : 'no high-contrast piece or graphic inside any clear zone');
