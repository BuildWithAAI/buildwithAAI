/**
 * The weekly broadcast's rundown (owner decision, 2026-11-28: one broadcast of 5 to 8 minutes with several stories).
 * Pure: the caller supplies the week's radar files, our corrections and the options; nothing here reads a file or runs
 * a tool. The rules are the daily's rules plus what a round-up needs:
 *   - a story belongs to the week by the dates of the sources that vote for its status, never by the day we ran;
 *   - its state is the latest radar file's, its score the best one any file of the week gave it without the recency and
 *     novelty factors (a story the daily runs followed all week must not rank below its own first day);
 *   - two ids that share an article or a document are one story;
 *   - a slot's words come from the story's stored text (at most 1.5 spoken words per stored word): never pad. When the
 *     picked stories cannot carry 900 words, more stories are added, and when that is not possible there is no
 *     broadcast this week.
 */
import {addDays as weekAddDays, mondayOf, parseWeek, weekDates, weekId, weekOfDate, type IsoWeek} from '../../batch/lib/week.ts';
import {sourceKey, subjectKnown} from './radar.ts';
import type {GeneralCorrection, GeneralHeld, RadarFile, RadarIncident, RadarSource} from './types.ts';

export const WEEKLY_WORDS_PER_SECOND = 3.0;
/** The narration the gate of the weekly check accepts. */
export const WEEKLY_WORDS: [number, number] = [900, 1400];
/** The plan stays under this, so that pauses, Badger beats and the sources card fit inside 8 minutes. */
export const PLAN_MAX_WORDS = 1330;
export const WEEKLY_SECONDS: [number, number] = [300, 480];
export const SPOKEN_PER_STORED = 1.5;
export const MIN_STORIES = 3;
export const MAX_STORIES = 8;
export const THIN_BELOW = 5;
export const STALE_HOURS = 48;
export const SCAM_TYPES = ['phishing', 'drainer', 'social-engineering', 'deepfake-fraud', 'ai-phishing', 'malicious-ai-tool'];
const EXPLAINER_MISSING = "no strong 'one fix' explainer link";

export type WeekRange = {week: string; iso: IsoWeek; from: string; to: string; dates: string[]; endExclusive: string};

/** "2026-W48" -> Monday 23 November to Sunday 29 November 2026. */
export const weekRangeOf = (week: string): WeekRange | null => {
	const iso = parseWeek(week);
	if (!iso) return null;
	const dates = weekDates(iso);
	return {week: weekId(iso), iso, from: mondayOf(iso), to: dates[6], dates, endExclusive: weekAddDays(dates[6], 1)};
};
export const weekOf = (date: string): string => weekId(weekOfDate(date));

export type WeekFile = {date: string; path: string; sha256: string; file: RadarFile; sweep: boolean};

export type LaneGroup = 'crypto' | 'ai' | 'general';
export const laneGroupOf = (inc: RadarIncident): LaneGroup => (inc.lane === 'general' ? 'general' : inc.lane === 'ai' ? 'ai' : 'crypto');

export type WeekEntry = {
	id: string;
	kind: 'incident' | 'general';
	laneGroup: LaneGroup;
	/** The latest state, with the union of the week's sources (each as the latest file that has it wrote it). */
	inc: RadarIncident;
	mergedIds: string[];
	seenOn: string[];
	/** When a radar run last read this story's sources. */
	lastReadUtc: string;
	weeklyScore: number;
	/** The earliest date a voting tier-A/B source of the story was published inside the week, or null. */
	weekDate: string | null;
	/** Confirmed in an earlier file of the week, developing now: treated as developing and listed under corrections. */
	wentBack: boolean;
	storedWords: number;
	articles: number;
	eligible: boolean;
	leadEligible: boolean;
	reasons: string[];
	includedByOwner?: boolean;
	airedAs?: string | null;
};

const words = (s: string): number => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu) ?? []).length;

/** A tier-A/B source that votes for the status: the radar says so for crypto news; for incidents, not a listing and not hedged. */
export const votes = (s: RadarSource, general: boolean): boolean => (s.tier === 'A' || s.tier === 'B') && (general ? s.votes === true : !s.listedReport && !s.hedge);

