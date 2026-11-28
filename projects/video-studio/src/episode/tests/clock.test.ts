/**
 * Tests for the two 2026-11-28 additions (pure modules; no browser):
 *  - the corner clock: the validator's rules, the countdown arithmetic (exact, computed from the frame), where the tile
 *    sits in every template of both formats, and that its digits and label fit;
 *  - authored fictional chart data: the 'fiction' source kind (marked illustrative, a fictional ticker, every candle rule,
 *    no seed to reproduce), the seven series under public/charts/savings-in-the-mattress, how a chart scene reveals them
 *    (stepped across the narration, or locked to the scene's countdown), and that every frame lays out in both formats.
 * Run with the other engine tests: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/episode/tests/run.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Storyboard, StoryboardScene, TimelineScene} from '../types.ts';
import {assertChartData, fictionIssues, intervalLabel, type ChartData} from '../../charts/chartData.ts';
import {layoutChart} from '../../charts/chartLayout.ts';
import {direction} from '../../charts/ohlc.ts';
import {CHART_DARK} from '../../charts/tokens.ts';
import {revealAt} from '../../charts/chartGeometry.ts';
import {candlesOpenAt, clockIssues, clockView, countdownAt, countdownSeconds, dayLabel, formatCountdown, spanAt} from '../clock.ts';
import {chartContinues, chartDataFor, chartStateAt, checkChartPlan, clockRevealState, planChart, revealPlanOf} from '../chart/plan.ts';
import {mockTimeline} from '../dev/mockTimeline.ts';
import {validateStoryboard, validateTimeline} from '../validate.ts';
import {episodeSpans, shortSpans} from '../timing.ts';
import {msToFrame} from '../motion.ts';
import {directScene, sceneCast} from '../scenes/direction.ts';
import {sourcesCardBox, sourcesFitWidth, sourcesSafeSpan} from '../scenes/sources.ts';
import {sceneFaces} from '../layout/faces.ts';
import {CLOCK, CLOCK_CELL, CLOCK_SLOT, clockBox, clockDigits, clockTileHeight, FICTION_CARD, FRAME, LAYOUTS, SAFE, SHORTS_BUTTONS, type Box, type Format, type TextSpec} from '../layout/specs.ts';
import {fitText} from '../text/fit.ts';
import {latinFontFile, loadTable, measureFromFont} from './fontMetrics.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDIO = join(HERE, '..', '..', '..');
const FIX = join(HERE, '..', 'dev', 'fixtures');
const CHARTS = join(STUDIO, 'public', 'charts', 'savings-in-the-mattress');
const FORMATS: Format[] = ['landscape', 'vertical'];
const TYPES = ['hook', 'talk', 'chart', 'steps', 'quote', 'cta'] as const;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const load = (slug: string): Storyboard => JSON.parse(readFileSync(join(FIX, slug, 'storyboard.json'), 'utf8')) as Storyboard;
const chartFile = (name: string): ChartData => JSON.parse(readFileSync(join(CHARTS, `${name}.json`), 'utf8')) as ChartData;
const errors = (issues: Array<{level: string; where: string; msg: string}>) => issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.msg}`);
const overlap = (a: Box, b: Box, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
const ctx = (sb: Storyboard) => ({channel: sb.channel, slug: sb.slug, lang: sb.lang, short: false});

// ---------- the validator ----------
test('clock: the fixture with a clock on every template validates, in both formats', () => {
	const sb = load('clock-demo');
	assert.deepEqual(errors(validateStoryboard(sb, ctx(sb))), []);
	assert.deepEqual(errors(validateStoryboard(sb, {...ctx(sb), short: true, shortId: 'clock'})), []);
	const tl = mockTimeline(sb);
	assert.deepEqual(errors(validateTimeline(tl, sb, 30, {short: false})), []);
	assert.ok(sb.scenes.filter((s) => s.clock).length >= 9);
});

test('clock: the validator rejects what it must (day, countdown range and direction, the end screen, paused, stray keys)', () => {
	const base = load('clock-demo');
	const bad = (edit: (sb: Storyboard) => void, re: RegExp) => {
		const sb = clone(base);
		edit(sb);
		const errs = errors(validateStoryboard(sb, ctx(sb)));
		assert.ok(errs.some((x) => re.test(x)), `expected ${re} in: ${errs.join(' | ') || '(no errors)'}`);
	};
	const setClock = (v: unknown) => (sb: Storyboard) => void ((sb.scenes[1] as unknown as {clock: unknown}).clock = v);
	bad(setClock({day: 0}), /clock\.day must be a positive whole number/);
	bad(setClock({day: 2.5}), /clock\.day must be a positive whole number/);
	bad(setClock({day: '9'}), /clock\.day must be a positive whole number/);
	bad(setClock({countdown: {from: 3601, to: 0}}), /between 0 and 3600/);
	bad(setClock({countdown: {from: 10, to: -1}}), /between 0 and 3600/);
	bad(setClock({countdown: {from: 10}}), /between 0 and 3600/);
	bad(setClock({countdown: {from: 46, to: 60}}), /counts down: from \(46\) must be at least to \(60\)/);
	bad(setClock({countdown: [60, 46]}), /clock\.countdown must be an object/);
	bad(setClock({}), /clock needs day, countdown or both/);
	bad(setClock({day: 9, paused: true}), /clock\.paused marks a countdown/);
	bad(setClock({day: 9, paused: 'yes'}), /clock\.paused must be true or false/);
	bad(setClock({day: 9, hour: 21}), /clock\.hour is not a clock field/);
	bad(setClock({countdown: {from: 60, to: 46, step: 1}}), /clock\.countdown\.step is not a countdown field/);
	bad(setClock('DAY 9'), /clock must be an object/);
	bad((sb) => void (sb.scenes[sb.scenes.length - 1].clock = {day: 51}), /the end screen shows no clock/);
	// the edges that are allowed: 0, 3600, equal values (a frozen display), fractions of a second
	for (const ok of [{countdown: {from: 0, to: 0}}, {countdown: {from: 3600, to: 0}}, {day: 1}, {day: 50, countdown: {from: 55, to: 55}, paused: true}, {countdown: {from: 12.5, to: 2.5}}]) {
		const sb = clone(base);
		sb.scenes[1].clock = ok;
		assert.deepEqual(errors(validateStoryboard(sb, ctx(sb))), [], JSON.stringify(ok));
	}
	assert.deepEqual(clockIssues({day: 9}, false), []);
	assert.equal(clockIssues({day: 9}, true).length, 1);
});

test('clock: the day label is a UI string: English has a default, a dub must bring its own with {n}', () => {
	const en = load('clock-demo');
	assert.equal(dayLabel(en, 9), 'DAY 9');
	const es = clone(en);
	es.lang = 'es';
	es.ui = {fictionDisclaimer: 'Historia ficticia', sources: 'Fuente', illustrative: 'Ilustrativo', subscribe: 'Suscribirse', watchNext: 'Mira', subscribeSlot: 'Suscribirse'};
	assert.equal(dayLabel(es, 9), null);
	assert.ok(errors(validateStoryboard(es, {...ctx(es), lang: 'es'})).some((x) => /"day" is required in a es storyboard whose clock shows a day/.test(x)));
	es.ui = {...es.ui, day: 'DÍA {n}'};
	assert.equal(dayLabel(es, 50), 'DÍA 50');
	assert.ok(!errors(validateStoryboard(es, {...ctx(es), lang: 'es'})).some((x) => /"day"/.test(x)));
	es.ui = {...es.ui, day: 'DÍA'};
	assert.ok(errors(validateStoryboard(es, {...ctx(es), lang: 'es'})).some((x) => /"day" must be a label with \{n\}/.test(x)));
	// a storyboard whose clocks show only countdowns needs no day label
	const only = clone(es);
	delete only.ui?.day;
	for (const sc of only.scenes) if (sc.clock) sc.clock = sc.clock.countdown ? {countdown: sc.clock.countdown} : undefined;
	assert.ok(!errors(validateStoryboard(only, {...ctx(only), lang: 'es'})).some((x) => /"day"/.test(x)));
});

test('chart.dataFile must be a .json path under public/', () => {
	const base = load('clock-demo');
	for (const p of ['../secrets.json', '/etc/passwd', 'charts/x.csv', 'https://example.com/a.json', 'charts/../../a.json']) {
		const sb = clone(base);
		(sb.scenes[2].chart as {dataFile: string}).dataFile = p;
		assert.ok(errors(validateStoryboard(sb, ctx(sb))).some((x) => /chart\.dataFile must be a \.json path/.test(x)), p);
	}
});

// ---------- the countdown arithmetic ----------
test('countdown: m:ss is the time left rounded up, computed from the frame: 1:00 holds a second, each reading holds 30 frames', () => {
	const c = {from: 60, to: 46};
	const F = 14 * 30;
	const show = (f: number) => formatCountdown(countdownSeconds(c, f, F));
	assert.equal(show(0), '1:00');
	assert.equal(show(29), '1:00');
	assert.equal(show(30), '0:59');
	assert.equal(show(149), '0:56');
	assert.equal(show(150), '0:55', 'the reading turns to 0:55 exactly 5 s in');
	assert.equal(show(F - 1), '0:47');
	assert.equal(show(F), '0:46', 'past the last frame (a scene still drawn under a transition) it reads `to`');
	assert.equal(show(F + 40), '0:46');
	assert.equal(show(-5), '1:00', 'held on its first frame before it starts');
	assert.equal(countdownAt(c, 150, F), 55);
	assert.equal(formatCountdown(3600), '60:00');
	assert.equal(formatCountdown(600), '10:00');
	assert.equal(formatCountdown(9), '0:09');
	assert.equal(formatCountdown(0), '0:00');
});

test('countdown: five scenes of 14, 13, 9, 19 and 5 s make one unbroken minute, exact on every one of 1,800 frames', () => {
	const scenes = [
		{from: 60, to: 46},
		{from: 46, to: 33},
		{from: 33, to: 24},
		{from: 24, to: 5},
		{from: 5, to: 0},
	];
	let g = 0;
	const seen: number[] = [];
	for (const c of scenes) {
		const F = (c.from - c.to) * 30;
		for (let f = 0; f < F; f++, g++) {
			const s = countdownSeconds(c, f, F);
			assert.equal(s, 60 - Math.floor(g / 30), `frame ${g}`);
			seen.push(s);
		}
	}
	assert.equal(g, 1800);
	for (let s = 60; s >= 1; s--) assert.equal(seen.filter((x) => x === s).length, 30, `0:${s} is shown for exactly 30 frames`);
	assert.ok(!seen.includes(0), '0:00 belongs to the frame after the minute');
	assert.equal(countdownSeconds({from: 0, to: 0}, 0, 90), 0);
	assert.equal(clockView({lang: 'en'}, {clock: {countdown: {from: 0, to: 0}}}, 17, 90)?.time, '0:00');
});

test('countdown: a frozen display, a countdown slower than real time, fractions, and the view of a scene', () => {
	for (let f = 0; f < 300; f += 7) assert.equal(countdownSeconds({from: 55, to: 55}, f, 300), 55);
	// 60 -> 55 over 12 s: it never rises, starts on 1:00 and has not reached 0:55 on the last frame
	let prev = Infinity;
	for (let f = 0; f < 360; f++) {
		const s = countdownSeconds({from: 60, to: 55}, f, 360);
		assert.ok(s <= prev && s >= 56 && s <= 60);
		prev = s;
	}
	assert.equal(countdownSeconds({from: 60, to: 55}, 0, 360), 60);
	assert.equal(countdownSeconds({from: 12.5, to: 2.5}, 0, 300), 13);
	assert.equal(countdownSeconds({from: 12.5, to: 2.5}, 15, 300), 12);
	// binary rounding never shows a second too many: thirds of a second over 7 frames
	for (let f = 0; f <= 7; f++) assert.equal(countdownSeconds({from: 7, to: 0}, f * 3, 21), 7 - f);
	const sb = {lang: 'en' as const};
	assert.deepEqual(clockView(sb, {clock: {day: 50, countdown: {from: 60, to: 55}}}, 0, 150), {day: 'DAY 50', time: '1:00', paused: false});
	assert.deepEqual(clockView(sb, {clock: {day: 50, countdown: {from: 55, to: 55}, paused: true}}, 99, 150), {day: 'DAY 50', time: '0:55', paused: true});
	assert.deepEqual(clockView(sb, {clock: {day: 9}}, 3, 150), {day: 'DAY 9', time: null, paused: false});
	assert.equal(clockView(sb, {}, 3, 150), null, 'a scene without the field shows no clock');
});

test('clock overlay: it shows the scene whose audio plays, and nothing before the first or after the last scene', () => {
	const spans = [
		{from: 0, durationInFrames: 100},
		{from: 100, durationInFrames: 50},
		{from: 150, durationInFrames: 30},
	];
	assert.equal(spanAt(spans, -1), null);
	assert.equal(spanAt(spans, 0)?.k, 0);
	assert.equal(spanAt(spans, 99)?.k, 0);
	assert.equal(spanAt(spans, 100)?.k, 1);
	assert.equal(spanAt(spans, 179)?.k, 2);
	assert.equal(spanAt(spans, 180), null);
	// real spans, episode and Short: every frame of the fixture maps to the scene that owns it
	const sb = load('clock-demo');
	const tl = mockTimeline(sb);
	for (const sp of [episodeSpans(sb, tl, 30), shortSpans(sb, tl, 'clock', 30), shortSpans(sb, tl, 'charts', 30)]) {
		for (const s of sp) {
			assert.equal(spanAt(sp, s.from)?.span.id, s.id);
			assert.equal(spanAt(sp, s.from + s.durationInFrames - 1)?.span.id, s.id);
		}
	}
});

// ---------- where the tile sits ----------
/** Text and panel boxes of a template that a clock tile must not touch (the columns at their full extent). */
const contentBoxes = (type: (typeof TYPES)[number], format: Format): Array<{what: string; box: Box}> => {
	const col = (x: number, w: number, c: {top: number; bottom: number}): Box => ({x, y: c.top, w, h: c.bottom - c.top});
	const out: Array<{what: string; box: Box}> = [];
	const srcBox = (s: TextSpec) => ({x: s.box.x, y: s.box.y - 6, w: s.box.w, h: s.box.h + 12}); // the card: 6 px above and below the line
	switch (type) {
		case 'hook': {
			const L = LAYOUTS.hook[format];
			out.push({what: 'title column', box: col(L.title.box.x, L.title.box.w, L.column)}, {what: 'sources', box: srcBox(L.sources)});
			break;
		}
		case 'talk': {
			const L = LAYOUTS.talk[format];
			out.push({what: 'text column', box: col(L.list.x, L.list.w, L.column)}, {what: 'sources', box: srcBox(L.sources)});
			break;
		}
		case 'chart': {
			const L = LAYOUTS.chart[format];
			out.push({what: 'chart panel', box: L.chart}, {what: 'chip', box: L.chip.box}, {what: 'sources', box: srcBox(L.sources)});
			break;
		}
		case 'steps': {
			const L = LAYOUTS.steps[format];
			out.push({what: 'list column', box: col(L.list.x, L.list.w, L.column)}, {what: 'sources', box: srcBox(L.sources)});
			break;
		}
		case 'quote': {
			const L = LAYOUTS.quote[format];
			out.push({what: 'quote card', box: col(L.card.x, L.card.w, L.column)});
			break;
		}
		case 'cta': {
			const L = LAYOUTS.cta[format];
			out.push({what: 'card', box: col(L.title.box.x - L.pad, L.title.box.w + 2 * L.pad, L.column)}, {what: 'sources', box: srcBox(L.sources)});
			break;
		}
	}
	return out;
};

