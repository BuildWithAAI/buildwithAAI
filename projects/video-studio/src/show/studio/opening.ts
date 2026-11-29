/**
 * The camera runs of a news Short (pure; round C2 repair 2). A Short scene may change camera inside itself, so a phone
 * viewer never watches one card, or one static single, for long:
 *  - open      the Short's first card scene opens on the hosts (the Zoo single for a headline, its lower third carrying
 *              the title meanwhile; else the two-shot), cuts to the board, holds the picture V_HERO_HOLD frames, and
 *              only then does the card enter (a cut and a card entrance never land together);
 *  - cutaway   the board (its picture, then its card) is never on longer than CARD_RUN_MAX frames in a row (across
 *              scenes), once its card has read NEW_CARD_READ frames: the Short cuts to the two-shot for CUTAWAY frames
 *              (the card is not drawn meanwhile) and back to the card;
 *  - picture   a hosts scene longer than HOST_RUN_MAX cuts to the board (the story picture, no card) for V_HERO_HOLD
 *              frames, or to the other hosts camera when the scene has no story picture;
 *  - end       a Short whose last scene ends on a card ends on the two-shot (END_HOLD frames, the card gone).
 * Every cut keeps CUT_GAP frames from a card entrance and MIN_RUN frames from the next cut. The studio, the picture,
 * the tag and DEVELOPING stay the scene's own; only the camera, the card and the furniture slots differ.
 */
import type {ShowSegment} from '../types.ts';
import type {ShowSpan} from '../timing.ts';
import type {CameraSlots, CameraSpec, PlannedScene, TopicId} from './types.ts';
import {HOME_TOPIC} from './types.ts';
import {STUDIO_SPECS} from './registry.ts';
import {V_HERO_HOLD} from './wipe.ts';
import {ENTER_FRAMES} from '../graphics/theme.ts';

/** A Short's board (no host in shot) stays on at most this long in a row (7 s) before the hosts cut in. */
export const CARD_RUN_MAX = 210;
/** A cutaway to the hosts during a long card (1.6 s). */
export const CUTAWAY = 48;
/** A hosts scene longer than this (8 s) cuts away once. */
export const HOST_RUN_MAX = 240;
/** The two-shot a Short ends on when its last scene ends on a card. */
export const END_HOLD = 45;
/** A camera cut and a card entrance are never closer than this (frames). */
export const CUT_GAP = 12;
/** Every run of a camera lasts at least this long (frames). */
export const MIN_RUN = 36;
/** A card reads this long (3 s, from the cut or its entrance) before a cutaway. */
export const NEW_CARD_READ = 90;

export type RunKind = 'scene' | 'open' | 'cutaway' | 'picture' | 'end';
/** One camera run of a scene, from scene-local frame `from` to the next run. `card`: the scene's card layer is drawn. */
export type CamRun = {from: number; cam: CameraSpec; slots: CameraSlots | null; card: boolean; kind: RunKind};

/**
 * What the runs need of a planned scene (ScenePlan satisfies it); items and meter are scene-local reveal frames. `cuts`
 * (C4, a news Short with timeline words): the scene-local sentence boundaries (and the closing pause) a cut may land
 * on; `soft`: the clause boundaries (after a comma, colon or semicolon) used only inside one long sentence; `named`:
 * the frames of the sentences that name the card, which no cutaway may cover. Without them the runs are timed as before.
 */
export type RunScene = PlannedScene & {staging: {topic: TopicId}; reveals?: {card: number; items: number[]; meter: number | null}; runs?: CamRun[]; cuts?: number[]; soft?: number[]; named?: Array<[number, number]>};

/** C4: with sentence boundaries, a Short's cutaway and the shot it returns to each last at least this long (2 s). */
export const V_MIN_SHOT = 60;
/** C4: a cutaway at sentence boundaries lasts at most this long (5 s) before it returns to the card. */
export const V_CUTAWAY_MAX = 150;

