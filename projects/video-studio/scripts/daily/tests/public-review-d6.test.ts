/**
 * Decision D6, the daily's half: every TS reader names exactly the rows the radar names in its public copy. A subject
 * is named only with the radar's structured-record basis ("structuredRecord") and an exact allowlist string; the
 * pre-D6 basis "allowlist", a missing basis or any other value names nothing, in a public copy, in a full file and in
 * the public brief. A crypto-news story is never named, whatever an old full file says. Every name here is made up
 * (FixtureSwap is a test-allowlist entry; Marlowfen is on no list).
 */
import {strict as assert} from 'node:assert';
import {describe, it} from 'node:test';
import {publicBrief, SUBJECT_BASIS, subjectOk, validatePublicBrief} from '../lib/public-brief.ts';
import {incidentName, incidentTitle, publicToRadarFile, storyAsIncident, subjectKnown} from '../lib/radar.ts';
import type {DailyBrief} from '../lib/types.ts';
import {DATE, fakeExec, fixtureSwap, NOW, publicRadarFile, seedRadarDay, tempRoot} from './helpers.ts';
import {runPrepare} from '../lib/prepare.ts';
import {publicBriefAsBrief} from '../../news/lib/run.ts';
import {story} from './news-lane-helpers.ts';

type J = Record<string, any>;

describe('D6: the basis is "structuredRecord", nothing else', () => {
	it('the constant is the radar\'s basis', () => assert.equal(SUBJECT_BASIS, 'structuredRecord'));

	it('a public copy row names its subject only with the structured-record basis', () => {
		const pub = publicRadarFile([{id: '2026-11-23-fixtureswap', subject: 'FixtureSwap', refs: [{id: 'defillama-hacks', ref: 'defillama-hacks@2026-11-23', publisher: 'DefiLlama', kind: 'structured'}]}]) as J;
		const read = (basis: unknown) => {
			const doc = structuredClone(pub);
			if (basis === undefined) delete doc.top[0].subjectBasis;
			else doc.top[0].subjectBasis = basis;
			const r = publicToRadarFile(doc, DATE);
			assert.ok(r.ok, r.ok ? '' : r.error);
			return r.ok ? r.file.top[0] : null;
		};
		const named = read('structuredRecord');
		assert.ok(named && subjectKnown(named), 'the control: named');
		for (const basis of ['allowlist', 'record', undefined, null, 'StructuredRecord']) {
			const row = read(basis);
			assert.ok(row && !subjectKnown(row), String(basis));
			assert.ok(row && !incidentName(row).includes('FixtureSwap') && !incidentTitle(row).includes('FixtureSwap'), String(basis));
		}
	});

	it('a crypto-news story is never named, even when an old full file says its actors were vetted', () => {
		const st = storyAsIncident({...story(), actorsVetted: true, actorsKnown: true, actors: ['FixtureSwap'], actorsCanonical: ['FixtureSwap']});
		assert.ok(st);
		assert.equal(subjectKnown(st), false);
		assert.deepEqual(st.general?.actors, []);
		assert.ok(!incidentName(st).includes('FixtureSwap'));
	});

	it('the public brief publishes a subject only with the basis the radar wrote; validatePublicBrief refuses "allowlist"', () => {
		const t = tempRoot({news: true});
		try {
			seedRadarDay(t.root);
			const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const brief = r.brief as DailyBrief;
			assert.equal(brief.incident.subjectBasis, 'structuredRecord', 'prepare writes the radar basis');
			const named = publicBrief(brief);
			assert.ok(named.incident.subject, 'the control: named');
			assert.equal(named.incident.subjectBasis, 'structuredRecord');
			const {subjectBasis: _drop, ...noBasis} = brief.incident;
			assert.equal(publicBrief({...brief, incident: noBasis} as DailyBrief).incident.subject, null, 'no basis: withheld');
			assert.equal(publicBrief({...brief, incident: {...brief.incident, subjectBasis: 'allowlist' as never}}).incident.subject, null, 'the pre-D6 basis: withheld');
			const pre = {...named, incident: {...named.incident, subjectBasis: 'allowlist'}};
			assert.ok(validatePublicBrief(pre).some((p) => p.startsWith('incident.subjectBasis:')));
			// D8: the texts the daily writes for the writer to copy (analysis methods and details) carry no camelCase word
			// the public gate would refuse (the figures method said "the radar's reportedLosses" before D8)
			const figures = brief.analysisOpportunities.find((o) => o.id === 'figures');
			assert.ok(figures?.method, 'the figures template is offered (the check is not vacuous)');
			for (const o of brief.analysisOpportunities)
				for (const text of [o.method ?? '', o.detail ?? '']) assert.deepEqual(text.split(/\s+/).filter((w) => /\p{Ll}\p{Lu}/u.test(w) && !((x) => x === 'DefiLlama' || subjectOk(x))(w.replace(/[.,;:)]+$/, '').replace(/['’]s$/, ''))), [], `${o.id}: ${text}`);
		} finally {
			t.cleanup();
		}
	});

	it('the news gate reads a public brief\'s subject as known only with the structured-record basis', () => {
		const pb = (basis: unknown) => publicBriefAsBrief({schema: 'zoora-security/daily-brief-public@1', slug: '2026-11-24-binance', incident: {id: '2026-10-29-binance', subject: 'Binance', ...(basis === undefined ? {} : {subjectBasis: basis}), status: 'confirmed', dateUtc: '2026-10-29'}, sources: []}) as J;
		assert.equal(pb('structuredRecord').incidents[0].name, 'Binance');
		for (const basis of ['allowlist', 'record', undefined]) {
			assert.equal(pb(basis).incidents[0].name, 'subject withheld', String(basis));
			assert.equal(pb(basis).incidents[0].nameKnown, false, String(basis));
		}
	});

	it('fixtureSwap() from the helpers is a structured-record row (the fixtures follow D6)', () => {
		assert.equal(fixtureSwap().subjectBasis, 'structuredRecord');
	});
});