/** Stored words of a story's distinct tier-A/B titles and excerpts: what a script can rest on. */
export const storedWordsOf = (inc: RadarIncident): {words: number; articles: number} => {
	const seen = new Set<string>();
	let n = 0;
	let articles = 0;
	for (const s of inc.sources) {
		if (s.tier === 'C' || s.listedReport) continue;
		const excerpt = (s.excerpt ?? '').trim();
		if (excerpt && !s.tracker) articles += seen.has(excerpt) ? 0 : 1;
		for (const t of [s.textWithheld ? '' : s.title, excerpt]) {
			if (!t || seen.has(t)) continue;
			seen.add(t);
			n += words(t);
		}
	}
	return {words: n, articles};
};

/** The score a file gave a story, without the factors that only say how new it was on that day. */
export const scoreWithoutAge = (inc: RadarIncident): number => {
	const f = inc.score.factors ?? {};
	const drop = ['recency', 'novelty'].map((k) => f[k]).filter(Boolean);
	const points = drop.reduce((a, x) => a + (x?.points ?? 0), 0);
	const weight = drop.reduce((a, x) => a + (x?.weight ?? 0), 0);
	return weight >= 100 ? 0 : Math.round(((inc.score.total - points) / (100 - weight)) * 1000) / 10;
};

/**
 * Every incident and crypto-news story of the week's files, one entry per story. Files are read oldest first: the latest
 * file gives the state, every file gives sources, the best file gives the score. Entries of one lane group that share
 * an article (or, for crypto news, a document) are merged under the newer id.
 */
export const unionWeek = (files: WeekFile[], week: WeekRange): WeekEntry[] => {
	const sorted = [...files].sort((a, b) => (a.file.generatedUtc < b.file.generatedUtc ? -1 : 1));
	type Acc = {inc: RadarIncident; sources: Map<string, RadarSource>; seenOn: string[]; lastReadUtc: string; score: number; statuses: string[]; mergedIds: string[]};
	const byId = new Map<string, Acc>();
	for (const f of sorted)
		for (const inc of [...f.file.top, ...f.file.alsoSeen, ...(f.file.general?.stories ?? [])]) {
			const acc: Acc = byId.get(inc.id) ?? {inc, sources: new Map(), seenOn: [], lastReadUtc: '', score: 0, statuses: [], mergedIds: []};
			acc.inc = inc; // the latest file wins
			for (const s of inc.sources) acc.sources.set(`${s.id} ${sourceKey(s)}`, s);
			if (!acc.seenOn.includes(f.date)) acc.seenOn.push(f.date);
			acc.lastReadUtc = f.file.generatedUtc;
			acc.score = Math.max(acc.score, scoreWithoutAge(inc));
			acc.statuses.push(inc.status);
			byId.set(inc.id, acc);
		}
	// one story under two ids (a missing daily file breaks the radar's id carry-over): merge on a shared article or document
	const accs = [...byId.values()];
	const keysOf = (a: Acc) => new Set([...a.sources.values()].filter((s) => !s.tracker).map(sourceKey));
	const merged: Acc[] = [];
	for (const a of accs.sort((x, y) => (x.lastReadUtc < y.lastReadUtc ? 1 : x.lastReadUtc > y.lastReadUtc ? -1 : x.inc.id < y.inc.id ? 1 : -1))) {
		const ak = keysOf(a);
		const into = merged.find((m) => {
			if (laneGroupOf(m.inc) !== laneGroupOf(a.inc) || !!m.inc.general !== !!a.inc.general) return false;
			if (a.inc.general?.docRef && a.inc.general.docRef === m.inc.general?.docRef) return true;
			return [...keysOf(m)].some((k) => ak.has(k));
		});
		if (!into) {
			merged.push(a);
			continue;
		}
		into.mergedIds.push(a.inc.id, ...a.mergedIds);
		for (const [k, s] of a.sources) if (!into.sources.has(k)) into.sources.set(k, s);
		for (const d of a.seenOn) if (!into.seenOn.includes(d)) into.seenOn.push(d);
		into.score = Math.max(into.score, a.score);
		into.statuses.unshift(...a.statuses);
	}
	return merged.map((a) => {
		const general = !!a.inc.general;
		const inc: RadarIncident = {...a.inc, sources: [...a.sources.values()]};
		const wentBack = inc.status === 'developing' && a.statuses.includes('confirmed');
		const inWeek = inc.sources
			.filter((s) => votes(s, general) && typeof s.publishedUtc === 'string')
			.map((s) => String(s.publishedUtc).slice(0, 10))
			.filter((d) => d >= week.from && d < week.endExclusive)
			.sort();
		// a tracker row has no publication time: an incident without one dated voting source falls back to its own date
		const anyDated = inc.sources.some((s) => votes(s, general) && typeof s.publishedUtc === 'string');
		const own = inc.dateUtc || inc.firstSeenUtc || '';
		const weekDate = inWeek[0] ?? (!anyDated && !general && own >= week.from && own < week.endExclusive ? own : null);
		const stored = storedWordsOf(inc);
		return {id: inc.id, kind: general ? 'general' : 'incident', laneGroup: laneGroupOf(inc), inc, mergedIds: [...new Set(a.mergedIds)], seenOn: a.seenOn.sort(), lastReadUtc: a.lastReadUtc, weeklyScore: a.score, weekDate, wentBack, storedWords: stored.words, articles: stored.articles, eligible: false, leadEligible: false, reasons: []};
	});
};