/**
 * A hosts camera of the scene's studio: the scene's own role for the opening (a headline opens on the Zoo single);
 * else the two-shot or the Zoo single whatever the segment (every news studio's Zoo single is its headline camera).
 */
const hostsCam = (c: CameraSpec, intent: 'two' | 'zoo' | 'own', seg: ShowSegment, topic: TopicId): {cam: CameraSpec; slots: CameraSlots | null} => {
	const spec = STUDIO_SPECS[c.studio];
	const cam = intent === 'own' ? spec.camera('vertical', 'two', {seg, topic, hasCard: false}) : spec.camera('vertical', intent, {seg: intent === 'zoo' ? 'headline' : 'desk', topic, hasCard: false});
	return {cam, slots: spec.slots('vertical', cam)};
};
const boardCam = (c: CameraSpec, seg: ShowSegment, topic: TopicId): {cam: CameraSpec; slots: CameraSlots | null} => {
	const spec = STUDIO_SPECS[c.studio];
	const cam = spec.camera('vertical', 'none', {seg, topic, hasCard: true});
	return {cam, slots: spec.slots('vertical', cam)};
};

/** A news Short scene on the board with a card (no hosts in shot). */
const onBoard = (p: PlannedScene): boolean => p.cam.format === 'vertical' && p.cam.studio !== 'podcast' && !p.cam.full && p.cam.cast.length === 0 && p.hasCard;
const newsShort = (p: PlannedScene): boolean => p.cam.format === 'vertical' && p.cam.studio !== 'podcast' && !p.cam.full;

/**
 * The latest start s in [lo, hi] for a cutaway of `len` frames that hides no item reveal (6 frames of margin), or hi
 * when every start would hide one (the item is then simply there when the card comes back); null when lo > hi.
 */
const pickStart = (lo: number, hi: number, len: number, cues: number[]): number | null => {
	if (lo > hi) return null;
	for (let s = hi; s >= lo; s--) if (!cues.some((c) => c >= s - 6 && c <= s + len + 6)) return s;
	return hi;
};

const runsMemo = new WeakMap<object, CamRun[][]>();

