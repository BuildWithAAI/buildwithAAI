/**
 * The furniture rules (furniture/rules.ts, SPEC §7.2, T5): placementAt over EVERY frame of a synthetic staged plan
 * with authored fade, slide and wipe transitions inside one studio, in both formats, captions off and on; the F6 row
 * geometry against U0's envelopes; planted defects with exact messages. The staged plan is built from the U0 types
 * directly (no stageShow), so this test does not depend on studio/resolve.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Format, ShowScene, ShowStoryboard, Timeline} from '../types.ts';
import {episodeSpans, shortSpans, spanAt, type ShowSpan} from '../timing.ts';
import {lowerThirdEnvelope, tagRowEnvelope} from '../studio/checks.ts';
import type {CameraSlots, CameraSpec, DevelopingText, FurniturePlacement, PlannedScene, SceneStaging, Staged, StudioId, TagLabelKey, TopicId} from '../studio/types.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {developingSite, FURNITURE_ROWS, lowerThirdRows, placementAt, tagRowBox, tagRowLayout, tagSite} from '../furniture/rules.ts';

const FPS = 30;

// ---- a synthetic weekly: head, story A (opsroom, developing, fade/slide/wipe inside the studio), story B (newsroom), tail
type Row = {id: string; segment: ShowScene['segment']; title?: string; rekt?: boolean; src?: string; transitionIn?: ShowScene['transitionIn']; sec: number};
const ROWS: Row[] = [
	{id: 's01', segment: 'coldOpen', sec: 3},
	{id: 's02', segment: 'headline', title: 'FixtureSwap vault drained in a signer attack', rekt: true, src: 'a1', sec: 4},
	{id: 's03', segment: 'howItWorked', transitionIn: 'fade', sec: 3},
	{id: 's04', segment: 'beat', transitionIn: 'slide', sec: 2},
	{id: 's05', segment: 'badgerRedFlag', transitionIn: 'wipe', sec: 3},
	{id: 's06', segment: 'headline', title: 'Example Court approves the FixtureChain rule', src: 'b1', sec: 4},
	{id: 's07', segment: 'desk', title: 'What the rule changes', src: 'b1', transitionIn: 'fade', sec: 3},
	{id: 's08', segment: 'sources', transitionIn: 'wipe', sec: 3},
	{id: 's09', segment: 'desk', title: 'See you next week', transitionIn: 'slide', sec: 3},
];

const sb = {
	slug: 'furniture-fixture',
	lang: 'en',
	title: 'Furniture fixture',
	sources: [
		{id: 'a1', url: 'https://example.com/a1', title: 'FixtureSwap report', accessed: '2026-11-28', publisher: 'Example Wire'},
		{id: 'a2', url: 'https://example.org/a2', title: 'FixtureSwap follow-up', accessed: '2026-11-28', publisher: 'Example Ledger'},
		{id: 'b1', url: 'https://example.net/b1', title: 'Example Court ruling', accessed: '2026-11-28', publisher: 'Example Court Desk'},
	],
	scenes: ROWS.map((r) => ({
		id: r.id,
		type: 'talk',
		segment: r.segment,
		narration: r.src ? `Line for ${r.id}. [src:${r.src}]` : `Line for ${r.id}.`,
		onScreen: r.title ? {title: r.title} : {},
		...(r.rekt ? {rekt: {usd: 1_000_000, source: 'a1', alt: {usd: 1_200_000, source: 'a2'}}} : {}),
		...(r.transitionIn ? {transitionIn: r.transitionIn} : {}),
	})),
	shorts: [{id: 'short1', sceneIds: ['s02', 's03', 's04', 's06']}],
} as unknown as ShowStoryboard;

let at = 0;
const tl = {
	version: 1,
	slug: sb.slug,
	lang: 'en',
	scenes: ROWS.map((r) => {
		const s = {id: r.id, audio: '', startMs: at, durationMs: r.sec * 1000, speechMs: r.sec * 900, words: [], mouth: []};
		at += r.sec * 1000;
		return s;
	}),
} as unknown as Timeline;

const DEV: DevelopingText = {label: 'DEVELOPING', asOf: 'as of Nov 28, 08:00 UTC'};
type Stage = {studio: StudioId; topic: TopicId; tag: TagLabelKey | null; story: string | null; developing: boolean; rule: SceneStaging['rule']; cam: string};
const STAGE: Record<string, Stage> = {
	s01: {studio: 'newsroom', topic: 'neutral', tag: null, story: null, developing: true, rule: 'head', cam: 'two'},
	s02: {studio: 'opsroom', topic: 'hack', tag: 'tagHack', story: 'A', developing: true, rule: 'listed', cam: 'anchor'},
	s03: {studio: 'opsroom', topic: 'hack', tag: 'tagHack', story: 'A', developing: true, rule: 'listed', cam: 'anchor'},
	s04: {studio: 'opsroom', topic: 'hack', tag: 'tagHack', story: null, developing: true, rule: 'beat', cam: 'badger'},
	s05: {studio: 'opsroom', topic: 'hack', tag: 'tagHack', story: 'A', developing: true, rule: 'listed', cam: 'badger'},
	s06: {studio: 'newsroom', topic: 'courts', tag: 'tagRegulation', story: 'B', developing: false, rule: 'listed', cam: 'two'},
	s07: {studio: 'newsroom', topic: 'courts', tag: 'tagRegulation', story: 'B', developing: false, rule: 'listed', cam: 'zoo'},
	s08: {studio: 'newsroom', topic: 'neutral', tag: null, story: null, developing: false, rule: 'tail', cam: 'full'},
	s09: {studio: 'newsroom', topic: 'neutral', tag: null, story: null, developing: false, rule: 'tail', cam: 'two'},
};

// §6.3 slot values (landscape per camera; vertical: newsroom `short`)
const L = (lowerThird: CameraSlots['lowerThird'], tagRow: CameraSlots['tagRow'], tagRowCaptioned: CameraSlots['tagRow'], segmentTag: CameraSlots['segmentTag']): CameraSlots => ({
	lowerThird,
	tagRow,
	tagRowCaptioned,
	developingRight: null,
	segmentTag,
	captions: {x: 460, y: 876, w: 1000, h: 144},
});
const SLOTS: Record<string, CameraSlots> = {
	'newsroom/two': L({x: 96, y: 960, edge: 'bottom', maxW: 1300, sourceAlign: 'left', sourceMaxW: 1300}, {x: 1824, y: 54, maxW: 900, align: 'right'}, {x: 1824, y: 54, maxW: 900, align: 'right'}, {x: 96, y: 54, maxW: 800}),
	'newsroom/zoo': L({x: 96, y: 1000, edge: 'bottom', maxW: 880, sourceAlign: 'left', sourceMaxW: 880}, {x: 96, y: 922, maxW: 880, align: 'left'}, {x: 96, y: 784, maxW: 880, align: 'left'}, {x: 1000, y: 54, maxW: 824}),
	'newsroom/full': L(null, {x: 1824, y: 54, maxW: 900, align: 'right'}, {x: 1824, y: 54, maxW: 900, align: 'right'}, {x: 96, y: 54, maxW: 800}),
	'opsroom/anchor': L({x: 96, y: 1000, edge: 'bottom', maxW: 900, sourceAlign: 'left', sourceMaxW: 900}, {x: 1824, y: 922, maxW: 760, align: 'right'}, {x: 1824, y: 784, maxW: 760, align: 'right'}, {x: 96, y: 54, maxW: 900}),
	'opsroom/badger': L(null, {x: 96, y: 922, maxW: 1000, align: 'left'}, {x: 96, y: 784, maxW: 1000, align: 'left'}, {x: 1200, y: 54, maxW: 624}),
};
const V_SLOTS: CameraSlots = {
	lowerThird: {x: 54, y: 730, edge: 'bottom', maxW: 972, sourceAlign: 'left', sourceMaxW: 972},
	tagRow: {x: 54, y: 204, maxW: 500, align: 'left'},
	tagRowCaptioned: {x: 54, y: 204, maxW: 500, align: 'left'},
	developingRight: {right: 1026, y: 204, maxW: 440},
	segmentTag: {x: 54, y: 204, maxW: 500},
	captions: {x: 130, y: 1348, w: 820, h: 188},
};

const cam = (studio: StudioId, format: Format, id: string): CameraSpec => ({
	studio, format, intent: 'wide', id, S: 1, tx: 0, ty: 0, cast: id === 'full' ? [] : ['zoo'], badgerGround: {x: 380, y: -340}, push: 1, pushAnchor: {x: 0, y: 0},
	graphic: null, point: false, full: id === 'full', framesHero: true, dressing: {logo: false, onAir: false}, substitute: false,
});

const stagedFor = (spans: ShowSpan[], short: boolean): {staged: Staged; planned: PlannedScene[]} => {
	const scenes: SceneStaging[] = spans.map((s) => {
		const g = STAGE[s.id];
		return {
			sceneId: s.id, studio: short ? 'opsroom' : g.studio, topic: g.topic, category: null, tag: g.tag, storyKey: g.story, intent: null, holdHero: false,
			wipeFrom: s.id === 's07' && !short ? 'neutral' : null, studioChange: false, forceCut: false, developing: g.developing ? DEV : null, rule: short ? 'short' : g.rule,
		};
	});
	const planned: PlannedScene[] = spans.map((s) => {
		const g = STAGE[s.id];
		const format: Format = short ? 'vertical' : 'landscape';
		return {cam: cam(g.studio, format, short ? 'short' : g.cam), hasCard: false, cardEnterAt: null, heroHidden: false, slots: short ? V_SLOTS : SLOTS[`${g.studio}/${g.cam}`]};
	});
	return {staged: {news: true, spans, scenes, issues: []}, planned};
};

const tagRows = (p: FurniturePlacement): number => (p.tagRow ? 1 : 0);
const developingCount = (p: FurniturePlacement | null): number => (p && developingSite(p) ? 1 : 0);

/** Runs placementAt over every frame and checks the per-frame rules; returns the frames that fell in an authored overlap. */
const sweep = (spans: ShowSpan[], staged: Staged, planned: PlannedScene[], captions: boolean): Record<string, number> => {
	const last = spans[spans.length - 1];
	const overlaps: Record<string, number> = {};
	for (let f = 0; f < last.from + last.durationInFrames; f++) {
		const span = spanAt(spans, f) as ShowSpan;
		const p = placementAt(sb, staged, planned, f, captions);
		assert.ok(p, `frame ${f}: no placement`);
		const k = spans.indexOf(span);
		const g = STAGE[span.id];
		const where = `frame ${f} (${span.id}${captions ? ', captions' : ''})`;
		assert.equal(p.sceneId, span.id, `${where}: placement not from spanAt's scene`);
		// an outgoing scene still drawn under this transition shows no furniture of its own
		if (k > 0 && f < span.from + span.transitionFrames) overlaps[span.transition] = (overlaps[span.transition] ?? 0) + 1;
		// F2: exactly one DEVELOPING on a developing frame, none otherwise
		assert.equal(developingCount(p), g.developing ? 1 : 0, `${where}: DEVELOPING count`);
		if (g.developing) assert.deepEqual(p.developing, DEV, `${where}: DEVELOPING text`);
		// at most one tag row; never both a landscape lower third and a tag row
		assert.ok(tagRows(p) <= 1, `${where}: tag rows`);
		if (p.mode === 'lowerThird' && planned[k].cam.format === 'landscape') assert.equal(p.tagRow, null, `${where}: tag row under a landscape lower third`);
		// F1: a topic tag on every story frame (beats show the previous span's), none on head or tail
		assert.equal(p.tag, g.tag ? {tagHack: 'INCIDENT', tagRegulation: 'REGULATION'}[g.tag as 'tagHack' | 'tagRegulation'] : null, `${where}: topic tag`);
		assert.equal(tagSite(p) !== null, g.tag !== null, `${where}: tag placed`);
		// F3, D19: lower third only on headline scenes, with THIS scene's title and publishers
		if (p.mode === 'lowerThird') {
			assert.equal(span.segment, 'headline', `${where}: lower third outside a headline`);
			const sc = sb.scenes[span.index];
			assert.ok(p.headline && p.headline.publishers.length > 0, `${where}: headline without publishers`);
			assert.equal(p.headline.text, (sc.onScreen as {title: string}).title, `${where}: headline text from another scene`);
			assert.deepEqual(p.headline.publishers, span.id === 's02' ? ['Example Wire', 'Example Ledger'] : ['Example Court Desk'], `${where}: publishers`);
		} else assert.equal(p.headline, null, `${where}: headline outside lowerThird mode`);
	}
	return overlaps;
};

