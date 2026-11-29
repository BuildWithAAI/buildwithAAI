/**
 * Public-copy review, round 6 (news gate half), decisions D2, D3 and D4 of the lead:
 *
 *  - D3(a): a word of FIRST_NAMES is never in the public vocabulary, also not through the stemmer (verify6 found 9
 *    given names that passed as an ordinary word plus "es", "s" or "r"); a lower-case given name in a thumbnail or in
 *    narration is refused in public mode.
 *  - D3(b): build-words.py drops NAME_ONLY (given names and surnames with no ordinary use in narration); a word that is
 *    both a word and a name (D3c) stays.
 *  - D4: words.txt is generated and gitignored; words.sha256 pins its bytes; the loader builds it once when missing and
 *    otherwise fails closed. These tests FAIL (never skip) when the vocabulary cannot be had.
 *  - D2: the fix hint never tells anyone to add a name to the allowlist.
 *
 * Every name a test writes is made up or is an entry of the gate's own given-name list (FIRST_NAMES).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {DEFAULT_VOCABULARY_FILES, FIRST_NAMES, inVocabulary, loadVocabularyWords, NOT_ON_ALLOWLIST, personFix, useVocabularyFiles, vocabularyProblem} from '../lib/names.ts';
import {runGate} from '../lib/run.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const NEWS = join(STUDIO, 'scripts', 'news');
const SLUG = '2026-11-24-binance';
const PIN = (/^[0-9a-f]{64}/.exec(readFileSync(join(NEWS, 'words.sha256'), 'utf8')) ?? [''])[0];
const NAME_ONLY = readFileSync(join(NEWS, 'build-words.py'), 'utf8').split('NAME_ONLY = """')[1].split('"""')[0].split(/\s+/).filter(Boolean);

/** The vocabulary must be there: a missing or unpinned list FAILS these tests (it never skips them). */
const words = (): Set<string> => {
	const r = loadVocabularyWords(DEFAULT_VOCABULARY_FILES);
	assert.ok(r.ok, r.ok ? '' : r.message);
	return new Set(r.words);
};

