/**
 * brief.json for one daily episode: the facts the writer may use, each with its source id and the stored excerpt that
 * contains it, plus the status, the evergreen topic, the analysis opportunities and a must-not-say list. Pure.
 *
 * It follows the news gate's curated-brief shape (scripts/news/lib/brief.ts normalizeBrief): unique source ids (a
 * feed with two articles becomes coindesk, coindesk-2), facts {id, text, sourceIds, excerpts[{sourceId, text}],
 * incidentId}, incidents {id, name, status, date} and entities. A fact is kept only when its quote is literally in
 * the stored title or excerpt of its own article.
 */
import type {ChannelConfig} from './channel.ts';
import type {OppResult} from './opportunities.ts';
import type {BriefFact, BriefIncident, BriefSource, CandidateSummary, DailyBrief, MustNotSay, Opportunity, RadarFile, RadarIncident, RadarSource, Selection, SourceKind} from './types.ts';
import {isAiStory, isGeneralStory} from './types.ts';
import type {BriefFigure} from './types.ts';
import {slugNamesPerson, urlOrigin} from './persons.ts';
import {citableLosses, incidentName, incidentTitle, sourceKeysOf, subjectKnown, subjectOf, TYPE_WORDS} from './radar.ts';
import {publicFormOf, SUBJECT_BASIS} from './public-brief.ts';
import {DAILY_BRIEF_SCHEMA} from './types.ts';
import {clip, lossFigureGroups, unique, usdExact} from './util.ts';

export const EXCERPT_MAX = 280;

export const ACCURACY_RULES = [
	'Every fact traces to a stored source excerpt that contains it.',
	'Loss amounts are "reported by X" and never averaged.',
	'Unconfirmed incidents are labelled "developing".',
	'No suspect or individual names, except officials named in law-enforcement or regulator releases.',
	'No exploit how-tos: mechanisms at concept level, with no code, function names or step lists.',
	'No price or investment talk.',
	"Don't redraw or speculate about others' material; attribute every fact.",
	'X/Twitter and Telegram were not read: never reconstruct or quote their content.',
];

const STATE_ACTOR = /\b(north korea(?:n)?|dprk|lazarus|tradertraitor|bluenoroff|apt ?38|kimsuky|andariel|famous chollima|contagious interview|state[- ]sponsored|nation[- ]state)\b/i;
const LEGAL = /\b(indict\w*|charg\w+|lawsuit|sued|plaintiff\w*|prosecutor\w*|forfeit\w*|seiz\w+|arrest\w*|court|freez\w+ order|allege\w*)\b/i;

const PRIMARY_KINDS = ['regulator', 'court', 'law-enforcement', 'project'];

export const kindOf = (s: RadarSource): SourceKind => {
	// a primary host the owner approved names its own kind in sources.json (none is approved yet)
	if (s.briefKind && PRIMARY_KINDS.includes(s.briefKind)) return s.briefKind as SourceKind;
	if (s.kind === 'structured' || s.listedReport) return 'tracker';
	if (s.kind === 'postmortem') return 'post-mortem';
	if (s.id === 'slowmist-hacked' || s.id === 'defillama-hacks') return 'tracker';
	if (s.kind === 'blog' || (s.tier === 'A' && /-blog$/.test(s.id))) return 'security-firm';
	return 'news';
};

export type SourceIndex = {
	sources: BriefSource[];
	idFor: (feed: string, url: string) => string | undefined;
	byId: Map<string, BriefSource>;
};

