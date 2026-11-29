/**
 * The show's performance plan (pure): one plan for the whole render, in composition frames.
 *  - Shots: each segment's camera per format (layout/shots.ts). Hard cuts between scenes; no mid-scene inserts, so a
 *    graphic never flickers away. A punchline reaction shot is its own silent `beat` scene in the storyboard.
 *  - Zoo: the episode engine's scheduler (src/episode/perf/zoo.ts) run once over the whole render: his mouth is the
 *    timeline's per-frame mouth track (visemes from the voice step), natural blinks, head accents on stressed words,
 *    point gestures at diagrams and tip cards (landscape), 2-frame eye darts to graphics and to Badger. His expression
 *    changes only on cuts (ART_GUIDE CH5). During a Badger beat he holds still: no blink (MO17).
 *  - Badger: beats after Zoo's lines (perf/badger.ts).
 *  - Studios (SPEC §7.3): each scene's camera comes from its staged studio (studio/registry.ts); gestures, glances,
 *    push-ins and Badger's visibility are keyed on the camera's flags, never on shot names, so the podcast set plans
 *    exactly as before. News mode adds the staged hasCard (a headline has a card only with `rekt`), the held story
 *    picture (cardEnterAt, D20) and plan-time warnings (plan.issues: staging.heroShort).
 */
import type {Expression, MouthShape} from '../../characters/types';
import type {Timeline, TimelineWord} from '../../episode/types.ts';
import {scheduleZoo, zooAt, type Gesture, type Glance, type ZooSchedule} from '../../episode/perf/zoo.ts';
import {EASE, frameToMs, msToFrame, rand} from '../../episode/motion.ts';
import type {BadgerReaction, Format, Issue, ShowScene, ShowSegment, ShowStoryboard} from '../types.ts';
import type {ShowSpan} from '../timing.ts';
import {list, SEGMENT_SPECS, str} from '../segments.ts';
import {FRAME, type ShotName} from '../layout/shots.ts';
import {ZOO_HEAD} from '../layout/stage.ts';
import type {CameraSlots, CameraSpec, SceneStaging, Staged} from '../studio/types.ts';
import {HOME_TOPIC} from '../studio/types.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {CARD_MIN_UP, HERO_HOLD, WIPE_FRAMES} from '../studio/wipe.ts';
import {heroShortIssues} from '../studio/heroTime.ts';
import {ENTER_FRAMES} from '../graphics/theme.ts';
import {NODE_SETTLE} from '../diagram/layout.ts';
import {scenePublishers} from '../sources.ts';
import {lineEndMs} from './lines.ts';
import {sceneReveals, type Reveals} from './reveals.ts';
import {badgerAt, REACTION_HOLD, scheduleBadger, type BadgerSchedule, type Beat} from './badger.ts';
import type {BadgerState, ZooState} from './state.ts';

/** Each segment's camera, per format. */
export const BASE_SHOT: Record<Format, Record<ShowSegment, ShotName>> = {
	landscape: {
		coldOpen: 'wide',
		headline: 'zooR',
		howItWorked: 'zooL',
		badgerRedFlag: 'badgerR',
		zooOneFix: 'zooL',
		scamOfTheWeek: 'none',
		correction: 'zooR',
		sources: 'none',
		outroEndScreen: 'wideL',
		beat: 'badgerC',
		desk: 'wide',
	},
	vertical: {
		coldOpen: 'two',
		headline: 'two',
		howItWorked: 'none',
		badgerRedFlag: 'badger',
		zooOneFix: 'zoo',
		scamOfTheWeek: 'two',
		correction: 'zoo',
		sources: 'two',
		outroEndScreen: 'two',
		beat: 'badger',
		desk: 'two',
	},
};

/** Zoo's expression per segment unless the storyboard sets zoo.expression. Deadpan by default; worried for a correction. */
export const DEFAULT_EXPRESSION: Record<ShowSegment, Expression> = {
	coldOpen: 'neutral',
	headline: 'neutral',
	howItWorked: 'neutral',
	badgerRedFlag: 'neutral',
	zooOneFix: 'neutral',
	scamOfTheWeek: 'neutral',
	correction: 'worried',
	sources: 'neutral',
	outroEndScreen: 'happy',
	beat: 'neutral',
	desk: 'neutral',
};