test('clock tile: inside the safe area, below the top tenth in Shorts, clear of every face, text column, panel, chip and sources box', () => {
	for (const format of FORMATS) {
		const safe = SAFE[format];
		for (const type of TYPES) {
			const box = clockBox(format, type) as Box;
			const at = `${format} ${type} ${JSON.stringify(box)}`;
			assert.ok(box.x >= safe.left && box.x + box.w <= safe.right && box.y >= safe.top && box.y + box.h <= safe.bottom, `${at}: outside the safe area`);
			if (format === 'vertical') {
				assert.ok(box.y >= FRAME.vertical.height / 10, `${at}: inside the top tenth`);
				assert.ok(box.y + box.h <= SHORTS_BUTTONS.top, `${at}: beside the Shorts buttons`);
			}
			for (const badger of [false, true]) {
				const sc = {type, badger: {present: badger}} as StoryboardScene;
				for (const face of sceneFaces(sc, format)) assert.ok(!overlap(box, face, 24), `${at}: within 24 px of a face ${JSON.stringify(face)} (badger ${badger})`);
			}
			for (const c of contentBoxes(type, format)) {
				// vertical: the sources line shares the top band and is kept left of the tile (next test)
				if (format === 'vertical' && c.what === 'sources') continue;
				assert.ok(!overlap(box, c.box, 2), `${at}: touches the ${c.what} ${JSON.stringify(c.box)}`);
			}
		}
		assert.equal(CLOCK_SLOT[format].endscreen, null);
		assert.equal(clockBox(format, 'endscreen'), null);
	}
	// landscape review badges sit above the 54 px margin; the tile starts on it
	for (const type of TYPES) assert.ok((clockBox('landscape', type) as Box).y >= 54);
});

