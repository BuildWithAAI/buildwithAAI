/**
 * Plain-words check (owner rule, 2026-12-01). Every name in these tests is invented: Northwind Exchange, Example Wire,
 * Example Chain Lab, Example Tracker, Example Counter, examplewire.news and Exchange Ledger Weekly do not exist.
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {checkScript, suggestion, type Report} from '../lib/check.ts';
import {compileGlossary, findTerms, GlossaryError, parseGlossary, type Glossary} from '../lib/glossary.ts';
import {fromShortScript, fromStoryboard, InputError, loadInput, outletOf, requireWords, type ScriptInput} from '../lib/input.ts';
import {addressesViewer, figures, fkGrade, norm, splitSentences, syllables, wordCount} from '../lib/text.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLAIN = join(HERE, '..');
const FIX = join(HERE, 'fixtures');
const GLOSSARY: Glossary = parseGlossary(JSON.parse(readFileSync(join(PLAIN, 'glossary.json'), 'utf8')));
const COMPILED = compileGlossary(GLOSSARY);

/** A storyboard of plain scenes: [id, narration, onScreen?]. */
const board = (scenes: Array<[string, string, Record<string, unknown>?]>, sources: Array<Record<string, unknown>> = []): ScriptInput =>
	fromStoryboard({scenes: scenes.map(([id, narration, onScreen]) => ({id, type: 'talk', narration, ...(onScreen ? {onScreen} : {})})), sources}, 'fixture/storyboard.json');
const run = (input: ScriptInput): Report => checkScript(input, GLOSSARY, COMPILED);
const p1 = (r: Report) => r.findings.filter((f) => f.code === 'P1').map((f) => `${f.where}:${f.term}`);
const codes = (r: Report) => r.findings.map((f) => `${f.code}:${f.level}`);
const YOU = ['z9', 'If you use crypto, this matters to you.'] as [string, string];

const cli = (...args: string[]) => {
	const r = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(PLAIN, 'check.ts'), ...args], {encoding: 'utf8'});
	return {code: r.status, out: r.stdout, err: r.stderr};
};

