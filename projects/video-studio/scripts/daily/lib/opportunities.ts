/**
 * Analysis opportunities: what this video can add beyond the headline (owner rule: no daily video without real
 * analysis; news gate R7). Each returns the opportunity plus any extra sources and facts the brief needs so every
 * figure in the proposed analysis traces to a stored excerpt. Wording rules: figures are attributed ("as listed by
 * DefiLlama"), never averaged or summed, and nothing speculates.
 */
import type {RadarHistory, TrackerData, TrackerRow} from './history.ts';
import {defillamaKey} from './history.ts';
import type {BriefFact, BriefIncident, BriefSource, Opportunity, RadarIncident} from './types.ts';
import {refAmbiguous, sameIncident} from './match.ts';
import {citableLosses, incidentName, sourceKeysOf, subjectKnown, subjectOf} from './radar.ts';
import {addDays, daysBetween, shortDate, unique, usdExact} from './util.ts';

export type OppResult = {opp: Opportunity; sources: BriefSource[]; facts: BriefFact[]; entities: string[]; incidents: BriefIncident[]};

const ORDINAL = ['', 'largest', 'second-largest', 'third-largest'];

/**
 * A tracker label in running text: lower case, "&" spelled out. The news gate's name check (R4) reads capitalised
 * pairs such as "Frontend & Infrastructure" as a possible personal name, and a category is not a name anyway.
 */
export const label = (s: string): string => s.toLowerCase().replace(/\s*&\s*/g, ' and ');

const ordinal = (n: number): string => {
	const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
	return `${n}${s}`;
};

export const TRACKER_SOURCE_ID = 'defillama-30d';
const MAX_ROWS = 80;

const rowFactText = (r: TrackerRow): string =>
	`DefiLlama lists ${r.name}: ${r.date}, ${r.amountUsd ? `reported loss ${usdExact(r.amountUsd)}` : 'loss not stated'}${r.classification ? `, ${r.classification}${r.technique ? ` / ${r.technique}` : ''}` : ''}.`;

/** Words a source uses when it has already ranked the incident ("the new record for the largest crypto theft"). */
const ALREADY_RANKED = /\b(?:record|largest|biggest|costliest|worst)\b/i;

/** The comparison window before the 30 days: a change counts only when the cache reaches back that far. */
export const PREVIOUS_DAYS = 30;

/** A finding that is not obvious from the headline (each makes the comparison "strong"). */
const MIN_PATTERN = 3;

/**
 * Own-data comparison with DefiLlama's list for the 30 days to the run date: the incident's rank by DefiLlama's own
 * figure among the incidents with a stated loss, how many share its classification (and how that compares with the
 * 30 days before), and how many share its technique.
 *
 * It is the same comparison every day, so it is a template (owner rule: real analysis in every video; YouTube's
 * inauthentic-content policy names templated videos). It is rated "supporting" unless it finds something a viewer
 * would not expect: 3 or more incidents with the same DefiLlama technique, a classification count at least double
 * the 30 days before, or a top-3 rank that no stored source already states. Even then it never qualifies a daily Short
 * on its own: selection also needs an analysis that is not a template (select.ts).
 */
