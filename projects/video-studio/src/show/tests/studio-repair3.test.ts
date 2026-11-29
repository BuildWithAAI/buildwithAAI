/**
 * Repair round 3 (lead decisions L1-L5 and the third art, standards and engineering reviews of the news-studio demo):
 * each test pins one fix and fails on the code before it (made-up names only).
 *  - L3: a picture change inside one studio shows the new scene's own picture and tag from its first frame; the bar
 *    crosses over the new picture; the bar and picture swap exist only in news mode;
 *  - L2: in a Short every scene shows the picture the backdrop rule gives it (the tip its own, the sign-off the wall);
 *  - L1: DEVELOPING is a label on a story: the head and tail scenes carry none, the rundown marks the story's line;
 *  - L4: one tag-row home per studio in landscape, for every camera; the cold open never shows DEVELOPING alone;
 *  - the news rules that lived only in .tsx (source line, meter source, desk signs) as pure functions;
 *  - headline.overflow: a headline that cannot fit the plate is refused at validation, not thrown at render;
 *  - the correction's "We said" never shows without "Correct"; one source chip; the virtual set's channel mark (L5).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {FurniturePlacement} from '../studio/types.ts';
import type {ShowStoryboard} from '../types.ts';
import {spansFrames} from '../timing.ts';
import {planShow, sourceLinePlan, sourceLineUp} from '../perf/plan.ts';
import {neededLabels, validateShowStoryboard} from '../validate.ts';
import {resolveBackdrop, rundownMarks, stageShow} from '../studio/resolve.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {stageBackdrop} from '../studio/wipe.ts';
import {lowerThirdEnvelope, slotItems, tagRowEnvelope} from '../studio/checks.ts';
import {NEWS_STUDIO_IDS} from '../studio/types.ts';
import {deskSignsShown, developingSite, meterSourceShown, placementAt, placementBoxes, tagKeyAt} from '../furniture/rules.ts';
import {headlineFits, headlineMisfits, narrowestPlate} from '../furniture/headlineFit.ts';
import {PLATE_GLYPHS} from '../furniture/plateGlyphs.ts';
import {sourceChipFrame, G} from '../graphics/theme.ts';
import {bandMarkBox} from '../studios/virtualset/spec.ts';
import {SAFE} from '../layout/shots.ts';
import {showLabel} from '../ui.ts';
import {board, scene} from './fixtures/newsBoards.ts';
import {clone, fixture, mock, roundC} from './helpers.ts';

const demo = () => fixture('news-studios-demo');
const planOf = (sb: ShowStoryboard, format: 'landscape' | 'vertical', shortId: string | null) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, format, shortId, 30);
	return {staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'r3', staged})};
};
const idx = (staged: {spans: Array<{id: string}>}, id: string) => staged.spans.findIndex((s) => s.id === id);

// --- L3 ----------------------------------------------------------------------------------------------------------

test('repair 3 (L3): a picture change in one studio shows the new picture and tag from local 0, under the crossing bar', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	for (const [id, from, to, oldTag, newTag] of [
		['s09', 'courts', 'neutral', 'tagEnforcement', 'tagCompany'],
		['s13', 'launch', 'opsec', 'tagLaunch', 'tagOpsecTip'],
	] as const) {
		const k = idx(staged, id);
		const st = staged.scenes[k];
		assert.deepEqual([st.wipeFrom, st.topic], [from, to], id);
		for (let local = 0; local <= 12; local++) {
			const stage = stageBackdrop(true, st.wipeFrom, st.topic, local, 1920);
			assert.equal(stage.backdrop.to, to, `${id} local ${local}: the new picture`);
			assert.equal(stage.backdrop.from, null, `${id} local ${local}: never half of two pictures`);
			assert.equal(tagKeyAt(staged, k, local), newTag, `${id} local ${local}: the new tag`);
			assert.equal(placementAt(sb, staged, plan.scenes, staged.spans[k].from + local, false)?.tag, showLabel(sb, newTag), `${id} local ${local}`);
		}
		assert.notEqual(oldTag, newTag);
		// the bar crosses the frame over the first 8 frames: it is the reveal, then gone
		assert.deepEqual([0, 4, 7, 8].map((l) => stageBackdrop(true, st.wipeFrom, st.topic, l, 1920).barX), [-30, 1010, 1790, null], id);
	}
	// the previous scene's card is up to its own last frame (it ends with its scene, the bar starts on the next)
	const k8 = idx(staged, 's08');
	const p8 = plan.scenes[k8];
	assert.ok(p8.hasCard && p8.reveals.card < staged.spans[k8].durationInFrames - 1);
});

test('repair 3 (item 5): the bar and the picture swap apply only in news mode (podcast mode passes the backdrop through)', () => {
	assert.deepEqual(stageBackdrop(false, 'courts', 'neutral', 2, 1920), {backdrop: {to: 'neutral', from: 'courts', local: 2}, barX: null});
	assert.deepEqual(stageBackdrop(true, null, 'neutral', 2, 1920), {backdrop: {to: 'neutral', from: null, local: 2}, barX: null}, 'no wipe: no bar');
	assert.deepEqual(stageBackdrop(true, 'courts', 'neutral', 2, 1920), {backdrop: {to: 'neutral', from: null, local: 2}, barX: 490});
});

// --- L2 ----------------------------------------------------------------------------------------------------------

test('repair 3 (L2): every scene of a Short shows the picture the backdrop rule gives it (demo Shorts and synthetic ones)', () => {
	const sb = demo();
	const want: Record<string, Record<string, string>> = {
		'short-hack': {s03: 'hack', s04: 'hack', s05: 'hack', s06: 'hack'},
		'short-launch': {s11: 'launch', s12: 'launch', s13: 'opsec'},
		'short-courts': {s07: 'courts', s08: 'courts', s21: 'neutral'},
	};
	for (const sh of sb.shorts ?? []) {
		const {staged} = planOf(sb, 'vertical', sh.id);
		const got = Object.fromEntries(staged.scenes.map((st) => [st.sceneId, st.topic]));
		assert.deepEqual(got, want[sh.id], sh.id);
		assert.ok(staged.scenes.every((st) => st.studio === staged.scenes[0].studio), `${sh.id}: one studio`);
		for (const [k, st] of staged.scenes.entries())
			for (const local of [0, 20]) assert.equal(stageBackdrop(true, st.wipeFrom, st.topic, local, 1080).backdrop.to, resolveBackdrop(sb, staged.spans[k].id), `${sh.id} ${st.sceneId} ${local}`);
	}
	// synthetic: a tip, a regulation story and a sign-off mixed into a hack Short, in any order
	const syn = board(
		[scene('s01', 'coldOpen'), scene('h1', 'headline'), scene('d1', 'desk'), scene('b1', 'beat'), scene('fix', 'zooOneFix'), scene('h2', 'headline'), scene('cta', 'desk', {type: 'cta', onScreen: {button: 'Subscribe'}})],
		{format: 'weekly-roundup', incidentIds: ['inc-a', 'inc-b'], stories: [{incidentId: 'inc-a', sceneIds: ['h1', 'd1']}, {incidentId: 'inc-b', sceneIds: ['h2']}], categories: {'inc-a': 'hack', 'inc-b': 'enforcement'}, stages: {'inc-b': 'decided'}},
		{shorts: [{id: 'x', title: 'X', sceneIds: ['h1', 'd1', 'b1', 'fix', 'cta']}, {id: 'y', title: 'Y', sceneIds: ['h2', 'fix', 's01', 'cta']}]} as Partial<ShowStoryboard>,
	);
	assert.deepEqual(['s01', 'h1', 'd1', 'b1', 'fix', 'h2', 'cta'].map((id) => resolveBackdrop(syn, id)), ['neutral', 'hack', 'hack', 'hack', 'opsec', 'courts', 'neutral']);
	for (const id of ['x', 'y']) {
		const st = stageShow(syn, mock(syn), 'vertical', id, 30);
		for (const x of st.scenes) assert.equal(x.topic, resolveBackdrop(syn, x.sceneId), `${id} ${x.sceneId}`);
	}
});

// --- L1 ----------------------------------------------------------------------------------------------------------

test('repair 3 (L1): DEVELOPING only on a developing story\'s own scenes; the rundown marks that story\'s line', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const dev = Object.fromEntries(staged.scenes.map((s) => [s.sceneId, !!s.developing]));
	assert.deepEqual(
		Object.entries(dev).filter(([, d]) => d).map(([id]) => id),
		['s03', 's04', 's05', 's06', 's16', 's17', 's18'],
	);
	// every frame of those scenes shows exactly one DEVELOPING (one site), every other frame none
	staged.spans.forEach((sp, k) => {
		for (const f of [sp.from, sp.from + Math.floor(sp.durationInFrames / 2), sp.from + sp.durationInFrames - 1]) {
			const p = placementAt(sb, staged, plan.scenes, f, false);
			assert.equal(!!(p && developingSite(p)), dev[sp.id], `${sp.id} frame ${f}`);
		}
	});
	assert.deepEqual(rundownMarks(sb, 's02'), [true, false, false, false, false, true]);
	assert.equal(rundownMarks(sb, 's17'), null, 'a story scene is not the rundown');
	assert.equal(rundownMarks(sb, 's21'), null, 'a tail scene is not the rundown');
	assert.ok(neededLabels(sb).includes('developingMark'));
	// no developing story: no marks, no label needed
	const calm = clone(sb);
	for (const s of calm.scenes) if (s.onScreen) delete (s.onScreen as Record<string, unknown>).developing;
	assert.deepEqual(rundownMarks(calm, 's02'), [false, false, false, false, false, false]);
	assert.ok(!neededLabels(calm).includes('developingMark'));
	// a rundown with another number of lines than stories warns (its marks follow news.stories in order)
	const odd = clone(sb);
	(odd.scenes.find((s) => s.id === 's02')!.onScreen as Record<string, unknown>).bullets = ['A pool drain', 'A court ruling', 'A proposal'];
	assert.deepEqual(
		validateShowStoryboard(odd, {channel: '_dev', slug: 'news-studios-demo', lang: 'en', short: false}).filter((i) => i.code === 'rundown.lines').map((i) => `${i.level} ${i.where}: ${i.msg}`),
		['warning scenes[1] s02: the rundown has 3 lines for 6 stories; its developing marks follow news.stories in order, so check each marked line'],
	);
});

// --- L4 ----------------------------------------------------------------------------------------------------------

/** Where the topic tag's row starts (its aligned edge and top) for a placement, or null when it draws no tag. */
const tagAnchor = (p: FurniturePlacement): string | null => {
	if (!p.tag) return null;
	if (p.mode === 'lowerThird' && p.lowerThird) {
		const top = lowerThirdEnvelope('landscape', p.lowerThird)[0].box.y;
		return p.lowerThird.align === 'right' ? `right ${p.lowerThird.x + p.lowerThird.maxW} ${top}` : `left ${p.lowerThird.x} ${top}`;
	}
	return p.tagRow ? `${p.tagRow.align} ${p.tagRow.x} ${p.tagRow.y}` : null;
};

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('repair 3 (L4): one landscape tag-row home per studio, on every studio camera, captions on or off', () => roundC(() => {
	const homes: Record<string, string> = {newsroom: 'left 96 784', virtualset: 'left 96 784', opsroom: 'right 1824 784'};
	for (const id of NEWS_STUDIO_IDS) {
		const spec = STUDIO_SPECS[id];
		for (const cam of spec.cameras('landscape')) {
			if (cam.full) continue;
			const s = spec.slots('landscape', cam)!;
			for (const row of [s.tagRow, s.tagRowCaptioned]) assert.equal(`${row.align} ${row.x} ${row.y}`, homes[id], `${id}/${cam.id}`);
			if (s.lowerThird) {
				const right = s.lowerThird.align === 'right';
				assert.equal(`${right ? 'right' : 'left'} ${right ? s.lowerThird.x + s.lowerThird.maxW : s.lowerThird.x} ${lowerThirdEnvelope('landscape', s.lowerThird)[0].box.y}`, homes[id], `${id}/${cam.id} lower third`);
			}
		}
	}
	// over the demo episode: every story keeps its tag in one place on every studio frame (full-frame cards excepted)
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const byStory = new Map<string, Set<string>>();
	staged.spans.forEach((sp, k) => {
		if (plan.scenes[k].cam.full || !staged.scenes[k].storyKey) return;
		for (const f of [sp.from, sp.from + sp.durationInFrames - 1]) {
			const p = placementAt(sb, staged, plan.scenes, f, false);
			const a = p && tagAnchor(p);
			if (a) byStory.set(staged.scenes[k].storyKey as string, (byStory.get(staged.scenes[k].storyKey as string) ?? new Set()).add(a));
		}
	});
	for (const [key, anchors] of byStory) assert.equal(anchors.size, 1, `${key}: ${[...anchors].join(' / ')}`);
	assert.deepEqual([...(byStory.get('inc-a-fixtureswap-drain') ?? [])], ['right 1824 784'], 'the ops desk story stays bottom right');
	// desk signs give way to the home row where they sit under it. Round D (owner decision 2026-11-29): the newsroom
	// draws no desk signs any more (was the plaque and two name supers, which gave way at s10 and stood at s02b); the
	// rule is kept on the ops desk's name plates, which sit under its right-hand home row
	const signsAt = (id: string) => {
		const k = idx(staged, id);
		const cam = plan.scenes[k].cam;
		const p = placementAt(sb, staged, plan.scenes, staged.spans[k].from + 20, false);
		return deskSignsShown({news: true, placement: p, chip: false, hasCard: plan.scenes[k].hasCard, signs: STUDIO_SPECS[cam.studio].signBoxes?.('landscape', cam) ?? [], kicker: null, format: 'landscape'});
	};
	assert.equal(STUDIO_SPECS.newsroom.signBoxes?.('landscape', plan.scenes[idx(staged, 's10')].cam).length, 0);
	const opsWithSigns = staged.scenes.map((x, k) => k).filter((k) => plan.scenes[k].cam.studio === 'opsroom' && !plan.scenes[k].cam.full && (STUDIO_SPECS.opsroom.signBoxes?.('landscape', plan.scenes[k].cam).length ?? 0) > 0);
	assert.ok(opsWithSigns.length > 0, 'the demo has ops desk scenes with name plates in shot');
	assert.ok(opsWithSigns.some((k) => !signsAt(staged.scenes[k].sceneId)), 'a plate under a furniture row gives way');
	// both directions, as the newsroom pin before it (round D repair, review:engineering d1): a plate stays up where no
	// row covers it
	assert.ok(opsWithSigns.some((k) => signsAt(staged.scenes[k].sceneId)), 'a plate clear of every furniture row stays up');
}));

