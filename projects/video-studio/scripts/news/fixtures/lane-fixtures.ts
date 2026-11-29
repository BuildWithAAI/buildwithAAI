/**
 * Fixtures for the crypto-news lane rules and the weekly round-up (lib/lane-rules.ts): a passing storyboard per kind of
 * story and one deliberately bad variant per new code. Everything is fictional: invented outlets, companies, a made-up
 * country and authority, on reserved example domains. build-fixtures.ts writes them next to the older fixtures.
 */
type J = Record<string, any>;
export type LaneCase = {slug: string; about: string; expect: string[]; codes: string[]; storyboard: J; brief: J};

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/**
 * The public form of a fixture's sources (spec "public copy" 6.3): each brief source gets a citeAs ("<publisher>
 * article|record, <date>") and a urlPublic (its outlet's home page), the brief the @2 schema, and the storyboard's
 * sources (only `ids` when given) the title citeAs, the url urlPublic and the publisher, with no quote.
 */
export const publicForm = (storyboard: J, brief: J, ids?: Set<string>): void => {
	const weekly = /weekly-brief@1$/.test(String(brief.schema ?? '')) || storyboard?.news?.format === 'weekly-roundup';
	if (brief && typeof brief === 'object' && Array.isArray(brief.sources)) {
		if (!brief.schema || /@1$/.test(String(brief.schema))) brief.schema = weekly ? 'zoora-security/weekly-brief@2' : 'zoora-security/daily-brief@2';
		for (const s of brief.sources as J[]) {
			if ((s.citeAs && s.urlPublic) || (ids && !ids.has(s.id))) continue;
			const day = typeof s.publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s.publishedAt) ? s.publishedAt.slice(0, 10) : 'undated';
			s.citeAs = `${s.publisher} ${s.kind === 'tracker' ? 'record' : 'article'}, ${day}`;
			const m = /^(https?:\/\/[^/]+)/.exec(String(s.url ?? ''));
			s.urlPublic = m ? `${m[1]}/` : s.url;
		}
	}
	const byId = new Map(((brief?.sources ?? []) as J[]).map((s) => [s.id, s]));
	for (const s of (storyboard?.sources ?? []) as J[]) {
		if (ids && !ids.has(s.id)) continue;
		const b = byId.get(s.id);
		if (!b) continue;
		s.title = b.citeAs;
		s.url = b.urlPublic;
		s.publisher = String(b.citeAs).replace(/ (?:article|record|report), (?:\d{4}-\d{2}-\d{2}|undated)$/, '');
		delete s.quote;
	}
};
const HOSTS: Record<string, string> = {'Example Wire': 'news.example.com', 'Example Ledger': 'ledger.example.org', 'Example Dispatch': 'dispatch.example.net', 'Example Security Lab': 'lab.example.org'};

const src = (id: string, publisher: string, date: string, title: string, excerpt: string, extra: J = {}): J => ({
	id,
	url: `https://${HOSTS[publisher] ?? 'news.example.com'}/${date.replace(/-/g, '/')}/${id}`,
	title,
	publisher,
	kind: 'news',
	tier: 'B',
	publishedAt: `${date}T09:00:00Z`,
	excerpt,
	lane: 'general',
	citeAs: `${publisher} article, ${date}`,
	...extra,
});
const factsOf = (sources: J[], incidentId: string, prefix = ''): J[] =>
	sources.flatMap((s, i) => [
		{id: `${prefix}f${i + 1}`, text: `${s.publisher} reports: "${s.title}"`, sourceIds: [s.id], excerpts: [{sourceId: s.id, text: s.title}], incidentId},
		{id: `${prefix}e${i + 1}`, text: s.excerpt, sourceIds: [s.id], excerpts: [{sourceId: s.id, text: s.excerpt}], incidentId},
	]);
