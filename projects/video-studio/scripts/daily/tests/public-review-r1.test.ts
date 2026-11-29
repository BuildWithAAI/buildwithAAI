/**
 * Public-copy review, round 1 (daily half). Every name here is made up (Zentrix, Quorrin Vexley, qvexley, FixtureSwap,
 * Example Wire ...).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runCheckPublic} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';
import {correctionCandidates} from '../lib/corrections.ts';
import type {RadarHistory} from '../lib/history.ts';
import {radarComparison} from '../lib/opportunities.ts';
import {runPrepare} from '../lib/prepare.ts';
import {allowlistIdOk, neverLists, publicBrief, publicWeeklyBrief, RADAR_VOCAB, subjectOk, validatePublicBrief, vetStrings} from '../lib/public-brief.ts';
import {publicToRadarFile, underContent} from '../lib/radar.ts';
import {aboutAPerson, selectCandidates} from '../lib/select.ts';
import type {DailyBrief} from '../lib/types.ts';
import {weeklySkeleton} from '../lib/weekly-writer.ts';
import {DATE, fakeExec, fixtureBridge, stagedRepo, fixtureLend, fixturePhish, fixtureSwap, incident, NOW, publicRadarFile, seedRadarDay, STUDIO, tempRoot, writeJsonFile} from './helpers.ts';

const RADAR = join(STUDIO, 'scripts', 'radar');
const FIXTURE_ALLOWLIST = join(RADAR, 'fixtures', 'public', 'allowlist.json');

describe('a carried figure without its words is never cited (blocking: crash and wrong attribution)', () => {
	it('prepare --pick succeeds, and brief.reportedLosses leaves the carried figure out', () => {
		const t = tempRoot({news: true});
		try {
			const swap = fixtureSwap();
			// a figure the radar carried from a PUBLIC history day: no quote, no link
			swap.reportedLosses.push({amountUsd: 6_400_000, by: 'examplewire', ref: 'examplewire@2026-11-20T09:00:00Z', quote: null, textMissing: true, carried: true, tier: 'B', field: 'excerpt'} as never);
			seedRadarDay(t.root, [swap, fixtureBridge(), fixtureLend(), fixturePhish()]);
			const r = runPrepare({root: t.root, radar: 'reuse', pick: swap.id, exec: fakeExec().exec, now: () => NOW});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const losses = r.brief!.reportedLosses;
			assert.ok(!losses.some((l) => l.amountUsd === 6_400_000), 'the carried figure is not cited');
			assert.ok(losses.every((l) => typeof l.quote === 'string' && l.quote.length > 0));
			assert.ok(existsSync(join(t.root, 'content', 'zoora-security', r.dateSlug!, 'WRITER.md')));
		} finally {
			t.cleanup();
		}
	});
});

describe('radarComparison on public history (blocking: an inflated count)', () => {
	const pub = (id: string, ref: string, amount: number) => ({id, subject: null, type: 'phishing', dateUtc: '2026-11-10', refs: [{id: 'coindesk', ref, publisher: 'CoinDesk'}], losses: [{amountUsd: amount, by: 'coindesk', ref}]});
	const history = (): RadarHistory => {
		const incidents = new Map();
		const files = [];
		for (let d = 10; d <= 17; d++) {
			const date = `2026-11-${d}`;
			// the same withheld incident under a new neutral id every day (no name to merge it by)
			const r = publicToRadarFile(publicRadarFile([pub(`2026-11-10-w202611${d}-1`, 'coindesk@2026-11-10T08:00:00Z', 1_000_000)], date) as never, date);
			assert.ok(r.ok);
			if (!r.ok) continue;
			files.push({date, path: date, public: true});
			for (const inc of r.file.top) incidents.set(inc.id, {incident: inc, seenOn: [date], public: true});
		}
		return {from: '2026-10-19', to: '2026-11-18', files, incidents, generalStories: new Map()} as unknown as RadarHistory;
	};
	it('one withheld incident under eight neutral ids counts once, and the count says it is an upper bound', () => {
		const today = incident({id: '2026-11-18-w20261118-1', protocol: '', type: 'phishing', dateUtc: '2026-11-18', subjectVetted: false, sources: [{id: 'decrypt', url: 'https://decrypt.example/x', title: 'x', tier: 'B', publisher: 'Decrypt', kind: 'news', publishedUtc: '2026-11-18T08:00:00Z'}], reportedLosses: [{amountUsd: 7_000_000, by: 'decrypt', url: 'https://decrypt.example/x', quote: '$7 million', field: 'title', tier: 'B'}]});
		const r = radarComparison(today, history());
		assert.equal(r.opp.numbers?.incidents, 2, r.opp.detail ?? '');
		assert.match(r.opp.detail ?? '', /logged up to 2 phishing incidents \(0 of them listed by name\)/);
	});
});

describe('correction drafts from a public radar copy (major: an invented quote) and its missing link', () => {
	const REF = 'coindesk@2026-11-22T08:00:00Z';
	const scenario = (radarStatus: string, general = false, known = true) => {
		const t = tempRoot();
		const old = '2026-11-22-key-compromise-abc123';
		const dir = join(t.root, 'content', 'zoora-security', old);
		writeJsonFile(join(dir, 'brief.public.json'), {
			version: 1, schema: 'zoora-security/daily-brief-public@1', channel: 'zoora-security', slug: old, date: '2026-11-22', generatedAt: '2026-11-22T10:00:00Z', status: 'confirmed', format: 'daily-short',
			incident: {id: '2026-11-22-w20261122-1', subject: null, subjectWithheld: true, type: 'key-compromise', lane: general ? 'general' : 'crypto', dateUtc: '2026-11-22', status: 'confirmed', mechanismStatus: 'stated', mechanismKnown: true, userSide: false, docRef: null, sourceKeys: [REF],
				...(general ? {general: {category: 'regulation', categoryLabel: 'regulation and policy', stage: 'passed', stageLabel: 'passed or issued', stageClass: 'final', outcome: null, relatedIds: [], relatedIncidentIds: []}} : {})},
			sources: known ? [{id: 'coindesk', feed: 'coindesk', ref: REF, publisher: 'CoinDesk', tier: 'B', kind: 'news', publishedAt: '2026-11-22T08:00:00Z', eventDate: null, citeAs: 'CoinDesk article, 2026-11-22', urlPublic: 'https://www.coindesk.com/'}] : [],
			reportedLosses: [], radar: {runDate: '2026-11-22', mode: 'live', publicPath: null},
		});
		writeJsonFile(join(dir, 'approval.public.json'), {decision: 'approved'});
		const file = publicRadarFile([{id: '2026-11-22-w20261124-1', subject: null, type: 'key-compromise', status: radarStatus, dateUtc: '2026-11-22', refs: [{id: 'coindesk', ref: REF, publisher: 'CoinDesk', vote: 'hedged'}]}]);
		(file.top[0].sources[0] as {hedged: boolean}).hedged = true;
		const r = publicToRadarFile(file as never, DATE);
		assert.ok(r.ok);
		const radar = r.ok ? r.file : (null as never);
		return {t, radar, cands: () => correctionCandidates({contentRoot: join(t.root, 'content', 'zoora-security'), correctionsPath: join(t.root, 'content', 'zoora-security', 'corrections.json'), radar, date: DATE})};
	};
	it('a public hedge is a flag, never a quote', () => {
		const s = scenario('developing');
		try {
			const c = s.cands().find((x) => x.change.includes('developing'));
			assert.ok(c, JSON.stringify(s.cands()));
			assert.ok(!/["“”]/.test(c!.draft), c!.draft);
			assert.match(c!.draft, /now reports it as unconfirmed/);
		} finally {
			s.t.cleanup();
		}
	});
	it('a source the brief does not know, read from a public copy: no command, and the change line says why', () => {
		const s = scenario('developing', false, false);
		try {
			const c = s.cands().find((x) => x.change.includes('developing'));
			assert.ok(c, JSON.stringify(s.cands()));
			assert.equal(c!.command, null);
			assert.equal(c!.severity, 'correction', 'it still blocks');
			assert.match(c!.change, /\(link not stored in the public file: look it up before pinning\)$/);
		} finally {
			s.t.cleanup();
		}
	});
	it('a stage correction against a public brief has no "undefined" in its change line', () => {
		const s = scenario('confirmed', true);
		try {
			s.radar.general = {schema: 'zoora-security/radar-general@1', stories: [{...s.radar.top[0], lane: 'general', type: 'regulation', general: {category: 'regulation', categoryLabel: 'regulation and policy', stage: 'withdrawn', stageLabel: 'withdrawn, rejected or blocked', stageClass: 'final', outcome: null, relatedIds: [], relatedIncidentIds: [], actors: []}} as never], held: [], corrections: [], counts: {}} as never;
			s.radar.top = [];
			const all = s.cands();
			const c = all.find((x) => x.change.includes('stage'));
			assert.ok(c, JSON.stringify(all));
			assert.ok(!/undefined/.test(c!.change + c!.draft), c!.change);
			assert.match(c!.change, /at the stage "passed or issued"; the radar of 2026-11-24 puts it at "withdrawn, rejected or blocked"/);
		} finally {
			s.t.cleanup();
		}
	});
});

describe('rows about a person are never a video (minor: a public trace of an omitted row)', () => {
	it('--pick refuses an incident with a person record member, and auto-pick never takes one', () => {
		const ctx = {date: DATE, previous: [], strongAnalysis: () => ({available: ['radar-30d'], why: []})};
		const swap = fixtureSwap();
		swap.sources.push({id: 'slowmist-hacked', url: 'https://hacked.slowmist.io/', title: 'SlowMist Hacked: [named person] (2026-11-23)', tier: 'A', publisher: 'SlowMist', kind: 'structured', tracker: true} as never);
		assert.ok(aboutAPerson(swap));
		assert.ok(aboutAPerson({...fixtureBridge(), personRisk: true}));
		assert.ok(!aboutAPerson(fixtureBridge()));
		const picked = selectCandidates([swap, fixtureBridge()], {...ctx, pick: swap.id});
		assert.equal(picked.decision, 'no-video');
		assert.match(picked.decisionReason, /about a person/);
		const auto = selectCandidates([swap], ctx);
		assert.equal(auto.primary, null);
	});
});

describe('the public brief: never-vet lists and closed vocabularies', () => {
	const lists = neverLists(FIXTURE_ALLOWLIST);
	const allow = vetStrings(FIXTURE_ALLOWLIST);
	// repair round 3 (P2): the record rule is gone. Each record-shaped name the old rule vetted (or refused) now NEVER
	// vets: only an exact allowlist string is a publishable subject
	it('a record-shaped name never vets, on a never-vet list or not (rule 2 removed)', () => {
		assert.ok(lists && lists.never.has('qvexley'));
		for (const name of ['qvexley', 'Qvexley Finance', 'Hashwork', 'Brindlemoor', 'Zentrix Pool', 'Marlowfen Labs', 'sablewick', 'Hollin', 'Jessamy Capital']) assert.equal(subjectOk(name, allow), false, name);
		assert.equal(subjectOk('Brindlemoor', new Set()), false, 'no readable allowlist: nothing vets');
		assert.equal(subjectOk('Binance'), true, 'an exact entry of the real allowlist vets');
		assert.equal(subjectOk('binance'), false, 'spelled exactly as the allowlist spells it');
	});
	const t = tempRoot({news: true});
	seedRadarDay(t.root);
	const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
	const brief = r.brief as DailyBrief;
	const good = publicBrief(brief);
	t.cleanup();
	it('validatePublicBrief refuses every record-basis subject, and any subject that is not an exact allowlist string', () => {
		assert.deepEqual(validatePublicBrief(good), []);
		const bad = {...good, slug: `${good.date}-qvexley`, incident: {...good.incident, id: `${good.incident.dateUtc}-qvexley`, subject: 'qvexley', subjectBasis: 'record', subjectWithheld: false}};
		assert.ok(validatePublicBrief(bad).some((p) => /^incident\.subject:/.test(p)));
		// the shape the old rule 2 let through (a record name on no list) now fails: subject, basis, id and slug
		const rec = {...bad, slug: `${good.date}-brindlemoor`, incident: {...bad.incident, id: `${good.incident.dateUtc}-brindlemoor`, subject: 'Brindlemoor'}};
		const p = validatePublicBrief(rec, {allow});
		for (const k of ['incident.subject:', 'incident.subjectBasis:', 'incident.id:', 'slug:']) assert.ok(p.some((x) => x.startsWith(k)), `${k} in ${p.join(' | ')}`);
		// an allowlisted subject with the basis "record" fails on the basis alone
		const basis = {...good, slug: `${good.date}-binance`, incident: {...good.incident, id: `${good.incident.dateUtc}-binance`, subject: 'Binance', subjectBasis: 'record', subjectWithheld: false}};
		const msg = 'incident.subjectBasis: a published subject has the basis "structuredRecord" (D6: a structured organisation record; there is no other)';
		assert.deepEqual(validatePublicBrief(basis).filter((x) => x.startsWith('incident.subject')), [msg]);
		// D6: the pre-D6 basis "allowlist" (the allowlist string alone) is refused the same way
		const pre = {...basis, incident: {...basis.incident, subjectBasis: 'allowlist'}};
		assert.deepEqual(validatePublicBrief(pre).filter((x) => x.startsWith('incident.subject')), [msg]);
	});
	it('type, stage, labels and outcome come from closed vocabularies', () => {
		const typed = {...good, incident: {...good.incident, type: 'quorrin-vexley'}};
		assert.ok(validatePublicBrief(typed).some((p) => /^incident\.type/.test(p)));
		const g = {category: 'regulation', categoryLabel: 'quorrin vexley', stage: 'quorrin-vexley', stageLabel: 'sued by quorrin vexley', stageClass: 'provisional', outcome: 'vexley', relatedIds: [], relatedIncidentIds: []};
		const p = validatePublicBrief({...good, incident: {...good.incident, general: g}});
		for (const k of ['categoryLabel', 'stage', 'stageLabel', 'outcome']) assert.ok(p.some((x) => x.startsWith(`incident.general.${k}`)), k);
		// publicBrief maps an unknown label to the radar's own for its category or stage
		const mapped = publicBrief({...brief, incident: {...brief.incident, general: {category: 'enforcement', categoryLabel: 'enforcement and court actions', stage: 'settled', stageLabel: 'settled (no finding)', stageClass: 'final', outcome: 'settled'}}} as DailyBrief);
		assert.equal(mapped.incident.general?.categoryLabel, 'enforcement and courts');
		assert.equal(mapped.incident.general?.stageLabel, 'settled (a settlement is not a finding of wrongdoing)');
		assert.equal(mapped.incident.general?.outcome, null);
	});
	it('the vocabularies equal the radar\'s own (publish.VOCAB)', () => {
		const py = spawnSync('python3', ['-c', 'import json,sys; sys.path.insert(0, sys.argv[1]); from radarlib import publish as p; V=p.VOCAB; print(json.dumps({k: list(V[k]) for k in ("type","category","categoryLabel","stage","stageLabel","outcome")}))', RADAR], {encoding: 'utf8'});
		assert.equal(py.status, 0, py.stderr);
		const v = JSON.parse(py.stdout) as Record<string, string[]>;
		assert.deepEqual([...RADAR_VOCAB.type].sort(), [...new Set([...v.type, ...v.category])].sort());
		for (const k of ['category', 'categoryLabel', 'stage', 'stageLabel', 'outcome'] as const) assert.deepEqual([...RADAR_VOCAB[k]].sort(), [...v[k]].sort(), k);
	});
});

describe('the weekly public brief and skeleton', () => {
	it('keeps an id whose slug is an allowlist entry\'s, and drops a name slug', () => {
		const allow = new Set(['Zentrix']);
		assert.ok(allowlistIdOk('2026-11-24-zentrix', allow));
		assert.ok(allowlistIdOk('2026-11-24-zentrix-2', allow));
		assert.ok(!allowlistIdOk('2026-11-24-quorrin-vexley', allow));
		const w = publicWeeklyBrief({week: '2026-W48', slug: '2026-11-29-weekly', generatedAt: '2026-11-29T10:00:00Z', rundown: [{incidentId: '2026-11-24-binance', lane: 'crypto', status: 'confirmed'}, {incidentId: '2026-11-24-quorrin-vexley', lane: 'crypto', status: 'confirmed'}], oneFix: null, sources: []});
		// repair round 2: the slot is kept under its position, so the rundown keeps one entry per slot; the name slug is
		// still never published
		assert.deepEqual(w.rundown.map((x) => x.id), ['2026-11-24-binance', 'slot-2'], 'Binance is on the real allowlist; the made-up name slug is replaced');
		assert.equal(w.rundown.length, 2, 'one entry per slot');
		assert.ok(!JSON.stringify(w).includes('vexley'));
		assert.deepEqual(validatePublicBrief(w), []);
		assert.ok(validatePublicBrief({...w, rundown: [w.rundown[1], w.rundown[0]]}).length > 0, 'slot-<n> only at its own position');
	});
	it('a weekly skeleton built from public-form sources lists them in public form only', () => {
		const b = {week: '2026-W48', slug: '2026-11-29-weekly', generatedAt: '2026-11-29T10:00:00Z', rundown: [], incidents: [], sources: [{id: 's1-coindesk', feed: 'coindesk', url: 'https://www.coindesk.com/2026/11/25/quorrin-vexley-story', title: 'Quorrin Vexley headline', publisher: 'CoinDesk', citeAs: 'CoinDesk article, 2026-11-25', urlPublic: 'https://www.coindesk.com/', incidentId: 'x', kind: 'news', tier: 'B', publishedAt: '2026-11-25T08:00:00Z'}], facts: [{id: 's1-f1', text: 'x', sourceIds: ['s1-coindesk'], excerpts: [], incidentId: 'x'}], reportedLosses: [], figures: [], oneFix: null, scamOfTheWeek: null, corrections: [], analysisOpportunities: [], coverage: {thin: false}} as never;
		const ch = JSON.parse(readFileSync(join(STUDIO, 'content', 'zoora-security', 'channel.json'), 'utf8'));
		const sb = weeklySkeleton(b, ch) as {sources: Array<Record<string, unknown>>};
		assert.deepEqual(sb.sources.map((s) => [s.title, s.url]), [['CoinDesk article, 2026-11-25', 'https://www.coindesk.com/']]);
		assert.ok(!JSON.stringify(sb.sources).toLowerCase().includes('vexley'));
	});
});

describe('check-public --staged and the content guard', () => {
	it('refuses a staged path that has unstaged changes', async () => {
		const t = tempRoot();
		try {
			const rel = 'content/zoora-security/radar/2026-11-24.json';
			mkdirSync(join(t.root, 'content', 'zoora-security', 'radar'), {recursive: true});
			writeFileSync(join(t.root, rel), '{}');
			stagedRepo(t.root, [rel]);
			// D7: the disk copy is hashed here and compared with the staged blob (no "git diff")
			writeFileSync(join(t.root, rel), '{"edited": true}');
			const r = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((p) => p.startsWith(`${rel}: has unstaged changes`)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});
	it('a "content" folder above the studio is not the committed tree; the studio\'s content/ is', () => {
		assert.equal(underContent('/srv/content/checkout/.cache/radar/full/2026-11-24.json'), false);
		assert.equal(underContent(join(STUDIO, 'content', 'anything', 'x.json')), true);
		assert.equal(underContent('/tmp/x/content/zoora-security/radar/2026-11-24.json'), true);
	});
});