test('repair 3 (L4): the cold open never shows a DEVELOPING tab without a category tag beside it', () => {
	const sb = board([scene('s01', 'coldOpen'), scene('h', 'headline'), scene('d', 'desk')], {format: 'weekly-roundup', categories: {}, developing: {label: 'DEVELOPING', asOf: '2026-11-28T06:00:00Z'}} as ShowStoryboard['news']);
	const st = stageShow(sb, mock(sb), 'landscape', null, 30);
	assert.deepEqual(st.scenes.map((s) => [s.sceneId, s.tag, !!s.developing]), [['s01', null, false], ['h', null, true], ['d', null, true]]);
	// with a story the cold open is part of (listed), it carries the tag and DEVELOPING together
	const listed = board([scene('s01', 'coldOpen'), scene('h', 'headline', {onScreen: {title: 'FixtureSwap reports a drain', developing: 'DEVELOPING'}})], {format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['s01', 'h']}], categories: {'inc-a': 'hack'}, asOf: '2026-11-28T06:00:00Z'});
	const s01 = stageShow(listed, mock(listed), 'landscape', null, 30).scenes[0];
	assert.deepEqual([s01.tag, !!s01.developing], ['tagHack', true]);
});

// --- item 5: the .tsx rules as pure functions --------------------------------------------------------------------

