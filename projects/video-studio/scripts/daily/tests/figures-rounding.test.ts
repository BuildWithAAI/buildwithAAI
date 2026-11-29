/** Figures that differ only by the rounding their quotes state are one figure for the brief's count (made-up protocol). */
import {strict as assert} from 'node:assert';
import {describe, it} from 'node:test';
import {figuresComparison} from '../lib/opportunities.ts';
import {indexSources} from '../lib/brief.ts';
import {figureGroups} from '../lib/util.ts';
import {fixtureSwap} from './helpers.ts';

const rounded = () => {
	const inc = fixtureSwap();
	inc.reportedLosses = [
		{...inc.reportedLosses[0], amountUsd: 10393057, quote: 'reported loss $10,393,057'},
		{...inc.reportedLosses[1], amountUsd: 10390000, quote: '$10.39 million'},
	];
	return inc;
};

describe('figures within rounding', () => {
	it('groups figures that agree after the rounding their quotes state', () => {
		assert.equal(figureGroups([{amount: 10393057, quote: '$10,393,057'}, {amount: 10390000, quote: '$10.39 million'}]).length, 1);
		// repair round 4: a comma-grouped whole dollar amount is exact, so $3,428,800 and $3,430,000 are two figures, and
		// "$3.43 million" fits both, so it joins neither (round 2 called all three one figure)
		assert.equal(figureGroups([{amount: 3428800, quote: '$3,428,800'}, {amount: 3430000, quote: '$3,430,000'}, {amount: 3430000, quote: '$3.43 million'}]).length, 2);
		// really different figures stay apart
		assert.equal(figureGroups([{amount: 6300000000, quote: '$6.3 billion'}, {amount: 6360000000, quote: '$6.36 billion'}]).length, 2);
		assert.equal(figureGroups([{amount: 4200000, quote: '$4,200,000'}, {amount: 4500000, quote: '$4.5 million'}]).length, 2);
		assert.equal(figureGroups([{amount: 10393057, quote: '$10,393,057'}, {amount: 10400000, quote: '$10.40 million'}]).length, 2);
	});
	it('the comparison sentence gives no verdict, rounded or not', () => {
		const inc = rounded();
		const idx = indexSources(inc);
		const r = figuresComparison(inc, idx.idFor, (id) => idx.byId.get(id)?.publisher ?? id);
		assert.doesNotMatch(`${r.opp.detail} ${r.opp.why}`, /agree|within rounding|distinct/i);
		assert.match(r.opp.detail ?? '', /\$10,393,057; .*\$10\.39 million\. We quote each figure/);
		const swap = fixtureSwap();
		const i2 = indexSources(swap);
		assert.doesNotMatch(figuresComparison(swap, i2.idFor, (id) => i2.byId.get(id)?.publisher ?? id).opp.detail ?? '', /agree|within rounding|distinct/i);
	});
});

import {mustNotSayFor, radarNotes} from '../lib/brief.ts';