const STORYBOARD_REACTION: Record<string, BadgerReaction> = {neutral: 'slowBlink', worried: 'earsBack', judge: 'judge', lookUp: 'lookUp', happy: 'happy', shocked: 'shocked'};

/** Frames after the end of Zoo's line before Badger reacts: a short moving hold first (MO17). */
export const BEAT_DELAY = 8;
/** A beat scene's reaction starts this many frames after the cut. */
export const BEAT_SCENE_DELAY = 6;
/** Push-ins run only on shots at least this long (MO13: 90-180 f). */
export const PUSH_MIN_FRAMES = 90;
/** A reaction needs this many frames on screen to read (about 0.7 s); a shorter scene tail cannot carry it. */
export const REACTION_MIN_ROOM = 20;

/** Badger is on screen in this camera. */
const camSees = (cam: CameraSpec): boolean => !cam.full && cam.cast.includes('badger');
export const isZooSingle = (cam: CameraSpec): boolean => cam.cast.length === 1 && cam.cast[0] === 'zoo';
export const isBadgerSingle = (cam: CameraSpec): boolean => cam.cast.length === 1 && cam.cast[0] === 'badger';

/**
 * One scene of the plan. `shot` is the intent (staging.intent ?? shotForScene); `cam` is the staged studio's camera
 * for it. `cardEnterAt` is set only where the story picture is held (D20; reveals.card is then that frame);
 * `heroHidden`: a news scene with a card that is not held. Podcast mode: podcast camera, cardEnterAt null, heroHidden
 * false, slots null.
 */
export type ScenePlan = {
	shot: ShotName;
	expression: Expression;
	reveals: Reveals;
	hasCard: boolean;
	cam: CameraSpec;
	staging: SceneStaging;
	cardEnterAt: number | null;
	heroHidden: boolean;
	slots: CameraSlots | null;
};

export type ShowPlan = {
	format: Format;
	fps: number;
	frames: number;
	seed: string;
	spans: ShowSpan[];
	scenes: ScenePlan[]; // parallel to spans
	beats: Beat[];
	zoo: ZooSchedule;
	badger: BadgerSchedule;
	onAirFrom: number;
	/** Plan-time warnings that need cameras (staging.heroShort); [] in podcast mode. */
	issues: Issue[];
};

/** A scene shows a card. In news mode a headline has one only with `rekt` (D9): its title is in the lower third. */
export const hasCard = (sc: ShowScene, seg: ShowSegment, news = false): boolean => {
	if (news && seg === 'headline') return !!sc.rekt;
	if (seg === 'desk') return !!(str(sc, 'title') || list(sc, 'bullets').length || list(sc, 'steps').length || str(sc, 'quote'));
	return !['coldOpen', 'beat'].includes(seg) || (seg === 'coldOpen' && !!str(sc, 'kicker'));
};

/**
 * News: a desk scene with no card copy but an onScreen.button (the weekly writer's closing cta) draws that button as a
 * chip in the cold-open kicker's place, so a sign-off that says "Subscribe" shows it. It is not a card: the camera
 * stays the two-shot and nothing is covered. Podcast mode draws no chip (its renders keep their pixels).
 */
export const deskButton = (sc: ShowScene, seg: ShowSegment, news: boolean): string | null => (news && seg === 'desk' && !hasCard(sc, seg) ? str(sc, 'button') : null);

/**
 * Where the sign-off button chip sits: landscape in the two-shot's kicker place; vertical on the lower third's plate
 * line (clear of the faces and of the story picture above the desk), else the kicker place.
 */
export const buttonChipBox = (format: Format, cam: CameraSpec): {x: number; y: number; w: number; h: number} | null => {
	const spec = STUDIO_SPECS[cam.studio];
	const lt = format === 'vertical' ? spec.slots(format, cam)?.lowerThird : null;
	if (lt) return {x: lt.x, y: lt.edge === 'bottom' ? lt.y - 80 : lt.y, w: 560, h: 80};
	return spec.boxes(format, 'coldOpen', cam).card;
};

export const shotForScene = (format: Format, sc: ShowScene, seg: ShowSegment): ShotName => {
	if (seg === 'desk' && format === 'landscape') return hasCard(sc, seg) ? 'zooR' : 'wide';
	return BASE_SHOT[format][seg];
};

