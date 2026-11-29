/**
 * Correction candidates (owner rule: "label developing stories 'developing' and pin corrections").
 *
 * Every day, each episode the owner approved in the last 30 days is compared with today's radar view of the same
 * incident (same radar id, or the same protocol within 3 days: match.ts). What it compares is the brief the owner
 * approved against the radar now, so a change is found whichever day it happened on:
 *   - status: approved as confirmed, now developing (a source hedges or retracts)       -> correction
 *             approved as developing, now confirmed                                       -> update
 *   - type:   the radar now types the mechanism differently                              -> correction (update if
 *             the episode's brief had no type, "other")
 *   - mechanism: approved with a stated mechanism, now only suspected or unknown        -> correction
 *   - figures: a source the episode cited now states a different figure                 -> correction
 *              any other tier-A/B source states a figure the episode's brief did not have -> update
 * A correction is a blocker in the next approval packet ("PIN A CORRECTION") until corrections.json records it under
 * the candidate's key, which the ready-made `corrections.ts add --id <key>` command does. Updates are warnings.
 *
 * Feed text (publisher names, figures as written) appears in the drafts and commands as data: the command quotes it
 * for the shell, and `corrections.ts add` checks the text against the news rules before it records anything.
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {duplicateRefs, refsEqual, sameIncident} from './match.ts';
import {ambiguousRefsIn, fileAmbiguousRefs} from './history.ts';
import {incidentName, sourceKey, sourceKeysOf, subjectKnown, subjectOf} from './radar.ts';
import {COVERED_DAYS} from './select.ts';
import type {DailyBrief, RadarFile, RadarIncident, RadarSource} from './types.ts';
import {DAILY_BRIEF_SCHEMAS} from './types.ts';
import {DAILY_PUBLIC_SCHEMA} from './public-brief.ts';
import {addDays, isRecord, parseDateSlug, readJson, sha256} from './util.ts';

export const CORRECTION_DAYS = 30;

export type CorrectionCandidate = {
	/** Stable across days: the ready-made command records the correction under this id. */
	key: string;
	slug: string;
	incidentId: string;
	/** correction: something the episode said may now be wrong (blocks the next packet). update: worth pinning. */
	severity: 'correction' | 'update';
	change: string;
	radarDate: string;
	sourceId: string;
	sourceUrl: string;
	publisher: string;
	/** A draft of the attributed corrected statement; read the source and edit it before running the command. */
	draft: string;
	/** The ready-made command, or null when the radar file of the day is a public copy (no link to cite: look it up). */
	command: string | null;
	recorded: boolean;
	pinned: boolean;
};

/** Single-quoted for a POSIX shell: feed text can hold quotes, $ or backticks, and none of it runs. */
export const shellQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

const typeWords = (t: string): string => t.replace(/-/g, ' ');
const figureWords = (quote: string): string => quote.replace(/^reported loss\s+/i, '').trim();
const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1);

/** What corrections compare: the approved brief's incident, sources and losses (from brief.public.json or brief.json). */
type EpisodeBrief = {
	incident: Pick<DailyBrief['incident'], 'id' | 'protocol' | 'type' | 'dateUtc' | 'status' | 'mechanismKnown' | 'mechanismStatus' | 'lane' | 'docRef' | 'sourceKeys'> & {general?: {stage: string; stageLabel: string; stageClass: string; outcome: string | null}};
	sources: Array<{id: string; url?: string; ref?: string; publisher: string}>;
	reportedLosses: Array<{sourceId: string; amountUsd: number}>;
};
type Episode = {slug: string; date: string; brief: EpisodeBrief; cited: Set<string>};