export type RundownOptions = {
	now: string;
	lead?: string;
	include?: string[];
	exclude?: string[];
	/** Ids with an unrecorded PIN A CORRECTION candidate. */
	openCorrections?: string[];
	/** incident id -> the slug of a Short of this week that told it. */
	aired?: Record<string, string>;
	corrections?: number;
	oneFix?: boolean;
};

/** Marks each entry eligible or not, with every reason (the rundown table shows them all). */
export const judge = (entries: WeekEntry[], o: RundownOptions): WeekEntry[] => {
	const include = new Set(o.include ?? []);
	const exclude = new Set(o.exclude ?? []);
	const open = new Set(o.openCorrections ?? []);
	const staleBefore = new Date(Date.parse(o.now) - STALE_HOURS * 3_600_000).toISOString();
	return entries.map((e) => {
		const reasons: string[] = [];
		const missing = e.inc.shortReady.missing;
		const owner = include.has(e.id);
		if (exclude.has(e.id)) reasons.push('excluded (--exclude)');
		if (!e.weekDate) reasons.push('not in the week: no voting tier-A/B source was published inside it');
		if ((e.inc.status !== 'confirmed' || e.wentBack) && !owner) reasons.push(e.wentBack ? 'developing again after it was confirmed this week (see corrections)' : 'developing: not confirmed (only through --include, labelled DEVELOPING)');
		if (e.kind === 'incident') {
			if (missing.includes('fewer than 2 independent sources')) reasons.push('fewer than 2 independent sources');
			// until the owner answers, a recap slot waives only the explainer; a mechanism no source states keeps the story out
			if (missing.includes('mechanism not stated by any source')) reasons.push('mechanism not stated by any source (the weekly waives only the explainer link)');
		} else {
			if (missing.includes('fewer than 2 independent outlets')) reasons.push('fewer than 2 independent outlets');
			if (missing.includes('sources disagree on the stage')) reasons.push('sources disagree on the stage');
		}
		if (open.has(e.id)) reasons.push('an unrecorded correction is open on it: pin the correction first');
		if (e.lastReadUtc && e.lastReadUtc < staleBefore) reasons.push(`its sources were last read ${e.lastReadUtc}, more than ${STALE_HOURS} hours before this run (a walk-back since then would be missed)`);
		if (e.storedWords < 12) reasons.push('no stored text to tell it from');
		const eligible = reasons.length === 0;
		// the lead and the Scam of the Week keep the radar's full bar for a published video
		const full = missing.filter((m) => m !== 'not confirmed' && m !== EXPLAINER_MISSING).length === 0;
		return {...e, eligible, leadEligible: eligible && full && e.inc.status === 'confirmed', reasons, ...(owner && eligible ? {includedByOwner: true} : {}), airedAs: o.aired?.[e.id] ?? null};
	});
};