describe('the glossary', () => {
	it('is valid, holds 45 to 70 terms and seeds the channel words', () => {
		assert.ok(GLOSSARY.terms.length >= 45 && GLOSSARY.terms.length <= 70, String(GLOSSARY.terms.length));
		const names = new Set(GLOSSARY.terms.map((t) => t.term.toLowerCase()));
		for (const t of ['withdrawal suspension', 'signing service', 'mixer', 'stablecoin', 'usdc', 'usdt', 'forfeiture', 'seizure', 'freezing order', 'indictment', 'injunction', 'wallet', 'hot wallet', 'cold wallet', 'private key', 'seed phrase', 'exchange', 'defi', 'protocol', 'smart contract', 'bridge', 'blockchain', 'on-chain', 'exploit', 'phishing', 'sim swap', 'multisig', 'validator', 'liquidity', 'custody', 'api key', 'drainer', 'airdrop', 'token', 'kyc', 'testnet', 'mainnet', 'hard fork', 'staking', 'oracle', 'flash loan', 'rug pull', 'laundering', 'firmware', 'signing key'])
			assert.ok(names.has(t), t);
	});
	it('keeps every house wording free of price, market, promotion and advice words', () => {
		const banned = /\b(?:price|prices|market|markets|buy|buying|sell|selling|trade|trading|invest|investing|investment|profit|profits|returns?|yield|gains?|moon|pump|cheap|guaranteed|connect your|sign up|worth)\b/i;
		for (const t of GLOSSARY.terms) {
			assert.doesNotMatch(t.plain, banned, `${t.term}: ${t.plain}`);
			if (t.short) assert.doesNotMatch(t.short, banned, `${t.term}: ${t.short}`);
			for (const x of t.explainers) assert.doesNotMatch(x, banned, `${t.term}: ${x}`);
		}
	});
	it('explains every word with everyday words: no house wording or explainer holds a glossary term', () => {
		// an explainer holding a term could never match (terms are masked before explainers are looked for), and a
		// house wording holding one would itself need explaining
		for (const t of GLOSSARY.terms)
			for (const x of [t.plain, ...(t.short ? [t.short] : []), ...t.explainers]) assert.deepEqual(findTerms(norm(x), COMPILED).hits.map((h) => GLOSSARY.terms[h.term].term), [], `${t.term}: "${x}"`);
	});
	it('gives a short wording of eight words or fewer wherever the house wording is longer', () => {
		const n = (s: string) => s.trim().split(/\s+/).length;
		for (const t of GLOSSARY.terms) {
			if (t.short) assert.ok(n(t.short) <= 8, `${t.term}: "${t.short}" is ${n(t.short)} words`);
			if (n(t.plain) > 8) assert.ok(t.short, `${t.term}: "plain" is ${n(t.plain)} words and there is no "short"`);
			const say = suggestion(t);
			assert.ok(say && n(say) <= 8, `${t.term}: the suggestion "${say}"`);
		}
	});
	it('accepts only explainers of two words or more, and no "like a bank" comparison', () => {
		for (const t of GLOSSARY.terms)
			for (const x of t.explainers) {
				assert.ok(norm(x).trim().split(/[\s-]+/).length >= 2, `${t.term}: "${x}" is one word`);
				assert.doesNotMatch(norm(x), /^like a bank/, `${t.term}: "${x}"`);
			}
	});
	it('keeps the reviewed wordings: no value talk for dollar coins, no court for every freeze, forfeiture not yet a crime', () => {
		const e = (term: string) => GLOSSARY.terms.find((t) => t.term === term)!;
		for (const t of ['stablecoin', 'USDC', 'USDT']) {
			for (const x of e(t).explainers) assert.doesNotMatch(x, /worth|peg|digital dollar/i, `${t}: ${x}`);
			assert.match(e(t).plain, /meant to/);
			assert.match(e(t).note ?? '', /different companies/);
		}
		assert.notEqual(e('USDC').plain, e('USDT').plain);
		assert.doesNotMatch(e('asset freeze').plain, /court/);
		assert.deepEqual(e('freezing order').aliases, ['freeze order']);
		assert.doesNotMatch(e('forfeiture').plain, /crime/);
		assert.match(e('forfeiture').note ?? '', /only a request/);
		assert.doesNotMatch(e('proof of reserves').plain, /^a check/);
		assert.match(e('proof of reserves').plain, /not a full audit/);
		assert.equal(e('settlement').plain, 'an agreement that ends a case');
	});
	it('refuses a spelling listed under two terms, and a missing field', () => {
		assert.throws(() => parseGlossary({terms: [{term: 'mixer', aliases: [], plain: 'x', explainers: ['y']}, {term: 'tumbler', aliases: ['Mixer'], plain: 'x', explainers: ['y']}]}), GlossaryError);
		assert.throws(() => parseGlossary({terms: [{term: 'mixer', aliases: [], plain: 'x', explainers: []}]}), /explainers/);
		assert.throws(() => parseGlossary({terms: []}), GlossaryError);
		assert.throws(() => parseGlossary({terms: [{term: 'mixer', aliases: [], plain: 'x', short: 3, explainers: ['y z']}]}), /short/);
	});
	it('finds the longest spelling first, so "hot wallet" is not also "wallet"', () => {
		const {hits} = findTerms(norm('The hack hit its hot wallet.'), COMPILED);
		assert.deepEqual(hits.map((h) => GLOSSARY.terms[h.term].term), ['hot wallet']);
	});
});