test('repair 3 (item 5): a card\'s source line is never on before its card and rides with its slide', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	// s08: a held desk card (enters at 36): no source line before it, and it slides with the card
	const k8 = idx(staged, 's08');
	assert.equal(plan.scenes[k8].cardEnterAt, 36);
	const s8 = sourceLinePlan(plan, k8, true, true);
	assert.deepEqual(s8, {shownFrom: 36, slide: {at: 36}});
	assert.deepEqual([0, 35, 36, 100].map((l) => sourceLineUp(s8, l)), [false, false, true, true]);
	// s14 (C3: the hosted scam card, was the static full-frame card with {shownFrom: 0, slide: null}): its source line
	// slides in with the card on its first row's cue
	const s14 = sourceLinePlan(plan, idx(staged, 's14'), true, true);
	assert.deepEqual(s14, {shownFrom: 0, slide: {at: 199}});
	// a full-frame card is static: the Sources card's line (none: it lists them) and any full card keep slide null
	const k20 = idx(staged, 's20');
	assert.deepEqual(sourceLinePlan(plan, k20, true, true), {shownFrom: 0, slide: null});
	// a sliding card that is not held: the line waits for the card's own frame
	const k17 = idx(staged, 's17');
	const s17 = sourceLinePlan(plan, k17, true, true);
	assert.deepEqual(s17, {shownFrom: 0, slide: {at: plan.scenes[k17].reveals.card}});
	assert.equal(sourceLineUp(s17, plan.scenes[k17].reveals.card - 1), false);
	// podcast mode: as before, static and up from frame 0
	const pod = fixture();
	const pp = planOf(pod, 'landscape', null);
	const kc = pp.plan.scenes.findIndex((p) => p.hasCard);
	assert.deepEqual(sourceLinePlan(pp.plan, kc, true, true), {shownFrom: 0, slide: null});
});