test('clock tile: the fiction card and the sources line keep their places beside it', () => {
	// vertical: the widest fiction plate (text 760 px, 2 x 18 padding, 26 mark) ends left of the tile
	const fv = FICTION_CARD.vertical.box;
	const plateRight = fv.x + fv.w + 2 * 18 + 26;
	for (const type of TYPES) assert.ok(plateRight + 8 <= (clockBox('vertical', type) as Box).x, `vertical ${type}: the fiction card could reach the clock`);
	// landscape hook (the usual first scene): the widest fiction plate ends well left of the corner tile
	const fl = FICTION_CARD.landscape.box;
	assert.ok(fl.x + fl.w + 2 * 18 + 26 + 100 <= (clockBox('landscape', 'hook') as Box).x);
	// vertical sources line in a scene with a clock: fitted and placed left of the tile, whatever its width
	for (const type of ['hook', 'talk', 'chart', 'steps', 'cta'] as const) {
		const spec = (LAYOUTS as unknown as Record<string, Record<Format, {sources: TextSpec}>>)[type].vertical.sources;
		const span = sourcesSafeSpan('vertical', type, true);
		const tile = clockBox('vertical', type) as Box;
		assert.ok(span.right <= tile.x - 12);
		const maxText = sourcesFitWidth(spec.box, span);
		for (const w of [120, 400, 640, maxText]) {
			const card = sourcesCardBox(spec.box, spec.align, w, span);
			assert.ok(card.x >= SAFE.vertical.left && card.x + card.w <= tile.x - 12, `${type}: a ${w} px sources line reaches the clock`);
		}
		// without a clock nothing changes
		assert.deepEqual(sourcesSafeSpan('vertical', type, false), {left: SAFE.vertical.left, right: SAFE.vertical.right});
		assert.equal(sourcesFitWidth(spec.box, sourcesSafeSpan('vertical', type, false)), 940);
	}
	assert.deepEqual(sourcesSafeSpan('landscape', 'talk', true), {left: SAFE.landscape.left, right: SAFE.landscape.right});
});

