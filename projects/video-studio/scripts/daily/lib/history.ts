/**
 * The data behind the "real analysis" every daily video needs (owner rule; news gate R7):
 *   - tracker rows: DefiLlama /hacks records for the last 30 days, read from the radar's polite on-disk cache
 *     (.cache/radar/sources/defillama-hacks.json, format v1). Only the structured head of each stored excerpt is used
 *     (name · date · loss · classification · target · chains): no free text, so no names or mechanics leak in.
 *   - radar history: the radar's own daily files of the last 30 days: the full file (.cache/radar/full) where it is on this
 *     machine, else its public copy (content/zoora-security/radar/<date>.json, no source text).
 *   - our previous episodes (content/zoora-security/<date>-<slug>/), so a story is not repeated.
 * Nothing here fetches. Missing or stale data makes an opportunity unavailable, with the reason.
 */
import {existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fullUnderContentError, isFullSchema, isPublicSchema, publicToRadarFile, readRadarFile} from './radar.ts';
import type {RadarFile, RadarIncident} from './types.ts';
import {addDays, daysBetween, isDate, isRecord, parseDateSlug, readJson, str} from './util.ts';
import {duplicateRefs} from './match.ts';

/** The ref of each source entry of a radar file's rows, as read (radar history.article_ref): one list per row. */
const rowRefs = (doc: Record<string, unknown>): string[][] => {
	const rows = [...['top', 'alsoSeen', 'listedOnly'].flatMap((g) => (Array.isArray(doc[g]) ? (doc[g] as unknown[]) : [])), ...(isRecord(doc.general) && Array.isArray(doc.general.stories) ? doc.general.stories : [])];
	return rows.filter(isRecord).map((r) => (Array.isArray(r.sources) ? r.sources : []).filter(isRecord).map((s) => (typeof s.ref === 'string' && s.ref) || (typeof s.urlRef === 'string' && s.urlRef) || (typeof s.url === 'string' && s.url) || '').filter(Boolean));
};
/** The refs a radar file itself makes ambiguous: on more than one source entry of it (repair round 3, radar history.py). */
export const fileAmbiguousRefs = (doc: unknown): Set<string> => (isRecord(doc) ? duplicateRefs(rowRefs(doc)) : new Set());
/**
 * Every ref that a radar file of [from, to] in `dirs` (the full files, the public copies) makes ambiguous. A ref two
 * items of one second shared on one day stays ambiguous on every later day, though only one of them is still listed.
 */
export const ambiguousRefsIn = (dirs: ReadonlyArray<string | null>, from: string, to: string): Set<string> => {
	const out = new Set<string>();
	for (const dir of dirs)
		if (dir && existsSync(dir))
			for (const name of readdirSync(dir)) {
				const m = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
				if (!m || m[1] < from || m[1] > to) continue;
				const r = readJson(join(dir, name));
				if (r.ok) for (const x of fileAmbiguousRefs(r.data)) out.add(x);
			}
	return out;
};

export const WINDOW_DAYS = 30;

export type TrackerRow = {
	key: string; // "defillama:<name>@<date>"
	name: string;
	date: string;
	amountUsd: number | null;
	classification: string | null;
	technique: string | null;
	targetType: string | null;
	chains: string[];
	url: string;
	head: string; // the structured head of the stored excerpt (a prefix of it), 280 characters or fewer
};

/**
 * `rows` are the rows dated from the loader's `from` to `to` (prepare loads the 30-day window plus the 30 days before
 * it); `earliest` is the oldest event date anywhere in the cache, so a comparison with the 30 days before the window
 * knows whether the cache reaches back that far.
 */
export type TrackerData = {ok: true; rows: TrackerRow[]; fetchedUtc: string; skipped: number; notes: string[]; earliest?: string | null} | {ok: false; reason: string};

const EXPECTED_ORDER = (r: Record<string, unknown>, date: string, name: string) => {
	const classification = str(r.classification) ?? null;
	const technique = str(r.technique) ?? null;
	const target = str(r.targetType) ?? null;
	const chains = Array.isArray(r.chains) ? r.chains.filter((c): c is string => typeof c === 'string' && !!c.trim()) : [];
	const amount = typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0 ? r.amount : null;
	return {classification, technique, target, chains, amount, name, date};
};

