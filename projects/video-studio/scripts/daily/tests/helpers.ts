/**
 * Test helpers: a temporary video-studio layout, a fictional radar day (reserved example domains, invented
 * protocols), the radar's DefiLlama cache, and a fake command runner that records every call. Nothing here touches
 * the network, renders, synthesizes or uploads.
 */
import {spawnSync} from 'node:child_process';
import {cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Exec, ExecRequest, ExecResult} from '../lib/exec.ts';
import type {RadarIncident} from '../lib/types.ts';
import {quietTypelessWarning} from '../lib/quiet.ts';
import {useStudioRoot, vetStrings} from '../lib/public-brief.ts';
import {blobId, GATE_INPUTS} from '../lib/check-public.ts';

// the news gate's splitter loads src/episode/markup.ts (no "type" in the studio package.json): hide that one warning
quietTypelessWarning();

export const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DATE = '2026-11-24';
export const NOW = new Date('2026-11-24T10:43:00Z'); // 04:43 America/Chicago

export const tempRoot = (opts: {news?: boolean; src?: boolean} = {}): {root: string; cleanup: () => void} => {
	// <tmp>/video-studio, so the creator-hub sibling (<tmp>/creator-hub) also stays inside the temp folder
	const base = mkdtempSync(join(tmpdir(), 'daily-test-'));
	const root = join(base, 'video-studio');
	mkdirSync(join(root, 'content', 'zoora-security', 'radar'), {recursive: true});
	mkdirSync(join(root, '.cache', 'radar', 'full'), {recursive: true});
	cpSync(join(STUDIO, 'content', 'zoora-security', 'channel.json'), join(root, 'content', 'zoora-security', 'channel.json'));
	mkdirSync(join(root, 'scripts'), {recursive: true});
	mkdirSync(join(root, 'scripts', 'news'), {recursive: true});
	// the real news gate (its code, fixtures and tests linked one entry at a time) with the real allowlist plus the
	// made-up organisations the fixtures name (P2, repair round 3: a name is public only as an allowlist entry, so a
	// made-up subject is allowlisted in a test root only)
	if (opts.news) for (const e of readdirSync(join(STUDIO, 'scripts', 'news'))) if (e !== 'allowlist.json') symlinkSync(join(STUDIO, 'scripts', 'news', e), join(root, 'scripts', 'news', e));
	const allow = JSON.parse(readFileSync(join(STUDIO, 'scripts', 'news', 'allowlist.json'), 'utf8')) as {organisations: string[]};
	allow.organisations = [...allow.organisations, ...TEST_ORGANISATIONS, ...TEST_ONLY_NAMES];
	writeFileSync(join(root, 'scripts', 'news', 'allowlist.json'), `${JSON.stringify(allow, null, 2)}\n`);
	if (opts.src) symlinkSync(join(STUDIO, 'src'), join(root, 'src'));
	// the made-up outlets of the fixtures, registered like the radar's real ones (spec "public copy" 6.3: a source is
	// cited only in its public form, built from sources.json)
	writeJsonFile(join(root, 'scripts', 'radar', 'sources.json'), {sources: TEST_OUTLETS.map(([id, name, url]) => ({id, name, url, kind: 'rss', parser: 'rss', tier: 'B'}))});
	return {root, cleanup: () => rmSync(base, {recursive: true, force: true})};
};

/** Made-up organisations the fixtures name, allowlisted in a test root only. */
export const TEST_ORGANISATIONS = ['FixtureSwap', 'FixtureLend', 'FixtureBridge', 'FixturePhish', 'Northland', 'ExampleAgent', 'ExampleDex'];

/** More made-up protocols older tests name (radar history, AI-lane and coverage fixtures): allowlisted for the unit tests. */
const TEST_ONLY_NAMES = ['Alphaswap', 'Betavault', 'Gammalend', 'Deltadex', 'Epsilonpool', 'Zetaperps', 'Etamarket', 'Thetabridge', 'Iotaport', 'Kappalink', 'Lambdagate', 'Muhop', 'Nupass', 'Xicross', 'Moldy Roost', 'Zentrixbroker', 'Whale Finance', 'Cyber Bridge', 'Plonkfi'];

