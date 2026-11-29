import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {describe, it} from 'node:test';
import {buildBrief} from './brief.ts';
import {checkRadar, type Radar} from './radar.ts';
import {renderEmailHtml, renderMarkdown} from './render.ts';
import {loadAllowlist, makeAllow, type NameAllow} from './safety.ts';

// Public copy, decision D6: the radar names a subject only when a structured organisation record backs it (subjectVetted,
// subjectBasis "structuredRecord", the allowlist spelling in subjectCanonical). The Threat Brief names exactly those rows
// and names every other row by its type, in the incident name, the short name, the subject line and the corrections.
// Every name here is made up (Marlowfen Labs, Zentrix, ZTX Exchange).

const fixture = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const NOW = new Date('2026-11-24T10:00:00Z');
const allow: NameAllow = loadAllowlist(fixture('allowlist.json')).allow ?? makeAllow([]);
const raw = JSON.parse(readFileSync(fixture('radar.json'), 'utf8'));

const build = (row: Record<string, unknown>, corrections: unknown[] = []) => {
	const read = checkRadar({...raw, top: [row, ...raw.top.slice(1)], corrections});
	assert.deepEqual(read.errors, []);
	const out = buildBrief(read.radar as Radar, {allow, now: NOW, show: null});
	const shown = out.brief.incidents.find((i) => i.id === row.id);
	assert.ok(shown, 'the row is a candidate (the test is not vacuous)');
	const text = `${renderMarkdown(out.brief)}\n${renderEmailHtml(out.brief)}\n${out.brief.subject}\n${out.brief.preview}\n${JSON.stringify(out.brief)}`;
	return {shown, text, brief: out.brief};
};

describe('D6: the Threat Brief names a row only when the radar backs the name with a structured record', () => {
	const first = raw.top[0] as Record<string, unknown>;
	const unbacked = {...first, protocol: 'Marlowfen Labs', title: 'Marlowfen Labs: exploit'};

	it('the control: a row with the structured-record basis keeps its name', () => {
		const {shown} = build({...unbacked, subjectVetted: true, subjectBasis: 'structuredRecord', subjectCanonical: 'Marlowfen Labs'});
		assert.equal(shown.protocol, 'Marlowfen Labs');
	});

	for (const [label, over] of [
		['no basis (a news-only row)', {subjectVetted: false, subjectBasis: null, subjectCanonical: null}],
		['the pre-D6 basis "allowlist"', {subjectVetted: true, subjectBasis: 'allowlist', subjectCanonical: 'Marlowfen Labs'}],
		['a misspelt basis', {subjectVetted: true, subjectBasis: 'structuredrecord', subjectCanonical: 'Marlowfen Labs'}],
		['the basis without subjectVetted', {subjectVetted: false, subjectBasis: 'structuredRecord', subjectCanonical: 'Marlowfen Labs'}],
	] as const) {
		it(`${label}: named by its type, and the name is nowhere in the email`, () => {
			const {shown, text} = build({...unbacked, ...over});
			assert.notEqual(shown.protocol, 'Marlowfen Labs');
			assert.match(shown.name, /, reported by /);
			assert.ok(!/Marlowfen/i.test(text), 'the unbacked name never reaches the email');
		});
	}

	it('a named row is printed with the allowlist spelling, never a stored protocol that differs (verify11 B04)', () => {
		const correction = {incidentId: first.id, protocol: 'ZTX Exchange', previousRadarDate: '2026-11-23', changes: ['status developing -> confirmed']};
		const {shown, text, brief} = build({...unbacked, protocol: 'ZTX Exchange', title: 'Zentrix: exploit', subjectVetted: true, subjectBasis: 'structuredRecord', subjectCanonical: 'Zentrix'}, [correction]);
		assert.equal(shown.protocol, 'Zentrix');
		assert.ok(brief.corrections.some((c) => c.startsWith('Zentrix: status changed')), JSON.stringify(brief.corrections));
		assert.ok(!/ZTX/.test(text), 'the stored protocol never reaches the email');
	});

	it('a correction about a row the radar does not name uses its type, never the stored protocol', () => {
		const correction = {incidentId: first.id, protocol: 'Marlowfen Labs', previousRadarDate: '2026-11-23', changes: ['status developing -> confirmed']};
		const named = build({...unbacked, subjectVetted: true, subjectBasis: 'structuredRecord', subjectCanonical: 'Marlowfen Labs'}, [correction]);
		assert.ok(named.brief.corrections.some((c) => c.startsWith('Marlowfen Labs: status changed')), JSON.stringify(named.brief.corrections));
		const withheld = build({...unbacked, subjectVetted: false, subjectBasis: null, subjectCanonical: null}, [correction]);
		assert.ok(withheld.brief.corrections.some((c) => /status changed from developing to confirmed/.test(c)), JSON.stringify(withheld.brief.corrections));
		assert.ok(!/Marlowfen/i.test(withheld.text), 'the correction does not print the stored protocol');
	});
});