export type Budget = {words: [number, number]; seconds: [number, number]};
export type Slot = {slot: string; prefix: string; entry: WeekEntry; related: WeekEntry[]; segments: string[]; budget: Budget; capacityWords: number};
export type Rundown = {
	ok: boolean;
	reason: string;
	slots: Slot[];
	scam: Slot | null;
	alternates: WeekEntry[];
	developing: WeekEntry[];
	notPicked: WeekEntry[];
	duplicates: Array<{id: string; of: string}>;
	fixed: {open: Budget; oneFix: Budget | null; corrections: Budget[]; outro: Budget};
	planned: {words: [number, number]; seconds: [number, number]};
	notes: string[];
};

const budget = (lo: number, hi: number): Budget => ({words: [lo, hi], seconds: [Math.round(lo / WEEKLY_WORDS_PER_SECOND), Math.round(hi / WEEKLY_WORDS_PER_SECOND)]});
const WEIGHTS = [3, 1.5, 1.4, 1.2, 1.1, 1, 1, 1];

/**
 * The words each slot may take: its maximum is what its stored text carries (1.5 spoken words per stored word, never
 * more than its share of the plan), its minimum is scaled so the planned minimum is 900. Null when the stories cannot
 * carry 900 words.
 */
export const budgets = (capacities: number[], o: {scamCapacity: number | null; oneFix: boolean; corrections: number; aired: boolean[]}): {stories: Budget[]; scam: Budget | null; fixed: Rundown['fixed']; planned: Rundown['planned']} | null => {
	const fixed: Rundown['fixed'] = {open: budget(70, 90), oneFix: o.oneFix ? budget(50, 70) : null, corrections: Array.from({length: o.corrections}, () => budget(30, 60)), outro: budget(30, 50)};
	const fixedList = [fixed.open, fixed.outro, ...(fixed.oneFix ? [fixed.oneFix] : []), ...fixed.corrections];
	const fixedMin = fixedList.reduce((a, b) => a + b.words[0], 0);
	const fixedMax = fixedList.reduce((a, b) => a + b.words[1], 0);
	const caps = [...capacities, ...(o.scamCapacity === null ? [] : [o.scamCapacity])];
	const weights = [...capacities.map((_, i) => WEIGHTS[i] ?? 1), ...(o.scamCapacity === null ? [] : [1])];
	const room = PLAN_MAX_WORDS - fixedMax;
	// shares of the room by weight, never above what the stored text carries; what a short story leaves goes to the others
	const max = caps.map(() => 0);
	let left = room;
	let open = caps.map((_, i) => i);
	while (left > 0.5 && open.length) {
		const w = open.reduce((a, i) => a + weights[i], 0);
		let given = 0;
		const next: number[] = [];
		for (const i of open) {
			const share = Math.min(caps[i] - max[i], (left * weights[i]) / w);
			max[i] += share;
			given += share;
			if (caps[i] - max[i] > 0.5) next.push(i);
		}
		left -= given;
		if (given < 0.5) break;
		open = next;
	}
	const maxR = max.map((x) => Math.floor(x));
	const total = maxR.reduce((a, b) => a + b, 0);
	if (fixedMin + total < WEEKLY_WORDS[0]) return null;
	const ratio = Math.min(1, (WEEKLY_WORDS[0] - fixedMin) / total);
	const all = maxR.map((hi, i) => {
		const aired = o.aired[i] === true;
		const lo = Math.min(hi, Math.ceil(hi * ratio));
		// a story that already ran as a Short this week is a recap: it takes the minimum
		return budget(lo, aired ? lo : hi);
	});
	const stories = all.slice(0, capacities.length);
	const scam = o.scamCapacity === null ? null : all[all.length - 1];
	const lo = fixedMin + all.reduce((a, b) => a + b.words[0], 0);
	const hi = fixedMax + all.reduce((a, b) => a + b.words[1], 0);
	if (hi < WEEKLY_WORDS[0]) return null;
	return {stories, scam, fixed, planned: {words: [lo, hi], seconds: [Math.round(lo / WEEKLY_WORDS_PER_SECOND), Math.round(hi / WEEKLY_WORDS_PER_SECOND)]}};
};