export const trackerComparison = (inc: RadarIncident, tracker: TrackerData, win: {from: string; to: string}): OppResult => {
	const base: Opportunity = {
		id: 'tracker-30d',
		kind: 'comparison',
		basis: 'own-data',
		strength: 'supporting',
		template: true,
		available: false,
		title: `Rekt Meter: this incident against DefiLlama's list for ${shortDate(win.from)} to ${shortDate(win.to)}`,
		detail: null,
		method: null,
		sourceIds: [],
		factIds: [],
		why: '',
	};
	const empty = (why: string): OppResult => ({opp: {...base, why}, sources: [], facts: [], entities: [], incidents: []});
	if (!tracker.ok) return empty(tracker.reason);
	const key = defillamaKey(inc);
	if (!key) return empty('DefiLlama has no record of this incident in the radar file, so it cannot be ranked in DefiLlama\'s own list.');
	const inWindow = tracker.rows.filter((r) => r.date >= win.from && r.date <= win.to);
	const self = tracker.rows.find((r) => r.key === key);
	if (!self) return empty(`The incident's DefiLlama record (${key.slice('defillama:'.length)}) is not in the cached rows for ${win.from} to ${win.to}.`);
	if (inWindow.length < 5) return empty(`DefiLlama lists only ${inWindow.length} incident(s) from ${win.from} to ${win.to}; too few for a fair comparison.`);
	const inside = self.date >= win.from && self.date <= win.to;
	const pool = inside ? inWindow : [...inWindow, self];
	const withLoss = pool.filter((r) => r.amountUsd);
	const sameClass = self.classification ? pool.filter((r) => r.classification === self.classification) : [];
	const technique = self.technique && !/^unknown$/i.test(self.technique.trim()) ? self.technique : null;
	const sameTech = technique ? pool.filter((r) => r.technique === technique) : [];
	// the 30 days before the window, only when the cache reaches back that far
	const prevFrom = addDays(win.from, -PREVIOUS_DAYS);
	const prevTo = addDays(win.from, -1);
	const prevCovered = !!tracker.earliest && tracker.earliest <= prevFrom;
	const prevSameClass = self.classification && prevCovered ? tracker.rows.filter((r) => r !== self && r.date >= prevFrom && r.date <= prevTo && r.classification === self.classification) : null;
	const parts: string[] = [];
	const numbers: Record<string, number | string> = {incidentsListed: pool.length, withStatedLoss: withLoss.length};
	const notable: string[] = [];
	const range = `in the ${daysBetween(win.from, win.to) + 1} days from ${shortDate(win.from)} to ${shortDate(win.to)}`;
	// the incident's own name: its vetted subject (an exact allowlist entry) when DefiLlama's row name contains it
	// ("Binance" in "Binance CEX"); otherwise "this incident" (repair round 4: a withheld subject or a record name off the
	// allowlist is never proposed to the writer, since it can never be published)
	const name = subjectKnown(inc) && self.name.toLowerCase().includes(subjectOf(inc).toLowerCase()) ? subjectOf(inc) : 'this incident';
	if (inside) parts.push(`DefiLlama lists ${pool.length} incidents ${range}.`);
	let rank: number | null = null;
	if (self.amountUsd) {
		rank = 1 + withLoss.filter((r) => (r.amountUsd ?? 0) > (self.amountUsd ?? 0)).length;
		numbers.rankByDefiLlamaFigure = rank;
		if (inside) {
			const where = rank <= 3 ? `is the ${ORDINAL[rank]}` : `ranks ${ordinal(rank)}`;
			parts.push(`As listed by DefiLlama, ${name}'s ${usdExact(self.amountUsd)} loss ${where} of the ${withLoss.length} with a stated loss.`);
		} else {
			const others = withLoss.filter((r) => r !== self);
			const smaller = others.filter((r) => (r.amountUsd ?? 0) < (self.amountUsd ?? 0)).length;
			numbers.statedLossesInWindow = others.length;
			numbers.smallerThanThis = smaller;
			parts.push(
				smaller === others.length
					? `As listed by DefiLlama, ${name}'s ${usdExact(self.amountUsd)} loss (dated ${shortDate(self.date)}) is larger than every one of the ${others.length} stated losses it lists ${range}.`
					: `As listed by DefiLlama, ${name}'s ${usdExact(self.amountUsd)} loss (dated ${shortDate(self.date)}) is larger than ${smaller} of the ${others.length} stated losses it lists ${range}.`,
			);
		}
		const ranked = inc.sources.some((s) => ALREADY_RANKED.test(`${s.title ?? ''} ${s.excerpt ?? ''}`));
		if (inside && rank <= 3 && withLoss.length >= 10 && !ranked) notable.push(`it ranks ${ordinal(rank)} of ${withLoss.length} by DefiLlama's figure, which no stored source already says`);
	} else parts.push(`DefiLlama states no loss figure for ${name}${inside ? '' : ` (dated ${shortDate(self.date)})`}.`);
	const change = !!prevSameClass && sameClass.length >= MIN_PATTERN && sameClass.length >= 2 * Math.max(1, prevSameClass.length);
	if (self.classification) {
		numbers.sameClassification = sameClass.length;
		if (change && prevSameClass) {
			numbers.previousSameClassification = prevSameClass.length;
			notable.push(`${sameClass.length} incidents share its classification, up from ${prevSameClass.length || 'none'} in the ${PREVIOUS_DAYS} days before`);
		}
		parts.push(
			sameClass.length > 1
				? `${sameClass.length} of the ${pool.length} share its DefiLlama classification (${label(self.classification)})${change && prevSameClass ? `, up from ${prevSameClass.length || 'none'} in the ${PREVIOUS_DAYS} days before that` : ''}.`
				: `It is the only one of the ${pool.length} that DefiLlama classifies as ${label(self.classification)}.`,
		);
	}
	if (technique && sameTech.length >= MIN_PATTERN) {
		numbers.sameTechnique = sameTech.length;
		notable.push(`${sameTech.length} incidents share its DefiLlama technique (${label(technique)})`);
		parts.push(`${sameTech.length} of the ${pool.length} share its DefiLlama technique (${label(technique)}).`);
	}
	// keep the rows the analysis rests on: every row in the window (rank and counts need them all), capped, plus the
	// earlier rows behind a stated change
	const rows = pool.slice(0, MAX_ROWS);
	if (pool.length > MAX_ROWS && !rows.includes(self)) rows[rows.length - 1] = self;
	if (change && prevSameClass) for (const r of prevSameClass) if (!rows.includes(r)) rows.push(r);
	const source: BriefSource = {
		id: TRACKER_SOURCE_ID,
		feed: 'defillama-hacks',
		url: 'https://api.llama.fi/hacks',
		title: `DefiLlama hacks: incidents dated ${change ? prevFrom : win.from} to ${win.to}`,
		publisher: 'DefiLlama',
		kind: 'tracker',
		tier: 'A',
		tracker: true,
		publishedAt: tracker.fetchedUtc,
		excerpts: rows.map((r) => r.head),
		note: `Structured rows only (name · date · loss · classification · target · chains), from the radar's cache fetched ${tracker.fetchedUtc}. ${pool.length > MAX_ROWS ? `${pool.length - MAX_ROWS} more rows exist; counts use all ${pool.length}.` : ''}`.trim(),
	};
	const facts: BriefFact[] = rows.map((r, i) => ({id: `t${i + 1}`, text: rowFactText(r), sourceIds: [TRACKER_SOURCE_ID], excerpts: [{sourceId: TRACKER_SOURCE_ID, text: r.head}], incidentId: TRACKER_SOURCE_ID, quote: r.head, kind: 'tracker-row'}));
	const selfFact = facts[rows.indexOf(self)];
	const method = [
		`Read the DefiLlama /hacks rows the radar cached at ${tracker.fetchedUtc} (source "${TRACKER_SOURCE_ID}" in brief.json, facts t1..t${rows.length}).`,
		`Kept the ${inWindow.length} rows dated ${win.from} to ${win.to}${inside ? '' : `, plus this incident's own row (${self.date})`}.`,
		self.amountUsd ? `Ranked the ${withLoss.length} rows with a stated loss by DefiLlama's own figure (one source, no averaging); this incident is number ${numbers.rankByDefiLlamaFigure}.` : 'This incident has no DefiLlama loss figure, so it is not ranked.',
		self.classification ? `Counted rows whose DefiLlama classification is ${label(self.classification)}: ${sameClass.length}.` : '',
		change && prevSameClass ? `Counted rows dated ${prevFrom} to ${prevTo} (the ${PREVIOUS_DAYS} days before) with the same classification: ${prevSameClass.length}.` : '',
		// the technique in lowercase, as detail writes it (verify3:day-two): the writer copies this text, and a capitalised
		// DefiLlama label ("Deployer Key Compromised") reads as a personal name to the news gate in both modes
		technique && sameTech.length >= MIN_PATTERN ? `Counted rows whose technique is ${label(technique)}: ${sameTech.length}.` : '',
	]
		.filter(Boolean)
		.join(' ');
	const strong = notable.length > 0;
	const factIds = unique(
		[selfFact?.id ?? '', ...facts.filter((f, i) => rows[i].classification === self.classification || (technique !== null && rows[i].technique === technique)).map((f) => f.id)].filter(Boolean),
	).slice(0, 12);
	return {
		opp: {
			...base,
			strength: strong ? 'strong' : 'supporting',
			available: true,
			detail: parts.join(' '),
			method,
			sourceIds: [TRACKER_SOURCE_ID],
			factIds,
			numbers,
			why: strong
				? `DefiLlama lists ${inWindow.length} incident(s) in the window${inside ? ', this one included' : ', plus this one'}. Not obvious from the headline: ${notable.join('; ')}. It is still the daily template, so it never qualifies a Short on its own.`
				: `DefiLlama lists ${inWindow.length} incident(s) in the window${inside ? ', this one included' : ', plus this one'}, but the comparison shows nothing a viewer would not expect (no technique shared by ${MIN_PATTERN} or more, no doubling against the ${PREVIOUS_DAYS} days before, no unstated top-3 rank). It can only support another analysis.`,
		},
		sources: [source],
		facts,
		entities: unique(rows.map((r) => r.name)),
		incidents: [{id: TRACKER_SOURCE_ID, name: 'DefiLlama hack list (30 days)', status: 'confirmed', date: win.to, role: 'comparison'}],
	};
};

