/**
 * Round C3 (pacing, Scam of the Week, small art fixes): each test pins one change and fails on the code before it
 * (made-up names only).
 *  - the Scam of the Week is a hosted beat in news landscape (its own studio, a Zoo single, its rows on their cue
 *    words); a Short keeps the full card and podcast mode its full-frame slide;
 *  - pacing: sentences from the timeline, camera cutaways at sentence boundaries inside a long static stretch (never in
 *    a sentence that names the card, never at an entrance), Badger reaction shots of at least 2 s, the establishing
 *    camera after a studio change onto a staged single, and the pacing.hold and beat.short warnings;
 *  - a landscape cutaway keeps the lower third; no wipe bar after a camera cut;
 *  - desk cards sized to their lines; news reveals that never clip a glyph; the virtual set's skyline inside the frame.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {TimelineWord} from '../../episode/types.ts';
import type {ShowStoryboard} from '../types.ts';
import {spansFrames} from '../timing.ts';
import {deskCardRows, planShow, wipeBarShown} from '../perf/plan.ts';
import {sceneReveals} from '../perf/reveals.ts';
import {stageShow} from '../studio/resolve.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {boundariesOf, establishUntil, holdIssues, HOLD_MAX, landRuns, sentencesOf, type LandRunInput, type Sentence} from '../studio/pacing.ts';
import {markShown, placementAt} from '../furniture/rules.ts';
import {validateShowStoryboard} from '../validate.ts';
import {revealStyle} from '../graphics/reveal.ts';
import {WALLS} from '../studios/virtualset/walls.ts';
import {EDGE_INSET, placeCity, placeCluster} from '../studios/virtualset/backdrops/neutralCity.ts';
import {board, scene} from './fixtures/newsBoards.ts';
import {fixture, mock, roundC} from './helpers.ts';

const demo = () => fixture('news-studios-demo');
const planOf = (sb: ShowStoryboard, format: 'landscape' | 'vertical', shortId: string | null) => {
	const tl = mock(sb);
	const staged = stageShow(sb, tl, format, shortId, 30);
	return {staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'c3', staged})};
};
const idx = (staged: {spans: Array<{id: string}>}, id: string) => staged.spans.findIndex((s) => s.id === id);

// --- the hosted Scam of the Week -----------------------------------------------------------------------------------

const scamBoard = (): ShowStoryboard =>
	board([scene('s01', 'coldOpen'), scene('h', 'headline'), scene('sc', 'scamOfTheWeek', {
			narration: 'Scam of the week, also made up: fake refund desks. Example Wire warns that a message offers a refund [src:a]. The tell: a refund you never asked for. The fix: contact the service yourself.',
			onScreen: {title: 'Fake refund desks', how: 'A message offers a refund.', tell: 'A refund you never asked for.', fix: 'Contact the service yourself.', cues: ['message', 'tell', 'fix']},
		}), scene('b', 'beat')], {
		format: 'weekly-roundup',
		incidentIds: ['inc-a', 'inc-s'],
		stories: [{incidentId: 'inc-a', sceneIds: ['h']}, {incidentId: 'inc-s', sceneIds: ['sc']}],
		categories: {'inc-a': 'company', 'inc-s': 'scam'},
	});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C3: the landscape Scam of the Week is a hosted beat on a Zoo single in its own studio, opened on the establishing camera', () => roundC(() => {
	const {staged, plan} = planOf(scamBoard(), 'landscape', null);
	const k = idx(staged, 'sc');
	const p = plan.scenes[k];
	// was: full frame (cam.full true), kept in the newsroom with no studio change
	assert.deepEqual([p.staging.studio, p.staging.studioChange, p.staging.intent, p.cam.id, p.cam.full, p.cam.cast.join()], ['opsroom', true, 'zooR', 'anchor', false, 'zoo']);
	// the card beside Zoo on the board side, ending beside the right-hand tag-row home (x 932)
	assert.deepEqual(STUDIO_SPECS.opsroom.boxes('landscape', 'scamOfTheWeek', p.cam).card, {x: 96, y: 138, w: 836, h: 702});
	// the studio change onto the single opens on the ops desk's wide two-shot, cut CUT_GAP or more before the card
	assert.ok(p.runs, 'the scene has camera runs');
	assert.deepEqual([p.runs[0].kind, p.runs[0].cam.id, p.runs[0].card], ['open', 'wide', false]);
	assert.ok(p.runs[1].from >= 60 && p.runs[1].from <= p.reveals.card - 12, `cut at ${p.runs[1].from}, card at ${p.reveals.card}`);
	// no staging.sideFlip for it (the establishing camera opens the cut)
	assert.deepEqual(staged.issues.filter((i) => i.code === 'staging.sideFlip'), []);
	// a Short keeps C2's full card on the board; podcast mode its full-frame slide
	const v = planOf({...scamBoard(), shorts: [{id: 'sh', title: 'S', sceneIds: ['sc']}]}, 'vertical', 'sh');
	assert.equal(v.plan.scenes[0].cam.id, 'board');
	const pod = planOf({...scamBoard(), news: {...scamBoard().news, categories: undefined}}, 'landscape', null);
	assert.equal(pod.plan.scenes[idx(pod.staged, 'sc')].cam.full, true);
}));

test('C3: the scam rows land on their cue words (onScreen.cues); without cues they are spread as before', () => {
	const words: TimelineWord[] = ['Scam', 'of', 'the', 'week.', 'A', 'message', 'offers', 'a', 'refund.', 'The', 'tell:', 'never', 'asked.', 'The', 'fix:', 'ignore', 'it.'].map((text, i) => ({text, startMs: i * 500, endMs: i * 500 + 400}));
	const sc = scene('sc', 'scamOfTheWeek', {onScreen: {title: 'T', how: 'h', tell: 't', fix: 'f', cues: ['message', 'tell', 'fix']}});
	// "message" at 2500 ms, "tell" at 5000 ms, "fix" at 7000 ms -> frames 75, 150, 210, each landing 3 frames before
	// its word (the cue matcher's lead, as the explainer's nodes)
	// (round C4: in news mode only; podcast mode ignores the cues as before C3, studio-c4.test.ts)
	assert.deepEqual(sceneReveals(sc, 'scamOfTheWeek', words, 8500, 30, 'en', true).items, [72, 147, 207]);
	const plain = scene('sc', 'scamOfTheWeek', {onScreen: {title: 'T', how: 'h', tell: 't', fix: 'f'}});
	assert.notDeepEqual(sceneReveals(plain, 'scamOfTheWeek', words, 8500, 30, 'en').items, [72, 147, 207]);
	// the hosted card enters with its first row (plan newsReveals + firstItemWithCard)
	const {staged, plan} = planOf(scamBoard(), 'landscape', null);
	const r = plan.scenes[idx(staged, 'sc')].reveals;
	assert.equal(r.items[0], r.card);
});

// --- pacing ----------------------------------------------------------------------------------------------------------

/** Sentences of 95 frames with a 10-frame pause, boundaries at 100, 200, ... */
const sentences = (n: number, text = (i: number) => `Line ${i}.`): Sentence[] => Array.from({length: n}, (_, i) => ({from: i * 100 + 5, to: i * 100 + 95, text: text(i)}));
const input = (o: Partial<LandRunInput> = {}): LandRunInput => {
	const spec = STUDIO_SPECS.newsroom;
	return {
		dur: 600,
		seg: 'desk',
		topic: 'neutral',
		own: spec.camera('landscape', 'wide', {seg: 'desk', topic: 'neutral', hasCard: false}),
		spec,
		events: [0],
		entrances: [],
		card: null,
		sentences: sentences(6),
		beats: [],
		opening: null,
		establish: false,
		...o,
	};
};
const shape = (runs: ReturnType<typeof landRuns>) => runs.map((r) => `${r.from}:${r.cam.id}${r.card ? '' : '-'}`);

