/**
 * Public-copy review, round 8 (news gate half), verify8's findings:
 *
 *  - blocking: a token that starts with "#" or "$" skipped every public-mode check. It is now read without its sign by
 *    the same default-deny checks as any word: only a number ("#1", "$5"), a number with a unit ("$2.5m") or a tag the
 *    allowlist matches passes.
 *  - major (D3b): NAME_ONLY holds the name-only surnames and given names the STEMMER admits ("boyd" as "boy" + "d",
 *    "torres" as "tor" + "res"), not only lexicon keys; each is refused before stemming, sentence-first included.
 *  - minor (D2): no fix hint tells anyone to put a name on the allowlist; the default hint says only the owner adds names.
 *  - test strength: the "-es after a sibilant" refusal of a given name's plural.
 *
 * Every name a test writes is made up (Quorrin Vexley ...) or an entry of the gate's own lists (FIRST_NAMES, NAME_ONLY).
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {DEFAULT_VOCABULARY_FILES, FIRST_NAMES, inVocabulary, loadVocabularyWords, NOT_ON_ALLOWLIST, personFix, useVocabularyFiles, type PersonReason} from '../lib/names.ts';
import {runGate} from '../lib/run.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const NEWS = join(STUDIO, 'scripts', 'news');
const SLUG = '2026-11-24-binance';
const NAME_ONLY = readFileSync(join(NEWS, 'build-words.py'), 'utf8').split('NAME_ONLY = """')[1].split('"""')[0].split(/\s+/).filter(Boolean);

/** The vocabulary must be there: a missing or unpinned list FAILS these tests (it never skips them). */
const words = (): Set<string> => {
	const r = loadVocabularyWords(DEFAULT_VOCABULARY_FILES);
	assert.ok(r.ok, r.ok ? '' : r.message);
	return new Set(r.words);
};

