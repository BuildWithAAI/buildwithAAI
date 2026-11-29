/**
 * The crypto-news lane in the daily (the radar's lane "general": regulation, enforcement, launch, company). Everything
 * here is fictional: invented outlets, companies and a made-up country, on reserved example domains.
 */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, test} from 'node:test';
import {normalizeBrief} from '../../news/lib/brief.ts';
import {indexSources} from '../lib/brief.ts';
import {runBuild} from '../lib/build.ts';
import {loadChannel} from '../lib/channel.ts';
import {loadRadarHistory} from '../lib/history.ts';
import {sameIncident} from '../lib/match.ts';
import {GENERAL_ANALYSIS_ACCEPTED, generalPattern, outletCount, stageTimeline} from '../lib/opportunities.ts';
import {runPrepare} from '../lib/prepare.ts';
import {everyCandidate, incidentName, readRadarFile, sourceKeysOf, storyAsIncident, subjectKnown} from '../lib/radar.ts';
import {selectCandidates, summarize} from '../lib/select.ts';
import type {RadarIncident} from '../lib/types.ts';
import {generalSkeleton, renderWriterMd} from '../lib/writer.ts';
import {DATE, fakeExec, fixtureSwap, NOW, radarFile, STUDIO, tempRoot, writeJsonFile, fullRadarPath, seedFull} from './helpers.ts';

import {generalBlock, src, story, type J} from './news-lane-helpers.ts';

const asInc = (s: J): RadarIncident => storyAsIncident(s) as RadarIncident;
const seed = (root: string, stories: J[], incidents: RadarIncident[] = [], over: J = {}) => seedFull(root, DATE, {...radarFile(incidents), general: generalBlock(stories, over)});

describe('reading the general block', () => {
	test('a radar file without it reads as before; a malformed story and an unknown schema are reported', () => {
		const {root, cleanup} = tempRoot();
		try {
			const path = fullRadarPath(root, DATE); // spec "public copy" 5.1: the full file lives in .cache/radar/full
			writeJsonFile(path, radarFile([fixtureSwap()]));
			const plain = readRadarFile(path, DATE, 'live');
			assert.ok(plain.ok && plain.file.general === undefined && plain.file.top.length === 1);
			writeJsonFile(path, {...radarFile([fixtureSwap()]), general: generalBlock([story(), {id: 'g-bad', lane: 'general'}], {held: [{id: 'g-held', category: 'enforcement', stage: 'alleged', reason: 'person-target', publishers: ['Example Wire'], dateUtc: DATE}]})});
			const r = readRadarFile(path, DATE, 'live');
			assert.ok(r.ok && r.file.general?.stories.length === 1 && r.file.general.held.length === 1);
			assert.ok(r.ok && r.problems.some((p) => /1 malformed crypto-news story/.test(p)));
			assert.ok(r.ok && !r.file.top.some((x) => x.id.startsWith('g-')), 'a story never joins top');
			writeJsonFile(path, {...radarFile([]), general: {schema: 'zoora-security/radar-general@9', stories: [story()]}});
			const bad = readRadarFile(path, DATE, 'live');
			assert.ok(bad.ok && bad.file.general === undefined && bad.problems.some((p) => /unknown schema/.test(p)));
		} finally {
			cleanup();
		}
	});
	test('storyAsIncident: the fields the brief builders use', () => {
		const inc = asInc(story({figures: [{amount: 12_000_000, currency: 'USD', role: 'fine', qualifier: 'agreed', bound: null, by: 'exampleledger', url: 'x', quote: 'a $12 million fine', field: 'excerpt', tier: 'B'}]}));
		assert.equal(inc.lane, 'general');
		assert.equal(inc.type, 'regulation');
		assert.equal(inc.protocol, 'Northland');
		assert.deepEqual(inc.reportedLosses, []);
		assert.equal(inc.evergreenTopic, null);
		assert.equal(inc.general?.stageClass, 'provisional');
		assert.equal(inc.general?.figures[0].role, 'fine');
		assert.equal(inc.general?.timingStated, false);
		assert.equal(storyAsIncident({...story(), id: 'not-a-story'}), null);
		assert.equal(storyAsIncident({...story(), lane: 'crypto'}), null);
	});
	test('a subject is known only when the radar says so; otherwise the story is named by its type', () => {
		// D6: a crypto-news story is never named (its actors come from article text, never from a structured organisation
		// record), even when an old full file still says actorsVetted
		const known = asInc(story());
		const unknown = asInc(story({actorsKnown: false, actors: ['Zorblat']}));
		const risky = asInc(story({personRisk: true}));
		assert.equal(subjectKnown(known), false);
		assert.deepEqual(known.general?.actors, []);
		assert.equal(known.subjectCanonical, null);
		assert.match(incidentName(known), /^regulation story, reported by /);
		assert.equal(subjectKnown(unknown), false);
		assert.equal(subjectKnown(risky), false);
		assert.equal(unknown.protocol, '', 'a refused name is never carried');
		assert.match(incidentName(unknown), /^regulation story, reported by Example Wire$/);
		const sel = summarize(unknown, 1, {date: DATE, previous: [], strongAnalysis: () => ({available: [], why: []})});
		assert.match(sel.dateSlug, /^2026-11-24-regulation-story-[0-9a-f]{6}$/);
	});
});

