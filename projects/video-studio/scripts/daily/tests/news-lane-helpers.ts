/** Fictional crypto-news stories (the radar's lane "general") for the daily and weekly tests: example domains only. */
import {DATE} from './helpers.ts';

export type J = Record<string, any>;
export const src = (id: string, publisher: string, title: string, excerpt: string, over: J = {}): J => ({id, url: `https://${id}.example.com/${title.toLowerCase().replace(/[^a-z]+/g, '-')}`, title, excerpt, publishedUtc: `${DATE}T08:00:00Z`, tier: 'B', publisher, kind: 'news', lane: 'general', category: 'regulation', stage: 'proposed', votes: true, citeAs: `${publisher} article, ${DATE}`, ...over});
export const story = (over: J = {}): J => {
	const sources = over.sources ?? [
		src('examplewire', 'Example Wire', 'Northland ministry proposes licensing bill for exchanges', "Northland's finance ministry proposed a licensing bill for crypto exchanges; the draft would require exchanges that serve retail customers to hold a licence."),
		src('exampleledger', 'Example Ledger', 'Northland drafts exchange licensing rules', 'The draft bill would require every crypto exchange in Northland to apply for a licence, the ministry said in a statement.'),
	];
	const base: J = {
		id: 'g-2026-11-23-northland-regulation',
		lane: 'general',
		category: 'regulation',
		categoryLabel: 'regulation and policy',
		stage: 'proposed',
		stageLabel: 'proposed (not passed)',
		stageClass: 'provisional',
		stageNote: null,
		stageHistory: [],
		title: 'Northland: rule or law change, proposed (not passed)',
		headline: {text: sources[0].title, sourceId: sources[0].id, publisher: sources[0].publisher, generated: false},
		actors: ['Northland'],
		actorsKnown: true,
		personRisk: false,
		jurisdictions: ['Northland'],
		docRef: null,
		dateUtc: '2026-11-23',
		timing: {stated: false},
		status: 'confirmed',
		statusReason: 'confirmed: 2 outlet groups that do not credit each other: examplewire, exampleledger',
		sources,
		facts: sources.map((s: J) => ({text: `${s.publisher} reports:`, sourceId: s.id, url: s.url, quote: s.title, field: 'title'})),
		figures: [],
		notes: ["No source text dates the act inside the fresh window: do not say 'this week' or 'today'."],
		relatedIncidentIds: [],
		relatedIds: [],
		followUp: false,
		firstRadarDate: DATE,
		reach: {value: 0.7, reason: 'user cue: retail customers; jurisdiction Northland'},
		score: {total: 80, factors: {recency: {value: 1, weight: 20, points: 20, reason: 'fixture'}, novelty: {value: 1, weight: 10, points: 10, reason: 'fixture'}}},
		shortReady: {ready: true, missing: []},
		...over,
	};
	// spec "public copy" section 3: the radar VETTED the made-up actors (a test about an unvetted actor says
	// actorsVetted: false); the canonical spellings are the actors themselves
	return {actorsVetted: true, actorsCanonical: base.actors, ...base, ...('actorsCanonical' in over ? {} : {actorsCanonical: base.actors})};
};
export const generalBlock = (stories: J[], over: J = {}): J => ({schema: 'zoora-security/radar-general@1', lane: 'general', counts: {}, stories, singles: [], held: [], corrections: [], ...over});