/** One brief source per article; ids are the feed id with -2, -3... for more articles from the same feed. */
export const indexSources = (inc: RadarIncident): SourceIndex => {
	const ids = new Map<string, string>();
	const used = new Set<string>();
	const sources: BriefSource[] = [];
	for (const s of inc.sources) {
		// a source read from a public copy has no link: its ref tells two articles of one feed apart
		const key = `${s.id} ${s.url || s.ref || ''}`;
		if (ids.has(key)) continue;
		let id = s.id;
		for (let n = 2; used.has(id); n++) id = `${s.id}-${n}`;
		used.add(id);
		ids.set(key, id);
		const excerpt = typeof s.excerpt === 'string' && s.excerpt.trim() ? clip(s.excerpt.trim(), EXCERPT_MAX) : undefined;
		// the sentence that qualifies the mechanism ("remains under investigation") is stored on its own by the radar,
		// because it often lies past the first 280 characters: it goes in as a second excerpt, so the writer sees it and
		// the news gate's hedge rules (R6) read it
		const qualifier = typeof s.qualifier === 'string' && s.qualifier.trim() ? clip(s.qualifier.trim(), EXCERPT_MAX) : undefined;
		const extra = qualifier && !(excerpt ?? '').includes(qualifier) ? [qualifier] : [];
		sources.push({
			id,
			feed: s.id,
			// a link whose path spells a person's name (one the radar missed) keeps only the outlet's address
			url: slugNamesPerson(s.url) ? urlOrigin(s.url) : s.url,
			title: clip(String(s.title ?? '').trim(), EXCERPT_MAX),
			publisher: s.publisher?.trim() || s.id,
			kind: kindOf(s),
			tier: s.tier === 'A' || s.tier === 'B' || s.tier === 'C' ? s.tier : 'C',
			publishedAt: s.publishedUtc ?? null,
			eventDate: s.eventDate ?? null,
			...(excerpt ? {excerpt} : {}),
			...(extra.length ? {excerpts: extra} : {}),
			...(s.hedge ? {hedge: s.hedge} : {}),
			...(s.tracker ? {tracker: true} : {}),
			...(s.unverified ? {unverified: true} : {}),
			...(s.listedReport ? {listedReport: true} : {}),
			...(s.redacted?.names ? {redactedNames: s.redacted.names} : {}),
			...(s.referenceUrl ? {note: `${s.referenceNote ?? 'Cited by the source; not fetched.'} (${s.referenceUrl})`} : {}),
			...(s.lane === 'general' ? {lane: 'general', votes: s.votes === true} : {}),
			...(s.ref ? {ref: s.ref} : {}),
			// spec "public copy" 6.3: how every source (every lane) is listed in storyboard.sources and the description,
			// from sources.json only: "<publisher> article, <date>" and the source's registered address
			...(publicFormOf({feed: s.id, tracker: s.tracker || s.kind === 'structured', listedReport: s.listedReport, publishedAt: s.publishedUtc ?? null, eventDate: s.eventDate ?? null}) ?? {}),
		});
	}
	const byId = new Map(sources.map((s) => [s.id, s]));
	return {sources, idFor: (feed, url) => ids.get(`${feed} ${url}`), byId};
};

/** Radar facts whose quote is in the stored text of their own article, then every stored excerpt as a fact. */
export const buildFacts = (inc: RadarIncident, idx: SourceIndex): {facts: BriefFact[]; dropped: string[]} => {
	const facts: BriefFact[] = [];
	const dropped: string[] = [];
	let n = 0;
	for (const f of inc.facts) {
		const sid = idx.idFor(f.sourceId, f.url);
		const src = sid ? idx.byId.get(sid) : undefined;
		// the stored text the quote must be in: the title, the excerpt, or the mechanism's qualifying sentence
		const stored = !src ? '' : f.field === 'title' ? src.title : f.field === 'qualifier' ? ((src.excerpts ?? []).find((q) => q.includes(f.quote)) ?? '') : src.excerpt ?? '';
		if (!src || !stored || !stored.includes(f.quote)) {
			dropped.push(`"${clip(f.text, 80)}" (${f.sourceId}): its quote is not in the stored ${f.field}`);
			continue;
		}
		const text = /:\s*$/.test(f.text) ? `${f.text.trim()} "${f.quote}"` : f.text.trim();
		facts.push({id: `f${++n}`, text, sourceIds: [src.id], excerpts: [{sourceId: src.id, text: stored}], incidentId: inc.id, quote: f.quote, kind: 'radar-fact'});
	}
	idx.sources.forEach((s, i) => {
		// a listing is another outlet's text the radar never read: a lead, never a fact the script may use
		if (s.listedReport) return;
		if (s.excerpt) facts.push({id: `e${i + 1}`, text: s.excerpt, sourceIds: [s.id], excerpts: [{sourceId: s.id, text: s.excerpt}], incidentId: inc.id, quote: s.excerpt, kind: 'excerpt'});
		// the mechanism's qualifying sentence (see indexSources)
		(s.excerpts ?? []).forEach((q, k) => facts.push({id: `q${i + 1}${k ? `-${k + 1}` : ''}`, text: q, sourceIds: [s.id], excerpts: [{sourceId: s.id, text: q}], incidentId: inc.id, quote: q, kind: 'excerpt'}));
	});
	return {facts, dropped};
};

