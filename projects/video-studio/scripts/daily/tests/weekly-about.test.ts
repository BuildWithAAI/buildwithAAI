/**
 * Regressions from the live audit of 2026-11-28 (blocking item 6 and the radar output changes that followed it).
 * Every name, outlet and link is made up; example domains only.
 *   - a story is in the week only through an in-week tier-A/B item ABOUT the incident, never a product article or a
 *     headline that only cites it, and the brief says which item and why;
 *   - a figure or a correction in the weekly comes only from an item about the incident;
 *   - the radar's stage per outlet (stageBySource) is read, a disagreement is never told at one stage, and held stories
 *     are counted only.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, test} from 'node:test';
import {episodePaths} from '../lib/paths.ts';
import {runPrepare} from '../lib/prepare.ts';
import {storyAsIncident} from '../lib/radar.ts';
import {summarize} from '../lib/select.ts';
import type {RadarFile, RadarIncident, RadarSource} from '../lib/types.ts';
import {aboutIncident, aboutOnly, judge, unionWeek, weekRangeOf, type WeekFile} from '../lib/weekly.ts';
import {runWeeklyPrepare} from '../lib/weekly-run.ts';
import {fakeExec, incident, NOW as DAY_NOW, radarFile, seedRadarDay, tempRoot, writeJsonFile} from './helpers.ts';
import {generalBlock, src, story} from './news-lane-helpers.ts';

type J = Record<string, any>;
const WEEK = weekRangeOf('2026-W48')!;
const NOW = '2026-11-29T12:00:00Z';
const words = (n: number, seed: string) => Array.from({length: n}, (_, i) => `${seed}${i}`).join(' ');
const file = (date: string, incidents: RadarIncident[], stories: J[] = [], sweep = false): WeekFile => ({date, path: `radar/${date}.json`, sha256: 'x', sweep, file: {...(radarFile(incidents, date) as unknown as RadarFile), generatedUtc: `${date}T10:00:00Z`, general: {schema: 'zoora-security/radar-general@1', stories: stories.map((s) => storyAsIncident(s) as RadarIncident), held: [], corrections: [], counts: {}}}});
const tracker = (name: string, day: string): RadarSource => ({id: 'defillama-hacks', url: `https://api.example.com/hacks#${name}@${day}`, title: `DefiLlama hacks: ${name} (${day})`, excerpt: `${name} · ${day} · reported loss $93,000,000`, publishedUtc: null, tier: 'A', publisher: 'DefiLlama', kind: 'structured', tracker: true, eventDate: day});

/** The audit's case, made up: an October supply-chain incident and a November product article attached by brand name. */
const vaultCase = (): RadarIncident => {
	const product: RadarSource = {id: 'examplenews', url: 'https://examplenews.example.com/quillvault-atom-pairs-apps', title: 'Quillvault Atom Pairs Android Apps With a Crypto Signer', excerpt: 'Quillvault lists the Founders Edition at $849 and is taking refundable $100 deposits. Delivery is estimated for summer 2027.', publishedUtc: '2026-11-26T09:00:00Z', tier: 'B', publisher: 'Example News', kind: 'news'};
	const pm: RadarSource = {id: 'examplepm', url: 'https://pm.example.org/factory-sealed', title: 'Factory Sealed', excerpt: words(40, 'pm'), publishedUtc: '2026-10-16T08:00:00Z', tier: 'A', publisher: 'Example Post-mortems', kind: 'postmortem'};
	const t = tracker('Quillvault', '2026-10-09');
	return incident({
		id: '2026-10-09-quillvault',
		protocol: 'Quillvault',
		title: 'Quillvault: key compromise',
		dateUtc: '2026-10-09',
		statusReason: 'confirmed: unhedged primary statement, post-mortem or security-firm research: examplepm',
		sources: [t, pm, product],
		postMortemUrl: pm.url,
		reportedLosses: [{amountUsd: 93000000, by: 'defillama-hacks', url: t.url, quote: 'reported loss $93,000,000', field: 'excerpt', tier: 'A'}],
		facts: [
			{text: 'DefiLlama lists a loss of $93,000,000.', sourceId: t.id, url: t.url, quote: 'reported loss $93,000,000', field: 'excerpt'},
			{text: 'Example News headline, 2026-11-26:', sourceId: product.id, url: product.url, quote: product.title, field: 'title'},
		],
	});
};

