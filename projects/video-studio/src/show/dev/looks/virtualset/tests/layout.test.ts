/**
 * Layout rules of the "virtual set" look, over EVERY backdrop in EVERY camera (review 2026-11-29: the look broke in
 * frames nobody had rendered). Pure data only (cameras.ts, walls.ts, heroArt.ts, neutralCity.ts, lanes.ts).
 * Run from projects/video-studio:
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/show/dev/looks/virtualset/tests/layout.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {CAM_IDS, CAMS, clearZone, deskFrontY, type Cam, type CamId, type Rect} from '../cameras.ts';
import {BLEED_PAST, EDGE, HERO, HERO_ART, placeHero, STORY_TOPICS} from '../backdrops/heroArt.ts';
import {placeCity, SETS, sunOf, towerTop} from '../backdrops/neutralCity.ts';
import {CITY, WALLS} from '../walls.ts';
import {CAPTION_LANE, REVIEW_BADGE, SHORT_HEAD, THIRD, thirdRowCaptioned, thirdRows} from '../graphics/lanes.ts';

type Box = {x0: number; x1: number; y0: number; y1: number};
const box = (r: Rect): Box => ({x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h});
const hits = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const zones = (cam: Cam): Box[] => Object.values(cam.heads).map((h) => box(clearZone(h)));
const heads = (cam: Cam): Box[] => Object.values(cam.heads).map(box);
/** Cameras that show a story object (the open shows NEUTRAL only). */
const STORY_CAMS: CamId[] = CAM_IDS.filter((id) => WALLS[id].bay !== null);

test('every story object, in every camera, is whole: inside the frame, outside every clear zone, standing on the ground', () => {
	assert.deepEqual(STORY_CAMS, ['two', 'anchor', 'badger', 'short']);
	for (const id of STORY_CAMS) {
		const cam = CAMS[id];
		const wall = WALLS[id];
		const bay = wall.bay!;
		for (const topic of STORY_TOPICS) {
			const art = HERO_ART[topic];
			const p = placeHero(bay, art, cam.W);
			const at = `${topic} in ${id}`;
			if (art.bleed === undefined) {
				assert.ok(p.rect.x1 <= cam.W - EDGE + 0.01, `${at}: ends ${(cam.W - p.rect.x1).toFixed(1)} px from the frame edge (needs ${EDGE})`);
			} else {
				// bleeding art keeps its kept part inside and really runs off the frame: never an end just inside the edge
				assert.ok(p.x + art.x1 * p.k <= cam.W - EDGE + 0.01, `${at}: the kept part ends outside the bay`);
				assert.ok(p.bleedEnd! >= cam.W + BLEED_PAST, `${at}: the slab ends at ${p.bleedEnd!.toFixed(1)}, it must pass ${cam.W + BLEED_PAST}`);
			}
			assert.ok(p.rect.x0 >= bay.x0 - 0.01, `${at}: starts left of its bay`);
			assert.ok(p.rect.y0 >= bay.top - 0.01, `${at}: top ${p.rect.y0.toFixed(1)} is above the bay (${bay.top})`);
			assert.ok(p.rect.y0 >= cam.safe.top, `${at}: top is above the safe area`);
			for (const post of wall.posts) assert.ok(p.rect.x0 >= post + 5 + 12, `${at}: touches the post`);
			for (const z of zones(cam)) assert.ok(!hits(p.rect, z), `${at}: enters a face's clear zone`);
			assert.ok(bay.base > wall.horizon && p.rect.y1 < wall.sill, `${at}: the ground line is not on the ground plane`);
			assert.ok(p.k >= 0.5, `${at}: scale ${p.k.toFixed(2)} is too small to read`);
			// the house outline is 4 px on screen whatever the scale, so SL5 holds; details stay 2.5 px
			assert.ok(p.k * HERO.h > 300, `${at}: the picture is under 300 px tall`);
		}
	}
});