test('repair 3 (item 5): no second source line under the Rekt Meter while the lower third carries the source', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const at = staged.spans[idx(staged, 's03')].from + 50;
	const lower = placementAt(sb, staged, plan.scenes, at, false)!;
	assert.equal(lower.mode, 'lowerThird');
	assert.equal(meterSourceShown(lower), false);
	// captions on: the lower third collapses to the tag row, so the meter draws its own source line
	const collapsed = placementAt(sb, staged, plan.scenes, at, true)!;
	assert.equal(collapsed.mode, 'tagRow');
	assert.equal(meterSourceShown(collapsed), true);
	assert.equal(meterSourceShown(null), true, 'podcast mode: the card\'s own source line');
});

test('repair 3 (item 5): desk signs drop under a lower third, a card or a furniture row, and never show in podcast mode', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const place = (id: string) => placementAt(sb, staged, plan.scenes, staged.spans[idx(staged, id)].from + 10, false);
	const plate = {x: 500, y: 900, w: 300, h: 60};
	const base = {news: true, chip: false, hasCard: false, signs: [plate], kicker: null, format: 'landscape' as const};
	assert.equal(deskSignsShown({...base, placement: place('s02b')}), true, 'the room explanation: no tag, no card');
	assert.equal(deskSignsShown({...base, placement: place('s07')}), false, 'under the lower third');
	assert.equal(deskSignsShown({...base, placement: place('s07'), signs: [{x: 1500, y: 300, w: 100, h: 40}]}), false, 'a lower-third scene, even where no row covers a sign');
	assert.equal(deskSignsShown({...base, placement: place('s02b'), hasCard: true}), false, 'a card scene');
	assert.equal(deskSignsShown({...base, placement: place('s02b'), hasCard: true, chip: true}), true, 'a kicker or chip is not a card');
	assert.equal(deskSignsShown({...base, placement: place('s02b'), kicker: {x: 600, y: 920, w: 100, h: 40}}), false, 'under the kicker');
	const row = place('s10')!;
	assert.equal(deskSignsShown({...base, placement: row, signs: [placementBoxes(row, 'landscape')[0]]}), false, 'under the tag row');
	assert.equal(deskSignsShown({...base, news: false, placement: place('s02b')}), false, 'podcast mode');
});