const reactionOf = (sc: ShowScene): BadgerReaction | null => {
	const r = sc.badger?.reaction;
	return r ? (STORYBOARD_REACTION[r] ?? null) : null;
};

/** Badger's beats in one scene (global frames). */
export const sceneBeats = (sc: ShowScene, span: ShowSpan, words: TimelineWord[], reveals: Reveals, fps: number, lang: string): Beat[] => {
	const seg = span.segment;
	const last = span.from + span.durationInFrames - 1;
	const clamp = (f: number) => Math.max(span.from, Math.min(last, f));
	const lineEnd = (after: 'end' | number | string | undefined): number => {
		const ms = lineEndMs(words, after, lang);
		return ms === null ? span.from + BEAT_SCENE_DELAY : span.from + msToFrame(ms, fps) + BEAT_DELAY;
	};
	const beat = (at: number, reaction: BadgerReaction, source: Beat['source'], hold?: number): Beat => ({at: clamp(at), reaction, hold: hold ?? REACTION_HOLD[reaction], sceneId: sc.id, source});
	if (sc.badger?.present === false) return [];
	if (seg === 'beat') {
		const r = sc.badgerBeats?.[0]?.reaction ?? reactionOf(sc) ?? 'judge';
		const hold = sc.badgerBeats?.[0]?.hold ?? Math.max(18, Math.min(REACTION_HOLD[r], span.durationInFrames - BEAT_SCENE_DELAY - 4));
		return [beat(span.from + BEAT_SCENE_DELAY, r, 'beatScene', hold)];
	}
	if (sc.badgerBeats?.length) return sc.badgerBeats.map((b) => beat(lineEnd(b.after), b.reaction, 'badgerBeats', b.hold));
	const r = reactionOf(sc);
	if (r) return [beat(lineEnd('end'), r, 'reaction')];
	if (seg === 'badgerRedFlag') return [beat(span.from + reveals.card + 10, 'judge', 'default'), beat(lineEnd('end'), 'slowBlink', 'default')];
	const d = SEGMENT_SPECS[seg].defaultReaction;
	return d ? [beat(lineEnd('end'), d, 'default')] : [];
};

/** `staged` (studio/resolve.ts stageShow) is parallel to `spans`; without it every scene stages on the podcast set. */
export type PlanInput = {sb: ShowStoryboard; tl: Timeline; spans: ShowSpan[]; format: Format; fps: number; frames: number; seed: string; staged?: Staged};

/** The staging of a scene outside news mode (as resolve.ts stages it). */
const podcastStaging = (sceneId: string): SceneStaging => ({
	sceneId,
	studio: 'podcast',
	topic: HOME_TOPIC,
	category: null,
	tag: null,
	storyKey: null,
	intent: null,
	holdHero: false,
	wipeFrom: null,
	studioChange: false,
	forceCut: false,
	developing: null,
	rule: 'podcast',
});

/**
 * §4.3 step 9 keep rule: a hold candidate keeps the story picture up before its card only on a camera that frames it.
 * Landscape: a headline with `rekt`, the first card scene of its story, an R4 scene, or a single-scene story's scene.
 * Vertical: every candidate with a card.
 */
const holdKept = (o: {staging: SceneStaging; cam: CameraSpec; card: boolean; sc: ShowScene; seg: ShowSegment; firstCard: boolean; single: boolean}): boolean => {
	const {staging, cam, card} = o;
	// the plain wall is not a story picture: nothing to hold before the card
	if (!staging.holdHero || !card || !cam.framesHero || cam.full || staging.topic === HOME_TOPIC) return false;
	if (cam.format === 'vertical') return true;
	return (o.seg === 'headline' && !!o.sc.rekt) || o.firstCard || staging.rule === 'segment' || o.single;
};

/** Frames a card takes to slide in (graphics/parts.tsx Enter reads the same constant). */
export const CARD_IN_FRAMES = ENTER_FRAMES;
/** Scene-local frame of an item that is fully drawn on its card's first frame (a diagram node, a bullet, a row). */
export const ITEM_AT_ONCE = -NODE_SETTLE;
/** News cards that list items: the first item is always drawn with the card frame, so no card lands empty. */
/** News: a correction's "Correct" line is up at most this many frames after its card (about 1 s). */
export const CORRECT_WITHIN = 30;
const ITEM_CARDS: ReadonlySet<ShowSegment> = new Set(['howItWorked', 'desk', 'scamOfTheWeek']);

