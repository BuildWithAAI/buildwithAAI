/**
 * Round C2 repair 2 (the art director's second check of the Shorts redesign): each test pins one fix and fails on the
 * code before it (made-up names only).
 *  - a cut and a card entrance never land within CUT_GAP frames (the hack Short cut to the board and slid the meter in
 *    on one frame);
 *  - a Short never shows the board (picture or card, no host) for more than 8 s in a row, never holds one hosts camera
 *    in a scene for more than 8 s, and ends on the hosts;
 *  - the hosts 1.4x the round-3 size in the two-shots (Zoo's head 215-245 px), the faces clear of every card, tag and
 *    caption lane, the caption lane 16 px under the desk's dark band, and the channel mark on that band (L5).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ShowStoryboard} from '../types.ts';
import {spansFrames} from '../timing.ts';
import {cardStatic, opensSegmentIn, planRunAt, planShow, type ShowPlan} from '../perf/plan.ts';
import {stageShow} from '../studio/resolve.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {NEWS_STUDIO_IDS} from '../studio/types.ts';
import {camFaces, headWidth} from '../studio/checks.ts';
import {overlap} from '../layout/checks.ts';
import {lipBand, shortMarkY as opsMarkY} from '../studios/opsroom/spec.ts';
import {shortMarkY as newsMarkY} from '../studios/newsroom/spec.ts';
import {DESK_SLAB, DESK_TOP} from '../studios/newsroom/studio.ts';
import {fixture, mock, roundC} from './helpers.ts';

const planOf = (sb: ShowStoryboard, shortId: string) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'vertical', shortId, 30);
	return planShow({sb, tl, spans: staged.spans, format: 'vertical', fps: 30, frames: spansFrames(staged.spans), seed: 'c2r2', staged});
};
const SHORTS = ['short-hack', 'short-launch', 'short-courts'] as const;

type Frame = {cam: string; hosts: boolean; card: boolean; k: number};
/** What is on screen at every frame of a plan: the camera (studio/id), whether a host is in shot, whether the card is. */
const frames = (plan: ShowPlan): Frame[] => {
	const out: Frame[] = [];
	plan.spans.forEach((s, k) => {
		for (let l = 0; l < s.durationInFrames; l++) {
			const r = planRunAt(plan, k, l);
			const p = plan.scenes[k];
			out.push({cam: `${r.cam.studio}/${r.cam.id}`, hosts: r.cam.cast.length > 0, card: r.card && p.hasCard && l >= (p.cardEnterAt ?? 0), k});
		}
	});
	return out;
};
/** Composition frames where a card starts to slide in. */
const entrances = (plan: ShowPlan): number[] =>
	plan.spans.flatMap((s, k) => {
		const p = plan.scenes[k];
		return p.hasCard && !cardStatic(plan, k, opensSegmentIn(plan.spans, k)) ? [s.from + p.reveals.card] : [];
	});
const cuts = (fs: Frame[]): number[] => fs.flatMap((f, i) => (i > 0 && f.cam !== fs[i - 1].cam ? [i] : []));
/** Each cut that lands within `gap` frames of a card entrance. */
export const cutCardClashes = (cutAt: number[], enterAt: number[], gap = 12): string[] => cutAt.flatMap((c) => enterAt.filter((e) => Math.abs(c - e) < gap).map((e) => `cut at ${c}, card enters at ${e}`));
/** The longest run of frames meeting `pred` (and the frame it starts at). */
const longest = (fs: Frame[], pred: (f: Frame, i: number) => boolean): {len: number; at: number} => {
	let best = {len: 0, at: -1};
	let n = 0;
	fs.forEach((f, i) => {
		n = pred(f, i) ? n + 1 : 0;
		if (n > best.len) best = {len: n, at: i - n + 1};
	});
	return best;
};

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C2 repair 2: in a Short a camera cut and a card entrance are never within 12 frames (the hack Short opened with both on f90)', () => roundC(() => {
	for (const id of SHORTS) {
		const plan = planOf(fixture('news-studios-demo'), id);
		const fs = frames(plan);
		assert.ok(cuts(fs).length > 0, `${id}: the Short cuts`);
		assert.deepEqual(cutCardClashes(cuts(fs), entrances(plan)), [], id);
	}
	// the hack Short: Zoo and the headline, the vault held on the board, then the meter (round C2 cut and slid on f90)
	const hack = planOf(fixture('news-studios-demo'), 'short-hack');
	const fs = frames(hack);
	// round C4: the meter waits for the first sentence that names it (mock timeline: from f277), so the opening runs to
	// f199 and the card enters at f265 (were 90 and 156)
	assert.deepEqual([fs[0].cam, fs[198].cam, fs[199].cam], ['opsroom/shortZoo', 'opsroom/shortZoo', 'opsroom/board']);
	assert.equal(entrances(hack)[0], 265);
	assert.equal(fs.slice(199, 265).every((f) => f.cam === 'opsroom/board'), true, 'the picture holds 66 frames on the board before the card');
	// planted: the round-C2 opening (the cut and the entrance on one frame) is caught, with its message
	assert.deepEqual(cutCardClashes([90], [90]), ['cut at 90, card enters at 90']);
	assert.deepEqual(cutCardClashes([90], [101]), ['cut at 90, card enters at 101']);
	assert.deepEqual(cutCardClashes([90], [102]), []);
}));