const RADAR_FIGURES_NOTE = /^Sources state different figures(?: \(\d+ distinct\))?\./;

/** The radar's notes, with its count of different figures replaced by the brief's own count (one function, so the packet never contradicts itself). */
export const radarNotes = (inc: RadarIncident): string[] => {
	const notes = (inc.notes ?? []).filter((n) => !RADAR_FIGURES_NOTE.test(n));
	const groups = lossFigureGroups(citableLosses(inc)).length;
	if (groups > 1) notes.push(`Sources state different figures (${groups} distinct). Quote each with its source; never average.`);
	return notes;
};

export const mustNotSayFor = (inc: RadarIncident, idx: SourceIndex, developing: boolean, groupWords: RegExp = STATE_ACTOR): MustNotSay[] => {
	const out: MustNotSay[] = [];
	const redacted = idx.sources.reduce((a, s) => a + (s.redactedNames ?? 0), 0);
	const named = idx.sources.some((s) => /\[named person\]/.test(`${s.title} ${s.excerpt ?? ''}`));
	out.push({
		rule: 'names',
		text: `No individual's name, handle, likeness or hint (suspects, victims, founders, investigators).${redacted || named ? ` The radar redacted ${redacted || 'some'} name(s) as "[named person]"; never fill them in or describe who they are.` : ''} An organisation, protocol or agency is named only when it is an exact entry of scripts/news/allowlist.json (the public check refuses every other name, an organisation-shaped one included); an official only when a cited law-enforcement or regulator release names them.${subjectKnown(inc) ? '' : ` This incident's subject is WITHHELD: it is not on the reviewed allowlist, so never name it (not in narration, titles, labels or thumbnails); use its type only, as in: the protocol, this ${TYPE_WORDS[inc.type] ?? 'incident'}.`}`,
	});
	// one figure only when the quotes differ by their own stated rounding ($10,393,057 and $10.39 million): util.ts figureGroups
	const figures = lossFigureGroups(citableLosses(inc));
	if (figures.length > 1) {
		// every figure, each with its source
		const list = citableLosses(inc)
			.map((l) => {
				const sid = idx.idFor(l.by, l.url);
				return `${(sid && idx.byId.get(sid)?.publisher) || l.by} ${l.quote}`;
			})
			.filter((v, i, a) => a.indexOf(v) === i);
		out.push({rule: 'figures', text: `Sources state ${figures.length} different loss figures (${list.join('; ')}). Say each with its source; never average, merge or pick a "real" one.`});
	} else out.push({rule: 'figures', text: 'Every loss figure is "reported by" or "according to" its source, word for word or with an honest "about".'});
	for (const s of idx.sources.filter((x) => x.hedge))
		// a source carried from a public copy has no words: its hedge is a flag, never a quote
		out.push({rule: 'hedge', text: (s as {textMissing?: boolean}).textMissing || !String(s.title ?? '').trim() ? `${s.publisher} reported it as unconfirmed (its words are not stored): repeat it only attributed and as unconfirmed, or leave it out. Never state it as fact.` : `${s.publisher} hedges ("${s.hedge}") in "${clip(s.title, 90)}": repeat it only attributed and with the hedge, or leave it out. Never state it as fact.`});
	// a mechanism no source states as fact: the radar read the full text (not just the 280-character excerpt)
	if (inc.mechanismStatus === 'suspected' || inc.mechanismStatus === 'unknown') {
		const note = inc.mechanismNote;
		const sid = note ? idx.idFor(note.sourceId, note.url) : undefined;
		const who = (sid && idx.byId.get(sid)?.publisher) || note?.publisher || 'the sources';
		out.push({
			rule: 'hedge',
			text: `The mechanism is ${inc.mechanismStatus === 'suspected' ? 'only suspected' : 'not stated by any source'} (${who}${sid ? `, source ${sid}` : ''}). Never state it as fact, and never put it in a title, label or thumbnail. Say only what that source says, attributed and with its hedge, and label the mechanism developing.`,
		});
	}
	if (inc.userSide)
		out.push({rule: 'user-side', text: `The sources describe a user-side incident (a user's or trader's own key, device, API key or unofficial software), not a breach of ${incidentName(inc)}'s own systems. Never say ${incidentName(inc)} was hacked or breached; say whose keys or devices were affected, attributed.`});
	const unverified = idx.sources.filter((x) => x.unverified);
	if (unverified.length)
		out.push({rule: 'unverified', text: `${unique(unverified.map((x) => x.publisher)).join(', ')} cite${unverified.length === 1 ? 's' : ''} only a post on X that nobody here could read: never carry a claim on that entry alone.`});
	const allText = idx.sources.map((s) => `${s.title} ${s.excerpt ?? ''}`).join(' ');
	if (groupWords.test(allText))
		out.push({rule: 'attribution', text: 'A source links this to a state or threat group. Name the group only as "according to <source>" in the same sentence, never in a title, thumbnail or on its own. Do not add attributions the sources do not make.'});
	if (LEGAL.test(allText) || (inc.notes ?? []).some((n) => /legal matter/i.test(n)))
		out.push({rule: 'legal', text: 'Court, prosecution and freezing items are filings and allegations, not findings: "prosecutors say", "the filing says". Never "guilty", "stole" or "criminal" as our words.'});
	out.push({rule: 'how-to', text: 'No code, addresses, transaction hashes, function or contract names, payloads or step-by-step attack sequences, on screen or spoken. One or two concept-level sentences for the mechanism. Defensive checklists are fine.'});
	if (isAiStory(inc))
		out.push({
			rule: 'ai-how-to',
			text: 'AI story: never quote or paraphrase a prompt, an injected instruction, a jailbreak text, a malicious skill or plugin, a model file or a tool call, and never say which wording or setting got past a safeguard. Say what kind of attack it was and what it reached ("hidden instructions on a web page made the coding agent read secrets"), attributed to the vendor, researcher or outlet. Product names (Claude, Copilot, Gemini, ChatGPT...) are fine; researchers are described by role, never named.',
		});
	const listed = unique(idx.sources.filter((s) => s.listedReport).map((s) => s.publisher));
	if (listed.length)
		out.push({rule: 'listed-report', text: `${listed.join(', ')} only lists other outlets' reports (discovery only): its title and excerpt are the original outlet's words, not checked here. Never cite the listing, even next to another source; a claim, a figure, a name or a quote needs a tier-A or tier-B source in this brief that states it.`});
	out.push({rule: 'price', text: 'No prices, token moves, market talk, "buy/sell/hold", returns or income claims. "Price oracle" as a mechanism name is fine.'});
	out.push({rule: 'speculation', text: 'No "probably", "likely", "rumoured", "insiders say", "must have been", or question headlines about causes. Only what the sources confirm.'});
	out.push({rule: 'others-material', text: "No screenshots, redrawn charts, logos or images of other people's posts or dashboards. Describe the finding and attribute it."});
	const unreachable = idx.sources.filter((s) => s.note);
	if (unreachable.length) out.push({rule: 'unreachable', text: 'Some sources cite posts on X or Telegram. Those were not read: never quote, paraphrase or reconstruct them.'});
	const tierC = unique(idx.sources.filter((s) => s.tier === 'C').map((s) => s.publisher));
	if (tierC.length) out.push({rule: 'tier-c', text: `Aggregators (${tierC.join(', ')}) are never the only source of a figure, a name, a quote or the wording, even when co-cited: the tier-A or tier-B source you cite must state it.`});
	if (isGeneralStory(inc) && inc.general) out.push(...generalMustNotSay(inc, idx));
	if (developing) out.push({rule: 'developing', text: 'Developing story: say "This is a developing story." before the first claim, put DEVELOPING in the first scene\'s title, the video title, the Short title and the thumbnails, and set news.developing.'});
	return out;
};