// P2 (repair round 3): a name is used only when it is an allowlist entry. The made-up organisations stand for allowlist
// entries in every test of this suite: a test allowlist (the real one plus them) is registered once per test process,
// as a studio root registers its own (public-brief.ts useStudioRoot). Names outside it (Marlowfen, Quorrin Vexley)
// stay unknown.
{
	const dir = mkdtempSync(join(tmpdir(), 'daily-allow-'));
	mkdirSync(join(dir, 'scripts', 'news'), {recursive: true});
	const allow = JSON.parse(readFileSync(join(STUDIO, 'scripts', 'news', 'allowlist.json'), 'utf8')) as {organisations: string[]};
	allow.organisations = [...allow.organisations, ...TEST_ORGANISATIONS, ...TEST_ONLY_NAMES];
	writeFileSync(join(dir, 'scripts', 'news', 'allowlist.json'), JSON.stringify(allow));
	useStudioRoot(dir);
	vetStrings();
	rmSync(dir, {recursive: true, force: true});
}

/** Made-up outlets (reserved example domains) the fixtures cite: [id, publisher, the outlet's own address]. */
export const TEST_OUTLETS: Array<[string, string, string]> = [
	['examplewire', 'Example Wire', 'https://news.example.com/feed'],
	['wire', 'Example Wire', 'https://news.example.com/feed'],
	['examplelab', 'Example Security Lab', 'https://lab.example.org/feed'],
	['examplelab-blog', 'Example Security Lab', 'https://lab.example.org/feed'],
	['examplenews', 'Example News', 'https://examplenews.example.com/feed'],
	['examplepm', 'Example Post-mortems', 'https://pm.example.org/feed'],
	['exampleledger', 'Example Ledger', 'https://exampleledger.example.com/feed'],
	['examplepost', 'Example Post', 'https://examplepost.example.com/feed'],
	['examplepost2', 'Example Post Two', 'https://examplepost2.example.com/feed'],
	['examplecourt', 'Example Court News', 'https://examplecourt.example.com/feed'],
	['examplecourt2', 'Example Court Wire', 'https://examplecourt2.example.com/feed'],
	['oldwire', 'Old Wire', 'https://oldwire.example.com/feed'],
	['otherwire', 'Other Wire', 'https://other.example.com/feed'],
	['deltawire', 'Delta Wire', 'https://deltawire.example.com/feed'],
	['betawire', 'Beta Wire', 'https://betawire.example.com/feed'],
	['alphawire', 'Alpha Wire', 'https://alphawire.example.com/feed'],
	['agg', 'Example Aggregator', 'https://agg.example.com/feed'],
];

export const writeJsonFile = (path: string, data: unknown): void => {
	mkdirSync(dirname(path), {recursive: true});
	writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
};

export const touch = (path: string, content = ''): void => {
	mkdirSync(dirname(path), {recursive: true});
	writeFileSync(path, content);
};

// ---- a fictional radar day ----

const dl = (name: string, date: string) => `https://api.llama.fi/hacks#${encodeURIComponent(`${name}@${date}`)}`;

export const incident = (over: Partial<RadarIncident> & {id: string; protocol: string}): RadarIncident => ({
	title: `${over.protocol}: key compromise`,
	chains: ['Ethereum'],
	type: 'key-compromise',
	dateUtc: '2026-11-23',
	reportedLosses: [],
	status: 'confirmed',
	statusReason: 'confirmed: unhedged tier-A source(s): defillama-hacks',
	sources: [],
	postMortemUrl: null,
	evergreenTopic: 'key-management',
	notes: [],
	typeReason: 'fixture',
	mechanismKnown: true,
	facts: [],
	score: {total: 70, factors: {loss: {value: 0.5, weight: 25, points: 12.5, reason: 'fixture'}}},
	shortReady: {ready: true, missing: []},
	// the radar VETTED the fixture's made-up subject (spec "public copy" section 3); a test about an unvetted subject
	// says subjectVetted: false
	subjectVetted: true,
	subjectCanonical: over.protocol,
	// the made-up names are allowlisted in a test root only (TEST_ORGANISATIONS): the only basis is the allowlist (P2)
	subjectBasis: 'structuredRecord',
	...over,
});

