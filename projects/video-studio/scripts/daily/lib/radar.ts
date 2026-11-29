/**
 * Step 1 of prepare: the news radar (scripts/radar, another workflow's tool). This module builds its command line and
 * reads its daily file defensively: the file holds feed-derived text, so it is data only, never instructions.
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import type {Exec} from './exec.ts';
import {minutes, outputTail} from './exec.ts';
import {looksPersonal} from '../../news/lib/names.ts';
import type {GeneralBlock, GeneralCorrection, GeneralFigure, GeneralHeld, RadarFile, RadarIncident} from './types.ts';
import {isDate, isRecord, readJson} from './util.ts';

export type RadarMode = 'live' | 'reuse' | 'offline';

export const RADAR_SCRIPT = join('scripts', 'radar', 'radar.py');

/** Where the radar writes a run date's file in each mode (its own defaults). */
export const radarFilePath = (radarDir: string, offlineDir: string, date: string, mode: RadarMode): string =>
	join(mode === 'offline' ? offlineDir : radarDir, `${date}.json`);

export type RadarRun = {ran: boolean; ok: boolean; command: string[] | null; exitCode: number | null; durationMs: number; note: string; outputTail?: string};

/**
 * live: `python3 scripts/radar/radar.py collect --date <d>` (polite, cached; the radar decides what to fetch).
 * offline: the same with --offline-fixtures (recorded fixtures, writes under .cache/radar/offline-out/).
 * reuse: no run; read the file an earlier run wrote today.
 * The radar's User-Agent is its own default (generic "NewsRadar/0.1") unless RADAR_USER_AGENT is set in the
 * environment: naming the channel to third parties is the owner's choice.
 */
export const runRadar = (o: {root: string; date: string; mode: RadarMode; exec: Exec; env?: NodeJS.ProcessEnv; python?: string}): RadarRun => {
	if (o.mode === 'reuse') return {ran: false, ok: true, command: null, exitCode: null, durationMs: 0, note: 'Reused the radar file already written for this date (no fetches).'};
	if (!existsSync(join(o.root, RADAR_SCRIPT))) return {ran: false, ok: false, command: null, exitCode: null, durationMs: 0, note: `The radar is missing (${RADAR_SCRIPT}).`};
	const args = [RADAR_SCRIPT, 'collect', '--date', o.date, '--quiet'];
	if (o.mode === 'offline') args.push('--offline-fixtures');
	const python = o.python ?? 'python3';
	const r = o.exec({cmd: python, args, cwd: o.root, env: o.env ?? process.env, timeoutMs: minutes(15)});
	const ok = r.status === 0 && !r.error;
	const note = ok
		? `The radar ran (${o.mode}).`
		: r.timedOut
			? 'The radar timed out after 15 minutes.'
			: r.status === 1
				? 'The radar could not read any source (exit 1).'
				: `The radar failed (exit ${r.status ?? 'none'}${r.error ? `: ${r.error}` : ''}).`;
	return {ran: true, ok, command: [python, ...args], exitCode: r.status, durationMs: r.durationMs, note, outputTail: outputTail(r, 1500)};
};

const isIncident = (x: unknown): x is RadarIncident =>
	isRecord(x) &&
	typeof x.id === 'string' &&
	typeof x.protocol === 'string' &&
	typeof x.title === 'string' &&
	(x.status === 'confirmed' || x.status === 'developing') &&
	Array.isArray(x.sources) &&
	Array.isArray(x.facts) &&
	isRecord(x.score) &&
	typeof x.score.total === 'number' &&
	isRecord(x.shortReady);

export type RadarRead = {ok: true; file: RadarFile; sha256: string; problems: string[]} | {ok: false; error: string};