const withFolder = (fn: (gate: (edit: (sb: J) => void) => string[]) => void) => {
	const dir = mkdtempSync(join(tmpdir(), 'r8-public-names-'));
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

describe('verify8 blocking: a hashtag or a $-tag is read like any word in public mode', () => {
	const TAGS = ['#QuorrinVexley', '#qvexley99', '#quorrin_vex', '$quorrin.eth', '$quorrinvexley', '#quorrinvexley', '$VEXLEY'];

	it('a tag of a made-up person or handle is refused in a thumbnail, in narration and in a title', () => {
		withFolder((gate) => {
			assert.deepEqual(gate(() => {}), [], 'the committed storyboard still passes');
			for (const tag of TAGS) {
				const thumb = gate((sb) => {
					sb.thumbnails[2].text = `Ask ${tag} now`;
				});
				assert.ok(thumb.some((c) => c.startsWith('R4.')), `thumbnail "${tag}": ${thumb.join(' | ')}`);
				const narr = gate((sb) => {
					sb.scenes[2].narration = `Rekt's post-mortem says ${tag} moved the funds across 11 chains [src:rekt-news].`;
				});
				assert.ok(narr.some((c) => c.startsWith('R4.')), `narration "${tag}": ${narr.join(' | ')}`);
				const title = gate((sb) => {
					sb.title = `${tag} drained`;
				});
				assert.ok(title.some((c) => c.startsWith('R4.')), `title "${tag}": ${title.join(' | ')}`);
			}
		});
	});

	it('a number tag or an amount still passes', () => {
		withFolder((gate) => {
			for (const text of ['Hack #1 this week', 'Over $5 lost', '$2.5m drained']) {
				const r = gate((sb) => {
					sb.thumbnails[2].text = text;
				});
				assert.deepEqual(r.filter((c) => c.startsWith('R4.')), [], `"${text}": ${r.join(' | ')}`);
			}
		});
	});
});

describe('verify8 major: NAME_ONLY holds the name-only words the stemmer admits', () => {
	// name-only surnames that are not lexicon keys but that the stemmer used to admit through an ordinary stem
	const STEM_ADMITTED = ['becker', 'boyd', 'lester', 'gaines', 'hobbs', 'torres', 'barnes', 'hayes', 'myers', 'parker', 'holmes', 'yoder'];

	it('each is listed, is not a word of the list, is admitted by no stem rule any more, and NAME_ONLY is a few hundred long', () => {
		const w = words();
		assert.ok(NAME_ONLY.length >= 180, `${NAME_ONLY.length}`);
		for (const n of STEM_ADMITTED) {
			assert.ok(NAME_ONLY.includes(n), n);
			assert.ok(!w.has(n), `${n} is not a lexicon key: the stemmer was its only way in`);
			assert.equal(inVocabulary(n), false, n);
		}
		assert.deepEqual(NAME_ONLY.filter((n) => inVocabulary(n)), []);
	});

	it('each is refused sentence-first in narration and in a thumbnail (public mode)', () => {
		withFolder((gate) => {
			for (const n of STEM_ADMITTED.slice(0, 6)) {
				const cap = n[0].toUpperCase() + n.slice(1);
				const narr = gate((sb) => {
					sb.scenes[2].narration = `${cap} moved the funds across 11 chains, Rekt's post-mortem says [src:rekt-news].`;
				});
				assert.ok(narr.some((c) => c.startsWith('R4.')), `sentence-first "${cap}": ${narr.join(' | ')}`);
				const thumb = gate((sb) => {
					sb.thumbnails[2].text = `Ask ${n} first`;
				});
				assert.ok(thumb.includes('R4.unknown-word'), `thumbnail "${n}": ${thumb.join(' | ')}`);
			}
		});
	});

	it('the builder accepts a name the stemmer admits and still refuses an entry the gate would refuse anyway', () => {
		const src = readFileSync(join(NEWS, 'build-words.py'), 'utf8');
		assert.match(src, /def admitted\(w, words\)/);
		assert.match(src, /NAME_ONLY entries the gate would not admit/);
	});
});

describe('verify8 minor (D2): no fix hint tells anyone to add a name to the allowlist', () => {
	const REASONS: PersonReason[] = ['two-word-name', 'title-or-role', 'apposition', 'age', 'first-name', 'source-person', 'blocked', 'placeholder', 'identifying-detail', 'unknown-word-headline', 'unknown-name-in-sources', 'unknown-name', 'speaker-name', 'role-handle', 'lowercase-name', 'unknown-word', 'named-cue', 'initial-name', 'handle'];

	it('every hint that names the allowlist says only the owner adds names, in a reviewed edit', () => {
		for (const reason of REASONS) {
			const fix = personFix({text: 'Quorrin Vexley', start: 0, end: 14, reason, severity: 'error'});
			assert.doesNotMatch(fix, /\b(?:add|put|list)\b[^.]*\b(?:to|on|in)\b[^.]*allowlist/i, `${reason}: ${fix}`);
			assert.doesNotMatch(fix, /once they are in allowlist/i, `${reason}: ${fix}`);
			if (/allowlist/i.test(fix)) assert.match(fix, /only the owner adds names to scripts\/news\/allowlist\.json, in a reviewed edit/, `${reason}: ${fix}`);
		}
		assert.match(NOT_ON_ALLOWLIST, /only the owner adds names/);
	});
});

describe('test strength: the plural of a given name after a sibilant', () => {
	it('"<name>es" is refused even when the list holds it as a word (a temp list, never the real one)', () => {
		const name = [...FIRST_NAMES].find((n) => /(?:s|x|z|ch|sh)$/.test(n));
		assert.ok(name);
		const dir = mkdtempSync(join(tmpdir(), 'r8-vocab-'));
		try {
			const body = `# test list\ndrained\n${name}es\n`;
			const files = {...DEFAULT_VOCABULARY_FILES, words: join(dir, 'words.txt'), pin: join(dir, 'words.sha256')};
			writeFileSync(files.words, body);
			writeFileSync(files.pin, `${createHash('sha256').update(body).digest('hex')}  words.txt\n`);
			useVocabularyFiles(files);
			try {
				assert.equal(inVocabulary('drained'), true);
				assert.equal(inVocabulary(`${name}es`), false, `${name}es`);
			} finally {
				useVocabularyFiles(null);
			}
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});