/** FixtureSwap: confirmed, DefiLlama-listed, two outlets, a hedge and a redacted name. */
export const fixtureSwap = (): RadarIncident => {
	const dlUrl = dl('FixtureSwap', '2026-11-23');
	const dlExcerpt = 'FixtureSwap · 2026-11-23 · reported loss $4,200,000 · Key Compromise / Private Key Compromised · target: DeFi Protocol · chains: Ethereum · The protocol said a deployer key was used to upgrade its pool contract.';
	return incident({
		id: '2026-11-23-fixtureswap',
		protocol: 'FixtureSwap',
		score: {total: 80},
		reportedLosses: [
			{amountUsd: 4200000, by: 'defillama-hacks', url: dlUrl, quote: 'reported loss $4,200,000', field: 'excerpt', tier: 'A'},
			{amountUsd: 4500000, by: 'examplewire', url: 'https://news.example.com/fixtureswap', quote: '$4.5 million', field: 'excerpt', tier: 'B'},
		],
		sources: [
			{id: 'defillama-hacks', url: dlUrl, title: 'DefiLlama hacks: FixtureSwap (2026-11-23)', excerpt: dlExcerpt, publishedUtc: null, tier: 'A', publisher: 'DefiLlama', kind: 'structured', eventDate: '2026-11-23'},
			{id: 'examplewire', url: 'https://news.example.com/fixtureswap', title: 'FixtureSwap says attackers drained $4.5 million', excerpt: 'FixtureSwap said attackers drained $4.5 million from its pools, according to a statement. [named person] declined to comment.', publishedUtc: '2026-11-23T18:00:00Z', tier: 'B', publisher: 'Example Wire', kind: 'news', redacted: {names: 1, code: 0}},
			{id: 'examplewire', url: 'https://news.example.com/fixtureswap-update', title: 'FixtureSwap probe points to suspected key theft', excerpt: 'Investigators suspect a stolen deployer key, the outlet reported.', publishedUtc: '2026-11-24T02:00:00Z', tier: 'B', publisher: 'Example Wire', kind: 'news', hedge: 'suspected'},
			{id: 'examplelab', url: 'https://lab.example.org/alerts/fixtureswap', title: 'Alert: FixtureSwap outflows', excerpt: 'Example Security Lab flagged outflows of about 1,400 ETH from FixtureSwap pools.', publishedUtc: '2026-11-23T16:30:00Z', tier: 'A', publisher: 'Example Security Lab', kind: 'blog'},
		],
		facts: [
			{text: 'DefiLlama lists a loss of $4,200,000.', sourceId: 'defillama-hacks', url: dlUrl, quote: 'reported loss $4,200,000', field: 'excerpt'},
			{text: 'DefiLlama classifies it as Key Compromise / Private Key Compromised.', sourceId: 'defillama-hacks', url: dlUrl, quote: 'Key Compromise / Private Key Compromised', field: 'excerpt'},
			{text: 'Example Wire headline, 2026-11-23:', sourceId: 'examplewire', url: 'https://news.example.com/fixtureswap', quote: 'FixtureSwap says attackers drained $4.5 million', field: 'title'},
			{text: 'A fact whose quote is not stored.', sourceId: 'examplelab', url: 'https://lab.example.org/alerts/fixtureswap', quote: 'not in the excerpt', field: 'excerpt'},
		],
	});
};

export const fixtureBridge = (): RadarIncident => {
	const dlUrl = dl('FixtureBridge', '2026-11-22');
	return incident({
		id: '2026-11-22-fixturebridge',
		protocol: 'FixtureBridge',
		type: 'bridge',
		evergreenTopic: 'bridge-security',
		chains: ['Solana', 'Ethereum'],
		score: {total: 75},
		reportedLosses: [{amountUsd: 900000, by: 'defillama-hacks', url: dlUrl, quote: 'reported loss $900,000', field: 'excerpt', tier: 'A'}],
		sources: [{id: 'defillama-hacks', url: dlUrl, title: 'DefiLlama hacks: FixtureBridge (2026-11-22)', excerpt: 'FixtureBridge · 2026-11-22 · reported loss $900,000 · Bridge & Cross-Chain / Message Spoofing · target: DeFi Protocol · chains: Solana, Ethereum', publishedUtc: null, tier: 'A', publisher: 'DefiLlama', kind: 'structured'}],
		facts: [{text: 'DefiLlama lists a loss of $900,000.', sourceId: 'defillama-hacks', url: dlUrl, quote: 'reported loss $900,000', field: 'excerpt'}],
	});
};