describe('text helpers', () => {
	it('splits sentences without breaking figures, domains or "U.S."', () => {
		assert.deepEqual(splitSentences('A loss of $6.36 billion. examplewire.news says so! The U.S. trade office agrees? Yes'), ['A loss of $6.36 billion.', 'examplewire.news says so!', 'The U.S. trade office agrees?', 'Yes']);
	});
	it('counts "$6.36 billion" as two words and finds figures', () => {
		assert.equal(wordCount('a loss of $6.36 billion'), 5);
		assert.deepEqual(figures('Example Tracker lists $6.36 billion, Example Counter says 12% and 3 chains.'), ['$6.36 billion', '12%', '3']);
		assert.deepEqual(figures('On November 24, 2026 the record on 2026-11-24 changed.'), []);
		assert.deepEqual(figures('moved two hundred forty-seven million dollars and six point four billion dollars'), ['two hundred forty-seven million', 'six point four billion']);
	});
	it('gives a heuristic syllable count and a grade', () => {
		assert.equal(syllables('cat'), 1);
		assert.equal(syllables('USDC'), 4);
		assert.ok(syllables('administration') >= 4);
		assert.ok(fkGrade(['The cat sat.', 'It was warm.']) < 3);
		assert.ok(fkGrade(['Institutional counterparties characterized the jurisdictional determination as extraordinarily consequential.']) > 12);
	});
	it('knows when a sentence speaks to the viewer', () => {
		assert.ok(addressesViewer('If you’re online, check your alerts.'));
		assert.ok(!addressesViewer('Youth groups met.'));
		assert.ok(!addressesViewer('The attacker wrote "thank you" in a note.'), 'a quoted "you" is someone else\'s words');
		assert.ok(addressesViewer('He said "hello". Check your alerts.'));
	});
});

