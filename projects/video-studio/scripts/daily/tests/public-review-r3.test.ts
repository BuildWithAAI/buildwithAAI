/**
 * Repair round 3 of the public copy (verify3:day-two, verify3:leak, verify3:code), the daily and weekly side.
 * Every name here is made up (Zentrix, Quorrin Vexley, Marlowfen Labs, Ostrova Pool, Example Wire ...).
 */
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {correctionCandidates} from '../lib/corrections.ts';
import {sameIncident} from '../lib/match.ts';
import {trackerComparison} from '../lib/opportunities.ts';
import {allowlistIdOk, allowlistStoryIdOk, publicIncidentIdOk, publicWeeklyBrief, useStudioRoot, validatePublicBrief} from '../lib/public-brief.ts';
import {runCheckPublic} from '../lib/check-public.ts';
import {loadTrackerRows} from '../lib/history.ts';
import {aboutAPerson, PERSON_REASON, selectCandidates} from '../lib/select.ts';
import type {RadarFile, RadarIncident} from '../lib/types.ts';
import {judge, planRundown, unionWeek, weekRangeOf, type WeekFile} from '../lib/weekly.ts';
import {runWeeklyPrepare} from '../lib/weekly-run.ts';
import {runGate} from '../../news/lib/run.ts';
import {DATE, defillamaCache, fakeExec, fixtureSwap, incident, radarFile, tempRoot, writeJsonFile} from './helpers.ts';
import {realExec} from '../lib/exec.ts';

type J = Record<string, any>;

// ---------------------------------------------------------------------------------------------------------------
// 1. P2: one id test, exactly what the radar's public copy publishes