test('clock tile: tabular digits: every digit fits its cell, every countdown fits the tile at 24 px or more, the day label fits', () => {
	const t = loadTable(latinFontFile('heading', 900));
	const em = (ch: string) => t.advance(ch.codePointAt(0) as number) / t.unitsPerEm;
	for (const d of '0123456789') assert.ok(em(d) <= CLOCK_CELL.digit, `digit ${d} (${em(d).toFixed(3)} em) is wider than its cell`);
	assert.ok(em(':') <= CLOCK_CELL.colon);
	for (const format of FORMATS) {
		const S = CLOCK[format];
		const inner = S.w - 2 * S.padX;
		for (const s of [0, 5, 55, 59, 60, 599, 600, 3599, 3600]) {
			const text = formatCountdown(s);
			const d = clockDigits(format, text);
			assert.ok(d, `${format}: ${text} does not fit`);
			assert.ok(d.size >= 24 && d.size <= S.digits.size, `${format} ${text}: ${d.size} px`);
			assert.ok(d.width <= d.pauseX - S.pause.lead + 0.001 && d.pauseX + d.pauseW <= inner, `${format} ${text}: the digits reach the pause mark`);
			assert.ok(d.size * 1.15 <= S.digits.row, `${format}: digits taller than their row`);
		}
		// one size for every m:ss under ten minutes: the cells never move while the clock runs
		assert.equal(new Set([0, 9, 59, 60, 599].map((s) => clockDigits(format, formatCountdown(s))?.size)).size, 1);
		assert.deepEqual(clockDigits(format, '0:55')?.cells.map((c) => c.x), clockDigits(format, '1:00')?.cells.map((c) => c.x));
		// the day label: English, and short labels of the launch dubs, at the 24 px floor or above
		for (const [label, spec] of [
			['DAY 50', S.label],
			['DAY 100', S.label],
			['DÍA 50', S.label],
			['DIA 50', S.label],
			['DAY 9', S.solo],
			['DAY 50', S.solo],
		] as const) {
			const r = fitText(label, {maxWidth: spec.box.w, maxHeight: spec.box.h, maxSize: spec.maxSize, minSize: spec.minSize, maxLines: 1, lineHeight: spec.lineHeight}, measureFromFont(latinFontFile(spec.role, spec.weight)));
			assert.ok(!r.overflow && r.fontSize >= 24 && r.lines.length === 1, `${format}: "${label}" does not fit the clock (${r.fontSize} px)`);
		}
		assert.equal(clockTileHeight(format, {day: true, time: true}), S.padY * 2 + S.label.box.h + S.rowGap + S.digits.row);
		assert.ok(clockTileHeight(format, {day: true, time: false}) < clockTileHeight(format, {day: true, time: true}));
	}
});

// ---------- authored fictional chart data ----------
const FILES = ['fifty-days', 'rise', 'slide', 'peak', 'drift', 'minute', 'after'] as const;

test('fiction data: the seven series pass every candle rule, are marked illustrative, carry a fictional ticker and no seed', () => {
	const expect: Record<(typeof FILES)[number], {n: number; iv: number; label: string; first: number; last: number}> = {
		'fifty-days': {n: 50, iv: 86400, label: '1D', first: 10_800, last: 3_000_000},
		rise: {n: 35, iv: 14400, label: '4h', first: 1_982_682.75, last: 6_000_000},
		slide: {n: 49, iv: 10800, label: '3h', first: 6_000_000, last: 2_000_000},
		peak: {n: 59, iv: 14400, label: '4h', first: 2_000_000, last: 8_000_000},
		drift: {n: 58, iv: 28800, label: '8h', first: 8_000_000, last: 3_000_000},
		minute: {n: 60, iv: 1, label: '1s', first: 3_000_000, last: 34_438.78},
		after: {n: 12, iv: 60, label: '1m', first: 3_000_000, last: 240_000},
	};
	for (const name of FILES) {
		const d = chartFile(name);
		assert.doesNotThrow(() => assertChartData(d), name);
		assert.deepEqual(fictionIssues(d), []);
		assert.equal(d.source.kind, 'fiction');
		assert.ok(!('seed' in d.source), `${name}: an authored series has no seed`);
		assert.equal(d.illustrative, true);
		assert.equal(d.pair, '$MATTRESS');
		assert.equal(d.unit, 'mcap');
		const e = expect[name];
		assert.equal(d.candles.length, e.n, name);
		assert.equal(d.intervalSec, e.iv, name);
		assert.equal(intervalLabel(d.intervalSec), e.label);
		assert.equal(d.candles[0].o, e.first, `${name}: first value`);
		assert.equal(d.candles[e.n - 1].c, e.last, `${name}: last value`);
		d.candles.forEach((c, i) => {
			assert.ok(c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c) && c.l > 0 && c.v >= 0, `${name} #${i}`);
			if (i) {
				assert.equal(c.o, d.candles[i - 1].c, `${name} #${i}: opens where the candle before closed`);
				assert.equal(c.t - d.candles[i - 1].t, d.intervalSec);
			}
		});
		// at most 66 candles: the narrowest panel (vertical, 876 px) still gives 10 px slots
		assert.ok(d.candles.length <= 66, name);
	}
	// the story's anchors, read off the files
	const fd = chartFile('fifty-days').candles;
	assert.equal(fd[8].c, 2_000_000, 'Day 9 closes on 2 million');
	assert.equal(Math.max(...fd.map((c) => c.h)), 8_000_000, 'the peak is 8 million');
	assert.equal(fd.findIndex((c) => c.h === 8_000_000), 30, 'on Day 31');
	assert.equal(fd[49].c, 3_000_000);
	const m = chartFile('minute');
	assert.equal(m.source.kind === 'fiction' ? m.source.countdownFrom : null, 60);
	const falls = m.candles.map((c, i) => (c.c < c.o ? i : -1)).filter((i) => i >= 0);
	assert.deepEqual(falls, [5, 14, 18, 36, 55], 'five sales, at 0:55, 0:46, 0:42, 0:24 and 0:05 left');
	assert.ok(m.candles.every((c, i) => falls.includes(i) || (c.o === c.c && c.h === c.l && c.v === 0)), 'nobody else trades inside the minute');
	assert.deepEqual(falls.map((i) => Math.round(m.candles[i].c)), [1_687_500, 892_562, 421_875, 159_763, 34_439]);
	const a = chartFile('after').candles;
	assert.equal(direction(a[1]), 'down');
	assert.equal(a[1].c, 34_438.78);
	assert.equal(direction(a[2]), 'up', 'the first candle after the minute is green');
	assert.equal(a[2].l, a[1].c);
	assert.deepEqual(a.slice(6, 11).map(direction), ['flat', 'flat', 'flat', 'flat', 'flat'], 'no value is filled in where the model records none');
});

