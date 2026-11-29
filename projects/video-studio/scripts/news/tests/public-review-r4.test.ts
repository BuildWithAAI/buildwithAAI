/**
 * Public-copy review, round 4 (news gate half).
 *
 *  - blocking (verify4): the public-mode R4 that check-public runs passed any capitalised run that ends in an
 *    organisation word ("Quorrin Vexley Capital", "Marlowfen Labs", "Vexley Wallet") and any handle- or ENS-shaped
 *    token ("qvexley99", "sablewick.eth"). P2: a name is public only as an exact allowlist entry, so in public mode
 *    those are refused unless the allowlist matched them.
 *  - major (verify4): R4b's key check had no test that fails without it: an unknown plain-identifier key holding {} or []
 *    is caught only by that check.
 *
 * Every name here is made up (Quorrin Vexley, Marlowfen Labs, Vexley Wallet, sablewick, qvexley99, Zentrix).
 */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {publicIncidentIdOk} from '../../daily/lib/public-brief.ts';
import {runGate} from '../lib/run.ts';
import {storyboardFieldCheck} from '../lib/storyboard-fields.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';

/** The committed proof folder copied to a temp dir; gate(narration) runs the public-mode gate with scene 2 replaced. */
const withFolder = (fn: (gate: (narration: string, mode?: 'public' | 'full') => string[]) => void) => {
	const dir = mkdtempSync(join(tmpdir(), 'r4-public-names-'));
	try {
		cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
		const sbPath = join(dir, SLUG, 'storyboard.json');
		const original = readFileSync(sbPath, 'utf8');
		fn((narration) => {
			const sb = JSON.parse(original) as J;
			sb.scenes[1].narration = narration;
			writeFileSync(sbPath, JSON.stringify(sb));
			return runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings
				.filter((f) => f.severity === 'error' && f.rule === 'R4')
				.map((f) => f.code);
		});
	} finally {
		rmSync(dir, {recursive: true, force: true});
	}
};

describe('public-mode R4: a name is public only as an exact allowlist entry (verify4 blocking)', () => {
	it('an organisation-shaped name off the allowlist is refused', () => {
		withFolder((gate) => {
			assert.deepEqual(gate('Binance lost funds [src:defillama-hacks].'), [], 'an allowlisted name passes');
			for (const name of ['Quorrin Vexley Capital', 'Quorrin Vexley Foundation', 'Vexley Wallet', 'Marlowfen Labs', 'Marlowfen Fund', 'Quorrin Labs', 'Vexley Capital']) {
				const errs = gate(`${name} lost funds, DefiLlama lists [src:defillama-hacks].`);
				assert.ok(errs.includes('R4.unknown-name'), `${name}: ${errs.join(' | ')}`);
			}
		});
	});
	it('a handle- or ENS-shaped token off the allowlist is refused; numbers, units, versions and acronyms are not', () => {
		withFolder((gate) => {
			for (const name of ['sablewick.eth', 'qvexley99', 'qv_2', 'Sable.Wick']) {
				const errs = gate(`The wallet ${name} lost funds, DefiLlama lists [src:defillama-hacks].`);
				assert.ok(errs.includes('R4.handle'), `${name}: ${errs.join(' | ')}`);
			}
			assert.deepEqual(gate('Binance lost {$3.5 million|three point five million dollars} in 24h on an L2, an ERC-20 v2 bug, says the U.S. 2FA note [src:defillama-hacks].'), []);
		});
	});
});

const GOOD = join(import.meta.dirname, '..', 'fixtures', 'zoora-security', 'good-fixtureswap-drain', 'storyboard.json');
const base = () => JSON.parse(readFileSync(GOOD, 'utf8')) as J;
const at = (sb: J) => storyboardFieldCheck(sb, {incidentIds: sb.news?.incidentIds ?? [], idOk: (id) => publicIncidentIdOk(id), slug: sb.slug}).problems.map((p) => `${p.rule}:${p.path}`);

describe('R4b: an unknown plain key holding {} or [] (verify4 major: the key check alone catches it)', () => {
	it('at the top level, in a scene and under news', () => {
		assert.deepEqual(at(base()), []);
		for (const v of [{}, []]) {
			const top = base();
			top.QuorrinVexley = v;
			assert.deepEqual(at(top), ['unknown-field:QuorrinVexley'], JSON.stringify(v));
			const scene = base();
			scene.scenes[0].QuorrinVexley = v;
			assert.deepEqual(at(scene), ['unknown-field:scenes[0].QuorrinVexley'], JSON.stringify(v));
			const news = base();
			news.news.QuorrinVexley = v;
			assert.deepEqual(at(news), ['unknown-field:news.QuorrinVexley'], JSON.stringify(v));
		}
	});
	it('a key with a space (not a plain identifier) holding {} fails at its own path', () => {
		const sb = base();
		sb.scenes[0]['Quorrin Vexley'] = {};
		assert.ok(at(sb).some((p) => p === 'unknown-field:scenes[0].Quorrin Vexley'), at(sb).join(' | '));
		// the shape rule itself (KEY_SHAPE), not only the field table, refuses it
		const problems = storyboardFieldCheck(sb, {incidentIds: sb.news?.incidentIds ?? [], idOk: (id) => publicIncidentIdOk(id), slug: sb.slug}).problems;
		assert.ok(problems.some((p) => p.path === 'scenes[0].Quorrin Vexley' && p.message.includes('is not a plain field name')), problems.map((p) => p.message).join(' | '));
	});
});