const capacityOf = (e: WeekEntry, related: WeekEntry[]): number => Math.floor(SPOKEN_PER_STORED * (e.storedWords + related.reduce((a, r) => a + r.storedWords, 0)));
const segmentsOf = (e: WeekEntry, lead: boolean): string[] => {
	const stated = e.kind === 'incident' && (e.inc.mechanismStatus === 'stated' || e.inc.mechanismKnown === true);
	return lead ? ['headline', stated ? 'howItWorked' : 'desk', 'desk'] : ['headline', 'desk'];
};

/** The rundown: lead, lane coverage, fill, caps, order, Scam of the Week, budgets, alternates. */
export const planRundown = (judged: WeekEntry[], o: RundownOptions): Rundown => {
	const notes: string[] = [];
	const byScore = (a: WeekEntry, b: WeekEntry) => b.weeklyScore - a.weeklyScore || (a.id < b.id ? -1 : 1);
	const eligible = judged.filter((e) => e.eligible).sort(byScore);
	// 1. a crypto-news story about an incident of the rundown is told in that incident's slot (it keeps its own status)
	const relatedOf = new Map<string, WeekEntry[]>();
	const merged = new Set<string>();
	for (const g of eligible.filter((e) => e.kind === 'general'))
		for (const rid of g.inc.general?.relatedIncidentIds ?? []) {
			const host = eligible.find((e) => e.kind === 'incident' && (e.id === rid || e.mergedIds.includes(rid)));
			if (!host || merged.has(g.id)) continue;
			relatedOf.set(host.id, [...(relatedOf.get(host.id) ?? []), g]);
			merged.add(g.id);
		}
	// reports the radar could not merge but lists as possibly the same act never take two slots
	const duplicates: Rundown['duplicates'] = [];
	const pool: WeekEntry[] = [];
	for (const e of eligible.filter((x) => !merged.has(x.id))) {
		const dup = pool.find((p) => (p.inc.general?.relatedIds ?? []).includes(e.id) || (e.inc.general?.relatedIds ?? []).includes(p.id));
		if (dup && e.kind === 'general') duplicates.push({id: e.id, of: dup.id});
		else pool.push(e);
	}
	const fail = (reason: string): Rundown => ({ok: false, reason, slots: [], scam: null, alternates: pool.slice(0, 3), developing: judged.filter((e) => e.inc.status !== 'confirmed' || e.wentBack), notPicked: judged.filter((e) => !e.eligible), duplicates, fixed: {open: budget(70, 90), oneFix: null, corrections: [], outro: budget(30, 50)}, planned: {words: [0, 0], seconds: [0, 0]}, notes});
	if (pool.length < MIN_STORIES) return fail(`No broadcast this week: ${pool.length} eligible stor${pool.length === 1 ? 'y' : 'ies'}, and a broadcast needs at least ${MIN_STORIES}.`);

	// 2. the lead
	let lead = o.lead ? pool.find((e) => e.id === o.lead) : undefined;
	if (o.lead && !lead) return fail(`--lead ${o.lead}: not an eligible story of the week.`);
	if (!lead) {
		const full = pool.filter((e) => e.leadEligible);
		lead = full.find((e) => e.articles >= 3) ?? full[0] ?? pool[0];
		if (lead.articles < 3) notes.push(`No story has 3 stored tier-A/B articles: the lead (${lead.id}) rests on ${lead.articles} and stays short.`);
		if (!lead.leadEligible) notes.push(`No story passes the radar's full bar: the lead (${lead.id}) is the best eligible one.`);
	} else notes.push(`Lead chosen by hand (--lead ${o.lead}).`);

	// caps: at most 3 crypto-news stories, 2 of one category, 3 incidents of one type
	const picked: WeekEntry[] = [lead];
	const fits = (e: WeekEntry): boolean => {
		if (picked.includes(e)) return false;
		if (e.kind === 'general') return picked.filter((p) => p.kind === 'general').length < 3 && picked.filter((p) => p.inc.general?.category === e.inc.general?.category).length < 2;
		return picked.filter((p) => p.kind === 'incident' && p.inc.type === e.inc.type).length < 3;
	};
	// 3. lane coverage
	for (const group of ['crypto', 'general', 'ai'] as const) {
		if (picked.some((p) => p.laneGroup === group)) continue;
		const best = pool.find((e) => e.laneGroup === group && fits(e));
		if (best) picked.push(best);
	}
	// 6 (first pass). the Scam of the Week: the best user-facing scam that passes the full bar and is not the lead
	const scamEntry = pool.find((e) => e !== lead && e.kind === 'incident' && e.leadEligible && SCAM_TYPES.includes(e.inc.type)) ?? null;
	if (scamEntry && picked.includes(scamEntry)) picked.splice(picked.indexOf(scamEntry), 1);
	const candidates = () => pool.filter((e) => e !== scamEntry && fits(e));
	// 4. fill, then add stories while the stored text cannot carry 900 words
	const target = pool.length >= 6 ? 5 : 4;
	while (picked.length < target && candidates().length) picked.push(candidates()[0]);
	const plan = () => budgets(picked.map((e) => capacityOf(e, relatedOf.get(e.id) ?? [])), {scamCapacity: scamEntry ? capacityOf(scamEntry, []) : null, oneFix: o.oneFix !== false, corrections: o.corrections ?? 0, aired: picked.map((e) => !!e.airedAs)});
	let b = plan();
	while (!b && picked.length < MAX_STORIES && candidates().length) {
		picked.push(candidates()[0]);
		b = plan();
	}
	if (picked.length > target) notes.push(`${picked.length} short stories instead of ${target}: the stored text of fewer could not carry ${WEEKLY_WORDS[0]} words.`);
	if (picked.length < MIN_STORIES) return fail(`No broadcast this week: only ${picked.length} stor${picked.length === 1 ? 'y fits' : 'ies fit'} the rundown (a broadcast needs at least ${MIN_STORIES}).`);
	if (!b) {
		const cap = picked.reduce((a, e) => a + capacityOf(e, relatedOf.get(e.id) ?? []), 0) + (scamEntry ? capacityOf(scamEntry, []) : 0);
		return {...fail(`No broadcast this week: not enough sourced material. The ${picked.length} eligible stor${picked.length === 1 ? 'y' : 'ies'} carry about ${cap} spoken words (${SPOKEN_PER_STORED} per stored word); a broadcast needs ${WEEKLY_WORDS[0]}. Publish nothing rather than pad.`), alternates: pool.filter((e) => !picked.includes(e)).slice(0, 3)};
	}
	// 5. order: the lead, then security and crypto news in turn where possible, the lowest score last
	const rest = picked.slice(1).sort(byScore);
	const ordered: WeekEntry[] = [lead];
	while (rest.length) {
		const last = ordered[ordered.length - 1];
		const i = rest.length > 1 ? rest.slice(0, -1).findIndex((e) => (e.kind === 'general') !== (last.kind === 'general')) : -1;
		ordered.push(...rest.splice(i >= 0 ? i : 0, 1));
	}
	const order = ordered.map((e) => picked.indexOf(e));
	const slots: Slot[] = ordered.map((e, i) => ({slot: i === 0 ? 'lead' : `story-${i + 1}`, prefix: `s${i + 1}`, entry: e, related: relatedOf.get(e.id) ?? [], segments: segmentsOf(e, i === 0), budget: b!.stories[order[i]], capacityWords: capacityOf(e, relatedOf.get(e.id) ?? [])}));
	const scam: Slot | null = scamEntry && b.scam ? {slot: 'scam-of-the-week', prefix: 'sw', entry: scamEntry, related: [], segments: ['scamOfTheWeek'], budget: b.scam, capacityWords: capacityOf(scamEntry, [])} : null;
	const used = new Set([...ordered, ...(scamEntry ? [scamEntry] : [])]);
	return {
		ok: true,
		reason: `${ordered.length} stories${scam ? ' and a Scam of the Week' : ''}.`,
		slots,
		scam,
		alternates: pool.filter((e) => !used.has(e)).slice(0, 3),
		developing: judged.filter((e) => (e.inc.status !== 'confirmed' || e.wentBack) && !used.has(e)),
		notPicked: judged.filter((e) => !used.has(e)),
		duplicates,
		fixed: b.fixed,
		planned: b.planned,
		notes,
	};
};