test('fiction data: green candles go up, red candles go down, in both formats and on both surfaces (every file, the whole series)', () => {
	for (const name of FILES) {
		const d = chartFile(name);
		for (const format of FORMATS)
			for (const surface of ['dark', 'light'] as const) {
				const model = layoutChart({data: d, box: LAYOUTS.chart[format].chart, surface, callout: null, reveal: null}, 0);
				assert.equal(model.candles.length, d.candles.length);
				assert.ok(model.layout.bodyW >= 7, `${name} ${format}: body ${model.layout.bodyW} px`);
				for (const mk of model.candles) {
					const c = d.candles[mk.i];
					assert.equal(mk.dir, c.c > c.o ? 'up' : c.c < c.o ? 'down' : 'flat');
					if (surface === 'dark') assert.equal(mk.fill, c.c > c.o ? CHART_DARK.up : c.c < c.o ? CHART_DARK.down : CHART_DARK.flat, `${name} #${mk.i}`);
				}
				assert.equal(model.footerLabel.text, 'Illustrative · fictional token');
				assert.ok(model.header.some((h) => h.text.includes('$MATTRESS')));
			}
	}
});

test('fiction data: the validator refuses a real ticker, an unmarked series, a missing note, a gap, a bad interval and a bad candle', () => {
	const good = chartFile('after');
	const bad = (edit: (d: ChartData) => void, re: RegExp) => {
		const d = clone(good);
		edit(d);
		assert.throws(() => assertChartData(d), re);
	};
	bad((d) => void (d.illustrative = false), /must be marked illustrative/);
	bad((d) => void (d.pair = '$PEPE'), /real, widely traded ticker/);
	bad((d) => void (d.pair = '$SOL / USDC'), /real, widely traded ticker/);
	bad((d) => void (d.pair = 'Mattress'), /must be a fictional ticker written "\$NAME"/);
	bad((d) => void (d.pair = '$mattress'), /must be a fictional ticker/);
	bad((d) => void ((d.source as {note: string}).note = ' '), /source\.note must say where/);
	bad((d) => void (d.intervalSec = 0.5), /whole number of seconds/);
	bad((d) => void ((d.source as {countdownFrom?: number}).countdownFrom = 0), /countdownFrom/);
	bad((d) => void ((d.source as {pill?: unknown}).pill = 'no'), /source\.pill must be true or false/);
	bad((d) => void (d.candles[3].o = d.candles[3].o * 1.001), /open~prev-close/);
	bad((d) => void (d.candles[2].h = d.candles[2].c * 0.9), /high>=max\(o,c\)/);
	bad((d) => void (d.candles[2].l = d.candles[2].o * 1.5), /low<=min\(o,c\)/);
	bad((d) => void (d.candles[4].t += 1), /constant-interval/);
	bad((d) => void (d.candles[4].v = -1), /volume>=0/);
	bad((d) => void (d.candles[5].c = 0), /positive-finite/);
	bad((d) => void (d.candles = []), /non-empty/);
	// a fictional pair with a quote is fine, and so is the existing "$ZOO / SOL" shape
	for (const pair of ['$ZOO / SOL', '$MATTRESS', '$DEMO2']) assert.doesNotThrow(() => assertChartData({...clone(good), pair}), pair);
	// the scene must say illustrative too
	const sc = {id: 'x', type: 'chart', narration: '', chart: {dataFile: 'charts/savings-in-the-mattress/after.json', illustrative: false}} as StoryboardScene;
	assert.throws(() => chartDataFor(sc, LAYOUTS.chart.landscape.chart, good), /set chart\.illustrative: true/);
});

// ---------- how a chart scene reveals an authored series ----------
const sceneOf = (sb: Storyboard, id: string): {sc: StoryboardScene; tl: TimelineScene; frames: number} => {
	const tlAll = mockTimeline(sb);
	const i = sb.scenes.findIndex((s) => s.id === id);
	return {sc: sb.scenes[i], tl: tlAll.scenes[i], frames: msToFrame(tlAll.scenes[i].durationMs, 30)};
};