const sbSource = (s: J): J => ({id: s.id, title: s.lane === 'general' ? s.citeAs : `${s.title} (${s.publisher})`, url: s.url, publisher: s.publisher, publishedAt: s.publishedAt.slice(0, 10), accessed: '2026-11-28', status: 'verified'});
const outletCount = (ids: string[], prefix = ''): {opp: J; analysis: J} => ({
	opp: {id: `${prefix}outlet-count`, kind: 'stat', basis: 'own-data', strength: 'supporting', template: true, available: true, numbers: {outlets: ids.length}, detail: null},
	analysis: {id: 'a1', opportunity: `${prefix}outlet-count`, kind: 'stat', basis: 'own-data', detail: `Our radar read ${ids.length} outlets on this story, and none credits another in the text it stored.`, sourceIds: ids, sceneIds: ['s03'], method: `Counted the outlets among the sources of this story in brief.json: ${ids.length}.`},
});
const daily = (slug: string, title: string, incident: J, sources: J[], scenes: J[], thumb: string, extra: J = {}): {storyboard: J; brief: J} => {
	const {opp, analysis} = outletCount(sources.map((s) => s.id));
	return {
		brief: {slug, generatedAt: '2026-11-28T10:00:00Z', status: 'confirmed', incident: {id: incident.id, lane: 'general'}, incidents: [incident], sources, facts: factsOf(sources, incident.id), entities: [{name: 'Example Markets Authority', kind: 'org'}], analysisOpportunities: [opp], mustNotSay: [], ...extra},
		storyboard: {
			version: 1,
			channel: 'zoora-security',
			slug,
			lang: 'en',
			sourceLang: 'en',
			title,
			fiction: false,
			news: {format: 'daily-short', incidentIds: [incident.id]},
			scenes,
			sources: sources.map(sbSource),
			analysis: [analysis],
			shorts: [{id: 'short1', sceneIds: scenes.map((s) => s.id), title}],
			thumbnails: [{id: 't1', text: thumb, expression: 'neutral', badger: true}],
		},
	};
};
const WORDS = ['zero', 'one', 'two', 'three', 'four'];
const check = (n = 2): J => ({id: 's03', type: 'talk', segment: 'desk', narration: `Our check: our radar read ${WORDS[n]} outlets on this story, and none credits another.`, onScreen: {title: 'Our check', bullets: [`${n} outlets, no shared credit`]}, badger: {present: true}});
const cta = (): J => ({id: 's04', type: 'cta', narration: 'Subscribe for the next broadcast.', onScreen: {button: 'Subscribe'}});
const scene = (sb: J, id: string): J => sb.scenes.find((s: J) => s.id === id);

// ---- a court story that ended in a settlement -------------------------------------------------------------------------
const court = (): {storyboard: J; brief: J} => {
	const id = 'g-2026-11-25-enforcement-w20261125-2';
	const sources = [
		src('wire', 'Example Wire', '2026-11-25', 'Regulator sues FixtureSwap over reserve statements', 'The Example Markets Authority alleges FixtureSwap misled customers about its reserves, according to a complaint filed on Friday.'),
		src('ledger', 'Example Ledger', '2026-11-27', 'FixtureSwap settles with regulator', 'FixtureSwap agreed to pay a $12 million fine to settle the case without admitting or denying the allegations, the Example Markets Authority said.'),
		src('dispatch', 'Example Dispatch', '2026-11-27', 'What the authority asked for before FixtureSwap settled', 'Before the settlement, the authority had sought a penalty of up to $20 million from FixtureSwap, a filing shows.'),
	];
	return daily(
		'good-news-court',
		'FixtureSwap agrees to pay fine to settle case',
		{id, name: 'FixtureSwap', status: 'confirmed', date: '2026-11-25', lane: 'general', category: 'enforcement', stage: 'settled', stageLabel: 'settled (no finding)', stageClass: 'final', outcome: 'settled', actors: ['FixtureSwap']},
		sources,
		[
			{id: 's01', type: 'hook', segment: 'coldOpen', narration: 'The Example Markets Authority alleged that FixtureSwap misled customers about its reserves, Example Wire reports [src:wire].', onScreen: {kicker: 'Zoodger News', title: 'A reserve case ends'}, badger: {present: true}},
			{id: 's02', type: 'talk', segment: 'headline', narration: 'FixtureSwap agreed to pay a {$12 million|twelve million dollar} fine to settle the case, according to Example Ledger [src:ledger]. Before the settlement, the authority had sought a penalty of up to {$20 million|twenty million dollars}, Example Dispatch reports [src:dispatch].', onScreen: {title: 'FixtureSwap to pay fine to settle case'}},
			check(3),
			cta(),
		],
		'FixtureSwap to pay fine',
		{
			figures: [
				{incidentId: id, sourceId: 'ledger', publisher: 'Example Ledger', role: 'fine', amount: 12_000_000, currency: 'USD', qualifier: 'agreed', quote: 'agreed to pay a $12 million fine'},
				{incidentId: id, sourceId: 'dispatch', publisher: 'Example Dispatch', role: 'fine', amount: 20_000_000, currency: 'USD', qualifier: 'sought', bound: 'up to', quote: 'sought a penalty of up to $20 million'},
			],
		},
	);
};