export type Coverage = {days: Array<{date: string; dailyFile: boolean; generalBlock: boolean}>; sweep: {path: string; runDate: string; windowDays: number} | null; thin: boolean; line: string};

/** Which days of the week the radar covered. A week with fewer than 5 daily files that carry a crypto-news block is thin. */
export const coverageOf = (week: WeekRange, files: WeekFile[], sweepDate: string | null): Coverage => {
	const days = week.dates.map((date) => {
		const f = files.find((x) => !x.sweep && x.date === date);
		return {date, dailyFile: !!f, generalBlock: !!f?.file.general};
	});
	const sweepFile = files.find((x) => x.sweep);
	const withBlock = days.filter((d) => d.generalBlock).length;
	const thin = withBlock < THIN_BELOW;
	const missing = days.filter((d) => !d.generalBlock).map((d) => (d.dailyFile ? `${d.date} (no crypto-news block)` : d.date));
	const line = thin
		? `Thin week: ${withBlock} of 7 daily radar files carry a crypto-news block (missing: ${missing.join(', ')}). Stories from the missing days are in this rundown only if a feed still carried them on ${sweepDate ?? 'the sweep day'}.`
		: `Coverage: ${withBlock} of 7 daily radar files carry a crypto-news block${missing.length ? ` (missing: ${missing.join(', ')})` : ''}.`;
	return {days, sweep: sweepFile ? {path: sweepFile.path, runDate: sweepFile.date, windowDays: 7} : null, thin, line};
};