const figureWords = (f: {qualifier?: string | null; bound?: string | null; role: string}): string => [f.qualifier, f.bound].filter(Boolean).join(', ');

/** The figures of a crypto-news story with the brief's source ids (tier C never carries one). */
export const figuresFor = (inc: RadarIncident, idx: SourceIndex): BriefFigure[] =>
	(inc.general?.figures ?? [])
		.filter((f) => f.tier !== 'C')
		.map((f) => {
			const src = inc.sources.find((s) => s.id === f.by && (f.urlRef ? s.urlRef === f.urlRef : s.url === f.url)) ?? inc.sources.find((s) => s.id === f.by);
			const sid = (src && idx.idFor(src.id, src.url)) ?? f.by;
			return {incidentId: inc.id, sourceId: sid, publisher: idx.byId.get(sid)?.publisher ?? f.by, role: f.role === 'other' ? 'figure' : f.role, amount: f.amount, currency: f.currency ?? 'USD', ...(f.qualifier ? {qualifier: f.qualifier} : {}), ...(f.bound ? {bound: f.bound} : {}), quote: f.quote, tier: f.tier ?? 'B'};
		});

/** The must-not-say entries of a crypto-news story (on top of the entries every story gets). */
const generalMustNotSay = (inc: RadarIncident, idx: SourceIndex): MustNotSay[] => {
	const g = inc.general!;
	const out: MustNotSay[] = [];
	out.push({rule: 'stage', text: `This story is at the stage "${g.stageLabel}". Never say it more finally than that: a proposal is not a law, a charge or a lawsuit is not a ruling, an announcement is not a launch. A final word ("passed", "fined", "launched") needs the same word in the cited text${g.stageClass === 'provisional' ? ', and every line about the actor keeps a provisional word ("proposed", "would", "alleges", "plans to")' : ''}.${g.stageNote ? ` ${g.stageNote}` : ''}`});
	const allText = idx.sources.map((s) => `${s.title} ${s.excerpt ?? ''}`).join(' ');
	if (g.category === 'enforcement' || LEGAL.test(allText)) {
		const outcome = g.outcome === 'for' ? ' The case ended in the party\'s favour: never state the conduct as fact; say what was alleged and how it ended.' : g.outcome === 'settled' ? ' A settlement is not a finding: say what was agreed, never that the party did it.' : '';
		out.push({rule: 'legal-status', text: `Charges, complaints and lawsuits are allegations. Keep the verb and its owner in the same sentence: "the SEC alleges", "prosecutors charged", "the lawsuit claims", "the company denies". Never guilty, fraud, fraudster, criminal, stole, defrauded, illegal or violated as our words unless a cited source reports a decision against that same party, and then only as that source words it.${outcome}`});
		out.push({rule: 'identification', text: 'Legal story: people are told by role only ("a former executive", "a federal judge") and are never identified by a combination of details (age, town, employer and role).'});
	}
	for (const f of figuresFor(inc, idx))
		out.push({rule: 'figures-role', text: `Money here is a ${f.role}, reported by ${f.publisher} ("${f.quote}")${figureWords(f) ? `, and the source gives it as ${figureWords(f)}: keep those words` : ''}. Never call it a loss, never add figures together, and say whose figure it is, word for word or with an honest "about".`});
	out.push({rule: 'market', text: 'No market reaction, no token, coin or share moves, no ETF or fund flows, no valuation, revenue, TVL, trading volume or market share, no sale, listing or airdrop dates, no "early buyers", no token going live. Say what was decided, filed, launched or announced, and who it affects as the source says it. Never tell viewers what the law requires of them.'});
	out.push({rule: 'public-figures', text: 'Officials, judges, lawmakers and executives by role only ("the agency\'s chair", "a federal judge", "the company\'s chief executive"). Nobody is named: the officials list is empty.'});
	if (inc.sources.some((s) => s.promoWording)) out.push({rule: 'promotion', text: 'The sources use token-sale or yield wording. Describe the rule or the product in neutral terms; never a rate, a reward or a way to take part.'});
	if (g.category === 'launch' || g.category === 'company') out.push({rule: 'own-claim', text: 'The company\'s own claim: say "<company> says"; never repeat performance, safety, audit, backing or first, fastest or largest claims as fact, and only in the word the cited text uses.'});
	if (!g.timingStated) out.push({rule: 'time', text: 'No source text dates the act inside the radar\'s window: do not say "this week", "today", a weekday or "new". The radar dates the reports, not the act.'});
	if (g.relatedIds.length) out.push({rule: 'related', text: `The radar lists ${g.relatedIds.length} other report(s) that may be the same act (${g.relatedIds.join(', ')}). They do not confirm each other and are not separate stories: never count them, and never say "several countries" or "another bill" on their strength.`});
	if (g.relatedIncidentIds.length) out.push({rule: 'related', text: `This story is about a security incident the radar also lists (${g.relatedIncidentIds.join(', ')}): a correction pinned on that incident applies here too.`});
	if (idx.sources.some((s) => s.lane === 'general')) out.push({rule: 'source-form', text: 'In storyboard.sources every crypto-news source is listed as "<Publisher> article, <date>" (the citeAs in brief.json), never with its headline: court and policy headlines name people, and that list is published.'});
	return out;
};