/** A public brief (brief.public.json) in the shape corrections compare: the subject is the canonical vetted one, or none. */
const fromPublic = (d: Record<string, unknown>): EpisodeBrief | null => {
	const i = d.incident;
	if (!isRecord(i) || typeof i.id !== 'string') return null;
	const g = isRecord(i.general) ? i.general : null;
	return {
		incident: {
			id: i.id,
			protocol: typeof i.subject === 'string' ? i.subject : '',
			type: String(i.type ?? 'other'),
			dateUtc: String(i.dateUtc ?? ''),
			status: i.status === 'developing' ? 'developing' : 'confirmed',
			mechanismKnown: i.mechanismKnown === true,
			...(typeof i.mechanismStatus === 'string' ? {mechanismStatus: i.mechanismStatus as 'stated' | 'suspected' | 'unknown'} : {}),
			lane: (typeof i.lane === 'string' ? i.lane : 'crypto') as DailyBrief['incident']['lane'],
			docRef: typeof i.docRef === 'string' ? i.docRef : null,
			sourceKeys: Array.isArray(i.sourceKeys) ? i.sourceKeys.filter((k): k is string => typeof k === 'string') : [],
			...(g ? {general: {stage: String(g.stage ?? ''), stageLabel: String(g.stageLabel ?? g.stage ?? ''), stageClass: String(g.stageClass ?? 'provisional'), outcome: typeof g.outcome === 'string' ? g.outcome : null}} : {}),
		},
		sources: (Array.isArray(d.sources) ? d.sources : []).filter(isRecord).map((x) => ({id: String(x.id), ...(typeof x.ref === 'string' ? {ref: x.ref} : {}), publisher: String(x.publisher ?? x.id)})),
		reportedLosses: (Array.isArray(d.reportedLosses) ? d.reportedLosses : []).filter(isRecord).filter((l) => typeof l.amountUsd === 'number').map((l) => ({sourceId: String(l.sourceId), amountUsd: l.amountUsd as number})),
	};
};

/** The approval record of a folder: approval.public.json (committed) or approval.json (local), decision approved. */
const approvedIn = (dir: string): boolean =>
	['approval.public.json', 'approval.json'].some((f) => {
		const r = readJson(join(dir, f));
		return r.ok && isRecord(r.data) && r.data.decision === 'approved';
	});

/**
 * Approved episodes from `from` to `to`, with their brief and the source ids their storyboard cites. The brief is
 * brief.public.json (committed: what a fresh clone has), else brief.json (local); spec "public copy" 5.2.
 */
export const approvedEpisodes = (contentRoot: string, from: string, to: string, exceptSlug?: string): Episode[] => {
	const out: Episode[] = [];
	if (!existsSync(contentRoot)) return out;
	for (const name of readdirSync(contentRoot).sort()) {
		const ds = parseDateSlug(name);
		if (!ds || name === exceptSlug || ds.date < from || ds.date > to) continue;
		if (!approvedIn(join(contentRoot, name))) continue;
		let brief: EpisodeBrief | null = null;
		const pub = readJson(join(contentRoot, name, 'brief.public.json'));
		if (pub.ok && isRecord(pub.data) && pub.data.schema === DAILY_PUBLIC_SCHEMA) brief = fromPublic(pub.data);
		if (!brief) {
			const br = readJson<DailyBrief>(join(contentRoot, name, 'brief.json'));
			if (br.ok && isRecord(br.data) && (DAILY_BRIEF_SCHEMAS as readonly string[]).includes(String(br.data.schema)) && isRecord(br.data.incident)) brief = br.data as unknown as EpisodeBrief;
		}
		if (!brief) continue;
		const cited = new Set<string>();
		const sbPath = join(contentRoot, name, 'storyboard.json');
		if (existsSync(sbPath)) {
			const text = readFileSync(sbPath, 'utf8');
			for (const m of text.matchAll(/\[src:([^\]]+)\]/g)) for (const id of m[1].split(',')) cited.add(id.trim());
			for (const m of text.matchAll(/"source"\s*:\s*"([^"]+)"/g)) cited.add(m[1]);
		}
		out.push({slug: name, date: ds.date, brief, cited});
	}
	return out;
};

type CorrectionsIndex = Map<string, {status: string}>;

const readCorrections = (path: string): CorrectionsIndex => {
	const r = readJson(path);
	const out: CorrectionsIndex = new Map();
	if (!r.ok || !isRecord(r.data) || !Array.isArray(r.data.corrections)) return out;
	for (const c of r.data.corrections) if (isRecord(c) && typeof c.id === 'string') out.set(c.id, {status: String(c.status ?? 'pending')});
	return out;
};

const keyFor = (slug: string, detail: string): string => `cc-${slug}-${sha256(detail).slice(0, 8)}`;

/** The radar source behind a change: the given url, else a hedging one, else the first tier-A/B non-tracker one. */
const pickSource = (r: RadarIncident, pref: (s: RadarSource) => boolean): RadarSource | undefined =>
	r.sources.find(pref) ?? r.sources.find((s) => (s.tier === 'A' || s.tier === 'B') && !s.tracker) ?? r.sources[0];

/**
 * The radar's incident for an episode's brief: the same id first; else the one lane-compatible name match nearest in
 * date (never the first in rank order: a higher-ranked AI story that shares a word with a crypto episode is another
 * incident). Two equally near matches: none, the cautious direction (never compare two different incidents).
 */
