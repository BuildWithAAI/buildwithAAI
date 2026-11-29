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
import {citableLosses, sourceKey, subjectKnown} from './radar.ts';
import {aliasesFor, duplicateRefs, namesMatch, refAmbiguous, shareRef} from './match.ts';
import {aboutAPerson, PERSON_REASON} from './select.ts';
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

/** Why a story counts as this week's news: the item, and what it is (audit 2026-11-28, blocking 6). */
export type InWeekItem = {date: string; sourceId: string; url: string; publisher: string; title: string; tier: string; why: string};
/** An item the radar attached to an incident that is not about it: kept out of the weekly entirely. */
export type NotAbout = {sourceId: string; url: string; publisher: string; title: string; publishedUtc: string | null; tier: string; reason: string};

export type WeekEntry = {
	id: string;
	/** The item that puts the story in the week, or null. */
	inWeek: InWeekItem | null;
	/** Items the radar attached that are not about this incident (product articles, mentions, round-ups). */
	notAbout: NotAbout[];
	/** The weekly's own reason when it took a radar "confirmed" back to developing, else null. */
	downgraded: string | null;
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

// ---------------------------------------------------------------------------------------------------------------
// Is an item about the incident? (audit 2026-11-28, blocking 6: a product article attached by brand name put a
// six-week-old incident in the week.) The radar clusters by name; the weekly does not trust that for its own rules.

/** Words that say an item is about a security incident or its aftermath (a hack, a theft, a breach, a post-mortem ...). */
// "losses", "outflows" and "recover" are not here: a business item about the subject's losses or outflows is not about
// the incident (repair round 2); an item about recovered funds also names stolen, hack, exploit or a freeze
const INCIDENT_WORD =
	/\b(?:hack(?:s|ed|ers?|ing)?|exploit(?:s|ed|ers?)?|breach(?:es|ed)?|drain(?:s|ed|ers?)?|stol(?:e|en)|theft|thie(?:f|ves)|heist|loot(?:ed)?|attack(?:s|ed|ers?)?|compromis(?:e|ed|es)|phish(?:ing|ed|ers?)?|scam(?:s|med|mers?)?|fraud(?:s|sters?)?|incident|post-?mortem|vulnerab\w*|flaws?|zero-?days?|malicious|malware|backdoor(?:ed|s)?|leak(?:s|ed)?|exposed|exposure|ransomware|deepfakes?|voice[- ]clon\w*|prompt[- ]injection|jailbreak\w*|siphon\w*|laundr\w*|mixers?|coinjoins?|forfeit\w*|seiz(?:e|ed|ure)|frozen|freez(?:e|es|ing)|refunds?|reimburs\w*|compensat\w*|payouts?|victims?|stolen|suspicious)\b/i;
/** Outflows a security alert flags ("Alert: X outflows", "flagged outflows of ..."): an incident word; plain outflows are not. */
const ALERT_OUTFLOW = /\b(?:alerts?|flag(?:s|ged)?|suspicious|abnormal|unusual|anomal\w*)\b[^.!?]{0,60}?\boutflows?\b|\boutflows?\b[^.!?]{0,60}?\b(?:flagged|suspicious|abnormal|unusual)\b/i;
/** A headline that only cites the subject as a reference point ("UK Regulator Cites Binance Hack as It Plans ..."). */
const MENTION_CUE = /\b(?:cites?|cited|citing|recalls?|recalling|invokes?|invoking|in the wake of|lessons? from|echo(?:es|ing)|compar(?:es|ed|ing) to|likens?|like)\b/i;
/** Words of a subject that name nothing by themselves. */
const GENERIC = new Set(['the', 'and', 'of', 'for', 'unknown', 'subject', 'bridge', 'protocol', 'finance', 'financial', 'users', 'user', 'labs', 'lab', 'exchange', 'wallet', 'wallets', 'network', 'chain', 'dao', 'amm', 'perps', 'cex', 'dex', 'app', 'apps', 'foundation', 'capital', 'markets', 'group', 'inc', 'ltd', 'llc', 'token', 'tokens', 'crypto', 'defi', 'swap', 'vault', 'vaults', 'pool', 'pools', 'company', 'trader', 'traders', 'investor', 'investors']);
/** A headline of a round-up or recap of several stories (the radar flags only some of them). */
const RECAP = /\b(?:weekly|daily|morning|evening|week in|this week in)\s+(?:recap|round-?up|review|wrap(?:-up)?|digest|brief(?:ing)?)\b|\bround-?up\b|\|\s*recap\b|\bnewsletter\b/i;
/**
 * A headline about an asset's price move: market talk, never a source for a security story ("losses rise to $5M" is
 * not). A move with a $ figure or a percentage ("ETH price drops 8% as ... hack rattles markets"), or a price, shares or
 * stock subject right before a move verb with no figure at all ("<subject> shares slide as hack losses mount").
 */
const MOVE = '(?:slips?|slid|slides?|sliding|falls?|fell|drops?|dropped|dips?|dipped|rises?|rose|jumps?|jumped|surges?|surged|rall(?:y|ies|ied)|climbs?|climbed|tumbles?|tumbled|plunges?|plunged|soars?|soared|sinks?|sank|slumps?|slumped|crash(?:es|ed)?)';
const PRICE_MOVE = new RegExp(
	`\\b(?:bitcoin|btc|ether|ethereum|eth|solana|sol|xrp|bnb|doge(?:coin)?|altcoins?|memecoins?|token|tokens|coin|coins|price|prices|shares|stocks?|markets?)\\b[^.!?]{0,20}?\\b${MOVE}\\b[^.!?]{0,30}?(?:\\$\\s?\\d|\\d+(?:\\.\\d+)?\\s?%)` +
		`|\\b(?:price|prices|shares|stocks?)\\s+${MOVE}\\b`,
	'i',
);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The words of an incident's subject that name it ("Atoshi Bridge" -> Atoshi); none for a withheld subject. */
export const subjectWords = (protocol: string): string[] =>
	[...new Set((protocol.match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? []).filter((w) => w.length >= 3 && !/^v\d+$/i.test(w) && !GENERIC.has(w.toLowerCase())))];

/**
 * Is a source about the incident, and why? An incident database row and a post-mortem are; a news item must name the
 * subject in its headline (never only in passing, after "cites" or "like"), say something about an incident in its
 * headline or excerpt, and not be a newsletter round-up. A subject the radar withheld (it may be a person) can never be
 * checked, so its news items are not counted: the weekly says less rather than more.
 */
export const aboutIncident = (s: RadarSource, inc: RadarIncident): {about: true; why: string} | {about: false; reason: string} => {
	if (s.tracker || s.kind === 'structured') return {about: true, why: `the incident database ${s.publisher ?? s.id} lists the incident`};
	// spec "public copy" 5.2: a source read from a public copy has no headline to check. The radar attached it on that
	// day; it is kept (it counts 0 stored words, so it adds nothing a script could rest on)
	if (s.textMissing) return {about: true, why: `${s.publisher ?? s.id} reports it (read from the public radar copy: no headline stored)`};
	if (s.listedReport) return {about: true, why: 'a report an incident database lists (discovery only, never a vote)'};
	if (s.kind === 'postmortem') return {about: true, why: `a post-mortem of the incident (${s.publisher ?? s.id})`};
	if (s.roundup || RECAP.test(s.title ?? '')) return {about: false, reason: 'a newsletter round-up or recap of several stories'};
	if (PRICE_MOVE.test(s.title ?? '')) return {about: false, reason: 'a market item (a price move in its headline)'};
	const words = subjectWords(inc.protocol ?? '');
	if (!words.length) return {about: false, reason: 'the subject is withheld or generic, so nothing shows the item is about this incident'};
	const title = s.title ?? '';
	const named = words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(w)}(?:['’]s)?(?![\\p{L}\\p{N}])`, 'iu').test(title));
	if (!named.length) return {about: false, reason: `its headline does not name ${inc.protocol}`};
	if (named.every((w) => new RegExp(`${MENTION_CUE.source}[^.!?]{0,40}?(?<![\\p{L}\\p{N}])${esc(w)}`, 'iu').test(title))) return {about: false, reason: `its headline only cites ${inc.protocol} as a reference; the item is about something else`};
	if (!INCIDENT_WORD.test(title) && !INCIDENT_WORD.test(s.excerpt ?? '') && !ALERT_OUTFLOW.test(title) && !ALERT_OUTFLOW.test(s.excerpt ?? '')) return {about: false, reason: `it names ${inc.protocol} but says nothing about an incident (a product, business or market item)`};
	return {about: true, why: s.statement ? `${s.publisher ?? s.id} relays ${inc.protocol}'s own statement on the incident` : `a follow-up on the incident: the headline names ${inc.protocol} and the item is about the incident`};
};

/** After items are set aside, does what is left still confirm the incident (the radar's status rule, read as a floor)? */
const stillConfirms = (kept: RadarSource[]): boolean => {
	const v = kept.filter((s) => votes(s, false) && !s.tracker && !s.roundup);
	if (v.some((s) => s.tier === 'A' && s.confirmsAlone !== false)) return true;
	if (v.some((s) => s.tier === 'B' && !!s.statement)) return true;
	return new Set(v.map((s) => (s.origin || s.publisher || s.id).toLowerCase())).size >= 2;
};

/**
 * An incident with only the items about it: sources, facts, losses, the post-mortem link and the mechanism note of an
 * item that is not about it go, so no figure or correction can come from it. When an item that voted was set aside and
 * what is left does not confirm the incident, the weekly treats it as developing.
 */
export const aboutOnly = (inc: RadarIncident): {inc: RadarIncident; notAbout: NotAbout[]; downgraded: string | null} => {
	if (inc.general) return {inc, notAbout: [], downgraded: null};
	const kept: RadarSource[] = [];
	const notAbout: NotAbout[] = [];
	const droppedVoter: RadarSource[] = [];
	for (const s of inc.sources) {
		const a = aboutIncident(s, inc);
		if (a.about) kept.push(s);
		else {
			notAbout.push({sourceId: s.id, url: sourceKey(s), publisher: s.publisher ?? s.id, title: s.title ?? '', publishedUtc: typeof s.publishedUtc === 'string' ? s.publishedUtc : null, tier: s.tier, reason: a.reason});
			if (votes(s, false)) droppedVoter.push(s);
		}
	}
	if (!notAbout.length) return {inc, notAbout, downgraded: null};
	const urls = new Set(kept.flatMap((s) => [s.url, s.urlRef].filter((x): x is string => !!x)));
	const keptUrl = (u: string | null | undefined) => !!u && urls.has(u);
	// a fact or a figure belongs to a kept source by its urlRef when its link is withheld: a withheld link is only the
	// outlet's address, which several sources share (2026-11-29 verifier finding)
	// every key of every kept source (its ref, its urlRef and its url): sourceKey gives the ref first, while facts and
	// figures carry a url (repair round 2: matching them against refs only dropped every figure of the incident)
	const keys = new Set(kept.flatMap((s) => [s.ref, s.urlRef, s.url].filter((x): x is string => !!x)));
	const keptEntry = (e: {url?: string | null; urlRef?: string; ref?: string}) => {
		const key = e.ref || e.urlRef || e.url;
		return !!key && keys.has(key);
	};
	let status = inc.status;
	let statusReason = inc.statusReason;
	let downgraded: string | null = null;
	if (inc.status === 'confirmed' && droppedVoter.length && !stillConfirms(kept)) {
		downgraded = `the radar's confirmation counted ${[...new Set(droppedVoter.map((s) => s.publisher ?? s.id))].join(', ')}, whose item is not about this incident; what is left does not confirm it`;
		status = 'developing';
		statusReason = `developing in the weekly: ${downgraded}`;
	}
	const postMortem = keptUrl(inc.postMortemUrl) ? inc.postMortemUrl : (kept.find((s) => s.kind === 'postmortem')?.url ?? null);
	const note = inc.mechanismNote && !keptUrl(inc.mechanismNote.url) ? undefined : inc.mechanismNote;
	return {
		inc: {
			...inc,
			status,
			statusReason,
			sources: kept,
			facts: inc.facts.filter((f) => keptEntry(f as {url?: string | null; urlRef?: string; ref?: string})),
			reportedLosses: citableLosses(inc).filter((l) => keptEntry(l as {url?: string | null; urlRef?: string; ref?: string})),
			postMortemUrl: postMortem,
			mechanismNote: note,
			shortReady: status === inc.status ? inc.shortReady : {ready: false, missing: [...new Set(['not confirmed', ...inc.shortReady.missing])]},
		},
		notAbout,
		downgraded,
	};
};

/**
 * Every incident and crypto-news story of the week's files, one entry per story. Files are read oldest first: the latest
 * file gives the state, every file gives sources, the best file gives the score. Entries of one lane group that share
 * an article (or, for crypto news, a document) are merged under the newer id. An incident keeps only the items about it
 * (aboutOnly), in every file, before anything is merged or dated.
 */
export const unionWeek = (files: WeekFile[], week: WeekRange): WeekEntry[] => {
	const sorted = [...files].sort((a, b) => (a.file.generatedUtc < b.file.generatedUtc ? -1 : 1));
	// person: any file's row for this id was about a person (repair round 5): the mark is sticky, so a later file's
	// unmarked row (same id, or another id merged into it) never lifts it, and its tracker records are never carried
	type Acc = {inc: RadarIncident; sources: Map<string, RadarSource>; seenOn: string[]; lastReadUtc: string; score: number; statuses: string[]; mergedIds: string[]; notAbout: Map<string, NotAbout>; downgraded: string | null; person: boolean};
	const byId = new Map<string, Acc>();
	const isTracker = (s: RadarSource) => s.tracker === true || s.kind === 'structured';
	// refs that never make two rows one story: a midnight ref (refAmbiguous), or a ref on two entries of one file
	const ambiguous = new Set<string>();
	for (const f of sorted)
		for (const r of duplicateRefs([...f.file.top, ...f.file.alsoSeen, ...(f.file.general?.stories ?? [])].map((x) => x.sources.map((s) => s.ref)))) ambiguous.add(r);
	// an article's key in the week's sources: its ref (the one key a full and a public file share), but its link (or the
	// withheld link's stable key) when the ref is ambiguous: two articles of one outlet that share a ref (same second,
	// midnight) stay two (repair round 5)
	const keyOf = (s: RadarSource) => `${s.id} ${s.ref && refAmbiguous(s.ref, ambiguous) ? (s.urlRef || s.url || s.ref) : sourceKey(s)}`;
	for (const f of sorted)
		for (const raw of [...f.file.top, ...f.file.alsoSeen, ...(f.file.general?.stories ?? [])]) {
			const {inc, notAbout, downgraded} = aboutOnly(raw);
			const acc: Acc = byId.get(inc.id) ?? {inc, sources: new Map(), seenOn: [], lastReadUtc: '', score: 0, statuses: [], mergedIds: [], notAbout: new Map(), downgraded: null, person: false};
			acc.inc = inc; // the latest file wins
			acc.person ||= aboutAPerson(raw) || aboutAPerson(inc);
			acc.downgraded = downgraded;
			for (const n of notAbout) acc.notAbout.set(`${n.sourceId} ${n.url}`, n);
			for (const s of inc.sources) acc.sources.set(keyOf(s), s);
			if (!acc.seenOn.includes(f.date)) acc.seenOn.push(f.date);
			acc.lastReadUtc = f.file.generatedUtc;
			acc.score = Math.max(acc.score, scoreWithoutAge(inc));
			acc.statuses.push(inc.status);
			byId.set(inc.id, acc);
		}
	// a person row's tracker records are never carried (P4: its record ref leads to the person)
	for (const a of byId.values()) if (a.person) for (const [k, s] of a.sources) if (isTracker(s)) a.sources.delete(k);
	// one story under two ids (a missing daily file breaks the radar's id carry-over): merge on a shared article or
	// document. Repair round 5: the round-3 identity rules hold here too: an ambiguous ref (midnight, or on two entries of
	// one file) never joins two rows, two rows whose subjects both have names that differ are two stories, and a row
	// about a person is never merged with another
	const accs = [...byId.values()];
	const keysOf = (a: Acc) => [...a.sources.values()].filter((s) => !isTracker(s)).map(sourceKey);
	const named = (x: RadarIncident) => (x.protocol && x.protocol !== 'Unknown subject' ? x.protocol : null);
	const contradicted = (x: RadarIncident, y: RadarIncident) => {
		const a = named(x);
		const b = named(y);
		return !!a && !!b && !namesMatch(aliasesFor(a), aliasesFor(b));
	};
	const merged: Acc[] = [];
	for (const a of accs.sort((x, y) => (x.lastReadUtc < y.lastReadUtc ? 1 : x.lastReadUtc > y.lastReadUtc ? -1 : x.inc.id < y.inc.id ? 1 : -1))) {
		const ak = keysOf(a);
		const into = merged.find((m) => {
			if (m.person || a.person) return false;
			if (laneGroupOf(m.inc) !== laneGroupOf(a.inc) || !!m.inc.general !== !!a.inc.general) return false;
			if (a.inc.general?.docRef && a.inc.general.docRef === m.inc.general?.docRef) return true;
			if (contradicted(m.inc, a.inc)) return false;
			return shareRef(keysOf(m), ak, ambiguous);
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
		for (const [k, n] of a.notAbout) if (!into.notAbout.has(k)) into.notAbout.set(k, n);
		into.downgraded ??= a.downgraded;
	}
	return merged.map((a) => {
		const general = !!a.inc.general;
		const inc: RadarIncident = {...a.inc, sources: [...a.sources.values()]};
		const wentBack = inc.status === 'developing' && a.statuses.includes('confirmed');
		// the item that puts the story in the week: the earliest voting tier-A/B item about it, published inside the week
		const dated = inc.sources
			.filter((s) => votes(s, general) && typeof s.publishedUtc === 'string')
			.map((s) => ({s, date: String(s.publishedUtc).slice(0, 10)}))
			.filter((x) => x.date >= week.from && x.date < week.endExclusive)
			.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.s.publishedUtc ?? '') < (y.s.publishedUtc ?? '') ? -1 : 1));
		const itemOf = (s: RadarSource, date: string, why: string): InWeekItem => ({date, sourceId: s.id, url: sourceKey(s), publisher: s.publisher ?? s.id, title: s.textMissing ? '' : general ? (s.citeAs ?? `${s.publisher ?? s.id} article`) : (s.title ?? ''), tier: s.tier, why});
		let inWeek: InWeekItem | null = null;
		if (dated[0]) {
			const a0 = general ? null : aboutIncident(dated[0].s, inc);
			inWeek = itemOf(dated[0].s, dated[0].date, general ? `${dated[0].s.publisher ?? dated[0].s.id} reports this story (${inc.general?.categoryLabel ?? 'crypto news'}) and votes for its status` : a0 && a0.about ? a0.why : 'an item about the incident');
		} else {
			// a tracker row has no publication time: an incident without one dated voting source falls back to its own date,
			// and the item is the database row that dates it
			const anyDated = inc.sources.some((s) => votes(s, general) && typeof s.publishedUtc === 'string');
			const own = inc.dateUtc || inc.firstSeenUtc || '';
			const row = inc.sources.find((s) => s.tracker && votes(s, general));
			if (!anyDated && !general && row && own >= week.from && own < week.endExclusive) inWeek = itemOf(row, own, `the incident database ${row.publisher ?? row.id} dates the incident ${own}; no outlet has published about it`);
		}
		const stored = storedWordsOf(inc);
		// the sticky person mark travels with the entry: aboutAPerson(inc) reads publicOmit
		if (a.person && !inc.publicOmit) inc.publicOmit = 'personRecord';
		return {id: inc.id, inWeek, notAbout: [...a.notAbout.values()], downgraded: a.downgraded, kind: general ? 'general' : 'incident', laneGroup: laneGroupOf(inc), inc, mergedIds: [...new Set(a.mergedIds)], seenOn: a.seenOn.sort(), lastReadUtc: a.lastReadUtc, weeklyScore: a.score, weekDate: inWeek?.date ?? null, wentBack, storedWords: stored.words, articles: stored.articles, eligible: false, leadEligible: false, reasons: []};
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
		// a row about a person (the public copy omits it) is never in the broadcast: --include and --lead cannot lift this
		// reason, and planRundown takes slots, related stories and the lead only from eligible rows (verify3:day-two)
		if (aboutAPerson(e.inc)) reasons.push(PERSON_REASON);
		if (exclude.has(e.id)) reasons.push('excluded (--exclude)');
		if (!e.weekDate) reasons.push(`not in the week: no voting tier-A/B item about it was published inside it${e.notAbout.length ? ` (set aside as not about it: ${e.notAbout.map((n) => `${n.publisher}${n.publishedUtc ? ` ${n.publishedUtc.slice(0, 10)}` : ''}, ${n.reason}`).join('; ')})` : ''}`);
		if ((e.inc.status !== 'confirmed' || e.wentBack) && !owner) reasons.push(e.downgraded ? `developing in the weekly: ${e.downgraded}` : e.wentBack ? 'developing again after it was confirmed this week (see corrections)' : 'developing: not confirmed (only through --include, labelled DEVELOPING)');
		if (e.kind === 'incident') {
			if (missing.includes('fewer than 2 independent sources')) reasons.push('fewer than 2 independent sources');
			// until the owner answers, a recap slot waives only the explainer; a mechanism no source states keeps the story out
			if (missing.includes('mechanism not stated by any source')) reasons.push('mechanism not stated by any source (the weekly waives only the explainer link)');
		} else {
			if (missing.includes('fewer than 2 independent outlets')) reasons.push('fewer than 2 independent outlets');
			if (missing.includes('sources disagree on the stage') || e.inc.general?.stageDisputed) reasons.push('sources disagree on the stage');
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
	if (o.lead && !lead) {
		const asked = judged.find((e) => e.id === o.lead || e.mergedIds.includes(o.lead as string));
		return fail(asked?.reasons.includes(PERSON_REASON) ? `--lead ${o.lead}: refused, ${PERSON_REASON}.` : `--lead ${o.lead}: not an eligible story of the week.`);
	}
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
/** Held stories as counts only: their ids, outlets and stages stay in the radar's private cache, never in a brief. */
export const heldCounts = (held: GeneralHeld[]): {count: number; byReason: Record<string, number>; byCategory: Record<string, number>} => ({
	count: held.length,
	byReason: held.reduce<Record<string, number>>((a, h) => ((a[h.reason] = (a[h.reason] ?? 0) + 1), a), {}),
	byCategory: held.reduce<Record<string, number>>((a, h) => ((a[h.category || 'other'] = (a[h.category || 'other'] ?? 0) + 1), a), {}),
});
export const radarCorrectionsOf = (files: WeekFile[]): GeneralCorrection[] => files.flatMap((f) => f.file.general?.corrections ?? []);

/** A name the brief may allowlist for the gate: known subjects only (radar.ts subjectKnown). */
export const knownNames = (entries: WeekEntry[]): string[] => [...new Set(entries.filter((e) => subjectKnown(e.inc) && !aboutAPerson(e.inc)).flatMap((e) => (e.inc.general ? e.inc.general.actors : [e.inc.protocol])).filter(Boolean))];
