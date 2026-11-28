/**
 * Chart scene planning (pure). Uses src/charts for data, validation, layout and the reveal schedule:
 *  - data: seeded synthetic memecoin series (illustrative, validated with assertChartData), or a ChartData JSON file;
 *  - an authored fictional file (source.kind 'fiction', added 2026-11-28) draws itself across the narration: its candles
 *    step on evenly from frame 10, the last one landing on onScreen.cues[0] (default: two thirds of the way through the
 *    speech), then the finished chart holds. It has no pump, no rug and no change callout (its numbers are the story's);
 *  - a fictional file on a countdown (source.countdownFrom) in a scene with clock.countdown is revealed BY THAT CLOCK
 *    instead: the candles that have opened by the clock's time are on screen, from the scene's first frame, and each
 *    next one appears on the frame the clock turns to its second (clock.ts candlesOpenAt). Several scenes can share one
 *    file this way, each picking up where the last one stopped, on one axis;
 *  - chart.candles {from, to} (authored files, not on a countdown) shows part of a series: the first `from` candles from
 *    the first frame, stepping on up to candle `to`, nothing after it. Slots and scale still come from the whole file,
 *    so two scenes that split a series share one picture;
 *  - a file with source.pill false is drawn without the last-price pill and line (ChartPlan.lastPrice);
 *  - aggregation: the smallest k that gives candle slots >= 10 px in the scene's box (CHART_SPEC L5);
 *  - reveal (A2, A10): history pops on in step mode (2 f per candle), the pump and the rug form live, and the rug
 *    completes on its narrated word (onScreen.cues[1], default 60% of the speech), then holds 18 f before the bleed;
 *  - every frame of the shot is laid out once here (layoutChart throws on any broken rule) and checked for 1-frame states.
 */
import type {StoryboardScene, TimelineScene} from '../types.ts';
import {assertChartData, refLabel, storySeries, syntheticChartData, type ChartData} from '../../charts/chartData.ts';
import {layoutChart, type Box, type RevealSpec} from '../../charts/chartLayout.ts';
import {DEFAULT_STORY} from '../../charts/ohlc.ts';
import {flickerIssues, MIN_STEP_FRAMES, planReveal, revealStateAt, type RevealPlan, type RevealSegment, type RevealState} from '../../charts/revealPlan.ts';
import {findCueMs} from '../cues.ts';
import {msToFrame} from '../motion.ts';
import {candlesOpenAt} from '../clock.ts';

export type ChartPlan = {
	data: ChartData;
	box: Box;
	segments: RevealSegment[] | null; // null: the whole series is shown from the first frame
	startFrame: number;
	callout: {candlesBack: number; label: string} | null;
	pumpDone: number | null; // frame the last pump candle completes
	rugDone: number | null; // frame the rug candle completes (the reaction beat follows)
	/** Added 2026-11-24 (review): frames the rug candle takes to form, ending on rugDone (null: no rug beat). */
	rugFrames: number | null;
	/** Added 2026-11-24 (review): frames the finished rug holds before the bleed steps on (null: no rug beat). */
	rugHold: number | null;
	revealEnd: number;
	/**
	 * Added 2026-11-28: the reveal follows the scene's corner countdown (a fictional file with source.countdownFrom in a
	 * scene with clock.countdown; `segments` is then null). `frames`: the scene's length, the clock's own denominator.
	 */
	clock: {countdownFrom: number; from: number; to: number; frames: number} | null;
	/**
	 * Added 2026-11-28: the part of an authored series the scene shows (chart.candles), as candle counts; null: all of
	 * it. `segments` then holds the one stepped stretch from..to-1 (or null: the first `to` candles from the first frame).
	 */
	window: {from: number; to: number} | null;
	/** Added 2026-11-28: false when the data file asks for no last-price pill and line (source.pill false). */
	lastPrice: boolean;
};

/** An authored series lands its last candle this far through the speech when the scene names no cue word. */
export const FICTION_REVEAL_SHARE = 2 / 3;
/** The slowest an authored series steps on: 3 s a candle (a longer wait reads as a stalled chart). */
export const FICTION_MAX_STEP = 90;
/** Frames the last candle of an authored series is on screen before the reveal counts as done. */
export const FICTION_LANDED = 12;

const AXIS_COL = 140;
const INSET = 36; // outline 4 + padding 32 (CHART_SPEC L2)
const MIN_SLOT = 10;

/** Smallest aggregation k (dividing the bar count) whose even slot is >= MIN_SLOT px in the box. */
export const chooseAggregate = (bars: number, box: Box): number => {
	const avail = box.w - 2 * INSET - AXIS_COL;
	for (let k = 1; k <= bars; k++) {
		if (bars % k) continue;
		const n = bars / k;
		if (2 * Math.floor(avail / n / 2) >= MIN_SLOT) return k;
	}
	throw new Error(`chart box ${box.w}px is too narrow for any aggregation of ${bars} bars`);
};