// --- item 6: headline.overflow -----------------------------------------------------------------------------------

test('repair 3 (item 6): a headline that cannot fit two plate lines at the floor is refused (headline.overflow), measured widths', () => {
	assert.ok(Object.keys(PLATE_GLYPHS.widths).length >= 95, 'the probe wrote the glyph table');
	assert.ok(PLATE_GLYPHS.widths.W > PLATE_GLYPHS.widths.i, 'W is wider than i');
	const w = narrowestPlate('landscape');
	assert.equal(w, 880 - 56);
	// the demo's longest headline (73 characters, mixed case) fits; the same length of the widest capital does not
	const long = 'FixtureChain says it has completed the move of its customer support desk';
	assert.equal(headlineFits(long, 'landscape', w), true);
	assert.equal(headlineFits('W'.repeat(4) + ' WWWW'.repeat(14), 'landscape', w), false);
	assert.deepEqual(headlineMisfits(long, 'en'), []);
	assert.equal(headlineMisfits(long, 'hi'), null, 'scripts the plate face does not draw are not estimated');
	const sb = demo();
	const s09 = sb.scenes.find((s) => s.id === 's09')!;
	const v = (x: ShowStoryboard) => validateShowStoryboard(x, {channel: '_dev', slug: 'news-studios-demo', lang: 'en', short: false}).filter((i) => i.code === 'headline.overflow');
	assert.deepEqual(v(sb), []);
	s09.onScreen = {...s09.onScreen, title: 'FixtureChain says its customer support desk has moved to Example Wire Plaza and its older offices'};
	assert.deepEqual(
		v(sb).map((i) => `${i.level} ${i.where}: ${i.msg}`),
		// (C3: the demo's scene order changed, s09 is scenes[14]; was scenes[9])
		['error scenes[14] s09: the headline cannot fit two lines of the landscape lower third at its floor (36 px in 824 px; headlineFit.ts): shorten it'],
	);
});