test('C3 pacing: sentences and their boundaries come from the timeline words; a boundary next to a sentence naming the card is marked', () => {
	const words: TimelineWord[] = [
		{text: 'This', startMs: 0, endMs: 300},
		{text: 'is', startMs: 330, endMs: 500},
		{text: 'one.', startMs: 530, endMs: 900},
		{text: 'The', startMs: 1500, endMs: 1700},
		{text: 'meter', startMs: 1730, endMs: 2000},
		{text: 'shows', startMs: 2030, endMs: 2300},
		{text: 'it.', startMs: 2330, endMs: 2600},
		{text: 'Done!', startMs: 3200, endMs: 3600},
	];
	const s = sentencesOf(words, 30);
	assert.deepEqual(s.map((x) => [x.from, x.to, x.text]), [[0, 27, 'This is one.'], [45, 78, 'The meter shows it.'], [96, 108, 'Done!']]);
	assert.deepEqual(boundariesOf(s), [{at: 36, namesCard: true}, {at: 87, namesCard: true}]);
});

test('C3 pacing: a 20 s static two-shot gets cutaways to the Zoo single at sentence boundaries, none held over 8 s', () => {
	const runs = landRuns(input());
	// boundaries at 100..500: the first cut nearest 6 s in (200), back at the next boundary (300); then 500, to the end
	assert.deepEqual(shape(runs), ['0:two', '200:zoo-', '300:two', '500:zoo-']);
	for (let i = 0; i < runs.length; i++) assert.ok((runs[i + 1]?.from ?? 600) - runs[i].from <= HOLD_MAX);
	// the old plan: one run, the whole scene
	assert.deepEqual(holdIssues('s', 600, runs, [0], 30), []);
});