test('landscape: every frame, fade/slide/wipe inside one studio, one DEVELOPING and at most one tag row from spanAt', () => {
	const spans = episodeSpans(sb, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	const overlaps = sweep(spans, staged, planned, false);
	// the sweep crossed every authored transition kind
	assert.ok(overlaps.fade > 0 && overlaps.slide > 0 && overlaps.wipe > 0, `overlap frames: ${JSON.stringify(overlaps)}`);
	// lower third on both headlines (captions off), static tag tier, plate wiping in at local frame 4 (§8.3)
	const s02 = placementAt(sb, staged, planned, spans[1].from, false) as FurniturePlacement;
	assert.equal(s02.mode, 'lowerThird');
	assert.equal(s02.plateEnterAt, 4);
	assert.equal(tagSite(s02), 'tagTier');
	assert.equal(developingSite(s02), 'tagTier');
	assert.equal(s02.segmentTag, 'Rekt Meter'); // landscape rekt headline: segment tag above the meter
	assert.equal(s02.tone, 'onDark');
	const s06 = placementAt(sb, staged, planned, spans[5].from, false) as FurniturePlacement;
	assert.equal(s06.mode, 'lowerThird');
	assert.equal(s06.segmentTag, null); // no rekt: no "Rekt Meter" tag
	// round D (owner decision 2026-11-29): the coloured newsroom takes the off-white plates (was 'onLight')
	assert.equal(s06.tone, 'onDark');
	assert.equal(s06.developing, null);
	const s07 = placementAt(sb, staged, planned, spans[6].from, false) as FurniturePlacement;
	assert.equal(s07.mode, 'tagRow');
	assert.equal(s07.plateEnterAt, null);
	// head scene: DEVELOPING alone in the tag row; tail sources: nothing
	const s01 = placementAt(sb, staged, planned, 0, false) as FurniturePlacement;
	assert.equal(s01.mode, 'tagRow');
	assert.equal(developingSite(s01), 'tagRow');
	const s08 = placementAt(sb, staged, planned, spans[7].from + spans[7].transitionFrames, false) as FurniturePlacement;
	assert.equal(s08.mode, 'none');
	assert.equal(s08.segmentTag, 'Sources');
});

test('landscape with captions: the lower third collapses to the tag row at tagRowCaptioned (F4)', () => {
	const spans = episodeSpans(sb, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	sweep(spans, staged, planned, true);
	for (let f = 0; f < spans[spans.length - 1].from + spans[spans.length - 1].durationInFrames; f++) {
		const p = placementAt(sb, staged, planned, f, true) as FurniturePlacement;
		assert.notEqual(p.mode, 'lowerThird', `frame ${f}: lower third with captions on`);
		assert.equal(p.headline, null);
	}
	const s02 = placementAt(sb, staged, planned, spans[1].from, true) as FurniturePlacement;
	assert.deepEqual(s02.tagRow, SLOTS['opsroom/anchor'].tagRowCaptioned);
	assert.equal(developingSite(s02), 'tagRow');
});

test('§8.3: the plate wipes in from local frame 4 where the headline opens its segment; a continuing headline is static', () => {
	// s07 becomes a second consecutive headline scene of story B (after a backdrop wipe)
	const two = {...sb, scenes: sb.scenes.map((s) => (s.id === 's07' ? {...s, segment: 'headline'} : s))} as ShowStoryboard;
	const spans = episodeSpans(two, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	staged.scenes[5] = {...staged.scenes[5], wipeFrom: 'neutral'};
	const s06 = placementAt(two, staged, planned, spans[5].from, false) as FurniturePlacement;
	assert.equal(s06.plateEnterAt, 4); // a backdrop wipe does not delay it
	const s07 = placementAt(two, staged, planned, spans[6].from, false) as FurniturePlacement;
	assert.equal(s07.mode, 'lowerThird');
	assert.equal(s07.headline?.text, 'What the rule changes'); // its own title and source
	assert.deepEqual(s07.headline?.publishers, ['Example Court Desk']);
	assert.equal(s07.plateEnterAt, null);
});

test('vertical Short: DEVELOPING at the header row right, the segment tag gives way to the topic tag', () => {
	const spans = shortSpans(sb, tl, 'short1', FPS);
	const {staged, planned} = stagedFor(spans, true);
	sweep(spans, staged, planned, false);
	const s02 = placementAt(sb, staged, planned, 0, false) as FurniturePlacement;
	assert.equal(s02.mode, 'tagRow'); // vertical headline with rekt: the title is in the card
	assert.equal(developingSite(s02), 'right');
	assert.equal(s02.segmentTag, null);
	const s06 = placementAt(sb, staged, planned, spans[3].from, false) as FurniturePlacement;
	assert.equal(s06.mode, 'lowerThird'); // vertical headline without rekt
	assert.equal(tagSite(s06), 'tagRow'); // the vertical lower third has no tag tier
	assert.deepEqual(s06.lowerThird, V_SLOTS.lowerThird);
	// captions never collapse the vertical lower third
	assert.equal((placementAt(sb, staged, planned, spans[3].from, true) as FurniturePlacement).mode, 'lowerThird');
	// a developing vertical headline on a camera without developingRight: DEVELOPING goes to the header row, not to the
	// lower third (which has no tag tier in vertical)
	const bare = planned.map((p) => ({...p, slots: {...V_SLOTS, developingRight: null}}));
	const devStaged = {...staged, scenes: staged.scenes.map((g, i) => (i === 3 ? {...g, developing: DEV} : g))};
	const d06 = placementAt(sb, devStaged, bare, spans[3].from, false) as FurniturePlacement;
	assert.equal(d06.mode, 'lowerThird');
	assert.deepEqual(d06.tagRow, V_SLOTS.tagRow);
	assert.equal(developingSite(d06), 'tagRow');
	assert.equal(tagSite(d06), 'tagRow');
	// and without a topic tag the row still comes up for DEVELOPING alone
	const untagged = {...devStaged, scenes: devStaged.scenes.map((g, i) => (i === 3 ? {...g, tag: null} : g))};
	const u06 = placementAt(sb, untagged, bare, spans[3].from, false) as FurniturePlacement;
	assert.deepEqual(u06.tagRow, V_SLOTS.tagRow);
	assert.equal(developingSite(u06), 'tagRow');
	// a segment-tagged scene there: DEVELOPING holds the header row's left part, so the segment tag gives way to it
	const how = {...staged, scenes: staged.scenes.map((g, i) => (i === 1 ? {...g, tag: null, developing: DEV} : g))};
	const h03 = placementAt(sb, how, bare, spans[1].from + 20, false) as FurniturePlacement;
	assert.deepEqual([h03.tagRow, developingSite(h03), h03.segmentTag, h03.segmentTagSlot], [V_SLOTS.tagRow, 'tagRow', null, null]);
	// with developingRight the row is down, and the segment tag takes the header row's left part
	const h03r = placementAt(sb, how, planned, spans[1].from + 20, false) as FurniturePlacement;
	assert.deepEqual([h03r.tagRow, developingSite(h03r), h03r.segmentTag, h03r.segmentTagSlot], [null, 'right', 'How it worked', V_SLOTS.segmentTag]);
});

test('F7: the tone is the studio spec furnitureTone (round D: every news studio on dark; a planted light spec is followed)', () => {
	const spans = episodeSpans(sb, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	assert.equal((placementAt(sb, staged, planned, spans[1].from + 5, false) as FurniturePlacement).tone, 'onDark');
	// round D (owner decision 2026-11-29): the coloured newsroom is on dark too (was 'onLight')
	assert.equal((placementAt(sb, staged, planned, spans[5].from + 5, false) as FurniturePlacement).tone, 'onDark');
	const vs = {...staged, scenes: staged.scenes.map((g) => ({...g, studio: 'virtualset' as StudioId}))};
	assert.equal((placementAt(sb, vs, planned, spans[5].from + 5, false) as FurniturePlacement).tone, 'onDark');
	// planted: the tone is read from the spec, not a constant (every news studio is on dark now, so plant a light one)
	const nr = STUDIO_SPECS.newsroom;
	const was = nr.furnitureTone;
	try {
		nr.furnitureTone = 'onLight';
		assert.equal((placementAt(sb, staged, planned, spans[5].from + 5, false) as FurniturePlacement).tone, 'onLight');
	} finally {
		nr.furnitureTone = was;
	}
});

test('podcast mode, slot-less cameras and frames past the end draw no furniture', () => {
	const spans = episodeSpans(sb, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	assert.equal(placementAt(sb, {...staged, news: false}, planned, 10, false), null);
	assert.equal(placementAt(sb, staged, planned.map((p) => ({...p, slots: null})), 10, false), null);
	assert.equal(placementAt(sb, staged, planned, 100000, false), null);
});

test('F6 geometry: worst-case rows match the U0 envelopes', () => {
	const lt = SLOTS['newsroom/two'].lowerThird as NonNullable<CameraSlots['lowerThird']>;
	const rows = lowerThirdRows(lt, 2, true, 'landscape');
	assert.deepEqual(rows, [
		{x: 96, y: 718, w: 1300, h: 84},
		{x: 96, y: 802, w: 1300, h: 110},
		{x: 96, y: 912, w: 1300, h: 48},
	]);
	const env = lowerThirdEnvelope('landscape', lt);
	assert.deepEqual({y: rows[0].y, h: rows[0].h + rows[1].h}, {y: env[0].box.y, h: env[0].box.h});
	assert.deepEqual(rows[2], env[1].box);
	// one line, no DEVELOPING: shorter, still anchored at the bottom edge
	assert.deepEqual(lowerThirdRows(lt, 1, false, 'landscape').map((b) => b.h), [44, 72, 48]);
	// vertical, top edge, source right: no tag tier; the source keeps right of x 583 (§6.3 virtualset short)
	const v = lowerThirdRows({x: 54, y: 596, edge: 'top', maxW: 972, sourceAlign: 'right', sourceMaxW: 440}, 2, true, 'vertical');
	assert.deepEqual(v, [
		{x: 54, y: 596, w: 972, h: 150},
		{x: 586, y: 746, w: 440, h: 44},
	]);
	assert.deepEqual(v[1], lowerThirdEnvelope('vertical', {x: 54, y: 596, edge: 'top', maxW: 972, sourceAlign: 'right', sourceMaxW: 440})[1].box);
	const right = {x: 1824, y: 54, maxW: 900, align: 'right' as const};
	assert.deepEqual(tagRowBox(right, true, 'landscape'), tagRowEnvelope('landscape', right));
	assert.deepEqual(tagRowBox(right, false, 'landscape'), {x: 924, y: 54, w: 900, h: FURNITURE_ROWS.landscape.tag});
	assert.deepEqual(tagRowBox({x: 96, y: 922, maxW: 880, align: 'left'}, true, 'landscape'), {x: 96, y: 922, w: 880, h: 84});
	// a stacking row (TagRowSlot.stack): the tag's line plus DEVELOPING's, inside the U0 envelope
	const up = {x: 1824, y: 922, maxW: 760, align: 'right' as const, stack: 'up' as const};
	const down = {x: 1824, y: 54, maxW: 740, align: 'right' as const, stack: 'down' as const};
	assert.deepEqual(tagRowBox(up, true, 'landscape', true), {x: 1064, y: 866, w: 760, h: 140});
	assert.deepEqual(tagRowBox(down, true, 'landscape', true), {x: 1084, y: 54, w: 740, h: 140});
	assert.deepEqual(tagRowBox(up, true, 'landscape', true), tagRowEnvelope('landscape', up));
	assert.deepEqual(tagRowBox(down, true, 'landscape', true), tagRowEnvelope('landscape', down));
	assert.deepEqual(tagRowBox(up, true, 'landscape', false), {x: 1064, y: 922, w: 760, h: 84});
	// where the tag (w 360) and DEVELOPING (w 416, h 84) go: side by side, or each on its own line at the aligned edge
	assert.deepEqual(tagRowLayout(up, 'landscape', 360, {w: 416, h: 84}, false), {tag: {x: 1036, y: 922}, dev: {x: 1408, y: 922}});
	assert.deepEqual(tagRowLayout(up, 'landscape', 360, {w: 416, h: 84}, true), {tag: {x: 1464, y: 866}, dev: {x: 1408, y: 922}});
	assert.deepEqual(tagRowLayout(down, 'landscape', 360, {w: 416, h: 84}, true), {tag: {x: 1464, y: 54}, dev: {x: 1408, y: 110}});
	assert.deepEqual(tagRowLayout({x: 96, y: 922, maxW: 780, align: 'left', stack: 'up'}, 'landscape', 360, {w: 416, h: 84}, true), {tag: {x: 96, y: 866}, dev: {x: 96, y: 922}});
	// a row without `stack` never stacks; a lone DEVELOPING sits at the aligned edge
	assert.deepEqual(tagRowLayout(right, 'landscape', 360, {w: 416, h: 84}, true), {tag: {x: 1036, y: 54}, dev: {x: 1408, y: 54}});
	assert.deepEqual(tagRowLayout(right, 'landscape', null, {w: 416, h: 84}, false), {tag: null, dev: {x: 1408, y: 54}});
	// the tallest landscape lower third is §6.3's 242 px
	assert.equal(rows.reduce((s, b) => s + b.h, 0), 242);
});

test('planted defects fail with exact messages', () => {
	const spans = episodeSpans(sb, tl, FPS);
	const {staged, planned} = stagedFor(spans, false);
	// a headline scene that cites no source never gets a lower third
	const unsourced = {...sb, scenes: sb.scenes.map((s) => (s.id === 's06' ? {...s, narration: 'No tag here.'} : s))} as ShowStoryboard;
	assert.throws(() => placementAt(unsourced, staged, planned, spans[5].from, false), {
		message: 'furniture: headline scene s06 cites no source, so its lower third would show a headline without its source',
	});
	const untitled = {...sb, scenes: sb.scenes.map((s) => (s.id === 's06' ? {...s, onScreen: {}} : s))} as ShowStoryboard;
	assert.throws(() => placementAt(untitled, staged, planned, spans[5].from, false), {message: 'furniture: headline scene s06 has no onScreen.title for its lower third'});
	// staging not parallel to the spans
	assert.throws(() => placementAt(sb, {...staged, scenes: [...staged.scenes].reverse()}, planned, 0, false), {message: 'furniture: staging and plan are not parallel to the spans at scene s01'});
	// a developing placement with nowhere to draw DEVELOPING
	const bad: FurniturePlacement = {...(placementAt(sb, staged, planned, 0, false) as FurniturePlacement), tagRow: null};
	assert.throws(() => developingSite(bad), {message: 'furniture: scene s01 is developing but has no place for DEVELOPING'});
	const tagged: FurniturePlacement = {...(placementAt(sb, staged, planned, spans[2].from + 20, false) as FurniturePlacement), tagRow: null};
	assert.throws(() => tagSite(tagged), {message: 'furniture: scene s03 has a topic tag but no place for it'});
});