export const fixtureLend = (): RadarIncident =>
	incident({id: '2026-11-24-fixturelend', protocol: 'FixtureLend', title: 'FixtureLend: reported exploit (developing)', status: 'developing', score: {total: 90}, shortReady: {ready: false, missing: ['not confirmed', 'fewer than 2 independent sources']}, sources: [{id: 'examplewire', url: 'https://news.example.com/fixturelend', title: 'FixtureLend pauses contracts', excerpt: 'FixtureLend paused its contracts after an alert.', publishedUtc: '2026-11-24T05:00:00Z', tier: 'B', publisher: 'Example Wire', kind: 'news'}]});

export const fixturePhish = (): RadarIncident =>
	incident({id: '2026-11-23-fixturephish', protocol: 'FixturePhish', type: 'phishing', evergreenTopic: 'phishing', chains: [], score: {total: 85}, sources: [{id: 'examplewire', url: 'https://news.example.com/fixturephish', title: 'Phishing ads target wallet users', excerpt: 'A phishing campaign used search ads.', publishedUtc: '2026-11-23T05:00:00Z', tier: 'B', publisher: 'Example Wire', kind: 'news'}]});

export const radarFile = (incidents: RadarIncident[], date = DATE, mode = 'live') => ({
	schema: 'zoora-security/radar@1',
	radarVersion: '0.1',
	runDate: date,
	generatedUtc: `${date}T10:40:00Z`,
	mode,
	userAgent: 'NewsRadar/0.1',
	top: incidents.slice(0, 5),
	alsoSeen: incidents.slice(5),
	unclustered: [],
	corrections: [],
	sources: [],
	counts: {},
});

const row = (name: string, date: string, amount: number | null, classification: string, technique: string, target = 'DeFi Protocol', chains = ['Ethereum']) => {
	const head = [name, date, amount ? `reported loss $${amount.toLocaleString('en-US')}` : 'loss not stated', `${classification} / ${technique}`, `target: ${target}`, `chains: ${chains.join(', ')}`].join(' · ');
	return {
		categories: [classification, technique],
		eventDate: date,
		excerpt: `${head} · A free-text description that mentions a person and an address 0xabc.`,
		key: `defillama:${name}@${date}`,
		kind: 'structured',
		lead: '',
		publishedUtc: null,
		record: {amount, bridgeHack: false, chains, classification, defillamaId: null, name, parentProtocolId: null, returnedFunds: null, targetType: target, technique},
		referenceUrl: null,
		title: `DefiLlama hacks: ${name} (${date})`,
		url: dl(name, date),
	};
};

export const defillamaCache = (fetchedUtc = '2026-11-24T10:41:00Z') => ({
	etag: null,
	fetchedUtc,
	httpStatus: 200,
	lastModified: null,
	parserVersion: '2026-11-24.1',
	sourceId: 'defillama-hacks',
	url: 'https://api.llama.fi/hacks',
	v: 1,
	items: [
		row('FixtureSwap', '2026-11-23', 4200000, 'Key Compromise', 'Private Key Compromised'),
		row('FixtureBridge', '2026-11-22', 900000, 'Bridge & Cross-Chain', 'Message Spoofing', 'DeFi Protocol', ['Solana', 'Ethereum']),
		row('ExampleDex', '2026-11-20', 12000000, 'Key Compromise', 'Hot Wallet Key Compromised', 'CEX'),
		row('SampleVault', '2026-11-10', 300000, 'Protocol Logic', 'Rounding Error'),
		row('DemoLend', '2026-11-05', null, 'Oracle Manipulation', 'Spot Price Manipulation'),
		row('TestChain', '2026-11-01', 2500000, 'Key Compromise', 'Private Key Compromised', 'Chain'),
		row('MockPerps', '2026-10-28', 150000, 'Access Control', 'Improper Access Control'),
		row('OldThing', '2026-09-01', 99000000, 'Key Compromise', 'Private Key Compromised'),
		row('SomeoneWallet', '2026-11-12', 50000, 'Social Engineering', 'Phishing', 'Individual'),
	],
});