describe('P1 unexplained-term', () => {
	it('flags a spoken term with no explanation (error, exit 1)', () => {
		const r = run(board([['s01', 'Northwind Exchange moved the funds through a mixer [src:a].'], YOU]));
		assert.deepEqual(p1(r), ['s01:exchange', 's01:mixer']);
		assert.equal(r.exit, 1);
		const f = r.findings.find((x) => x.term === 'mixer')!;
		assert.equal(f.level, 'error');
		assert.equal(f.sentence, 'Northwind Exchange moved the funds through a mixer.');
		assert.equal(f.plain, GLOSSARY.terms.find((t) => t.term === 'mixer')!.plain);
	});
	it('accepts an explanation in the same sentence', () => {
		assert.deepEqual(p1(run(board([['s01', 'The funds went through a mixer, a service that hides where crypto came from.'], YOU]))), []);
	});
	it('accepts an explanation in the next sentence', () => {
		assert.deepEqual(p1(run(board([['s01', 'The funds went through a mixer. It blends crypto from many people so it is hard to trace.'], YOU]))), []);
	});
	it('does not count the sentence before as an explanation', () => {
		assert.deepEqual(p1(run(board([['s01', 'Some services hide where crypto came from. The funds went through a mixer.'], YOU]))), ['s01:mixer']);
	});
	it('accepts an explanation in the on-screen text of the same scene', () => {
		assert.deepEqual(p1(run(board([['s01', 'The exchange lifted its withdrawal suspension.', {title: 'Customers can take their money out again', bullets: ['A company that holds people\'s crypto, per its post']}], YOU]))), []);
		assert.deepEqual(p1(run(board([['s01', 'The exchange lifted its withdrawal suspension.'], ['s02', 'Nothing else.', {title: 'Customers can take their money out again'}], YOU]))), ['s01:exchange', 's01:withdrawal suspension']);
	});
	it('accepts a term explained in an earlier scene, but not one first explained later', () => {
		assert.deepEqual(p1(run(board([['s01', 'It held USDC, a company\'s dollar coin.'], ['s02', 'The USDC is still there.'], YOU]))), []);
		assert.deepEqual(p1(run(board([['s01', 'It held USDC.'], ['s02', 'Hello.'], ['s03', 'USDC is a company\'s dollar coin.'], YOU]))), ['s01:USDC']);
	});
	it('matches plurals, aliases, hyphen or space spellings and any case', () => {
		assert.deepEqual(p1(run(board([['s01', 'It lifted the withdrawal suspensions.'], YOU]))), ['s01:withdrawal suspension']);
		assert.deepEqual(p1(run(board([['s01', 'They used two mixers and a tumbler.'], YOU]))), ['s01:mixer']);
		assert.deepEqual(p1(run(board([['s01', 'Turn on 2FA today.'], YOU]))), ['s01:two-factor authentication']);
		assert.deepEqual(p1(run(board([['s01', 'It was recorded on chain.'], YOU]))), ['s01:on-chain']);
		assert.deepEqual(p1(run(board([['s01', 'It held usdc.'], YOU]))), ['s01:USDC']);
		assert.deepEqual(p1(run(board([['s01', 'Two stablecoins and three liquidity pools were hit.'], YOU]))), ['s01:stablecoin', 's01:liquidity']);
	});
	it('matches whole words only', () => {
		assert.deepEqual(p1(run(board([['s01', 'Tokenized funds and a bridgework firm were named.'], YOU]))), []);
	});
	it('reports a term once per scene', () => {
		const r = run(board([['s01', 'A mixer was used. Then another mixer was used. And a third mixer.'], YOU]));
		assert.deepEqual(p1(r), ['s01:mixer']);
	});
	it('ignores a term that only appears inside a source\'s or outlet\'s name', () => {
		const src = [{id: 'x', title: 'Exchange Ledger Weekly article, 2026-11-20', publisher: 'Exchange Ledger Weekly'}];
		assert.deepEqual(p1(run(board([['s01', 'Exchange Ledger Weekly reports the case moved forward [src:x].'], YOU], src))), []);
		assert.deepEqual(p1(run(board([['s01', 'Exchange Ledger Weekly\'s report says the case moved forward [src:x].'], YOU], src))), []);
		assert.deepEqual(p1(run(board([['s01', 'Exchange Ledger Weekly reports the case moved forward [src:x].'], YOU]))), ['s01:exchange']);
		assert.equal(outletOf('examplewire.news article, 2026-11-06'), 'examplewire.news');
		assert.equal(outletOf('Example Tracker record, 2026-10-29'), 'Example Tracker');
	});
	it('skips everyday senses listed in the glossary', () => {
		assert.deepEqual(p1(run(board([['s01', 'In exchange for a plea, the man stayed in custody.'], YOU]))), []);
		assert.deepEqual(p1(run(board([['s01', 'Funds moved in exchange accounts at Northwind.'], YOU]))), ['s01:exchange'], 'only "in exchange for" is everyday');
		assert.deepEqual(p1(run(board([['s01', 'The bank moved to tokenized settlement on a new network.'], YOU]))), [], 'a transfer becoming final is not the legal sense');
		assert.deepEqual(p1(run(board([['s01', 'The company reached a settlement with the agency.'], YOU]))), ['s01:settlement']);
		assert.deepEqual(p1(run(board([['s01', 'The team had to forfeit the match.'], YOU]))), []);
		assert.deepEqual(p1(run(board([['s01', 'He was ordered to forfeit the funds.'], YOU]))), ['s01:forfeiture'], 'the legal sense is still caught');
		assert.deepEqual(p1(run(board([['s01', 'The issuer froze the coins.'], YOU]))), ['s01:asset freeze']);
		assert.deepEqual(p1(run(board([['s01', 'The issuer froze the coins, so no one can move them.'], YOU]))), []);
		assert.deepEqual(p1(run(board([['s01', 'The app froze when people tried to log in.'], YOU]))), [], 'a screen that froze is not a money freeze');
		assert.deepEqual(p1(run(board([['s01', 'A late filing can forfeit the right to appeal.'], YOU]))), [], 'giving up a right is not the legal taking of money');
		assert.deepEqual(p1(run(board([['s01', 'The refund was a token of goodwill.'], YOU]))), [], 'a token of something is not a coin');
		assert.deepEqual(p1(run(board([['s01', 'The team launched a token on the network.'], YOU]))), ['s01:token'], 'the coin sense is still caught');
	});
	it('does not take a loose everyday phrase as an explanation', () => {
		assert.deepEqual(p1(run(board([['s01', 'The protocol, the app, was hit.'], YOU]))), ['s01:protocol']);
		assert.deepEqual(p1(run(board([['s01', 'Northwind Exchange is like a bank.'], YOU]))), ['s01:exchange']);
		assert.deepEqual(p1(run(board([['s01', 'The gas fee rose. The fee was paid.'], YOU]))), ['s01:gas fee']);
		assert.deepEqual(p1(run(board([['s01', 'The proof of reserves was published. A check that came later.'], YOU]))), ['s01:proof of reserves']);
		assert.deepEqual(p1(run(board([['s01', 'The stablecoin is worth a dollar again.'], YOU]))), ['s01:stablecoin']);
	});
	it('suggests the short wording in the message and gives the full meaning', () => {
		const f = run(board([['s01', 'The funds went through a mixer.'], YOU])).findings.find((x) => x.term === 'mixer')!;
		const e = GLOSSARY.terms.find((t) => t.term === 'mixer')!;
		assert.ok(f.message.includes(`e.g. "mixer, ${e.short}"`), f.message);
		assert.ok(f.message.includes(`It means: ${e.plain}.`), f.message);
		assert.match(f.message, /aim for eight words/);
	});
	it('reads the display side of markup and drops source tags', () => {
		const r = run(board([['s01', 'It held {$4.2 million|four point two million dollars} in {USDC|U S D C} [src:examplewire].'], YOU]));
		assert.deepEqual(p1(r), ['s01:USDC']);
		assert.equal(r.findings[0].sentence, 'It held $4.2 million in USDC.');
	});
	it('judges what the viewer hears: a term only on the spoken side of markup is still found', () => {
		const r = run(board([['s01', 'Northwind says {$4 million|four million dollars in USDC} was taken [src:a].'], YOU]));
		assert.deepEqual(p1(r), ['s01:USDC']);
		assert.equal(r.exit, 1);
		assert.equal(r.findings[0].sentence, 'Northwind says four million dollars in USDC was taken.');
		assert.deepEqual(p1(run(board([['s01', 'Northwind says {$4 million|four million dollars in USDC, a company\'s dollar coin,} was taken.'], YOU]))), []);
	});
	it('judges what the viewer hears: a term only in a Short\'s spoken line is still found', () => {
		const r = run(fromShortScript({shots: [{id: 'a', text: 'Funds moved, Example Wire reports. You see.', spoken: 'Funds moved through mixers, Example Wire reports. You see.'}]}, 'f.json'));
		assert.deepEqual(p1(r), ['a:mixer']);
		assert.equal(r.exit, 1);
	});
	it('masks an outlet with a dot in its name on the spoken side too ("examplewire news")', () => {
		const sh = {id: 'a', text: 'How it started, per examplewire.news: a fake job offer. You see.', spoken: 'How it started, per examplewire news: a fake job offer. You see.'};
		assert.deepEqual(p1(run(fromShortScript({shots: [sh], sources: [{label: 'examplewire.news article, 2026-11-06'}]}, 'f.json'))), []);
	});
});

