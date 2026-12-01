/** The weekly broadcast's preparation (weekly.ts, weekly-writer.ts, weekly-run.ts). Fictional data on example domains. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, test} from 'node:test';
import {normalizeBrief} from '../../news/lib/brief.ts';
import {main} from '../lib/cli.ts';
import {storyAsIncident} from '../lib/radar.ts';
import type {RadarFile, RadarIncident} from '../lib/types.ts';
import {budgets, coverageOf, judge, pickTip, PLAN_MAX_WORDS, planRundown, scoreWithoutAge, unionWeek, weekRangeOf, WEEKLY_WORDS, type WeekEntry, type WeekFile} from '../lib/weekly.ts';
import {runWeeklyCheck, runWeeklyPrepare} from '../lib/weekly-run.ts';
import {fakeExec, incident, radarFile, tempRoot, writeJsonFile} from './helpers.ts';
import {generalBlock, story} from './news-lane-helpers.ts';

type J = Record<string, any>;
const WEEK = weekRangeOf('2026-W48')!;
const NOW = '2026-11-29T12:00:00Z';
const text = (n: number, seed: string) => Array.from({length: n}, (_, i) => `${seed}${i}`).join(' ');
/** A confirmed incident with `articles` tier-B articles of `wordsEach` stored words, published on `day`: each headline names the subject and the incident (the weekly counts only items about the incident). */
const inc = (name: string, o: {day?: string; articles?: number; wordsEach?: number; type?: string; status?: string; missing?: string[]; score?: number; topic?: string | null; lane?: string; chains?: string[]} = {}): RadarIncident => {
	const day = o.day ?? '2026-11-25';
	const sources = Array.from({length: o.articles ?? 3}, (_, i) => ({id: `outlet${i}`, url: `https://outlet${i}.example.com/${name.toLowerCase()}-${i}`, title: `${name} exploit report ${i}`, excerpt: text(o.wordsEach ?? 40, `${name.toLowerCase()}${i}w`), publishedUtc: `${day}T0${i + 1}:00:00Z`, tier: 'B' as const, publisher: `Example Outlet ${i}`, kind: 'news'}));
	return incident({id: `${day}-${name.toLowerCase()}`, protocol: name, title: `${name}: ${o.type ?? 'exploit'}`, type: o.type ?? 'exploit', dateUtc: day, status: (o.status ?? 'confirmed') as 'confirmed', evergreenTopic: o.topic === undefined ? null : o.topic, lane: (o.lane ?? 'crypto') as 'crypto', chains: o.chains ?? ['Ethereum'], sources, facts: sources.map((s) => ({text: `${s.publisher} headline:`, sourceId: s.id, url: s.url, quote: s.title, field: 'title'})), score: {total: o.score ?? 70, factors: {recency: {value: 1, weight: 20, points: 20, reason: 'x'}, novelty: {value: 1, weight: 15, points: 15, reason: 'x'}}}, shortReady: {ready: !(o.missing ?? []).length, missing: o.missing ?? []}});
};
const file = (date: string, incidents: RadarIncident[], stories: J[] | null = [], sweep = false, generatedUtc = `${date}T10:00:00Z`): WeekFile => ({date, path: `radar/${date}.json`, sha256: 'x', sweep, file: {...(radarFile(incidents, date) as unknown as RadarFile), generatedUtc, ...(stories ? {general: {schema: 'zoora-security/radar-general@1', stories: stories.map((s) => storyAsIncident(s) as RadarIncident), held: [], corrections: [], counts: {}}} : {})}});
const plan = (incidents: RadarIncident[], stories: J[] = [], o: J = {}) => {
	const entries = judge(unionWeek([file('2026-11-29', incidents, stories, true)], WEEK), {now: NOW, ...o});
	return {entries, rundown: planRundown(entries, {now: NOW, ...o})};
};
const byId = (entries: WeekEntry[], id: string) => entries.find((e) => e.id === id)!;

