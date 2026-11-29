/**
 * Staging (pure; SPEC §3, §4.3, D11-D21): which studio, backdrop, topic tag and DEVELOPING each scene of a render gets.
 * It uses no camera data: shot intents come from shotForScene and the U0 constants (ZOO_SINGLE_SIDE), so the studio
 * units can change their cameras without touching this file.
 *
 *  - News mode is on when `news.categories` is an object (even {}). Otherwise every scene stages as `podcast`, the
 *    render is exactly today's, and no news warning is raised (D3, D4).
 *  - Rules are tried in the order R1 (Short), R5 (outro), R2 (listed), R3 (beat), R4 (segment), R2f (fallback), then
 *    R6-R8 (head, tail, middle), always by scene id: a Short reorders scenes.
 *  - stageShow runs once in load.ts (for its warnings and the duration) and again in Show.tsx; it is deterministic.
 *  - validateShowStoryboard reports the warnings that need no timeline (it stages the scene order with `orderSpans`);
 *    stageShow returns only the two that need frame times (TIMED_CODES), so load.ts never lists one twice.
 */
import type {Format, Issue, ShowScene, ShowSegment, ShowStoryboard, ShowUiLabels, Timeline} from '../types.ts';
import {applyForcedCuts, episodeSpans, shortSpans, type ShowSpan} from '../timing.ts';
import {segmentOf} from '../segments.ts';
import {shotForScene} from '../perf/plan.ts';
import type {ShotName} from '../layout/shots.ts';
import {formatAsOf} from '../sources.ts';
import {showLabel} from '../ui.ts';
import {CATEGORY_DEFAULTS, topicFor} from './categories.ts';
import {WIPE_MIN_SCENE} from './wipe.ts';
import {
	HOME_STUDIO,
	HOME_TOPIC,
	NEWS_STUDIO_IDS,
	OUTRO_STUDIO,
	RESTYLED_STUDIOS,
	onAirStudio,
	STORY_CATEGORIES,
	STUDIO_CHANGES,
	TOPIC_IDS,
	ZOO_SINGLE_SIDE,
	type DevelopingText,
	type NewsStudioId,
	type SceneStaging,
	type Staged,
	type StagingRule,
	type StoryCategory,
	type StudioId,
	type TagLabelKey,
	type TopicId,
} from './types.ts';

export type LabelOf = (key: keyof ShowUiLabels) => string;

/** Codes only stageShow can raise (they need frame times); validateShowStoryboard raises every other staging code. */
export const TIMED_CODES: ReadonlySet<string> = new Set(['staging.changes', 'staging.transition']);

/** R4: unlisted recurring segments route by their own category. */
export const SEGMENT_CATEGORY: Partial<Record<ShowSegment, StoryCategory>> = {scamOfTheWeek: 'scam', zooOneFix: 'opsec-tip', correction: 'correction'};

/** C3: the hosted Scam of the Week's camera: Zoo's single with the card on the board side (landscape news). */
export const HOSTED_SCAM_INTENT: ShotName = 'zooR';

/** Intents a studio change must not land on: the new studio would open on Badger alone or on no set at all. */
const NOT_ESTABLISHING: readonly ShotName[] = ['badgerR', 'badgerC', 'badger', 'none'];

const warn = (code: string, where: string, msg: string): Issue => ({level: 'warning', code, where, msg});

export const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCategory = (v: unknown): v is StoryCategory => typeof v === 'string' && (STORY_CATEGORIES as readonly string[]).includes(v);
const isNewsStudio = (v: unknown): v is NewsStudioId => typeof v === 'string' && (NEWS_STUDIO_IDS as readonly string[]).includes(v);
const isTopic = (v: unknown): v is TopicId => typeof v === 'string' && (TOPIC_IDS as readonly string[]).includes(v);

/** D3: news mode is on when news.categories is an object, even {}. */
export const isNewsMode = (sb: Pick<ShowStoryboard, 'news'>): boolean => isPlainObject(sb.news?.categories);