/** The structured head of a radar DefiLlama excerpt, checked segment by segment against the record. Null when it does not line up. */
export const structuredHead = (excerpt: string, rec: ReturnType<typeof EXPECTED_ORDER>, returned: boolean, bridge: boolean): string | null => {
	const segs = excerpt.split(' · ');
	const out: string[] = [];
	let i = 0;
	const take = (ok: boolean) => {
		if (!ok) return false;
		out.push(segs[i]);
		i++;
		return true;
	};
	if (!take(segs[i] === rec.name)) return null;
	if (!take(segs[i] === rec.date)) return null;
	if (!take(rec.amount ? /^reported loss \$[\d,]+(?:\.\d\d)?$/.test(segs[i] ?? '') : segs[i] === 'loss not stated')) return null;
	if (returned && !take(/^returned \$[\d,]+(?:\.\d\d)?$/.test(segs[i] ?? ''))) return null;
	if ((rec.classification || rec.technique) && !take(segs[i] === `${rec.classification ?? 'Unclassified'} / ${rec.technique ?? 'Unknown'}`)) return null;
	if (rec.target && !take(segs[i] === `target: ${rec.target}`)) return null;
	if (rec.chains.length && !take(segs[i] === `chains: ${rec.chains.join(', ')}`)) return null;
	if (bridge && !take(segs[i] === 'bridge hack: yes')) return null;
	const head = out.join(' · ');
	return head.length <= 280 && excerpt.startsWith(head) ? head : null;
};

/** Target types that could describe a private person: never stored in a public brief. */
const PERSONAL_TARGET = /individual|person|user|whale|victim/i;

/**
 * Reads DefiLlama rows dated from `from` to `to` (inclusive) out of the radar cache. The cache must have been fetched
 * within 36 hours before the end of `to`, so a stale cache never passes for "the last 30 days".
 */
export const loadTrackerRows = (cachePath: string, from: string, to: string): TrackerData => {
	const r = readJson(cachePath);
	if (!r.ok) return {ok: false, reason: r.missing ? 'The radar has not cached DefiLlama data on this machine yet (run the radar live first).' : `The DefiLlama cache could not be read: ${r.error}`};
	const d = r.data;
	if (!isRecord(d) || d.v !== 1 || !Array.isArray(d.items) || d.sourceId !== 'defillama-hacks') return {ok: false, reason: 'The radar\'s DefiLlama cache has an unknown format (expected v1); the tracker comparison is skipped until this reader is updated.'};
	const fetchedUtc = str(d.fetchedUtc) ?? '';
	const fetched = Date.parse(fetchedUtc);
	const endOfTo = Date.parse(`${addDays(to, 1)}T00:00:00Z`);
	if (Number.isNaN(fetched) || fetched > endOfTo + 36 * 3_600_000 || endOfTo - fetched > 36 * 3_600_000)
		return {ok: false, reason: `The DefiLlama cache was fetched ${fetchedUtc || 'at an unknown time'}, not within 36 hours of ${to}; run the radar live for ${to} first.`};
	const rows: TrackerRow[] = [];
	let skipped = 0;
	let earliest: string | null = null;
	const notes: string[] = [];
	for (const it of d.items) {
		if (!isRecord(it) || !isRecord(it.record)) {
			skipped++;
			continue;
		}
		const rec = it.record;
		const date = str(it.eventDate) ?? '';
		const name = str(rec.name) ?? '';
		if (isDate(date) && (!earliest || date < earliest)) earliest = date;
		if (!isDate(date) || !name || date < from || date > to) continue;
		const target = str(rec.targetType) ?? null;
		if (target && PERSONAL_TARGET.test(target)) {
			skipped++;
			continue;
		}
		const exp = EXPECTED_ORDER(rec, date, name);
		const head = structuredHead(String(it.excerpt ?? ''), exp, typeof rec.returnedFunds === 'number' && rec.returnedFunds > 0, rec.bridgeHack === true);
		const url = str(it.url) ?? '';
		if (!head || !/^https:\/\/api\.llama\.fi\/hacks#/.test(url)) {
			skipped++;
			continue;
		}
		rows.push({key: `defillama:${name}@${date}`, name, date, amountUsd: exp.amount, classification: exp.classification, technique: exp.technique, targetType: target, chains: exp.chains, url, head});
	}
	if (skipped) notes.push(`${skipped} cached DefiLlama record(s) were left out (unexpected shape or a target type that could be a person).`);
	rows.sort((a, b) => (a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1));
	return {ok: true, rows, fetchedUtc, skipped, notes, earliest};
};

/** The DefiLlama key of an incident, from its radar source URL (https://api.llama.fi/hacks#<name>@<date>). */
export const defillamaKey = (inc: RadarIncident): string | null => {
	const src = inc.sources.find((s) => s.id === 'defillama-hacks' && s.url.includes('#'));
	if (!src) return null;
	try {
		return `defillama:${decodeURIComponent(src.url.slice(src.url.indexOf('#') + 1))}`;
	} catch {
		return null;
	}
};