const withFolder = (fn: (gate: (edit: (sb: J) => void) => string[]) => void) => {
	const dir = mkdtempSync(join(tmpdir(), 'r6-public-names-'));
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

describe('D3(a): a given name is never a word of the public vocabulary (verify6:code major)', () => {
	it('every FIRST_NAMES entry is refused, before any stemming', () => {
		words();
		const passing = [...FIRST_NAMES].filter((n) => inVocabulary(n));
		assert.deepEqual(passing, []);
		assert.ok(FIRST_NAMES.size > 400);
	});

	// the given names that an ordinary word plus a suffix spells ("<word>es", "<word>s", "<word>r"): the stemmer read
	// them as that word before D3(a)
	const viaStem = () => {
		const w = words();
		return [...FIRST_NAMES].filter((n) => ['es', 's', 'r', 'er', 'ed', 'd', 'ing', 'y'].some((suf) => n.endsWith(suf) && w.has(n.slice(0, -suf.length))));
	};

	it('the given names a stem would re-admit exist (the case D3(a) closes)', () => assert.ok(viaStem().length >= 5, viaStem().join(' ')));

	it('a lower-case given name in thumbnails[].text and in narration is refused in public mode', () => {
		const names = viaStem().slice(0, 6);
		withFolder((gate) => {
			assert.deepEqual(gate(() => {}), [], 'the committed storyboard still passes');
			for (const n of names) {
				const thumb = gate((sb) => {
					sb.thumbnails[2].text = `Ask ${n} first`;
				});
				assert.ok(thumb.includes('R4.unknown-word'), `thumbnail "${n}": ${thumb.join(' | ')}`);
				const narr = gate((sb) => {
					sb.scenes[2].narration = `Rekt's post-mortem says ${n} moved the funds across 11 chains [src:rekt-news].`;
				});
				assert.ok(narr.some((c) => c.startsWith('R4.')), `narration "${n}": ${narr.join(' | ')}`);
			}
		});
	});
});

describe('D3(b, c): NAME_ONLY is dropped; a word that is also a name stays', () => {
	it('no NAME_ONLY or FIRST_NAMES word is in the built list, and none passes the gate', () => {
		const w = words();
		assert.ok(NAME_ONLY.length >= 50, `${NAME_ONLY.length}`);
		assert.deepEqual(NAME_ONLY.filter((n) => w.has(n)), []);
		assert.deepEqual([...FIRST_NAMES].filter((n) => w.has(n)), []);
		assert.deepEqual(NAME_ONLY.filter((n) => inVocabulary(n)), [], 'refused before stemming ("carter" is not "cart" + "er")');
		for (const n of ['johnson', 'jones', 'lewis', 'nelson', 'wright', 'lee', 'logan']) assert.ok(NAME_ONLY.includes(n), n);
	});

	it('ordinary words that are also names stay (documented limit)', () => {
		const w = words();
		for (const x of ['frank', 'grace', 'rose', 'mark', 'hunter', 'smith', 'brown', 'baker', 'king', 'hill', 'price', 'young', 'white']) assert.ok(w.has(x) && inVocabulary(x), x);
		assert.ok(inVocabulary('banks'), 'banks (bank + s)');
	});

	it('a NAME_ONLY surname in a thumbnail is refused in public mode', () => {
		withFolder((gate) => {
			const r = gate((sb) => {
				sb.thumbnails[2].text = 'Ask nelson first';
			});
			assert.ok(r.includes('R4.unknown-word'), r.join(' | '));
		});
	});
});

describe('D4: words.txt is generated, pinned and verified', () => {
	it('words.txt is gitignored and words.sha256 is a sha256 pin', () => {
		assert.match(PIN, /^[0-9a-f]{64}$/);
		const r = spawnSync('git', ['check-ignore', '-q', 'scripts/news/words.txt'], {cwd: STUDIO});
		assert.equal(r.status, 0, 'scripts/news/words.txt must be gitignored');
		const pin = spawnSync('git', ['check-ignore', '-q', 'scripts/news/words.sha256'], {cwd: STUDIO});
		assert.equal(pin.status, 1, 'scripts/news/words.sha256 is committed, never ignored');
	});

	it('a build with the installed misaki gives the pinned bytes (and writes no pin without --pin)', () => {
		const py = DEFAULT_VOCABULARY_FILES.python;
		assert.ok(existsSync(py), `${py} is missing: run scripts/voice/setup.sh (this test fails, it never skips)`);
		const dir = mkdtempSync(join(tmpdir(), 'r6-words-'));
		try {
			const pinBefore = readFileSync(join(NEWS, 'words.sha256'), 'utf8');
			const out = join(dir, 'words.txt');
			const r = spawnSync(py, [join(NEWS, 'build-words.py'), '--out', out], {cwd: STUDIO, encoding: 'utf8'});
			assert.equal(r.status, 0, r.stderr);
			assert.equal(createHash('sha256').update(readFileSync(out)).digest('hex'), PIN);
			assert.equal(readFileSync(join(NEWS, 'words.sha256'), 'utf8'), pinBefore, 'a routine build never moves the pin');
			// a copy of the builder in a temp folder: without --pin it writes no words.sha256 at all; with --pin it does
			const copy = join(dir, 'news');
			cpSync(join(NEWS, 'build-words.py'), join(copy, 'build-words.py'));
			cpSync(join(NEWS, 'lib', 'names.ts'), join(copy, 'lib', 'names.ts'));
			assert.equal(spawnSync(py, [join(copy, 'build-words.py')], {cwd: STUDIO}).status, 0);
			assert.ok(existsSync(join(copy, 'words.txt')) && !existsSync(join(copy, 'words.sha256')), 'no pin without --pin');
			assert.equal(spawnSync(py, [join(copy, 'build-words.py'), '--pin'], {cwd: STUDIO}).status, 0);
			assert.equal(readFileSync(join(copy, 'words.sha256'), 'utf8'), pinBefore, '--pin writes the same pin for the same bytes');
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});

	const copies = () => {
		const dir = mkdtempSync(join(tmpdir(), 'r6-vocab-'));
		const files = {...DEFAULT_VOCABULARY_FILES, words: join(dir, 'words.txt'), pin: join(dir, 'words.sha256')};
		cpSync(DEFAULT_VOCABULARY_FILES.words, files.words);
		cpSync(DEFAULT_VOCABULARY_FILES.pin, files.pin);
		return {dir, files};
	};

	it('a wrong hash fails closed with a one-line message that names the command (a temp copy, never the real file)', () => {
		const {dir, files} = copies();
		try {
			writeFileSync(files.words, `${readFileSync(files.words, 'utf8')}quorrin\n`);
			const r = loadVocabularyWords(files);
			assert.equal(r.ok, false);
			const msg = r.ok ? '' : r.message;
			assert.ok(!msg.includes('\n'));
			assert.match(msg, /does not match the pin/);
			assert.match(msg, /\.venv-voice\/bin\/python scripts\/news\/build-words\.py \(after scripts\/voice\/setup\.sh, which installs misaki from scripts\/voice\/requirements\.txt\)/);
			// the gate: public mode runs no rule and fails, with the message; full mode is unaffected
			useVocabularyFiles(files);
			try {
				assert.equal(vocabularyProblem(), msg);
				const run = runGate({slug: SLUG, studioRoot: STUDIO, outDir: null, mode: 'public', generalGate: 'off'});
				assert.equal(run.result.verdict, 'fail');
				const f = run.result.findings.find((x) => x.code === 'INPUT.vocabulary');
				assert.ok(f && f.severity === 'error' && f.message === msg, JSON.stringify(run.result.findings.slice(0, 3)));
				assert.throws(() => inVocabulary('drained'), /fails closed/);
			} finally {
				useVocabularyFiles(null);
			}
			assert.equal(vocabularyProblem(), null, 'the real files load again');
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});

	it('a missing list is built once from the pinned package; without the builder it fails closed', () => {
		const {dir, files} = copies();
		try {
			rmSync(files.words);
			const built = loadVocabularyWords(files);
			assert.ok(built.ok, built.ok ? '' : built.message);
			assert.equal(createHash('sha256').update(readFileSync(files.words)).digest('hex'), PIN);
			rmSync(files.words);
			const none = loadVocabularyWords({...files, python: join(dir, 'no-python')});
			assert.equal(none.ok, false);
			assert.match(none.ok ? '' : none.message, /missing and could not be built.*build-words\.py/);
			const noPin = loadVocabularyWords({...files, pin: join(dir, 'no-pin')});
			assert.equal(noPin.ok, false);
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});

describe('D2: the fix hint never says "add it to the allowlist"', () => {
	it('every unknown-name reason gives the owner-only wording', () => {
		for (const reason of ['unknown-name-in-sources', 'unknown-name', 'unknown-word', 'unknown-word-headline', 'speaker-name'] as const) {
			const fix = personFix({text: 'x', start: 0, end: 1, reason, severity: 'error'});
			assert.ok(fix.includes(NOT_ON_ALLOWLIST), reason);
			assert.ok(!/add it to/i.test(fix), reason);
		}
		assert.match(NOT_ON_ALLOWLIST, /only the owner adds names to scripts\/news\/allowlist\.json, in a reviewed edit/);
		assert.match(NOT_ON_ALLOWLIST, /name the incident by its type/);
	});
});

describe('verify6 N13, N14: incident ids in the storyboard are the brief\'s, in public form', () => {
	it('N13: a news.categories or news.stages key that is not a brief id is refused', () => {
		withFolder((gate) => {
			// a named id, and a neutral id in public form that is not the brief's (only the brief-id check refuses it)
			for (const key of ['2026-11-25-quorrin-vexley', '2026-11-25-w20261126-1'])
				for (const k of ['categories', 'stages']) {
					const r = gate((sb) => {
						sb.news[k] = {[key]: k === 'categories' ? 'enforcement' : 'alleged'};
					});
					assert.ok(r.some((c) => c.startsWith('R4b')), `${k} ${key}: ${r.join(' | ')}`);
				}
		});
	});

	it('N14: an id the brief on disk lists but that is not in public form (an unreviewed local edit) is refused', () => {
		const dir = mkdtempSync(join(tmpdir(), 'r6-idok-'));
		try {
			cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
			const named = '2026-10-29-quorrin-vexley';
			const bp = join(dir, SLUG, 'brief.public.json');
			const brief = JSON.parse(readFileSync(bp, 'utf8')) as J;
			brief.incident.id = named;
			writeFileSync(bp, JSON.stringify(brief));
			const sp = join(dir, SLUG, 'storyboard.json');
			const sb = JSON.parse(readFileSync(sp, 'utf8')) as J;
			sb.news.incidentIds = [named];
			writeFileSync(sp, JSON.stringify(sb));
			const f = runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings.filter((x) => x.severity === 'error');
			assert.ok(f.some((x) => x.code.startsWith('R4b') && /public form/.test(x.message)), f.map((x) => `${x.code}: ${x.message}`).join('\n'));
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});