describe('P2 to P5', () => {
	const words = (n: number) => Array.from({length: n - 1}, () => 'word').join(' ') + ' end.';
	it('P2: more than 18 words is a warning, more than 26 an error', () => {
		assert.deepEqual(codes(run(board([['s01', words(18)], YOU]))), []);
		assert.deepEqual(codes(run(board([['s01', words(19)], YOU]))), ['P2:warning']);
		assert.deepEqual(codes(run(board([['s01', words(27)], YOU]))), ['P2:error']);
		assert.equal(run(board([['s01', words(27)], YOU])).exit, 1);
		assert.deepEqual(codes(run(board([['s01', `${words(16).slice(0, -5)} lost $6.36 billion.`], YOU]))), [], 'the figure is two of the 18 words');
	});
	it('P3: more than two figures in one sentence is a warning', () => {
		assert.deepEqual(codes(run(board([['s01', 'One outlet lists $6.36 billion and another $6.3 billion.'], YOU]))), []);
		const r = run(board([['s01', 'One lists $6.36 billion, one $6.3 billion and one $6.4 billion.'], YOU]));
		assert.deepEqual(codes(r), ['P3:warning']);
		assert.equal(r.exit, 0);
	});
	it('P4: a hard narration is a warning; a plain one is not', () => {
		const hard = run(board([['s01', 'Institutional counterparties characterized the jurisdictional determination as extraordinarily consequential.'], YOU]));
		assert.ok(codes(hard).includes('P4:warning'));
		assert.equal(hard.exit, 0);
		assert.ok(!codes(run(board([['s01', 'The app was hit. People lost money.'], YOU]))).includes('P4:warning'));
	});
	it('P5: a script that never speaks to the viewer gets a warning', () => {
		assert.deepEqual(codes(run(board([['s01', 'The app was hit.']]))), ['P5:warning']);
		assert.deepEqual(codes(run(board([['s01', 'The app was hit.'], ['s02', 'Your alerts help.']]))), []);
	});
});