// ---------------------------------------------------------------------------------------------------------------

export type RadarHistory = {
	/** public: the day was read from its public copy (no source text), because its full file is not on this machine. */
	files: Array<{date: string; path: string; public?: boolean}>;
	incidents: Map<string, {incident: RadarIncident; seenOn: string[]; public?: boolean}>;
	from: string;
	to: string;
	/** The crypto-news lane: each story's latest state, the days it was seen and the stage each day's file gave it. */
	generalStories: Map<string, {story: RadarIncident; seenOn: string[]; stages: Array<{date: string; stage: string}>; public?: boolean}>;
	/** The dates whose live file carries a crypto-news block (files written before the lane have none). */
	generalFiles: string[];
	/** Files left out (a full radar file under content/ is never read). */
	problems: string[];
	/** Refs a loaded file makes ambiguous (on two source entries of it): never identity (repair round 5). */
	ambiguousRefs?: Set<string>;
};

/**
 * Live radar files with a run date from `from` to `to` (spec "public copy" 5.2): per date the FULL file when it is on
 * this machine (fullDir), else the PUBLIC copy (publicDir) through publicToRadarFile, which has no source text. A fresh
 * clone has only public copies: history still counts, it says less. Offline (fixture) outputs count only with
 * `offline` (an offline prepare reads its own offline history). A full file found in the public folder is refused.
 */
export const loadRadarHistory = (fullDir: string | null, publicDir: string | null, from: string, to: string, o: {offline?: boolean} = {}): RadarHistory => {
	const files: RadarHistory['files'] = [];
	const incidents: RadarHistory['incidents'] = new Map();
	const generalStories: RadarHistory['generalStories'] = new Map();
	const generalFiles: string[] = [];
	const problems: string[] = [];
	const ambiguousRefs = new Set<string>();
	const modeOk = (mode: unknown) => mode === 'live' || (o.offline === true && mode === 'offline-fixtures');
	const dates = new Set<string>();
	for (const dir of [fullDir, publicDir])
		if (dir && existsSync(dir))
			for (const name of readdirSync(dir)) {
				const m = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
				if (m && isDate(m[1]) && m[1] >= from && m[1] <= to) dates.add(m[1]);
			}
	for (const date of [...dates].sort()) {
		let file: RadarFile | null = null;
		let path = '';
		let isPublic = false;
		if (fullDir) {
			const p = join(fullDir, `${date}.json`);
			const r = existsSync(p) ? readJson(p) : null;
			if (r && r.ok && isRecord(r.data) && isFullSchema(r.data.schema) && modeOk(r.data.mode)) {
				const read = readRadarFile(p, date, o.offline ? 'offline' : 'live');
				if (read.ok) [file, path] = [read.file, p];
				else problems.push(`${date}: ${read.error}`);
			}
		}
		if (!file && publicDir) {
			const p = join(publicDir, `${date}.json`);
			const r = existsSync(p) ? readJson(p) : null;
			if (r && r.ok && isRecord(r.data)) {
				if (isFullSchema(r.data.schema)) problems.push(`${date}: ${fullUnderContentError(p)}`);
				else if (isPublicSchema(r.data.schema) && modeOk(r.data.mode)) {
					const pub = publicToRadarFile(r.data, date);
					if (pub.ok) [file, path, isPublic] = [pub.file, p, true];
					else problems.push(`${date}: ${pub.error}`);
				}
			}
		}
		if (!file) continue;
		files.push({date, path, ...(isPublic ? {public: true} : {})});
		const rawDoc = readJson(path);
		if (rawDoc.ok) for (const x of fileAmbiguousRefs(rawDoc.data)) ambiguousRefs.add(x);
		if (file.general) {
			generalFiles.push(date);
			for (const story of file.general.stories) {
				const prev = generalStories.get(story.id);
				const stage = {date, stage: story.general?.stage ?? ''};
				if (prev) {
					prev.seenOn.push(date);
					prev.stages.push(stage);
					prev.story = story; // the latest file wins
					prev.public = isPublic;
				} else generalStories.set(story.id, {story, seenOn: [date], stages: [stage], public: isPublic});
			}
		}
		for (const inc of [...file.top, ...file.alsoSeen]) {
			const prev = incidents.get(inc.id);
			if (prev) {
				prev.seenOn.push(date);
				prev.incident = inc; // the latest file wins
				prev.public = isPublic;
			} else incidents.set(inc.id, {incident: inc, seenOn: [date], public: isPublic});
		}
	}
	return {files, incidents, from, to, generalStories, generalFiles, problems, ambiguousRefs};
};