/** The well-formed news.stories entries (the gate owns their shape; a broken entry routes nothing). */
export const newsStories = (sb: Pick<ShowStoryboard, 'news'>): Array<{incidentId: string; sceneIds: string[]}> => {
	const s = sb.news?.stories;
	if (!Array.isArray(s)) return [];
	return s.filter((x) => isPlainObject(x) && typeof x.incidentId === 'string' && Array.isArray(x.sceneIds)).map((x) => ({incidentId: x.incidentId, sceneIds: x.sceneIds.filter((id) => typeof id === 'string')}));
};

/** The developing label of the whole video (news.developing, or its alias developing), or null. */
export const developingOf = (sb: Pick<ShowStoryboard, 'news' | 'developing'>): {label: string | null; asOf: string | null} | null => {
	const d = sb.news?.developing ?? sb.developing;
	if (d === undefined || d === false || d === null) return null;
	if (d === true) return {label: null, asOf: null};
	if (typeof d === 'string') return {label: d.trim() || null, asOf: null};
	return {label: d.label?.trim() || null, asOf: d.asOf?.trim() || null};
};

/** A scene "carries" onScreen.developing when the key is set to anything but false (D18; '' and true take the default label). */
const sceneDeveloping = (sc: ShowScene | undefined): {label: string | null} | null => {
	const v: unknown = sc?.onScreen?.developing;
	if (v === undefined || v === null || v === false) return null;
	return {label: typeof v === 'string' && v.trim() ? v.trim() : null};
};

/** D18: the developing stories (incident id -> the label of its first scene carrying onScreen.developing, or null). */
export const developingStoryLabels = (sb: ShowStoryboard): Map<string, string | null> => {
	const listedKey = new Map<string, string>();
	for (const st of newsStories(sb)) for (const id of st.sceneIds) if (!listedKey.has(id)) listedKey.set(id, st.incidentId);
	const out = new Map<string, string | null>();
	for (const sc of sb.scenes) {
		const d = sceneDeveloping(sc);
		const key = listedKey.get(sc.id);
		if (d && key && !out.has(key)) out.set(key, d.label);
	}
	return out;
};

/**
 * L1: the rundown card (an unlisted desk scene with bullets before the first story scene, one line per story in
 * news.stories order, as the weekly writer writes it) marks each developing story's own line; null for any other
 * scene or outside news mode. Lines past the last story are never marked.
 */
export const rundownMarks = (sb: ShowStoryboard, sceneId: string): boolean[] | null => {
	if (!isNewsMode(sb)) return null;
	const stories = newsStories(sb);
	const listed = new Set(stories.flatMap((st) => st.sceneIds));
	const at = sb.scenes.findIndex((x) => x.id === sceneId);
	const first = sb.scenes.findIndex((x) => listed.has(x.id));
	const sc = sb.scenes[at];
	if (at < 0 || listed.has(sceneId) || (first >= 0 && at > first)) return null;
	try {
		if (segmentOf(sc) !== 'desk') return null;
	} catch {
		return null; // a scene without a valid segment: scene.segment reports it
	}
	const bullets = Array.isArray(sc.onScreen?.bullets) ? sc.onScreen.bullets : [];
	if (!bullets.length || !stories.length) return null;
	const dev = developingStoryLabels(sb);
	return bullets.map((_, i) => i < stories.length && dev.has(stories[i].incidentId));
};

/** R2f: the first incident id with a category, else the first incident id; none for a weekly round-up (it never falls back). */
const fallbackStory = (sb: ShowStoryboard, cats: Record<string, unknown>): string | null => {
	const news = sb.news;
	if (!news || news.format === 'weekly-roundup' || newsStories(sb).length) return null;
	const ids = Array.isArray(news.incidentIds) ? news.incidentIds.filter((x): x is string => typeof x === 'string') : [];
	return ids.find((id) => Object.hasOwn(cats, id)) ?? ids[0] ?? null;
};

/** Spans in scene order with no timeline (validation): every scene the same nominal length, no transitions. */
export const orderSpans = (sb: ShowStoryboard, shortId: string | null): ShowSpan[] => {
	const ids = shortId === null ? sb.scenes.map((s) => s.id) : ((sb.shorts ?? []).find((x) => x.id === shortId)?.sceneIds ?? []);
	const W = 300;
	return ids.flatMap((id) => {
		const index = sb.scenes.findIndex((s) => s.id === id);
		if (index < 0) return [];
		return [{index, id, segment: segmentOf(sb.scenes[index]), from: 0, durationInFrames: W, sceneFrames: W, srcFrom: 0, transition: 'cut' as const, transitionFrames: 0, tail: 0}];
	}).map((s, k) => ({...s, from: k * W, srcFrom: k * W}));
};