test('fiction reveal: without a countdown the series steps on across the narration and its last candle lands on the cue word', () => {
	const sb = load('clock-demo');
	for (const format of FORMATS) {
		const box = LAYOUTS.chart[format].chart;
		// s06: fifty-days, cue "lands"
		const {sc, tl, frames} = sceneOf(sb, 's06');
		const data = chartDataFor(sc, box, chartFile('fifty-days'));
		const plan = planChart(sc, tl, data, box, 30, 'en');
		assert.equal(plan.clock, null);
		assert.equal(plan.callout, null, 'no change callout: its numbers are not the story\'s');
		assert.equal(plan.rugDone, null);
		assert.equal(plan.pumpDone, null);
		assert.ok(plan.segments && plan.segments.length === 1 && plan.segments[0].mode === 'step');
		const fpc = plan.segments[0].framesPerCandle;
		assert.ok(fpc >= 2);
		const cue = tl.words.find((w) => /^lands/i.test(w.text));
		assert.ok(cue);
		const lastOn = plan.startFrame + 49 * fpc;
		assert.equal(lastOn, msToFrame(cue.startMs, 30), 'the 50th candle appears on the cue word');
		assert.ok(plan.revealEnd <= frames - 12, 'the finished chart holds for 12 frames or more');
		assert.doesNotThrow(() => checkChartPlan(plan, frames, 'dark'));
		const rp = revealPlanOf(plan);
		assert.equal(revealAt(data.candles, lastOn - 1, chartStateAt(plan, rp, lastOn - 1)!.spec.startFrame, fpc, 'step').length, 49);
		assert.equal(revealAt(data.candles, lastOn, chartStateAt(plan, rp, lastOn)!.spec.startFrame, fpc, 'step').length, 50);
		// ZOO turns to camera after the chart has drawn, and Badger's insert never hides the last candles landing
		const d = directScene({sc, tl, format, lang: 'en', fps: 30, frames, seed: 't', chart: plan, ...sceneCast(sc, format)});
		assert.ok(d.beats.some((b) => /last candles land/.test(b.what) && b.from <= plan.revealEnd && b.to > plan.revealEnd));
		assert.ok(d.beats.some((b) => /turn to camera/.test(b.what)));
		if (d.insert) for (const b of d.beats.filter((x) => !x.soft)) assert.ok(d.insert.from >= b.to || d.insert.to <= b.from, 'the insert covers a key beat');
		// no cue: the last of 12 candles lands two thirds through the speech
		const sc7 = {id: 'n', type: 'chart', narration: 'A short series steps on slowly, one candle at a time, and holds on its last value.', chart: {dataFile: 'charts/savings-in-the-mattress/after.json', illustrative: true}} as StoryboardScene;
		const tl7 = mockTimeline({...sb, scenes: [sc7]}).scenes[0];
		const p7 = planChart(sc7, tl7, chartDataFor(sc7, box, chartFile('after')), box, 30, 'en');
		assert.ok(p7.segments);
		assert.equal(p7.window, null);
		const target = Math.round(Math.max(msToFrame(tl7.speechMs, 30), 60) * (2 / 3));
		assert.equal(p7.startFrame + 11 * p7.segments[0].framesPerCandle, target);
		assert.ok(p7.startFrame >= 10);
		assert.doesNotThrow(() => checkChartPlan(p7, msToFrame(tl7.durationMs, 30), 'dark'));
	}
	// no change callout even where market data would get one (ten-minute candles: "vs 1 h ago")
	{
		const a = chartFile('after');
		const ten: ChartData = {...a, intervalSec: 600, candles: a.candles.map((c, i) => ({...c, t: a.candles[0].t + i * 600}))};
		const b7 = sceneOf(sb, 's06');
		const lb = LAYOUTS.chart.landscape.chart;
		assert.equal(planChart(b7.sc, b7.tl, assertChartData(ten), lb, 30, 'en').callout, null);
		const market: ChartData = {...ten, illustrative: false, source: {kind: 'geckoterminal', url: 'test', fetchedAt: '2026-11-28T00:00:00Z', attribution: 'test'}};
		assert.deepEqual(planChart({...b7.sc, chart: {dataFile: 'x.json', illustrative: false}}, b7.tl, market, lb, 30, 'en').callout, {candlesBack: 6, label: 'vs 1 h ago'}, 'market data keeps its callout');
	}
	// too short to step through: the whole series from the first frame, as for market data
	const box = LAYOUTS.chart.landscape.chart;
	const short = {id: 'z', type: 'chart', narration: 'Look.', chart: {dataFile: 'x.json', illustrative: true}} as StoryboardScene;
	const stl = mockTimeline({...load('clock-demo'), scenes: [short]}).scenes[0];
	const ps = planChart(short, stl, chartFile('peak'), box, 30, 'en');
	assert.equal(ps.segments, null);
	assert.equal(ps.revealEnd, 0);
	assert.equal(chartStateAt(ps, revealPlanOf(ps), 5), null);
});

test('fiction reveal: on a countdown the chart follows the clock: one candle a second, each sale on the frame the clock turns to it, across five scenes', () => {
	const data = chartFile('minute');
	const scenes = [
		{from: 60, to: 46},
		{from: 46, to: 33},
		{from: 33, to: 24},
		{from: 24, to: 5},
		{from: 5, to: 0},
	];
	const sales: Record<number, number> = {5: 55, 14: 46, 18: 42, 36: 24, 55: 5}; // candle -> seconds left
	for (const format of FORMATS) {
		const box = LAYOUTS.chart[format].chart;
		let g = 0;
		for (const cd of scenes) {
			const secs = cd.from - cd.to;
			const sc = {id: 'm', type: 'chart', narration: 'It falls.', chart: {dataFile: 'charts/savings-in-the-mattress/minute.json', illustrative: true}, clock: {day: 50, countdown: cd}, minDurationSec: secs} as StoryboardScene;
			const tl = mockTimeline({...load('clock-demo'), scenes: [sc]}).scenes[0];
			assert.equal(tl.durationMs, secs * 1000, 'minDurationSec holds the scene to its length');
			const plan = planChart(sc, tl, chartDataFor(sc, box, data), box, 30, 'en');
			const F = secs * 30;
			assert.deepEqual(plan.clock, {countdownFrom: 60, from: cd.from, to: cd.to, frames: F});
			assert.equal(chartContinues(plan), true, 'a chart on the countdown is on screen from the cut, not wiped in again in every scene');
			assert.equal(plan.segments, null);
			assert.equal(plan.callout, null);
			for (let f = 0; f < F; f++, g++) {
				const st = clockRevealState(plan, f);
				const shown = revealAt(data.candles, f, st.spec.startFrame, st.spec.framesPerCandle, st.spec.mode);
				assert.equal(shown.length, Math.floor(g / 30) + 1, `${format} frame ${g}: candles on screen`);
				assert.equal(shown.length, candlesOpenAt({n: 60, intervalSec: 1, countdownFrom: 60}, cd, f, F));
				// the newest candle is the one whose second the clock shows
				assert.equal(60 - (shown.length - 1), countdownSeconds(cd, f, F));
				assert.deepEqual(shown[shown.length - 1], data.candles[shown.length - 1], 'candles appear whole');
			}
			// a scene opens with every candle up to its first second already there
			assert.equal(candlesOpenAt({n: 60, intervalSec: 1, countdownFrom: 60}, cd, 0, F), 60 - cd.from + 1);
			assert.doesNotThrow(() => checkChartPlan(plan, F + 18, 'dark'), `${format} ${cd.from}->${cd.to}: a frame does not lay out, or a state lasts one frame`);
			// he watches the whole minute: no turn to camera, no beat that an insert must avoid
			const d = directScene({sc, tl, format, lang: 'en', fps: 30, frames: F, seed: 't', chart: plan, ...sceneCast(sc, format)});
			assert.deepEqual(d.beats, []);
		}
		assert.equal(g, 1800);
	}
	// each sale's candle is on screen from the exact frame the display turns to its second, and not one frame before
	for (const [candle, left] of Object.entries(sales)) {
		const cd = scenes.find((s) => s.from >= left && s.to < left) as {from: number; to: number};
		const F = (cd.from - cd.to) * 30;
		const f = (cd.from - left) * 30;
		assert.equal(countdownSeconds(cd, f, F), left);
		assert.equal(candlesOpenAt({n: 60, intervalSec: 1, countdownFrom: 60}, cd, f, F), Number(candle) + 1);
		if (f > 0) assert.equal(candlesOpenAt({n: 60, intervalSec: 1, countdownFrom: 60}, cd, f - 1, F), Number(candle));
	}
});

