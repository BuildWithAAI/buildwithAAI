/**
 * Decision D8: public mode never splits a token with an inner capital. A token in which a lower-case letter is directly
 * followed by an upper-case letter ("SilverFox", "CryptoKid"), with or without a leading # or $, passes only spelled
 * exactly as an entry of the reviewed allowlist (case-sensitive) or as a term of the short reviewed list
 * scripts/news/mixed-case.json. Before D8 such a token was split into vocabulary parts ("silver" + "fox") and passed.
 * A lower-case hyphenated compound of vocabulary words ("silver-fox") still passes: a documented limit (L3).
 * Every name here is made up (SilverFox, CryptoKid, Quorrin).
 */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {inVocabulary, mixedCaseTerms, MIXED_CASE_FILE} from '../lib/names.ts';
import {runGate} from '../lib/run.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';

/** The public gate on a temp copy of the committed binance folder, with one edit; returns the error codes. */
const withFolder = (fn: (gate: (edit: (sb: J) => void) => string[]) => void) => {
	const dir = mkdtempSync(join(tmpdir(), 'd8-public-names-'));
	try {
		cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
		const sbPath = join(dir, SLUG, 'storyboard.json');
		const original = readFileSync(sbPath, 'utf8');
		fn((edit) => {
			const sb = JSON.parse(original) as J;
			edit(sb);
			writeFileSync(sbPath, JSON.stringify(sb));
			return runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings.filter((f) => f.severity === 'error').map((f) => f.code);
		});
	} finally {
		rmSync(dir, {recursive: true, force: true});
	}
};

/** The four places verify9 probed: the narration, the narration's sentence start, a thumbnail and the Short's title. */
const PLACES: Array<[string, (sb: J, s: string) => void]> = [
	['narration', (sb, s) => (sb.scenes[2].narration = `Rekt's post-mortem says ${s} moved the funds across 11 chains [src:rekt-news].`)],
	['sentence start', (sb, s) => (sb.scenes[2].narration = `${s} moved the funds across 11 chains, Rekt's post-mortem says [src:rekt-news].`)],
	['thumbnail', (sb, s) => (sb.thumbnails[2].text = `${s} moved it`)],
	['Short title', (sb, s) => (sb.shorts[0].title = `${s} moved the funds`)],
];