/** The source and sentence behind a suspected or unknown mechanism, with the brief's source id. */
const mechanismNote = (inc: RadarIncident, idx: SourceIndex): {sourceId: string; publisher: string; text: string} | null => {
	const n = inc.mechanismNote;
	if (!n || (inc.mechanismStatus !== 'suspected' && inc.mechanismStatus !== 'unknown')) return null;
	const sid = idx.idFor(n.sourceId, n.url);
	const src = sid ? idx.byId.get(sid) : undefined;
	return src ? {sourceId: src.id, publisher: src.publisher, text: clip(String(n.text ?? ''), EXCERPT_MAX)} : null;
};

/**
 * An incident as the brief (and the news gate) knows it. A crypto-news story is named by its first known actor, with
 * the others as aliases, and carries its category, stage and outcome for the gate's lane rules.
 */
export const briefIncidentOf = (inc: RadarIncident, role: BriefIncident['role']): BriefIncident => {
	const g = inc.general;
	const known = subjectKnown(inc);
	if (!g) return {id: inc.id, name: incidentName(inc), status: inc.status, date: inc.dateUtc, role, ...(known ? {} : {nameKnown: false})};
	const related = [...new Set([...g.relatedIds, ...g.relatedIncidentIds])];
	return {
		id: inc.id,
		name: known ? g.actors[0] : incidentName(inc),
		status: inc.status,
		date: inc.dateUtc,
		role,
		...(known ? (g.actors.length > 1 ? {aliases: g.actors.slice(1)} : {}) : {nameKnown: false}),
		lane: 'general',
		category: g.category,
		stage: g.stage,
		stageLabel: g.stageLabel,
		stageClass: g.stageClass,
		...(g.outcome ? {outcome: g.outcome} : {}),
		...(known ? {actors: g.actors} : {}),
		...((g.category === 'launch' || g.category === 'company') && /announced by the company|own claim/i.test(`${inc.statusReason ?? ''} ${(inc.notes ?? []).join(' ')}`) ? {ownClaim: true} : {}),
		...(related.length ? {relatedIds: related} : {}),
	};
};