describe('the week and the union of its radar files', () => {
	test('items whose headlines name the subject but no incident are set aside: the story is not in the week (verifier, 2026-11-29)', () => {
		// the shared fixture's headlines read "<name> exploit report N"; before the about-incident rule they read
		// "<name> report N", which names the subject and says nothing about an incident
		const neutral = inc('FixtureNeutral', {day: '2026-11-25'});
		neutral.sources = neutral.sources.map((s, i) => ({...s, title: `FixtureNeutral report ${i}`, excerpt: text(40, `neutral${i}w`)}));
		const [e] = unionWeek([file('2026-11-29', [neutral], [], true)], WEEK);
		assert.equal(e.weekDate, null, 'no in-week item about the incident');
		assert.equal(e.notAbout.length, neutral.sources.length);
		assert.ok(e.notAbout.every((n) => /says nothing about an incident/.test(n.reason)), JSON.stringify(e.notAbout.map((n) => n.reason)));
	});
	test('2026-W48 is Monday 23 to Sunday 29 November 2026', () => {
		assert.deepEqual([WEEK.from, WEEK.to, WEEK.dates.length, WEEK.endExclusive], ['2026-11-23', '2026-11-29', 7, '2026-11-30']);
		assert.equal(weekRangeOf('2026-W99'), null);
	});
	test('the latest file gives the state, every file gives sources, and the best day gives the score', () => {
		const first = inc('FixtureSwap', {day: '2026-11-24', score: 80, status: 'developing', articles: 1});
		const later = {...inc('FixtureSwap', {day: '2026-11-24', score: 40, articles: 2}), score: {total: 40, factors: {recency: {value: 0.2, weight: 20, points: 4, reason: 'x'}, novelty: {value: 0.1, weight: 15, points: 1.5, reason: 'x'}}}};
		later.sources = later.sources.slice(1);
		const fresh = inc('FixtureNew', {day: '2026-11-28', score: 75});
		const entries = unionWeek([file('2026-11-24', [first]), file('2026-11-28', [later, fresh], [], true)], WEEK);
		const e = byId(entries, first.id);
		assert.equal(e.inc.status, 'confirmed', 'the latest state');
		assert.equal(e.inc.sources.length, 2, 'a source that rotated out of the feed is kept');
		assert.deepEqual(e.seenOn, ['2026-11-24', '2026-11-28']);
		assert.equal(e.weeklyScore, scoreWithoutAge(first));
		assert.ok(e.weeklyScore > byId(entries, fresh.id).weeklyScore, 'a story followed all week does not rank below a new one for being old');
	});
	test('two ids that share an article are one story; a story belongs to the week by its voting sources', () => {
		const a = story({id: 'g-2026-11-24-northland-regulation'});
		const b = story({id: 'g-2026-11-27-northland-regulation', dateUtc: '2026-11-27'});
		const old = story({id: 'g-2026-11-20-old-regulation', sources: [{...story().sources[0], id: 'oldwire', url: 'https://oldwire.example.com/a', publishedUtc: '2026-11-20T08:00:00Z'}]});
		const aggregator = story({id: 'g-2026-11-25-agg-regulation', sources: [{...story().sources[0], id: 'agg', url: 'https://agg.example.com/a', tier: 'C', votes: false, publishedUtc: '2026-11-25T08:00:00Z'}]});
		const entries = unionWeek([file('2026-11-24', [], [a, old, aggregator]), file('2026-11-27', [], [b], true)], WEEK);
		const merged = byId(entries, b.id);
		assert.deepEqual(merged.mergedIds, [a.id]);
		assert.equal(entries.filter((e) => e.id === a.id).length, 0, 'one slot at most');
		assert.equal(merged.weekDate, '2026-11-24');
		assert.equal(byId(entries, old.id).weekDate, null);
		assert.equal(byId(entries, aggregator.id).weekDate, null, 'tier C never puts a story in the week');
	});
});

describe('eligibility', () => {
	test('every row of the table gives its reason', () => {
		const stale = file('2026-11-24', [inc('FixtureStale', {day: '2026-11-24'})], [], false, '2026-11-24T10:00:00Z');
		const sweep = file('2026-11-29', [inc('FixtureOk'), inc('FixtureDev', {status: 'developing'}), inc('FixtureThin', {missing: ['fewer than 2 independent sources']}), inc('FixtureNoMech', {missing: ['mechanism not stated by any source']}), inc('FixtureNoLink', {missing: ["no strong 'one fix' explainer link"]}), inc('FixtureOpen'), inc('FixtureOut')], [story({shortReady: {ready: false, missing: ['fewer than 2 independent outlets', 'sources disagree on the stage']}})], true);
		const entries = judge(unionWeek([stale, sweep], WEEK), {now: NOW, exclude: ['2026-11-25-fixtureout'], openCorrections: ['2026-11-25-fixtureopen']});
		const why = (name: string) => byId(entries, `2026-11-25-${name}`).reasons.join(' | ');
		assert.equal(byId(entries, '2026-11-25-fixtureok').eligible, true);
		assert.match(why('fixturedev'), /developing: not confirmed/);
		assert.match(why('fixturethin'), /fewer than 2 independent sources/);
		assert.match(why('fixturenomech'), /mechanism not stated/);
		assert.match(why('fixtureopen'), /unrecorded correction/);
		assert.match(why('fixtureout'), /excluded/);
		const noLink = byId(entries, '2026-11-25-fixturenolink');
		assert.deepEqual([noLink.eligible, noLink.leadEligible], [true, true], 'a recap slot waives only the explainer link');
		assert.match(byId(entries, '2026-11-24-fixturestale').reasons.join(' '), /more than 48 hours/);
		assert.match(byId(entries, 'g-2026-11-23-northland-regulation').reasons.join(' | '), /fewer than 2 independent outlets \| sources disagree on the stage/);
		const included = judge(unionWeek([sweep], WEEK), {now: NOW, include: ['2026-11-25-fixturedev']});
		assert.deepEqual([byId(included, '2026-11-25-fixturedev').eligible, byId(included, '2026-11-25-fixturedev').includedByOwner], [true, true]);
	});
});