test('C3 pacing: never inside a sentence that names the card, never at an entrance', () => {
	const named = landRuns(input({sentences: sentences(6, (i) => (i === 1 ? 'The meter shows both.' : `Line ${i}.`))}));
	// the boundaries around sentence 1 (100 and 200) are never cut points
	assert.ok(named.every((r) => r.from !== 100 && r.from !== 200), shape(named).join(' '));
	// an entrance at 190: no cut from 178 to 212
	const entering = landRuns(input({entrances: [190], events: [0, 190]}));
	assert.ok(entering.every((r) => r.from === 0 || r.from <= 178 || r.from >= 212), shape(entering).join(' '));
});

test('C3 pacing: a Badger reaction in a static stretch is shown on his close-up for at least 2 s', () => {
	const runs = landRuns(input({beats: [{at: 200, hold: 30}]}));
	const b = runs.find((r) => r.cam.cast.join() === 'badger');
	assert.ok(b, shape(runs).join(' '));
	const next = runs[runs.indexOf(b) + 1];
	assert.deepEqual([b.from, next.from], [194, 254]);
});

test('C3 pacing: a studio change onto a staged single opens on the establishing camera at a sentence boundary', () => {
	const spec = STUDIO_SPECS.newsroom;
	const own = spec.camera('landscape', 'zooR', {seg: 'desk', topic: 'neutral', hasCard: true});
	const runs = landRuns(input({own, establish: true, card: 150, events: [0, 150], entrances: [150], sentences: [{from: 0, to: 60, text: 'One.'}, {from: 80, to: 200, text: 'Two.'}]}));
	assert.deepEqual(shape(runs), ['0:two-', '70:zoo']);
	// no room before the card: no establishing run
	assert.equal(establishUntil({dur: 300, card: 50, sentences: []}), null);
});

test('C3 pacing: pacing.hold warns, with its message, when a camera still holds over 8.5 s with nothing changing', () => {
	const cam = STUDIO_SPECS.newsroom.camera('landscape', 'wide', {seg: 'desk', topic: 'neutral', hasCard: false});
	const one = [{from: 0, cam, slots: null, card: true, kind: 'scene' as const}];
	assert.deepEqual(holdIssues('s02b', 300, one, [0], 30), [
		{level: 'warning', code: 'pacing.hold', where: 's02b', msg: 'the two camera holds 10.0 s with nothing changing on screen (about 8 s at most): give the scene a sentence break, a card or a shorter line'},
	]);
	assert.deepEqual(holdIssues('s02b', 255, one, [0], 30), [], '8.5 s is "about 8 s"');
	assert.deepEqual(holdIssues('s02b', 300, one, [0, 150], 30), [], 'a card or a bullet at 5 s');
});

