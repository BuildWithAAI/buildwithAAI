/** The figures comparison lists who states what and gives no verdict and no count of different figures (made-up sources). */
import {strict as assert} from 'node:assert';
import {describe, it} from 'node:test';
import {figuresComparison} from '../lib/opportunities.ts';
import {radarNotes} from '../lib/brief.ts';
import type {RadarIncident} from '../lib/types.ts';

const incident = (): RadarIncident => ({id: 'x', reportedLosses: [
	{amountUsd: 2_000_000, by: 'tracker-one', url: 'https://example.com/a', quote: 'reported loss $2,000,000', field: 'excerpt', tier: 'A'},
	{amountUsd: 2_000_000, by: 'outlet-b', url: 'https://example.org/b', quote: '$2 million', field: 'title', tier: 'B'},
	{amountUsd: 3_000_000, by: 'aggregator-c', url: 'https://example.net/c', quote: '$3 million', field: 'title', tier: 'C'},
]}) as unknown as RadarIncident;
const ids: Record<string, string> = {'tracker-one': 's-a', 'outlet-b': 's-b', 'aggregator-c': 's-c', 'outlet-d': 's-d', 'outlet-e': 's-e', 'outlet-f': 's-f'};
const pubs: Record<string, string> = {'s-a': 'Tracker One', 's-b': 'Example Wire', 's-c': 'Example Aggregator', 's-d': 'Example Desk', 's-e': 'Example Ledger', 's-f': 'Example Post'};
const run = (inc: RadarIncident) => figuresComparison(inc, (f) => ids[f], (id) => pubs[id]);
const VERDICT = /agree|within rounding|distinct|different/i;

describe('figures comparison: a list, never a verdict', () => {
	it('equal tier-A/B figures are listed with their sources; the tier-C figure is not, and nothing is said about agreement', () => {
		const r = run(incident());
		assert.equal(r.opp.detail, 'Tracker One reports $2,000,000; Example Wire reports $2 million. We quote each figure with its source and never average them.');
		assert.deepEqual(r.opp.numbers, {sources: 2});
		assert.equal(r.opp.why, '2 tier-A/B sources state a figure.');
	});
	it('rounded and different figures get the same wording: no verdict in the sentence, the why line or the numbers', () => {
		const inc = incident();
		for (const [amountUsd, quote] of [[2_004_000, 'reported loss $2,004,000'], [2_450_000, 'reported loss $2,450,000'], [9_000_000, 'reported loss $9,000,000']] as const) {
			inc.reportedLosses[0] = {...inc.reportedLosses[0], amountUsd, quote};
			const r = run(inc);
			assert.doesNotMatch(`${r.opp.detail} ${r.opp.why}`, VERDICT, quote);
			assert.deepEqual(Object.keys(r.opp.numbers ?? {}), ['sources'], quote);
			assert.ok((r.opp.detail ?? '').includes(quote.replace('reported loss ', '')), quote);
		}
	});
	it('a fifth publisher with another figure is counted and pointed to, never passed over as agreement', () => {
		const inc = incident();
		inc.reportedLosses = [
			...inc.reportedLosses.slice(0, 2),
			{amountUsd: 2_000_000, by: 'outlet-d', url: 'https://example.org/d', quote: '$2 million', field: 'title', tier: 'B'},
			{amountUsd: 2_000_000, by: 'outlet-e', url: 'https://example.org/e', quote: '$2 million', field: 'title', tier: 'B'},
			{amountUsd: 9_000_000, by: 'outlet-f', url: 'https://example.org/f', quote: '$9 million', field: 'title', tier: 'B'},
		] as RadarIncident['reportedLosses'];
		const r = run(inc);
		assert.doesNotMatch(`${r.opp.detail} ${r.opp.why}`, VERDICT);
		assert.match(r.opp.detail ?? '', /; 1 more tier-A\/B source states a figure \(all are in this brief's figures rule\)\. We quote/);
		assert.deepEqual(r.opp.numbers, {sources: 5});
		assert.equal(r.opp.why, '5 tier-A/B sources state a figure.');
		// the one count of different figures is the brief's note, over every reported loss
		inc.notes = ['Sources state different figures. Quote each with its source; never average.'];
		assert.deepEqual(radarNotes(inc).filter((n) => /different figures/.test(n)), ['Sources state different figures (2 distinct). Quote each with its source; never average.']);
	});
	it("the radar's figures note without a count is replaced by the brief's own count, never shown twice", () => {
		const inc = incident();
		inc.notes = ['Sources state different figures. Quote each with its source; never average.'];
		assert.deepEqual(radarNotes(inc).filter((n) => /different figures/.test(n)), ['Sources state different figures (2 distinct). Quote each with its source; never average.']);
		inc.reportedLosses = inc.reportedLosses.slice(0, 2);
		assert.deepEqual(radarNotes(inc).filter((n) => /different figures/.test(n)), []);
	});
});
