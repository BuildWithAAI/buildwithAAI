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
import {CARD_MIN_UP, HERO_HOLD, TIP_HERO_HOLD, V_HERO_HOLD, V_OPEN_HOLD, WIPE_FRAMES} from '../studio/wipe.ts';
import {CUT_GAP, runAt, shortRuns, type CamRun} from '../studio/opening.ts';
import {heroShortIssues} from '../studio/heroTime.ts';
import {boundariesOf, cardHoldIssues, holdIssues, landRuns, NAMES_CARD, sentencesOf} from '../studio/pacing.ts';
import {PLATE_IN} from '../furniture/rules.ts';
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
	/** News: the scene's camera runs when it changes camera inside itself (studio/pacing.ts landRuns); absent otherwise. */
	runs?: CamRun[];
	/** News Short (C4): the sentence boundaries its cutaways may land on, and the sentences naming the card (studio/opening.ts). */
	cuts?: number[];
	soft?: number[];
	named?: Array<[number, number]>;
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
	const kicker = spec.boxes(format, 'coldOpen', cam).card;
	// C2: a news Short's hosts cameras have no lower third: the chip takes the kicker's place, 480 wide, so it ends
	// left of the story picture (from x 517 in the newsroom, 553 at the ops desk, 482 on the virtual set below y 380)
	return kicker && format === 'vertical' && cam.studio !== 'podcast' ? {x: kicker.x, y: kicker.y, w: 480, h: 80} : kicker;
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
const holdKept = (o: {staging: SceneStaging; cam: CameraSpec; card: boolean; sc: ShowScene; seg: ShowSegment; firstCard: boolean; single: boolean; afterHosts: boolean; opens: boolean}): boolean => {
	const {staging, cam, card} = o;
	// C2 repair: a Short never opens on a card: its first card scene opens on the hosts (studio/opening.ts), any topic
	if (o.opens && card) return true;
	// the plain wall is not a story picture: nothing to hold before the card
	if (!staging.holdHero || !card || !cam.framesHero || cam.full || staging.topic === HOME_TOPIC) return false;
	// a Short: the tip, correction and Scam of the Week, and (C2) a card scene that cuts to the board from the hosts:
	// the picture is held large on the board before the card covers it (the Short's first scene opens on the hosts, above)
	if (cam.format === 'vertical') return ['zooOneFix', 'correction', 'scamOfTheWeek'].includes(o.seg) || o.afterHosts;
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
/** A camera that shows only a card: full frame, or (C2) a news Short's board (no hosts; the card fills the wall). */
export const cardOnly = (cam: CameraSpec): boolean => cam.full || (cam.format === 'vertical' && cam.studio !== 'podcast' && cam.cast.length === 0);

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
	if ((o.format === 'vertical' && o.k === 0) || cardOnly(o.cam)) return {...r, card: 0};
	// (C3: the hosted Scam of the Week likewise lands with its first row, as Zoo reads it)
	if ((o.seg !== 'howItWorked' && o.seg !== 'scamOfTheWeek') || !r.items.length) return r;
	const card = Math.max(r.card, Math.min(r.items[0] - CARD_IN_FRAMES, o.durationInFrames - CARD_MIN_UP));
	return {...r, card, items: r.items.map((x) => Math.max(x, card + CARD_IN_FRAMES))};
};

/**
 * News: the first node, bullet or row comes with its card (after any hold): drawn in full on a static card, else
 * entering as the card starts to slide, so the card lands with it. Later items keep their spoken cues.
 */