describe('inputs', () => {
	it('reads a content folder with a show storyboard (scenes, on-screen text, outlets)', () => {
		const i = loadInput(join(FIX, 'plain-story'));
		assert.equal(i.kind, 'storyboard');
		assert.deepEqual(i.units.map((u) => u.id), ['s01', 's02', 's03', 's04']);
		assert.equal(i.units[2].text, 'The exchange says $4.2 million in USDC, a company\'s dollar coin, was taken.');
		assert.equal(i.units[2].spoken, 'The exchange says four point two million dollars in USDC, a company\'s dollar coin, was taken.');
		assert.ok(i.units[2].onScreen.includes('$4.2 million, per Example Wire'));
		assert.deepEqual(i.outlets, ['Example Wire']);
	});
	it('reads a Short script.json (text, else spoken, for the captions; spoken, else text, for what is heard; headline and detail on screen)', () => {
		const i = fromShortScript({shots: [{id: 'a', spoken: 'Spoken only.', onScreen: {headline: 'H', detail: 'D', source: 'Source: X'}}, {id: 'b', text: 'Text $5.', spoken: 'Text five dollars.'}], sources: [{label: 'Example Wire article, 2026-11-20'}]}, 'f.json');
		assert.equal(i.kind, 'short-script');
		assert.deepEqual(i.units.map((u) => [u.id, u.text, u.spoken, u.onScreen]), [['a', 'Spoken only.', 'Spoken only.', ['H', 'D']], ['b', 'Text $5.', 'Text five dollars.', []]]);
		assert.deepEqual(i.outlets, ['Example Wire']);
	});
	it('refuses bad input', () => {
		assert.throws(() => loadInput(join(FIX, 'nope')), InputError);
		assert.throws(() => fromStoryboard({scenes: [{id: 's01', narration: 'Bad {markup.'}]}, 'f'), /markup/);
		assert.throws(() => fromStoryboard({scenes: [{id: 's01'}]}, 'f'), /narration/);
		assert.throws(() => fromShortScript({shots: [{id: 'a'}]}, 'f'), /spoken/);
		assert.throws(() => requireWords(fromStoryboard({scenes: [{id: 's01', narration: '   '}, {id: 's02', narration: ''}]}, 'f')), /nothing to check: no spoken words/);
		assert.throws(() => requireWords(fromStoryboard({scenes: [{id: 's01', narration: '[src:a]'}]}, 'f')), /nothing to check/);
	});
});

describe('old style against plain words (invented story)', () => {
	it('the jargon-heavy script fails on the words a newcomer would not know', () => {
		const r = run(loadInput(join(FIX, 'old-style.script.json')));
		assert.equal(r.exit, 1);
		assert.deepEqual(p1(r), ['sh1:exchange', 'sh1:withdrawal suspension', 'sh2:mixer', 'sh3:forfeiture', 'sh3:USDC', 'sh4:forfeiture']);
		assert.ok(codes(r).includes('P5:warning'));
	});
	it('the plain rewrite of the same facts passes with no findings', () => {
		const r = run(loadInput(join(FIX, 'plain.script.json')));
		assert.deepEqual(r.findings, []);
		assert.equal(r.exit, 0);
	});
	it('the plain storyboard passes: on-screen, next-sentence and earlier-scene explanations', () => {
		const r = run(loadInput(join(FIX, 'plain-story')));
		assert.deepEqual(r.findings, []);
	});
});