describe('the same story, and only the same story', () => {
	const a = asInc(story());
	const ref = (x: RadarIncident, over: J = {}) => ({id: x.id, protocol: x.protocol, date: x.dateUtc, lane: x.lane, type: x.type, docRef: x.general?.docRef ?? null, sourceKeys: sourceKeysOf(x), ...over});
	test('a crypto-news story and a hack about one company are different incidents', () => {
		const hack = fixtureSwap();
		const news = asInc(story({id: 'g-2026-11-23-fixtureswap-enforcement', category: 'enforcement', actors: ['FixtureSwap']}));
		assert.equal(sameIncident({id: hack.id, protocol: hack.protocol, date: hack.dateUtc, lane: 'crypto', type: hack.type}, ref(news)), false);
	});
	test('two different stories about one regulator inside three days are not the same; a shared article or document is', () => {
		const other = asInc(story({id: 'g-2026-11-24-northland-regulation-2', dateUtc: '2026-11-24', sources: [src('examplepost', 'Example Dispatch', 'Northland ministry proposes stablecoin tax', 'A separate proposal would tax stablecoin issuers.')]}));
		assert.equal(sameIncident(ref(a), ref(other)), false);
		const renamed = asInc(story({id: 'g-2026-11-25-northland-regulation'}));
		assert.equal(sameIncident(ref(a), ref(renamed)), true, 'a new id, a shared article');
		assert.equal(sameIncident(ref(a, {sourceKeys: [], docRef: 'measure:northland:licensing-bill'}), ref(other, {sourceKeys: [], docRef: 'measure:northland:licensing-bill'})), true);
	});
});

describe('selection', () => {
	const ctx = (previous: J[] = []) => ({date: DATE, previous: previous as never, strongAnalysis: () => ({available: [] as string[], why: ['general-pattern-30d: fixture']})});
	test('each missing entry of the bar is a reason; a confirmed story without real analysis is not picked', () => {
		const dev = summarize(asInc(story({status: 'developing', shortReady: {ready: false, missing: ['not confirmed', 'fewer than 2 independent outlets', 'sources disagree on the stage', 'an actor is not a known organisation', 'no source says who it affects']}})), 1, ctx());
		for (const r of ['developing: not confirmed by a primary document', 'fewer than 2 independent outlets', 'sources disagree on the stage', 'an actor is not a known organisation', 'no source says who it affects']) assert.ok(dev.reasons.some((x) => x.includes(r)), r);
		const ok = summarize(asInc(story()), 1, ctx());
		assert.deepEqual(ok.reasons.map((r) => r.slice(0, 16)), ['no real analysis']);
		assert.equal(ok.category, 'regulation');
		assert.equal(selectCandidates([asInc(story())], ctx()).decision, 'no-video');
	});
	test('an approved episode covers the story by a shared article or a related id, never by the name', () => {
		const inc = asInc(story({relatedIncidentIds: ['2026-11-20-fixtureswap']}));
		const prev = (over: J) => ({slug: '2026-11-20-x', date: '2026-11-20', approved: true, incidentId: 'other', ...over});
		assert.ok(summarize(inc, 1, ctx([prev({lane: 'general', sourceKeys: [inc.sources[0].url]})])).reasons.some((r) => r.startsWith('already covered')));
		assert.ok(summarize(inc, 1, ctx([prev({incidentId: '2026-11-20-fixtureswap', lane: 'crypto', protocol: 'FixtureSwap'})])).reasons.some((r) => r.startsWith('already covered')), 'its twin in the security lanes');
		assert.ok(!summarize(inc, 1, ctx([prev({lane: 'general', protocol: 'Northland', incidentDate: '2026-11-22'})])).reasons.some((r) => r.startsWith('already covered')));
	});
	test('all lanes compete on score; a tie goes to the security lanes', () => {
		const hack = {...fixtureSwap(), score: {total: 80}};
		const file = {...radarFile([hack]), general: {schema: 'zoora-security/radar-general@1', stories: [asInc(story())], held: [], corrections: [], counts: {}}} as never;
		assert.deepEqual(everyCandidate(file).map((c) => c.lane ?? 'crypto'), ['crypto', 'general']);
	});
});

