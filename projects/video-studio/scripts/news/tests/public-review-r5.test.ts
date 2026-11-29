/**
 * Public-copy review, round 5 (news gate half). Both blocking findings of verify5:
 *
 *  - a bare lower-case handle ("tbrenning") passed every gate in narration and in a thumbnail, cued or not;
 *  - public mode passed a sentence-first unknown capitalised word, an all-caps unknown word, a sentence-first
 *    possessive, an initial plus a surname, and a lower-case handle after "known as" / "named".
 *
 * Public mode is now default-deny (P1): every word must be an allowlist match, a registered outlet, a number, unit or
 * version, or a word of the closed vocabulary (scripts/news/words.txt); a word after a naming cue and an initial plus a
 * name are refused outright. Every name here is made up (Quorrin Vexley, tbrenning, sablewick).
 */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {inVocabulary} from '../lib/names.ts';
import {runGate} from '../lib/run.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';

/** The committed proof folder in a temp dir; gate(edit) runs the public-mode gate on the edited storyboard. */
const withFolder = (fn: (gate: (edit: (sb: J) => void) => string[]) => void) => {
	const dir = mkdtempSync(join(tmpdir(), 'r5-public-names-'));
	try {
		cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
		const sbPath = join(dir, SLUG, 'storyboard.json');
		const original = readFileSync(sbPath, 'utf8');
		fn((edit) => {
			const sb = JSON.parse(original) as J;
			edit(sb);
			writeFileSync(sbPath, JSON.stringify(sb));
			return runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings
				.filter((f) => f.severity === 'error' && f.rule === 'R4')
				.map((f) => f.code);
		});
	} finally {
		rmSync(dir, {recursive: true, force: true});
	}
};

describe('public mode is default-deny for names (verify5 blocking)', () => {
	it('the committed storyboard still passes', () => {
		withFolder((gate) => assert.deepEqual(gate(() => {}), []));
	});

	it('a bare lower-case handle in narration and in a thumbnail is refused (repro of the verify5 storyboard)', () => {
		withFolder((gate) => {
			const narr = gate((sb) => {
				sb.scenes[4].narration = "Badger's red flag: a recruiter named tbrenning who wants you to run their code.";
			});
			assert.ok(narr.some((c) => c === 'R4.named-cue' || c === 'R4.unknown-word'), narr.join(' | '));
			const thumb = gate((sb) => {
				sb.thumbnails[1].text = 'Ask tbrenning first';
			});
			assert.ok(thumb.includes('R4.unknown-word'), thumb.join(' | '));
		});
	});

	it('each person-name form the verifier found is refused', () => {
		const sentences = [
			'Quorrin moved the funds after the exploit.',
			'VEXLEY moved the funds.',
			"Quorrin's wallet was drained.",
			'Funds moved to Q. Vexley.',
			'The attacker, known as sablewick, moved the funds.',
			'A user named quorrin lost the funds.',
		];
		withFolder((gate) => {
			for (const s of sentences) {
				const errs = gate((sb) => {
					sb.scenes[1].narration = `${sb.scenes[1].narration} ${s}`;
				});
				assert.ok(errs.length > 0, `passed: ${s}`);
			}
		});
	});

	it('a word after a naming cue is refused even when it is an ordinary word', () => {
		withFolder((gate) => {
			const errs = gate((sb) => {
				sb.scenes[1].narration = `${sb.scenes[1].narration} A trader known as badgerfan lost funds.`;
			});
			assert.ok(errs.includes('R4.named-cue'), errs.join(' | '));
			const smith = gate((sb) => {
				sb.scenes[1].narration = `${sb.scenes[1].narration} A user named smith lost funds.`;
			});
			assert.ok(smith.includes('R4.named-cue'), smith.join(' | '));
		});
	});

	it('an initial and a name is refused even when the name is a dictionary word', () => {
		withFolder((gate) => {
			const errs = gate((sb) => {
				sb.scenes[1].narration = `${sb.scenes[1].narration} Funds moved to Q. Baker.`;
			});
			assert.ok(errs.includes('R4.initial-name'), errs.join(' | '));
			assert.deepEqual(gate((sb) => {
				sb.scenes[1].narration = `${sb.scenes[1].narration} The U.S. Treasury listed it.`;
			}).filter((c) => c === 'R4.initial-name'), [], 'an initialism is not an initial');
		});
	});

	it('the vocabulary takes inflections and refuses names', () => {
		for (const w of ['drained', 'wallets', 'recruiters', 'stopped', 'copied', 'phishing', 'multisig']) assert.ok(inVocabulary(w), w);
		for (const w of ['quorrin', 'vexley', 'tbrenning', 'sablewick', 'john', 'elon']) assert.ok(!inVocabulary(w), w);
	});
});