test('C3: a Badger beat under 2 s raises beat.short', () => {
	const sb = demo();
	const v = (x: ShowStoryboard) => validateShowStoryboard(x, {channel: '_dev', slug: 'news-studios-demo', lang: 'en', short: false}).filter((i) => i.code === 'beat.short');
	assert.deepEqual(v(sb), []);
	const short = demo();
	const s15 = short.scenes.find((s) => s.id === 's15')!;
	s15.minDurationSec = 1.2;
	const k = short.scenes.indexOf(s15);
	assert.deepEqual(v(short).map((i) => `${i.level} ${i.where}: ${i.msg}`), [`warning scenes[${k}] s15: Badger's beat is 1.2 s; a reaction shot needs at least 2 s on screen (set minDurationSec)`]);
});

test('C3: a landscape cutaway keeps the headline plate; the cutaway hides the card', () => {
	const long = 'FixtureChain moved its desk. It says the move is done [src:a]. Users can reach it as before. The old address now forwards. More details come next week. That is the company news.';
	const sb = board([scene('s01', 'coldOpen'), scene('h', 'headline', {narration: long, onScreen: {title: 'FixtureChain moves its support desk'}})], {format: 'weekly-roundup', incidentIds: ['inc-c'], stories: [{incidentId: 'inc-c', sceneIds: ['h']}], categories: {'inc-c': 'company'}});
	const {staged, plan} = planOf(sb, 'landscape', null);
	const k = idx(staged, 'h');
	const runs = plan.scenes[k].runs;
	assert.ok(runs && runs.length > 1, `a ${staged.spans[k].durationInFrames}-frame headline single cuts away`);
	const cut = runs[1];
	assert.deepEqual([cut.kind, cut.card, cut.cam.id], ['cutaway', false, 'two']);
	const p = placementAt(sb, staged, plan.scenes, staged.spans[k].from + cut.from + 5, false);
	assert.equal(p?.mode, 'lowerThird');
	assert.equal(p?.headline?.text, 'FixtureChain moves its support desk');
	assert.deepEqual(plan.issues.filter((i) => i.code === 'pacing.hold'), []);
});

test('C3: no wipe bar after a camera cut; the bar still crosses where the camera holds', () => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	// s14 opens on Zoo's single after Badger's close-up (s06): the cut changes the picture (was: a bar over it)
	assert.deepEqual([plan.scenes[idx(staged, 's14')].staging.wipeFrom, wipeBarShown(plan, idx(staged, 's14'), true)], ['hack', false]);
	// s09 followed Zoo's single from s08 and the bar crossed it; round C4: s09 opens on the two-shot, so the picture
	// change is a camera cut and no bar crosses (was true)
	assert.equal(wipeBarShown(plan, idx(staged, 's09'), true), false);
	// the courts Short's sign-off follows the board, a different camera: no bar (C2 art check, f424-433)
	const v = planOf(sb, 'vertical', 'short-courts');
	assert.equal(wipeBarShown(v.plan, idx(v.staged, 's21'), true), false);
});

// --- desk cards, reveals, skyline ------------------------------------------------------------------------------------

test('C3: a desk card is sized to its own lines (at least 2), counting the lines it keeps', () => {
	const sb = demo();
	const {staged} = planOf(sb, 'landscape', null);
	const rows = (id: string) => deskCardRows(sb, staged.spans, idx(staged, id), 'landscape');
	// round C4: s17 is sized for the 4 rows s18 ends with (was 2), so the card never grows on the cut
	assert.deepEqual([rows('s08'), rows('s17'), rows('s18'), rows('s02')], [3, 4, 4, 6]);
});

test('C3: a news reveal never clips a glyph (it rises whole); podcast mode still wipes it on', () => {
	assert.deepEqual(revealStyle(0.5, true), {transform: 'translateY(7px)'});
	assert.deepEqual(revealStyle(0.5, false), {clipPath: 'inset(0 50% 0 0)'});
	assert.deepEqual([revealStyle(1, true), revealStyle(1, false)], [{}, {}]);
});