/** An earlier day's incident: one DefiLlama row, typed like the radar types it. */
export const historyIncident = (date: string, protocol: string, type: string, classification: string, technique: string): RadarIncident => {
	const url = dl(protocol, date);
	const excerpt = `${protocol} · ${date} · reported loss $1,000,000 · ${classification} / ${technique} · target: DeFi Protocol · chains: Ethereum`;
	return incident({
		id: `${date}-${protocol.toLowerCase()}`,
		protocol,
		type,
		dateUtc: date,
		title: `${protocol}: ${type.replace(/-/g, ' ')}`,
		sources: [{id: 'defillama-hacks', url, title: `DefiLlama hacks: ${protocol} (${date})`, excerpt, publishedUtc: null, tier: 'A', publisher: 'DefiLlama', kind: 'structured', tracker: true}],
		facts: [{text: `DefiLlama classifies it as ${classification} / ${technique}.`, sourceId: 'defillama-hacks', url, quote: `${classification} / ${technique}`, field: 'excerpt'}],
	});
};

const KEY_PROTOCOLS = ['Alphaswap', 'Betavault', 'Gammalend', 'Deltadex', 'Epsilonpool', 'Zetaperps', 'Etamarket'];
const BRIDGE_PROTOCOLS = ['Thetabridge', 'Iotaport', 'Kappalink', 'Lambdagate', 'Muhop', 'Nupass', 'Xicross'];

/**
 * Seven earlier live radar days (Nov 17 to 23), each with one key-compromise and one bridge incident: enough history
 * for the radar pattern (7 or more daily files, 3 or more same-type incidents), the analysis that is not a template.
 */
export const seedRadarHistory = (root: string): void => {
	for (let i = 1; i <= 7; i++) {
		const d = `2026-11-${String(24 - i).padStart(2, '0')}`;
		seedFull(root, d, radarFile([historyIncident(d, KEY_PROTOCOLS[i - 1], 'key-compromise', 'Key Compromise', 'Private Key Compromised'), historyIncident(d, BRIDGE_PROTOCOLS[i - 1], 'bridge', 'Bridge & Cross-Chain', 'Message Spoofing')], d));
	}
};

/** Spec "public copy" 5.1: the FULL radar file lives in .cache/radar/full (gitignored), never under content/. */
export const fullRadarPath = (root: string, date: string): string => join(root, '.cache', 'radar', 'full', `${date}.json`);
export const publicRadarPath = (root: string, date: string): string => join(root, 'content', 'zoora-security', 'radar', `${date}.json`);
export const seedFull = (root: string, date: string, file: unknown): string => {
	const p = fullRadarPath(root, date);
	writeJsonFile(p, file);
	return p;
};
/** A PUBLIC radar copy (zoora-security/radar-public@1), where the committed tree keeps it. */
export const seedPublic = (root: string, date: string, file: unknown): string => {
	const p = publicRadarPath(root, date);
	writeJsonFile(p, file);
	return p;
};

/**
 * A public radar copy of made-up incidents, in the shape radarlib/publish.py writes (structured fields only): subject
 * only when vetted, sources by outlet, ref and vote, no text, no link.
 */
