/**
 * Step 1 of prepare: the news radar (scripts/radar, another workflow's tool). This module builds its command line and
 * reads its daily file defensively: the file holds feed-derived text, so it is data only, never instructions.
 */
import {existsSync, realpathSync} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import type {Exec} from './exec.ts';
import {minutes, outputTail} from './exec.ts';
import {STUDIO_ROOT} from './paths.ts';
import {looksPersonal} from '../../news/lib/names.ts';
import type {GeneralBlock, GeneralCorrection, GeneralFigure, GeneralHeld, RadarFile, RadarIncident} from './types.ts';
import {isDate, isRecord, readJson} from './util.ts';
import {SUBJECT_BASIS, subjectOk} from './public-brief.ts';

export type RadarMode = 'live' | 'reuse' | 'offline';

export const RADAR_SCRIPT = join('scripts', 'radar', 'radar.py');

/** The FULL radar file (titles, excerpts, links; gitignored, local) and the PUBLIC copy (committed; spec "public copy"). */
export const FULL_SCHEMA = 'zoora-security/radar@1';
export const PUBLIC_SCHEMA = 'zoora-security/radar-public@1';
export const isPublicSchema = (schema: unknown): boolean => typeof schema === 'string' && schema.startsWith(PUBLIC_SCHEMA);
export const isFullSchema = (schema: unknown): boolean => typeof schema === 'string' && schema.startsWith(FULL_SCHEMA);

/** Where the radar writes a run date's FULL file in each mode: .cache/radar/full (live), .cache/radar/offline-out (offline). */
export const radarFilePath = (fullDir: string, offlineDir: string, date: string, mode: RadarMode): string =>
	join(mode === 'offline' ? offlineDir : fullDir, `${date}.json`);

/** Is the path inside a content/ folder (the committed tree)? Symlinks are resolved where the path exists. */
export const underContent = (path: string): boolean => {
	let p = resolve(path);
	try {
		p = realpathSync(p);
	} catch {
		try {
			p = join(realpathSync(dirname(p)), p.slice(dirname(p).length + 1));
		} catch {
			// keep the resolved path
		}
	}
	// the studio's own content/ folder, or any path with the components content/zoora-security (a test or scratch
	// root): a "content" folder ABOVE the studio (a checkout under /srv/content/...) is not the committed tree
	const inside = (dir: string) => p === dir || p.startsWith(dir + sep);
	const parts = p.split(sep);
	return inside(join(STUDIO_ROOT, 'content')) || parts.some((x, i) => x === 'content' && parts[i + 1] === 'zoora-security');
};
export const fullUnderContentError = (path: string): string => `A full radar file is under content/ (${path}): it must live in .cache/radar/full. Move it and run radar.py publish.`;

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
	// the full file goes to the gitignored cache, the public copy (no source text) to content/ (offline: its public/ folder)
	const args = [RADAR_SCRIPT, 'collect', '--date', o.date, '--quiet', ...RADAR_DIR_ARGS[o.mode]];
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