export const radarMatch = (bi: Pick<DailyBrief['incident'], 'id' | 'protocol' | 'dateUtc' | 'lane' | 'type' | 'docRef' | 'sourceKeys'>, radarIncidents: readonly RadarIncident[], amounts: number[] = [], ambiguous: ReadonlySet<string> | null = null): RadarIncident | null => {
	const exact = radarIncidents.find((x) => x.id === bi.id);
	if (exact) return exact;
	// every lane matches on a shared ref (refs_equal); a withheld name is never compared (only refs, or the fallback key)
	const ref = {id: bi.id, protocol: bi.protocol || null, date: bi.dateUtc || null, lane: bi.lane ?? null, type: bi.type ?? null, docRef: bi.docRef ?? null, sourceKeys: bi.sourceKeys ?? null, amounts};
	const dateOf = (x: RadarIncident) => x.dateUtc || x.firstSeenUtc || null;
	const found = radarIncidents.filter((x) => sameIncident(ref, {id: x.id, protocol: subjectKnown(x) ? subjectOf(x) : null, date: dateOf(x), lane: x.lane ?? null, type: x.type ?? null, docRef: x.general?.docRef ?? null, sourceKeys: sourceKeysOf(x), amounts: x.reportedLosses.map((l) => l.amountUsd)}, {unknownDate: 'no-match', ambiguous}));
	if (found.length <= 1) return found[0] ?? null;
	const gap = (x: RadarIncident) => Math.abs(Date.parse(`${dateOf(x)}T00:00:00Z`) - Date.parse(`${bi.dateUtc}T00:00:00Z`));
	const sorted = [...found].sort((x, y) => gap(x) - gap(y));
	return gap(sorted[0]!) === gap(sorted[1]!) ? null : sorted[0]!;
};

type MatchOptions = {contentRoot: string; radar: RadarFile; date: string; exceptSlug?: string; days?: number};
const radarIncidentsOf = (radar: RadarFile) => [...radar.top, ...radar.alsoSeen, ...(radar.general?.stories ?? [])];

/** Each approved episode of the window with the radar's incident for it (radarMatch), or null when none matches. */
const approvedWithMatch = (o: MatchOptions) => {
	const days = o.days ?? CORRECTION_DAYS;
	// every lane: a crypto-news episode is compared with the radar's crypto-news stories (never with a hack, match.ts)
	const radarIncidents = radarIncidentsOf(o.radar);
	// repair round 3 (blocking): a ref that may stand for two articles is never identity: midnight refs, and refs on
	// two source entries of today's radar file or of any radar file of the window (full or public copy)
	const root = join(o.contentRoot, '..', '..');
	const fileAmbiguous = new Set([...fileAmbiguousRefs(o.radar), ...ambiguousRefsIn([join(root, '.cache', 'radar', 'full'), join(o.contentRoot, 'radar')], addDays(o.date, -days), o.date)]);
	return approvedEpisodes(o.contentRoot, addDays(o.date, -days), o.date, o.exceptSlug).map((ep) => {
		// and refs on two sources of the episode's own brief
		const ambiguous = new Set([...fileAmbiguous, ...duplicateRefs([(ep.brief.sources ?? []).map((s) => s.ref)])]);
		return {ep, ambiguous, r: radarMatch(ep.brief.incident, radarIncidents, (ep.brief.reportedLosses ?? []).map((l) => l.amountUsd), ambiguous)};
	});
};

/**
 * D5 (repair round 7, verify6 minors): an approved episode of the last 14 days that the radar matches to nothing, while
 * a row of the radar's local full file carries the "possibly the same as <its incident id>" mark (a withheld row whose
 * only shared refs were ambiguous, so its id changed). Never a match: no coverage, carry or correction follows from it;
 * prepare.md lists it as "possibly covered: check by hand", under the corrections to check.
 */
export type PossiblyCovered = {slug: string; episodeIncidentId: string; radarIncidentId: string};
export const possiblyCovered = (o: MatchOptions): PossiblyCovered[] => {
	const out: PossiblyCovered[] = [];
	for (const {ep, r} of approvedWithMatch({...o, days: o.days ?? COVERED_DAYS})) {
		if (r) continue;
		for (const x of radarIncidentsOf(o.radar)) if (x.possiblySameAs && x.possiblySameAs === ep.brief.incident.id) out.push({slug: ep.slug, episodeIncidentId: ep.brief.incident.id, radarIncidentId: x.id});
	}
	return out;
};