describe('one public id test (P2, repair round 3)', () => {
	const allow = new Set(['Zentrix', 'Brindlemoor', 'Ethereum', 'Northland']);
	it('accepts neutral ids and ids made only of allowlist slugs; refuses every other name slug', () => {
		for (const id of ['2026-11-24-w20261124-3', 'listed-2026-11-24-2', 'g-2026-11-27-launch-w20261128-4', 'hand-2026-11-24-1', '2026-11-24-zentrix', '2026-11-24-zentrix-2', '2026-11-24-zentrix-and-brindlemoor', 'g-2026-11-27-ethereum-launch', 'g-2026-11-27-ethereum-northland-regulation-2'])
			assert.ok(publicIncidentIdOk(id, allow), id);
		for (const id of ['2026-11-24-quorrin-vexley', '2026-11-24-marlowfen-labs', '2026-11-24-zentrix-quorrin', 'g-2026-11-27-quorrin-vexley-launch', 'g-2026-11-27-ethereum-quorrin-launch', 'g-2026-11-27-ethereum-zentrix-brindlemoor-launch', '2026-11-24-and'])
			assert.ok(!publicIncidentIdOk(id, allow), id);
		assert.ok(allowlistStoryIdOk('g-2026-11-27-ethereum-launch', allow) && !allowlistIdOk('g-2026-11-27-ethereum-launch', allow));
	});
	it('the weekly public brief keeps an allowlisted crypto-news id (no slot), and a record-shaped name becomes its slot', () => {
		const w = publicWeeklyBrief({week: '2026-W48', slug: '2026-11-29-weekly', generatedAt: '2026-11-29T10:00:00Z', rundown: [{incidentId: '2026-11-24-binance', lane: 'crypto', status: 'confirmed'}, {incidentId: 'g-2026-11-27-ethereum-launch', lane: 'general', status: 'confirmed'}, {incidentId: '2026-11-18-marlowfen-capital', lane: 'crypto', status: 'confirmed'}], oneFix: null, sources: []});
		assert.deepEqual(w.rundown.map((r) => r.id), ['2026-11-24-binance', 'g-2026-11-27-ethereum-launch', 'slot-3']);
		assert.deepEqual(validatePublicBrief(w), []);
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 4. a ref is valid only when its source part is a registered outlet id

describe('the public brief accepts only refs of registered outlets (verify3:code major)', () => {
	it('a planted "quorrin-vexley@..." ref fails, in sourceKeys and in a source', () => {
		const t = tempRoot();
		try {
			useStudioRoot(t.root);
			const good = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'content', 'zoora-security', '2026-11-24-binance', 'brief.public.json'), 'utf8')) as J;
			assert.deepEqual(validatePublicBrief(good), []);
			const keys = {...good, incident: {...good.incident, sourceKeys: [...good.incident.sourceKeys, 'quorrin-vexley@2026-11-24T10:00:00Z']}};
			assert.ok(validatePublicBrief(keys).some((p) => p.startsWith('incident.sourceKeys')));
			const rec = {...good, incident: {...good.incident, sourceKeys: ['qvexley-blog@2026-11-24$na']}};
			assert.ok(validatePublicBrief(rec).some((p) => p.startsWith('incident.sourceKeys')));
			const src = {...good, sources: good.sources.map((s: J, i: number) => (i === 0 ? {...s, ref: 'quorrin-vexley@2026-11-24T10:00:00Z'} : s))};
			assert.ok(validatePublicBrief(src).some((p) => p.startsWith('sources[0].ref')));
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 2. the weekly applies the daily's person-row exclusion

const WEEK = weekRangeOf('2026-W48')!;
const NOW = '2026-11-29T12:00:00Z';
const words = (n: number, seed: string) => Array.from({length: n}, (_, i) => `${seed}${i}`).join(' ');
const weekInc = (name: string, o: {score?: number; person?: boolean} = {}): RadarIncident => {
	const day = '2026-11-25';
	const outlets = ['examplewire', 'examplenews', 'examplepost'];
	// each incident its own articles (a shared ref would make the week's union one story)
	const min = String([...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 60).padStart(2, '0');
	const sources: J[] = outlets.map((id, i) => ({id, url: `https://${id}.example.com/${name.toLowerCase()}-${i}`, title: `${name} exploit report ${i}`, excerpt: words(60, `${name.toLowerCase()}${i}w`), publishedUtc: `${day}T0${i + 1}:${min}:00Z`, ref: `${id}@${day}T0${i + 1}:${min}:00Z`, tier: 'B', publisher: `Example Outlet ${i}`, kind: 'news'}));
	// the person row: a tracker member that is a person's record, in the parser's "[named person]" form
	if (o.person) sources.push({id: 'examplecourt', url: 'https://examplecourt.example.com/record-1', title: 'SlowMist Hacked: [named person] (2026-11-25)', excerpt: '[named person] · 2026-11-25 · reported loss $400,000', publishedUtc: null, ref: 'examplecourt@2026-11-25$400000', tier: 'B', publisher: 'Example Court News', kind: 'structured', tracker: true, eventDate: day});
	return incident({id: `${day}-${name.toLowerCase()}`, protocol: name, subjectCanonical: name, title: `${name}: exploit`, type: 'exploit', dateUtc: day, status: 'confirmed', mechanismStatus: 'stated', mechanismKnown: true, lane: 'crypto', chains: ['Ethereum'], sources: sources as never, facts: sources.filter((s) => s.kind === 'news').map((s) => ({text: `${s.publisher} headline:`, sourceId: s.id, url: s.url, quote: s.title, field: 'title'})), score: {total: o.score ?? 70, factors: {recency: {value: 1, weight: 20, points: 20, reason: 'x'}}}, shortReady: {ready: true, missing: []}});
};

describe('the weekly never takes a row about a person (verify3:day-two major)', () => {
	const person = weekInc('FixtureSwap', {score: 99, person: true});
	const others = [weekInc('FixtureLend', {score: 80}), weekInc('FixtureBridge', {score: 75}), weekInc('FixturePhish', {score: 70})];
	const file = (date: string): WeekFile => ({date, path: `radar/${date}.json`, sha256: 'x', sweep: true, file: {...(radarFile([person, ...others], date) as unknown as RadarFile), generatedUtc: `${date}T10:00:00Z`}});
	it('judge() gives the person reason, and neither --include nor --lead lifts it', () => {
		assert.ok(aboutAPerson(person));
		for (const o of [{}, {include: [person.id]}, {lead: person.id, include: [person.id]}]) {
			const entries = judge(unionWeek([file('2026-11-29')], WEEK), {now: NOW, ...o});
			const e = entries.find((x) => x.id === person.id)!;
			assert.equal(e.eligible, false);
			assert.ok(e.reasons.includes(PERSON_REASON), e.reasons.join(' | '));
			const r = planRundown(entries, {now: NOW, ...o});
			assert.ok(!r.slots.some((s) => s.entry.id === person.id) && r.scam?.entry.id !== person.id, 'never in the rundown');
			// repair round 5: the refusal says why
			if ('lead' in o) assert.match(r.ok ? '' : r.reason, /--lead .*refused, about a person/);
		}
		// the radar's own mark omits a row as well (publicOmit, repair round 3)
		const marked = {...others[0], publicOmit: 'personRecord' as const};
		assert.ok(aboutAPerson(marked));
	});
	it('weekly prepare: never in the rundown, its record citation absent from brief.json and weekly-brief.public.json', () => {
		const t = tempRoot();
		try {
			const dir = join(t.root, '.cache', 'radar', 'full');
			for (const d of ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']) writeJsonFile(join(dir, `${d}.json`), {...radarFile([person, ...others], d), generatedUtc: `${d}T10:00:00Z`});
			writeJsonFile(join(dir, 'weekly', '2026-11-29.json'), {...radarFile([person, ...others], '2026-11-29'), generatedUtc: '2026-11-29T11:00:00Z'});
			for (const o of [{}, {include: [person.id]}]) {
				const r = runWeeklyPrepare({root: t.root, week: '2026-W48', radar: 'reuse', exec: fakeExec().exec, now: () => new Date(NOW), allowThin: true, force: true, ...o});
				assert.equal(r.exitCode, 0, r.messages.join('\n'));
				const b = r.brief!;
				assert.ok(!b.rundown.some((x) => x.incidentId === person.id) && b.scamOfTheWeek?.incidentId !== person.id);
				assert.ok(!b.incidents.some((x) => x.id === person.id));
				assert.ok(!b.sources.some((s) => s.incidentId === person.id || s.feed === 'examplecourt' || s.id.includes('examplecourt')));
				assert.ok(!b.entities.some((e) => e.name === 'FixtureSwap'), 'not in knownNames');
				// repair round 5: a refused --include is said with its reason, never reported as included
				if ('include' in o) {
					assert.ok(!JSON.stringify(b).includes(`Included by the owner: ${person.id}`), 'the brief does not claim it was included');
					assert.ok(r.messages.some((m) => m.includes(`--include ${person.id}: refused, about a person`)), r.messages.join('\n'));
					assert.ok(JSON.stringify(b).includes(`--include ${person.id}: refused, about a person`), 'the brief notes the refusal');
				}
				const pub = readFileSync(join(t.root, 'content', 'zoora-security', '2026-11-29-weekly', 'brief.public.json'), 'utf8');
				assert.ok(!pub.includes(person.id) && !pub.includes('Example Court News') && !pub.includes('examplecourt'), pub);
			}
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 1. the weekly skeleton passes check-public once its TODOs are filled with made-up text

describe('the weekly skeleton passes the public gate once written (verify3:day-two minor)', () => {
	it('fill every TODO with made-up neutral text: check-public passes the storyboard and the public brief', async () => {
		const t = tempRoot({news: true});
		try {
			const incs = [weekInc('FixtureLend', {score: 80}), weekInc('FixtureBridge', {score: 75}), weekInc('FixturePhish', {score: 70})];
			const dir = join(t.root, '.cache', 'radar', 'full');
			writeJsonFile(join(dir, '2026-11-28.json'), {...radarFile(incs, '2026-11-28'), generatedUtc: '2026-11-28T10:00:00Z'});
			writeJsonFile(join(dir, 'weekly', '2026-11-29.json'), {...radarFile(incs, '2026-11-29'), generatedUtc: '2026-11-29T11:00:00Z'});
			const r = runWeeklyPrepare({root: t.root, week: '2026-W48', radar: 'reuse', exec: fakeExec().exec, now: () => new Date(NOW), allowThin: true});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const folder = join(t.root, 'content', 'zoora-security', '2026-11-29-weekly');
			const writer = readFileSync(join(folder, 'WRITER.md'), 'utf8');
			const block = /## Storyboard skeleton[\s\S]*?```json\n([\s\S]*?)\n```/.exec(writer);
			assert.ok(block, 'the WRITER.md skeleton');
			const sb = JSON.parse(block![1]) as J;
			assert.ok(!('claimWaiversNote' in sb), 'no key outside the field table');
			assert.deepEqual(sb.news.incidentIds, sb.news.stories.map((s: J) => s.incidentId), 'the story rows only');
			// the writer's work, with made-up neutral text: no TODO, no placeholder source id
			const fill = (v: unknown): unknown =>
				typeof v === 'string'
					? v.replace(/\[src:<id>\]/g, '').replace(/TODO[^"[]*/g, 'The outlet reported a wallet exploit').replace(/<[^>]+>/g, 'the outlet')
					: Array.isArray(v)
						? v.map(fill)
						: v && typeof v === 'object'
							? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))
							: v;
			writeJsonFile(join(folder, 'storyboard.json'), fill(sb));
			const res = await runCheckPublic({root: t.root, mode: 'all', exec: realExec, paths: ['content/zoora-security/2026-11-29-weekly/storyboard.json', 'content/zoora-security/2026-11-29-weekly/brief.public.json']});
			assert.deepEqual(res.problems, []);
			assert.equal(res.exitCode, 0);
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 5. the cross-day ref rule: two same-second items never make a correction or a coverage hit

const REF = 'examplewire@2026-11-25T10:00:00Z';
const approved = (root: string, slug: string, subject: string | null, loss: number) => {
	const dir = join(root, 'content', 'zoora-security', slug);
	writeJsonFile(join(dir, 'approval.public.json'), {schema: 'zoora-security/approval-public@1', slug, decision: 'approved', approvedAt: '2026-11-26T12:00:00Z', versionHash: 'a'.repeat(64), developing: false, postApproval: []});
	writeJsonFile(join(dir, 'brief.public.json'), {version: 1, schema: 'zoora-security/daily-brief-public@1', channel: 'zoora-security', slug, date: '2026-11-26', generatedAt: '2026-11-26T10:00:00Z', status: 'confirmed', format: 'daily-short', incident: {id: subject ? `2026-11-25-${subject.toLowerCase()}` : '2026-11-25-w20261126-1', subject, ...(subject ? {subjectBasis: 'structuredRecord'} : {}), subjectWithheld: !subject, type: 'exploit', lane: 'crypto', dateUtc: '2026-11-25', status: 'confirmed', mechanismStatus: 'stated', mechanismKnown: true, userSide: false, docRef: null, sourceKeys: [REF]}, sources: [{id: 'examplewire', feed: 'examplewire', ref: REF, publisher: 'Example Wire', tier: 'B', kind: 'news', publishedAt: '2026-11-25T10:00:00Z', eventDate: null, citeAs: 'Example Wire article, 2026-11-25', urlPublic: 'https://news.example.com/'}], reportedLosses: [{sourceId: 'examplewire', amountUsd: loss, tier: 'B'}], radar: {runDate: '2026-11-26', mode: 'live', publicPath: 'content/zoora-security/radar/2026-11-26.json'}});
	writeJsonFile(join(dir, 'storyboard.json'), {scenes: [{id: 's01', narration: `A loss was reported [src:examplewire].`}]});
};
// a withheld row of today's radar whose only article has the SAME ref (one outlet's two items of one second)
const withheld = (loss: number, ref = REF): RadarIncident =>
	incident({id: '2026-11-25-w20261127-2', protocol: 'Unknown subject', subjectVetted: false, subjectCanonical: null, dateUtc: '2026-11-25', type: 'exploit', lane: 'crypto', status: 'confirmed', sources: [{id: 'examplewire', url: 'https://news.example.com/ostrova', ref, title: 'Pool drained', excerpt: 'A pool was drained.', publishedUtc: ref.split('@')[1] ?? null, tier: 'B', publisher: 'Example Wire', kind: 'news'}] as never, reportedLosses: [{amountUsd: loss, by: 'examplewire', url: 'https://news.example.com/ostrova', ref, quote: `$${loss}`, field: 'excerpt', tier: 'B'}] as never});

describe('the cross-day ref rule in TypeScript (verify3:leak blocking)', () => {
	it('two same-second items of one outlet (day 1) never make a figure correction on day 2', () => {
		const t = tempRoot();
		try {
			approved(t.root, '2026-11-26-fixtureswap', 'FixtureSwap', 3_000_000);
			// day 1's public copy: both items, two rows, one ref
			writeJsonFile(join(t.root, 'content', 'zoora-security', 'radar', '2026-11-26.json'), {schema: 'zoora-security/radar-public@1', top: [{id: '2026-11-25-fixtureswap', sources: [{id: 'examplewire', ref: REF}]}, {id: '2026-11-25-w20261126-1', sources: [{id: 'examplewire', ref: REF}]}], alsoSeen: []});
			const day2 = radarFile([withheld(2_000_000)], '2026-11-27') as unknown as RadarFile;
			const c = correctionCandidates({contentRoot: join(t.root, 'content', 'zoora-security'), correctionsPath: join(t.root, 'content', 'zoora-security', 'corrections.json'), radar: day2, date: '2026-11-27'});
			assert.deepEqual(c, [], JSON.stringify(c));
		} finally {
			t.cleanup();
		}
	});
	it('a midnight (date-only) ref is never identity, and a shared ref never joins two different names', () => {
		const t = tempRoot();
		try {
			const mid = 'examplewire@2026-11-25T00:00:00Z';
			approved(t.root, '2026-11-26-fixtureswap', 'FixtureSwap', 3_000_000);
			const brief = join(t.root, 'content', 'zoora-security', '2026-11-26-fixtureswap', 'brief.public.json');
			const pub = JSON.parse(readFileSync(brief, 'utf8')) as J;
			writeJsonFile(brief, {...pub, incident: {...pub.incident, sourceKeys: [mid]}, sources: pub.sources.map((s: J) => ({...s, ref: mid}))});
			const c = correctionCandidates({contentRoot: join(t.root, 'content', 'zoora-security'), correctionsPath: join(t.root, 'content', 'zoora-security', 'corrections.json'), radar: radarFile([withheld(2_000_000, mid)], '2026-11-27') as unknown as RadarFile, date: '2026-11-27'});
			assert.deepEqual(c, [], 'midnight ref');
		} finally {
			t.cleanup();
		}
		const named = {protocol: 'Zentrix', date: '2026-11-25', lane: 'crypto', type: 'exploit', sourceKeys: [REF]};
		assert.ok(!sameIncident(named, {...named, protocol: 'Ostrova Pool'}), 'two different names');
		assert.ok(!sameIncident(named, {...named, protocol: null}, {ambiguous: new Set([REF])}), 'an ambiguous ref');
		assert.ok(sameIncident(named, {...named, protocol: null}), 'a clean shared ref still matches a withheld row');
		const story = {protocol: 'Northland', lane: 'general', sourceKeys: [REF]};
		assert.ok(!sameIncident(story, {...story, protocol: 'Brindlemoor'}), 'two stories naming different organisations');
	});
	it('coverage: a same-second ref is no "already covered" hit', () => {
		const prev = [{slug: '2026-11-26-fixtureswap', date: '2026-11-26', incidentId: '2026-11-25-fixtureswap', approved: true, protocol: 'FixtureSwap', incidentDate: '2026-11-25', lane: 'crypto', type: 'exploit', sourceKeys: [REF], amounts: [3_000_000]}];
		const ctx = {date: '2026-11-27', previous: prev, strongAnalysis: () => ({available: ['tracker-30d'], why: []})};
		const other = {...withheld(2_000_000), id: '2026-11-25-w20261127-3', protocol: 'FixtureLend', subjectVetted: true, subjectCanonical: 'FixtureLend'} as RadarIncident;
		const named = selectCandidates([other], ctx);
		assert.ok(!named.considered[0].reasons.some((r) => r.startsWith('already covered')), 'a different name: not covered');
		// two of today's items share the ref: ambiguous, not covered (a withheld row has no name to compare)
		const twins = selectCandidates([withheld(2_000_000), {...withheld(5_000_000), id: '2026-11-25-w20261127-9'}], ctx);
		assert.ok(twins.considered.every((c) => !c.reasons.some((r) => r.startsWith('already covered'))), JSON.stringify(twins.considered.map((c) => c.reasons)));
	});
});

// ---------------------------------------------------------------------------------------------------------------
// 6. the tracker-30d method the writer copies passes R4 in public mode

describe('the tracker-30d method passes R4 in public mode (verify3:day-two minor)', () => {
	it('writes the technique in lowercase, and the public gate finds no name in it', () => {
		const t = tempRoot({news: true});
		try {
			// three rows share one technique, so the method counts it (the sentence the writer copies)
			writeJsonFile(join(t.root, 'c.json'), JSON.parse(JSON.stringify(defillamaCache()).replaceAll('Hot Wallet Key Compromised', 'Private Key Compromised')));
			const rows = loadTrackerRows(join(t.root, 'c.json'), '2026-09-26', DATE);
			const r = trackerComparison(fixtureSwap(), rows, {from: '2026-10-26', to: DATE});
			const method = r.opp.method ?? '';
			assert.ok(method.length > 0);
			assert.match(method, /Counted rows whose technique is private key compromised: 3\./);
			// the gate in public mode over a storyboard whose analysis copies the method exactly
			const slug = '2026-11-24-key-compromise-abc123';
			const dir = join(t.root, 'content', 'zoora-security', slug);
			writeJsonFile(join(dir, 'brief.public.json'), {version: 1, schema: 'zoora-security/daily-brief-public@1', channel: 'zoora-security', slug, date: DATE, generatedAt: '2026-11-24T10:00:00Z', status: 'confirmed', format: 'daily-short', incident: {id: '2026-11-23-w20261124-1', subject: null, subjectWithheld: true, type: 'key-compromise', lane: 'crypto', dateUtc: '2026-11-23', status: 'confirmed', sourceKeys: []}, sources: [], reportedLosses: [], radar: {runDate: DATE, mode: 'live', publicPath: null}});
			writeJsonFile(join(dir, 'storyboard.json'), {version: 1, channel: 'zoora-security', slug, lang: 'en', sourceLang: 'en', title: 'A key compromise', fiction: false, news: {format: 'daily-short', incidentIds: ['2026-11-23-w20261124-1']}, scenes: [{id: 's01', type: 'talk', narration: 'Our check: a count of the list.'}], sources: [], analysis: [{id: 'a1', opportunity: 'tracker-30d', kind: 'comparison', basis: 'own-data', detail: 'Our check: a count.', sourceIds: [], sceneIds: ['s01'], method}]});
			const run = runGate({slug, studioRoot: t.root, outDir: null, mode: 'public', generalGate: 'off'});
			const at = run.result.findings.filter((f) => f.severity === 'error' && /analysis\[0\]\.method/.test(f.where.surface));
			assert.deepEqual(at.map((f) => `${f.code}: ${f.message}`), []);
		} finally {
			t.cleanup();
		}
	});
});