/** The radar's output folders, relative to the studio root (the radar's own defaults, spelled out). */
export const RADAR_DIR_ARGS: Record<'live' | 'offline', string[]> = {
	live: ['--out-dir', join('.cache', 'radar', 'full'), '--public-dir', join('content', 'zoora-security', 'radar')],
	offline: ['--offline-fixtures', '--out-dir', join('.cache', 'radar', 'offline-out'), '--public-dir', join('.cache', 'radar', 'offline-out', 'public')],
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

/**
 * Reads and checks a radar daily file. Malformed incidents are dropped with a problem line; a wrong date or schema fails.
 * A FULL file under content/ is refused (it must never be committed). A PUBLIC copy is mapped by publicToRadarFile when
 * `allowPublic` (history, the weekly's daily files, corrections); today's file for a video must be the full one.
 */
export const readRadarFile = (path: string, date: string, mode: RadarMode, o: {allowPublic?: boolean} = {}): RadarRead => {
	const r = readJson(path);
	if (!r.ok) return {ok: false, error: r.missing ? `No radar file for ${date} at ${path}.` : r.error};
	const d = r.data;
	if (!isRecord(d)) return {ok: false, error: 'The radar file is not a JSON object.'};
	if (isPublicSchema(d.schema)) {
		if (!o.allowPublic) return {ok: false, error: `${path} is the public radar copy (no source text): today's full radar file is needed. A video is never prepared from the public copy.`};
		const pub = publicToRadarFile(d, date);
		if (!pub.ok) return pub;
		if (mode !== 'offline' && pub.file.mode !== 'live') pub.problems.push(`The radar file's mode is "${pub.file.mode}", not "live".`);
		return {ok: true, file: pub.file, sha256: r.sha256, problems: pub.problems};
	}
	if (typeof d.schema !== 'string' || !d.schema.startsWith('zoora-security/radar@1')) return {ok: false, error: `Unknown radar schema "${String(d.schema)}" (expected zoora-security/radar@1).`};
	if (underContent(path)) return {ok: false, error: fullUnderContentError(path)};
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
	// D6: a crypto-news story is never named. Its actors come from article text, never from a structured organisation
	// record, so the radar publishes none (and writes none to a new full file); a stored actorsVetted from a file written
	// before D6 names nothing either.
	const vetted = false;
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
		subjectVetted: actorsKnown && vetted,
		subjectCanonical: actorsKnown && vetted ? actors.join(' and ') : null,
		...(x.textMissing === true ? {textMissing: true} : {}),
		personRisk: x.personRisk === true,
		...(x.publicOmit === 'personRisk' || x.publicOmit === 'personRecord' || x.publicOmit === 'personHeld' ? {publicOmit: x.publicOmit} : {}),
		lane: 'general',
		chains: [],
		type: x.category,
		dateUtc: isDate(x.dateUtc) ? x.dateUtc : '',
		reportedLosses: [],
		status: x.status,
		statusReason: typeof x.statusReason === 'string' ? x.statusReason : undefined,
		sources: (x.sources as unknown[]).filter((s): s is RadarIncident['sources'][number] => isRecord(s) && typeof s.id === 'string' && typeof s.url === 'string' && (/^https?:\/\//.test(s.url) || (s.textMissing === true && typeof s.ref === 'string' && !!s.ref))),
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
			actors: actorsKnown && vetted ? actors : [],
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

/**
 * What a later run recognises a source by: its name-free ref (spec 2.3), else the radar's reference for a withheld link,
 * else the link itself (files written before refs).
 */
export const sourceKey = (s: {url?: string; urlRef?: string; ref?: string}): string => s.ref || s.urlRef || s.url || '';
/** The keys a later day matches the incident by. A listed report (another outlet's article an index lists) never counts. */
export const sourceKeysOf = (inc: RadarIncident): string[] => [...new Set(inc.sources.filter((s) => !s.listedReport).map(sourceKey).filter(Boolean))];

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
	// a figure carried from a public history day has no quote and no link (quote null): it is kept for matching only,
	// in the textMissing form, and never cited (citableLosses)
	reportedLosses: Array.isArray(x.reportedLosses)
		? x.reportedLosses
				.filter((l) => isRecord(l) && typeof l.amountUsd === 'number' && typeof l.by === 'string')
				.map((l) => (typeof l.quote === 'string' && l.quote && typeof l.url === 'string' && l.textMissing !== true ? l : {...l, url: typeof l.url === 'string' ? l.url : '', quote: typeof l.quote === 'string' ? l.quote : '', textMissing: true}))
		: [],
	// a source read from a public copy has no link, only its ref (spec 5.1)
	sources: x.sources.filter((s) => isRecord(s) && typeof s.id === 'string' && typeof s.url === 'string' && (/^https?:\/\//.test(s.url) || (s.textMissing === true && !!s.ref))),
	facts: x.facts.filter((f) => isRecord(f) && typeof f.text === 'string' && typeof f.sourceId === 'string' && typeof f.quote === 'string'),
	notes: Array.isArray(x.notes) ? x.notes.filter((n) => typeof n === 'string') : [],
	evergreenTopic: typeof x.evergreenTopic === 'string' ? x.evergreenTopic : null,
	dateUtc: isDate(x.dateUtc) ? x.dateUtc : '',
	firstSeenUtc: isDate(x.firstSeenUtc) ? x.firstSeenUtc : undefined,
	mechanismStatus: x.mechanismStatus === 'stated' || x.mechanismStatus === 'suspected' || x.mechanismStatus === 'unknown' ? x.mechanismStatus : undefined,
	mechanismNote: isRecord(x.mechanismNote) && typeof x.mechanismNote.sourceId === 'string' && typeof x.mechanismNote.url === 'string' ? x.mechanismNote : undefined,
	userSide: x.userSide === true,
	personRisk: x.personRisk === true,
	// the radar's own person-row mark (repair round 3): the public copy omits this row, so it is never a video
	...(x.publicOmit === 'personRisk' || x.publicOmit === 'personRecord' || x.publicOmit === 'personHeld' ? {publicOmit: x.publicOmit} : {}),
	// P2 (repair round 3): a name vets only as an allowlist string. Repair round 5 and D6: only the stored structured-record
	// basis whose canonical string is an exact allowlist string counts (a missing, null, "allowlist", "record" or misspelt
	// basis vets nothing)
	subjectVetted: storedVetted(x as unknown as Record<string, unknown>),
	subjectCanonical: storedVetted(x as unknown as Record<string, unknown>) ? (x.subjectCanonical as string) : null,
	dateNote: typeof x.dateNote === 'string' ? x.dateNote : undefined,
	type: typeof x.type === 'string' ? x.type : 'other',
	shortReady: {ready: x.shortReady.ready === true, missing: Array.isArray(x.shortReady.missing) ? x.shortReady.missing.filter((m) => typeof m === 'string') : []},
});

/**
 * May the incident's name be used (the brief's nameKnown and subject, the folder name, the other candidates' names)?
 * Only when the radar VETTED it (spec "public copy" section 3, repair round 3: an allowlisted organisation, protocol,
 * security firm or chain; a name is never vetted from a database record), the radar does not flag it as possibly a person (personRisk), and
 * the name does not read as one here ("Trader Kruw": a role word and a name). Every lane: the crypto-lane default
 * that named any headline-shaped crypto subject is gone (a heuristic can never be complete). A file written before
 * vetting (no subjectVetted) names nothing. P2 (repair round 3): the name must also be an exact allowlist string here
 * (public-brief.ts subjectOk), so a stale full file that vetted a name another way names nothing either. The Threat Brief keeps its own rule (owner question 3).
 */
/**
 * A full file's stored vetting (repair round 5, D6): the radar's structured-record basis (SUBJECT_BASIS) and an exact
 * allowlist string, nothing else. A file written before D6 (basis "allowlist") names nothing.
 */
const storedVetted = (x: Record<string, unknown>): boolean => x.subjectVetted === true && x.subjectBasis === SUBJECT_BASIS && subjectOk(x.subjectCanonical);

// D1 (repair round 7): a row the radar omits as about a person (publicOmit) is never named, even under a vetted subject
export const subjectKnown = (inc: RadarIncident): boolean => !inc.publicOmit && inc.personRisk !== true && inc.subjectVetted === true && !looksPersonal(subjectOf(inc)) && subjectOk(subjectOf(inc));

/**
 * The loss figures a brief, a writer packet or an analysis may cite: each has its own words (quote) and its own article
 * (url). A figure carried from a public history day (textMissing: no quote, no link) is left out: it cannot be
 * attributed to an article of the brief, and a figure is never cited without the words that state it.
 */
export const citableLosses = (inc: Pick<RadarIncident, 'reportedLosses'>): RadarIncident['reportedLosses'] =>
	inc.reportedLosses.filter((l) => l.textMissing !== true && typeof l.quote === 'string' && l.quote.trim() !== '' && typeof l.url === 'string' && /^https?:\/\//.test(l.url));

/** The name the daily uses for a vetted subject: the radar's canonical spelling (never the raw headline form). */
export const subjectOf = (inc: RadarIncident): string => (inc.subjectVetted === true && inc.subjectCanonical ? inc.subjectCanonical : inc.protocol);

/** The radar's incident types in plain words, for an incident named by its type. */
export const TYPE_WORDS: Record<string, string> = {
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
	if (subjectKnown(inc)) return subjectOf(inc);
	const outlet = inc.sources.find((s) => !s.listedReport)?.publisher ?? inc.sources[0]?.publisher ?? 'the radar';
	return `${typeName(inc)}, reported by ${outlet}`;
};
export const incidentTitle = (inc: RadarIncident): string => (subjectKnown(inc) ? inc.title : `${incidentName(inc)} (subject withheld: ${inc.publicOmit || inc.personRisk === true ? 'it may be a person' : 'not on the reviewed allowlist'})${inc.status === 'confirmed' ? '' : ' (developing)'}`);

export const allCandidates = (f: RadarFile): RadarIncident[] => [...f.top, ...f.alsoSeen].sort((a, b) => b.score.total - a.score.total);

const LANE_ORDER: Record<string, number> = {crypto: 0, both: 1, ai: 2, general: 3};
/** Every lane's candidates by score; a tie goes to the security lanes (crypto, both, ai, then crypto news). */
export const everyCandidate = (f: RadarFile): RadarIncident[] =>
	[...f.top, ...f.alsoSeen, ...generalCandidates(f)].sort((a, b) => b.score.total - a.score.total || (LANE_ORDER[a.lane ?? 'crypto'] ?? 9) - (LANE_ORDER[b.lane ?? 'crypto'] ?? 9));

// ---------------------------------------------------------------------------------------------------------------
// The PUBLIC radar copy (zoora-security/radar-public@1, spec "public copy" 5.1): one mapper for every reader.

const TYPE_LABEL = (type: string): string => TYPE_WORDS[type] ?? type.replace(/-/g, ' ');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strOr = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);
const scoreOf = (v: unknown): RadarIncident['score'] => {
	const sc = isRecord(v) ? v : {};
	const factors: NonNullable<RadarIncident['score']['factors']> = {};
	if (isRecord(sc.factors))
		for (const [k, f] of Object.entries(sc.factors)) if (isRecord(f)) factors[k] = {value: Number(f.value ?? 0), weight: Number(f.weight ?? 0), points: Number(f.points ?? 0), reason: ''};
	return {total: typeof sc.total === 'number' ? sc.total : 0, factors};
};
const readyOf = (v: unknown) => (isRecord(v) ? {ready: v.ready === true, missing: strs(v.missing)} : {ready: false, missing: []});

/** A public incident as the full-file shape the readers know: no title text, no facts, sources with refs and no links. */
const publicIncident = (x: Record<string, unknown>): Record<string, unknown> => {
	const subject = typeof x.subject === 'string' && x.subject ? x.subject : null;
	const type = strOr(x.type, 'other');
	return {
		id: x.id,
		protocol: subject ?? '',
		subjectVetted: !!subject,
		subjectCanonical: subject,
		// the public copy publishes a subject only with the structured-record basis (D6); normalizeClean checks it again
		subjectBasis: subject && x.subjectBasis === SUBJECT_BASIS ? SUBJECT_BASIS : null,
		subjectKnown: !!subject,
		title: `${subject ?? 'Subject withheld'}: ${TYPE_LABEL(type)}`,
		lane: x.lane,
		type,
		status: x.status,
		dateUtc: x.dateUtc,
		firstSeenUtc: x.firstSeenUtc,
		chains: strs(x.chains),
		evergreenTopic: x.evergreenTopic ?? null,
		mechanismStatus: x.mechanismStatus,
		mechanismKnown: x.mechanismKnown === true,
		userSide: x.userSide === true,
		reportedLosses: arr(x.reportedLosses).filter(isRecord).map((l) => ({amountUsd: l.amountUsd, by: l.by, url: '', quote: '', field: strOr(l.field, 'excerpt'), tier: strOr(l.tier, 'C'), ref: l.ref, textMissing: true})),
		sources: arr(x.sources).filter(isRecord).map((s) => ({
			id: s.id,
			ref: s.ref,
			url: '',
			title: '',
			publisher: s.publisher,
			tier: s.tier,
			kind: s.kind,
			publishedUtc: s.publishedUtc ?? null,
			eventDate: s.eventDate ?? null,
			...(s.tracker === true ? {tracker: true} : {}),
			...(s.hedged === true ? {hedge: 'hedged'} : {}),
			...(s.roundup === true ? {roundup: true} : {}),
			...(s.listedReport === true ? {listedReport: true} : {}),
			...(s.carried === true ? {carried: true} : {}),
			...(typeof s.vote === 'string' ? {vote: s.vote} : {}),
			textMissing: true,
		})),
		facts: [],
		notes: [],
		score: scoreOf(x.score),
		shortReady: readyOf(x.shortReady),
		textMissing: true,
	};
};

/** A public story as the full-file shape storyAsIncident reads: the title is "<category label>: <stage label>". */
const publicStory = (x: Record<string, unknown>): Record<string, unknown> => {
	const withheld = x.actorsWithheld === true;
	const actors = withheld ? [] : strs(x.actors);
	const timing = isRecord(x.timing) ? x.timing : {};
	const reach = isRecord(x.reach) ? x.reach : null;
	return {
		id: x.id,
		lane: 'general',
		title: `${strOr(x.categoryLabel, strOr(x.category, 'crypto news'))}: ${strOr(x.stageLabel, strOr(x.stage, ''))}`,
		category: x.category,
		categoryLabel: x.categoryLabel,
		stage: x.stage,
		stageLabel: x.stageLabel,
		stageClass: x.stageClass,
		outcome: x.outcome ?? null,
		status: x.status,
		dateUtc: x.dateUtc,
		firstRadarDate: x.firstRadarDate,
		followUp: x.followUp === true,
		actors,
		actorsKnown: x.actorsKnown === true && actors.length > 0,
		actorsVetted: actors.length > 0,
		actorsCanonical: actors,
		docRef: x.docRef ?? null,
		relatedIds: strs(x.relatedIds),
		relatedIncidentIds: strs(x.relatedIncidentIds),
		stageHistory: arr(x.stageHistory).filter(isRecord),
		stageBySource: arr(x.stageBySource).filter(isRecord).map((b) => ({sourceId: b.sourceId, stage: b.stage})),
		timing: {stated: timing.stated === true},
		reach: reach && typeof reach.value === 'number' ? {value: reach.value, reason: ''} : null,
		figures: [],
		sources: arr(x.sources).filter(isRecord).map((s) => ({
			id: s.id,
			ref: s.ref,
			url: '',
			title: '',
			publisher: s.publisher,
			tier: s.tier,
			kind: s.kind,
			category: s.category,
			stage: s.stage,
			votes: s.votes === true && s.independent === true,
			onRecord: s.onRecord === true,
			publishedUtc: s.publishedUtc ?? null,
			...(s.carried === true ? {carried: true} : {}),
			textMissing: true,
		})),
		facts: [],
		notes: [],
		score: scoreOf(x.score),
		shortReady: readyOf(x.shortReady),
		textMissing: true,
	};
};

/**
 * Maps a public radar copy to the RadarFile every reader works with (public: true). Subjects are the canonical vetted
 * strings only; withheld incidents have an empty protocol and the title "Subject withheld: <type>". Sources keep their
 * outlet, tier, ref and vote, with no link (url '') and no text (textMissing). Never invents anything it does not have.
 */
export const publicToRadarFile = (d: Record<string, unknown>, date: string): {ok: true; file: RadarFile; problems: string[]} | {ok: false; error: string} => {
	if (!isPublicSchema(d.schema)) return {ok: false, error: `Not a public radar copy (schema "${String(d.schema)}").`};
	if (d.runDate !== date) return {ok: false, error: `The radar file is for ${String(d.runDate)}, not ${date}.`};
	const problems: string[] = [];
	const pick = (key: 'top' | 'alsoSeen'): RadarIncident[] => {
		const raw = arr(d[key]).filter(isRecord).map(publicIncident);
		const ok = raw.filter(isIncident);
		if (ok.length !== raw.length) problems.push(`${raw.length - ok.length} malformed incident(s) in "${key}" of the public copy were ignored.`);
		return ok.map(normalizeIncident);
	};
	const file: RadarFile = {
		schema: String(d.schema),
		runDate: date,
		generatedUtc: strOr(d.generatedUtc, ''),
		mode: strOr(d.mode, 'unknown'),
		top: pick('top'),
		alsoSeen: pick('alsoSeen'),
		unclustered: [],
		corrections: arr(d.corrections)
			.filter(isRecord)
			.filter((c) => typeof c.incidentId === 'string')
			.map((c) => ({incidentId: String(c.incidentId), protocol: '', previousRadarDate: strOr(c.previousRadarDate, ''), changes: strs(c.changeKinds)})),
		sources: arr(d.sources).filter(isRecord).filter((s) => typeof s.id === 'string') as RadarFile['sources'],
		counts: isRecord(d.counts) ? (Object.fromEntries(Object.entries(d.counts).filter(([, v]) => typeof v === 'number')) as Record<string, number>) : {},
		public: true,
	};
	const g = d.general;
	if (isRecord(g) && typeof g.schema === 'string' && g.schema.startsWith(GENERAL_SCHEMA)) {
		const rawStories = arr(g.stories).filter(isRecord).map(publicStory);
		const stories = rawStories.map(storyAsIncident).filter((x): x is RadarIncident => !!x);
		if (stories.length !== rawStories.length) problems.push(`${rawStories.length - stories.length} malformed crypto-news story(ies) of the public copy were ignored.`);
		const corrections: GeneralCorrection[] = arr(g.corrections)
			.filter(isRecord)
			.filter((c) => typeof c.storyId === 'string')
			.map((c) => ({storyId: String(c.storyId), previousRadarDate: strOr(c.previousRadarDate, ''), changes: strs(c.changeKinds), correctionCandidate: c.correctionCandidate === true}));
		file.general = {schema: g.schema, stories: stories.sort((a, b) => b.score.total - a.score.total), held: [], corrections, counts: isRecord(g.counts) ? g.counts : {}};
	} else if (g !== undefined && g !== null) problems.push("The public copy's crypto-news block has an unknown schema: the lane is left out for that day.");
	return {ok: true, file, problems};
};