test('C2 repair 2: a Short shows a card at most 8 s without the hosts, one hosts camera at most 8 s in a scene, and ends on the hosts', () => {
	for (const id of SHORTS) {
		const plan = planOf(fixture('news-studios-demo'), id);
		const fs = frames(plan);
		// a card up without the hosts (the cutaways); the board with no host at all, a held story picture between two
		// cards included, at most 9.5 s (each card reads 3 s before a cutaway)
		const card = longest(fs, (f) => !f.hosts && f.card);
		assert.ok(card.len <= 240, `${id}: a card ${card.len} frames without a host from f${card.at}`);
		const board = longest(fs, (f) => !f.hosts);
		assert.ok(board.len <= 285, `${id}: ${board.len} frames without a host from f${board.at}`);
		const single = longest(fs, (f, i) => f.hosts && i > 0 && f.cam === fs[i - 1].cam && f.k === fs[i - 1].k);
		assert.ok(single.len + 1 <= 241, `${id}: one hosts camera ${single.len + 1} frames from f${single.at - 1}`);
		assert.equal(fs[fs.length - 1].hosts, true, `${id}: the last frame has the hosts in shot`);
		// Badger is in shot somewhere in every Short (round C2: never in the launch Short)
		assert.ok(fs.some((f) => f.cam.endsWith('/short')), `${id}: the two-shot is used`);
	}
	// round C2: the hack Short ended on the red flag card and the board ran 22 s of its 29
	const hack = frames(planOf(fixture('news-studios-demo'), 'short-hack'));
	assert.ok(hack.filter((f) => !f.hosts).length / hack.length < 0.75, 'the board is under three quarters of the hack Short');
});

test('C2 repair 2: the two-shots carry Zoo 1.4x the round-3 size, every face clear of the header strip and the caption lane', () => {
	for (const id of NEWS_STUDIO_IDS) {
		const spec = STUDIO_SPECS[id];
		const two = spec.camera('vertical', 'two', {seg: 'desk', topic: 'hack', hasCard: false});
		const zoo = spec.camera('vertical', 'two', {seg: 'headline', topic: 'hack', hasCard: false});
		// round 3 was 166 px (package-r3); round C2 205
		assert.ok(headWidth(two) >= 215 && headWidth(two) <= 245, `${id} two-shot: ${headWidth(two).toFixed(1)} px`);
		assert.ok(headWidth(zoo) >= 225, `${id} Zoo single: ${headWidth(zoo).toFixed(1)} px`);
		const lane = spec.captionBand('vertical', two);
		for (const cam of [two, zoo])
			for (const f of camFaces(cam)) {
				assert.ok(f.box.y >= 288 + 24, `${id}/${cam.id} ${f.who} face under the header strip (top ${f.box.y.toFixed(0)})`);
				assert.ok(!overlap(f.box, lane), `${id}/${cam.id} ${f.who} face off the caption lane`);
			}
	}
});

test('C2 repair 2: the caption lane starts 16 px under the desk\'s dark band, which carries the channel mark (L5) in every Short camera', () => {
	// the ops desk: the console's slate lip ran to y 1404 over a lane from 1348
	for (const intent of ['two', 'zoo', 'none'] as const) {
		const cam = STUDIO_SPECS.opsroom.camera('vertical', intent, {seg: intent === 'zoo' ? 'headline' : 'desk', topic: 'hack', hasCard: intent === 'none'});
		const lip = lipBand(cam);
		const lane = STUDIO_SPECS.opsroom.captionBand('vertical', cam);
		assert.ok(lane.y >= lip.y1 + 16 - 0.01, `opsroom/${cam.id}: lane ${lane.y} vs lip end ${lip.y1.toFixed(1)}`);
		assert.ok(lane.h >= 139, `opsroom/${cam.id}: two caption lines fit (${lane.h})`);
		const y = opsMarkY(cam);
		assert.ok(y - 13 >= lip.y0 && y + 13 <= lip.y1, `opsroom/${cam.id}: the mark (26 px) on the lip ${lip.y0.toFixed(0)}-${lip.y1.toFixed(0)}`);
	}
	for (const intent of ['two', 'zoo', 'badger', 'none'] as const) {
		const cam = STUDIO_SPECS.newsroom.camera('vertical', intent, {seg: intent === 'zoo' ? 'headline' : intent === 'badger' ? 'beat' : 'desk', topic: 'hack', hasCard: intent === 'none'});
		const slab = {y0: cam.ty + DESK_TOP * cam.S, y1: cam.ty + (DESK_TOP + DESK_SLAB) * cam.S};
		const lane = STUDIO_SPECS.newsroom.captionBand('vertical', cam);
		assert.ok(lane.y >= slab.y1 + 16 - 0.01, `newsroom/${cam.id}: lane ${lane.y} vs slab end ${slab.y1.toFixed(1)}`);
		const y = newsMarkY(cam);
		assert.ok(y - 13 >= slab.y0 && y + 13 <= slab.y1, `newsroom/${cam.id}: the mark on the slab ${slab.y0.toFixed(0)}-${slab.y1.toFixed(0)}`);
	}
});