test('C3: the virtual set skyline: every tower whole inside the frame, at least 3 per cluster, both side panels in the wide', () => {
	for (const [id, wall] of Object.entries(WALLS)) {
		wall.zones.forEach((z, i) => {
			const c = placeCluster(wall, z, i % 2 === 0 ? 'a' : 'b');
			assert.ok(c.length >= 3, `${id} zone ${i}: ${c.length} towers`);
		});
		for (const t of placeCity(wall)) assert.ok(t.x >= 0 && t.x + t.w <= wall.W, `${id}: tower ${Math.round(t.x)}-${Math.round(t.x + t.w)} leaves the frame`);
	}
	// the wide's clusters start EDGE_INSET inside each frame edge (were cut by it: from x -39 and to x 1959)
	const wide = placeCity(WALLS.wide);
	assert.equal(Math.round(Math.min(...wide.map((t) => t.x))), EDGE_INSET);
	assert.equal(Math.round(Math.max(...wide.map((t) => t.x + t.w))), WALLS.wide.W - EDGE_INSET);
});

test('C3: a headline keeps its plate on every frame of its scene, through every camera run (T9 F3)', () => {
	const sb = demo();
	let runsSeen = 0;
	for (const [format, shortId] of [['landscape', null], ...(sb.shorts ?? []).map((s) => ['vertical', s.id])] as Array<['landscape' | 'vertical', string | null]>) {
		const {staged, plan} = planOf(sb, format, shortId);
		staged.spans.forEach((span, k) => {
			const sc = sb.scenes[span.index];
			if (span.segment !== 'headline' || (format === 'vertical' && sc.rekt)) return;
			runsSeen += (plan.scenes[k].runs?.length ?? 1) - 1;
			for (let local = 5; local < span.durationInFrames; local++) {
				const p = placementAt(sb, staged, plan.scenes, span.from + local, false);
				assert.equal(p?.mode, 'lowerThird', `${shortId ?? 'episode'} ${span.id} local ${local}`);
			}
		});
	}
	assert.ok(runsSeen > 0, 'some headline scene changes camera');
	// a Badger close-up has no lower-third slot of its own: the plate keeps the scene's camera's slot
	const ops = STUDIO_SPECS.opsroom;
	assert.equal(ops.slots('landscape', ops.camera('landscape', 'badgerC', {seg: 'headline', topic: 'hack', hasCard: false}))?.lowerThird, null);
});

// round D (owner decision 2026-11-29): defaults land in the newsroom only; this rule still holds where an override
// stages a story at the ops desk or on the virtual set, so it is proven under round C's routing (helpers.ts roundC)
test('C3 (L5): the virtual set channel mark gives way only where it is covered, so the episode shows it', () => roundC(() => {
	const sb = demo();
	const {staged, plan} = planOf(sb, 'landscape', null);
	const vs = STUDIO_SPECS.virtualset;
	assert.equal(vs.signsYield, 'overlap');
	const shown = (id: string) => {
		const k = idx(staged, id);
		const cam = plan.scenes[k].cam;
		const b = plan.scenes[k].hasCard ? vs.boxes('landscape', staged.spans[k].segment, cam) : null;
		const blockers = [b?.card, b?.source].filter((x): x is NonNullable<typeof x> => !!x);
		return markShown({news: true, placement: placementAt(sb, staged, plan.scenes, staged.spans[k].from, false), signs: vs.signBoxes?.('landscape', cam) ?? [], blockers, format: 'landscape'});
	};
	// s11's lower third ends at x 1396, left of the mark (from x 1404): the mark shows (was: hidden under every lower
	// third, so the episode never showed it); round C4: s12's explainer card ends above it, so it shows there too (was false)
	assert.deepEqual([shown('s11'), shown('s12')], [true, true]);
	assert.equal(markShown({news: false, placement: null, signs: [{x: 1404, y: 900, w: 420, h: 56}], blockers: [], format: 'landscape'}), false, 'podcast mode');
}));