/** The standing OPSEC tip of the week: by ISO week number, skipping the tips of the last four broadcasts. */
export const pickTip = <T extends {id: string}>(tips: T[], week: IsoWeek, recent: string[] = []): T | null => {
	if (!tips.length) return null;
	for (let k = 0; k < tips.length; k++) {
		const t = tips[(week.week + k) % tips.length];
		if (!recent.includes(t.id)) return t;
	}
	return tips[week.week % tips.length];
};

/** Counts for the "week in numbers" analysis: stories our radar logged, by lane, never cases or bills. */
export const weekNumbers = (entries: WeekEntry[]): Record<string, number> => {
	const inWeek = entries.filter((e) => e.weekDate);
	const n = (f: (e: WeekEntry) => boolean) => inWeek.filter(f).length;
	return {stories: inWeek.length, cryptoSecurity: n((e) => e.laneGroup === 'crypto'), aiSecurity: n((e) => e.laneGroup === 'ai'), cryptoNews: n((e) => e.laneGroup === 'general'), confirmed: n((e) => e.inc.status === 'confirmed' && !e.wentBack), developing: n((e) => e.inc.status !== 'confirmed' || e.wentBack)};
};

export const heldOf = (files: WeekFile[]): GeneralHeld[] => {
	const out = new Map<string, GeneralHeld>();
	for (const f of files) for (const h of f.file.general?.held ?? []) out.set(h.id, h);
	return [...out.values()];
};
export const radarCorrectionsOf = (files: WeekFile[]): GeneralCorrection[] => files.flatMap((f) => f.file.general?.corrections ?? []);

/** A name the brief may allowlist for the gate: known subjects only (radar.ts subjectKnown). */
export const knownNames = (entries: WeekEntry[]): string[] => [...new Set(entries.filter((e) => subjectKnown(e.inc)).flatMap((e) => (e.inc.general ? e.inc.general.actors : [e.inc.protocol])).filter(Boolean))];
