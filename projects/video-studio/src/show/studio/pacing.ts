/**
 * Pacing of the news cameras (pure; round C3). No camera holds longer than HOLD_MAX with nothing changing on screen:
 *  - Sentences come from the scene's timeline words (a word ending in . ! or ? closes one); camera changes land only in
 *    the pause between two sentences, never inside one, and never in a sentence that names what is on the card
 *    (NAMES_CARD: "the meter shows ...": the viewer must see it while Zoo says it).
 *  - Landscape (landRuns): a scene whose staging put it on a single after a studio change (the hosted Scam of the
 *    Week) opens on the studio's establishing camera; then every stretch with nothing changing (between a card or plate
 *    entrance, a node, bullet or row, a meter, a cut) longer than HOLD_MAX gets a cutaway at a sentence boundary:
 *    to Badger's close-up when one of his reactions falls in it, else to the studio's other hosts camera (the two-shot
 *    from a single, the Zoo single from the two-shot). A cutaway hides the card (it comes back whole) and keeps the
 *    lower third. Every cutaway and the run after it last at least LAND_MIN_RUN (a Badger shot reads for 2 s), and a cut
 *    keeps CUT_GAP from any entrance. The D21 opening (plan.openingCam: a studio change that would jump Zoo across the
 *    frame) is the exception: it lasts exactly the story picture's hold before the card (HERO_HOLD, 1.2 s), and in a
 *    scene under 2 * LAND_MIN_RUN the run after it is shorter than LAND_MIN_RUN, because dropping it would bring the
 *    jump back.
 *  - holdIssues: the `pacing.hold` warning for any run (either format) that still holds longer than HOLD_WARN.
 */
import type {TimelineWord} from '../../episode/types.ts';
import {msToFrame} from '../../episode/motion.ts';
import type {Issue, ShowSegment} from '../types.ts';
import type {CameraSpec, StudioSpec, TopicId} from './types.ts';
import {CUT_GAP, type CamRun} from './opening.ts';
import {ENTER_FRAMES} from '../graphics/theme.ts';

/** No camera holds longer than this (8 s) with nothing changing on screen. */
export const HOLD_MAX = 240;
/** `pacing.hold` warns above this (8.5 s): "about 8 seconds", so a single 8.2 s sentence is not flagged. */
export const HOLD_WARN = 255;
/** A planned cut comes about this long (6 s) into a static stretch. */
export const HOLD_TARGET = 180;
/** Every landscape cutaway, and the run it returns to, lasts at least this long (2 s; a Badger reaction shot too). */
export const LAND_MIN_RUN = 60;
/** A cutaway lasts about this long (2.5 s) unless a sentence boundary ends it sooner. */
export const LAND_CUTAWAY = 75;
/** A studio change opened on the establishing camera holds it at least this long (2 s). */
export const ESTABLISH_MIN = 60;

/** Words that point at what is on screen: a sentence that says one is never cut away from. */
export const NAMES_CARD = /\b(meter|card|chart|diagram|list|steps|graphic|figures?)\b/i;

/** One sentence of a scene: scene-local frames of its first word's start and its last word's end, and its text. */
export type Sentence = {from: number; to: number; text: string};