/**
 * One of our own episodes. `protocol` and `incidentDate` come from its brief, so a story is recognised even when the
 * radar's id for it changes between days (see match.ts).
 */
export type PreviousEpisode = {
	slug: string;
	date: string;
	incidentId: string | null;
	approved: boolean;
	protocol?: string | null;
	incidentDate?: string | null;
	/** The brief's lane and type: a crypto episode never covers an AI incident that shares its name, or the reverse. */
	lane?: string | null;
	type?: string | null;
	/** Crypto-news stories are matched by their document or a shared article, never by name (match.ts). */
	docRef?: string | null;
	sourceKeys?: string[];
	/** Other ids of the same story, or of its twin in another lane. */
	relatedIds?: string[];
	/** The reported losses of the brief (the name-free fallback match of match.ts). */
	amounts?: number[];
};

/** Was the episode approved? approval.public.json (committed) or approval.json (local), with decision approved. */
export const isApproved = (dir: string): boolean =>
	['approval.public.json', 'approval.json'].some((f) => {
		const r = readJson(join(dir, f));
		return r.ok && isRecord(r.data) && r.data.decision === 'approved';
	});

const WEEKLY_SCHEMAS = ['zoora-security/weekly-brief@1', 'zoora-security/weekly-brief@2', 'zoora-security/weekly-brief-public@1'];

/**
 * Our own episodes from `from` to `to`: brief.public.json first (committed: the only one a fresh clone has), else
 * brief.json (local), and approval.public.json or approval.json. A withheld subject has no protocol: it matches by its
 * id and refs (match.ts), never by name.
 */
export const previousEpisodes = (contentRoot: string, from: string, to: string, exceptSlug?: string): PreviousEpisode[] => {
	const out: PreviousEpisode[] = [];
	if (!existsSync(contentRoot)) return out;
	for (const name of readdirSync(contentRoot).sort()) {
		const ds = parseDateSlug(name);
		if (!ds || name === exceptSlug || ds.date < from || ds.date > to) continue;
		const dir = join(contentRoot, name);
		const pub = readJson(join(dir, 'brief.public.json'));
		const usePub = pub.ok && isRecord(pub.data);
		const b = usePub ? pub : readJson(join(dir, 'brief.json'));
		// a weekly broadcast's folder is not a daily episode: it is skipped here (weekly.ts reads these folders itself)
		if (b.ok && isRecord(b.data) && WEEKLY_SCHEMAS.includes(String(b.data.schema))) continue;
		const inc = b.ok && isRecord(b.data) && isRecord(b.data.incident) ? b.data.incident : null;
		const incidentId = inc && typeof inc.id === 'string' ? inc.id : null;
		const rawName = usePub ? inc?.subject : inc?.protocol;
		const protocol = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null;
		const incidentDate = inc && isDate(inc.dateUtc) ? inc.dateUtc : null;
		const lane = inc && typeof inc.lane === 'string' ? inc.lane : null;
		const type = inc && typeof inc.type === 'string' ? inc.type : null;
		const docRef = inc && typeof inc.docRef === 'string' && inc.docRef ? inc.docRef : null;
		const sourceKeys = inc && Array.isArray(inc.sourceKeys) ? inc.sourceKeys.filter((k): k is string => typeof k === 'string') : [];
		const g = inc && isRecord(inc.general) ? inc.general : null;
		const relatedIds = g ? [...(Array.isArray(g.relatedIds) ? g.relatedIds : []), ...(Array.isArray(g.relatedIncidentIds) ? g.relatedIncidentIds : [])].filter((k): k is string => typeof k === 'string') : [];
		const amounts = b.ok && isRecord(b.data) && Array.isArray(b.data.reportedLosses) ? b.data.reportedLosses.filter(isRecord).map((l) => l.amountUsd).filter((a): a is number => typeof a === 'number') : [];
		out.push({slug: name, date: ds.date, incidentId, approved: isApproved(dir), ...(protocol ? {protocol} : {}), ...(incidentDate ? {incidentDate} : {}), ...(lane ? {lane} : {}), ...(type ? {type} : {}), ...(docRef ? {docRef} : {}), ...(sourceKeys.length ? {sourceKeys} : {}), ...(relatedIds.length ? {relatedIds} : {}), ...(amounts.length ? {amounts} : {})});
	}
	return out;
};

export const windowFor = (date: string, days = WINDOW_DAYS) => ({from: addDays(date, -(days - 1)), to: date, days});

export const ageDays = (incidentDate: string, runDate: string): number | null => (isDate(incidentDate) ? daysBetween(incidentDate, runDate) : null);