describe('the rundown', () => {
	const five = () => [inc('FixtureA', {score: 90, articles: 4, wordsEach: 60}), inc('FixtureB', {score: 80, wordsEach: 60, type: 'bridge'}), inc('FixtureC', {score: 70, wordsEach: 60, type: 'oracle'}), inc('FixtureD', {score: 60, wordsEach: 60, type: 'governance'}), inc('FixtureE', {score: 50, wordsEach: 60, type: 'rug'})];
	test('fewer than three eligible stories: no broadcast; too little stored text: no broadcast, never padding', () => {
		const few = plan([inc('FixtureA'), inc('FixtureB')]).rundown;
		assert.deepEqual([few.ok, /needs at least 3/.test(few.reason)], [false, true]);
		const thin = plan([inc('FixtureA', {wordsEach: 12}), inc('FixtureB', {wordsEach: 12}), inc('FixtureC', {wordsEach: 12})]).rundown;
		assert.equal(thin.ok, false);
		assert.match(thin.reason, /not enough sourced material.*Publish nothing rather than pad/s);
	});
	test('the lead has three stored articles; every lane group gets its best story; duplicates and related stories take no slot of their own', () => {
		const news = story({id: 'g-2026-11-25-northland-regulation', score: {total: 40, factors: {}}});
		const twin = story({id: 'g-2026-11-25-northland-regulation-2', relatedIds: [news.id], score: {total: 39, factors: {}}, sources: [{...story().sources[0], id: 'examplepost', url: 'https://examplepost.example.com/a'}, {...story().sources[1], id: 'examplepost2', url: 'https://examplepost2.example.com/a'}]});
		const about = story({id: 'g-2026-11-25-fixtureb-enforcement', category: 'enforcement', actors: ['FixtureB'], relatedIncidentIds: ['2026-11-25-fixtureb'], score: {total: 30, factors: {}}, sources: [{...story().sources[0], id: 'examplecourt', url: 'https://examplecourt.example.com/a'}, {...story().sources[1], id: 'examplecourt2', url: 'https://examplecourt2.example.com/a'}]});
		const ai = inc('FixtureAI', {score: 20, lane: 'ai', type: 'prompt-injection'});
		const {rundown} = plan([...five(), ai], [news, twin, about]);
		assert.equal(rundown.ok, true);
		assert.equal(rundown.slots[0].entry.id, '2026-11-25-fixturea');
		const ids = rundown.slots.map((s) => s.entry.id);
		assert.ok(ids.includes(news.id) && ids.includes(ai.id), 'lane coverage');
		assert.ok(!ids.includes(twin.id) && rundown.duplicates.some((d) => d.id === twin.id && d.of === news.id));
		assert.ok(!ids.includes(about.id));
		assert.deepEqual(rundown.slots.find((s) => s.entry.id === '2026-11-25-fixtureb')?.related.map((r) => r.id), [about.id]);
		assert.equal(new Set(ids).size, ids.length);
	});
	test('caps, the Scam of the Week out of the story slots, --lead, and more short stories when four cannot carry 900 words', () => {
		const scam = inc('FixturePhish', {score: 85, type: 'phishing', topic: 'phishing'});
		const {rundown} = plan([...five(), scam]);
		assert.equal(rundown.scam?.entry.id, scam.id);
		assert.ok(!rundown.slots.some((s) => s.entry.id === scam.id));
		const same = plan(['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => inc(`Fixture${n}`, {score: 90 - i, type: 'bridge', wordsEach: 120}))).rundown;
		assert.deepEqual([same.ok, same.slots.length], [true, 3], 'at most three incidents of one type');
		const led = plan(five(), [], {lead: '2026-11-25-fixturec'}).rundown;
		assert.equal(led.slots[0].entry.id, '2026-11-25-fixturec');
		assert.equal(plan(five(), [], {lead: 'nope'}).rundown.ok, false);
		const short = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((n, i) => inc(`Fixture${n}`, {score: 90 - i, wordsEach: 28, type: ['exploit', 'bridge', 'oracle'][i % 3]}));
		const many = plan(short).rundown;
		assert.equal(many.ok, true);
		assert.ok(many.slots.length > 5 && many.slots.length <= 8, `${many.slots.length} stories`);
		assert.ok(many.planned.words[0] >= WEEKLY_WORDS[0] && many.planned.words[1] <= PLAN_MAX_WORDS);
		for (const s of many.slots) assert.ok(s.budget.words[1] <= s.capacityWords, 'a slot never asks for more than its stored text carries');
	});
	test('budgets: every combination plans at least 900 and at most 1,330 words, or says the material is not enough', () => {
		for (const n of [3, 4, 5, 8])
			for (const scam of [false, true])
				for (const corrections of [0, 1, 2])
					for (const aired of [false, true])
						for (const cap of [90, 180, 400]) {
							const b = budgets(Array.from({length: n}, () => cap), {scamCapacity: scam ? cap : null, oneFix: true, corrections, aired: Array.from({length: n}, (_, i) => aired && i === 1)});
							const label = `${n} stories, scam ${scam}, ${corrections} corrections, aired ${aired}, capacity ${cap}`;
							if (!b) {
								assert.ok(n * cap + (scam ? cap : 0) < 900, label);
								continue;
							}
							assert.ok(b.planned.words[0] >= 900 || aired, `${label}: planned minimum ${b.planned.words[0]}`);
							assert.ok(b.planned.words[1] <= PLAN_MAX_WORDS && b.planned.words[1] >= 900, `${label}: planned maximum ${b.planned.words[1]}`);
							assert.ok(b.planned.words[1] / 3 + 12 + 10 * 1.3 + 0.35 * (n * 2 + 8) <= 480, `${label}: fits in 8 minutes`);
							for (const s of b.stories) assert.ok(s.words[1] <= cap && s.words[0] <= s.words[1], label);
						}
	});
	test('coverage and the standing OPSEC tip', () => {
		const c = coverageOf(WEEK, [file('2026-11-24', [], null), file('2026-11-28', [], []), file('2026-11-29', [], [], true)], '2026-11-29');
		assert.equal(c.thin, true);
		assert.match(c.line, /^Thin week: 1 of 7 daily radar files carry a crypto-news block \(missing: 2026-11-23, 2026-11-24 \(no crypto-news block\)/);
		const tips = ['a', 'b', 'c'].map((id) => ({id}));
		assert.equal(pickTip(tips, {year: 2026, week: 48})?.id, 'a');
		assert.equal(pickTip(tips, {year: 2026, week: 48}, ['a'])?.id, 'b');
		assert.equal(pickTip([], {year: 2026, week: 48}), null);
	});
});

describe('weekly prepare and weekly check', () => {
	const seed = (root: string, days: string[]) => {
		const incidents = [inc('FixtureA', {score: 90, articles: 4, wordsEach: 60}), inc('FixtureB', {score: 80, wordsEach: 60}), inc('FixtureC', {score: 70, wordsEach: 60}), inc('FixtureD', {score: 85, status: 'developing', wordsEach: 60, type: 'bridge'})];
		const stories = [story({id: 'g-2026-11-25-northland-regulation', sources: story().sources.map((s: J) => ({...s, publishedUtc: '2026-11-25T08:00:00Z', excerpt: `${s.excerpt} ${text(40, 'nl')}`}))})];
		// spec "public copy" 5.1: full files (and the sweep's) live in .cache/radar/full
		const dir = join(root, '.cache', 'radar', 'full');
		for (const d of days) writeJsonFile(join(dir, `${d}.json`), {...radarFile(incidents, d), generatedUtc: `${d}T10:00:00Z`, general: generalBlock(stories)});
		writeJsonFile(join(dir, 'weekly', '2026-11-29.json'), {...radarFile(incidents, '2026-11-29'), generatedUtc: '2026-11-29T11:00:00Z', general: generalBlock(stories)});
	};
	const prep = (root: string, o: J = {}) => runWeeklyPrepare({root, week: '2026-W48', radar: 'reuse', exec: fakeExec().exec, now: () => new Date(NOW), ...o});
	test('a thin week is exit 3 unless the flag is passed, and the brief records it', () => {
		const {root, cleanup} = tempRoot();
		try {
			seed(root, ['2026-11-28']);
			const thin = prep(root);
			assert.equal(thin.exitCode, 3);
			assert.match(readFileSync(join(root, 'out', 'daily', '2026-W48', 'rundown.md'), 'utf8'), /^# Weekly rundown: 2026-W48\n\n> Thin week: 1 of 7/);
			const r = prep(root, {allowThin: true, include: ['2026-11-25-fixtured']});
			assert.equal(r.exitCode, 0);
			assert.equal(r.slug, '2026-11-29-weekly');
			const b = r.brief!;
			assert.deepEqual([b.coverage.thin, b.coverage.allowedThin, b.status, b.schema], [true, true, 'confirmed', 'zoora-security/weekly-brief@2']);
			assert.ok(b.rundown.length >= 3 && b.rundown.some((x) => x.lane === 'general'));
			const ids = [...b.sources.map((s) => s.id), ...b.facts.map((f) => f.id)];
			assert.equal(new Set(ids).size, ids.length, 'no duplicate id');
			for (const f of b.facts) {
				const s = b.sources.find((x) => x.id === f.sourceIds[0])!;
				assert.equal(s.incidentId, f.incidentId, 'a fact and its source belong to one story');
				assert.ok(f.id.split('-')[0] === s.id.split('-')[0] && [s.title, s.excerpt ?? '', ...(s.excerpts ?? [])].some((t) => t.includes(f.quote ?? '')));
			}
			const dev = b.incidents.find((i) => i.id === '2026-11-25-fixtured');
			assert.equal(dev?.status, 'developing', 'a developing story keeps its own status under a confirmed brief');
			assert.ok(b.budget.planned.words[0] >= 900 && b.budget.planned.words[1] <= 1330);
			assert.equal(b.analysisOpportunities.find((o) => o.id === 'week-in-numbers')?.available, false, 'no week count on a thin week');
			const nb = normalizeBrief(JSON.parse(readFileSync(join(root, 'content', 'zoora-security', r.slug!, 'brief.json'), 'utf8')));
			assert.deepEqual(nb.problems.filter((p) => p.level === 'error'), []);
			assert.equal(nb.brief?.weekly, true);
			const writer = readFileSync(join(root, 'content', 'zoora-security', r.slug!, 'WRITER.md'), 'utf8');
			for (const part of ['> Thin week: 1 of 7', '## Rundown', '### lead:', 'R7.roundup-needs-fund-flow', '"format": "weekly-roundup"', '"stories": [', '"segment": "sources"', 'add a story or publish nothing']) assert.ok(writer.includes(part), part);
			assert.ok(!writer.includes('"shorts"'));
			// studio team (repair round 7): card bullets keep the source's modality
			assert.ok(writer.includes('- **Card bullets keep the source\'s modality** ("ordered", "proposed", "says", "alleges"): a bullet never states as done what the source only orders, proposes or alleges'), 'the modality line');
			// owner rule, 2026-12-01: plain words, before the skeleton, and the writer's check in the hand-over list
			const plainAt = writer.indexOf('## Plain words (owner rule, 2026-12-01)');
			assert.ok(plainAt > writer.indexOf('## Rules for every story') && plainAt < writer.indexOf('## Storyboard skeleton'), 'the plain-words section sits with the rules, before the skeleton');
			for (const part of ['scripts/plain/glossary.json', 'aim for eight words', '"Why it matters" is not advice', 'never advice to buy, sell, move money, report or register', '18 words at most', 'why it matters to an ordinary person', 'cut a fact, never the explanation', 'Nothing here loosens another rule', 'A comparison must not add a fact', 'must not become a claim that needs a source', 'Never round or merge figures', 'drop a fact']) assert.ok(writer.includes(part), part);
			assert.ok(!writer.includes('a digital dollar'), 'not the central-bank-sounding wording');
			assert.ok(writer.includes('`<Outlet>` says they could not since the hack.'), 'the attributed example');
			assert.ok(writer.includes(`2. Run \`node scripts/plain/check.ts content/zoora-security/${r.slug}\` and fix every error; read the warnings`), 'the hand-over step');
			assert.ok(writer.indexOf('node scripts/plain/check.ts content/zoora-security/') < writer.indexOf(`Run \`node scripts/daily/run.ts weekly check ${r.slug}\``), 'the plain check comes before weekly check');
		} finally {
			cleanup();
		}
	});
	test('five days of files are not thin; the CLI knows the command; check without a storyboard is not ready', async () => {
		const {root, cleanup} = tempRoot();
		try {
			seed(root, ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
			const r = prep(root);
			assert.equal(r.exitCode, 0);
			assert.equal(r.brief?.coverage.thin, false);
			assert.equal(r.brief?.analysisOpportunities.find((o) => o.id === 'week-in-numbers')?.available, true);
			const lines: string[] = [];
			assert.equal(await main(['weekly', 'check', '2026-11-29-weekly', '--root', root], {exec: fakeExec().exec, out: (s) => lines.push(s)}), 1);
			assert.match(lines.join('\n'), /No storyboard yet/);
			assert.equal(await main(['weekly', 'nope'], {exec: fakeExec().exec, out: () => {}, err: () => {}}), 2);
			// a storyboard far under 900 words: the answer is another story or nothing, never longer sentences
			writeJsonFile(join(root, 'content', 'zoora-security', '2026-11-29-weekly', 'storyboard.json'), {version: 1, channel: 'zoora-security', slug: '2026-11-29-weekly', lang: 'en', title: 'A short week', fiction: false, news: {format: 'weekly-roundup', incidentIds: [], stories: []}, scenes: [{id: 's01', type: 'hook', narration: 'A few words only.', badger: {present: true}}, {id: 's02', type: 'cta', narration: 'Subscribe for the next broadcast.'}], sources: [], analysis: [], thumbnails: []});
			const c = await runWeeklyCheck({root, slug: '2026-11-29-weekly', exec: fakeExec().exec});
			assert.equal(c.exitCode, 1);
			const all = c.blockers.join('\n');
			for (const part of ['add a story', 'publish nothing', 'has no scenes in news.stories', 'sources scene', 'No real analysis']) assert.ok(all.includes(part), part);
			assert.ok(!/lengthen the sentences of the stories you have\./.test(all) || /Never lengthen/.test(all));
		} finally {
			cleanup();
		}
	});
});

// round 1 of the public-copy review: a figure carried from a PUBLIC history day has no quote and no link (quote null,
// textMissing, carried). It is never cited in the weekly brief, and weekly prepare does not crash on it.
describe('a carried figure without its words', () => {
	test('weekly prepare leaves it out of reportedLosses and writes WRITER.md', () => {
		const {root, cleanup} = tempRoot();
		try {
			const a = inc('FixtureA', {score: 90, articles: 4, wordsEach: 60});
			const carried = {amountUsd: 6_400_000, by: 'outlet0', ref: 'outlet0@2026-11-20T09:00:00Z', quote: null, textMissing: true, carried: true, tier: 'B', field: 'excerpt'};
			const withCarried = {...a, reportedLosses: [{amountUsd: 1_000_000, by: 'outlet1', url: a.sources[1].url, quote: '$1 million', field: 'excerpt', tier: 'B'}, carried as never]};
			const incidents = [withCarried, inc('FixtureB', {score: 80, wordsEach: 60}), inc('FixtureC', {score: 70, wordsEach: 60})];
			const dir = join(root, '.cache', 'radar', 'full');
			writeJsonFile(join(dir, '2026-11-28.json'), {...radarFile(incidents, '2026-11-28'), generatedUtc: '2026-11-28T10:00:00Z'});
			writeJsonFile(join(dir, 'weekly', '2026-11-29.json'), {...radarFile(incidents, '2026-11-29'), generatedUtc: '2026-11-29T11:00:00Z'});
			const r = runWeeklyPrepare({root, week: '2026-W48', radar: 'reuse', exec: fakeExec().exec, now: () => new Date(NOW), allowThin: true});
			assert.equal(r.exitCode, 0);
			const losses = r.brief!.reportedLosses;
			assert.ok(losses.every((l) => typeof l.quote === 'string' && l.quote.length > 0), 'every cited figure has its words');
			assert.ok(!losses.some((l) => l.amountUsd === 6_400_000), 'the carried figure is not cited');
			assert.ok(losses.some((l) => l.amountUsd === 1_000_000), 'the figure with its own words is kept');
			assert.ok(readFileSync(join(root, 'content', 'zoora-security', r.slug!, 'WRITER.md'), 'utf8').includes('$1,000,000'));
		} finally {
			cleanup();
		}
	});
});