/**
 * Same-type incidents in the radar's own daily files for the window. Needs at least 7 daily files to mean anything,
 * and 3 or more incidents of the type (this one included) to be a pattern ("strong"); fewer is supporting only. It is
 * not a daily template: it comes from our own accumulated radar history, which no outlet has.
 */
export const radarComparison = (inc: RadarIncident, hist: RadarHistory, minFiles = 7): OppResult => {
	const base: Opportunity = {
		id: 'radar-30d',
		kind: 'pattern',
		basis: 'own-data',
		strength: 'supporting',
		template: false,
		available: false,
		title: `Pattern: ${inc.type} incidents on our radar, ${shortDate(hist.from)} to ${shortDate(hist.to)}`,
		detail: null,
		method: null,
		sourceIds: [],
		factIds: [],
		why: '',
	};
	if (hist.files.length < minFiles)
		return {opp: {...base, why: `The radar has ${hist.files.length} live daily file(s) from ${hist.from} to ${hist.to}; this comparison needs at least ${minFiles} (history builds up with every live run).`}, sources: [], facts: [], entities: [], incidents: []};
	// the same story can carry another id on another day (match.ts): never count it, or a story twice
	// review round 1: a withheld incident read from a public copy has no name; it is told apart by its name-free refs,
	// lane, type and figures (as radarMatch does), or every day's neutral id would count once more
	const ref = (x: RadarIncident) => ({id: x.id, protocol: subjectKnown(x) ? subjectOf(x) : null, date: x.dateUtc || x.firstSeenUtc || null, lane: x.lane ?? null, type: x.type ?? null, sourceKeys: sourceKeysOf(x), amounts: x.reportedLosses.map((l) => l.amountUsd)});
	// repair round 5: the same ambiguity rule as corrections.ts and select.ts: a midnight ref, or one on two entries of a
	// loaded file, never makes two incidents one
	const ambiguous = hist.ambiguousRefs ?? new Set<string>();
	const same: RadarIncident[] = [];
	for (const x of [...hist.incidents.values()].map((v) => v.incident))
		if (x.type === inc.type && !sameIncident(ref(x), ref(inc), {ambiguous}) && !same.some((y) => sameIncident(ref(x), ref(y), {ambiguous}))) same.push(x);
	// each counted incident must be citable: its DefiLlama or SlowMist classification fact, else its best-tier fact
	const sources: BriefSource[] = [];
	const facts: BriefFact[] = [];
	const incidents: BriefIncident[] = [];
	const cited: string[] = [];
	const allowed: string[] = [];
	same.slice(0, 8).forEach((x, i) => {
		const fact = x.facts.find((f) => /classifies it as|attack method/.test(f.text)) ?? x.facts[0];
		const src = fact ? x.sources.find((s) => s.id === fact.sourceId && s.url === fact.url) : undefined;
		const stored = src ? (fact.field === 'title' ? src.title : src.excerpt ?? '') : '';
		if (!fact || !src || !stored.includes(fact.quote)) return;
		const id = `hist-${i + 1}`;
		sources.push({id, feed: src.id, url: src.url, title: src.title, publisher: src.publisher ?? src.id, kind: src.kind === 'structured' ? 'tracker' : 'news', tier: src.tier, publishedAt: src.publishedUtc ?? null, excerpt: stored});
		// a subject that may be a person (radar.ts subjectKnown) is named by its type and never allowlisted
		const name = incidentName(x);
		facts.push({id: `h${i + 1}`, text: `${name} (${x.dateUtc}): ${fact.text}`, sourceIds: [id], excerpts: [{sourceId: id, text: stored}], incidentId: x.id, quote: fact.quote, kind: 'radar-fact'});
		incidents.push({id: x.id, name, status: x.status, date: x.dateUtc, role: 'comparison', ...(subjectKnown(x) ? {} : {nameKnown: false})});
		cited.push(name);
		if (subjectKnown(x)) allowed.push(name);
	});
	// spec "public copy" 5.2: every earlier incident of the type counts, also one read from a public copy (no text); only
	// those with a stored fact (full files) are cited, and only vetted subjects are named
	const uncited = Math.max(0, same.length - cited.length);
	const n = same.length + 1;
	// incidents read from public copies cannot always be told apart (no name, and no shared article or figure): the
	// count is then an upper bound, and says so
	// the same when a counted incident was told apart from another only because their shared ref is ambiguous
	const upTo = same.some((x) => x.textMissing === true) || [inc, ...same].some((x) => sourceKeysOf(x).some((k) => refAmbiguous(k, ambiguous))) ? 'up to ' : '';
	const byName = allowed.length + (subjectKnown(inc) ? 1 : 0);
	const label = inc.type.replace(/-/g, ' ');
	const detail =
		n === 1
			? `In ${hist.files.length} daily radar runs from ${shortDate(hist.from)} to ${shortDate(hist.to)}, ${incidentName(inc)} is the only ${label} incident our radar logged.`
			: uncited
				? `In ${hist.files.length} daily radar runs from ${shortDate(hist.from)} to ${shortDate(hist.to)}, our radar logged ${upTo}${n} ${label} incidents (${byName} of them listed by name)${cited.length ? `: ${[incidentName(inc), ...cited.slice(0, 3)].join(', ')}${n > cited.length + 1 ? ' and others' : ''}` : ''}.`
				: `In ${hist.files.length} daily radar runs from ${shortDate(hist.from)} to ${shortDate(hist.to)}, our radar logged ${upTo}${n} ${label} incidents: ${[incidentName(inc), ...cited.slice(0, 3)].join(', ')}${n > 4 ? ' and others' : ''}.`;
	return {
		opp: {
			...base,
			strength: n >= 3 ? 'strong' : 'supporting',
			available: true,
			detail,
			method: `Read the radar's live daily files for ${hist.from} to ${hist.to} (${hist.files.length} files${hist.files.some((f) => f.public) ? `, ${hist.files.filter((f) => f.public).length} of them public copies with no source text` : ''}), took the union of their shortlisted incidents (top and also-seen) and counted those the radar typed "${inc.type}" (${n}). ${uncited ? `${cited.length} of them are cited by their own classification fact (facts h1..h${facts.length}); the other ${uncited} come from public copies, which keep the type, date and outlets but no text.` : `Each counted incident is cited by its own classification fact (facts h1..h${facts.length}).`} The radar shortlists about 11 incidents a day, so this counts what the radar surfaced, not every incident.`,
			sourceIds: sources.map((s) => s.id),
			factIds: facts.map((f) => f.id),
			numbers: {incidents: n, radarFiles: hist.files.length},
			why: n >= 3 ? `${hist.files.length} radar files in the window; ${n} ${label} incidents make a pattern.` : `${hist.files.length} radar files in the window, but only ${n} ${label} incident(s): not a pattern yet (3 or more), so it can only support another analysis.`,
		},
		sources,
		facts,
		entities: allowed,
		incidents,
	};
};