export const correctionCandidates = (o: {contentRoot: string; correctionsPath: string; radar: RadarFile; date: string; exceptSlug?: string; days?: number}): CorrectionCandidate[] => {
	const recorded = readCorrections(o.correctionsPath);
	const out: CorrectionCandidate[] = [];
	for (const {ep, r, ambiguous} of approvedWithMatch(o)) {
		const bi = ep.brief.incident;
		const briefSources = ep.brief.sources ?? [];
		if (!r) continue;
		// a brief source is the radar's source when their refs are equal (or, in files before refs, their links)
		const sameSource = (b: {url?: string; ref?: string}, key: string, url: string): boolean => refsEqual(b.ref, key, ambiguous) || (!!b.url && !!url && b.url === url);
		const add = (severity: CorrectionCandidate['severity'], detail: string, change: string, src: RadarSource | undefined, draft: string) => {
			if (!src) return;
			const known = briefSources.find((s) => sameSource(s, sourceKey(src), src.url));
			const key = keyFor(ep.slug, detail);
			if (out.some((c) => c.key === key)) return;
			const publisher = known?.publisher ?? src.publisher ?? src.id;
			// spec 5.2: the day's radar file is a public copy (no link): the candidate is listed with the same severity and
			// blocks the same way, but there is no ready-made command; the owner looks the article up first
			const noLink = !src.url;
			const sourceArgs = known ? ['--source', known.id] : ['--source', src.id, '--source-url', src.url, '--publisher', publisher];
			const command = noLink && !known ? null : ['node', 'scripts/news/corrections.ts', 'add', '--slug', ep.slug, '--id', key, '--incident', bi.id, ...sourceArgs, '--correct', draft].map((a, i) => (i < 3 ? a : shellQuote(a))).join(' ');
			const rec = recorded.get(key);
			out.push({key, slug: ep.slug, incidentId: bi.id, severity, change: noLink ? `${change} (link not stored in the public file: look it up before pinning)` : change, radarDate: o.radar.runDate, sourceId: known?.id ?? src.id, sourceUrl: src.url, publisher, draft, command, recorded: !!rec, pinned: rec?.status === 'pinned'});
		};
		// the name in the change line and the draft (which a command records in the committed corrections.json): the vetted
		// subject, else the incident's type and outlet (never a raw headline name)
		const name = incidentName(r);
		// status
		if (bi.status === 'confirmed' && r.status === 'developing') {
			const src = pickSource(r, (s) => !!s.hedge);
			add('correction', 'status:confirmed->developing', `${ep.slug} called ${name} confirmed; the radar of ${o.radar.runDate} lists it as developing (${r.statusReason ?? 'no reason given'}).`, src, `Update: the ${name} incident is a developing story again${src?.hedge ? (src.textMissing ? `: ${src.publisher ?? src.id} now reports it as unconfirmed` : `: ${src.publisher ?? src.id} now hedges it ("${src.hedge}")`) : ''}. Details may change.`);
		} else if (bi.status === 'developing' && r.status === 'confirmed') {
			const src = pickSource(r, (s) => !s.hedge && !s.tracker && (s.tier === 'A' || s.tier === 'B'));
			add('update', 'status:developing->confirmed', `${ep.slug} called ${name} developing; the radar of ${o.radar.runDate} lists it as confirmed (${r.statusReason ?? 'no reason given'}).`, src, `Update: ${src?.publisher ?? 'a source'} now reports the ${name} incident without a hedge, so it is no longer a developing story.`);
		}
		// the crypto-news lane: the stage and the outcome the episode told (a law that was only proposed, a case that was
		// dismissed after we aired the allegation)
		if (r.general && bi.general) {
			const [was, now] = [bi.general, r.general];
			const flagged = (o.radar.general?.corrections ?? []).find((c) => c.storyId === r.id && c.correctionCandidate);
			const src = pickSource(r, (s) => s.votes === true);
			const back = was.stageClass === 'final' && (now.stageClass === 'provisional' || now.stage === 'withdrawn' || now.stage === 'postponed');
			const cleared = now.outcome === 'for' && was.outcome !== 'for';
			if (was.stage !== now.stage || cleared || flagged)
				add(back || cleared || flagged ? 'correction' : 'update', `stage:${now.stage}:${now.outcome ?? ''}`, `${ep.slug} told ${name} at the stage "${was.stageLabel}"; the radar of ${o.radar.runDate} puts it at "${now.stageLabel}"${flagged ? ` (${flagged.changes.join('; ')})` : ''}.`, src, cleared ? `Update: according to ${src?.publisher ?? 'the sources'}, the case about ${name} ended in the party's favour (${now.stageLabel}).` : `Update: according to ${src?.publisher ?? 'the sources'}, the ${name} story is now at the stage "${now.stageLabel}".`);
		}
		// type (the mechanism the episode described)
		if (!r.general && bi.type && r.type && bi.type !== r.type && r.type !== 'other') {
			const src = pickSource(r, (s) => s.id === r.mechanismNote?.sourceId && s.url === r.mechanismNote?.url);
			add(bi.type === 'other' ? 'update' : 'correction', `type:${r.type}`, `${ep.slug} typed ${name} as ${typeWords(bi.type)}; the radar now types it as ${typeWords(r.type)}.`, src, `Update: according to ${src?.publisher ?? 'the sources'}, the ${name} incident was ${typeWords(r.type)}.`);
		}
		// a stated mechanism that is now only suspected or unknown
		const was = bi.mechanismStatus ?? (bi.mechanismKnown ? 'stated' : 'unknown');
		if (was === 'stated' && (r.mechanismStatus === 'suspected' || r.mechanismStatus === 'unknown')) {
			const src = pickSource(r, (s) => s.id === r.mechanismNote?.sourceId && s.url === r.mechanismNote?.url);
			add('correction', `mechanism:${r.mechanismStatus}`, `${ep.slug} treated the mechanism as stated; the radar now finds it ${r.mechanismStatus === 'suspected' ? 'only suspected' : 'not stated by any source'}${r.mechanismNote?.publisher ? ` (${r.mechanismNote.publisher})` : ''}.`, src, `Correction: the mechanism of the ${name} incident is not confirmed. ${src?.publisher ?? 'The sources'} describe${src?.publisher ? 's' : ''} it as ${r.mechanismStatus === 'suspected' ? 'suspected' : 'not yet known'}.`);
		}
		// figures
		const briefLosses = ep.brief.reportedLosses ?? [];
		for (const l of r.reportedLosses) {
			if (l.tier === 'C') continue;
			const lkey = l.ref || l.url;
			const known = briefSources.find((s) => sameSource(s, lkey, l.url));
			const src = r.sources.find((s) => (l.ref ? refsEqual(s.ref, l.ref, ambiguous) : !!l.url && s.url === l.url)) ?? ({id: l.by, url: l.url, title: '', tier: (l.tier as RadarSource['tier']) ?? 'B', publisher: l.by, ...(l.ref ? {ref: l.ref} : {})} as RadarSource);
			// the figure's words (a public copy has no quote: the amount, rounded)
			const words = l.quote ? figureWords(l.quote) : `$${Math.round(l.amountUsd).toLocaleString('en-US')}`;
			if (known) {
				const had = briefLosses.filter((x) => x.sourceId === known.id).map((x) => x.amountUsd);
				if (!had.length || had.some((a) => near(a, l.amountUsd, 0.005))) continue;
				const cited = ep.cited.has(known.id);
				add(cited ? 'correction' : 'update', `figure:${lkey}:${Math.round(l.amountUsd)}`, `${known.publisher} now states ${words} for ${name}; the episode's brief had ${had.map((a) => `$${Math.round(a).toLocaleString('en-US')}`).join(' and ')} from it${cited ? ', and the episode cites it' : ''}.`, src, `Correction: ${known.publisher} now reports the ${name} loss as ${words}.`);
			} else if (!briefLosses.some((x) => near(x.amountUsd, l.amountUsd, 0.05))) {
				add('update', `figure:${lkey}:${Math.round(l.amountUsd)}`, `${src.publisher ?? l.by} states ${words} for ${name}, a figure the episode's brief did not have.`, src, `Update: ${src.publisher ?? l.by} reports the ${name} loss as ${words}.`);
			}
		}
	}
	return out;
};

/** Packet lines: corrections not yet recorded are blockers; updates and recorded-but-unpinned ones are warnings. */
export const correctionLines = (cands: CorrectionCandidate[]): {blockers: string[]; warnings: string[]} => {
	const blockers: string[] = [];
	const warnings: string[] = [];
	for (const c of cands) {
		if (c.recorded && c.pinned) continue;
		if (c.recorded) warnings.push(`Correction ${c.key} for ${c.slug} is recorded but not pinned yet: pin it on that video (node scripts/news/corrections.ts pinned ${c.key}), then run mark-pinned ${c.key}.`);
		else if (c.severity === 'correction') blockers.push(`PIN A CORRECTION on ${c.slug}: ${c.change} Read the source, edit the draft if needed, run the command under "Corrections to pin", and pin the comment it prints.`);
		else warnings.push(`Update worth pinning on ${c.slug}: ${c.change} (command under "Corrections to pin").`);
	}
	return {blockers, warnings};
};