describe('analyses for a crypto-news story', () => {
	const inc = asInc(story());
	test('the outlet count is a template with reproducible numbers', () => {
		const idx = indexSources(inc);
		const o = outletCount(inc, idx.idFor).opp;
		assert.deepEqual(o.numbers, {outlets: 2, voting: 2, aggregators: 0});
		assert.equal(o.template, true);
		assert.equal(o.strength, 'supporting');
		assert.deepEqual(o.sourceIds, ['examplewire', 'exampleledger']);
	});
	test('the pattern needs seven files with the lane; the timeline needs two stages; neither is real analysis until the owner accepts them', () => {
		const {root, cleanup} = tempRoot();
		try {
			// spec "public copy" 5.1: the full files are in .cache/radar/full
			const dir = join(root, '.cache', 'radar', 'full');
			for (let d = 17; d <= 24; d++) {
				const date = `2026-11-${d}`;
				const others = d === 20 ? [story({id: 'g-2026-11-20-northland-regulation-b', sources: [src('examplepost', 'Example Dispatch', 'Northland proposes custody rule', 'A custody rule was proposed.')]}), story({id: 'g-2026-11-20-northland-regulation-c', sources: [src('examplepost', 'Example Dispatch', 'Northland proposes reporting rule', 'A reporting rule was proposed.')]})] : [];
				writeJsonFile(join(dir, `${date}.json`), {...radarFile([], date), general: generalBlock([story({stage: d < 22 ? 'proposed' : 'passed'}), ...others])});
			}
			const hist = loadRadarHistory(dir, null, '2026-10-26', DATE);
			assert.equal(hist.generalFiles.length, 8);
			// D6: a crypto-news story has no named actor, so the same-actor pattern has nothing to look for
			const p = generalPattern(inc, hist).opp;
			assert.equal(p.available, false);
			assert.match(p.why, /no known actor/);
			const t = stageTimeline(inc, hist).opp;
			assert.deepEqual(t.numbers, {stages: 2, daysBetween: 5});
			assert.equal(GENERAL_ANALYSIS_ACCEPTED, false);
			assert.equal(t.strength, 'supporting');
			assert.equal(generalPattern(inc, loadRadarHistory(dir, null, '2026-11-23', DATE)).opp.available, false);
		} finally {
			cleanup();
		}
	});
});