/** Reads and checks a radar daily file. Malformed incidents are dropped with a problem line; a wrong date or schema fails. */
export const readRadarFile = (path: string, date: string, mode: RadarMode): RadarRead => {
	const r = readJson(path);
	if (!r.ok) return {ok: false, error: r.missing ? `No radar file for ${date} at ${path}.` : r.error};
	const d = r.data;
	if (!isRecord(d)) return {ok: false, error: 'The radar file is not a JSON object.'};
	if (typeof d.schema !== 'string' || !d.schema.startsWith('zoora-security/radar@1')) return {ok: false, error: `Unknown radar schema "${String(d.schema)}" (expected zoora-security/radar@1).`};
	if (d.runDate !== date) return {ok: false, error: `The radar file is for ${String(d.runDate)}, not ${date}.`};
	const problems: string[] = [];
	if (mode !== 'offline' && d.mode !== 'live') problems.push(`The radar file's mode is "${String(d.mode)}", not "live".`);
	// the radar's own run warnings (a missing news allowlist, for one): the AI subjects it read are degraded
	for (const w of Array.isArray(d.warnings) ? d.warnings : []) if (typeof w === 'string' && w.trim()) problems.push(`radar: ${stripInvisible(w)}`);
	const pick = (key: 'top' | 'alsoSeen'): RadarIncident[] => {
		const arr = Array.isArray(d[key]) ? (d[key] as unknown[]) : [];
		const ok = arr.filter(isIncident);
		if (ok.length !== arr.length) problems.push(`${arr.length - ok.length} malformed incident(s) in "${key}" were ignored.`);
		return ok.map(normalizeIncident);
	};
	const file: RadarFile = {
		schema: d.schema,
		runDate: date,
		generatedUtc: typeof d.generatedUtc === 'string' ? d.generatedUtc : '',
		mode: typeof d.mode === 'string' ? d.mode : 'unknown',
		userAgent: typeof d.userAgent === 'string' ? d.userAgent : undefined,
		top: pick('top'),
		alsoSeen: pick('alsoSeen'),
		unclustered: Array.isArray(d.unclustered) ? (d.unclustered as RadarFile['unclustered']) : [],
		corrections: (Array.isArray(d.corrections) ? d.corrections : [])
			.filter((c): c is Record<string, unknown> => isRecord(c) && typeof c.incidentId === 'string' && Array.isArray(c.changes))
			.map((c) => ({incidentId: String(c.incidentId), protocol: String(c.protocol ?? ''), previousRadarDate: String(c.previousRadarDate ?? ''), changes: (c.changes as unknown[]).filter((x): x is string => typeof x === 'string')})),
		sources: Array.isArray(d.sources) ? (d.sources as RadarFile['sources']) : [],
		counts: isRecord(d.counts) ? (d.counts as Record<string, number>) : {},
	};
	const general = readGeneralBlock(d.general, problems);
	if (general) file.general = general;
	return {ok: true, file, sha256: r.sha256, problems};
};

export const GENERAL_SCHEMA = 'zoora-security/radar-general@1';

/** The crypto-news lane's block of a radar file, or null when the file has none (written before the lane) or it is unreadable. */
export const readGeneralBlock = (raw: unknown, problems: string[] = []): GeneralBlock | null => {
	if (raw === undefined || raw === null) return null;
	if (!isRecord(raw) || typeof raw.schema !== 'string' || !raw.schema.startsWith(GENERAL_SCHEMA)) {
		problems.push(`The radar's crypto-news block has an unknown schema ("${isRecord(raw) ? String(raw.schema) : typeof raw}"): the lane is left out today.`);
		return null;
	}
	const arr = Array.isArray(raw.stories) ? raw.stories : [];
	const stories = arr.map(storyAsIncident).filter((x): x is RadarIncident => !!x);
	if (stories.length !== arr.length) problems.push(`${arr.length - stories.length} malformed crypto-news story(ies) were ignored.`);
	const held: GeneralHeld[] = (Array.isArray(raw.held) ? raw.held : []).filter(isRecord).filter((h) => typeof h.id === 'string').map((h) => ({id: String(h.id), category: String(h.category ?? ''), stage: String(h.stage ?? ''), reason: String(h.reason ?? ''), publishers: Array.isArray(h.publishers) ? h.publishers.filter((p): p is string => typeof p === 'string').map(stripInvisible) : [], dateUtc: isDate(h.dateUtc) ? h.dateUtc : ''}));
	const corrections: GeneralCorrection[] = (Array.isArray(raw.corrections) ? raw.corrections : []).filter(isRecord).filter((c) => typeof c.storyId === 'string' && Array.isArray(c.changes)).map((c) => ({storyId: String(c.storyId), previousRadarDate: String(c.previousRadarDate ?? ''), changes: (c.changes as unknown[]).filter((x): x is string => typeof x === 'string').map(stripInvisible), correctionCandidate: c.correctionCandidate === true}));
	return {schema: raw.schema, stories: stories.sort((a, b) => b.score.total - a.score.total), held, corrections, counts: isRecord(raw.counts) ? raw.counts : {}};
};

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []);