export const publicRadarFile = (incidents: Array<{id: string; subject?: string | null; type?: string; lane?: string; status?: string; dateUtc?: string; refs?: Array<{id: string; ref: string; publisher: string; tier?: string; kind?: string; vote?: string}>; losses?: Array<{amountUsd: number; by: string; ref?: string}>}>, date = DATE, mode = 'live') => ({
	schema: 'zoora-security/radar-public@1',
	fullSchema: 'zoora-security/radar@1',
	runDate: date,
	generatedUtc: `${date}T10:40:00Z`,
	mode,
	historyEligible: mode === 'live',
	top: incidents.map((x) => ({
		id: x.id,
		...(x.subject ? {subject: x.subject, subjectBasis: 'structuredRecord', subjectWithheld: false} : {subjectWithheld: true}),
		lane: x.lane ?? 'crypto',
		type: x.type ?? 'key-compromise',
		status: x.status ?? 'confirmed',
		dateUtc: x.dateUtc ?? date,
		firstSeenUtc: x.dateUtc ?? date,
		chains: [],
		evergreenTopic: null,
		mechanismStatus: 'stated',
		mechanismKnown: true,
		userSide: false,
		subjectKnown: !!x.subject,
		shortReady: {ready: true, missing: []},
		score: {total: 60, factors: {loss: {points: 12.5, value: 0.5, weight: 25}}},
		reportedLosses: (x.losses ?? []).map((l) => ({amountUsd: l.amountUsd, by: l.by, tier: 'A', field: 'excerpt', ...(l.ref ? {ref: l.ref} : {})})),
		sources: (x.refs ?? []).map((s) => ({id: s.id, ref: s.ref, tier: s.tier ?? 'B', kind: s.kind ?? 'news', publisher: s.publisher, publishedUtc: /T/.test(s.ref) ? s.ref.split('@')[1] : null, vote: s.vote ?? 'primary', hedged: false})),
	})),
	alsoSeen: [],
	listedOnly: [],
	laneTop: {crypto: incidents.map((x) => x.id), ai: []},
	corrections: [],
	sources: [],
	counts: {sourcesTotal: 1, sourcesOk: 1},
});

/** A radar day with all four incidents, written where prepare reads it, plus the DefiLlama cache and (by default) a week of radar history. */
export const seedRadarDay = (root: string, incidents: RadarIncident[] = [fixtureSwap(), fixtureBridge(), fixtureLend(), fixturePhish()], cache: unknown = defillamaCache(), o: {history?: boolean} = {}): void => {
	seedFull(root, DATE, radarFile(incidents));
	if (cache) writeJsonFile(join(root, '.cache', 'radar', 'sources', 'defillama-hacks.json'), cache);
	if (o.history !== false) seedRadarHistory(root);
};

// ---- a recording fake runner ----

export type Call = ExecRequest & {tool: string};
export type Handler = (req: ExecRequest, tool: string) => Partial<ExecResult> | void;

/** Names the tool a call is for, from its argv. */
export const toolOf = (req: ExecRequest): string => {
	const a = [req.cmd, ...req.args].join(' ');
	if (a.includes('radar.py')) return 'radar';
	if (a.includes('scripts/claims/check.ts')) return 'general-gate';
	if (a.includes('scripts/news/gate.ts')) return 'news-gate';
	if (a.includes('voice/build.py')) return 'voice';
	if (a.includes('remotion render')) return 'render';
	if (a.includes('remotion still')) return 'still';
	if (a.includes('thumbnails.ts')) return 'thumbnails';
	if (a.includes('publish-kit/cli.ts')) return 'publish-kit';
	if (req.cmd === 'ffprobe') return 'ffprobe';
	if (req.cmd === 'ffmpeg') return 'poster';
	if (a.includes('tools/announcer')) return 'announcer';
	if (a.includes('tools/threat-brief')) return 'threat-brief';
	return 'other';
};

export const fakeExec = (handlers: Record<string, Handler> = {}): {exec: Exec; calls: Call[]} => {
	const calls: Call[] = [];
	const exec: Exec = (req) => {
		const tool = toolOf(req);
		calls.push({...req, tool});
		const h = handlers[tool];
		const r = (h ? h(req, tool) : undefined) ?? {};
		return {status: 0, stdout: '', stderr: '', durationMs: 1, ...r};
	};
	return {exec, calls};
};

export const argAfter = (req: ExecRequest, flag: string): string | undefined => {
	const i = req.args.indexOf(flag);
	return i >= 0 ? req.args[i + 1] : undefined;
};

// ---- a fictional show-format storyboard for the FixtureSwap brief ----

export const SLUG = '2026-11-24-fixtureswap';

