/**
 * Public-copy review, round 7 (verify7), news gate half:
 *  - D3(b): every name D3 gives as an example (logan, madison, victoria, johnson, jones, lewis, nelson, wright, lee) is
 *    out of the public vocabulary, and so are the plurals of the refused names ("the carters", "madisons"); "-es" only
 *    after a sibilant, so "times" stays a word.
 *  - The gate refuses those names sentence-first, in a thumbnail and in a short title (public mode).
 *  - The allowlist input error no longer invites an edit of the allowlist; the vocabulary message says where misaki
 *    comes from (scripts/voice/requirements.txt, which the base voice install reads).
 * Every name here is made up or one of the D3 examples.
 */
import {strict as assert} from 'node:assert';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {inVocabulary, VOCABULARY_FIX} from '../lib/names.ts';
import {runGate} from '../lib/run.ts';
import {buildContext} from '../lib/context.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';

const gate = (edit: (sb: J) => void): string[] => {
	const dir = mkdtempSync(join(tmpdir(), 'r7-public-names-'));
	try {
		cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
		const sbPath = join(dir, SLUG, 'storyboard.json');
		const sb = JSON.parse(readFileSync(sbPath, 'utf8')) as J;
		edit(sb);
		writeFileSync(sbPath, JSON.stringify(sb));
		return runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings.filter((f) => f.severity === 'error').map((f) => f.code);
	} finally {
		rmSync(dir, {recursive: true, force: true});
	}
};

describe('D3(b): the example names and their plurals are refused (verify7 major)', () => {
	it('every name D3 names is out of the vocabulary', () => {
		for (const n of ['logan', 'madison', 'victoria', 'johnson', 'jones', 'lewis', 'nelson', 'wright', 'lee']) assert.equal(inVocabulary(n), false, n);
	});

	it('the plurals of refused names are refused; an ordinary word that only looks like one is not', () => {
		for (const n of ['carters', 'lees', 'madisons', 'victorias', 'logans', 'johnsons', 'nelsons', 'wrights']) assert.equal(inVocabulary(n), false, n);
		for (const w of ['times', 'drained', 'wallets', 'banks', 'marks']) assert.equal(inVocabulary(w), true, w);
	});

	it('the gate refuses them sentence-first, in a thumbnail and in a short title', () => {
		assert.deepEqual(gate(() => {}), [], 'the committed storyboard passes');
		const cases: Array<[string, (sb: J) => void]> = [
			['sentence-first', (sb) => (sb.scenes[1].narration = `Madison moved the funds across chains. ${sb.scenes[1].narration}`)],
			['narration', (sb) => (sb.scenes[1].narration = `${sb.scenes[1].narration} Then the carters moved the funds.`)],
			['thumbnail', (sb) => (sb.thumbnails[2].text = 'Ask victoria first')],
			['short title', (sb) => (sb.shorts[0].title = 'victoria lost her savings')],
		];
		for (const [label, edit] of cases) {
			const codes = gate(edit);
			assert.ok(codes.includes('R4.unknown-word'), `${label}: ${codes.join(' | ')}`);
		}
	});
});

describe('fix hints and messages (verify7 minors and blocking)', () => {
	it('an allowlist that fails validation says restore it; only the owner edits it', () => {
		const ctx = buildContext({allowlist: {organisations: 'not a list'}} as never);
		const f = ctx.findings.find((x) => x.code === 'INPUT.allowlist');
		assert.ok(f, JSON.stringify(ctx.findings.slice(0, 3)));
		assert.match(f.fix ?? '', /restore it \(git checkout -- scripts\/news\/allowlist\.json\)\. Only the owner edits it, in a reviewed edit\./);
		assert.ok(!/^Fix scripts\/news\/allowlist\.json/.test(f.fix ?? ''));
	});

	it('the vocabulary message names the base requirements that install misaki', () => {
		assert.match(VOCABULARY_FIX, /scripts\/voice\/requirements\.txt/);
		const req = readFileSync(join(STUDIO, 'scripts', 'voice', 'requirements.txt'), 'utf8');
		assert.match(req, /^misaki==0\.7\.4$/m, 'misaki is in the base install (setup.sh with VOICE_SKIP_CJK=1 reads only this file)');
		assert.match(req, /^regex==/m);
	});
});
