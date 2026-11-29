/**
 * Round C2 repair (the art director's check of the Shorts redesign): each test pins one fix and fails on the code
 * before it (made-up names only).
 *  - the Rekt Meter's tall layout on a Short's full card: the dial on its own row, no tick label meets another label,
 *    the band, the scale note or the figure column (en and es labels);
 *  - a Short never opens on a card: its first card scene opens on the hosts (the Zoo single with the headline's lower
 *    third for a headline) and the card comes after; the board holds the picture 2.2 s before a later card;
 *  - a card that covers the picture from the cut hides the picture change: no crossing bar behind it in a Short;
 *  - each studio keeps its identity in every Short camera: the ops desk's icon column, the newsroom's windows, lamps
 *    and ON AIR, the virtual set's channel mark on its band (L5); nothing sits in a face's clear zone (problems()).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {tallMeterLayout, TALL} from '../graphics/meterGeometry.ts';
import {meterTicks, tickLabel} from '../money.ts';
import type {ShowStoryboard} from '../types.ts';
import {spansFrames} from '../timing.ts';
import {openingCam, opensSegmentIn, planShow, wipeBarShown} from '../perf/plan.ts';
import {stageShow} from '../studio/resolve.ts';
import {placementAt} from '../furniture/rules.ts';
import {fixture, mock} from './helpers.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {NEWS_STUDIO_IDS} from '../studio/types.ts';
import {CAMS as OPS, rectToScreen} from '../studios/opsroom/studio.ts';
import {SHOTS, STUDIO, studioOf} from '../studios/newsroom/studio.ts';
import {problems as newsProblems} from '../studios/newsroom/checks.ts';
import {problemsWith} from '../studios/opsroom/spec.ts';
import {bandMarkBox, LANE_V} from '../studios/virtualset/spec.ts';

const planOf = (sb: ShowStoryboard, format: 'landscape' | 'vertical', shortId: string | null) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, format, shortId, 30);
	return {staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'c2r', staged})};
};

type R = {x: number; y: number; w: number; h: number};
const gapOf = (a: R, b: R): number => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));

// a generous width estimate for the bold body face (0.66 em per character); the render measures the real one
const estimate = (s: string, size: number) => Math.ceil(s.length * size * 0.66);

// the vertical full card's meter box (V_CARD {54,300,972,820}, pad 28, a two-line title of 112 and a 12 px gap)
const CARD_METER: R = {x: 82, y: 452, w: 916, h: 640};

for (const lang of ['en', 'es'] as const)
	test(`C2 repair: the tall Rekt Meter keeps every ${lang} tick label clear (16 px) of the others, the dial and the figure`, () => {
		const ticks = meterTicks();
		const texts = ticks.map((tk) => tickLabel(tk.usd, lang));
		if (lang === 'es') assert.ok(texts.map((x) => x.replace(/\s/gu, ' ')).includes('10 mil M US$'), `es labels: ${texts.join(' | ')}`);
		const g = tallMeterLayout(CARD_METER, ticks.map((tk, i) => ({fraction: tk.fraction, w: estimate(texts[i], TALL.tick), h: 32})), true);
		assert.ok(g.r >= 200, `the dial stays large (r ${g.r})`);
		g.labels.forEach((l, i) => {
			assert.ok(l.x >= CARD_METER.x && l.x + l.w <= CARD_METER.x + CARD_METER.w, `${texts[i]} inside the card (x ${l.x.toFixed(0)}-${(l.x + l.w).toFixed(0)})`);
			assert.ok(l.y >= CARD_METER.y, `${texts[i]} under the title`);
			// clear of the band and the tick ends: no point of the arc at r + 16 (where the ticks end) inside the label
			for (let f = 0; f <= 1.0001; f += 0.005) {
				const a = Math.PI * (1 - f);
				const x = g.cx + (g.r + 16) * Math.cos(a);
				const y = g.cy - (g.r + 16) * Math.sin(a);
				assert.ok(!(x > l.x && x < l.x + l.w && y > l.y && y < l.y + l.h), `${texts[i]} meets the dial at fraction ${f.toFixed(3)}`);
			}
			for (let j = i + 1; j < g.labels.length; j++) assert.ok(gapOf(l, g.labels[j]) >= 16, `${texts[i]} / ${texts[j]}: ${gapOf(l, g.labels[j]).toFixed(1)} px`);
			for (const [what, b] of [['scale note', g.note], ['figure', g.amount], ...g.lines.map((x, k) => [`line ${k}`, x] as const)] as const)
				assert.ok(gapOf(l, b) >= 16, `${texts[i]} / ${what}: ${gapOf(l, b).toFixed(1)} px`);
		});
		const last = g.lines[g.lines.length - 1];
		assert.ok(last.y + last.h <= CARD_METER.y + CARD_METER.h, 'the figure block ends inside the card');
	});

test('C2 repair: the tall layout is what fails on the old side-by-side numbers (planted: the figure column beside the dial)', () => {
	// the old 'side' layout put the figure column at 52% of the width, beside the dial: a label box there overlaps it
	const ticks = meterTicks();
	const es = ticks.map((tk) => tickLabel(tk.usd, 'es'));
	const g = tallMeterLayout(CARD_METER, ticks.map((tk, i) => ({fraction: tk.fraction, w: estimate(es[i], TALL.tick), h: 32})), true);
	const sideColumn: R = {x: CARD_METER.x + CARD_METER.w * 0.52 + 16, y: g.cy - 150, w: CARD_METER.w * 0.48 - 16, h: 300};
	assert.ok(g.labels.some((l) => gapOf(l, sideColumn) < 0), 'a figure column beside the dial would meet a label');
	assert.ok(g.amount.y > Math.max(...g.labels.map((l) => l.y + l.h)) + 16, 'the figure is below every label');
});

test('C2 repair: a Short opens on the hosts, not on a card (the hack Short: Zoo and the headline first, then the meter)', () => {
	const sb = fixture('news-studios-demo');
	const {staged, plan} = planOf(sb, 'vertical', 'short-hack');
	assert.equal(staged.spans[0].id, 's03');
	const p = plan.scenes[0];
	assert.equal(p.cam.id, 'board', 'the meter card is on the board');
	// C2 repair 2: the 3 s opening beat, then the picture held 2.2 s on the board, then the card (was 90: the cut to the
	// board and the card's entrance landed on one frame); round C4: the card waits for the first sentence naming the meter
	// (mock timeline: f277), so it enters at 265 and the opening runs to 199 (were 156 and 90)
	assert.equal(p.cardEnterAt, 265, 'the card comes after the opening beat and the held picture');
	const o = openingCam(plan, 0);
	assert.ok(o, 'the scene opens on another camera');
	assert.deepEqual([o.cam.id, o.cam.cast, o.until], ['shortZoo', ['zoo'], 199]);
	const at = (f: number) => placementAt(sb, staged, plan.scenes, f, true);
	assert.equal(at(0)?.mode, 'lowerThird', 'the opening shows the headline plate');
	assert.equal(at(0)?.headline?.text, 'FixtureSwap says a leaked key drained its pools');
	assert.equal(at(198)?.mode, 'lowerThird');
	assert.notEqual(at(199)?.mode, 'lowerThird', 'the plate goes with the cut to the card (the card carries the title)');
	assert.equal(at(199)?.tag, at(0)?.tag, 'the tag stays in its one place');
	// the red flag after the hosts' beat: the picture is held 2.2 s on the board
	const k = staged.spans.findIndex((x) => x.id === 's06');
	assert.equal(plan.scenes[k].cardEnterAt, 66);
	assert.equal(openingCam(plan, k), null, 'only the first scene has an opening beat');
	// planted: the same scene later in a Short opens on its card's camera, with no opening beat
	sb.shorts!.push({id: 'later', sceneIds: ['s07', 's03'], title: 'later (fixture)'});
	const later = planOf(sb, 'vertical', 'later');
	const k3 = later.staged.spans.findIndex((x) => x.id === 's03');
	assert.equal(openingCam(later.plan, k3), null);
	// the landscape broadcast is untouched
	const land = planOf(fixture('news-studios-demo'), 'landscape', null);
	assert.equal(openingCam(land.plan, land.staged.spans.findIndex((x) => x.id === 's03')), null);
});

test('C2 repair: no wipe bar crosses behind a Short card that is up from the cut (the picture changes unseen)', () => {
	const sb = fixture('news-studios-demo');
	sb.shorts!.push({id: 'swap', sceneIds: ['s06', 's14'], title: 'swap (fixture)'});
	const {staged, plan} = planOf(sb, 'vertical', 'swap');
	const k = staged.spans.findIndex((x) => x.id === 's14');
	assert.equal(staged.scenes[k].wipeFrom, 'hack', 'the picture does change at this cut');
	assert.equal(plan.scenes[k].cardEnterAt, null, 'and the card is up from the first frame');
	assert.equal(wipeBarShown(plan, k, opensSegmentIn(staged.spans, k)), false);
	// round C4: the broadcast's picture change now lands on a camera cut (s09 opens on the two-shot after s08's Zoo
	// single), so no bar crosses there either (was true: a bar over the held single)
	const land = planOf(fixture('news-studios-demo'), 'landscape', null);
	const k9 = land.staged.spans.findIndex((x) => x.id === 's09');
	assert.equal(wipeBarShown(land.plan, k9, opensSegmentIn(land.staged.spans, k9)), false);
});

const hosts = (studio: 'newsroom' | 'virtualset' | 'opsroom') => {
	const spec = STUDIO_SPECS[studio];
	const ctx = (seg: 'desk' | 'headline' | 'badgerRedFlag', hasCard: boolean) => ({seg, topic: 'hack' as const, hasCard});
	return {
		short: spec.camera('vertical', 'two', ctx('desk', false)),
		shortZoo: spec.camera('vertical', 'two', ctx('headline', false)),
		board: spec.camera('vertical', 'two', ctx('desk', true)),
	};
};

test('C2 repair: the ops desk keeps its icon column in every Short camera, under the header strip and out of every face zone', () => {
	const c = hosts('opsroom');
	const tiles = (id: 'short' | 'shortZoo' | 'board') => OPS[id].layout.monitors.map((m) => rectToScreen(OPS[id], m));
	for (const id of ['short', 'shortZoo', 'board'] as const) {
		const t = tiles(id);
		assert.ok(t.length >= 2, `${id}: ${t.length} tiles`);
		for (const b of t) assert.ok(b.y >= 300 && b.y + b.h <= 1300 && b.x >= 54 && b.x + b.w <= 950, `${id}: tile ${JSON.stringify(b)}`);
		// the board frame starts 16 px under the header strip (DEVELOPING ends at y 288)
		assert.ok(rectToScreen(OPS[id], OPS[id].layout.board).y >= 304 - 0.01, `${id}: board top`);
	}
	// the column stands at the left, inside x 54-200, on the board; C2 repair 2: on the two-shot (S 1.45) the two tiles
	// stand in a row at the top left (x 54-344), above Zoo's larger clear zone (from y 551; was a column to y 624)
	for (const b of tiles('board')) assert.ok(b.x + b.w <= 200.01, `board: ${b.x + b.w}`);
	for (const b of tiles('short')) assert.ok(b.x + b.w <= 344.01 && b.y + b.h <= 551, `short: ${JSON.stringify(b)}`);
	// problems() is clean with the tiles, and catches a tile planted in Zoo's clear zone (one head width under his chin)
	assert.deepEqual(STUDIO_SPECS.opsroom.problems('vertical', c.short, 'hack'), []);
	const planted = {...OPS.short.layout, monitors: [...OPS.short.layout.monitors, {x: -60, y: -700, w: 110, h: 90, group: 'L' as const}]};
	assert.ok(problemsWith(c.short, planted).some((m) => m.includes('monitor L3') && m.includes("from zoo's face")), problemsWith(c.short, planted).join(' | '));
});

test('C2 repair: the newsroom keeps its truss, lamps and a story screen in every Short camera, clear of the faces and the header strip', () => {
	// round D (owner decision 2026-11-29): the windows (mullions) went with the old wall; the ON AIR sign hangs in the
	// two-shot only, in one place (round C's art review: it moved between cuts like a sticker); every Short camera keeps
	// the truss with four lamps along the top and a story screen
	const c = hosts('newsroom');
	for (const id of ['short', 'shortZoo', 'shortBadger', 'board'] as const) {
		const s = studioOf('vertical', id);
		const cam = SHOTS[id].camera;
		assert.equal(s.lamps.xs.length, 4, `${id}: lamps`);
		assert.ok(cam.ty + s.lamps.y * cam.S <= 120, `${id}: the truss over the header strip`);
		assert.equal(s.monitors.length, 1, `${id}: one story screen`);
		const m = s.monitors[0];
		const top = cam.ty + m.y * cam.S;
		assert.ok(top >= 300 && top + m.h * cam.S <= 1300, `${id}: the screen under the header strip, above the desk (y ${top})`);
		assert.equal(!!s.onAir, id === 'short', `${id}: ON AIR only in the two-shot`);
	}
	const sign = studioOf('vertical', 'short').onAir!;
	const top = SHOTS.short.camera.ty + sign.y * SHOTS.short.camera.S;
	assert.ok(top >= 380 && top + sign.h * SHOTS.short.camera.S <= 540, `short: ON AIR under the kicker, above Zoo's zone (y ${top})`);
	for (const cam of [c.short, c.shortZoo, c.board, STUDIO_SPECS.newsroom.camera('vertical', 'badger', {seg: 'beat', topic: 'hack', hasCard: false})])
		assert.deepEqual(newsProblems('vertical', cam, 'hack'), [], cam.id);
});

test('C2 repair: the newsroom Badger single shows Badger alone, his story screen beside him (round D: Zoo out of frame)', () => {
	// round D (owner decision 2026-11-29: Badger sits right next to Zoo): a centred Badger single would cut Zoo in
	// half at the left edge, so Badger sits at the left with Zoo wholly out of frame (was centred, head centre x 540)
	const cam = STUDIO_SPECS.newsroom.camera('vertical', 'badger', {seg: 'beat', topic: 'hack', hasCard: false});
	const head = {x: cam.tx + (cam.badgerGround.x - 98) * cam.S, w: 188 * cam.S};
	assert.ok(head.x >= 54 && head.x + head.w <= 540, `head x ${head.x}-${head.x + head.w}`);
	assert.ok(cam.tx + STUDIO.vertical.zooChair.x * cam.S + STUDIO.vertical.zooChair.w * cam.S <= 0, "Zoo's chair is out of frame");
	const m = studioOf('vertical', 'shortBadger').monitors[0];
	assert.ok(cam.tx + m.x * cam.S >= head.x + head.w, 'the story screen stands right of him');
});

test('C2 repair (L5): the virtual set draws "Zoodger News" on its band in every Short camera, above the caption lane', () => {
	const c = hosts('virtualset');
	for (const cam of [c.short, c.shortZoo, c.board]) {
		const m = bandMarkBox(cam);
		assert.ok(m, cam.id);
		assert.ok(m.x + m.w <= 950, `${cam.id}: out of the buttons column`);
		assert.ok(m.y + m.h <= LANE_V.y, `${cam.id}: above the caption lane (${m.y + m.h} vs ${LANE_V.y})`);
		// on the band: at or under the desk front's top edge, above the card's source line
		assert.ok(m.y >= 1176, `${cam.id}: under every card`);
		assert.deepEqual(STUDIO_SPECS.virtualset.captionBand('vertical', cam), LANE_V);
	}
	// two caption lines fit the lane at the 44 px floor in every supported language (hi lines are 1.16 x)
	assert.ok(LANE_V.h >= 2 * 44 * 1.12 * 1.16 + 24, `lane ${LANE_V.h}`);
	assert.ok(LANE_V.y + LANE_V.h <= 1536, 'the lane ends above the player UI');
	// every news studio keeps its Short captions out of the player's bottom 384 px
	for (const id of NEWS_STUDIO_IDS) for (const cam of Object.values(hosts(id))) {
		const lane = STUDIO_SPECS[id].captionBand('vertical', cam);
		assert.ok(lane.y + lane.h <= 1536, `${id}/${cam.id}`);
	}
});