// ---- the same case, dismissed ------------------------------------------------------------------------------------------
const dismissal = (): {storyboard: J; brief: J} => {
	const c = court();
	const {brief, storyboard: sb} = c;
	brief.slug = sb.slug = 'good-news-dismissal';
	Object.assign(brief.incidents[0], {stage: 'decided', stageLabel: 'decided: dismissed (for the party)', outcome: 'for'});
	brief.sources = brief.sources.filter((s: J) => s.id !== 'dispatch');
	Object.assign(brief.sources[1], {title: 'Court dismisses lawsuit against FixtureSwap', excerpt: 'A court dismissed the fraud lawsuit against FixtureSwap on Friday, Example Ledger has learned from the ruling.'});
	brief.facts = factsOf(brief.sources, brief.incidents[0].id);
	brief.figures = [];
	const {opp, analysis} = outletCount(['wire', 'ledger']);
	brief.analysisOpportunities = [opp];
	sb.analysis = [analysis];
	sb.sources = brief.sources.map(sbSource);
	Object.assign(scene(sb, 's03'), check(2));
	sb.title = sb.shorts[0].title = 'Court dismisses lawsuit against FixtureSwap';
	sb.thumbnails[0].text = 'Lawsuit dismissed';
	scene(sb, 's01').onScreen.title = 'A lawsuit ends';
	Object.assign(scene(sb, 's02'), {narration: 'A court dismissed the lawsuit that accused FixtureSwap of fraud, according to Example Ledger [src:ledger].', onScreen: {title: 'Court dismisses FixtureSwap lawsuit'}});
	return c;
};

// ---- a proposed rule -----------------------------------------------------------------------------------------------------
const regulation = (): {storyboard: J; brief: J} =>
	daily(
		'good-news-regulation',
		'Northland proposes licensing bill for exchanges',
		{id: 'g-2026-11-26-regulation-w20261126-1', name: 'Northland', status: 'confirmed', date: '2026-11-26', lane: 'general', category: 'regulation', stage: 'proposed', stageLabel: 'proposed (not passed)', stageClass: 'provisional', actors: ['Northland']},
		[
			src('wire', 'Example Wire', '2026-11-26', 'Northland ministry proposes licensing bill for exchanges', "Northland's finance ministry proposed a licensing bill for crypto exchanges on Thursday; the draft would require exchanges to hold a licence."),
			src('ledger', 'Example Ledger', '2026-11-27', 'Northland drafts exchange licensing rules', 'The draft bill would require every crypto exchange in Northland to apply for a licence, the ministry said in a statement.'),
		],
		[
			{id: 's01', type: 'hook', segment: 'coldOpen', narration: "Northland's finance ministry proposed a licensing bill for crypto exchanges, Example Wire reports [src:wire].", onScreen: {kicker: 'Zoodger News', title: 'A licence for exchanges'}, badger: {present: true}},
			{id: 's02', type: 'talk', segment: 'headline', narration: 'The draft would require every exchange in Northland to hold a licence, according to Example Ledger [src:ledger].', onScreen: {title: 'Northland proposes exchange licences'}},
			check(),
			cta(),
		],
		'Northland proposes licences',
	);

// ---- an announced upgrade, with the company's own claim ------------------------------------------------------------------
const launch = (): {storyboard: J; brief: J} =>
	daily(
		'good-news-launch',
		'FixtureChain plans version five for next quarter',
		{id: 'g-2026-11-24-launch-w20261124-1', name: 'FixtureChain', status: 'confirmed', date: '2026-11-24', lane: 'general', category: 'launch', stage: 'announced', stageLabel: 'announced (not live)', stageClass: 'provisional', ownClaim: true, actors: ['FixtureChain']},
		[
			src('wire', 'Example Wire', '2026-11-24', 'FixtureChain plans version five for next quarter', 'FixtureChain said on Tuesday it plans to release version five of its network next quarter, which the team says will be the fastest version yet.'),
			src('ledger', 'Example Ledger', '2026-11-25', 'FixtureChain announces version five upgrade', 'FixtureChain announced an upgrade it calls version five; the company says testing is under way.'),
		],
		[
			{id: 's01', type: 'hook', segment: 'coldOpen', narration: 'FixtureChain says it plans to release version five of its network next quarter, Example Wire reports [src:wire].', onScreen: {kicker: 'Zoodger News', title: 'An upgrade is planned'}, badger: {present: true}},
			{id: 's02', type: 'talk', segment: 'headline', narration: 'FixtureChain says version five will be the fastest version yet, according to Example Wire [src:wire].', onScreen: {title: 'FixtureChain plans version five'}},
			check(),
			cta(),
		],
		'FixtureChain plans upgrade',
	);