export const chartDataFor = (sc: StoryboardScene, box: Box, fileData?: ChartData): ChartData => {
	if (!sc.chart) throw new Error(`scene ${sc.id}: no chart`);
	if (fileData) {
		const data = assertChartData(fileData);
		// the file says it is illustrative: the scene must say so too (its localized chip and the claim gate read the scene)
		if (data.illustrative && !sc.chart.illustrative) throw new Error(`chart data file ${sc.chart.dataFile ?? ''} is illustrative (fictional): set chart.illustrative: true on the scene`);
		return data;
	}
	const seed = sc.chart.seed as number;
	const pair = String(sc.onScreen?.pair ?? '').trim();
	const bars = DEFAULT_STORY.reduce((a, b) => a + b.bars, 0);
	return syntheticChartData({seed, pair, aggregate: chooseAggregate(bars, box)});
};

export const planChart = (sc: StoryboardScene, tl: TimelineScene, data: ChartData, box: Box, fps: number, lang: string): ChartPlan => {
	const frames = msToFrame(tl.durationMs, fps);
	const speechEnd = msToFrame(tl.speechMs, fps);
	const perHour = Math.round(3600 / data.intervalSec);
	const callout = perHour >= 1 && perHour < data.candles.length ? {candlesBack: perHour, label: refLabel(perHour, data.intervalSec)} : null;
	const n = data.candles.length;
	const none = {pumpDone: null, rugDone: null, rugFrames: null, rugHold: null, clock: null, window: null, lastPrice: true} as const;
	const part = sc.chart?.candles;
	if (part && data.source.kind !== 'fiction') throw new Error('chart.candles shows part of an authored (fiction) data file; this chart is not one');
	if (data.source.kind === 'fiction') {
		const lastPrice = data.source.pill !== false;
		const cd = sc.clock?.countdown;
		if (data.source.countdownFrom !== undefined && cd) {
			if (part) throw new Error('this chart follows the corner countdown, which decides what is shown: remove chart.candles (or the countdown)');
			// on the scene's countdown: the same frame count the clock overlay divides by (timing.ts spanFor)
			const spanFrames = Math.max(1, msToFrame(tl.startMs + tl.durationMs, fps) - msToFrame(tl.startMs, fps));
			return {data, box, segments: null, startFrame: 0, callout: null, ...none, lastPrice, revealEnd: spanFrames, clock: {countdownFrom: data.source.countdownFrom, from: cd.from, to: cd.to, frames: spanFrames}};
		}
		// the part of the series this scene shows: the first `from` are there from frame 0, `from`..`to`-1 step on
		const from = part?.from ?? 0;
		const to = Math.min(n, part?.to ?? n);
		if (from >= to) throw new Error(`chart.candles {from: ${from}, to: ${part?.to ?? n}} shows no new candle of a ${n}-candle series`);
		const m = to - from;
		const window = from > 0 || to < n ? {from, to} : null;
		// across the narration: candle k steps on at start + k * fpc; the last one lands on the cue word (or 2/3 through
		// the speech), and the finished chart then holds for at least 12 f. Too little room: 2 f a candle from frame 10;
		// still too little: the whole series from the first frame (as for market data).
		const cue = Array.isArray(sc.onScreen?.cues) ? (sc.onScreen?.cues as string[])[0] : undefined;
		const cueMs = cue ? findCueMs(tl.words, cue, 0, lang) : null;
		const target = cueMs !== null ? msToFrame(cueMs, fps) : Math.round(Math.max(speechEnd, 60) * FICTION_REVEAL_SHARE);
		const budget = frames - 12;
		let fpc = Math.min(FICTION_MAX_STEP, Math.floor((target - 10) / Math.max(1, m - 1)));
		let start = fpc >= 2 ? Math.max(10, target - (m - 1) * fpc) : 10;
		if (fpc < 2 || start + m * fpc > budget) {
			fpc = 2;
			start = 10;
		}
		const fits = start + m * fpc <= budget;
		const segments: RevealSegment[] | null = fits ? [{from, to: to - 1, mode: 'step', framesPerCandle: fpc}] : null;
		// revealEnd: the last candle has landed (on start + (m - 1) * fpc) and been read for up to FICTION_LANDED frames;
		// a slow reveal does not make ZOO wait a whole step before he turns (direction.ts)
		return {data, box, segments, startFrame: start, callout: null, ...none, window, lastPrice, revealEnd: fits ? start + (m - 1) * fpc + Math.min(fpc, FICTION_LANDED) : 0};
	}
	if (data.source.kind !== 'synthetic') {
		// real data: plain left-to-right step reveal over the first part of the speech, if it fits; else shown whole
		const fpc = 2;
		const start = 10;
		const fits = start + n * fpc <= Math.max(frames - 30, 0);
		const segments: RevealSegment[] | null = fits ? [{from: 0, to: n - 1, mode: 'step', framesPerCandle: fpc}] : null;
		return {data, box, segments, startFrame: start, callout, ...none, revealEnd: fits ? start + n * fpc : 0};
	}
	const beats = storySeries(data).beats;
	const beat = (k: string) => beats.find((b) => b.kind === k) ?? null;
	const pump = beat('pump');
	const rug = beat('rug');
	const cues = Array.isArray(sc.onScreen?.cues) ? (sc.onScreen?.cues as string[]) : [];
	// target frame for the rug candle to complete: its cue word, else 60% of the speech
	const rugCueMs = cues[1] ? findCueMs(tl.words, cues[1], 0, lang) : null;
	const rugTarget = rugCueMs !== null ? msToFrame(rugCueMs, fps) : Math.round(Math.max(speechEnd, 60) * 0.6);
	const STEP = 2;
	if (!pump || !rug || rug.start !== rug.end) {
		// a story without the pump-and-rug shape: step through it if that ends with a hold, else show it whole
		const start = 10;
		const fits = start + n * STEP <= frames - 12;
		return {data, box, segments: fits ? [{from: 0, to: n - 1, mode: 'step', framesPerCandle: STEP}] : null, startFrame: start, callout, ...none, revealEnd: fits ? start + n * STEP : 0};
	}
	// candle ranges around the live beats (aggregated beats may share a candle: clamp so they stay contiguous)
	const pumpFrom = pump.start;
	const pumpTo = Math.max(pump.start, Math.min(pump.end, rug.start - 1));
	const rugAt = rug.start;
	const histCount = pumpFrom; // candles before the pump
	const pumpCount = pumpTo - pumpFrom + 1;
	const distCount = rugAt - pumpTo - 1;
	const tailCount = n - rugAt - 1;
	// The whole reveal must end, and the finished chart hold >= 12 f, inside the scene. Try the full pacing first,
	// then faster live beats (live >= 4 f per candle, A4; rug hold 12-24 f, A10); last resort: start earlier, so the
	// rug lands before its word ("on or just before", A10).
	const budgetEnd = frames - 12;
	const PACES = [
		{PUMP: 8, RUG: 12, HOLD: 18},
		{PUMP: 6, RUG: 10, HOLD: 14},
		{PUMP: 4, RUG: 8, HOLD: 12},
	];
	let chosen: {PUMP: number; RUG: number; HOLD: number; startFrame: number; before: number} | null = null;
	for (const p of PACES) {
		const before = histCount * STEP + pumpCount * p.PUMP + distCount * STEP + p.RUG;
		const total = before + p.HOLD + tailCount * STEP;
		const startFrame = Math.max(6, rugTarget - before);
		if (startFrame + total <= budgetEnd) {
			chosen = {...p, startFrame, before};
			break;
		}
	}
	if (!chosen) {
		const p = PACES[PACES.length - 1];
		const before = histCount * STEP + pumpCount * p.PUMP + distCount * STEP + p.RUG;
		const total = before + p.HOLD + tailCount * STEP;
		const startFrame = budgetEnd - total;
		if (startFrame < 6) throw new Error(`the chart reveal needs ${total + 18} frames but the scene has ${frames}: lengthen the narration or set minDurationSec`);
		chosen = {...p, startFrame, before};
	}
	const {PUMP, RUG, HOLD, startFrame, before} = chosen;
	const segs: RevealSegment[] = [];
	if (histCount > 0) segs.push({from: 0, to: histCount - 1, mode: 'step', framesPerCandle: STEP});
	segs.push({from: pumpFrom, to: pumpTo, mode: 'live', framesPerCandle: PUMP});
	if (distCount > 0) segs.push({from: pumpTo + 1, to: rugAt - 1, mode: 'step', framesPerCandle: STEP});
	segs.push({from: rugAt, to: rugAt, mode: 'live', framesPerCandle: RUG, holdAfter: HOLD});
	if (tailCount > 0) segs.push({from: rugAt + 1, to: n - 1, mode: 'step', framesPerCandle: STEP});
	const plan = planReveal(segs, startFrame, n);
	const pumpDone = startFrame + histCount * STEP + pumpCount * PUMP;
	const rugDone = startFrame + before;
	return {data, box, segments: segs, startFrame, callout, pumpDone, rugDone, rugFrames: RUG, rugHold: HOLD, revealEnd: plan.endFrame, clock: null, window: null, lastPrice: true};
};