/** An exchange hack followed all week, with another exchange's post-mortem attached and a regulator article that cites it. */
const exchangeCase = (): RadarIncident => {
	const s = (id: string, title: string, excerpt: string, day: string, over: Partial<RadarSource> = {}): RadarSource => ({id, url: `https://${id}.example.com/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, title, excerpt, publishedUtc: `${day}T09:00:00Z`, tier: 'B', publisher: `${id[0].toUpperCase()}${id.slice(1)} Daily`, kind: 'news', ...over});
	const follow = s('alphawire', 'Brindlex Lifts Withdrawal Suspension Four Weeks After Hack', `Brindlex has restored withdrawals after the October hack. ${words(30, 'aw')}`, '2026-11-27');
	const other = s('betawire', 'Otherex’s $1.4 billion hack postmortem is ready. You won’t get to see it.', 'Otherex’s public account still rests on preliminary forensic reports. More detail could help attackers like those who hit Brindlex.', '2026-11-28');
	const regulator = s('gammawire', 'Regulator Cites Brindlex Hack as It Plans Tougher Rules', 'The regulator plans to require platforms to be authorised before they serve retail customers.', '2026-11-26');
	return incident({
		id: '2026-11-28-brindlex',
		protocol: 'Brindlex',
		title: 'Brindlex: exploit (mechanism unknown)',
		type: 'exploit',
		dateUtc: '2026-11-28',
		statusReason: 'confirmed: 2+ unhedged tier-B outlets with different origins: alphawire, gammawire',
		sources: [follow, other, regulator],
		postMortemUrl: other.url,
		reportedLosses: [
			{amountUsd: 6300000000, by: 'alphawire', url: follow.url, quote: '$6.3 billion', field: 'excerpt', tier: 'B'},
			{amountUsd: 1400000000, by: 'betawire', url: other.url, quote: '$1.4 billion', field: 'title', tier: 'B'},
		],
		facts: [follow, other, regulator].map((x) => ({text: `${x.publisher} headline:`, sourceId: x.id, url: x.url, quote: x.title, field: 'title'})),
	});
};

describe('a story is in the week only through an item about it (audit 2026-11-28, blocking 6)', () => {
	test('a product article that names the brand does not put an October incident in the week, and is kept out of the weekly', () => {
		const [e] = unionWeek([file('2026-11-28', [vaultCase()], [], true)], WEEK);
		assert.equal(e.weekDate, null, 'not this week: only a product article was published inside it');
		assert.equal(e.inWeek, null);
		assert.deepEqual(e.notAbout.map((n) => n.sourceId), ['examplenews']);
		assert.match(e.notAbout[0].reason, /says nothing about an incident/);
		assert.ok(!e.inc.sources.some((s) => s.id === 'examplenews'), 'the product article is not a source of the story');
		assert.ok(!e.inc.facts.some((f) => f.sourceId === 'examplenews'), 'nor a fact');
		assert.equal(e.inc.status, 'confirmed', 'its confirmation rests on the post-mortem, which stays');
		const [j] = judge([e], {now: NOW});
		assert.equal(j.eligible, false);
		assert.match(j.reasons.join(' | '), /not in the week: no voting tier-A\/B item about it.*Example News 2026-11-26, it names Quillvault but says nothing about an incident/);
	});
	test('a follow-up about the incident puts it in the week, and the entry names that item and why', () => {
		const inc = vaultCase();
		inc.sources.push({id: 'deltawire', url: 'https://deltawire.example.com/quillvault-refunds', title: 'Quillvault Starts Refunds for Tampered Devices', excerpt: 'Quillvault said it would reimburse buyers of tampered devices.', publishedUtc: '2026-11-27T10:00:00Z', tier: 'B', publisher: 'Delta Wire', kind: 'news'});
		const [e] = unionWeek([file('2026-11-28', [inc], [], true)], WEEK);
		assert.equal(e.weekDate, '2026-11-27');
		assert.equal(e.inWeek?.sourceId, 'deltawire');
		assert.match(e.inWeek?.why ?? '', /a follow-up on the incident: the headline names Quillvault/);
	});
	test('an item that only cites the subject, another firm\'s post-mortem and a round-up are not about it', () => {
		const inc = exchangeCase();
		const v = (id: string) => aboutIncident(inc.sources.find((s) => s.id === id)!, inc);
		assert.equal(v('alphawire').about, true);
		assert.match((v('betawire') as {reason: string}).reason, /headline does not name Brindlex/);
		assert.match((v('gammawire') as {reason: string}).reason, /only cites Brindlex as a reference/);
		assert.match((aboutIncident({...inc.sources[0], roundup: true}, inc) as {reason: string}).reason, /round-up/);
		// a recap the radar did not flag, and a market item, even when they name the subject and its hack
		assert.match((aboutIncident({...inc.sources[0], title: 'Bitcoin slips below $60K, Brindlex restores withdrawals after hack | Weekly recap'}, inc) as {reason: string}).reason, /round-up or recap/);
		assert.match((aboutIncident({...inc.sources[0], title: 'Bitcoin slips below $60K as Brindlex restores withdrawals after hack'}, inc) as {reason: string}).reason, /market item/);
		assert.equal(aboutIncident({...inc.sources[0], title: 'Brindlex hack losses rise to $5M'}, inc).about, true, 'a loss update is not market talk');
		// a move told as a percentage, or a price, shares or stock subject with a move verb and no figure (verifier, 2026-11-29)
		assert.match((aboutIncident({...inc.sources[0], title: 'ETH price drops 8% as Brindlex hack rattles markets'}, inc) as {reason: string}).reason, /market item/);
		assert.match((aboutIncident({...inc.sources[0], title: 'Brindlex shares slide as hack losses mount'}, inc) as {reason: string}).reason, /market item/);
		assert.match((aboutIncident({...inc.sources[0], title: 'Brindlex token plunges 40 % after hack'}, inc) as {reason: string}).reason, /market item/);
		assert.equal(aboutIncident({...inc.sources[0], title: 'Brindlex hack losses rise 20% to $6M in new count'}, inc).about, true, 'losses are not a price');
		// a subject the radar withheld can never be checked: its news items do not count
		assert.equal(aboutIncident(inc.sources[0], {...inc, protocol: 'Unknown subject'}).about, false);
		assert.equal(aboutIncident(tracker('Unknown subject', '2026-11-24'), {...inc, protocol: 'Unknown subject'}).about, true);
	});
	test('"confirmed" never rests on an item about something else: what is left must confirm it, or it is developing', () => {
		const [e] = unionWeek([file('2026-11-28', [exchangeCase()], [], true)], WEEK);
		assert.equal(e.inc.status, 'developing');
		assert.match(e.downgraded ?? '', /Gammawire Daily.*not about this incident/);
		const [j] = judge([e], {now: NOW});
		assert.match(j.reasons.join(' | '), /developing in the weekly/);
	});
});

describe('a figure or a correction in the weekly comes only from an item about the incident', () => {
	test('another firm\'s figure and post-mortem link are dropped with its article', () => {
		const [e] = unionWeek([file('2026-11-28', [exchangeCase()], [], true)], WEEK);
		assert.deepEqual(e.inc.reportedLosses.map((l) => l.amountUsd), [6300000000]);
		assert.equal(e.inc.postMortemUrl, null);
		assert.ok(e.inc.facts.every((f) => f.sourceId === 'alphawire'));
	});
	test('weekly prepare offers no correction from an item that is not about the incident', () => {
		const {root, cleanup} = tempRoot();
		try {
			seedRadarDay(root);
			const day = runPrepare({root, radar: 'reuse', exec: fakeExec().exec, now: () => DAY_NOW});
			assert.equal(day.exitCode, 0, day.messages.join('\n'));
			const ep = episodePaths(root, day.dateSlug!);
			writeJsonFile(ep.approvalJson, {decision: 'approved'});
			const brief = JSON.parse(readFileSync(ep.brief, 'utf8'));
			const radar = JSON.parse(readFileSync(join(root, '.cache', 'radar', 'full', '2026-11-24.json'), 'utf8'));
			const swap = radar.top.find((x: J) => x.id === brief.incident.id);
			const other = {id: 'betawire', url: 'https://betawire.example.com/otherex-postmortem', title: 'Otherex’s $1.4 billion hack postmortem is ready', excerpt: `More detail could help attackers like those who hit ${swap.protocol}.`, publishedUtc: '2026-11-28T09:00:00Z', tier: 'B', publisher: 'Beta Daily', kind: 'news'};
			swap.sources.push(other);
			swap.reportedLosses.push({amountUsd: 1400000000, by: 'betawire', url: other.url, quote: '$1.4 billion', field: 'title', tier: 'B'});
			writeJsonFile(join(root, '.cache', 'radar', 'full', '2026-11-28.json'), {...radar, runDate: '2026-11-28', generatedUtc: '2026-11-28T10:00:00Z', corrections: [{incidentId: swap.id, protocol: swap.protocol, previousRadarDate: '2026-11-24', changes: ['new figure from betawire: 1,400,000,000 USD']}]});
			const r = runWeeklyPrepare({root, week: '2026-W48', radar: 'reuse', exec: fakeExec().exec, now: () => new Date(NOW)});
			const rundown = JSON.parse(readFileSync(join(root, 'out', 'daily', '2026-W48', 'rundown.json'), 'utf8'));
			assert.ok(!rundown.correctionsToPin.some((c: J) => /1\.4 billion|1,400,000,000/.test(c.change)), JSON.stringify(rundown.correctionsToPin));
			assert.ok(!r.messages.some((m) => /1\.4 billion|1,400,000,000/.test(m)));
			const cand = rundown.candidates.find((c: J) => c.id === swap.id);
			assert.deepEqual(cand.notAbout.map((n: J) => n.sourceId), ['betawire']);
		} finally {
			cleanup();
		}
	});
});

describe('the brief says why each story is this week\'s news', () => {
	test('each rundown row names its in-week item by its brief id; WRITER.md says why; held stories are counted only', () => {
		const {root, cleanup} = tempRoot();
		try {
			const mk = (name: string, score: number) => {
				const sources: RadarSource[] = [0, 1, 2].map((i) => ({id: `outlet${i}`, url: `https://outlet${i}.example.com/${name.toLowerCase()}-${i}`, title: `${name} drained in exploit, report ${i}`, excerpt: words(60, `${name.toLowerCase()}${i}w`), publishedUtc: `2026-11-25T0${i + 1}:00:00Z`, tier: 'B', publisher: `Example Outlet ${i}`, kind: 'news'}));
				return incident({id: `2026-11-25-${name.toLowerCase()}`, protocol: name, title: `${name}: exploit`, type: 'exploit', dateUtc: '2026-11-25', sources, facts: sources.map((s) => ({text: `${s.publisher} headline:`, sourceId: s.id, url: s.url, quote: s.title, field: 'title'})), score: {total: score}});
			};
			const stories = [story({id: 'g-2026-11-25-northland-regulation', sources: story().sources.map((s: J) => ({...s, publishedUtc: '2026-11-25T08:00:00Z', excerpt: `${s.excerpt} ${words(40, 'nl')}`}))})];
			const held = [{id: 'g-held-1', category: 'enforcement', stage: 'alleged', reason: 'person-target', publishers: ['Example Wire'], dateUtc: '2026-11-25', tiers: ['B']}];
			writeJsonFile(join(root, '.cache', 'radar', 'full', '2026-11-28.json'), {...radarFile([mk('FixtureA', 90), mk('FixtureB', 80), mk('FixtureC', 70)], '2026-11-28'), generatedUtc: '2026-11-28T10:00:00Z', general: generalBlock(stories, {held})});
			const r = runWeeklyPrepare({root, week: '2026-W48', radar: 'reuse', allowThin: true, exec: fakeExec().exec, now: () => new Date(NOW)});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const b = r.brief!;
			for (const row of b.rundown) {
				assert.ok(row.inWeek, `${row.slot} has its in-week item`);
				const s = b.sources.find((x) => x.id === row.inWeek!.sourceId);
				assert.equal(s?.incidentId, row.incidentId, 'the item is one of the story\'s own sources in the brief');
				assert.ok(row.inWeek!.date >= '2026-11-23' && row.inWeek!.date <= '2026-11-29');
			}
			const writer = readFileSync(join(root, 'content', 'zoora-security', r.slug!, 'WRITER.md'), 'utf8');
			assert.match(writer, /\*\*Why it is this week's news:\*\* a follow-up on the incident: the headline names FixtureA/);
			assert.deepEqual(b.held, {count: 1, byReason: {'person-target': 1}, byCategory: {enforcement: 1}});
			const text = readFileSync(join(root, 'content', 'zoora-security', r.slug!, 'brief.json'), 'utf8');
			assert.ok(!text.includes('g-held-1'), 'a held story is never listed in the brief');
		} finally {
			cleanup();
		}
	});
});