export type BriefInput = {
	inc: RadarIncident;
	date: string;
	dateSlug: string;
	now: string;
	channel: ChannelConfig;
	radar: {file: RadarFile; path: string; sha256: string; publicPath?: string | null};
	selection: Selection;
	opportunities: OppResult[];
	history: DailyBrief['history'];
	otherProtocols: string[];
	groupWords?: RegExp;
	format?: 'daily-short' | 'what-we-know';
};

export const buildBrief = (b: BriefInput): DailyBrief => {
	const {inc} = b;
	const idx = indexSources(inc);
	const {facts, dropped} = buildFacts(inc, idx);
	const developing = inc.status !== 'confirmed';
	const sources: BriefSource[] = [...idx.sources];
	// a subject that may be a person (subjectKnown false) is named by its type, and never allowlisted (nameKnown false)
	const g = inc.general;
	const incidents: BriefIncident[] = [briefIncidentOf(inc, 'primary')];
	const entities = new Set<string>(b.otherProtocols.filter((p) => p && p !== inc.protocol && p !== 'Unknown subject' && !(g?.actors ?? []).includes(p)));
	const opps: Opportunity[] = [];
	for (const r of b.opportunities) {
		// an analysis' sources (the 30-day tracker list, earlier radar days) get the same public form (spec 6.3)
		for (const s of r.sources) if (!sources.some((x) => x.id === s.id)) sources.push({...s, ...(publicFormOf(s) ?? {})});
		for (const f of r.facts) if (!facts.some((x) => x.id === f.id)) facts.push(f);
		for (const i of r.incidents) if (!incidents.some((x) => x.id === i.id)) incidents.push(i);
		for (const e of r.entities) if (e !== inc.protocol) entities.add(e);
		opps.push(r.opp);
	}
	const topic = inc.evergreenTopic;
	const ev = topic ? b.channel.evergreen[topic] : undefined;
	const primary = b.selection.primary as CandidateSummary;
	const notes = radarNotes(inc);
	if (dropped.length) notes.push(`Dropped ${dropped.length} radar fact(s) whose quote is not in the stored text: ${dropped.join('; ')}.`);
	if (b.selection.picked && !primary.eligible) notes.push(`Picked by hand although: ${primary.reasons.join('; ')}.`);
	return {
		version: 1,
		schema: DAILY_BRIEF_SCHEMA,
		channel: 'zoora-security',
		slug: b.dateSlug,
		date: b.date,
		generatedAt: b.now,
		status: developing ? 'developing' : 'confirmed',
		format: b.format ?? (developing ? 'what-we-know' : 'daily-short'),
		incident: {
			id: inc.id,
			title: incidentTitle(inc),
			// the matching key for coverage and corrections (radar ids and names); shown only through incidentName. A vetted
			// subject is its canonical spelling (spec section 3), and only that string ever reaches the public brief
			protocol: subjectKnown(inc) ? subjectOf(inc) : incidentName(inc),
			subject: subjectKnown(inc) ? subjectOf(inc) : null,
			// D6: the only basis is the radar's structured organisation record (subjectKnown requires it); publicBrief checks the string
			...(subjectKnown(inc) ? {subjectBasis: SUBJECT_BASIS} : {}),
			// every lane: what a later day matches the episode by (name-free refs; spec 5.2)
			sourceKeys: sourceKeysOf(inc),
			type: inc.type,
			dateUtc: inc.dateUtc,
			chains: inc.chains,
			status: inc.status,
			statusReason: inc.statusReason ?? null,
			typeReason: inc.typeReason ?? null,
			mechanismKnown: inc.mechanismStatus ? inc.mechanismStatus === 'stated' : inc.mechanismKnown === true,
			mechanismStatus: inc.mechanismStatus ?? (inc.mechanismKnown === true ? 'stated' : 'unknown'),
			mechanismNote: mechanismNote(inc, idx),
			userSide: inc.userSide === true,
			dateNote: inc.dateNote ?? null,
			score: inc.score.total,
			scoreReasons: Object.fromEntries(Object.entries(inc.score.factors ?? {}).map(([k, v]) => [k, v.reason])),
			shortReady: inc.shortReady,
			postMortemUrl: inc.postMortemUrl ?? null,
			notes: radarNotes(inc),
			lane: inc.lane ?? 'crypto',
			...(g
				? {
						general: {category: g.category, categoryLabel: g.categoryLabel, stage: g.stage, stageLabel: g.stageLabel, stageClass: g.stageClass, stageNote: g.stageNote, outcome: g.outcome, actors: g.actors, reach: g.reach?.reason ?? null, timingStated: g.timingStated, relatedIncidentIds: g.relatedIncidentIds, relatedIds: g.relatedIds},
						docRef: g.docRef,
					}
				: {}),
		},
		evergreenTopic: topic,
		evergreen: topic ? {topic, title: ev?.title ?? topic, url: ev?.url ?? null, status: ev?.status ?? 'not in channel.json'} : null,
		incidents,
		sources,
		facts,
		reportedLosses: citableLosses(inc).map((l) => {
			const sid = idx.idFor(l.by, l.url) ?? l.by;
			return {sourceId: sid, publisher: idx.byId.get(sid)?.publisher ?? l.by, amountUsd: l.amountUsd, quote: l.quote, tier: l.tier};
		}),
		...(g ? {figures: figuresFor(inc, idx)} : {}),
		entities: [...entities].sort().map((name) => ({name, kind: 'protocol' as const})),
		analysisOpportunities: opps,
		mustNotSay: mustNotSayFor(inc, idx, developing, b.groupWords),
		alternates: b.selection.alternates,
		selection: {policy: b.selection.policy, primary, considered: b.selection.considered, ...(b.selection.picked ? {picked: b.selection.picked} : {})},
		radar: {path: b.radar.path, sha256: b.radar.sha256, runDate: b.radar.file.runDate, generatedUtc: b.radar.file.generatedUtc, mode: b.radar.file.mode, ...(b.radar.publicPath ? {publicPath: b.radar.publicPath} : {})},
		history: b.history,
		rules: ACCURACY_RULES,
		notes,
	};
};

/** "$6,360,000,000 (DefiLlama)" lines for reports. */
export const lossLines = (brief: DailyBrief): string[] => brief.reportedLosses.map((l) => `${usdExact(l.amountUsd)} reported by ${l.publisher} ("${l.quote}", tier ${l.tier})`);