// ---- the weekly round-up: one security incident and two crypto-news stories --------------------------------------------
const weekly = (): {storyboard: J; brief: J} => {
	const [i1, i2, i3] = ['2026-11-23-w20261123-1', 'g-2026-11-25-enforcement-w20261125-1', 'g-2026-11-26-regulation-w20261126-1'];
	const s1 = [
		src('s1-wire', 'Example Wire', '2026-11-23', 'FixtureSwap says attackers drained $4.2 million from its pools', 'FixtureSwap says attackers drained $4.2 million from its liquidity pools, the company said in a statement.', {lane: 'crypto', citeAs: undefined, incidentId: i1}),
		src('s1-lab', 'Example Security Lab', '2026-11-23', 'Alert: FixtureSwap outflows', 'Example Security Lab flagged outflows of about 1,400 ETH from FixtureSwap pools to a newly funded address.', {lane: 'crypto', citeAs: undefined, incidentId: i1, kind: 'security-firm', tier: 'A'}),
		{id: 's1-rpc', url: 'https://rpc.example.net/trace/fixtureswap', title: 'Transfer rows for the published address', publisher: 'Example RPC', kind: 'on-chain', tier: 'A', publishedAt: '2026-11-27T12:00:00Z', excerpts: ['transfer row 1 · 2026-11-23 · out of the pools', 'transfer row 2 · 2026-11-23 · out of the pools', 'transfer row 3 · 2026-11-23 · out of the pools'], incidentId: i1},
	];
	const s2 = [
		src('s2-wire', 'Example Wire', '2026-11-25', 'Regulator sues FixtureLend over reserve statements', 'The Example Markets Authority alleges FixtureLend misled customers about its reserves, according to a complaint filed on Friday.', {incidentId: i2}),
		src('s2-ledger', 'Example Ledger', '2026-11-27', 'FixtureLend settles with regulator', 'FixtureLend agreed to pay a $12 million fine to settle the case without admitting or denying the allegations, the Example Markets Authority said.', {incidentId: i2}),
	];
	const s3 = [
		src('s3-dispatch', 'Example Dispatch', '2026-11-26', 'Northland ministry proposes licensing bill for exchanges', "Northland's finance ministry proposed a licensing bill for crypto exchanges on Thursday; the draft would require exchanges to hold a licence.", {incidentId: i3}),
		src('s3-ledger', 'Example Ledger', '2026-11-27', 'Northland drafts exchange licensing rules', 'The draft bill would require every crypto exchange in Northland to apply for a licence, the ministry said in a statement.', {incidentId: i3}),
	];
	const sources = [...s1, ...s2, ...s3];
	const rows = s1[2].excerpts.map((text: string, i: number) => ({id: `s1-t${i + 1}`, text, sourceIds: ['s1-rpc'], excerpts: [{sourceId: 's1-rpc', text}], incidentId: i1}));
	const brief = {
		schema: 'zoora-security/weekly-brief@1',
		slug: 'good-weekly-roundup',
		week: '2026-W48',
		generatedAt: '2026-11-29T10:00:00Z',
		status: 'confirmed',
		format: 'weekly-roundup',
		incidents: [
			{id: i1, name: 'FixtureSwap', status: 'confirmed', date: '2026-11-23', lane: 'crypto', slot: 'lead'},
			{id: i2, name: 'FixtureLend', status: 'confirmed', date: '2026-11-25', lane: 'general', category: 'enforcement', stage: 'settled', stageLabel: 'settled (no finding)', stageClass: 'final', outcome: 'settled', actors: ['FixtureLend'], slot: 'story-2'},
			{id: i3, name: 'Northland', status: 'confirmed', date: '2026-11-26', lane: 'general', category: 'regulation', stage: 'proposed', stageLabel: 'proposed (not passed)', stageClass: 'provisional', actors: ['Northland'], slot: 'story-3'},
		],
		sources,
		facts: [...factsOf(s1.slice(0, 2), i1, 's1-'), ...rows, ...factsOf(s2, i2, 's2-'), ...factsOf(s3, i3, 's3-')],
		figures: [{incidentId: i2, sourceId: 's2-ledger', publisher: 'Example Ledger', role: 'fine', amount: 12_000_000, currency: 'USD', qualifier: 'agreed', quote: 'agreed to pay a $12 million fine'}],
		entities: [{name: 'Example Markets Authority', kind: 'org'}],
		analysisOpportunities: [{id: 's1-fund-flow', kind: 'fund-flow', basis: 'own-data', available: true, numbers: {transfers: 3, addresses: 1}}],
		mustNotSay: [],
	};
	const storyboard = {
		version: 1,
		channel: 'zoora-security',
		slug: 'good-weekly-roundup',
		lang: 'en',
		sourceLang: 'en',
		title: 'Weekly round-up: a drained exchange, a settled case, a proposed rule',
		fiction: false,
		news: {format: 'weekly-roundup', incidentIds: [i1, i2, i3], stories: [{incidentId: i1, slot: 'lead', sceneIds: ['s03', 's04', 's05']}, {incidentId: i2, slot: 'story-2', sceneIds: ['s06', 's07']}, {incidentId: i3, slot: 'story-3', sceneIds: ['s08', 's09']}]},
		scenes: [
			{id: 's01', type: 'hook', segment: 'coldOpen', narration: 'FixtureSwap says attackers drained {$4.2M|four point two million dollars} from its pools, Example Wire reports [src:s1-wire].', onScreen: {kicker: 'Zoodger News', title: 'The week in crypto news'}, badger: {present: true}},
			{id: 's02', type: 'talk', segment: 'desk', narration: 'Three stories in this broadcast: a drained exchange, a settled case and a proposed licence rule.', onScreen: {title: 'In this broadcast', bullets: ['An exchange incident', 'A case settled', 'A licence bill proposed']}},
			{id: 's03', type: 'talk', segment: 'headline', narration: 'FixtureSwap says attackers drained {$4.2M|four point two million dollars} from its liquidity pools, Example Wire reports [src:s1-wire].', onScreen: {title: 'FixtureSwap reports a drain'}},
			{id: 's04', type: 'talk', segment: 'desk', narration: 'Example Security Lab says about {1,400 ETH|fourteen hundred E T H} left the pools for a newly funded address [src:s1-lab].', onScreen: {title: 'What happened', bullets: ['About 1,400 ETH out (Example Security Lab)']}},
			{id: 's05', type: 'talk', segment: 'desk', narration: 'Our check: our trace from the published address shows three transfers out of the pools to one address.', onScreen: {title: 'Our check', bullets: ['Our trace: 3 transfers, 1 address']}, badger: {present: true}},
			{id: 's06', type: 'talk', segment: 'headline', narration: 'FixtureLend agreed to pay a {$12 million|twelve million dollar} fine to settle the case, according to Example Ledger [src:s2-ledger].', onScreen: {title: 'FixtureLend to pay fine to settle case'}},
			{id: 's07', type: 'talk', segment: 'desk', narration: 'The Example Markets Authority had alleged that FixtureLend misled customers about its reserves, Example Wire reports [src:s2-wire].', onScreen: {title: 'What happened', bullets: ['The regulator alleged misleading statements', 'Settled with a fine, no admission']}},
			{id: 's08', type: 'talk', segment: 'headline', narration: "Northland's finance ministry proposed a licensing bill for crypto exchanges, Example Dispatch reports [src:s3-dispatch].", onScreen: {title: 'Northland proposes exchange licences'}},
			{id: 's09', type: 'talk', segment: 'desk', narration: 'The draft would require every exchange in Northland to hold a licence, according to Example Ledger [src:s3-ledger].', onScreen: {title: 'What it changes', bullets: ['A draft, not a law']}},
			{id: 's10', type: 'talk', segment: 'zooOneFix', narration: "Zoo's One Fix: keep upgrade keys in a hardware-backed multisig with a time delay.", onScreen: {fix: 'Upgrade keys in a multisig', detail: 'Add a time delay'}},
			{id: 's11', type: 'talk', segment: 'sources', narration: '', minDurationSec: 6, onScreen: {title: 'Sources'}},
			{id: 's12', type: 'cta', segment: 'desk', narration: 'Subscribe for the next broadcast.', minDurationSec: 8, onScreen: {button: 'Subscribe'}},
		],
		sources: sources.map(sbSource),
		analysis: [{id: 'a1', opportunity: 's1-fund-flow', kind: 'fund-flow', basis: 'own-data', detail: 'Our trace from the address Example Security Lab published shows 3 transfers out of the FixtureSwap pools to 1 address.', sourceIds: ['s1-rpc'], sceneIds: ['s05'], method: 'Read the 3 stored transfer rows of brief.json (source s1-rpc, facts s1-t1..s1-t3) and counted them: 3 transfers, 1 receiving address.'}],
		thumbnails: [{id: 't1', text: 'Drain, fine, draft bill', expression: 'neutral', badger: true}],
	};
	return {storyboard, brief};
};