// --- items 7, 8, L5 ----------------------------------------------------------------------------------------------

test('repair 3 (item 7): the correction\'s "We said" and "Correct" come in on one frame (never the wrong figure alone)', () => {
	const {staged, plan} = planOf(demo(), 'landscape', null);
	const r = plan.scenes[idx(staged, 's19')].reveals;
	assert.equal(r.items.length, 2);
	assert.equal(r.items[0], r.items[1]);
	assert.ok(r.items[1] - r.card <= 30);
});

test('repair 3 (item 8): one source chip in every news studio: the slate chip with a silver rule (podcast unchanged)', () => {
	assert.deepEqual(sourceChipFrame(true), {fill: G.slate, rule: {w: 2, color: G.silver}});
	assert.deepEqual(sourceChipFrame(false), {fill: G.slate, rule: null});
});

test('repair 3 (L5): the virtual set draws the channel mark at the right end of its lower band, and it gives way', () => {
	const spec = STUDIO_SPECS.virtualset;
	for (const cam of spec.cameras('landscape')) {
		const signs = spec.signBoxes?.('landscape', cam) ?? [];
		if (cam.full) {
			assert.deepEqual(signs, []);
			continue;
		}
		assert.equal(signs.length, 1, cam.id);
		const m = signs[0];
		assert.deepEqual(m, bandMarkBox(cam));
		assert.equal(m.x + m.w, 1824, `${cam.id}: right end`);
		assert.ok(m.y >= 784 && m.y + m.h <= SAFE.landscape.bottom, `${cam.id}: on the band, inside SAFE (${m.y})`);
		// clear of the home row and the tallest lower third, so it shows in a scene with neither card nor headline
		const s = spec.slots('landscape', cam)!;
		const rows = [tagRowEnvelope('landscape', s.tagRow), ...slotItems('landscape', s, 'lowerThird').map((x) => x.box)];
		assert.ok(rows.every((r) => r.x + r.w <= m.x || r.y + r.h <= m.y || m.y + m.h <= r.y), `${cam.id}: clear of the rows`);
	}
	assert.deepEqual(spec.signBoxes?.('vertical', spec.camera('vertical', 'two', {seg: 'desk', topic: 'neutral', hasCard: false})), [], 'vertical: C2\'s cameras');
	// on the demo: up on the virtual set's two-shot without a headline, gone under its lower third and its cards
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const shown = (id: string) => {
		const k = idx(staged, id);
		const p = placementAt(sb, staged, plan.scenes, staged.spans[k].from + Math.floor(staged.spans[k].durationInFrames / 2), false);
		return deskSignsShown({news: true, placement: p, chip: false, hasCard: plan.scenes[k].hasCard, signs: spec.signBoxes?.('landscape', plan.scenes[k].cam) ?? [], kicker: null, format: 'landscape'});
	};
	assert.deepEqual([shown('s11'), shown('s12'), shown('s15')], [false, false, true], 's11 lower third, s12 card, s15 Badger beat');
});