describe('D8: a token with an inner capital is never split in public mode', () => {
	it('the committed storyboard still passes (the control)', () => {
		withFolder((gate) => assert.deepEqual(gate(() => {}), []));
	});

	it('verify9 probes: "SilverFox", "#SilverFox", "$SilverFox", "CryptoKid" are refused in every place', () => {
		withFolder((gate) => {
			for (const probe of ['SilverFox', '#SilverFox', '$SilverFox', 'CryptoKid', '#CryptoKid', "SilverFox's"])
				for (const [where, put] of PLACES) {
					const codes = gate((sb) => put(sb, probe));
					assert.ok(codes.some((c) => c.startsWith('R4.')), `${where} "${probe}": ${codes.join(' | ')}`);
				}
		});
	});

	it('verify10 probes: a capital after a hyphen, and an O\'/D\' prefix, are refused in every place', () => {
		withFolder((gate) => {
			for (const probe of ['Silver-Fox', '#Silver-Fox', '$Silver-Fox', 'silver-Fox', 'Fox-Silver', 'Crypto-King', 'crypto-King', "O'Fox", "D'Silver", '#O’Fox'])
				for (const [where, put] of PLACES) {
					const codes = gate((sb) => put(sb, probe));
					assert.ok(codes.some((c) => c.startsWith('R4.')), `${where} "${probe}": ${codes.join(' | ')}`);
				}
			// the hyphen-capital form is read by the D8 rule itself, sentence-first and in a thumbnail too
			assert.ok(gate((sb) => (sb.thumbnails[2].text = 'Silver-Fox moved it')).includes('R4.mixed-case'));
			assert.ok(gate((sb) => (sb.thumbnails[2].text = "O'Fox moved it")).includes('R4.unknown-word'));
		});
	});

	it('the refusal names the mixed-case rule', () => {
		withFolder((gate) => assert.ok(gate((sb) => (sb.thumbnails[2].text = 'Then SilverFox moved it')).includes('R4.mixed-case')));
	});

	it('an allowlisted mixed-case entry spelled exactly passes; spelled with other capitals it is refused', () => {
		withFolder((gate) => {
			// DefiLlama is an entry of the reviewed allowlist (publishers)
			for (const [where, put] of PLACES) assert.deepEqual(gate((sb) => put(sb, 'DefiLlama')), [], `${where}: DefiLlama`);
			assert.deepEqual(gate((sb) => (sb.thumbnails[2].text = "DefiLlama's list")), [], 'the possessive of an exact entry');
			// as a "#" or "$" tag an inner-capital entry is refused (over-caution, repair round 11): the allowlist match
			// carries the sign, so it is never the exact spelling; only a mixed-case.json term passes with a sign
			for (const tag of ['#DefiLlama', '$DefiLlama'])
				for (const [where, put] of PLACES) assert.ok(gate((sb) => put(sb, tag)).includes('R4.mixed-case'), `${where}: ${tag}`);
			assert.deepEqual(gate((sb) => (sb.thumbnails[2].text = '#analysisOpportunities list')), [], 'a mixed-case.json term as a tag');
			for (const odd of ['DefiLLama', 'DeFiLlama', 'defiLlama']) {
				const codes = gate((sb) => (sb.thumbnails[2].text = `${odd} list`));
				assert.ok(codes.includes('R4.mixed-case'), `${odd}: ${codes.join(' | ')}`);
			}
		});
	});

	it('a mixed-case name the brief adds for the day (a source publisher) is not a reviewed allowlist entry: refused', () => {
		const dir = mkdtempSync(join(tmpdir(), 'd8-brief-name-'));
		try {
			cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
			const bp = join(dir, SLUG, 'brief.public.json');
			const brief = JSON.parse(readFileSync(bp, 'utf8')) as J;
			brief.sources[0].publisher = 'SilverFox';
			writeFileSync(bp, JSON.stringify(brief));
			const sbPath = join(dir, SLUG, 'storyboard.json');
			const sb = JSON.parse(readFileSync(sbPath, 'utf8')) as J;
			sb.thumbnails[2].text = 'SilverFox moved it';
			writeFileSync(sbPath, JSON.stringify(sb));
			const codes = runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings.filter((f) => f.severity === 'error').map((f) => f.code);
			assert.ok(codes.includes('R4.mixed-case'), codes.join(' | '));
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});

	it('a term of mixed-case.json passes exactly; the list is the reviewed data file, and only holds mixed-case terms', () => {
		assert.ok(MIXED_CASE_FILE.endsWith(join('scripts', 'news', 'mixed-case.json')));
		const file = JSON.parse(readFileSync(MIXED_CASE_FILE, 'utf8')) as {terms: string[]};
		assert.deepEqual([...mixedCaseTerms()], file.terms, 'every listed term has an inner capital');
		withFolder((gate) => {
			assert.deepEqual(gate((sb) => (sb.thumbnails[2].text = 'analysisOpportunities count')), []);
			assert.ok(gate((sb) => (sb.thumbnails[2].text = 'AnalysisOpportunities count')).some((c) => c.startsWith('R4.')));
		});
	});

	it('ordinary words, numbers and tags without an inner capital behave as before', () => {
		withFolder((gate) => {
			for (const text of ['Hack #1 this week', 'Over $5 lost', 'Use a spare laptop', 'USDC moved'])
				assert.deepEqual(gate((sb) => (sb.thumbnails[2].text = text)), [], text);
			// L3, documented: a lower-case hyphenated compound of vocabulary words cannot be told from a handle
			assert.deepEqual(gate((sb) => (sb.thumbnails[2].text = 'then silver-fox moved it')), []);
		});
	});
});

describe('D8: the name-only surnames round 9 listed are in NAME_ONLY and refused', () => {
	// read from build-words.py (the round-9 line follows "cutler"), so no test writes a surname of its own
	const NAME_ONLY = readFileSync(join(STUDIO, 'scripts', 'news', 'build-words.py'), 'utf8').split('NAME_ONLY = """')[1].split('"""')[0].split(/\s+/).filter(Boolean);
	const ROUND9 = NAME_ONLY.slice(NAME_ONLY.indexOf('cutler') + 1);
	it('sixteen entries, none a word of the vocabulary', () => {
		assert.equal(ROUND9.length, 16);
		assert.deepEqual(ROUND9.filter((w) => inVocabulary(w)), []);
	});
	it('each is refused at the start of a thumbnail and of a sentence in public mode', () => {
		withFolder((gate) => {
			for (const w of ROUND9) {
				const cap = w[0].toUpperCase() + w.slice(1);
				const a = gate((sb) => (sb.thumbnails[2].text = `${cap} moved it`));
				assert.ok(a.some((c) => c.startsWith('R4.')), `thumbnail ${w}: ${a.join(' | ')}`);
				const b = gate((sb) => (sb.scenes[2].narration = `${cap} moved the funds across 11 chains, Rekt's post-mortem says [src:rekt-news].`));
				assert.ok(b.some((c) => c.startsWith('R4.')), `sentence start ${w}: ${b.join(' | ')}`);
			}
		});
	});
});