/** Sources disagree on the loss: list each figure with its source (a supporting comparison, never an average). */
export const figuresComparison = (inc: RadarIncident, sourceIdFor: (feed: string, url: string) => string | undefined, publisherOf: (id: string) => string): OppResult => {
	// supporting only: listing figures side by side is the same every day. An EXPLAINED disagreement (a source says why
	// the figures differ) is real analysis, but no rule can find that explanation; the writer adds it by hand, cited.
	const base: Opportunity = {id: 'figures', kind: 'comparison', basis: 'source', strength: 'supporting', template: true, available: false, title: 'Rekt Meter: what each source reports', detail: null, method: null, sourceIds: [], factIds: [], why: ''};
	// publisher -> its figures (at most 2), each with the source id and the words its excerpt uses
	const seen = new Map<string, Array<{id: string; quote: string; amount: number; tracker: boolean}>>();
	for (const l of citableLosses(inc).filter((x) => x.tier !== 'C')) {
		const id = sourceIdFor(l.by, l.url);
		if (!id) continue;
		const pub = publisherOf(id);
		const list = seen.get(pub) ?? [];
		if (list.length < 2 && !list.some((v) => v.amount === l.amountUsd)) list.push({id, quote: l.quote.replace(/^reported loss\s+/i, ''), amount: l.amountUsd, tracker: l.by === 'defillama-hacks' || l.by === 'slowmist-hacked'});
		seen.set(pub, list);
	}
	const all = [...seen.entries()];
	if (all.length < 2) return {opp: {...base, why: 'Fewer than two tier-A/B sources state a loss figure.'}, sources: [], facts: [], entities: [], incidents: []};
	// No verdict and no count of different figures here. "The sources agree" / "do not agree" was wrong three times over:
	// it spoke for a tier-C figure the sentence did not print, then for a fifth publisher it did not list, and it
	// contradicted the brief's own count. The sentence only says who states what. The one count of different figures is
	// the must-not-say rule's (brief.ts, lossFigureGroups over every reported loss, tier C included).
	const list = all.slice(0, 4);
	const more = all.length - list.length;
	const said = list.map(([pub, v]) => `${pub} ${v[0].tracker ? 'lists' : 'reports'} ${v.map((x) => x.quote).join(' and ')}`);
	const detail = `${said.join('; ')}${more > 0 ? `; ${more} more tier-A/B source${more === 1 ? ' states' : 's state'} a figure (all are in this brief's figures rule)` : ''}. We quote each figure with its source and never average them.`;
	return {
		opp: {...base, available: true, detail, method: 'Listed the loss figures each tier-A/B source states in its stored excerpt or title (the radar\'s reported losses), at most two per publisher and four publishers.', sourceIds: unique(list.flatMap(([, v]) => v.map((x) => x.id))), factIds: [], numbers: {sources: all.length}, why: `${all.length} tier-A/B sources state a figure.`},
		sources: [],
		facts: [],
		entities: [],
		incidents: [],
	};
};

/** A Solana fund-flow trace (api.mainnet-beta.solana.com, at most 4 requests a second) needs addresses a tier-A source published. */
export const fundFlowOpportunity = (inc: RadarIncident, dateSlug: string): OppResult => {
	const solana = inc.chains.some((c) => /^solana$/i.test(c.trim()));
	const tierA = inc.sources.filter((s) => s.tier === 'A');
	const base: Opportunity = {id: 'fund-flow', kind: 'fund-flow', basis: 'own-data', strength: 'strong', template: false, available: false, title: 'Fund flow on Solana (RPC trace)', detail: null, method: null, sourceIds: [], factIds: [], why: ''};
	if (!solana) return {opp: {...base, why: `Not a Solana incident (chains: ${inc.chains.join(', ') || 'none listed'}); the RPC trace covers Solana only.`}, sources: [], facts: [], entities: [], incidents: []};
	if (!tierA.length) return {opp: {...base, why: 'A Solana incident, but no tier-A source covers it, so no published addresses can be trusted.'}, sources: [], facts: [], entities: [], incidents: []};
	return {
		opp: {
			...base,
			why: `A Solana incident with tier-A coverage (${unique(tierA.map((s) => s.publisher ?? s.id)).join(', ')}), but the radar stores no addresses (it redacts them), so the trace waits for addresses that a tier-A source itself publishes.`,
			instructions: [
				`Open the tier-A source pages listed in this brief (allowed hosts only; never X or Telegram) and copy only addresses that the source itself labels as the exploiter's or as receiving the stolen funds.`,
				`Put them in data/private/daily/${dateSlug}/addresses.json (gitignored) as {"addresses": [{"address": "...", "label": "exploiter", "sourceUrl": "<the tier-A page>"}]}.`,
				'Trace with the Solana tooling in scripts/onchain (rpc.py paces api.mainnet-beta.solana.com, 4 requests a second at most): outgoing SOL and token transfers, at most 2 hops, aggregated per hop.',
				'Present only aggregates (hops, counts, totals per hop, programs reached), attributed as our own trace. Never show or say an address, and never name a holder.',
				'Add it to storyboard.analysis as {"kind": "fund-flow", "basis": "own-data", "method": "..."} and cite the tier-A source that published the addresses.',
			],
		},
		sources: [],
		facts: [],
		entities: [],
		incidents: [],
	};
};

// ---------------------------------------------------------------------------------------------------------------
// The crypto-news lane (owner, 2026-11-28). Three analyses from our own radar history; each number is one the brief
// stores, so the news gate (R7) can reproduce it.

/**
 * May the two history-based analyses below count as the "real analysis" a Short needs? The owner has not said yes yet
 * (owner question 2), so both stay "supporting" and a crypto-news story becomes a Short only when he picks it by hand.
 */
export const GENERAL_ANALYSIS_ACCEPTED = false;

const CATEGORY_WORDS: Record<string, string> = {regulation: 'regulation', enforcement: 'court or enforcement', launch: 'launch', company: 'company'};
const emptyOpp = (base: Opportunity, why: string): OppResult => ({opp: {...base, why}, sources: [], facts: [], entities: [], incidents: []});
const strength = (strong: boolean): Opportunity['strength'] => (strong && GENERAL_ANALYSIS_ACCEPTED ? 'strong' : 'supporting');
const pending = 'The owner has not yet accepted this as real analysis (owner question 2), so it only supports.';

/**
 * Other stories of the same category that share an actor or a jurisdiction, in the live radar files of the window.
 * It counts stories our radar logged from the outlets it reads: never cases, bills or "this week" totals, because a
 * story the radar could not merge counts twice. A possible duplicate (relatedIds) is not counted.
 */
export const generalPattern = (inc: RadarIncident, hist: RadarHistory, minFiles = 7): OppResult => {
	const g = inc.general;
	const label = CATEGORY_WORDS[g?.category ?? ''] ?? 'crypto news';
	const base: Opportunity = {id: 'general-pattern-30d', kind: 'pattern', basis: 'own-data', strength: 'supporting', template: false, available: false, title: `Pattern: ${label} stories about the same actor on our radar, ${shortDate(hist.from)} to ${shortDate(hist.to)}`, detail: null, method: null, sourceIds: [], factIds: [], why: ''};
	if (!g || !g.actors.length) return emptyOpp(base, 'The story has no known actor to look for in our radar history.');
	if (hist.generalFiles.length < minFiles) return emptyOpp(base, `The radar has ${hist.generalFiles.length} live daily file(s) with a crypto-news block from ${hist.from} to ${hist.to}; this comparison needs at least ${minFiles}.`);
	const mine = new Set(g.actors.map((a) => a.toLowerCase()));
	const skip = new Set([inc.id, ...g.relatedIds]);
	const same = [...hist.generalStories.values()].map((v) => v.story).filter((x) => !skip.has(x.id) && x.general?.category === g.category && (x.general?.actors ?? []).some((a) => mine.has(a.toLowerCase())) && !(x.general?.relatedIds ?? []).includes(inc.id));
	const sources: BriefSource[] = [];
	const facts: BriefFact[] = [];
	const incidents: BriefIncident[] = [];
	same.slice(0, 8).forEach((x, i) => {
		const fact = x.facts[0];
		const src = fact ? x.sources.find((s) => s.id === fact.sourceId) : undefined;
		const stored = src ? (fact.field === 'title' ? src.title : src.excerpt ?? '') : '';
		if (!fact || !src || !stored.includes(fact.quote)) return;
		const id = `hist-${i + 1}`;
		sources.push({id, feed: src.id, url: src.url, title: src.title, publisher: src.publisher ?? src.id, kind: 'news', tier: src.tier, publishedAt: src.publishedUtc ?? null, excerpt: stored, lane: 'general', ...(src.citeAs ? {citeAs: src.citeAs} : {})});
		facts.push({id: `h${i + 1}`, text: `${x.title} (${x.dateUtc}): ${src.publisher ?? src.id} reports "${fact.quote}"`, sourceIds: [id], excerpts: [{sourceId: id, text: stored}], incidentId: x.id, quote: fact.quote, kind: 'radar-fact'});
		incidents.push({id: x.id, name: incidentName(x), status: x.status, date: x.dateUtc, role: 'comparison', ...(subjectKnown(x) ? {} : {nameKnown: false}), lane: 'general', category: x.general?.category, stage: x.general?.stage});
	});
	// spec "public copy" 5.2: a story read from a public copy (vetted actors, no text) is counted, never cited
	const n = facts.length + 1 + same.filter((x) => x.textMissing === true).length;
	const who = g.actors[0];
	const strong = n >= 3;
	return {
		opp: {
			...base,
			strength: strength(strong),
			available: true,
			detail: `In ${hist.generalFiles.length} daily radar runs from ${shortDate(hist.from)} to ${shortDate(hist.to)}, our radar logged ${n} ${label} ${n === 1 ? 'story' : 'stories'} about ${who} from the outlets it reads.`,
			method: `Read the crypto-news block of the radar's live daily files for ${hist.from} to ${hist.to} (${hist.generalFiles.length} files), took the union of their stories by id and counted those of category "${g.category}" that share an actor with this one, leaving out possible duplicates (${n}, this one included). Each counted story is cited by its headline fact (facts h1..h${facts.length}). It counts stories the radar logged, not cases or bills.`,
			sourceIds: sources.map((x) => x.id),
			factIds: facts.map((f) => f.id),
			numbers: {stories: n, files: hist.generalFiles.length},
			why: `${n} ${label} stor${n === 1 ? 'y' : 'ies'} about ${who} in ${hist.generalFiles.length} radar files${strong ? ': a pattern' : ': not a pattern yet (3 or more)'}. ${GENERAL_ANALYSIS_ACCEPTED ? '' : pending}`.trim(),
		},
		sources,
		facts,
		entities: [],
		incidents,
	};
};

/** The story's own stages as our radar logged them on different days: "first logged as proposed; nine days later, passed". */
export const stageTimeline = (inc: RadarIncident, hist: RadarHistory): OppResult => {
	const base: Opportunity = {id: 'stage-timeline', kind: 'stat', basis: 'own-data', strength: 'supporting', template: false, available: false, title: 'Timeline: the stages our radar logged for this story', detail: null, method: null, sourceIds: [], factIds: [], why: ''};
	const seen = hist.generalStories.get(inc.id);
	const steps: Array<{date: string; stage: string}> = [];
	for (const st of [...(inc.general?.stageHistory ?? []).map((h) => ({date: h.radarDate, stage: h.stage})), ...(seen?.stages ?? [])].sort((a, b) => (a.date < b.date ? -1 : 1)))
		if (st.stage && steps[steps.length - 1]?.stage !== st.stage && !steps.some((x) => x.date === st.date)) steps.push(st);
	if (steps.length < 2) return emptyOpp(base, 'Our radar has logged one stage for this story so far: nothing to compare.');
	const [first, last] = [steps[0], steps[steps.length - 1]];
	const days = daysBetween(first.date, last.date);
	return {
		opp: {
			...base,
			strength: strength(true),
			available: true,
			detail: `Our radar first logged this as ${first.stage} on ${shortDate(first.date)}; ${days} days later it logs it as ${last.stage}.`,
			method: `Read the stage our radar's live daily files gave this story (brief.json, radar files ${first.date} to ${last.date}): ${steps.length} different stages, ${days} days apart.`,
			sourceIds: [],
			factIds: [],
			numbers: {stages: steps.length, daysBetween: days},
			why: `The radar logged ${steps.length} different stages on different days. ${GENERAL_ANALYSIS_ACCEPTED ? '' : pending}`.trim(),
		},
		sources: [],
		facts: [],
		entities: [],
		incidents: [],
	};
};

/** How many outlets the radar read on the story, and how many of them vote for its status. The same every day: a template. */
export const outletCount = (inc: RadarIncident, sourceIdFor: (feed: string, url: string) => string | undefined): OppResult => {
	const base: Opportunity = {id: 'outlet-count', kind: 'stat', basis: 'own-data', strength: 'supporting', template: true, available: false, title: 'Who reports it: the outlets our radar read', detail: null, method: null, sourceIds: [], factIds: [], why: ''};
	const outlets = unique(inc.sources.map((s) => s.publisher ?? s.id));
	if (!outlets.length) return emptyOpp(base, 'The story has no stored source.');
	const voting = unique(inc.sources.filter((s) => s.votes === true).map((s) => s.publisher ?? s.id));
	const tierC = unique(inc.sources.filter((s) => s.tier === 'C').map((s) => s.publisher ?? s.id));
	return {
		opp: {
			...base,
			available: true,
			detail: `Our radar read ${outlets.length} outlet${outlets.length === 1 ? '' : 's'} on this story (${outlets.slice(0, 4).join(', ')}); ${voting.length} of them count${voting.length === 1 ? 's' : ''} toward its status.`,
			method: `Counted the outlets among this story's sources in brief.json (${outlets.length}), those the radar lets vote (${voting.length}) and the aggregators among them (${tierC.length}).`,
			sourceIds: unique(inc.sources.map((s) => sourceIdFor(s.id, s.url)).filter((x): x is string => !!x)),
			factIds: [],
			numbers: {outlets: outlets.length, voting: voting.length, aggregators: tierC.length},
			why: 'The same count for every story: it can only support another analysis, and it is never the only analysis in a Short.',
		},
		sources: [],
		facts: [],
		entities: [],
		incidents: [],
	};
};
