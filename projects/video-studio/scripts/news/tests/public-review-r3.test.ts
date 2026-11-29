/**
 * Public-copy review, round 3 (news gate half, verify3:code): R4b walks EVERY leaf and EVERY key of the committed
 * storyboard, not only its string values. A key is published like any value, so a name in a key fails whatever the
 * value is; a number, boolean or null sits only where the table lists it; onScreen and showUi keys are closed sets.
 * Every name here is made up (Quorrin Vexley, Marlowfen Labs).
 */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {publicIncidentIdOk} from '../../daily/lib/public-brief.ts';
import {runGate} from '../lib/run.ts';
import {ONSCREEN_KEYS, storyboardFieldCheck} from '../lib/storyboard-fields.ts';

const GOOD = join(import.meta.dirname, '..', 'fixtures', 'zoora-security', 'good-fixtureswap-drain', 'storyboard.json');
type J = Record<string, any>;
const base = () => JSON.parse(readFileSync(GOOD, 'utf8')) as J;
const check = (sb: unknown) => storyboardFieldCheck(sb, {incidentIds: (sb as J).news?.incidentIds ?? [], idOk: (id) => publicIncidentIdOk(id), slug: (sb as J).slug}).problems;
const at = (sb: unknown) => check(sb).map((p) => `${p.rule}:${p.path}`);

describe('R4b: every key and every leaf (repair round 3)', () => {
	it('the good fixture passes', () => {
		assert.deepEqual(at(base()), []);
	});
	it('a name in a top-level key fails, whatever its value (number, boolean, null, empty object or list)', () => {
		for (const v of [1, true, null, {}, [], 'x']) {
			const sb = base();
			sb['Quorrin Vexley'] = v;
			assert.ok(at(sb).some((p) => p === 'unknown-field:Quorrin Vexley'), `${JSON.stringify(v)}: ${at(sb).join(' | ')}`);
		}
		const camel = base();
		camel.quorrinVexley = 1;
		assert.deepEqual(at(camel), ['unknown-field:quorrinVexley'], 'a name-shaped key that is a plain identifier fails too');
		const nested = base();
		nested.scenes[0].quorrinVexleyNote = true;
		assert.deepEqual(at(nested), ['unknown-field:scenes[0].quorrinVexleyNote']);
	});
	it('a name in an onScreen key fails, whatever its value; only the keys the show reads are allowed', () => {
		for (const v of ['Funds moved', 3, ['a'], {}]) {
			const sb = base();
			sb.scenes[0].onScreen = {...(sb.scenes[0].onScreen ?? {}), 'quorrin-vexley': v};
			assert.ok(at(sb).includes('unknown-field:scenes[0].onScreen.quorrin-vexley'), JSON.stringify(v));
			const plain = base();
			plain.scenes[0].onScreen = {...(plain.scenes[0].onScreen ?? {}), marlowfenLabs: v};
			assert.ok(at(plain).includes('unknown-field:scenes[0].onScreen.marlowfenLabs'), JSON.stringify(v));
		}
		const ok = base();
		ok.scenes[0].onScreen = Object.fromEntries(ONSCREEN_KEYS.map((k) => [k, 'Funds moved']));
		assert.ok(!at(ok).some((p) => p.includes('onScreen')), at(ok).join(' | '));
	});
	it('a name in a showUi key fails; a show label key passes', () => {
		const sb = base();
		sb.showUi = {'Quorrin Vexley': 'Live', marlowfenLabs: 'Live'};
		assert.deepEqual(at(sb).sort(), ['unknown-field:showUi.Quorrin Vexley', 'unknown-field:showUi.marlowfenLabs']);
		const ok = base();
		ok.showUi = {howItWorked: 'How it worked', tagHack: 'INCIDENT'};
		assert.deepEqual(at(ok), []);
	});
	it('a number, boolean or null sits only where the table lists that type', () => {
		const num = base();
		num.scenes[0].narration = 5;
		assert.ok(at(num).includes('unknown-field:scenes[0].narration'));
		const nul = base();
		nul.title = null;
		assert.ok(at(nul).includes('unknown-field:title'));
		const bool = base();
		bool.version = true;
		assert.ok(at(bool).includes('unknown-field:version'));
		const ok = base();
		ok.scenes[0].minDurationSec = 4;
		ok.scenes[0].badger = {present: true, reaction: 'judge'};
		assert.deepEqual(at(ok), []);
	});
});

describe('the public gate (check-public\'s storyboard check) refuses the same keys (verify3:code probe)', () => {
	it('the committed proof folder: a name in a key (number value), in an onScreen key and in a showUi key all fail', () => {
		const studio = join(import.meta.dirname, '..', '..', '..');
		const dir = mkdtempSync(join(tmpdir(), 'r4b-keys-'));
		const slug = '2026-11-24-binance';
		try {
			cpSync(join(studio, 'content', 'zoora-security', slug), join(dir, slug), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
			const gate = () => runGate({slug, studioRoot: studio, contentRoot: dir, outDir: null, mode: 'public', generalGate: 'off'}).result.findings.filter((f) => f.severity === 'error').map((f) => `${f.code}@${f.where.surface}`);
			assert.deepEqual(gate(), [], 'the committed copy passes');
			const sbPath = join(dir, slug, 'storyboard.json');
			const sb = JSON.parse(readFileSync(sbPath, 'utf8')) as J;
			writeFileSync(sbPath, JSON.stringify({...sb, 'Quorrin Vexley': 1, scenes: sb.scenes.map((s: J, i: number) => (i === 0 ? {...s, quorrinVexleyNote: true, onScreen: {...(s.onScreen ?? {}), 'quorrin-vexley': 'Funds moved'}} : s)), showUi: {'Quorrin Vexley': 'Live'}}));
			const errs = gate();
			for (const want of ['R4b.unknown-field@Quorrin Vexley', 'R4b.unknown-field@scenes[0].quorrinVexleyNote', 'R4b.unknown-field@scenes[0].onScreen.quorrin-vexley', 'R4b.unknown-field@showUi.Quorrin Vexley']) assert.ok(errs.includes(want), `${want} in ${errs.join(' | ')}`);
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});