export const firstItemWithCard = (r: Reveals, seg: ShowSegment, isStatic: boolean): Reveals => {
	// a correction never shows the struck-out figure alone: "We said" and "Correct" come in together, within
	// CORRECT_WITHIN frames of the card (round 3; repair 2 brought "Correct" in up to 30 frames after "We said")
	if (seg === 'correction' && r.items.length === 2) {
		const both = Math.min(r.items[0], (isStatic ? 0 : r.card) + CORRECT_WITHIN);
		return {...r, items: [both, both]};
	}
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

/**
 * News, landscape (C3, C4): how many bullet rows desk card k is sized for: the rows of the last card in its chain (the
 * scenes after it that keep its lines, carriedBullets), at least 2 so a one-line card is not a sliver. The card has its
 * final size from its first frame and its rows fill in inside it: it never grows on a cut or a bullet (C4: it grew by
 * about 126 px in one frame between two scenes of one story).
 */
export const deskCardRows = (sb: ShowStoryboard, spans: ShowSpan[], k: number, format: Format): number => {
	let last = k;
	while (last + 1 < spans.length && carriedBullets(sb, spans, last + 1, format).length) last++;
	const sc = sb.scenes[spans[last].index];
	return Math.max(2, carriedBullets(sb, spans, last, format).length + (list(sc, 'bullets').length || list(sc, 'steps').length));
};

/** News landscape bullet cards (C3): one row per line (a two-line bullet at 40 px fits) and the title band. */
export const DESK_ROW_H = 100;
/** Round D repair: a news Short's desk bullets keep this pitch, right under the title (scenes/Desk.tsx). */
export const V_DESK_ROW_H = 104;
export const DESK_TITLE_H = 132;
/** Round D repair: the row height a two-line bullet needs at its 24 px floor (2 x 24 x 1.12), validate.ts desk.rows. */
export const DESK_ROW_FLOOR = 54;

/**
 * The sized news desk card inside its box (C3): `rows` rows of DESK_ROW_H under the title, standing on the box's bottom.
 * Round D (owner decision 2026-11-29): the newsroom's Zoo-single box ends on the desk top (578 px tall), so six rows
 * (828 px) no longer fit; the rows then share the box's height (never under the box's bottom), instead of running
 * out of the card onto the desk (the demo's rundown drew its last two lines on the desk front). Round D repair
 * (review:art r1): a short card is sized to its lines again (the screen behind it goes to standby while it is up,
 * newsroom spec.ts cardScreens), so a one-line card is no longer a 575 px block of white.
 */
export const deskCardLayout = (
	box: {x: number; y: number; w: number; h: number},
	pad: number,
	hasTitle: boolean,
	rows: number,
): {card: {x: number; y: number; w: number; h: number}; rowsTop: number; rowH: number} => {
	const head = (hasTitle ? DESK_TITLE_H + 16 : 0) + pad;
	const fitH = 2 * pad + (hasTitle ? DESK_TITLE_H + 16 : 0) + rows * DESK_ROW_H;
	const y = Math.max(box.y, box.y + box.h - fitH);
	const card = y > box.y ? {...box, y, h: box.y + box.h - y} : box;
	const rowsTop = card.y + head;
	const rowH = Math.min(DESK_ROW_H, (card.y + card.h - pad - rowsTop) / Math.max(1, rows));
	return {card, rowsTop, rowH};
};

/** A news card that is simply there from the scene's first frame (staticCard, from the plan). */
export const cardStatic = (plan: ShowPlan, k: number, segmentStart: boolean): boolean => {
	const p = plan.scenes[k];
	return staticCard({news: p.staging.studio !== 'podcast', full: cardOnly(p.cam), vertical: plan.format === 'vertical', k, segmentStart, held: p.cardEnterAt !== null});
};

/**
 * When the source line under scene k's card is drawn (SceneSource). A held card's source line is off before the card
 * enters (cardEnterAt), so it never shows before its card; in news mode a card that is not static slides in at
 * reveals.card and its source line slides with it (`slide`: same frame, side and offset), never apart from it.
 * `hasCardBox`: the scene's boxes give a card (a source line with no card stays static, as before).
 */
export type SourceLinePlan = {shownFrom: number; slide: {at: number} | null};
export const sourceLinePlan = (plan: ShowPlan, k: number, segmentStart: boolean, hasCardBox: boolean): SourceLinePlan => {
	const p = plan.scenes[k];
	const news = p.staging.studio !== 'podcast';
	return {shownFrom: p.cardEnterAt ?? 0, slide: news && hasCardBox && !cardStatic(plan, k, segmentStart) ? {at: p.reveals.card} : null};
};
/** True when the source line is on screen at scene-local frame `local` (entering or landed). */
export const sourceLineUp = (s: SourceLinePlan, local: number): boolean => local >= s.shownFrom && (s.slide === null || local >= s.slide.at);

/**
 * News: the scene-local frame from which the card covers the story picture, so the picture is hidden (null: never).
 * C4: the picture goes on the card's first frame, so no piece of it (or of the wall sign or globe in its place) peeks
 * out around the card while it slides (it showed for the 7-10 frames of the slide, then vanished in one frame). A
 * cold-open kicker never covers it (landscape).
 */
export const heroCoveredFrom = (plan: ShowPlan, k: number, segmentStart: boolean): number | null => {
	const p = plan.scenes[k];
	if (p.staging.studio === 'podcast' || !p.hasCard) return null;
	if (plan.format === 'landscape' && plan.spans[k].segment === 'coldOpen') return null;
	if (cardStatic(plan, k, segmentStart)) return 0;
	return p.reveals.card;
};

/**
 * News: whether scene k draws the backdrop wipe's crossing bar. In a Short, a card that covers the picture from the
 * scene's first frame hides the swap, so the picture changes on the cut and no bar crosses behind the card (C2 repair).
 */
export const wipeBarShown = (plan: ShowPlan, k: number, segmentStart: boolean): boolean => {
	const p = plan.scenes[k];
	if (p.staging.studio === 'podcast' || p.staging.wipeFrom === null) return false;
	// C3 (C2 art check): the bar crosses only where the camera holds across the picture change; after a camera cut
	// the cut itself changes the picture, and a bar there reveals nothing
	const before = k > 0 ? planRuns(plan, k - 1) : [];
	if (k > 0 && before[before.length - 1].cam.id !== planRuns(plan, k)[0].cam.id) return false;
	return !(plan.format === 'vertical' && heroCoveredFrom(plan, k, segmentStart) === 0);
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
	// C2 repair: a news Short's first card scene opens on the hosts, then the board (studio/opening.ts)
	if (plan.format === 'vertical') {
		const open = planRuns(plan, k).find((r) => r.kind === 'open');
		return open ? {cam: open.cam, until: planRuns(plan, k)[1].from} : null;
	}
	if (k === 0 || !p.staging.studioChange || p.cardEnterAt === null) return null;
	const was = zooSide(plan.scenes[k - 1].cam);
	const now = zooSide(p.cam);
	if (!was || !now || was === now) return null;
	const cam = STUDIO_SPECS[p.staging.studio].camera('landscape', 'wide', {seg: plan.spans[k].segment, topic: p.staging.topic, hasCard: false});
	return cam.full || cam.cast.length !== 2 ? null : {cam, until: p.cardEnterAt};
};

/** The camera runs of scene k (studio/opening.ts): one run, the scene's own, except in a news Short. */
export const planRuns = (plan: ShowPlan, k: number): CamRun[] => shortRuns(plan.spans, plan.scenes, k);
/** The camera run of scene k on screen at scene-local frame `local`. */
export const planRunAt = (plan: ShowPlan, k: number, local: number): CamRun => runAt(plan.spans, plan.scenes, k, local);

/** D20: the card enters after the held picture (and the wipe); items and the meter follow it. */
export const holdReveals = (r: Reveals, durationInFrames: number, wipe: boolean, hold: number = HERO_HOLD): {cardEnterAt: number; reveals: Reveals} => {
	const want = Math.max(r.card, hold + (wipe ? WIPE_FRAMES : 0));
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
		let reveals = sceneReveals(sc, seg, ts.words, ts.speechMs, fps, sb.lang, news);
		if (news && card) reveals = newsReveals(reveals, {seg, cam, k, format, durationInFrames: span.durationInFrames});
		const key = staging.rule === 'listed' || staging.rule === 'fallback' ? staging.storyKey : null;
		const firstCard = card && key !== null && !storyHadCard.has(key);
		if (card && key !== null) storyHadCard.add(key);
		let cardEnterAt: number | null = null;
		const afterHosts = k > 0 && !scenes[k - 1].cam.full && scenes[k - 1].cam.cast.length > 0;
		// C2 repair: the first scene of a news Short with a card on the board opens on the hosts first
		const opens = news && format === 'vertical' && k === 0 && cardOnly(cam);
		if (holdKept({staging, cam, card, sc, seg, firstCard, single: key !== null && storyScenes.get(key) === 1, afterHosts, opens})) {
			// C2 repair 2: the opening's hosts, then the picture held on the board, then the card
			// C4: the tip's own picture reads TIP_HERO_HOLD frames in all (it was covered after 1.6 s)
			const tip = format === 'landscape' && seg === 'zooOneFix';
			// C4: a Short's opening card waits for the first sentence that names it (the meter), so the board's card run
			// fits before the cut the Short can make once Zoo has finished naming it (studio/opening.ts)
			const named = opens ? sentencesOf(ts.words, fps).find((x) => NAMES_CARD.test(x.text)) : undefined;
			const openHold = Math.max(V_OPEN_HOLD + V_HERO_HOLD, named && named.from - CUT_GAP <= span.durationInFrames - CARD_MIN_UP ? named.from - CUT_GAP : 0);
			const hold = tip ? TIP_HERO_HOLD : format === 'landscape' ? HERO_HOLD : opens ? openHold : V_HERO_HOLD;
			const h = holdReveals(reveals, span.durationInFrames, staging.wipeFrom !== null && !tip, hold);
			cardEnterAt = h.cardEnterAt;
			reveals = h.reveals;
		}
		// news: the first item comes with its card (static cards: drawn at once)
		// (a desk card that keeps the bullets before it is not empty: its own first bullet keeps its cue)
		// a news Short: a card that slides in on a hosts camera keeps CUT_GAP frames from the scene's cut (C2 repair 2)
		const isStatic = staticCard({news, full: cardOnly(cam), vertical: format === 'vertical', k, segmentStart: opensSegmentIn(spans, k), held: cardEnterAt !== null});
		if (news && card && format === 'vertical' && !isStatic && reveals.card < CUT_GAP) {
			const d = CUT_GAP - reveals.card;
			reveals = {card: CUT_GAP, items: reveals.items.map((x) => x + d), meter: reveals.meter === null ? null : reveals.meter + d};
		}
		if (news && card && !carriedBullets(sb, spans, k, format).length) reveals = firstItemWithCard(reveals, seg, staticCard({news, full: cardOnly(cam), vertical: format === 'vertical', k, segmentStart: opensSegmentIn(spans, k), held: cardEnterAt !== null}));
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
		// Shorts: up at the card above the desk (full-frame cameras too, as before), never from a Badger single, and not
		// on a news Short's board, where Zoo is not in shot (C2)
		if (cam.format === 'vertical' && card && !isBadgerSingle(cam) && (cam.full || cam.cast.includes('zoo'))) glances.push({frame: cardAt + 6, lookX: 0, lookY: -0.85, hold: 12});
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
	// news, landscape: camera changes at sentence boundaries inside a long scene (studio/pacing.ts); every news scene of
	// either format is then checked for a camera that still holds too long (pacing.hold)
	const holds: Issue[] = [];
	const lastCam = (j: number): CameraSpec => scenes[j].runs?.[scenes[j].runs.length - 1].cam ?? scenes[j].cam;
	// round D: frames the current landscape camera has already shown a host with a card when a scene starts (a card
	// carried over a scene cut on the same camera), so pacing caps the whole shot, not each scene's part of it
	let carry = 0;
	// the carry each landscape scene opened with (cardHoldIssues counts a carried shot whole, as landRuns does)
	const carried: number[] = spans.map(() => 0);
	spans.forEach((span, k) => {
		const p = scenes[k];
		if (p.staging.studio === 'podcast') return;
		// round D (round C's open art finding, "cut, then a card pops in 4 frames later"): a landscape card that would
		// slide in under CUT_GAP frames after a cut onto a new camera (the camera the scene before ended on differs) is
		// there on the cut frame instead; it glides in from frame 0 (enterShown)
		const cutIn = k === 0 || lastCam(k - 1).id !== p.cam.id || lastCam(k - 1).studio !== p.cam.studio;
		// round D repair: a scene that opens on the same camera while the scene before still had its card up swaps one
		// card for the next at the scene cut; for CUT_GAP that counts as a cut too, so the bare screen never shows for a
		// few frames between two cards (the demo's s18 -> s19, frames 5226-5229)
		const swap = !cutIn && endsOnCard(scenes, k - 1);
		if (format === 'landscape' && p.hasCard && (cutIn || swap) && p.reveals.card > 0 && p.reveals.card < CUT_GAP && !cardStatic(plan, k, opensSegmentIn(spans, k))) {
			const was = p.reveals.card;
			p.reveals = {...p.reveals, card: 0, items: p.reveals.items.map((x) => (x === was ? 0 : x))};
		}
		const ev = sceneEvents(plan, k);
		if (format === 'vertical') {
			const words = tl.scenes[span.index].words.filter((w) => msToFrame(w.startMs, fps) < span.durationInFrames);
			if (words.length) {
				// the sentence boundaries and the closing pause (cuts), the clause boundaries (soft) and the sentences that name
				// the card (named): studio/opening.ts keeps every cutaway off those
				const sents = sentencesOf(words, fps);
				const lastTo = sents[sents.length - 1].to;
				p.cuts = [...boundariesOf(sents).map((b) => b.at), ...(span.durationInFrames - lastTo >= 10 ? [lastTo + 4] : [])];
				p.soft = words.slice(0, -1).flatMap((w, i) => (/[,;:]["'”’)\]]*$/.test(w.text.trim()) ? [Math.round((msToFrame(w.endMs, fps) + msToFrame(words[i + 1].startMs, fps)) / 2)] : []));
				p.named = sents.filter((x) => NAMES_CARD.test(x.text)).map((x): [number, number] => [x.from, x.to]);
			}
		}
		if (format === 'landscape') {
			const words = tl.scenes[span.index].words.filter((w) => msToFrame(w.startMs, fps) < span.durationInFrames);
			const local = beats.filter((b) => b.at >= span.from && b.at < span.from + span.durationInFrames).map((b) => ({at: b.at - span.from, hold: b.hold}));
			const runs = landRuns({
				dur: span.durationInFrames,
				seg: span.segment,
				topic: p.staging.topic,
				own: p.cam,
				spec: STUDIO_SPECS[p.staging.studio],
				events: ev.events,
				entrances: ev.entrances,
				card: p.hasCard ? p.reveals.card : null,
				sentences: sentencesOf(words, fps),
				beats: local,
				opening: openingCam(plan, k),
				establish: p.staging.studioChange && p.staging.intent !== null && !p.cam.full && p.cam.cast.length < 2,
				// C4: a picture change that would land on a held camera lands on a cut to the other hosts camera instead
				pictureCut: k > 0 && p.staging.wipeFrom !== null && lastCam(k - 1).id === p.cam.id,
				// the shot runs on over the scene cut (same camera, a card up on both sides): count it whole
				carry: (carried[k] = !cutIn && p.hasCard ? carry : 0),
			});
			if (runs.length > 1) p.runs = runs;
			const last = runs[runs.length - 1];
			const shown = p.hasCard && last.card && last.kind === 'scene' && !last.cam.full && last.cam.cast.length > 0 ? span.durationInFrames - Math.max(last.from, p.reveals.card) : 0;
			carry = shown > 0 ? (runs.length === 1 && !cutIn ? carry : 0) + shown : 0;
		}
	});
	// (after every scene has its runs: planRuns memoizes the whole render's runs on first use)
	spans.forEach((span, k) => {
		if (scenes[k].staging.studio !== 'podcast') {
			holds.push(...holdIssues(span.id, span.durationInFrames, planRuns(plan, k), sceneEvents(plan, k).events, fps));
			if (format === 'landscape') holds.push(...cardHoldIssues(span.id, span.durationInFrames, planRuns(plan, k), scenes[k].hasCard ? scenes[k].reveals.card : null, fps, carried[k]));
		}
	});
	plan.issues = [...heroShortIssues(plan), ...holds];
	return plan;
};

/** Round D repair: scene j's last frame still shows its card (the card is up and its last camera run draws it). */
export const endsOnCard = (scenes: ScenePlan[], j: number): boolean => {
	const p = scenes[j];
	if (!p?.hasCard) return false;
	const runs = p.runs;
	return runs ? runs[runs.length - 1].card : true;
};

/**
 * News: the scene-local frames where something changes on screen in scene k (its first frame, the card's entrance,
 * each node, bullet or row, the meter, the headline plate) and the entrances a cut must keep clear of (card, plate).
 */
export const sceneEvents = (plan: ShowPlan, k: number): {events: number[]; entrances: number[]} => {
	const p = plan.scenes[k];
	const seg = plan.spans[k].segment;
	const entrances: number[] = [];
	if (p.hasCard && !cardStatic(plan, k, opensSegmentIn(plan.spans, k))) entrances.push(p.reveals.card);
	if (seg === 'headline' && k > 0 && opensSegmentIn(plan.spans, k)) entrances.push(PLATE_IN);
	const items = p.hasCard ? [...p.reveals.items, ...(p.reveals.meter !== null ? [p.reveals.meter] : [])] : [];
	const events = [...new Set([0, ...entrances, ...items].filter((e) => e >= 0 && e < plan.spans[k].durationInFrames))].sort((a, b) => a - b);
	return {events, entrances};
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
	// news, landscape: a scene that changes camera pushes in over each run, with that run's camera
	const runs = plan.scenes[k]?.runs;
	if (runs && runs.length > 1) {
		const local = frame - span.from;
		const n = runs.reduce((a, r, i) => (r.from <= local ? i : a), 0);
		const r = runs[n];
		const len = (n + 1 < runs.length ? runs[n + 1].from : span.durationInFrames) - r.from;
		if (r.cam.full || r.cam.push <= 1 || len < PUSH_MIN_FRAMES) return 1;
		return 1 + (r.cam.push - 1) * EASE.sinInOut((local - r.from) / len);
	}
	if (cam.push <= 1 || span.durationInFrames < PUSH_MIN_FRAMES) return 1;
	return 1 + (cam.push - 1) * EASE.sinInOut((frame - span.from) / span.durationInFrames);
};