/** The real analysis of a brief (the radar pattern), for goodStoryboard. */
export type PatternOpp = {id: string; kind: string; basis: string; detail: string | null; method: string | null; sourceIds: string[]; numbers?: Record<string, number | string>};
export const patternOf = (brief: {analysisOpportunities: PatternOpp[]}): PatternOpp | undefined => brief.analysisOpportunities.find((o) => o.id === 'radar-30d');

export const goodStoryboard = (analysisDetail: string, analysisMethod = 'Counted the stored DefiLlama rows of the window (brief.json, facts t1..t7).', pattern?: PatternOpp) => {
	const waiver = {rule: 'factual', reason: 'Own-data analysis a1 (method in storyboard.analysis): the news gate (R7) checks its figures against the counts brief.json computed (analysisOpportunities numbers).'};
	const incidents = Number(pattern?.numbers?.incidents ?? 0);
	const runs = Number(pattern?.numbers?.radarFiles ?? 0);
	return {
		version: 1,
		channel: 'zoora-security',
		slug: SLUG,
		lang: 'en',
		sourceLang: 'en',
		title: 'DefiLlama lists FixtureSwap among November hacks',
		fiction: false,
		news: {format: 'daily-short', incidentIds: ['2026-11-23-fixtureswap']},
		scenes: [
			{id: 's01', type: 'hook', segment: 'coldOpen', narration: 'Example Security Lab flagged outflows of about {1,400 ETH|fourteen hundred E T H} from FixtureSwap pools [src:examplelab].', onScreen: {kicker: 'Threat Brief', title: 'FixtureSwap outflows flagged'}, zoo: {expression: 'neutral'}, badger: {present: true}, badgerBeats: [{reaction: 'lookUp'}]},
			{
				id: 's02',
				type: 'talk',
				segment: 'headline',
				narration: 'DefiLlama lists the loss at {$4,200,000|four point two million dollars} [src:defillama-hacks]. Example Wire reports that FixtureSwap said attackers drained {$4.5 million|four point five million dollars} from its pools [src:examplewire].',
				onScreen: {title: 'The reported loss', loss: '$4,200,000', lossAlt: '$4.5 million'},
				rekt: {usd: 4200000, source: 'defillama-hacks', alt: {usd: 4500000, source: 'examplewire'}},
			},
			{id: 's03', type: 'talk', segment: 'howItWorked', narration: "According to DefiLlama's entry, the protocol said a deployer key was used to upgrade its pool contract [src:defillama-hacks].", onScreen: {title: 'How it worked', nodes: ['A deployer key', 'The pool contract'], links: ['upgraded']}, diagram: {nodes: ['key', 'contract']}},
			{
				id: 's04',
				type: 'talk',
				segment: 'desk',
				narration: `Our check: DefiLlama lists 7 incidents in the 30 days from October 26 to November 24. As listed by DefiLlama, FixtureSwap's loss is the second-largest of the 6 with a stated figure.${pattern ? ` Our radar logged ${incidents} key compromise incidents in its last ${runs} daily runs.` : ''}`,
				onScreen: {title: 'Our check', bullets: ['7 incidents in 30 days', 'Second-largest of 6', ...(pattern ? [`${incidents} key compromise incidents on our radar`] : [])]},
				badger: {present: true},
				badgerBeats: [{reaction: 'shocked'}],
				claimWaivers: [
					{match: '7 incidents', ...waiver},
					{match: 'econd-largest of', ...waiver},
					...(pattern ? [{match: 'key compromise incidents', ...waiver}] : []),
				],
			},
			{id: 's05', type: 'talk', segment: 'badgerRedFlag', narration: "Badger's red flag: one key that can change a contract on its own.", onScreen: {flag: 'One key that can change a contract'}, badgerBeats: [{reaction: 'judge'}]},
			{id: 's06', type: 'talk', segment: 'zooOneFix', narration: "Zoo's one fix, for teams: put upgrade keys in a multisig with a time delay.", onScreen: {fix: 'Upgrade keys in a multisig', detail: 'Add a time delay.'}},
			{id: 's07', type: 'cta', narration: "Subscribe for tomorrow's Threat Brief.", onScreen: {button: 'Subscribe'}},
		],
		// spec "public copy" 6.3: every source in its public form (the brief's citeAs and urlPublic, from sources.json)
		sources: [
			{id: 'examplelab', title: 'Example Security Lab article, 2026-11-23', url: 'https://lab.example.org/', publisher: 'Example Security Lab', accessed: DATE, status: 'verified'},
			{id: 'defillama-hacks', title: 'DefiLlama record, 2026-11-23', url: 'https://defillama.com/hacks', publisher: 'DefiLlama', accessed: DATE, status: 'verified'},
			{id: 'examplewire', title: 'Example Wire article, 2026-11-23', url: 'https://news.example.com/', publisher: 'Example Wire', accessed: DATE, status: 'verified'},
			{id: 'defillama-30d', title: 'DefiLlama record, 2026-11-24', url: 'https://defillama.com/hacks', publisher: 'DefiLlama', accessed: DATE, status: 'verified'},
		],
		analysis: [
			{id: 'a1', opportunity: 'tracker-30d', kind: 'comparison', basis: 'own-data', detail: analysisDetail, sourceIds: ['defillama-30d'], sceneIds: ['s04'], method: analysisMethod},
			...(pattern ? [{id: 'a2', opportunity: pattern.id, kind: pattern.kind, basis: pattern.basis, detail: pattern.detail ?? '', sourceIds: pattern.sourceIds, sceneIds: ['s04'], method: pattern.method ?? ''}] : []),
		],
		shorts: [{id: 'short1', sceneIds: ['s01', 's02', 's03', 's04', 's05', 's06', 's07'], title: 'DefiLlama lists FixtureSwap among November hacks'}],
		thumbnails: [
			{id: 't1', text: 'One key,\nwhole pool', expression: 'worried', badger: true, badgerReaction: 'worried'},
			{id: 't2', text: 'FixtureSwap drained', expression: 'neutral', badger: true, badgerReaction: 'judge'},
			{id: 't3', text: 'Lock upgrade keys', expression: 'shocked', badger: false},
		],
	};
};