describe('the CLI', () => {
	it('exit 1 with errors, and prints the sentence and the plain wording', () => {
		const r = cli(join(FIX, 'old-style.script.json'));
		assert.equal(r.code, 1);
		assert.match(r.out, /ERROR P1 unexplained-term {2}sh2 {2}"Example Chain Lab says the hackers have moved \$40 million through mixers, Example Wire reports\."/);
		assert.match(r.out, /plain wording: mixer = "a service that pools crypto so it is harder to trace"/);
		assert.match(r.out, /6 errors, 3 warnings/);
	});
	it('exit 0 on the plain script and on the storyboard folder', () => {
		assert.equal(cli(join(FIX, 'plain.script.json')).code, 0);
		const r = cli(join(FIX, 'plain-story'));
		assert.equal(r.code, 0);
		assert.match(r.out, /storyboard, 4 scenes/);
	});
	it('--json prints the report; --out-dir writes plain-report.json and plain-report.md', () => {
		const dir = mkdtempSync(join(tmpdir(), 'plain-'));
		const r = cli(join(FIX, 'old-style.script.json'), '--json', '--out-dir', join(dir, 'out'));
		assert.equal(r.code, 1);
		const rep = JSON.parse(r.out) as Report;
		assert.equal(rep.errors, 6);
		assert.deepEqual(JSON.parse(readFileSync(join(dir, 'out', 'plain-report.json'), 'utf8')), rep);
		const md = readFileSync(join(dir, 'out', 'plain-report.md'), 'utf8');
		assert.match(md, /# Plain-words check/);
		assert.match(md, /\*\*6 errors, 3 warnings\*\*/);
	});
	it('exit 2 on bad input', () => {
		const dir = mkdtempSync(join(tmpdir(), 'plain-bad-'));
		writeFileSync(join(dir, 'broken.json'), '{not json');
		writeFileSync(join(dir, 'other.json'), '{"hello": 1}');
		mkdirSync(join(dir, 'empty-folder'));
		mkdirSync(join(dir, 'bad-markup'));
		// a repeated key (decision D10: strict JSON): JSON.parse would keep only the second "scenes"
		writeFileSync(join(dir, 'dupkey.json'), '{"scenes": [{"id": "s01", "narration": "Plain talk. You see."}], "scenes": [{"id": "s01", "narration": "Funds moved through mixers."}]}');
		mkdirSync(join(dir, 'empty-narration'));
		writeFileSync(join(dir, 'empty-narration', 'storyboard.json'), JSON.stringify({scenes: [{id: 's01', narration: ''}, {id: 's02', narration: '   '}]}));
		writeFileSync(join(dir, 'empty-short.json'), JSON.stringify({shots: [{id: 'a', text: ' . ', spoken: ' . '}]}));
		writeFileSync(join(dir, 'bad-markup', 'storyboard.json'), JSON.stringify({scenes: [{id: 's01', narration: 'Oops {x'}]}));
		for (const args of [[], [join(dir, 'missing.json')], [join(dir, 'broken.json')], [join(dir, 'other.json')], [join(dir, 'empty-folder')], [join(dir, 'bad-markup')], [join(dir, 'dupkey.json')], [join(dir, 'empty-narration')], [join(dir, 'empty-short.json')], [join(FIX, 'plain.script.json'), '--bogus'], [join(FIX, 'plain.script.json'), '--out-dir']]) {
			const r = cli(...args);
			assert.equal(r.code, 2, `${args.join(' ')}: ${r.err}`);
			assert.equal(r.out, '');
		}
		assert.ok(!existsSync(join(dir, 'empty-folder', 'plain-report.json')));
		assert.match(cli(join(dir, 'dupkey.json')).err, /repeated key|not strict JSON/);
		assert.match(cli(join(dir, 'empty-narration')).err, /nothing to check: no spoken words/);
	});
});
