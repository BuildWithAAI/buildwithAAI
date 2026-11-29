import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {describe, it} from 'node:test';
import {buildBrief} from './brief.ts';
import {checkRadar, type Radar} from './radar.ts';
import {loadAllowlist, makeAllow, type NameAllow} from './safety.ts';

// Public-copy review, round 4 (verify4 minor): a row the radar's public copy omits as about a person (publicOmit) is
// never a Threat Brief candidate, as it is never a video (P4). Every name here is made up.

const fixture = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const NOW = new Date('2026-11-24T10:00:00Z');
const allow: NameAllow = loadAllowlist(fixture('allowlist.json')).allow ?? makeAllow([]);
const raw = JSON.parse(readFileSync(fixture('radar.json'), 'utf8'));

describe('publicOmit rows are never in the Threat Brief (verify4 minor)', () => {
	it('the marked row is left out with a note; unmarked, the same row is picked', () => {
		const first = raw.top[0];
		assert.ok(first && typeof first.id === 'string');
		const pick = (row: Record<string, unknown>) => {
			const read = checkRadar({...raw, top: [row, ...raw.top.slice(1)]});
			assert.deepEqual(read.errors, []);
			return buildBrief(read.radar as Radar, {allow, now: NOW, show: null});
		};
		const plain = pick(first);
		assert.ok(plain.brief.incidents.some((i) => i.id === first.id), 'unmarked, the row is a candidate (the test is not vacuous)');
		for (const why of ['personRecord', 'personRisk', 'personHeld']) {
			const marked = pick({...first, publicOmit: why});
			assert.ok(!marked.brief.incidents.some((i) => i.id === first.id), why);
			assert.ok(marked.notes.includes('a row the radar marks as about a person (its public copy omits it) was left out; its id and name are not shown'), why);
			// D1 (repair round 7): a person row under a vetted name keeps that name in its id: never printed, in the
			// notes or in the brief
			const name = String(first.protocol ?? first.subjectCanonical ?? '');
			for (const text of [...marked.notes, JSON.stringify(marked.brief)]) {
				assert.ok(!text.includes(first.id), why);
				if (name) assert.ok(!text.toLowerCase().includes(name.toLowerCase()), `${why}: the vetted name`);
			}
		}
	});
});