/**
 * A story of the crypto-news lane as a RadarIncident, so the brief builders work on it without a second code path.
 * It never goes through normalizeClean (which folds an unknown lane to crypto and would switch the strict name rule
 * off): its own field checks are here, on a copy without invisible characters. Null when the story is malformed.
 */
export const storyAsIncident = (rawStory: unknown): RadarIncident | null => {
	if (!isRecord(rawStory)) return null;
	const x = cleanDeep(rawStory);
	if (typeof x.id !== 'string' || !x.id.startsWith('g-') || x.lane !== 'general' || typeof x.title !== 'string' || typeof x.category !== 'string' || typeof x.stage !== 'string') return null;
	if ((x.status !== 'confirmed' && x.status !== 'developing') || !Array.isArray(x.sources) || !Array.isArray(x.facts) || !isRecord(x.score) || typeof x.score.total !== 'number' || !isRecord(x.shortReady)) return null;
	const actors = strs(x.actors);
	const actorsKnown = x.actorsKnown === true && actors.length > 0;
	const figures: GeneralFigure[] = (Array.isArray(x.figures) ? x.figures : []).filter(isRecord).filter((f) => typeof f.amount === 'number' && typeof f.role === 'string' && typeof f.by === 'string' && typeof f.quote === 'string') as unknown as GeneralFigure[];
	const timing = isRecord(x.timing) ? x.timing : {};
	const headline = isRecord(x.headline) && typeof x.headline.text === 'string' ? {text: x.headline.text, publisher: typeof x.headline.publisher === 'string' ? x.headline.publisher : undefined, generated: x.headline.generated === true} : null;
	const missing = strs(x.shortReady.missing);
	// the stage per outlet, without the radar's quotes (a quote can come from an outlet whose wording was withheld)
	const stageBySource = (Array.isArray(x.stageBySource) ? x.stageBySource : [])
		.filter(isRecord)
		.filter((b) => typeof b.stage === 'string' && b.stage)
		.map((b) => ({publisher: typeof b.publisher === 'string' && b.publisher ? b.publisher : typeof b.sourceId === 'string' ? b.sourceId : 'an outlet', stage: String(b.stage), stageLabel: typeof b.stageLabel === 'string' && b.stageLabel ? b.stageLabel : String(b.stage)}));
	// outlets that disagree on the stage: the story has no single stage (the radar's own flag, or its stage per outlet)
	const statedStages = new Set(stageBySource.map((b) => b.stage).filter((st) => st !== 'unstated'));
	const stageDisputed = missing.includes('sources disagree on the stage') || (typeof x.stageNote === 'string' && /sources disagree on the stage/i.test(x.stageNote)) || statedStages.size > 1;
	return {
		id: x.id,
		title: x.title,
		protocol: actorsKnown ? actors.join(' and ') : '',
		subjectKnown: actorsKnown,
		personRisk: x.personRisk === true,
		lane: 'general',
		chains: [],
		type: x.category,
		dateUtc: isDate(x.dateUtc) ? x.dateUtc : '',
		reportedLosses: [],
		status: x.status,
		statusReason: typeof x.statusReason === 'string' ? x.statusReason : undefined,
		sources: (x.sources as unknown[]).filter((s): s is RadarIncident['sources'][number] => isRecord(s) && typeof s.id === 'string' && typeof s.url === 'string' && /^https?:\/\//.test(s.url)),
		postMortemUrl: null,
		evergreenTopic: null,
		notes: strs(x.notes),
		userSide: false,
		firstSeenUtc: isDate(x.firstRadarDate) ? x.firstRadarDate : undefined,
		facts: (x.facts as unknown[]).filter((f): f is RadarIncident['facts'][number] => isRecord(f) && typeof f.text === 'string' && typeof f.sourceId === 'string' && typeof f.quote === 'string'),
		score: x.score as RadarIncident['score'],
		shortReady: stageDisputed && !missing.includes('sources disagree on the stage') ? {ready: false, missing: [...missing, 'sources disagree on the stage']} : {ready: x.shortReady.ready === true, missing},
		general: {
			category: x.category,
			categoryLabel: typeof x.categoryLabel === 'string' ? x.categoryLabel : x.category,
			stage: x.stage,
			stageLabel: stageDisputed ? 'sources disagree on the stage' : typeof x.stageLabel === 'string' ? x.stageLabel : x.stage,
			stageClass: !stageDisputed && x.stageClass === 'final' ? 'final' : 'provisional',
			stageBySource,
			stageDisputed,
			stageNote: typeof x.stageNote === 'string' ? x.stageNote : null,
			outcome: typeof x.outcome === 'string' ? x.outcome : null,
			actors: actorsKnown ? actors : [],
			figures,
			reach: isRecord(x.reach) && typeof x.reach.value === 'number' ? {value: x.reach.value, reason: String(x.reach.reason ?? '')} : null,
			headline,
			relatedIncidentIds: strs(x.relatedIncidentIds),
			relatedIds: strs(x.relatedIds),
			docRef: typeof x.docRef === 'string' && x.docRef ? x.docRef : null,
			timingStated: timing.stated === true,
			followUp: x.followUp === true,
			firstRadarDate: isDate(x.firstRadarDate) ? x.firstRadarDate : null,
			stageHistory: (Array.isArray(x.stageHistory) ? x.stageHistory : []).filter(isRecord).filter((h) => typeof h.stage === 'string' && isDate(h.radarDate)).map((h) => ({stage: String(h.stage), radarDate: String(h.radarDate)})),
		},
	};
};

/** The lane's candidates of a radar file, best score first (held stories are not among them). */
export const generalCandidates = (f: RadarFile): RadarIncident[] => [...(f.general?.stories ?? [])].sort((a, b) => b.score.total - a.score.total);

/** What a later run recognises a source by: the radar's reference for a withheld link, else the link itself. */
export const sourceKey = (s: {url: string; urlRef?: string}): string => s.urlRef || s.url;
export const sourceKeysOf = (inc: RadarIncident): string[] => [...new Set(inc.sources.map(sourceKey).filter(Boolean))];

/**
 * Characters that render as nothing (Unicode tags, zero-width and bidi controls, variation selectors): feed text can
 * hide instructions for an AI in them. The radar strips them; this also cleans radar files written before it did.
 */
const INVISIBLE = /[\p{Cf}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u3164\uFFA0\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu;
export const stripInvisible = (text: string): string => text.replace(INVISIBLE, '');
/** Every string inside a parsed radar value, without invisible characters. */
const cleanDeep = <T>(value: T): T => {
	if (typeof value === 'string') return stripInvisible(value) as unknown as T;
	if (Array.isArray(value)) return value.map(cleanDeep) as unknown as T;
	if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanDeep(v)])) as T;
	return value;
};