/**
 * The side a card slides in from. News Shorts: from the right, at its resting height, so a card never crosses the
 * header row above it (the tag and DEVELOPING are drawn over the scenes); otherwise the box's own side.
 */
export const cardEntrySide = <S extends string>(news: boolean, format: Format, boxFrom: S): S | 'right' => (news && format === 'vertical' ? 'right' : boxFrom);

/** True when scene k opens its segment (the previous non-beat scene was another segment; Show.tsx opensSegment). */
export const opensSegmentIn = (spans: ShowSpan[], k: number): boolean => {
	for (let i = k - 1; i >= 0; i--) if (spans[i].segment !== 'beat') return spans[i].segment !== spans[k].segment;
	return true;
};

/**
 * A news card that is simply there from the scene's first frame (no slide): a full-frame card (no picture to show), a
 * Short's first card, or a continuing scene's card that is not held.
 */
export const staticCard = (o: {news: boolean; full: boolean; vertical: boolean; k: number; segmentStart: boolean; held: boolean}): boolean => {
	if (o.held) return false;
	return !o.segmentStart || (o.news && (o.full || (o.vertical && o.k === 0)));
};

/**
 * News card timing, before any hold:
 *  - a Short's first card and a full-frame card are on screen from frame 0 (so a Short never opens on an empty wall
 *    or a lone source line, and a full-frame card never slides over a blank ground);
 *  - an explainer waits for its first node's cue (the picture stays up meanwhile) and lands with it, but stays up at
 *    least CARD_MIN_UP frames. firstItemWithCard then draws the first node with the card frame.
 */
export const newsReveals = (r: Reveals, o: {seg: ShowSegment; cam: CameraSpec; k: number; format: Format; durationInFrames: number}): Reveals => {
	if ((o.format === 'vertical' && o.k === 0) || o.cam.full) return {...r, card: 0};
	if (o.seg !== 'howItWorked' || !r.items.length) return r;
	const card = Math.max(r.card, Math.min(r.items[0] - CARD_IN_FRAMES, o.durationInFrames - CARD_MIN_UP));
	return {...r, card, items: r.items.map((x) => Math.max(x, card + CARD_IN_FRAMES))};
};

/**
 * News: the first node, bullet or row comes with its card (after any hold): drawn in full on a static card, else
 * entering as the card starts to slide, so the card lands with it. Later items keep their spoken cues.
 */
export const firstItemWithCard = (r: Reveals, seg: ShowSegment, isStatic: boolean): Reveals => {
	// a correction leads with the right fact: "Correct" is up within CORRECT_WITHIN frames of its card
	if (seg === 'correction' && r.items.length === 2) return {...r, items: [r.items[0], Math.min(r.items[1], (isStatic ? 0 : r.card) + CORRECT_WITHIN)]};
	if (!ITEM_CARDS.has(seg) || !r.items.length) return r;
	return {...r, items: r.items.map((x, i) => (i === 0 ? (isStatic ? ITEM_AT_ONCE : Math.min(x, r.card)) : x))};
};

/** Most bullets a desk card shows with what it carries over (landscape 4, vertical 3: Desk.tsx row heights). */
export const DESK_CARRY_MAX: Record<Format, number> = {landscape: 4, vertical: 3};

/**
 * News: the bullets a desk card keeps from the scene before it, so a story told over two desk scenes under one title
 * adds to its card instead of clearing and refilling it. Only for the scene right after a desk scene with the same
 * title and the same sources (the carried lines were checked with those sources), and only while all of them fit.
 */
export const carriedBullets = (sb: ShowStoryboard, spans: ShowSpan[], k: number, format: Format): string[] => {
	if (k <= 0 || spans[k].segment !== 'desk' || spans[k - 1].segment !== 'desk') return [];
	const sc = sb.scenes[spans[k].index];
	const prev = sb.scenes[spans[k - 1].index];
	const title = str(sc, 'title');
	const own = list(sc, 'bullets');
	if (!title || title !== str(prev, 'title') || !own.length || !list(prev, 'bullets').length) return [];
	const pubs = (x: ShowScene) => [...new Set(scenePublishers(sb, x))].sort().join('\n');
	if (pubs(sc) !== pubs(prev)) return [];
	const kept = [...carriedBullets(sb, spans, k - 1, format), ...list(prev, 'bullets')];
	return kept.length + own.length <= DESK_CARRY_MAX[format] ? kept : [];
};