/** The camera runs of every scene (parallel to spans); podcast scenes have one run, the scene's own; a landscape news scene its planned runs. */
export const shortRunsAll = (spans: ShowSpan[], scenes: RunScene[]): CamRun[][] => {
	const memo = runsMemo.get(scenes);
	if (memo && memo.length === scenes.length) return memo;
	const out: CamRun[][] = [];
	// frames without a host in shot at the end of the previous scene (the board: its picture, then its card)
	let carry = 0;
	// C4: frames a cutaway begun in the previous scene's closing pause still needs here
	let spill = 0;
	scenes.forEach((p, k) => {
		const span = spans[k];
		const dur = span.durationInFrames;
		const seg = span.segment;
		const topic = p.staging.topic;
		const own: CamRun = {from: 0, cam: p.cam, slots: p.slots, card: true, kind: 'scene'};
		if (!newsShort(p)) {
			// a landscape news scene keeps the runs the plan gave it (studio/pacing.ts landRuns)
			out.push(p.runs ?? [own]);
			carry = 0;
			return;
		}
		const runs: CamRun[] = [own];
		const spillIn = spill;
		spill = 0;
		const cues = [...(p.reveals?.items ?? []), ...(p.reveals?.meter !== null && p.reveals?.meter !== undefined ? [p.reveals.meter] : [])];
		if (onBoard(p)) {
			const enter = p.cardEnterAt;
			if (k === 0 && enter !== null) {
				// open: the hosts, then the board holding the picture, then the card
				const until = Math.max(MIN_RUN, enter - V_HERO_HOLD);
				if (until <= enter - CUT_GAP) {
					const h = hostsCam(p.cam, 'own', seg, topic);
					runs.unshift({from: 0, ...h, card: false, kind: 'open'});
					runs[1] = {...own, from: until};
				}
			}
			// C4: a cutaway that began in the closing pause of the scene before carries on here until it has lasted
			// V_MIN_SHOT, to this scene's first clause or sentence boundary after that
			if (spillIn > 0 && runs[0].kind !== 'open') {
				const r = [...(p.cuts ?? []), ...(p.soft ?? [])].sort((x, y) => x - y).find((x) => x >= spillIn && x <= dur - V_MIN_SHOT) ?? (spillIn <= dur - V_MIN_SHOT ? spillIn : null);
				if (r !== null) {
					runs.unshift({from: 0, ...hostsCam(p.cam, 'two', seg, topic), card: false, kind: 'cutaway'});
					runs[1] = {...own, from: r};
				}
			}
			// the board's run so far: it continues the run of the scene before it (an opening starts it at its cut)
			let runStart = runs[0].kind === 'open' || runs[0].kind === 'cutaway' ? runs[1].from : -carry;
			// the earliest cut: clear of the scene's own cut and of the card's entrance
			// (a card reads for NEW_CARD_READ frames first, from the cut or from its entrance)
			let earliest = enter === null ? NEW_CARD_READ : enter + NEW_CARD_READ;
			const cap = dur - MIN_RUN - CUTAWAY;
			for (let n = 0; n < 20 && runStart + CARD_RUN_MAX < dur; n++) {
				const h = hostsCam(p.cam, 'two', seg, topic);
				if (p.cuts) {
					// C4: cut away and back only between sentences (or, inside one long sentence, at a clause), never over a
					// sentence that names the card, each shot at least V_MIN_SHOT; a return that would be shorter stays on the
					// hosts to the scene's end, and a cutaway in the scene's closing pause carries on into the next scene
					const want = runStart + CARD_RUN_MAX;
					const clear = (x: number): boolean => enter === null || x <= enter - CUT_GAP || x >= enter + ENTER_FRAMES + CUT_GAP;
					const unnamed = (t0: number, t1: number): boolean => !(p.named ?? []).some(([f, e]) => t0 < e + 4 && t1 > f - 4);
					const lo = Math.max(earliest, want - 90, CUT_GAP);
					const pick = (xs: number[]): number | null => {
						const ok = xs.filter((x) => x >= lo && x <= dur - 6 && clear(x) && unnamed(x, Math.min(dur, x + V_MIN_SHOT)));
						return ok.length ? ok.reduce((m, x) => (Math.abs(x - want) < Math.abs(m - want) ? x : m)) : null;
					};
					const t = pick(p.cuts) ?? pick(p.soft ?? []);
					if (t === null) break;
					runs.push({from: t, ...h, card: false, kind: 'cutaway'});
					if (t > dur - V_MIN_SHOT) {
						spill = V_MIN_SHOT - (dur - t);
						runStart = dur;
						break;
					}
					const back = [...p.cuts, ...(p.soft ?? [])].sort((x, y) => x - y).find((x) => x >= t + V_MIN_SHOT && x <= t + V_CUTAWAY_MAX && dur - x >= V_MIN_SHOT && clear(x) && unnamed(t, x));
					if (back === undefined) {
						runStart = dur;
						break;
					}
					runs.push({...own, from: back});
					runStart = back;
					earliest = runStart + V_MIN_SHOT;
					continue;
				}
				const hi = Math.min(Math.max(runStart + CARD_RUN_MAX, earliest), cap);
				const s = pickStart(Math.max(earliest, runStart + CARD_RUN_MAX - 90), hi, CUTAWAY, cues);
				if (s === null) break;
				runs.push({from: s, ...h, card: false, kind: 'cutaway'}, {...own, from: s + CUTAWAY});
				runStart = s + CUTAWAY;
				earliest = runStart + MIN_RUN;
			}
			carry = Math.max(0, dur - Math.max(runStart, 0));
			// end: the last scene of the Short ends on the two-shot once the card has been up long enough
			if (k === scenes.length - 1) {
				const at = dur - END_HOLD;
				const fin = runs[runs.length - 1];
				const prev = runs[runs.length - 2];
				// a cutaway close to the end stays on to the end, rather than cut back to the card for under 45 frames
				if (prev?.kind === 'cutaway' && fin.card && dur - fin.from < END_HOLD + 45) {
					runs.pop();
					runs[runs.length - 1] = {...prev, kind: 'end'};
				} else if (fin.card && at - fin.from >= 45 && (enter === null || at >= enter + ENTER_FRAMES + CUT_GAP)) runs.push({from: at, ...hostsCam(p.cam, 'two', seg, topic), card: false, kind: 'end'});
			}
		} else {
			carry = 0;
			// C5 (L3): a picture change behind the hosts camera the scene before ended on lands on a cut: the scene opens
			// on the other hosts camera (its new picture, tag and source from the cut) and cuts back to its own at the first
			// sentence boundary after V_MIN_SHOT, clear of its card's entrance (as landscape pictureCut); a scene with no
			// such boundary stays on the other camera when it has no card to show
			const before = k > 0 ? out[k - 1] : null;
			if (before && p.cam.cast.length > 0 && scenes[k - 1].staging.topic !== topic && before[before.length - 1].cam.id === p.cam.id) {
				const alt = hostsCam(p.cam, p.cam.cast.length === 2 ? 'zoo' : 'two', seg, topic);
				const enter = p.hasCard ? (p.reveals?.card ?? 0) : null;
				const back = [...(p.cuts ?? []), ...(p.soft ?? [])].sort((x, y) => x - y).find((x) => x >= V_MIN_SHOT && dur - x >= MIN_RUN && (enter === null || x <= enter - CUT_GAP || x >= enter + ENTER_FRAMES + CUT_GAP));
				if (alt.cam.id !== p.cam.id && back !== undefined) runs.unshift({from: 0, ...alt, card: false, kind: 'picture'}, {...own, from: back});
				else if (alt.cam.id !== p.cam.id && !p.hasCard) runs[0] = {from: 0, ...alt, card: false, kind: 'picture'};
				if (runs.length > 1 && runs[runs.length - 1] === own) runs.pop();
			}
			// picture: a long hosts scene cuts away once, near its middle (the board shows the story picture)
			if (p.cam.cast.length > 0 && dur > HOST_RUN_MAX) {
				const len = V_HERO_HOLD;
				const mid = Math.min(Math.max(120, Math.round(dur / 2 - len / 2)), dur - len - MIN_RUN);
				// C4: on the sentence boundary nearest the middle when the scene has one in reach
				const near = (p.cuts ?? []).filter((b) => b >= MIN_RUN && b <= dur - len - V_MIN_SHOT && Math.abs(b - mid) <= 90);
				const s = near.length ? near.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)) : mid;
				const enter = p.hasCard ? (p.reveals?.card ?? 0) : null;
				if (s >= MIN_RUN && (runs.length === 1 || s >= runs[runs.length - 1].from + V_MIN_SHOT) && (enter === null || s >= enter + ENTER_FRAMES + CUT_GAP)) {
					const h = topic !== HOME_TOPIC ? boardCam(p.cam, seg, topic) : hostsCam(p.cam, p.cam.cast.length === 2 ? 'zoo' : 'two', seg, topic);
					if (h.cam.id !== p.cam.id) runs.push({from: s, ...h, card: false, kind: 'picture'}, {...own, from: s + len});
				}
			}
		}
		out.push(runs);
	});
	runsMemo.set(scenes, out);
	return out;
};

/** Scene k's camera runs. */
export const shortRuns = (spans: ShowSpan[], scenes: RunScene[], k: number): CamRun[] => shortRunsAll(spans, scenes)[k];

/** The run of scene k on screen at scene-local frame `local`. */
export const runAt = (spans: ShowSpan[], scenes: RunScene[], k: number, local: number): CamRun => {
	const runs = shortRuns(spans, scenes, k);
	let r = runs[0];
	for (const x of runs) if (x.from <= local) r = x;
	return r;
};