describe('prepare, the brief and the writer guide', () => {
	test('a confirmed story without real analysis ends in exit 3; picked by hand it gets a brief the news gate reads', () => {
		const {root, cleanup} = tempRoot();
		try {
			const st = story({category: 'enforcement', categoryLabel: 'enforcement and court actions', stage: 'settled', stageLabel: 'settled (no finding)', stageClass: 'final', outcome: 'settled', id: 'g-2026-11-23-fixturelend-enforcement', actors: ['FixtureLend'], title: 'FixtureLend: legal action, settled (no finding)', relatedIds: ['g-2026-11-23-fixturelend-enforcement-2'], sources: [src('examplewire', 'Example Wire', 'Regulator sues FixtureLend over reserve statements', 'The Example Markets Authority alleges FixtureLend misled customers about its reserves.', {promoWording: true}), src('exampleledger', 'Example Ledger', 'FixtureLend settles with regulator', 'FixtureLend agreed to pay a $12 million fine to settle the case without admitting the allegations.')], figures: [{amount: 12_000_000, currency: 'USD', role: 'fine', qualifier: 'agreed', bound: null, by: 'exampleledger', url: 'https://exampleledger.example.com/fixturelend-settles-with-regulator', quote: 'agreed to pay a $12 million fine', field: 'excerpt', tier: 'B'}]});
			seed(root, [st], [fixtureSwap()], {held: [{id: 'g-held', category: 'enforcement', stage: 'alleged', reason: 'person-target', publishers: ['Example Wire'], dateUtc: DATE}]});
			const {exec} = fakeExec();
			const none = runPrepare({root, date: DATE, radar: 'reuse', exec, now: () => NOW});
			assert.equal(none.exitCode, 3);
			const md = readFileSync(join(root, 'out', 'daily', DATE, 'prepare.md'), 'utf8');
			assert.match(md, /crypto news \(enforcement, settled\)/);
			assert.match(md, /held for the owner \(never candidates\): 1 \(1 person-target\)/);
			const r = runPrepare({root, date: DATE, radar: 'reuse', pick: st.id, exec, now: () => NOW});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const b = r.brief!;
			assert.equal(b.incident.lane, 'general');
			assert.deepEqual(b.reportedLosses, []);
			assert.equal(b.figures?.[0].role, 'fine');
			assert.equal(b.figures?.[0].qualifier, 'agreed');
			// D6: the story is named by its type, never by an actor read from article text
			assert.deepEqual(b.incidents[0], {id: st.id, name: 'court or enforcement story, reported by Example Wire', status: 'confirmed', date: '2026-11-23', role: 'primary', lane: 'general', category: 'enforcement', stage: 'settled', stageLabel: 'settled (no finding)', stageClass: 'final', outcome: 'settled', nameKnown: false, relatedIds: ['g-2026-11-23-fixturelend-enforcement-2']});
			assert.equal(b.incident.subject, null);
			for (const rule of ['stage', 'legal-status', 'identification', 'figures-role', 'market', 'public-figures', 'promotion', 'time', 'related', 'source-form', 'figures', 'how-to']) assert.ok(b.mustNotSay.some((m) => m.rule === rule), rule);
			assert.match(b.mustNotSay.find((m) => m.rule === 'figures-role')!.text, /word for word or with an honest "about"/);
			assert.match(b.mustNotSay.find((m) => m.rule === 'identification')!.text, /combination of details/);
			assert.equal(b.sources[0].citeAs, `Example Wire article, ${DATE}`);
			assert.ok(b.analysisOpportunities.every((o) => o.strength === 'supporting'));
			const nb = normalizeBrief(JSON.parse(readFileSync(join(root, 'content', 'zoora-security', r.dateSlug!, 'brief.json'), 'utf8')));
			assert.equal(nb.brief?.incidents[0].lane, 'general');
			assert.equal(nb.brief?.figures?.[0].amount, 12_000_000);
			const channel = loadChannel(join(STUDIO, 'content', 'zoora-security', 'channel.json'));
			const writer = renderWriterMd(b, channel);
			assert.match(writer, /channel 2, crypto news\)/);
			assert.match(writer, /## Crypto news story \(read this first\)/);
			assert.match(writer, /at the stage \*\*"settled \(no finding\)"\*\*/);
			assert.match(writer, /Possible duplicates/);
			const sk = generalSkeleton(b, channel) as J;
			assert.ok(!JSON.stringify(sk).includes('"rekt"') && !sk.scenes.some((s: J) => s.segment === 'howItWorked'));
			assert.equal(sk.scenes[0].onScreen.kicker, 'Zoodger News');
			assert.ok(sk.sources.every((s: J) => /^Example (?:Wire|Ledger) article, 2026-11-24$/.test(s.title)), 'every source in its withheld form');
			assert.match(readFileSync(join(root, 'content', 'zoora-security', r.dateSlug!, 'research.md'), 'utf8'), /"goes on sale", "will list on"/);
		} finally {
			cleanup();
		}
	});
	test('build refuses a weekly brief with one clear line and writes no packet', async () => {
		const {root, cleanup} = tempRoot();
		try {
			const dir = join(root, 'content', 'zoora-security', '2026-11-29-weekly');
			mkdirSync(dir, {recursive: true});
			writeJsonFile(join(dir, 'brief.json'), {schema: 'zoora-security/weekly-brief@1'});
			writeJsonFile(join(dir, 'storyboard.json'), {version: 1, channel: 'zoora-security', slug: '2026-11-29-weekly', lang: 'en', title: 'x', fiction: false, scenes: [{id: 's01', type: 'talk', narration: 'Hello.'}], sources: [], shorts: [], thumbnails: []});
			const r = await runBuild({root, dateSlug: '2026-11-29-weekly', exec: fakeExec().exec, now: () => NOW});
			assert.equal(r.exitCode, 1);
			assert.match(r.error ?? '', /weekly broadcast.*weekly check 2026-11-29-weekly/s);
			assert.ok(!existsSync(join(root, 'out', 'approval', '2026-11-29-weekly', 'packet.json')));
		} finally {
			cleanup();
		}
	});
});