test('fiction reveal: a frozen clock shows a fixed chart; a fast or slow countdown never leaves a one-frame state; before the series starts nothing shows', () => {
	const data = chartFile('minute');
	const box = LAYOUTS.chart.landscape.chart;
	const mk = (cd: {from: number; to: number}, secs: number) => {
		const sc = {id: 'm', type: 'chart', narration: 'It falls.', chart: {dataFile: 'x.json', illustrative: true}, clock: {countdown: cd}, minDurationSec: secs} as StoryboardScene;
		const tl = mockTimeline({...load('clock-demo'), scenes: [sc]}).scenes[0];
		return {plan: planChart(sc, tl, data, box, 30, 'en'), F: secs * 30};
	};
	const frozen = mk({from: 55, to: 55}, 4);
	for (let f = 0; f < frozen.F; f++) assert.equal(revealAt(data.candles, f, clockRevealState(frozen.plan, f).spec.startFrame, 1, 'step').length, 6);
	// the whole minute in 2 s (30 candles a second), and in 100 s (0.6 a second, boundaries on odd frames)
	for (const {plan, F} of [mk({from: 60, to: 0}, 2), mk({from: 60, to: 0}, 100), mk({from: 60, to: 46}, 9)]) {
		assert.doesNotThrow(() => checkChartPlan(plan, F, 'dark'));
		let prev = 0;
		for (let f = 0; f < F; f++) {
			const n = revealAt(data.candles, f, clockRevealState(plan, f).spec.startFrame, 1, 'step').length;
			assert.ok(n >= prev, 'the chart never loses a candle');
			prev = n;
		}
	}
	// a clock that has not reached the series yet (90 s left on a 60 s series): an empty panel, then candles from 1:00
	const early = mk({from: 90, to: 30}, 60);
	assert.equal(revealAt(data.candles, 0, clockRevealState(early.plan, 0).spec.startFrame, 1, 'step').length, 0);
	assert.equal(revealAt(data.candles, 899, clockRevealState(early.plan, 899).spec.startFrame, 1, 'step').length, 0);
	assert.equal(revealAt(data.candles, 900, clockRevealState(early.plan, 900).spec.startFrame, 1, 'step').length, 1);
	assert.doesNotThrow(() => checkChartPlan(early.plan, early.F, 'dark'));
	// the same file in a scene WITHOUT a countdown is not clock-locked
	const sc = {id: 'm', type: 'chart', narration: 'A whole minute, drawn while he talks about it for a while.', chart: {dataFile: 'x.json', illustrative: true}, clock: {day: 50}} as StoryboardScene;
	const tl = mockTimeline({...load('clock-demo'), scenes: [sc]}).scenes[0];
	assert.equal(planChart(sc, tl, data, box, 30, 'en').clock, null);
});

test('fiction reveal: every chart scene of the fixture plans and lays out on every frame, in the episode and in both Shorts', () => {
	const sb = load('clock-demo');
	const tl = mockTimeline(sb);
	const cases: Array<[Format, ReturnType<typeof episodeSpans>]> = [
		['landscape', episodeSpans(sb, tl, 30)],
		['vertical', shortSpans(sb, tl, 'clock', 30)],
		['vertical', shortSpans(sb, tl, 'charts', 30)],
	];
	let charts = 0;
	for (const [format, spans] of cases)
		for (const s of spans) {
			const sc = sb.scenes[s.index];
			if (sc.type !== 'chart' || !sc.chart?.dataFile) continue;
			const box = LAYOUTS.chart[format].chart;
			const data = chartDataFor(sc, box, JSON.parse(readFileSync(join(STUDIO, 'public', sc.chart.dataFile), 'utf8')) as ChartData);
			const plan = planChart(sc, tl.scenes[s.index], data, box, 30, 'en');
			assert.doesNotThrow(() => checkChartPlan(plan, s.durationInFrames + s.tail, 'dark'), `${format} ${sc.id}`);
			if (plan.clock) assert.equal(plan.clock.frames, s.durationInFrames, `${sc.id}: the chart and the clock overlay divide by the same frame count`);
			charts++;
		}
	assert.equal(charts, 12);
});