/** Fill optional fields so the rest of the code never meets undefined arrays. */
const normalizeIncident = (raw: RadarIncident): RadarIncident => normalizeClean(cleanDeep(raw));
const normalizeClean = (x: RadarIncident): RadarIncident => ({
	...x,
	lane: x.lane === 'ai' || x.lane === 'both' ? x.lane : 'crypto',
	chains: Array.isArray(x.chains) ? x.chains.filter((c) => typeof c === 'string') : [],
	reportedLosses: Array.isArray(x.reportedLosses) ? x.reportedLosses.filter((l) => isRecord(l) && typeof l.amountUsd === 'number' && typeof l.by === 'string') : [],
	sources: x.sources.filter((s) => isRecord(s) && typeof s.id === 'string' && typeof s.url === 'string' && /^https?:\/\//.test(s.url)),
	facts: x.facts.filter((f) => isRecord(f) && typeof f.text === 'string' && typeof f.sourceId === 'string' && typeof f.quote === 'string'),
	notes: Array.isArray(x.notes) ? x.notes.filter((n) => typeof n === 'string') : [],
	evergreenTopic: typeof x.evergreenTopic === 'string' ? x.evergreenTopic : null,
	dateUtc: isDate(x.dateUtc) ? x.dateUtc : '',
	firstSeenUtc: isDate(x.firstSeenUtc) ? x.firstSeenUtc : undefined,
	mechanismStatus: x.mechanismStatus === 'stated' || x.mechanismStatus === 'suspected' || x.mechanismStatus === 'unknown' ? x.mechanismStatus : undefined,
	mechanismNote: isRecord(x.mechanismNote) && typeof x.mechanismNote.sourceId === 'string' && typeof x.mechanismNote.url === 'string' ? x.mechanismNote : undefined,
	userSide: x.userSide === true,
	personRisk: x.personRisk === true,
	dateNote: typeof x.dateNote === 'string' ? x.dateNote : undefined,
	type: typeof x.type === 'string' ? x.type : 'other',
	shortReady: {ready: x.shortReady.ready === true, missing: Array.isArray(x.shortReady.missing) ? x.shortReady.missing.filter((m) => typeof m === 'string') : []},
});

/**
 * May the incident's name be allowlisted for the run (the brief's nameKnown, the other candidates' names)? Never when
 * the radar flags the subject as possibly a person (personRisk) or the name reads as one here ("Trader Kruw", "Investor
 * Kiro": a role word and a name), in any lane. Otherwise an AI or both-lane name the radar read only from a headline's
 * shape (subjectKnown false, or missing in an older file) could be a person or a handle: no. A crypto name yes: the
 * radar names crypto incidents from a headline's shape too (and checks them for people there), and the crypto lane
 * relies on that dynamic allowlisting, so without it R4 refuses every mention of a news-only crypto pick. The Threat
 * Brief applies the same rule (its radar.ts and brief.ts).
 */
export const subjectKnown = (inc: RadarIncident): boolean =>
	inc.personRisk !== true && !looksPersonal(inc.protocol) && (inc.subjectKnown === true || (inc.lane ?? 'crypto') === 'crypto');

/** The radar's incident types in plain words, for an incident named by its type. */
const TYPE_WORDS: Record<string, string> = {
	exploit: 'exploit', phishing: 'phishing', drainer: 'wallet drainer', rug: 'rug pull', 'key-compromise': 'key compromise',
	'social-engineering': 'social engineering', bridge: 'bridge exploit', oracle: 'oracle manipulation', governance: 'governance attack',
	'prompt-injection': 'prompt injection', 'ai-agent-exploit': 'AI agent exploit', 'malicious-ai-tool': 'malicious AI tool',
	'model-supply-chain': 'AI model supply-chain attack', 'ai-data-exposure': 'data exposure through an AI tool', 'ai-assisted-attack': 'AI-assisted attack',
	'deepfake-fraud': 'deepfake or voice-clone scam', 'ai-phishing': 'AI-generated phishing', 'ai-washing': 'AI-washing case',
	regulation: 'regulation story', enforcement: 'court or enforcement story', launch: 'launch or upgrade', company: 'company story',
};

/** "phishing" for an incident whose subject is withheld: its type in plain words. */
export const typeName = (inc: Pick<RadarIncident, 'type' | 'lane'>): string => TYPE_WORDS[inc.type] ?? ((inc.lane ?? 'crypto') === 'crypto' ? 'security incident' : inc.lane === 'general' ? 'crypto news story' : 'AI-security incident');

/**
 * How the daily names an incident in what it writes (the brief's incident name and title, WRITER.md, the selection
 * table, the folder name): its subject when that may be allowlisted (subjectKnown), else its type and first outlet, as
 * the Threat Brief does ("phishing, reported by The Defiant"), so a person's name never names a folder or a heading.
 */
export const incidentName = (inc: RadarIncident): string => {
	if (subjectKnown(inc)) return inc.protocol;
	const outlet = inc.sources.find((s) => !s.listedReport)?.publisher ?? inc.sources[0]?.publisher ?? 'the radar';
	return `${typeName(inc)}, reported by ${outlet}`;
};
export const incidentTitle = (inc: RadarIncident): string => (subjectKnown(inc) ? inc.title : `${incidentName(inc)} (subject withheld: it may be a person)${inc.status === 'confirmed' ? '' : ' (developing)'}`);

export const allCandidates = (f: RadarFile): RadarIncident[] => [...f.top, ...f.alsoSeen].sort((a, b) => b.score.total - a.score.total);

const LANE_ORDER: Record<string, number> = {crypto: 0, both: 1, ai: 2, general: 3};
/** Every lane's candidates by score; a tie goes to the security lanes (crypto, both, ai, then crypto news). */
export const everyCandidate = (f: RadarFile): RadarIncident[] =>
	[...f.top, ...f.alsoSeen, ...generalCandidates(f)].sort((a, b) => b.score.total - a.score.total || (LANE_ORDER[a.lane ?? 'crypto'] ?? 9) - (LANE_ORDER[b.lane ?? 'crypto'] ?? 9));