/** A step spec that shows exactly `count` whole candles on every frame of [a, b) (revealAt: floor((f - startFrame) / L) + 1). */
const holdSpec = (count: number, a: number, b: number): RevealSpec => (count > 0 ? {mode: 'step', startFrame: a - (count - 1) * (b - a), framesPerCandle: b - a} : {mode: 'step', startFrame: b, framesPerCandle: 1});
/** Longer than any scene: the frames a held state covers before a scene starts and after its reveal ends. */
const FOREVER = 10_000_000;

/**
 * The reveal of a clock-locked plan at frame f: every candle that has opened by the clock's time, complete (a sale is one
 * trade: its candle appears whole, on its frame). The count is taken on even frames, so no state lasts a single frame
 * even when a countdown runs faster than the candles (A4); at real time (30 f a one-second candle) that changes nothing.
 */
export const clockRevealState = (p: ChartPlan, f: number): RevealState => {
	if (!p.clock) throw new Error('clockRevealState: not a clock-locked plan');
	const even = f - (((f % 2) + 2) % 2);
	const count = candlesOpenAt({n: p.data.candles.length, intervalSec: p.data.intervalSec, countdownFrom: p.clock.countdownFrom}, p.clock, even, p.clock.frames);
	// a step spec that shows exactly `count` whole candles at this frame (revealAt: floor((f - startFrame) / 1) + 1)
	return {spec: {mode: 'step', startFrame: count > 0 ? f - (count - 1) : f + 1, framesPerCandle: 1}, calloutVisible: false};
};

