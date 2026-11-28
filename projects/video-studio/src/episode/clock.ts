/**
 * The corner clock (pure; added 2026-11-28). StoryboardScene.clock = {day?, countdown?: {from, to}, paused?}:
 *  - `day` shows the day label ("DAY 9"; storyboard.ui.day with {n} in other languages);
 *  - `countdown` shows m:ss. The time left falls linearly from `from` seconds on the scene's first frame to `to` seconds
 *    on the frame after its last, so a scene that is exactly (from - to) seconds long counts in real time, and a scene
 *    with from = to holds one reading. Nothing is animated by hand: every frame's reading is computed from the frame.
 *  - The DISPLAY is the time left rounded UP to a whole second, like a microwave: "1:00" holds for the first second, a
 *    reading changes on the frame its second begins, and a scene's `to` is first shown on the frame after it ends (the
 *    next scene starts there). A scene from 5 to 0 shows 0:05 ... 0:01; a following {from: 0, to: 0} holds 0:00.
 *  - `paused` draws a pause mark beside the countdown.
 * A chart whose data file sits on the same countdown (ChartData source.countdownFrom) is revealed from this same
 * arithmetic (candlesOpenAt), so a candle appears on the frame the clock turns to its second.
 */
import type {Storyboard, StoryboardScene} from './types.ts';
import type {SceneSpan} from './timing.ts';
import {EN_CLOCK_DAY} from './i18n/ui.ts';

export type SceneClock = NonNullable<StoryboardScene['clock']>;
export type Countdown = {from: number; to: number};

/** The longest countdown a scene may show: one hour. */
export const COUNTDOWN_MAX = 3600;

/**
 * The time left at `frame` of a scene `frames` long, as an exact fraction: seconds = num / den. Frame 0 (and anything
 * before it: a scene held on its first frame under a transition) reads `from`; frame `frames` and later (a scene still
 * drawn under the next scene's transition) reads `to`.
 */
export const countdownFraction = (c: Countdown, frame: number, frames: number): {num: number; den: number} => {
	const den = Math.max(1, Math.round(frames));
	const f = Math.max(0, Math.min(den, frame));
	return {num: c.from * den - (c.from - c.to) * f, den};
};

/** The time left in seconds (fractional) at `frame`. */
export const countdownAt = (c: Countdown, frame: number, frames: number): number => {
	const {num, den} = countdownFraction(c, frame, frames);
	return num / den;
};

/** A hair under one millionth of a second: absorbs binary rounding, never a frame (a frame is 33 ms). */
const EPS = 1e-9;

/** The whole seconds the display shows at `frame`: the time left rounded up, never below 0. */
export const countdownSeconds = (c: Countdown, frame: number, frames: number): number => Math.max(0, Math.ceil(countdownAt(c, frame, frames) - EPS));

/** m:ss, minutes unpadded: 60 -> "1:00", 55 -> "0:55", 3600 -> "60:00". */
export const formatCountdown = (seconds: number): string => {
	const s = Math.max(0, Math.round(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The day label of this storyboard with {n} filled in, or null when a non-English storyboard does not supply ui.day. */
export const dayLabel = (sb: Pick<Storyboard, 'lang' | 'ui'>, day: number): string | null => {
	const own = sb.ui?.day;
	const tpl = typeof own === 'string' && own.trim() ? own.trim() : sb.lang === 'en' ? EN_CLOCK_DAY : null;
	return tpl === null ? null : tpl.replace('{n}', String(day));
};

export type ClockView = {day: string | null; time: string | null; paused: boolean};

/** What the clock of a scene shows at `frame` (scene-relative), or null when the scene has no clock. */
export const clockView = (sb: Pick<Storyboard, 'lang' | 'ui'>, sc: Pick<StoryboardScene, 'clock'>, frame: number, frames: number): ClockView | null => {
	const c = sc.clock;
	if (!c || (c.day === undefined && !c.countdown)) return null;
	return {
		day: c.day !== undefined ? dayLabel(sb, c.day) : null,
		time: c.countdown ? formatCountdown(countdownSeconds(c.countdown, frame, frames)) : null,
		paused: !!c.paused && !!c.countdown,
	};
};

/**
 * The span whose audio plays at `frame` of the composition (the last one that has started), with its index in `spans`;
 * null before the first scene and after the last. The clock overlay shows that scene's clock (scenes/Clock.tsx).
 */
export const spanAt = <S extends Pick<SceneSpan, 'from' | 'durationInFrames'>>(spans: readonly S[], frame: number): {span: S; k: number} | null => {
	for (let k = spans.length - 1; k >= 0; k--) {
		const s = spans[k];
		if (frame >= s.from) return k < spans.length - 1 || frame < s.from + s.durationInFrames ? {span: s, k} : null;
	}
	return null;
};

/**
 * How many candles of a series on this countdown have OPENED by `frame`: candle i opens when `countdownFrom - i *
 * intervalSec` seconds are left, which is the frame the display turns to that reading. 0 before the series starts,
 * `n` once every candle has opened. A frozen countdown gives a fixed count.
 */
export const candlesOpenAt = (o: {n: number; intervalSec: number; countdownFrom: number}, c: Countdown, frame: number, frames: number): number => {
	const elapsed = o.countdownFrom - countdownAt(c, frame, frames);
	if (elapsed < -EPS) return 0;
	return Math.max(0, Math.min(o.n, Math.floor(elapsed / o.intervalSec + EPS) + 1));
};

/** Problems of a scene's clock field (empty: none). `endscreen`: the scene is the end screen. */
export const clockIssues = (clock: unknown, endscreen: boolean): string[] => {
	const out: string[] = [];
	if (endscreen) return ['the end screen shows no clock (its corners belong to the end-screen elements): remove clock'];
	if (typeof clock !== 'object' || clock === null || Array.isArray(clock)) return ['clock must be an object {day?, countdown?: {from, to}, paused?}'];
	const c = clock as Record<string, unknown>;
	for (const k of Object.keys(c)) if (!['day', 'countdown', 'paused'].includes(k)) out.push(`clock.${k} is not a clock field (day, countdown, paused)`);
	if (c.day === undefined && c.countdown === undefined) out.push('clock needs day, countdown or both');
	if (c.day !== undefined && !(typeof c.day === 'number' && Number.isInteger(c.day) && c.day >= 1)) out.push(`clock.day must be a positive whole number (got ${JSON.stringify(c.day)})`);
	if (c.countdown !== undefined) {
		const cd = c.countdown as Record<string, unknown> | null;
		const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= COUNTDOWN_MAX;
		if (typeof cd !== 'object' || cd === null || Array.isArray(cd)) out.push('clock.countdown must be an object {from, to} in seconds');
		else {
			for (const k of Object.keys(cd)) if (k !== 'from' && k !== 'to') out.push(`clock.countdown.${k} is not a countdown field (from, to)`);
			if (!ok(cd.from) || !ok(cd.to)) out.push(`clock.countdown.from and .to must be numbers of seconds between 0 and ${COUNTDOWN_MAX} (got ${JSON.stringify(cd.from)} and ${JSON.stringify(cd.to)})`);
			else if (cd.from < cd.to) out.push(`clock.countdown counts down: from (${cd.from}) must be at least to (${cd.to})`);
		}
	}
	if (c.paused !== undefined && typeof c.paused !== 'boolean') out.push('clock.paused must be true or false');
	else if (c.paused === true && c.countdown === undefined) out.push('clock.paused marks a countdown: add countdown, or remove paused');
	return out;
};
