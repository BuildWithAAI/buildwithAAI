/**
 * Public-copy repair, round 2 (news gate half): every storyboard-own id has a fixed numbered form, a pointer to a scene
 * or a source must name one of the storyboard's own, and an analysis opportunity is a closed code. A writer copying from
 * a WRITER.md full of source text can no longer put a lower-case name slug into a committed id. Every name here is made
 * up (Quorrin Vexley).
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {storyboardFieldCheck} from '../lib/storyboard-fields.ts';

const GOOD = join(import.meta.dirname, '..', 'fixtures', 'zoora-security', 'good-fixtureswap-drain', 'storyboard.json');
type SB = {scenes: Array<Record<string, any>>; shorts: Array<Record<string, any>>; thumbnails: Array<Record<string, any>>; analysis: Array<Record<string, any>>};
const base = () => JSON.parse(readFileSync(GOOD, 'utf8')) as SB;
const ids = (sb: unknown) => storyboardFieldCheck(sb).problems.filter((p) => p.rule === 'id').map((p) => p.path);

describe('R4b fixed id forms (repair round 2)', () => {
	it('the good fixture passes', () => {
		assert.deepEqual(ids(base()), []);
	});
	it('a name slug as a scene, short, thumbnail or analysis id fails', () => {
		const cases: Array<[(sb: SB) => void, string]> = [
			[(sb) => (sb.scenes[1].id = 'quorrin-vexley-arrest'), 'scenes[1].id'],
			[(sb) => (sb.shorts[0].id = 'vexley-short'), 'shorts[0].id'],
			[(sb) => (sb.thumbnails[0].id = 'vexley'), 'thumbnails[0].id'],
			[(sb) => (sb.analysis[0].id = 'vexley-wallet-trace'), 'analysis[0].id'],
		];
		for (const [mutate, path] of cases) {
			const sb = base();
			mutate(sb);
			assert.ok(ids(sb).includes(path), `${path}: ${JSON.stringify(ids(sb))}`);
		}
	});
	it('a pointer must name a scene or source of the storyboard', () => {
		const sb = base();
		sb.shorts[0].sceneIds = [...sb.shorts[0].sceneIds, 'quorrin-vexley'];
		sb.analysis[0].sceneIds = ['s99'];
		sb.analysis[0].sourceIds = ['vexley-blog'];
		assert.deepEqual(ids(sb).sort(), ['analysis[0].sceneIds[0]', 'analysis[0].sourceIds[0]', `shorts[0].sceneIds[${sb.shorts[0].sceneIds.length - 1}]`].sort());
	});
	it('an analysis opportunity is a closed code', () => {
		const ok = base();
		ok.analysis[0].opportunity = 's3-figures';
		assert.deepEqual(ids(ok), []);
		ok.analysis[0].opportunity = 'tracker-30d';
		assert.deepEqual(ids(ok), []);
		const bad = base();
		bad.analysis[0].opportunity = 'vexley-wallet-trace';
		assert.deepEqual(ids(bad), ['analysis[0].opportunity']);
	});
});