/**
 * The reveal schedule of a plan (null: the whole series, or clock-locked). A plan that shows part of a series
 * (ChartPlan.window) is scheduled here, since planReveal only knows whole series: the first `from` candles hold until
 * the stepped stretch starts, the stretch steps on, and the first `to` candles hold from then on.
 */
export const revealPlanOf = (p: ChartPlan): RevealPlan | null => {
	if (p.clock) return null;
	if (!p.window) return p.segments ? planReveal(p.segments, p.startFrame, p.data.candles.length) : null;
	const {from, to} = p.window;
	const seg = p.segments?.[0];
	if (!seg) return {phases: [{startF: 0, endF: FOREVER, spec: holdSpec(to, 0, FOREVER), calloutVisible: false}], endFrame: 0};
	const fpc = seg.framesPerCandle;
	if (fpc < MIN_STEP_FRAMES) throw new Error(`a stepped reveal needs ${MIN_STEP_FRAMES} frames a candle or more`);
	const start = p.startFrame;
	const end = start + (to - from) * fpc;
	return {
		phases: [
			{startF: 0, endF: start, spec: holdSpec(from, 0, Math.max(1, start)), calloutVisible: false},
			// candle `from` appears on frame `start`, one more every fpc frames
			{startF: start, endF: end, spec: {mode: 'step', startFrame: start - from * fpc, framesPerCandle: fpc}, calloutVisible: false},
			{startF: end, endF: end + FOREVER, spec: holdSpec(to, end, end + FOREVER), calloutVisible: false},
		],
		endFrame: end,
	};
};

/**
 * The scene picks a chart up rather than introducing one: it follows the corner countdown, or it opens with candles
 * already on screen (chart.candles.from). Such a panel is there from the scene's first frame: its 10-frame wipe-in at
 * every cut would blank a chart that several scenes share (seen on the first stills: the panel vanished at each cut).
 */
export const chartContinues = (p: ChartPlan): boolean => !!p.clock || (p.window?.from ?? 0) > 0;

/** What a chart scene shows at frame f: the clock's count, the planned reveal, or (null) the whole series. */
export const chartStateAt = (p: ChartPlan, rp: RevealPlan | null, f: number): RevealState | null => (p.clock ? clockRevealState(p, f) : rp ? revealStateAt(rp, f) : null);

/** Lay out every frame of the shot (throws on any chart rule) and reject 1-frame states (A4, A8). */
export const checkChartPlan = (p: ChartPlan, frames: number, surface: 'dark' | 'light'): void => {
	const rp = revealPlanOf(p);
	const models = [];
	for (let f = 0; f < frames; f++) {
		const st = chartStateAt(p, rp, f);
		models.push(layoutChart({data: p.data, box: p.box, surface, callout: p.callout, reveal: st ? st.spec : null, calloutVisible: st ? st.calloutVisible : true, lastPrice: p.lastPrice}, f));
	}
	const flicker = rp || p.clock ? flickerIssues(models) : [];
	if (flicker.length) throw new Error(`chart reveal has 1-frame states: ${flicker.slice(0, 4).join('; ')}`);
};