/** A news card that is simply there from the scene's first frame (staticCard, from the plan). */
export const cardStatic = (plan: ShowPlan, k: number, segmentStart: boolean): boolean => {
	const p = plan.scenes[k];
	return staticCard({news: p.staging.studio !== 'podcast', full: p.cam.full, vertical: plan.format === 'vertical', k, segmentStart, held: p.cardEnterAt !== null});
};

/**
 * News: the scene-local frame from which the card covers the story picture, so the picture is hidden (null: never).
 * The picture stays up until the card has landed, then goes, so no piece of it peeks out around the card. A cold-open
 * kicker never covers it (landscape).
 */
export const heroCoveredFrom = (plan: ShowPlan, k: number, segmentStart: boolean): number | null => {
	const p = plan.scenes[k];
	if (p.staging.studio === 'podcast' || !p.hasCard) return null;
	if (plan.format === 'landscape' && plan.spans[k].segment === 'coldOpen') return null;
	if (cardStatic(plan, k, segmentStart)) return 0;
	return p.reveals.card + CARD_IN_FRAMES;
};

/** Which side of the frame a Zoo single shows him on (his head's centre), or null for any other camera. */
export const zooSide = (cam: CameraSpec): 'left' | 'right' | null => {
	if (cam.full || !isZooSingle(cam)) return null;
	return cam.tx + (ZOO_HEAD.x + ZOO_HEAD.w / 2) * cam.S < FRAME[cam.format].width / 2 ? 'left' : 'right';
};

/**
 * D21 extended (landscape): a studio change from a Zoo single to a Zoo single on the other side opens on the new
 * studio's establishing camera while the story picture is held, and cuts to the single as the card enters. Without a
 * hold the single stays (staging.sideFlip warns).
 */
export const openingCam = (plan: ShowPlan, k: number): {cam: CameraSpec; until: number} | null => {
	const p = plan.scenes[k];
	if (plan.format !== 'landscape' || k === 0 || !p.staging.studioChange || p.cardEnterAt === null) return null;
	const was = zooSide(plan.scenes[k - 1].cam);
	const now = zooSide(p.cam);
	if (!was || !now || was === now) return null;
	const cam = STUDIO_SPECS[p.staging.studio].camera('landscape', 'wide', {seg: plan.spans[k].segment, topic: p.staging.topic, hasCard: false});
	return cam.full || cam.cast.length !== 2 ? null : {cam, until: p.cardEnterAt};
};

/** D20: the card enters after the held picture (and the wipe); items and the meter follow it. */
export const holdReveals = (r: Reveals, durationInFrames: number, wipe: boolean): {cardEnterAt: number; reveals: Reveals} => {
	const want = Math.max(r.card, HERO_HOLD + (wipe ? WIPE_FRAMES : 0));
	const at = Math.max(r.card, Math.min(want, durationInFrames - CARD_MIN_UP));
	return {cardEnterAt: at, reveals: {card: at, items: r.items.map((x, i) => Math.max(x, at + 10 + 4 * i)), meter: r.meter === null ? null : Math.max(r.meter, at + 8)}};
};