test('NEUTRAL in every camera: the sun is never behind a head, and no tower leaves the frame or enters a calm range', () => {
	for (const id of CAM_IDS) {
		const cam = CAMS[id];
		const wall = WALLS[id];
		const towers = placeCity(wall);
		assert.ok(towers.length >= 3, `${id}: a city needs at least 3 towers (${towers.length})`);
		for (const p of towers) {
			assert.ok(towerTop(wall, p) >= (cam.format === 'vertical' ? cam.safe.top : 16), `${id}: tower ${p.set}${p.i} tops out at ${towerTop(wall, p).toFixed(0)}`);
			for (const z of zones(cam)) assert.ok(!hits({x0: p.x, x1: p.x + p.w, y0: towerTop(wall, p), y1: wall.horizon}, z), `${id}: tower ${p.set}${p.i} stands in a clear zone`);
		}
		const sun = sunOf(wall);
		if (sun) {
			const disc: Box = {x0: sun.x - sun.r, x1: sun.x + sun.r, y0: sun.y - sun.r, y1: sun.y + sun.r};
			// never a halo: the disc keeps a quarter of a head width from the column of every head (from two head widths above it down)
			for (const h of heads(cam)) {
				const w = h.x1 - h.x0;
				const grown: Box = {x0: h.x0 - 0.25 * w, x1: h.x1 + 0.25 * w, y0: h.y0 - 2 * w, y1: 1e4};
				assert.ok(!hits(disc, grown), `${id}: the sun stands behind a head`);
			}
			// only the centred open keeps the sun between the two anchors; every other camera keeps it out of the calm ranges
			if (id !== 'wide') for (const z of zones(cam)) assert.ok(!hits(disc, z), `${id}: the sun is inside a clear zone`);
			for (const p of towers) assert.ok(p.x + p.w <= disc.x0 || p.x >= disc.x1, `${id}: a tower covers the sun`);
			for (const post of wall.posts) assert.ok(Math.abs(post - sun.x) > sun.r + 12, `${id}: a post cuts the sun`);
		}
	}
	// singles and the story two-shot have a sun in the bay; the open has it between the anchors
	for (const id of ['two', 'anchor', 'badger', 'short'] as const) assert.ok(sunOf(WALLS[id]), `${id}: no room for the sun`);
	assert.equal(WALLS.wide.sunX, CAMS.wide.at.x);
	assert.ok(Math.max(...SETS.a.map((t) => t.h), ...SETS.b.map((t) => t.h)) <= CITY.towerMax);
});

test('the wall: light behind Zoo, posts and the far city stay out of the faces', () => {
	for (const id of CAM_IDS) {
		const cam = CAMS[id];
		const wall = WALLS[id];
		for (const post of wall.posts) for (const [a, b] of wall.calm) assert.ok(post + 5 <= a || post - 5 >= b, `${id}: post ${post} stands in a calm range`);
		// the horizon passes behind Zoo's chest: below his chin, above the desk (Badger sits in front of his own seat)
		if (cam.heads.zoo && cam.format === 'landscape') assert.ok(wall.horizon > cam.heads.zoo.y + cam.heads.zoo.h && wall.horizon < cam.sill, `${id}: the horizon crosses Zoo's head`);
		// the far city's roofline inside a calm range (at most 22 units) stays under Zoo's collar: 40 units below his chin
		if (cam.heads.zoo && cam.format === 'landscape') assert.ok(wall.horizon - 22 * wall.S > cam.heads.zoo.y + cam.heads.zoo.h + 22 * cam.S, `${id}: the roofline is at neck height`);
		assert.ok(wall.lightBands.every(([a, b]) => b > a && a >= wall.horizon), `${id}: ground bands`);
	}
	// the Short: no ground-tone edge crosses a face (bands start and end outside the head boxes)
	const short = CAMS.short;
	for (const h of heads(short)) for (const [a, b] of WALLS.short.lightBands) for (const y of [a, b]) assert.ok(y < h.y0 - 30 || y > h.y1 + 10, `short: a ground stripe edge at ${y} runs through a face`);
});