test('fiction reveal: chart.candles shows part of a series: two scenes tell one chart in two steps, on one axis, and nothing past `to` is drawn', () => {
	const sb = load('clock-demo');
	const data = chartFile('after');
	const count = (plan: ReturnType<typeof planChart>, f: number): number => {
		const st = chartStateAt(plan, revealPlanOf(plan), f);
		return st ? revealAt(data.candles, f, st.spec.startFrame, st.spec.framesPerCandle, st.spec.mode).length : data.candles.length;
	};
	for (const format of FORMATS) {
		const box = LAYOUTS.chart[format].chart;
		const a = sceneOf(sb, 's07');
		const pa = planChart(a.sc, a.tl, chartDataFor(a.sc, box, data), box, 30, 'en');
		assert.deepEqual(pa.window, {from: 0, to: 3});
		assert.equal(chartContinues(pa), false, 'part one introduces the chart: its panel wipes in');
		assert.ok(pa.segments && pa.segments[0].from === 0 && pa.segments[0].to === 2);
		assert.equal(count(pa, 0), 0);
		assert.equal(count(pa, pa.startFrame), 1, 'the first candle appears on the start frame');
		for (let f = pa.revealEnd; f < a.frames + 40; f++) assert.equal(count(pa, f), 3, `frame ${f}: the fall and one candle after it, no more`);
		let prev = 0;
		for (let f = 0; f < a.frames; f++) {
			const c = count(pa, f);
			assert.ok(c >= prev && c <= 3);
			prev = c;
		}
		assert.doesNotThrow(() => checkChartPlan(pa, a.frames + 18, 'dark'));
		// the scene after it opens on those three and steps on to all twelve, the last one on its cue word
		const b = sceneOf(sb, 's07b');
		const pb = planChart(b.sc, b.tl, chartDataFor(b.sc, box, data), box, 30, 'en');
		assert.deepEqual(pb.window, {from: 3, to: 12});
		assert.equal(chartContinues(pb), true, 'part two picks the chart up: the panel is there on its first frame');
		for (let f = 0; f < pb.startFrame; f++) assert.equal(count(pb, f), 3, `frame ${f}: the scene opens where the last one stopped`);
		assert.equal(count(pb, pb.startFrame), 4);
		const cue = b.tl.words.find((w) => /^end/i.test(w.text));
		assert.ok(cue && pb.segments);
		assert.equal(pb.startFrame + 8 * pb.segments[0].framesPerCandle, msToFrame(cue.startMs, 30), 'the twelfth candle lands on the cue word');
		assert.equal(count(pb, pb.revealEnd - 1), 12);
		assert.equal(count(pb, b.frames + 30), 12);
		assert.doesNotThrow(() => checkChartPlan(pb, b.frames + 18, 'dark'));
		// one picture: the same slots, plot and scale in both scenes (they come from the whole file)
		const la = layoutChart({data, box, callout: null, reveal: chartStateAt(pa, revealPlanOf(pa), a.frames - 1)!.spec, lastPrice: pa.lastPrice}, a.frames - 1);
		const lb = layoutChart({data, box, callout: null, reveal: chartStateAt(pb, revealPlanOf(pb), 0)!.spec, lastPrice: pb.lastPrice}, 0);
		assert.deepEqual(la.layout, lb.layout);
		assert.deepEqual(la.scale, lb.scale);
		assert.deepEqual(la.candles.map((c) => c.body), lb.candles.map((c) => c.body), 'the cut between the two scenes does not move a candle');
		// this file asks for no last-price pill: none is drawn, in any state
		assert.equal(pa.lastPrice, false);
		assert.equal(la.pill, null);
		assert.deepEqual(la.lastLine, []);
		// ZOO turns after part one has drawn (there is room), as after any stepped reveal
		const d = directScene({sc: a.sc, tl: a.tl, format, lang: 'en', fps: 30, frames: a.frames, seed: 't', chart: pa, ...sceneCast(a.sc, format)});
		assert.ok(d.beats.some((x) => /last candles land/.test(x.what)));
	}
	// the other files keep their pill
	const box = LAYOUTS.chart.landscape.chart;
	const s6 = sceneOf(sb, 's06');
	const p6 = planChart(s6.sc, s6.tl, chartDataFor(s6.sc, box, chartFile('fifty-days')), box, 30, 'en');
	assert.equal(p6.lastPrice, true);
	assert.ok(layoutChart({data: p6.data, box, callout: null, reveal: null, lastPrice: p6.lastPrice}, 0).pill);
	// a window too short to step through still shows only its part
	const tiny = {id: 't', type: 'chart', narration: 'Look.', chart: {dataFile: 'x.json', illustrative: true, candles: {to: 9}}} as StoryboardScene;
	const ttl = mockTimeline({...sb, scenes: [tiny]}).scenes[0];
	const pt = planChart(tiny, ttl, chartFile('peak'), box, 30, 'en');
	assert.equal(pt.segments, null);
	assert.deepEqual(pt.window, {from: 0, to: 9});
	for (const f of [0, 7, 29]) assert.equal(revealAt(pt.data.candles, f, chartStateAt(pt, revealPlanOf(pt), f)!.spec.startFrame, chartStateAt(pt, revealPlanOf(pt), f)!.spec.framesPerCandle, 'step').length, 9);
	// what the planner and the validator refuse
	const a = sceneOf(sb, 's07');
	assert.throws(() => planChart({...a.sc, chart: {...a.sc.chart!, candles: {from: 12}}}, a.tl, data, box, 30, 'en'), /shows no new candle/);
	assert.throws(() => planChart({...a.sc, clock: {countdown: {from: 60, to: 46}}, chart: {...a.sc.chart!, candles: {to: 3}}}, a.tl, chartFile('minute'), box, 30, 'en'), /follows the corner countdown/);
	const market: ChartData = {...data, illustrative: false, source: {kind: 'geckoterminal', url: 'test', fetchedAt: '2026-11-28T00:00:00Z', attribution: 'test'}};
	assert.throws(() => planChart({...a.sc, chart: {dataFile: 'x.json', illustrative: false, candles: {to: 3}}}, a.tl, market, box, 30, 'en'), /authored \(fiction\) data file/);
	const bad = (candles: unknown, seed: boolean, re: RegExp) => {
		const s2 = clone(sb);
		const sc = s2.scenes.find((x) => x.id === 's07') as StoryboardScene;
		sc.chart = (seed ? {seed: 5, illustrative: true, candles} : {...sc.chart, candles}) as StoryboardScene['chart'];
		if (seed) sc.onScreen = {pair: '$DEMO / SOL'};
		const errs = errors(validateStoryboard(s2, ctx(s2)));
		assert.ok(errs.some((x) => re.test(x)), `expected ${re} in: ${errs.join(' | ') || '(no errors)'}`);
	};
	bad({from: 3, to: 3}, false, /from \(3\) must be less than to \(3\)/);
	bad({from: -1}, false, /whole number 0 or more/);
	bad({to: 0}, false, /whole number 1 or more/);
	bad({to: 2.5}, false, /whole number 1 or more/);
	bad({until: 3}, false, /must be an object \{from\?, to\?\}/);
	bad({to: 3}, true, /chart\.candles needs chart\.dataFile/);
});