type Variant = {base: () => {storyboard: J; brief: J}; slug: string; about: string; expect: string[]; codes: string[]; mutate: (sb: J, brief: J) => void};
const good = (base: Variant['base'], about: string): Variant => ({base, slug: '', about, expect: [], codes: [], mutate: () => {}});

const VARIANTS: Variant[] = [
	good(court, 'Crypto-news lane, passes: a regulator\'s allegation kept as one, a settlement told as a settlement, each figure with its role, "sought" and "up to" kept.'),
	{base: court, slug: 'bad-r3-legal-status-dropped', about: 'R3: the source reports an allegation; the script states the conduct as fact ("misled customers").', expect: ['R3'], codes: ['R3.legal-status-dropped'], mutate: (sb) => (scene(sb, 's01').narration = 'FixtureSwap misled customers about its reserves, Example Wire reports [src:wire].')},
	{base: court, slug: 'bad-r3-verdict-language', about: 'R3: "broke the law" although the cited text reports a settlement without admission.', expect: ['R3'], codes: ['R3.verdict-language'], mutate: (sb) => (scene(sb, 's02').narration = scene(sb, 's02').narration.replace('FixtureSwap agreed to pay', 'FixtureSwap broke the law and agreed to pay'))},
	{base: court, slug: 'bad-r1-general-figure-role', about: 'R1: a fine told as a loss.', expect: ['R1', 'R3'], codes: ['R1.general-figure-role'], mutate: (sb) => (scene(sb, 's02').narration = scene(sb, 's02').narration.replace('FixtureSwap agreed to pay a {$12 million|twelve million dollar} fine to settle the case', 'FixtureSwap lost {$12 million|twelve million dollars}'))},
	{base: court, slug: 'bad-r1-figure-qualifier-dropped', about: 'R1: the source says "sought ... up to $20 million"; the script drops "up to".', expect: ['R1'], codes: ['R1.figure-qualifier-dropped'], mutate: (sb) => (scene(sb, 's02').narration = scene(sb, 's02').narration.replace('a penalty of up to {$20 million', 'a penalty of {$20 million'))},
	{base: court, slug: 'bad-r4-general-source-form', about: 'R4: a crypto-news source listed with its headline instead of "<Publisher> article, <date>".', expect: ['R4'], codes: ['R4.general-source-form'], mutate: (sb) => (sb.sources[0].title = 'Regulator sues FixtureSwap over reserve statements (Example Wire)')},
	good(dismissal, 'Crypto-news lane, passes: a dismissed lawsuit told as what was alleged and how it ended.'),
	{base: dismissal, slug: 'bad-r3-conduct-after-dismissal', about: 'R3: the lawsuit was dismissed; the script says the court ruled the company committed fraud.', expect: ['R3'], codes: ['R3.conduct-after-dismissal', 'R3.verdict-language'], mutate: (sb) => (scene(sb, 's02').narration = 'FixtureSwap committed fraud, the court ruled in the lawsuit, according to Example Ledger [src:ledger].')},
	good(regulation, 'Crypto-news lane, passes: a proposed bill told as a proposal in every line about the country.'),
	{base: regulation, slug: 'bad-r6-stage-upgraded', about: 'R6: a proposal told as a rule in force ("now requires").', expect: ['R6'], codes: ['R6.stage-upgraded'], mutate: (sb) => (scene(sb, 's02').narration = 'Northland now requires every exchange to hold a licence, according to Example Ledger [src:ledger].')},
	{base: regulation, slug: 'bad-r6-stage-marker-missing', about: 'R6: a line about the country with no word that says the bill is only proposed ("bill" alone is not one).', expect: ['R6'], codes: ['R6.stage-marker-missing'], mutate: (sb) => (scene(sb, 's02').narration = 'Every exchange in Northland has to hold a licence under the bill, according to Example Ledger [src:ledger].')},
	{base: regulation, slug: 'bad-r6-time-word', about: 'R6: "This week" and "new" although no cited text says so.', expect: ['R6'], codes: ['R6.time-word'], mutate: (sb) => (scene(sb, 's01').narration = "This week, Northland's finance ministry proposed a licensing bill for crypto exchanges, Example Wire reports [src:wire].")},
	{base: regulation, slug: 'bad-r1-story-sentence-unsourced', about: 'R1: a factual line in a story scene with no source tag.', expect: ['R1'], codes: ['R1.story-sentence-unsourced'], mutate: (sb) => (scene(sb, 's02').narration += ' Exchanges without a licence would have to close.')},
	{base: regulation, slug: 'bad-r3-story-unattributed', about: 'R3: a tagged crypto-news claim that does not say who reports it.', expect: ['R3'], codes: ['R3.story-unattributed'], mutate: (sb) => (scene(sb, 's02').narration = 'The draft would require every exchange in Northland to hold a licence [src:ledger].')},
	{base: regulation, slug: 'bad-r9-legal-advice', about: 'R9: tells the viewer what the law requires of them.', expect: ['R9'], codes: ['R9.legal-advice'], mutate: (sb) => (scene(sb, 's04').narration = 'You will have to register with the ministry. Subscribe for the next broadcast.')},
	{base: regulation, slug: 'bad-r9-market-reaction', about: 'R9: market reaction ("Bitcoin held steady").', expect: ['R9'], codes: ['R9.market-reaction'], mutate: (sb) => (scene(sb, 's04').narration = 'Bitcoin held steady after the announcement. Subscribe for the next broadcast.')},
	{base: regulation, slug: 'bad-r9-fund-flows', about: 'R9: fund flows.', expect: ['R9'], codes: ['R9.fund-flows'], mutate: (sb) => (scene(sb, 's04').narration = 'Spot bitcoin funds saw net inflows. Subscribe for the next broadcast.')},
	{base: regulation, slug: 'bad-r9-token-sale', about: 'R9: sale details ("goes on sale", "early buyers").', expect: ['R9'], codes: ['R9.token-sale'], mutate: (sb) => (scene(sb, 's04').narration = 'The token goes on sale soon, and early buyers get in first. Subscribe for the next broadcast.')},
	good(launch, 'Crypto-news lane, passes: an announced upgrade told as a plan, the company\'s "fastest" claim as the company\'s.'),
	{base: launch, slug: 'bad-r3-own-claim', about: 'R3: the company\'s own "fastest" claim stated as fact.', expect: ['R3'], codes: ['R3.own-claim'], mutate: (sb) => (scene(sb, 's02').narration = 'Version five will be the fastest network in the industry, according to Example Wire [src:wire].')},
	{base: launch, slug: 'bad-r9-token-launch', about: 'R9: a token going live told as news (and as live, which no source says).', expect: ['R6', 'R9'], codes: ['R9.token-launch'], mutate: (sb) => (scene(sb, 's04').narration = 'The team also launched its governance token. Subscribe for the next broadcast.')},
	{base: launch, slug: 'bad-r9-financial-metrics', about: 'R9: a valuation in a company story.', expect: ['R9'], codes: ['R9.financial-metrics'], mutate: (sb) => (scene(sb, 's04').narration = 'Backers expect a higher valuation. Subscribe for the next broadcast.')},
	{base: launch, slug: 'bad-r9-market-value', about: 'R9: trading volume in a company story.', expect: ['R9'], codes: ['R9.market-value'], mutate: (sb) => (scene(sb, 's04').narration = 'Its trading volume is growing. Subscribe for the next broadcast.')},
	good(weekly, 'Weekly round-up, passes: three stories with their own scenes and sources (prefixed ids), a fund-flow analysis from stored rows, a sources scene.'),
	{base: weekly, slug: 'good-weekly-correction', about: 'Weekly round-up, passes: a recorded correction of the brief is said in a correction scene.', expect: [], codes: [], mutate: (sb, brief) => {
		brief.corrections = [{id: 'cc-example-1', correct: 'FixtureLend agreed to pay a fine to settle the case, according to Example Ledger.'}];
		sb.scenes.splice(9, 0, {id: 's09c', type: 'talk', segment: 'correction', narration: 'A correction to an earlier video. FixtureLend agreed to pay a fine to settle the case, according to Example Ledger [src:s2-ledger].', onScreen: {correct: 'FixtureLend agreed to pay a fine to settle the case, according to Example Ledger.', date: 'Nov 27'}});
	}},
	{base: weekly, slug: 'bad-r8-correction-scene-missing', about: 'R8: the brief carries a recorded correction, and no correction scene states it.', expect: ['R8'], codes: ['R8.correction-scene-missing'], mutate: (_sb, brief) => (brief.corrections = [{id: 'cc-example-1', correct: 'FixtureLend agreed to pay a fine to settle the case, according to Example Ledger.'}])},
	{base: weekly, slug: 'bad-input-weekly-stories', about: 'INPUT: a weekly round-up without news.stories.', expect: ['INPUT'], codes: ['INPUT.weekly-stories'], mutate: (sb) => delete sb.news.stories},
	{base: weekly, slug: 'bad-r1-weekly-cross-story', about: "R1: story 2's scene cites story 1's source.", expect: ['R1'], codes: ['R1.weekly-cross-story'], mutate: (sb) => (scene(sb, 's07').narration += ' FixtureSwap says attackers drained {$4.2M|four point two million dollars} from its liquidity pools, Example Wire reports [src:s1-wire].')},
	{base: weekly, slug: 'bad-r1-weekly-story-unsourced', about: 'R1: story 3 rests on tier-C sources only.', expect: ['R1'], codes: ['R1.weekly-story-unsourced', 'R1.tier-c-only'], mutate: (_sb, brief) => {
		for (const s of brief.sources) if (s.id.startsWith('s3-')) s.tier = 'C';
	}},
	{base: weekly, slug: 'bad-r2-weekly-story-label', about: 'R2: story 3 is developing; the title, the thumbnail and the rundown say so, its own headline does not.', expect: ['R2'], codes: ['R2.weekly-story-label'], mutate: (sb, brief) => {
		brief.incidents[2].status = 'developing';
		sb.news.developing = {label: 'DEVELOPING'};
		sb.title = 'Weekly round-up (developing): a drained exchange, a settled case, a proposed rule';
		sb.thumbnails[0].text = 'Developing: drain, fine, draft bill';
		scene(sb, 's01').onScreen.title = 'DEVELOPING: the week in crypto news';
		scene(sb, 's01').narration = `One story in this broadcast is still developing. ${scene(sb, 's01').narration}`;
	}},
	{base: weekly, slug: 'bad-r7-roundup-no-fund-flow', about: 'R7 (existing rule, pinned): a weekly round-up whose only analysis is not a fund-flow analysis.', expect: ['R7'], codes: ['R7.roundup-needs-fund-flow'], mutate: (sb) => (sb.analysis[0].kind = 'stat')},
	{base: weekly, slug: 'bad-r7-fund-flow-unsupported', about: 'R7: an analysis relabelled fund-flow: no on-chain or tracker source, no trace offered by the brief.', expect: ['R7'], codes: ['R7.fund-flow-unsupported'], mutate: (sb, brief) => {
		brief.analysisOpportunities = [];
		Object.assign(sb.analysis[0], {sourceIds: ['s1-lab'], detail: 'Our reading of the alert from Example Security Lab: the funds left the FixtureSwap pools for another address.', method: 'Read the 1 stored excerpt of brief.json source s1-lab.'});
		Object.assign(scene(sb, 's05'), {narration: 'Our check: the alert says the funds left the pools for another address.', onScreen: {title: 'Our check', bullets: ['Our reading of the alert']}});
	}},
];

export const laneCases = (): LaneCase[] =>
	VARIANTS.map((v) => {
		const {storyboard, brief} = clone(v.base());
		publicForm(storyboard, brief);
		v.mutate(storyboard, brief);
		const slug = v.slug || storyboard.slug;
		storyboard.slug = slug;
		brief.slug = slug;
		return {slug, about: v.about, expect: v.expect, codes: v.codes, storyboard, brief};
	});