test('the lower third: on the desk front in landscape, between picture and anchors in a Short, never in a clear zone', () => {
	const land = thirdRows(THIRD.landscape);
	assert.equal(land.bottom, 1026, 'the landscape source line ends on the safe bottom');
	for (const id of ['two', 'anchor'] as const) {
		const cam = CAMS[id];
		assert.ok(land.kicker.y - deskFrontY(cam) >= 12, `${id}: the topic row hangs ${(land.kicker.y - deskFrontY(cam)).toFixed(1)} px under the desk edge (needs 12)`);
		for (const r of [land.kicker, land.plate, land.source]) {
			assert.ok(r.x >= cam.safe.left && r.x + r.w <= cam.safe.right && r.y + r.h <= cam.safe.bottom, `${id}: lower third leaves the safe area`);
			for (const z of zones(cam)) assert.ok(!hits(box(r), z), `${id}: lower third enters a clear zone`);
		}
		// the story object stands on the wall, the lower third on the desk: they never meet
		for (const topic of STORY_TOPICS) assert.ok(placeHero(WALLS[id].bay!, HERO_ART[topic], cam.W).rect.y1 < cam.sill, `${id}/${topic}`);
	}
	// two-line headlines: 47 px or more in the plate (line height 1.0, 8 px of border, 10 px of padding)
	assert.ok(Math.floor((THIRD.landscape.plateH - 8 - 10) / 2) >= 47);
	assert.ok(THIRD.landscape.maxSize - Math.floor((THIRD.landscape.plateH - 8 - 10) / 2) <= 5, 'one- and two-line headlines differ by at most 5 px');

	const cam = CAMS.short;
	const v = thirdRows(THIRD.vertical);
	for (const r of [v.kicker, v.plate, v.source]) {
		assert.ok(r.x >= cam.safe.left && r.x + r.w <= cam.safe.right && r.y >= cam.safe.top && r.y + r.h <= cam.safe.bottom, 'short: lower third leaves the safe area');
		for (const z of zones(cam)) assert.ok(!hits(box(r), z), `short: lower third enters a clear zone (${JSON.stringify(r)})`);
	}
	assert.ok(Math.floor((THIRD.vertical.plateH - 8 - 10) / 2) >= 54, 'short: two-line headline of 54 px or more (18 px on a 360 px phone)');
	for (const topic of STORY_TOPICS) {
		const p = placeHero(WALLS.short.bay!, HERO_ART[topic], cam.W);
		assert.ok(v.kicker.y - p.rect.y1 >= 30, `short/${topic}: the picture rests on the lower third (${(v.kicker.y - p.rect.y1).toFixed(1)} px)`);
		assert.ok(p.rect.x0 >= SHORT_HEAD.x + SHORT_HEAD.w + 16 || p.rect.y0 >= SHORT_HEAD.y + SHORT_HEAD.h + 16, `short/${topic}: the picture touches the channel bug`);
	}
	assert.ok(SHORT_HEAD.y >= cam.safe.top && SHORT_HEAD.x >= cam.safe.left);
	// faces inside the Short's safe area
	for (const h of heads(cam)) assert.ok(h.y0 >= cam.safe.top && h.y1 <= cam.safe.bottom && h.x0 >= cam.safe.left && h.x1 <= cam.safe.right);
});

test('captions: the Short keeps the show band free; in landscape the lower third collapses and the plate takes its lane', () => {
	const short = CAMS.short;
	const band = box(CAPTION_LANE.vertical);
	for (const h of heads(short)) assert.ok(!hits(band, h), 'short: the caption band covers a face');
	assert.ok(band.y0 > thirdRows(THIRD.vertical).bottom && band.y1 <= short.safe.bottom && band.x1 <= 950);
	assert.ok(band.y0 < short.sill && band.y1 > short.sill, 'short: the caption band lies over the desk');

	const lane = box(CAPTION_LANE.landscape);
	const row = box(thirdRowCaptioned(THIRD.landscape));
	assert.ok(lane.y0 >= row.y1 + 8, 'landscape: the caption lane starts under the collapsed row');
	assert.ok(lane.y1 <= 1026 && lane.x0 >= 96 && lane.x1 <= 1824);
	assert.ok(!hits(lane, box(REVIEW_BADGE.landscape)), 'landscape: the caption lane covers the review badge');
	assert.ok(lane.y1 - lane.y0 >= 2 * 56 + 24, 'landscape: two caption lines at 50 px fit');
	for (const id of ['two', 'anchor'] as const) for (const z of zones(CAMS[id])) assert.ok(!hits(lane, z), `${id}: captions enter a clear zone`);
	// with the full lower third up, the headline plate lies in the lane: that is why captions collapse it
	assert.ok(hits(lane, box(thirdRows(THIRD.landscape).plate)));
});