type Place = {studio: StudioId; topic: TopicId; tag: TagLabelKey | null; category: StoryCategory | null; storyKey: string | null};
const HOME: Place = {studio: HOME_STUDIO, topic: HOME_TOPIC, tag: null, category: null, storyKey: null};

const staging0 = (sceneId: string): SceneStaging => ({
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
 * The §3 rules and §4.3 steps 3-11 over one render's spans. Returns one SceneStaging per span (parallel) and every
 * staging issue, timed or not. `label` resolves UI labels (showLabel by default; validation passes a non-throwing one).
 */
export const resolveStaging = (sb: ShowStoryboard, spans: ShowSpan[], format: Format, fps: number, label: LabelOf = (k) => showLabel(sb, k)): {scenes: SceneStaging[]; issues: Issue[]} => {
	const issues: Issue[] = [];
	const global = developingOf(sb);
	const asOfText = (iso: string | null): string | null => (iso ? `${label('asOf')} ${formatAsOf(iso, sb.lang)}` : null);
	const globalText = (): DevelopingText | null => (global ? {label: global.label ?? label('developing'), asOf: asOfText(global.asOf)} : null);

	// podcast mode: today's render; HeaderRow draws the global label itself (developingOf), so staging carries none
	if (!isNewsMode(sb)) return {scenes: spans.map((s) => staging0(s.id)), issues};

	const news = sb.news ?? {};
	const cats = news.categories as Record<string, unknown>;
	const stages = isPlainObject(news.stages) ? news.stages : {};
	const overrides = isPlainObject(news.staging) ? news.staging : {};
	const explainer = news.format === 'explainer';
	const vertical = format === 'vertical';
	const stories = newsStories(sb);
	const listedKey = new Map<string, string>();
	for (const st of stories) for (const id of st.sceneIds) if (!listedKey.has(id)) listedKey.set(id, st.incidentId);
	const fallbackKey = fallbackStory(sb, cats);
	const sceneOf = (s: ShowSpan): ShowScene => sb.scenes[s.index];
	// C3: the landscape Scam of the Week is a hosted beat (its card over the studio beside Zoo, as the One Fix), not a
	// full-frame slide, so its story is staged in its own studio like any other (a Short keeps C2's full card)
	const hosted = (s: ShowSpan): boolean => !vertical && s.segment === 'scamOfTheWeek';
	const baseIntent = spans.map((s) => (hosted(s) ? HOSTED_SCAM_INTENT : shotForScene(format, sceneOf(s), s.segment)));

	// step 3-5: a story's category, studio and backdrop (once per key, with its warnings)
	const placed = new Map<string, Place>();
	const placeOf = (key: string): Place => {
		const hit = placed.get(key);
		if (hit) return hit;
		const where = `storyboard.news.categories ${key}`;
		if (!Object.hasOwn(cats, key)) issues.push(warn('categories.missing', where, `incident "${key}" is on air but has no category; it renders as neutral in the home studio`));
		const cat: StoryCategory = isCategory(cats[key]) ? cats[key] : 'neutral';
		const o = isPlainObject(overrides[key]) ? overrides[key] : {};
		// round D (owner 2026-11-29): a default lands only in a restyled studio; an override may still pick any
		const studio: NewsStudioId = isNewsStudio(o.studio) ? o.studio : onAirStudio(explainer ? 'virtualset' : CATEGORY_DEFAULTS[cat].studio);
		const stage = typeof stages[key] === 'string' ? (stages[key] as string) : undefined;
		const topic: TopicId = isTopic(o.backdrop) ? o.backdrop : topicFor(cat, stage);
		if (isNewsStudio(o.studio) || isTopic(o.backdrop))
			issues.push(warn('staging.override', `storyboard.news.staging ${key}`, `story overrides its ${[isNewsStudio(o.studio) ? `studio (${o.studio})` : '', isTopic(o.backdrop) ? `backdrop (${o.backdrop})` : ''].filter(Boolean).join(' and ')}`));
		if (isNewsStudio(o.studio) && !RESTYLED_STUDIOS.has(o.studio))
			issues.push(warn('staging.notRestyled', `storyboard.news.staging ${key}`, `story is staged in the ${o.studio}, which keeps its round C grey look (not restyled for round D)`));
		if (!CATEGORY_DEFAULTS[cat].drawn && !isTopic(o.backdrop)) issues.push(warn('staging.fallbackBackdrop', where, `category ${cat} has no drawn backdrop yet; the story uses neutral`));
		const p: Place = {studio, topic, tag: CATEGORY_DEFAULTS[cat].tag, category: cat, storyKey: key};
		placed.set(key, p);
		return p;
	};
	const segmentPlace = (cat: StoryCategory): Place => ({studio: onAirStudio(explainer ? 'virtualset' : CATEGORY_DEFAULTS[cat].studio), topic: topicFor(cat), tag: CATEGORY_DEFAULTS[cat].tag, category: cat, storyKey: null});

	// R2 / R2f key and R4 category of each span (both formats)
	// a correction is never part of a story, even when listed: it always shows CORRECTION and never DEVELOPING (R4)
	const keyOf = spans.map((s) => (s.segment === 'correction' ? null : (listedKey.get(s.id) ?? null)));
	const segCat = spans.map((s, k) => (keyOf[k] === null ? (SEGMENT_CATEGORY[s.segment] ?? null) : null));

	const rule: StagingRule[] = [];
	const res: Place[] = [];
	// a Short's unlisted beat: the story whose picture the episode shows behind it (null: none)
	const beatKey: Array<string | null> = spans.map(() => null);
	if (vertical) {
		// R1: one studio and backdrop from the lead story (most scenes; on a tie, the earliest)
		// an outro end screen is never a story's scene, even when listed: the plain wall as in the episode (R5)
		const own = spans.map((s, k) => (s.segment === 'outroEndScreen' ? null : (keyOf[k] ?? (s.segment !== 'beat' && segCat[k] === null ? fallbackKey : null))));
		const count = new Map<string, number>();
		own.forEach((key) => key && count.set(key, (count.get(key) ?? 0) + 1));
		let lead: string | null = null;
		for (const key of own) if (key && (lead === null || (count.get(key) ?? 0) > (count.get(lead) ?? 0))) lead = key;
		const leadPlace = lead ? placeOf(lead) : HOME;
		// L2: the studio is the lead story's from the first frame to the last, but the picture follows the scene on
		// air: its own story's or segment's picture; a beat and any other scene (cold open, sources, sign-off) take the
		// episode's backdrop rule for that scene (resolveBackdrop: the picture before a beat in the episode, the plain
		// wall for a tail), so a Short that reorders scenes never disagrees with it
		let episode: Map<string, SceneStaging> | null = null;
		const episodeOf = (id: string): SceneStaging | null => {
			episode ??= stagingsOf(sb);
			return episode.get(id) ?? null;
		};
		spans.forEach((s, k) => {
			const mine = own[k] ? placeOf(own[k] as string) : segCat[k] ? segmentPlace(segCat[k] as StoryCategory) : null;
			const epi = mine ? null : episodeOf(s.id);
			// C5: an unlisted beat takes the episode's whole staging for it (picture, tag, category and, below, the
			// DEVELOPING of the story it sits in), so its tag always belongs to the picture behind it; an unlisted head or
			// tail scene (cold open, sources, sign-off) has no tag
			const beat = s.segment === 'beat' && epi !== null;
			beatKey[k] = beat ? epi.storyKey : null;
			rule.push('short');
			res.push({studio: leadPlace.studio, topic: mine ? mine.topic : (epi?.topic ?? HOME_TOPIC), tag: mine ? mine.tag : beat ? epi.tag : null, category: mine ? mine.category : beat ? epi.category : null, storyKey: own[k]});
		});
		const listed = new Set(keyOf.filter((x): x is string => x !== null));
		if (listed.size > 1) issues.push(warn('staging.short', 'storyboard.shorts', `the Short holds scenes of ${listed.size} stories (${[...listed].join(', ')}); it is staged for ${lead}`));
		if (spans.length && spans[0].segment !== 'headline' && spans.some((s) => s.segment === 'headline'))
			issues.push(warn('staging.shortHeadlineLate', spans[0].id, 'the Short contains a headline but opens on another scene: its first frames show no headline and no source'));
	} else {
		spans.forEach((s, k) => {
			if (s.segment === 'outroEndScreen') {
				rule.push('outro');
				if (!RESTYLED_STUDIOS.has(OUTRO_STUDIO)) issues.push(warn('staging.notRestyled', s.id, `the end screen goes to the ${OUTRO_STUDIO}, which keeps its round C grey look (not restyled for round D)`));
			} else if (keyOf[k] !== null) rule.push('listed');
			else if (s.segment === 'beat') rule.push('beat');
			else if (segCat[k] !== null) rule.push('segment');
			else if (fallbackKey !== null) {
				rule.push('fallback');
				keyOf[k] = fallbackKey;
			} else rule.push('head'); // R6-R8 decided below
		});
		const story = (k: number) => rule[k] === 'listed' || rule[k] === 'fallback';
		const first = spans.findIndex((_, k) => story(k));
		const last = spans.length - 1 - [...spans].reverse().findIndex((_, k) => story(spans.length - 1 - k));
		spans.forEach((_, k) => {
			if (rule[k] !== 'head') return;
			rule[k] = first < 0 || k < first ? 'head' : k > last ? 'tail' : 'middle';
		});
		// an all-full-frame story keeps the previous span's studio (no change the viewer never sees) but takes its own
		// backdrop, so a beat after it shows a picture that matches the tag it inherits
		const fullOnly = new Set<string>();
		for (const key of new Set(keyOf.filter((x): x is string => x !== null))) if (spans.every((_, k) => keyOf[k] !== key || baseIntent[k] === 'none')) fullOnly.add(key);
		const own = (k: number): Place => {
			if (rule[k] === 'outro') return {...HOME, studio: OUTRO_STUDIO};
			if (story(k)) return placeOf(keyOf[k] as string);
			if (rule[k] === 'segment') return segmentPlace(segCat[k] as StoryCategory);
			return HOME; // head, tail; beats and middles inherit below
		};
		spans.forEach((_, k) => {
			if (rule[k] === 'beat' || rule[k] === 'middle') {
				if (k > 0) res.push({...res[k - 1]});
				else {
					const next = spans.findIndex((__, j) => j > k && rule[j] !== 'beat');
					res.push(next < 0 ? HOME : {...own(next)});
				}
				return;
			}
			const p = own(k);
			res.push(story(k) && fullOnly.has(keyOf[k] as string) && k > 0 ? {...p, studio: res[k - 1].studio} : p);
		});
	}

	// step 11, D18 as changed by L1: DEVELOPING is a label on a story, never on the show. Every frame of a developing
	// story's own scenes (and of the beats and middles that carry its picture) shows it; a head or tail scene shows it
	// only when it is itself one of that story's scenes (listed), so the cold open, rundown, room explanation, sources
	// and sign-off never do. Unlisted R4 scenes (tip, correction) and the outro never do. The global news.developing
	// only feeds the "as of" (the rundown marks each developing story's own line: rundownMarks).
	const devStory = developingStoryLabels(sb);
	const storyAsOf = typeof news.asOf === 'string' && news.asOf.trim() ? news.asOf.trim() : (global?.asOf ?? null);
	const storyText = (key: string): DevelopingText => ({label: devStory.get(key) ?? label('developing'), asOf: asOfText(storyAsOf)});
	const developing: Array<DevelopingText | null> = spans.map(() => null);
	if (stories.length && devStory.size) {
		if (vertical) {
			spans.forEach((_, k) => {
				const key = res[k].storyKey ?? beatKey[k];
				if (key !== null && devStory.has(key) && segCat[k] === null) developing[k] = storyText(key);
			});
		} else
			spans.forEach((_, k) => {
				const key = res[k].storyKey;
				if (key !== null && devStory.has(key) && (rule[k] === 'listed' || rule[k] === 'fallback' || rule[k] === 'beat' || rule[k] === 'middle')) developing[k] = storyText(key);
			});
	} else if (global) {
		// no stories (one-story dailies): the global label on every frame but the head and tail scenes once any scene
		// belongs to a story (with no story scene at all the video is the one story). The D18 fallback (stories listed, none
		// carries onScreen.developing): the stories' own scenes only, by the per-story predicate above (L1: never a show
		// label, so never an unlisted R4 scene such as the tip, correction or Scam of the Week, nor a head or tail scene)
		if (stories.length) issues.push(warn('developing.unassigned', 'storyboard.news.developing', 'news.developing is set but no listed story carries onScreen.developing; DEVELOPING is shown on every story frame'));
		const t = globalText();
		const storyFrame = (k: number): boolean =>
			vertical
				? (res[k].storyKey !== null && segCat[k] === null) || beatKey[k] !== null
				: rule[k] === 'listed' || rule[k] === 'fallback' || ((rule[k] === 'beat' || rule[k] === 'middle') && res[k].storyKey !== null);
		const headOrTail = (k: number): boolean =>
			vertical ? res[k].storyKey === null && segCat[k] === null && beatKey[k] === null : rule[k] === 'head' || rule[k] === 'tail' || rule[k] === 'outro';
		const anyStory = vertical ? res.some((r) => r.storyKey !== null) : rule.some((r) => r === 'listed' || r === 'fallback');
		spans.forEach((_, k) => {
			if (stories.length ? storyFrame(k) : !anyStory || !headOrTail(k)) developing[k] = t;
		});
	}

	// L4: the cold open never shows a DEVELOPING tab without its category tag beside it
	spans.forEach((sp, k) => {
		if (sp.segment === 'coldOpen' && res[k].tag === null) developing[k] = null;
	});

	// steps 6-10: studio changes, the establishing intent (D21), wipes, holds and forced cuts
	const out: SceneStaging[] = [];
	const intentAt = (k: number): ShotName => out[k]?.intent ?? baseIntent[k];
	const seen = new Set<string>();
	spans.forEach((s, k) => {
		const r = res[k];
		const prev = k > 0 ? res[k - 1] : null;
		const studioChange = !!prev && prev.studio !== r.studio;
		let intent: ShotName | null = null;
		const storyStart = !vertical && (rule[k] === 'listed' || rule[k] === 'fallback') && !seen.has(r.storyKey as string);
		if (storyStart) seen.add(r.storyKey as string);
		if (storyStart && studioChange && s.segment === 'headline' && !sceneOf(s).rekt) intent = 'wide';
		if (hosted(s)) intent = HOSTED_SCAM_INTENT;
		const shot = intent ?? baseIntent[k];
		// a staged single after a studio change opens on the establishing camera (studio/pacing.ts landRuns), so Zoo never
		// jumps across the frame on the cut
		const establishes = !vertical && hosted(s);
		if (studioChange && prev && !establishes) {
			if (NOT_ESTABLISHING.includes(shot)) issues.push(warn('staging.entryShot', s.id, `the cut from ${prev.studio} to ${r.studio} lands on a ${shot} shot; the new studio is never established`));
			const was = ZOO_SINGLE_SIDE[prev.studio][intentAt(k - 1)];
			const now = ZOO_SINGLE_SIDE[r.studio][shot];
			if (was && now && was !== now) issues.push(warn('staging.sideFlip', s.id, `the cut from ${prev.studio} to ${r.studio} jumps Zoo from the ${was} to the ${now} of the frame`));
		}
		// a backdrop change inside one studio (landscape, and a Short since L2), never after or onto a full frame
		const wipeFrom = prev && !studioChange && prev.topic !== r.topic && shot !== 'none' && intentAt(k - 1) !== 'none' && s.durationInFrames >= WIPE_MIN_SCENE ? prev.topic : null;
		const authored = sceneOf(s).transitionIn ?? 'cut';
		const forceCut = (studioChange || wipeFrom !== null) && authored !== 'cut';
		if (forceCut) issues.push(warn('staging.transition', s.id, `the authored ${authored} transition is replaced by a cut (${studioChange ? 'studio change' : 'backdrop wipe'})`));
		// C2: a Short's card goes on the board over the story picture, so a story's scenes may hold it too (plan.ts holdKept)
		const story = rule[k] === 'listed' || rule[k] === 'fallback' || rule[k] === 'segment' || (rule[k] === 'short' && r.storyKey !== null);
		const holdHero = vertical ? story || ['zooOneFix', 'correction', 'scamOfTheWeek'].includes(s.segment) : story;
		out.push({sceneId: s.id, studio: r.studio, topic: r.topic, category: r.category, tag: r.tag, storyKey: r.storyKey, intent, holdHero, wipeFrom, studioChange, forceCut, developing: developing[k], rule: rule[k]});
	});

	// §4.2: every on-air incident (news.incidentIds and news.stories) needs a category, routed by staging or not
	const incidentIds = Array.isArray(news.incidentIds) ? news.incidentIds.filter((x): x is string => typeof x === 'string') : [];
	for (const key of new Set([...incidentIds, ...stories.map((st) => st.incidentId)]))
		if (!placed.has(key) && !Object.hasOwn(cats, key)) issues.push(warn('categories.missing', `storyboard.news.categories ${key}`, `incident "${key}" is on air but has no category; it renders as neutral in the home studio`));

	if (!vertical) {
		// a story's scenes are contiguous, ignoring beats and middles; otherwise the studio leaves and comes back
		const closed = new Set<string>();
		let open: string | null = null;
		out.forEach((st, k) => {
			if (st.rule === 'beat' || st.rule === 'middle') return;
			const key = st.rule === 'listed' || st.rule === 'fallback' ? st.storyKey : null;
			if (key !== open) {
				if (open !== null) closed.add(open);
				if (key !== null && closed.has(key)) issues.push(warn('staging.split', spans[k].id, `story ${key} comes back after other scenes; the studio would leave and return`));
				open = key;
			}
		});
		// at most STUDIO_CHANGES.max studio changes start inside any STUDIO_CHANGES.windowSec window
		const at = out.flatMap((st, k) => (st.studioChange ? [k] : []));
		const win = STUDIO_CHANGES.windowSec * fps;
		const busy = at.find((k, i) => at.filter((j, n) => n >= i && spans[j].from < spans[k].from + win).length > STUDIO_CHANGES.max);
		if (busy !== undefined) issues.push(warn('staging.changes', spans[busy].id, `more than ${STUDIO_CHANGES.max} studio changes start within ${STUDIO_CHANGES.windowSec} s of this scene`));
	}
	return {scenes: out, issues};
};

/** §4.3: spans, staging and forced cuts of one render (episode, or the Short `shortId`). Issues: TIMED_CODES only. */
export const stageShow = (sb: ShowStoryboard, tl: Timeline, format: Format, shortId: string | null, fps: number): Staged => {
	const raw = shortId ? shortSpans(sb, tl, shortId, fps) : episodeSpans(sb, tl, fps);
	const {scenes, issues} = resolveStaging(sb, raw, format, fps);
	const spans = applyForcedCuts(
		raw,
		scenes.filter((s) => s.forceCut).map((s) => s.sceneId),
	);
	return {news: isNewsMode(sb), spans, scenes, issues: issues.filter((i) => TIMED_CODES.has(i.code))};
};

/** Every scene's staging under the episode's rules (landscape staging in scene order), by scene id. */
const stagingsOf = (sb: ShowStoryboard): Map<string, SceneStaging> => {
	const spans = orderSpans(sb, null);
	const {scenes} = resolveStaging(sb, spans, 'landscape', 30, (k) => k);
	return new Map(scenes.map((st) => [st.sceneId, st]));
};
const backdropsOf = (sb: ShowStoryboard): Map<string, TopicId> => new Map([...stagingsOf(sb)].map(([id, st]) => [id, st.topic]));

/**
 * L2: the backdrop rule for one scene: the picture the episode shows behind it (its story's or segment's picture, the
 * plain wall for a head or tail scene, the picture before it for a beat). A Short scene's picture equals it.
 */
export const resolveBackdrop = (sb: ShowStoryboard, sceneId: string): TopicId => (isNewsMode(sb) ? (backdropsOf(sb).get(sceneId) ?? HOME_TOPIC) : HOME_TOPIC);