describe('the radar\'s stage per outlet (radar output 2026-11-29)', () => {
	const disputed = () =>
		story({
			id: 'g-2026-11-26-northland-regulation',
			stage: 'passed',
			stageLabel: 'passed or issued',
			stageClass: 'final',
			sources: [src('examplewire', 'Example Wire', 'Northland moves to give watchdog power to freeze accounts', 'The bill would give the watchdog new powers.', {stage: 'proposed'}), src('exampleledger', 'Example Ledger', 'Northland lets watchdog freeze accounts', 'The watchdog can now freeze accounts.', {stage: 'passed'})],
			stageBySource: [
				{sourceId: 'examplewire', publisher: 'Example Wire', category: 'regulation', stage: 'proposed', stageLabel: 'proposed (not passed)', quote: 'Northland moves to give watchdog power', field: 'title'},
				{sourceId: 'exampleledger', publisher: 'Example Ledger', category: 'regulation', stage: 'passed', stageLabel: 'passed or issued', quote: 'Northland lets watchdog freeze accounts', field: 'title'},
			],
		});
	test('outlets that disagree: no single stage, provisional, never picked automatically, and no quote is carried', () => {
		const inc = storyAsIncident(disputed())!;
		assert.equal(inc.general?.stageDisputed, true);
		assert.equal(inc.general?.stageLabel, 'sources disagree on the stage');
		assert.equal(inc.general?.stageClass, 'provisional', 'never told at the most final stage an outlet gives');
		assert.deepEqual(inc.general?.stageBySource, [
			{publisher: 'Example Wire', stage: 'proposed', stageLabel: 'proposed (not passed)'},
			{publisher: 'Example Ledger', stage: 'passed', stageLabel: 'passed or issued'},
		]);
		assert.ok(!JSON.stringify(inc.general?.stageBySource).includes('watchdog'), 'the radar\'s quotes are not carried');
		const c = summarize(inc, 1, {date: '2026-11-28', previous: [], strongAnalysis: () => ({available: ['x'], why: []})});
		assert.equal(c.eligible, false);
		assert.match(c.reasons.join(' | '), /sources disagree on the stage/);
		assert.equal(c.stage, 'sources disagree');
		const [e] = judge(unionWeek([file('2026-11-28', [], [disputed()], true)], WEEK), {now: NOW});
		assert.match(e.reasons.join(' | '), /sources disagree on the stage/);
	});
	test('a story whose outlets agree keeps its stage; an outlet that states no stage is no disagreement', () => {
		const agree = story({stageBySource: [{sourceId: 'examplewire', publisher: 'Example Wire', stage: 'proposed', stageLabel: 'proposed (not passed)'}, {sourceId: 'exampleledger', publisher: 'Example Ledger', stage: 'unstated', stageLabel: 'stage not stated'}]});
		const inc = storyAsIncident(agree)!;
		assert.deepEqual([inc.general?.stageDisputed, inc.general?.stageLabel, inc.shortReady.ready], [false, 'proposed (not passed)', true]);
	});
	test('a withheld link is matched by its urlRef: a set-aside item never keeps a figure through a shared outlet address (repair round 1, 2026-11-29)', () => {
		// two items from one outlet, both links withheld (the url is only the outlet's address): one about the incident,
		// one a product article that is set aside. Its figure and fact must go even though its url equals the kept one's.
		const inc = vaultCase();
		const home = 'https://examplenews.example.com/';
		const keptItem: RadarSource = {id: 'examplenews', url: home, urlRef: 'u:aaaaaaaaaaaaaaaa', urlWithheld: 'names a person', title: 'Quillvault Starts Refunds After Device Tampering', excerpt: 'Quillvault said it would reimburse buyers.', publishedUtc: '2026-11-27T10:00:00Z', tier: 'B', publisher: 'Example News', kind: 'news'} as RadarSource;
		const product = inc.sources.find((s) => s.id === 'examplenews')!;
		Object.assign(product, {url: home, urlRef: 'u:bbbbbbbbbbbbbbbb', urlWithheld: 'names a person'});
		inc.sources.push(keptItem);
		inc.reportedLosses.push({amountUsd: 849, by: 'examplenews', url: home, urlRef: 'u:bbbbbbbbbbbbbbbb', quote: '$849', field: 'excerpt', tier: 'B'} as RadarIncident['reportedLosses'][number]);
		inc.facts.push({text: 'Example News states a figure of $849.', sourceId: 'examplenews', url: home, urlRef: 'u:bbbbbbbbbbbbbbbb', quote: '$849', field: 'excerpt'} as RadarIncident['facts'][number]);
		const {inc: out, notAbout} = aboutOnly(inc);
		assert.ok(notAbout.some((n) => n.url === 'u:bbbbbbbbbbbbbbbb'), JSON.stringify(notAbout));
		assert.ok(out.sources.some((s) => (s as RadarSource & {urlRef?: string}).urlRef === 'u:aaaaaaaaaaaaaaaa'));
		assert.deepEqual(out.reportedLosses.map((l) => l.amountUsd), [93000000]);
		assert.ok(!out.facts.some((f) => f.quote === '$849'), JSON.stringify(out.facts));
	});
	test('sources with name-free refs keep their own figures and facts when another item is set aside (repair round 2, 2026-11-29)', () => {
		// sourceKey returns the ref first; facts and figures carry a url. Matching them against refs only dropped every
		// figure and fact of the incident as soon as one item was not about it.
		const inc = vaultCase();
		const t = inc.sources.find((s) => s.tracker)!;
		const pm = inc.sources.find((s) => s.kind === 'postmortem')!;
		Object.assign(t, {ref: 'defillama-hacks@2026-10-09$93000000'});
		Object.assign(pm, {ref: 'examplepm@2026-10-16T08:00:00Z'});
		const product = inc.sources.find((s) => s.id === 'examplenews')!;
		Object.assign(product, {ref: 'examplenews@2026-11-26T09:00:00Z'});
		inc.reportedLosses.push({amountUsd: 93100000, by: 'examplepm', url: pm.url, quote: '$93.1 million', field: 'excerpt', tier: 'A', ref: 'examplepm@2026-10-16T08:00:00Z'} as RadarIncident['reportedLosses'][number]);
		inc.facts.push({text: 'Example Post-mortems states $93.1 million.', sourceId: 'examplepm', url: pm.url, quote: '$93.1 million', field: 'excerpt'} as RadarIncident['facts'][number]);
		const {inc: out, notAbout} = aboutOnly(inc);
		assert.deepEqual(notAbout.map((n) => n.sourceId), ['examplenews']);
		assert.deepEqual(out.reportedLosses.map((l) => l.amountUsd).sort(), [93000000, 93100000]);
		assert.equal(out.facts.length, 2, JSON.stringify(out.facts));
		assert.ok(!out.facts.some((f) => f.sourceId === 'examplenews'));
	});
});
