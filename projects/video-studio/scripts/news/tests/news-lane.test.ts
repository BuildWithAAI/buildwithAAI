/**
 * The crypto-news lane rules and the weekly round-up (lib/lane-rules.ts): the cases the two reviews of 2026-11-28 asked
 * for. "News lane" is the radar's lane "general"; the general claim gate (scripts/claims) is another tool.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {laneCases} from '../fixtures/lane-fixtures.ts';
import {factDeveloping, normalizeBrief} from '../lib/brief.ts';
import {GATE_VERSION, runRules, textProblems} from '../lib/rules.ts';
import {standaloneScan} from '../lib/context.ts';

const NEWS = join(fileURLToPath(import.meta.url), '..', '..');
const ALLOW = JSON.parse(readFileSync(join(NEWS, 'allowlist.json'), 'utf8'));
type J = Record<string, any>;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const base = (slug: string) => clone(laneCases().find((c) => c.slug === slug)!);
const OLD = join(NEWS, 'fixtures', 'zoora-security', 'good-fixtureswap-drain');
const old = () => ({storyboard: JSON.parse(readFileSync(join(OLD, 'storyboard.json'), 'utf8')), brief: JSON.parse(readFileSync(join(OLD, 'brief.json'), 'utf8'))});
const run = (c: {storyboard: J; brief: J}, mutate: (sb: J, brief: J) => void = () => {}, corrections: unknown = null) => {
	const {storyboard: sb, brief} = clone(c);
	mutate(sb, brief);
	const out = runRules({storyboard: sb, brief, corrections, allowlist: ALLOW, slug: sb.slug});
	return {errors: out.findings.filter((f) => f.severity === 'error').map((f) => f.code), out};
};
const scene = (sb: J, id: string) => sb.scenes.find((s: J) => s.id === id);
const NEW = /^R\d+\.(?:weekly-|story-|general-|figure-qualifier|legal-status|verdict-language|conduct-after|own-claim|source-legal|stage-|time-word|fund-flow|correction-scene|token-|market-|legal-advice|financial-metrics)|^INPUT\.weekly/;

describe('the gate version and the older fixtures', () => {
	test('the gate is 1.2.0 and the old passing fixture still passes', () => {
		assert.equal(GATE_VERSION, '1.2.0');
		assert.deepEqual(run(old()).errors, []);
	});
	test('ordinary security sentences trip none of the new codes (review: narrow the patterns, not the rules)', () => {
		const sentences = [
			'Example Security Lab flagged outflows of about 1,400 ETH from FixtureSwap pools.',
			'There were outflows from the exchange after the alert.',
			'The scammers sent victims to a fake airdrop claim page.',
			'The attacker was on the contract whitelist.',
			'Attackers stole the funds within minutes.',
			'The funds were laundered through a mixer.',
			'Scammers used a cloned voice on the call.',
			"It was a fifth of the protocol's total value locked.",
			'The product offers tokenized settlement.',
			'The exchange admitted new users again.',
			'Turn on a withdrawal whitelist for your exchange account.',
			'Our fund flow analysis covers three transfers.',
			'The figure is as listed by DefiLlama.',
			'The attack manipulated a price oracle.',
		];
		const r = run(old(), (sb) => (scene(sb, 's05').narration += ` ${sentences.join(' ')}`));
		assert.deepEqual(r.errors.filter((c) => NEW.test(c)), []);
	});
	test('corrections are held to the added market rules too', () => {
		const scan = standaloneScan(ALLOW);
		assert.ok(textProblems(scan, 'Spot bitcoin funds saw net inflows after the ruling.').length > 0);
		assert.deepEqual(textProblems(scan, 'The fake airdrop claim page was taken down, according to Example Wire.'), []);
	});
});

describe('legal status: an allegation stays an allegation', () => {
	const court = base('good-news-court');
	test('the passing court story passes', () => assert.deepEqual(run(court).errors, []));
	test('"misled customers" stated as fact fails, whatever outlet is named', () => {
		assert.ok(run(court, (sb) => (scene(sb, 's01').narration = 'FixtureSwap misled customers about its reserves, Example Wire reports [src:wire].')).errors.includes('R3.legal-status-dropped'));
	});
	test('an allegation verb without its owner fails; "X denies" passes', () => {
		assert.ok(run(court, (sb) => (scene(sb, 's01').narration = 'FixtureSwap is accused of misleading customers about its reserves, Example Wire reports [src:wire].')).errors.includes('R3.legal-status-dropped'));
		const brief2 = (b: J) => {
			b.sources[0].excerpt += ' FixtureSwap denies the allegations.';
			b.facts[1].text = b.facts[1].excerpts[0].text = b.sources[0].excerpt;
		};
		assert.deepEqual(run(court, (sb, b) => (brief2(b), (scene(sb, 's01').narration = 'FixtureSwap denies the allegations, Example Wire reports [src:wire].'))).errors, []);
	});
	test('the title and the thumbnail are held to it too', () => {
		assert.ok(run(court, (sb) => (sb.title = sb.shorts[0].title = 'FixtureSwap misled its customers')).errors.includes('R3.legal-status-dropped'));
		assert.ok(run(court, (sb) => (sb.thumbnails[0].text = 'FixtureSwap lied')).errors.includes('R3.legal-status-dropped'));
	});
	test('a settlement never supports a verdict word', () => {
		const r = run(court, (sb) => (scene(sb, 's02').narration = scene(sb, 's02').narration.replace('FixtureSwap agreed to pay', 'FixtureSwap broke the law and agreed to pay')));
		assert.ok(r.errors.includes('R3.verdict-language'));
	});
	test("another defendant's guilty plea does not make this party guilty", () => {
		const r = run(court, (sb, b) => {
			b.sources[1].excerpt = 'A former FixtureSwap executive pleaded guilty to fraud; FixtureLend, also charged, denies defrauding customers.';
			b.facts[3].text = b.facts[3].excerpts[0].text = b.sources[1].excerpt;
			b.figures = [];
			b.entities.push({name: 'FixtureLend', kind: 'org'});
			scene(sb, 's02').narration = 'FixtureLend defrauded customers, according to Example Ledger [src:ledger].';
		});
		assert.ok(r.errors.includes('R3.verdict-language'));
	});
	test('a dismissed case: the conduct is not a fact, and "the court ruled" does not make it one', () => {
		const d = base('good-news-dismissal');
		assert.deepEqual(run(d).errors, []);
		const r = run(d, (sb) => (scene(sb, 's02').narration = 'FixtureSwap committed fraud, the court ruled in the lawsuit, according to Example Ledger [src:ledger].'));
		assert.ok(r.errors.includes('R3.conduct-after-dismissal') && r.errors.includes('R3.verdict-language'));
	});
});

describe('stages: a proposal is not a law, a charge is not a ruling, an announcement is not a launch', () => {
	const reg = base('good-news-regulation');
	const say = (line: string) => run(reg, (sb) => (scene(sb, 's02').narration = `${line}, according to Example Ledger [src:ledger].`)).errors;
	test('final words need the same word in the cited text, with no exemption for "bill"', () => {
		assert.ok(say('The licensing bill in Northland is now law').includes('R6.stage-upgraded'));
		assert.ok(say('Exchanges in Northland must now hold a licence').includes('R6.stage-upgraded'));
		assert.ok(say('Northland lifted the ban on exchanges').includes('R6.stage-upgraded'));
		assert.ok(say('Northland passed the licensing bill').includes('R6.stage-upgraded'));
	});
	test('with a provisional stage every line about the actor carries a provisional word', () => {
		assert.ok(say('Every exchange in Northland has to hold a licence under the bill').includes('R6.stage-marker-missing'));
		assert.deepEqual(say('The draft would require every exchange in Northland to hold a licence'), []);
	});
	test('the title and the thumbnail are checked against the story', () => {
		assert.ok(run(reg, (sb) => (sb.title = sb.shorts[0].title = 'Northland now requires exchange licences')).errors.includes('R6.stage-upgraded'));
		assert.ok(run(reg, (sb) => (sb.thumbnails[0].text = 'Northland exchange licences')).errors.includes('R6.stage-marker-missing'));
	});
	test('enforcement: "sought" is not "fined"', () => {
		const court = base('good-news-court');
		const r = run(court, (sb) => (scene(sb, 's02').narration = scene(sb, 's02').narration.replace('Before the settlement, the authority had sought a penalty of up to {$20 million|twenty million dollars}', 'FixtureSwap was fined {$20 million|twenty million dollars}')));
		assert.ok(r.errors.includes('R6.stage-upgraded') && r.errors.includes('R1.figure-qualifier-dropped'));
	});
	test('time words need the same word in the cited text', () => {
		assert.ok(run(reg, (sb) => (scene(sb, 's01').narration = `Today, ${scene(sb, 's01').narration}`)).errors.includes('R6.time-word'));
		assert.ok(run(reg, (sb) => (scene(sb, 's01').narration = scene(sb, 's01').narration.replace('a licensing bill', 'a new licensing bill'))).errors.includes('R6.time-word'));
		assert.deepEqual(run(reg, (sb) => (scene(sb, 's01').narration = scene(sb, 's01').narration.replace('proposed a licensing bill for crypto exchanges', 'proposed a licensing bill for crypto exchanges on Thursday'))).errors, []);
	});
});

describe('attribute every fact: the lines of a story scene', () => {
	const reg = base('good-news-regulation');
	test('untagged factual lines fail; the label and the sign-off do not', () => {
		for (const line of ['Exchanges there must now hold a licence.', 'The ban is over.', 'Northland broke the rules.'])
			assert.ok(run(reg, (sb) => (scene(sb, 's02').narration += ` ${line}`)).errors.includes('R1.story-sentence-unsourced'), line);
		assert.deepEqual(run(reg, (sb) => (scene(sb, 's02').narration = `Here is what happened. ${scene(sb, 's02').narration}`)).errors, []);
	});
	test('market and promotion talk in a crypto-news story', () => {
		const bad = (line: string, code: string) => assert.ok(run(reg, (sb) => (scene(sb, 's04').narration = `${line} Subscribe for the next broadcast.`)).errors.includes(code), `${line} -> ${code}`);
		bad('Spot bitcoin ETFs recorded outflows after the vote.', 'R9.fund-flows');
		bad('The deal values the exchange at $2 billion.', 'R9.financial-metrics');
		bad('Total value locked on the network grew.', 'R9.financial-metrics');
		bad('The token goes on sale on Thursday.', 'R9.token-sale');
		bad('Early buyers get a discount.', 'R9.token-sale');
		bad('The token will list on Binance.', 'R9.token-sale');
		bad('Deposits crossed $50 billion.', 'R9.market-value');
		bad('Ether lagged after the vote.', 'R9.market-reaction');
		bad('Traders priced in the vote.', 'R9.market-reaction');
		bad('The project launched its token on the network.', 'R9.token-launch');
		bad('You do not have to pay tax on it.', 'R9.legal-advice');
	});
	test("a company's own claim is the company's", () => {
		const l = base('good-news-launch');
		assert.deepEqual(run(l).errors, []);
		assert.ok(run(l, (sb) => (scene(sb, 's02').narration = 'Version five is the safest network yet, according to Example Wire [src:wire].')).errors.includes('R3.own-claim'));
	});
});

describe('the weekly round-up', () => {
	const w = base('good-weekly-roundup');
	test('the passing round-up passes; news.stories must cover every incident', () => {
		assert.deepEqual(run(w).errors, []);
		assert.ok(run(w, (sb) => sb.news.stories.pop()).errors.includes('INPUT.weekly-stories'));
		assert.ok(run(w, (sb) => (sb.news.stories[0].sceneIds = ['nope'])).errors.includes('INPUT.weekly-stories'));
	});
	test('a fact without an incident of the brief is an input error, and counts as developing', () => {
		const brief = clone(w.brief);
		delete brief.facts[0].incidentId;
		const nb = normalizeBrief(brief);
		assert.equal(nb.brief, null);
		assert.ok(nb.problems.some((p) => p.level === 'error' && /no incidentId/.test(p.msg)));
		const ok = normalizeBrief(w.brief).brief!;
		assert.equal(factDeveloping(ok, {...ok.facts[0], incidentId: 'unknown'}), true);
		assert.equal(factDeveloping(ok, ok.facts[0]), false);
	});
	test('a developing story keeps its own status: the round-up then needs every label', () => {
		const r = run(w, (_sb, b) => (b.incidents[2].status = 'developing'));
		for (const code of ['R2.weekly-story-label', 'R2.no-visible-label', 'R2.not-spoken', 'R2.title-no-label', 'R2.thumbnail-no-label']) assert.ok(r.errors.includes(code), code);
	});
	test("a cold open line that names a story's actor is checked against that story", () => {
		const r = run(w, (sb) => (scene(sb, 's01').narration = 'Northland now requires every exchange to hold a licence, Example Dispatch reports [src:s3-dispatch].'));
		assert.ok(r.errors.includes('R6.stage-upgraded'));
	});
	test('a correction recorded on a related id applies (the twin in another lane, an earlier radar id)', () => {
		const corrections = {version: 1, corrections: [{id: 'c1', slug: '2026-11-20-older', date: '2026-11-21', incidentId: '2026-11-20-fixturelend', wrong: 'FixtureLend agreed to pay a fine to settle the case', correct: 'FixtureLend has not settled, according to Example Ledger.', sourceIds: ['s2-ledger'], status: 'pending'}]};
		assert.ok(!run(w, () => {}, corrections).errors.includes('R8.repeats-corrected-claim'));
		const r = run(w, (_sb, b) => (b.incidents[1].relatedIds = ['2026-11-20-fixturelend']), corrections);
		assert.ok(r.errors.includes('R8.repeats-corrected-claim'));
	});
});

describe('source titles in storyboard.sources', () => {
	test('a surname next to a legal verb is refused in any lane; organisations and plain words are not', () => {
		const title = (t: string) => run(old(), (sb) => (sb.sources[0].title = t)).errors;
		for (const t of ['Zorblat Appeals Fraud Conviction (Example Wire)', 'Quillon Sues Outlet Over Report (Example Wire)', 'Vantrell Pardoned in Exchange Case (Example Wire)']) assert.ok(title(t).includes('R4.source-legal-name'), t);
		for (const t of ['FixtureSwap Sued Over Drain (Example Wire)', 'Exchange Faces Lawsuit Over Drain (Example Wire)']) assert.ok(!title(t).includes('R4.source-legal-name'), t);
	});
});