export const sentencesOf = (words: TimelineWord[], fps: number): Sentence[] => {
	const out: Sentence[] = [];
	let cur: TimelineWord[] = [];
	const close = () => {
		if (!cur.length) return;
		out.push({from: msToFrame(cur[0].startMs, fps), to: msToFrame(cur[cur.length - 1].endMs, fps), text: cur.map((w) => w.text).join(' ')});
		cur = [];
	};
	for (const w of words) {
		cur.push(w);
		if (/[.!?]["'”’)\]]*$/.test(w.text.trim())) close();
	}
	close();
	return out;
};

/** A sentence boundary: the frame in the middle of the pause between two sentences, and whether either names the card. */
export type Boundary = {at: number; namesCard: boolean};
export const boundariesOf = (s: Sentence[]): Boundary[] =>
	s.slice(1).map((n, i) => ({at: Math.round((s[i].to + n.from) / 2), namesCard: NAMES_CARD.test(s[i].text) || NAMES_CARD.test(n.text)}));

export type LandRunInput = {
	dur: number;
	seg: ShowSegment;
	topic: TopicId;
	own: CameraSpec;
	spec: StudioSpec;
	/** Scene-local frames where something changes on screen (entrances, items, meter); the scene's first frame counts. */
	events: number[];
	/** Scene-local entrance frames (card, plate) a cut keeps CUT_GAP before and ENTER_FRAMES + CUT_GAP after. */
	entrances: number[];
	/** The card's entrance (scene-local), or null when the scene has no card. */
	card: number | null;
	sentences: Sentence[];
	/** Badger's reactions in this scene (scene-local start and hold). */
	beats: Array<{at: number; hold: number}>;
	/** The scene opens on another camera until `until` (plan.openingCam), or null. */
	opening: {cam: CameraSpec; until: number} | null;
	/** Open on the establishing camera: a studio change onto a staged single (resolve.ts, the hosted Scam of the Week). */
	establish: boolean;
	/**
	 * C4: the picture behind the hosts changes at this scene's cut while the camera would hold (a backdrop change inside
	 * one studio): the scene opens on the studio's other hosts camera, so the change lands on a camera cut, with no
	 * crossing bar and no card vanishing on a held shot.
	 */
	pictureCut?: boolean;
	/** Round D: frames this camera already showed a host with a card before the scene's first frame (same camera, card carried). */
	carry?: number;
};

const camOf = (spec: StudioSpec, intent: 'wide' | 'zooR' | 'badgerC', seg: ShowSegment, topic: TopicId): CameraSpec => spec.camera('landscape', intent, {seg, topic, hasCard: false});

/** The other hosts camera of a run: the Zoo single from a two-shot, the two-shot from a single (null when the studio has none). */
const otherHosts = (i: LandRunInput): CameraSpec | null => {
	const c = i.own.cast.length === 2 ? camOf(i.spec, 'zooR', i.seg, i.topic) : camOf(i.spec, 'wide', i.seg, i.topic);
	return c.full || c.id === i.own.id || !c.cast.includes('zoo') ? null : c;
};
const badgerCam = (i: LandRunInput): CameraSpec | null => {
	const c = camOf(i.spec, 'badgerC', i.seg, i.topic);
	return c.full || c.id === i.own.id || c.cast.length !== 1 || c.cast[0] !== 'badger' ? null : c;
};

/** True when a cut at frame t keeps CUT_GAP from every entrance (before it, and after it has landed). */
const clearOfEntrances = (t: number, entrances: number[]): boolean => entrances.every((e) => t <= e - CUT_GAP || t >= e + ENTER_FRAMES + CUT_GAP);

/** The establishing cut: the first sentence boundary from ESTABLISH_MIN on, CUT_GAP before the card (null: no room). */
export const establishUntil = (i: Pick<LandRunInput, 'dur' | 'card' | 'sentences'>): number | null => {
	const limit = i.card !== null ? i.card - CUT_GAP : i.dur - LAND_MIN_RUN;
	if (limit < ESTABLISH_MIN) return null;
	const b = boundariesOf(i.sentences).find((x) => x.at >= ESTABLISH_MIN && x.at <= limit);
	return b ? b.at : limit;
};

/** The camera runs of a landscape news scene (one run, the scene's own, when nothing holds too long). */
export const landRuns = (i: LandRunInput): CamRun[] => {
	const own: CamRun = {from: 0, cam: i.own, slots: i.spec.slots('landscape', i.own), card: true, kind: 'scene'};
	if (i.own.full || !i.own.cast.length) return [own];
	const runs: CamRun[] = [own];
	let start = 0;
	const est = i.establish && !i.opening ? camOf(i.spec, 'wide', i.seg, i.topic) : null;
	if (i.opening) {
		runs.unshift({from: 0, cam: i.opening.cam, slots: i.spec.slots('landscape', i.opening.cam), card: false, kind: 'open'});
		runs[1] = {...own, from: i.opening.until};
		start = i.opening.until;
	} else {
		const cam = est && est.cast.length === 2 && est.id !== i.own.id ? est : i.pictureCut ? otherHosts(i) : null;
		const until = cam ? establishUntil(i) : null;
		if (cam && until !== null) {
			runs.unshift({from: 0, cam, slots: i.spec.slots('landscape', cam), card: false, kind: 'open'});
			runs[1] = {...own, from: until};
			start = until;
		}
	}
	const bounds = boundariesOf(i.sentences).filter((b) => !b.namesCard && clearOfEntrances(b.at, i.entrances));
	const events = [...new Set([...i.events, start])].filter((e) => e >= start).sort((a, b) => a - b);
	// static stretches [g0, g1) between consecutive events (and the scene end)
	const marks = [...events, i.dur];
	for (let n = 0; n + 1 < marks.length; n++) {
		const g1 = marks[n + 1];
		let s = marks[n];
		for (let guard = 0; guard < 20 && g1 - s > HOLD_MAX; guard++) {
			// a Badger reaction in reach: his close-up, from just before it until it has played (at least LAND_MIN_RUN)
			const bc = badgerCam(i);
			const beat = bc ? i.beats.find((b) => b.at - 6 >= s + LAND_MIN_RUN && b.at - 6 <= s + HOLD_MAX && clearOfEntrances(b.at - 6, i.entrances)) : undefined;
			let t: number;
			let u: number;
			let cam: CameraSpec | null;
			if (bc && beat) {
				t = beat.at - 6;
				u = Math.max(t + LAND_MIN_RUN, beat.at + beat.hold + 6);
				cam = bc;
			} else {
				// the sentence boundary nearest HOLD_TARGET into the stretch whose cutaway fits: back at the next boundary that
				// keeps it LAND_MIN_RUN..2*LAND_CUTAWAY long, else after LAND_CUTAWAY, with LAND_MIN_RUN left before the next
				// change; in the scene's last stretch with no card up it may stay on to the scene's end
				const fit = (t0: number): number | null => {
					const back = bounds.find((b) => b.at >= t0 + LAND_MIN_RUN && b.at <= t0 + 2 * LAND_CUTAWAY && b.at <= g1 - LAND_MIN_RUN);
					if (back) return back.at;
					if (t0 + LAND_CUTAWAY <= g1 - LAND_MIN_RUN && clearOfEntrances(t0 + LAND_CUTAWAY, i.entrances)) return t0 + LAND_CUTAWAY;
					const cardUp = i.card !== null && t0 >= i.card;
					return g1 === i.dur && !cardUp && i.dur - t0 >= LAND_MIN_RUN ? i.dur : null;
				};
				let cands = bounds.filter((b) => b.at >= s + LAND_MIN_RUN && b.at <= s + HOLD_MAX && fit(b.at) !== null);
				// no boundary in reach: the first later one that fits (a late cut beats none)
				if (!cands.length) cands = bounds.filter((b) => b.at > s + HOLD_MAX && fit(b.at) !== null).slice(0, 1);
				if (!cands.length) break;
				t = cands.reduce((a, b) => (Math.abs(b.at - (s + HOLD_TARGET)) < Math.abs(a.at - (s + HOLD_TARGET)) ? b : a)).at;
				u = fit(t) as number;
				cam = otherHosts(i);
			}
			if (!cam || u > g1 || (u < i.dur && (u > g1 - LAND_MIN_RUN || !clearOfEntrances(u, i.entrances)))) break;
			// the cold open's kicker is a label, not a card: it stays up through the cutaway
			runs.push({from: t, cam, slots: i.spec.slots('landscape', cam), card: i.seg === 'coldOpen', kind: 'cutaway'});
			if (u < i.dur) runs.push({...own, from: u});
			s = u;
		}
	}
	runs.sort((a, b) => a.from - b.from);
	capCardRuns(i, runs, bounds);
	return runs;
};

/**
 * Round D (round C's open art finding: one Zoo single with its card for 15.3 s): a host camera with the card up never
 * holds longer than HOLD_MAX, even when bullets keep arriving. The run gets a cutaway at a sentence boundary that does
 * not name the card and keeps CUT_GAP from every entrance; no item enters while the cutaway hides the card (so every
 * bullet still rises on screen) where such a window exists, and the cutaway and the return each last at least LAND_MIN_RUN.
 * A shot that began in the scene before (the same camera, its card carried over the cut) counts from its start (carry). Badger's close-up when
 * one of his reactions falls in the window, else the studio's other hosts camera.
 */
const capCardRuns = (i: LandRunInput, runs: CamRun[], bounds: Boundary[]): void => {
	if (i.card === null || i.seg === 'coldOpen') return;
	const card = i.card;
	for (let guard = 0; guard < 12; guard++) {
		let changed = false;
		for (let n = 0; n < runs.length && !changed; n++) {
			const r = runs[n];
			if (r.kind !== 'scene') continue;
			const end = n + 1 < runs.length ? runs[n + 1].from : i.dur;
			// the shot may have begun in the scene before (the same camera, its card carried on: it is up from frame 0)
			// (a card that enters later than CUT_GAP leaves a stretch with no card: the shot of a host and a card starts again)
			const already = r.from === 0 && card <= CUT_GAP ? (i.carry ?? 0) : 0;
			const s0 = already > 0 ? 0 : Math.max(r.from, card + ENTER_FRAMES);
			if (end - s0 + already <= HOLD_MAX) continue;
			const lo = s0 + Math.max(CUT_GAP, LAND_MIN_RUN - already);
			const target = Math.max(lo, s0 + HOLD_TARGET - already);
			// a carried shot that a cutaway already ends: the cutaway starts on the scene's first frame instead
			if (already > 0 && n + 1 < runs.length && runs[n + 1].kind === 'cutaway' && (n + 2 < runs.length ? runs[n + 2].from : i.dur) <= 2 * LAND_CUTAWAY + LAND_MIN_RUN) {
				runs.splice(n, 2, {...runs[n + 1], from: 0});
				changed = true;
				continue;
			}
			const quiet = (a: number, b: number) => !i.events.some((e) => e > a - 6 && e < b + 6);
			const options: Array<{t: number; u: number; quiet: boolean}> = [];
			// a shot carried over the scene cut may cut away on the scene's own first frame (the card is already up, so
			// nothing enters there), back at the first boundary that gives the cutaway LAND_MIN_RUN
			if (already > 0) {
				const back = bounds.find((x) => x.at >= LAND_MIN_RUN && x.at <= 2 * LAND_CUTAWAY && x.at <= end - LAND_MIN_RUN && clearOfEntrances(x.at, i.entrances));
				if (back) options.push({t: 0, u: back.at, quiet: quiet(0, back.at)});
			}
			for (const b of bounds) {
				const t = b.at;
				if (t < lo || t > end - 2 * LAND_MIN_RUN) continue;
				const back = bounds.find((x) => x.at >= t + LAND_MIN_RUN && x.at <= t + 2 * LAND_CUTAWAY && x.at <= end - LAND_MIN_RUN);
				const u = back ? back.at : t + LAND_CUTAWAY <= end - LAND_MIN_RUN && clearOfEntrances(t + LAND_CUTAWAY, i.entrances) ? t + LAND_CUTAWAY : null;
				if (u !== null) options.push({t, u, quiet: quiet(t, u)});
			}
			// prefer a window where no item enters while the card is hidden; else accept one (the item is simply there when
			// the card comes back): a shot over 8 s is the worse fault
			const pool = options.some((o) => o.quiet) ? options.filter((o) => o.quiet) : options;
			if (!pool.length) continue;
			const best = pool.reduce((a, b) => (Math.abs(b.t - target) < Math.abs(a.t - target) ? b : a));
			const bc = badgerCam(i);
			const beat = bc && i.beats.some((b) => b.at >= best.t && b.at + b.hold <= best.u) ? bc : null;
			const cam = beat ?? otherHosts(i);
			if (!cam) return;
			const away: CamRun = {from: best.t, cam, slots: i.spec.slots('landscape', cam), card: false, kind: 'cutaway'};
			if (best.t === r.from) runs.splice(n, 1, away, {...r, from: best.u});
			else runs.splice(n + 1, 0, away, {...r, from: best.u});
			changed = true;
		}
		if (!changed) return;
	}
};

/**
 * Round D: `pacing.cardHold`, a run that shows a host with the scene's card up longer than HOLD_WARN (the cap above found
 * no sentence boundary to cut at): the writer should break the line or split the card.
 */
export const cardHoldIssues = (sceneId: string, dur: number, runs: CamRun[], card: number | null, fps: number, carry = 0): Issue[] => {
	if (card === null) return [];
	const out: Issue[] = [];
	runs.forEach((r, n) => {
		if (!r.card || r.cam.full || r.cam.cast.length === 0) return;
		const end = n + 1 < runs.length ? runs[n + 1].from : dur;
		// round D repair: a shot carried over the scene cut (the same camera, the card already up: landRuns' carry) counts
		// from its start in the scene before, so a carried hold warns too
		const already = n === 0 && r.from === 0 && card <= CUT_GAP ? carry : 0;
		const held = end - Math.max(r.from, card) + already;
		if (held > HOLD_WARN) out.push({level: 'warning', code: 'pacing.cardHold', where: sceneId, msg: `the ${r.cam.id} camera shows a host and the card for ${(held / fps).toFixed(1)} s in one shot (about ${HOLD_MAX / fps} s at most): give the line a sentence break or split the card`});
	});
	return out;
};

/**
 * `pacing.hold`: every run of a news scene that holds one camera longer than HOLD_WARN with nothing changing on screen
 * (events: scene-local frames where something enters; a cut starts a new run).
 */
export const holdIssues = (sceneId: string, dur: number, runs: CamRun[], events: number[], fps: number): Issue[] => {
	const out: Issue[] = [];
	runs.forEach((r, n) => {
		const end = n + 1 < runs.length ? runs[n + 1].from : dur;
		const marks = [r.from, ...events.filter((e) => e > r.from && e < end), end].sort((a, b) => a - b);
		const worst = Math.max(...marks.slice(1).map((m, j) => m - marks[j]));
		if (worst > HOLD_WARN)
			out.push({level: 'warning', code: 'pacing.hold', where: sceneId, msg: `the ${r.cam.id} camera holds ${(worst / fps).toFixed(1)} s with nothing changing on screen (about ${HOLD_MAX / fps} s at most): give the scene a sentence break, a card or a shorter line`});
	});
	return out;
};