export const planShow = (p: PlanInput): ShowPlan => {
	const {sb, tl, spans, format, fps, frames, seed, staged} = p;
	if (staged && (staged.scenes.length !== spans.length || staged.scenes.some((s, k) => s.sceneId !== spans[k].id))) throw new Error('plan: staging is not parallel to the spans');
	const storyScenes = new Map<string, number>();
	staged?.scenes.forEach((s) => s.storyKey !== null && (s.rule === 'listed' || s.rule === 'fallback') && storyScenes.set(s.storyKey, (storyScenes.get(s.storyKey) ?? 0) + 1));
	const storyHadCard = new Set<string>();
	const scenes: ScenePlan[] = [];
	const words: TimelineWord[] = [];
	const mouth: MouthShape[] = Array(frames).fill('closed');
	const gestures: Gesture[] = [];
	const glances: Glance[] = [];
	const browBeats: number[] = [];
	let beats: Beat[] = [];
	spans.forEach((span, k) => {
		const sc = sb.scenes[span.index];
		const ts = tl.scenes[span.index];
		const seg = span.segment;
		const staging = staged?.scenes[k] ?? podcastStaging(span.id);
		const news = staging.studio !== 'podcast';
		const card = hasCard(sc, seg, news);
		const shot = staging.intent ?? shotForScene(format, sc, seg);
		const spec = STUDIO_SPECS[staging.studio];
		const cam = spec.camera(format, shot, {seg, topic: staging.topic, hasCard: card});
		let reveals = sceneReveals(sc, seg, ts.words, ts.speechMs, fps, sb.lang);
		if (news && card) reveals = newsReveals(reveals, {seg, cam, k, format, durationInFrames: span.durationInFrames});
		const key = staging.rule === 'listed' || staging.rule === 'fallback' ? staging.storyKey : null;
		const firstCard = card && key !== null && !storyHadCard.has(key);
		if (card && key !== null) storyHadCard.add(key);
		let cardEnterAt: number | null = null;
		if (holdKept({staging, cam, card, sc, seg, firstCard, single: key !== null && storyScenes.get(key) === 1})) {
			const h = holdReveals(reveals, span.durationInFrames, staging.wipeFrom !== null);
			cardEnterAt = h.cardEnterAt;
			reveals = h.reveals;
		}
		// news: the first item comes with its card (static cards: drawn at once)
		// (a desk card that keeps the bullets before it is not empty: its own first bullet keeps its cue)
		if (news && card && !carriedBullets(sb, spans, k, format).length) reveals = firstItemWithCard(reveals, seg, staticCard({news, full: cam.full, vertical: format === 'vertical', k, segmentStart: opensSegmentIn(spans, k), held: cardEnterAt !== null}));
		scenes.push({
			shot,
			expression: sc.zoo?.expression ?? DEFAULT_EXPRESSION[seg],
			reveals,
			hasCard: card,
			cam,
			staging,
			cardEnterAt,
			heroHidden: news && card && cardEnterAt === null,
			slots: spec.slots(format, cam),
		});
		// the global voice track: words and mouth shapes of this scene, placed at its composition frame
		const offMs = frameToMs(span.from, fps);
		for (const w of ts.words) {
			if (msToFrame(w.startMs, fps) >= span.durationInFrames) break;
			words.push({...w, startMs: w.startMs + offMs, endMs: w.endMs + offMs, ...(w.stressMs !== undefined ? {stressMs: w.stressMs + offMs} : {})});
		}
		for (let i = 0; i < span.durationInFrames && i < ts.mouth.length; i++) if (span.from + i < frames) mouth[span.from + i] = ts.mouth[i];
		// Zoo's hands and eyes meet the graphics (front view only; the point arm goes to screen right), keyed on the
		// camera's flags; they read the (held) card frame
		const cardAt = span.from + reveals.card;
		if (cam.point && seg === 'howItWorked' && reveals.items.length) {
			const a = span.from + reveals.items[0];
			// point as the first node lands (held at most 1.5 s), then glance back at each later node
			gestures.push({frame: a, hold: Math.min(span.durationInFrames - (a - span.from) - 20, 45)});
			reveals.items.slice(1).forEach((r) => {
				if (span.from + r > a + 45 + 15 + 6) glances.push({frame: span.from + r + 2, lookX: 0.8, lookY: 0, hold: 14});
			});
		} else if (cam.point && seg === 'zooOneFix') gestures.push({frame: cardAt + 8, hold: Math.min(48, span.durationInFrames - reveals.card - 30)});
		// a glance toward the card's side when Zoo is alone with it and cannot point at it
		if (cam.format === 'landscape' && card && !cam.point && isZooSingle(cam) && cam.graphic !== null) glances.push({frame: cardAt + 6, lookX: cam.graphic === 'left' ? -0.8 : 0.8, lookY: 0.1, hold: 14});
		// Shorts: up at the card above the desk (full-frame cameras too, as before), never from a Badger single
		if (cam.format === 'vertical' && card && !isBadgerSingle(cam)) glances.push({frame: cardAt + 6, lookX: 0, lookY: -0.85, hold: 12});
		const sb_ = sceneBeats(sc, span, ts.words, reveals, fps, sb.lang);
		beats.push(...sb_);
		if (seg === 'coldOpen' && !sb_.length && ts.words.length) browBeats.push(span.from + msToFrame(ts.words[ts.words.length - 1].endMs, fps) + 4);
	});
	// A default or storyboard reaction that would show for less than REACTION_MIN_ROOM frames before a cut to a shot
	// without Badger cannot be seen: drop it (and its no-blink hold on Zoo). Authored beats (beat scenes, badgerBeats) stay.
	beats = beats.filter((b) => {
		if (b.source === 'beatScene' || b.source === 'badgerBeats') return true;
		const k = spans.findIndex((s) => b.at >= s.from && b.at < s.from + s.durationInFrames);
		if (k < 0) return false;
		const room = spans[k].from + spans[k].durationInFrames - b.at;
		const seenHere = camSees(scenes[k].cam);
		const seenNext = k + 1 < spans.length && camSees(scenes[k + 1].cam);
		return (seenHere && room >= REACTION_MIN_ROOM) || (seenHere && seenNext);
	});
	const badger = scheduleBadger(beats, frames, `${seed}:badger`);
	beats = badger.beats;
	// Zoo looks at Badger after some of Badger's judging beats, when the shot holds both of them
	beats.forEach((b, k) => {
		const span = spans.find((s) => b.at >= s.from && b.at < s.from + s.durationInFrames);
		if (!span) return;
		const cam = scenes[spans.indexOf(span)].cam;
		// Badger is screen-right of Zoo in every studio's two-shot
		const two = !cam.full && cam.cast.length === 2;
		if (two && (b.reaction === 'judge' || b.reaction === 'slowBlink' || b.reaction === 'lookUp') && rand(`${seed}:zooLook:${k}`) < 0.6)
			glances.push({frame: b.at + 10, lookX: format === 'landscape' ? 0.85 : 0.8, lookY: 0.25, hold: 16});
	});
	const zoo = scheduleZoo({
		fps,
		frames,
		seed: `${seed}:zoo`,
		words,
		mouth,
		expression: 'neutral',
		view: 'front',
		gestures: gestures.filter((g) => g.hold > 12),
		glances: glances.sort((a, b) => a.frame - b.frame),
		browBeats,
	});
	// MO17: Zoo holds still through Badger's beat (breathing only): drop his natural blinks there
	zoo.blinks = zoo.blinks.filter((bl) => bl.long || !beats.some((b) => bl.start + 7 >= b.at - 14 && bl.start <= b.at + b.hold));
	const onAirFrom = spans[0]?.segment === 'coldOpen' ? 6 : 0;
	const plan: ShowPlan = {format, fps, frames, seed, spans, scenes, beats, zoo, badger, onAirFrom, issues: []};
	plan.issues = heroShortIssues(plan);
	return plan;
};

/** Zoo's rig channels at frame f, drawn by the scene of span `k` (its expression holds until its own cut). */
export const zooStateAt = (plan: ShowPlan, k: number, frame: number): ZooState => {
	const z = zooAt(plan.zoo, frame);
	return {
		mouth: z.mouth,
		blink: z.blink,
		headTilt: z.headTilt,
		browLift: z.browLift,
		lookX: z.lookX,
		lookY: z.lookY,
		pose: z.pose,
		poseAmount: z.poseAmount,
		pointWindup: z.pointWindup,
		expression: plan.scenes[k]?.expression ?? 'neutral',
	};
};

export const badgerStateAt = (plan: ShowPlan, frame: number): BadgerState => badgerAt(plan.badger, frame);

/** Push-in factor of span k at a composition frame (ART_GUIDE MO13: sine in-out over the shot). */
export const pushAt = (plan: ShowPlan, k: number, frame: number): number => {
	const span = plan.spans[k];
	const cam = plan.scenes[k]?.cam;
	if (!span || !cam || cam.full) return 1;
	if (cam.push <= 1 || span.durationInFrames < PUSH_MIN_FRAMES) return 1;
	return 1 + (cam.push - 1) * EASE.sinInOut((frame - span.from) / span.durationInFrames);
};