// ---- a real git repository for check-public --staged (D7: it reads the index and the object store, never a stub) ----

const GIT_ID = {GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'};
export const gitIn = (cwd: string, ...args: string[]): string => {
	const r = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], {cwd, encoding: 'utf8', env: {...process.env, ...GIT_ID}});
	if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
	return r.stdout;
};

/**
 * Makes `root` a fresh git repository whose HEAD holds every file on disk except `stage` and `leaveOut`, and stages
 * `stage` (git add): the gate inputs on disk then equal HEAD, exactly those paths are staged, and `leaveOut` stays
 * untracked.
 */
export const stagedRepo = (root: string, stage: string[], leaveOut: string[] = []): void => {
	rmSync(join(root, '.git'), {recursive: true, force: true});
	gitIn(root, 'init', '-q');
	gitIn(root, 'add', '-A', '--', '.', ...[...stage, ...leaveOut].map((p) => `:(exclude)${p}`));
	gitIn(root, 'commit', '-q', '--allow-empty', '-m', 'base');
	if (stage.length) gitIn(root, 'add', '-f', '--', ...stage);
};

/**
 * A fake "git ls-tree -r -z" of the gate inputs exactly as they are on disk under `root` (blob ids computed as git does),
 * with `bad` paths given a wrong id: what a HEAD that differs from the disk in those paths would list.
 */
export const fakeHeadTree = (root: string, bad: string[] = []): string => {
	const lines: string[] = [];
	const visit = (rel: string) => {
		let st;
		try {
			st = lstatSync(join(root, rel));
		} catch {
			return;
		}
		if (st.isDirectory()) for (const e of readdirSync(join(root, rel))) visit(`${rel}/${e}`);
		else if (st.isSymbolicLink()) lines.push(`120000 blob ${blobId(Buffer.from(readlinkSync(join(root, rel))))}\t${rel}`);
		else if (st.isFile()) lines.push(`100644 blob ${bad.includes(rel) ? '0'.repeat(40) : blobId(readFileSync(join(root, rel)))}\t${rel}`);
	};
	for (const g of GATE_INPUTS) visit(g);
	return lines.map((l) => `${l}\0`).join('');
};