const perms = <T,>(a: T[]): T[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
const q = (amount: number, quote: string) => ({amount, quote});

describe('repair round 4: exact rounding only, in any order', () => {
	it('different figures are never one figure', () => {
		const pairs: Array<[ReturnType<typeof q>, ReturnType<typeof q>]> = [
			[q(10e6, '$10 million'), q(14e6, '$14 million')],
			[q(1e6, '$1,000,000'), q(1.4e6, '$1,400,000')],
			[q(20e6, '$20M'), q(24e6, '$24M')],
			[q(2e6, '$2 million'), q(2.45e6, '$2.45 million')],
			[q(10e6, '$10 million'), q(5.1e6, '$5.1 million')],
			[q(100e6, '$100 million'), q(140e6, '$140 million')],
		];
		for (const [a, b] of pairs) {
			assert.equal(figureGroups([a, b]).length, 2, `${a.quote} / ${b.quote}`);
			assert.equal(figureGroups([b, a]).length, 2, `${b.quote} / ${a.quote}`);
		}
	});
	it('$6B, $6.36B, $6.4B and $6.3B are four figures in every order', () => {
		const set = [q(6e9, '$6 billion'), q(6.36e9, '$6.36B'), q(6.4e9, '$6.4B'), q(6.3e9, '$6.3 billion')];
		for (const p of perms(set)) assert.equal(figureGroups(p).length, 4, p.map((x) => x.quote).join(', '));
		// a comma-grouped tracker figure is exact too
		for (const p of perms([q(6.36e9, 'reported loss $6,360,000,000'), q(6e9, '$6 billion'), q(6.4e9, '$6.4 Billion'), q(6.4e9, '$6.4B')]))
			assert.equal(figureGroups(p).length, 3, p.map((x) => x.quote).join(', '));
	});
	it('the precise figure and its own rounding are one figure, in either order', () => {
		assert.equal(figureGroups([q(10393057, '$10,393,057'), q(10.39e6, '$10.39 million')]).length, 1);
		assert.equal(figureGroups([q(10.39e6, '$10.39 million'), q(10393057, '$10,393,057')]).length, 1);
		// a rounded quote that fits two groups joins neither, whatever the order
		for (const p of perms([q(3428800, '$3,428,800'), q(3431000, '$3,431,000'), q(3.43e6, '$3.43 million')])) assert.equal(figureGroups(p).length, 3);
	});
	it('the brief and its notes give the one count of different figures; the comparison gives none', () => {
		const inc = fixtureSwap();
		inc.notes = ['Sources state different figures (2 distinct). Quote each with its source; never average.'];
		inc.reportedLosses = [
			{...inc.reportedLosses[0], amountUsd: 2e6, quote: '$2 million'},
			{...inc.reportedLosses[1], amountUsd: 2.45e6, quote: '$2.45 million'},
		];
		const idx = indexSources(inc);
		const r = figuresComparison(inc, idx.idFor, (id) => idx.byId.get(id)?.publisher ?? id);
		assert.doesNotMatch(`${r.opp.detail} ${r.opp.why}`, /agree|within rounding|distinct/i);
		assert.match(r.opp.detail ?? '', /\$2 million; .*\$2\.45 million/);
		assert.equal(r.opp.numbers?.distinctFigures, undefined);
		const fig = mustNotSayFor(inc, idx, true).find((m) => m.rule === 'figures');
		assert.match(fig?.text ?? '', /2 different loss figures .*\$2 million.*\$2\.45 million/);
		assert.deepEqual(radarNotes(inc).filter((n) => /distinct/.test(n)), ['Sources state different figures (2 distinct). Quote each with its source; never average.']);
		// the radar's raw count (2 amounts) is replaced by the brief's count when the quotes are one figure
		inc.reportedLosses = [
			{...inc.reportedLosses[0], amountUsd: 10393057, quote: '$10,393,057'},
			{...inc.reportedLosses[1], amountUsd: 10.39e6, quote: '$10.39 million'},
		];
		assert.equal(radarNotes(inc).filter((n) => /distinct/.test(n)).length, 0);
		assert.equal(mustNotSayFor(inc, idx, true).some((m) => /different loss figures/.test(m.text)), false);
	});
});

import {aboutIncident} from '../lib/weekly.ts';

describe('weekly: loose business words are not incident words', () => {
	it('an item about the subject\'s losses or outflows is not about the incident', () => {
		const inc = fixtureSwap();
		const base = {id: 'examplewire', url: 'https://news.example.com/x', publishedUtc: '2026-11-25T10:00:00Z', tier: 'B' as const, publisher: 'Example Wire', kind: 'news' as const};
		for (const title of ['FixtureSwap reports quarterly losses as trading slows', 'FixtureSwap sees outflows after fee change', 'FixtureSwap shares recover after earnings'])
			assert.equal(aboutIncident({...base, title, excerpt: 'The company posted results on Tuesday.'}, inc).about, false, title);
		assert.equal(aboutIncident({...base, title: 'FixtureSwap recovers stolen funds after exploit', excerpt: ''}, inc).about, true);
	});
});
