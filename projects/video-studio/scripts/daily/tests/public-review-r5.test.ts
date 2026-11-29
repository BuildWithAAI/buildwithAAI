/**
 * Public-copy review, round 5 (daily half). Every name here is made up (Zentrix, Ostrova, Vaultora, Quorrin Vexley,
 * Talvo Brenning, tbrenning, sablewick, FixtureSwap ...).
 *
 *  - blocking: a bare lower-case handle in a committed storyboard passed check-public (the news gate's public mode is
 *    now default-deny; here: check-public's storyboard check refuses it).
 *  - major: the weekly's person mark is sticky (a later unmarked row never lifts it; a person row is never merged and
 *    its tracker records are never carried).
 *  - major: the weekly's merge applies the round-3 identity rules (an ambiguous ref never joins two incidents, two
 *    different names never merge) and keeps two articles that share a ref apart.
 *  - major: the radar-30d comparison counts incidents with the ambiguous set (and says "up to").
 *  - minor: --include / --lead say why a row about a person is refused, and the brief no longer claims it was included.
 *  - minor: a staged script (storyboard.json, episode.json) needs the folder's approved approval.public.json.
 *  - minor: the weekly One Fix tip id and topic are closed vocabularies of channel.json.
 *  - minor: a full file's stored vetting counts only with basis "allowlist"; the withheld label gives the right reason.
 *  - minor: the mutation survivors of round 5 (N09, N10, N12) each get a test.
 */
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {folderProblems, publicStoryboardProblems, runCheckPublic} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';
import type {RadarHistory} from '../lib/history.ts';
import {radarComparison} from '../lib/opportunities.ts';
import {oneFixVocabulary, publicIncidentIdOk, publicWeeklyBrief, subjectOk, validatePublicBrief} from '../lib/public-brief.ts';
import {incidentTitle, readRadarFile} from '../lib/radar.ts';
import {aboutAPerson, PERSON_REASON} from '../lib/select.ts';
import type {RadarIncident} from '../lib/types.ts';
import {judge, planRundown, unionWeek, weekRangeOf, type WeekFile} from '../lib/weekly.ts';
import {incident, radarFile, stagedRepo, tempRoot, writeJsonFile} from './helpers.ts';

type J = Record<string, any>;
const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const WEEK = weekRangeOf('2026-W48')!;
const NOW = '2026-11-29T12:00:00Z';
const DAY = '2026-11-25';

const weekFile = (date: string, rows: RadarIncident[], time = 'T10:00:00Z'): WeekFile => ({date, path: `radar/${date}.json`, sha256: 'x', sweep: false, file: {...(radarFile(rows, date) as any), generatedUtc: `${date}${time}`}});

// ---------------------------------------------------------------------------------------------------------------
// check-public refuses the verify5 storyboard (a bare lower-case handle)

const withBinance = (fn: (dir: string) => void) => {
	const tmp = mkdtempSync(join(tmpdir(), 'r5-daily-'));
	try {
		cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(tmp, SLUG), {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
		fn(join(tmp, SLUG));
	} finally {
		rmSync(tmp, {recursive: true, force: true});
	}
};

describe('check-public refuses a storyboard with a bare lower-case handle (verify5 blocking)', () => {
	it('the committed storyboard passes, the planted one fails', () => {
		withBinance((dir) => {
			const path = join(dir, 'storyboard.json');
			const rel = `content/zoora-security/${SLUG}/storyboard.json`;
			assert.deepEqual(publicStoryboardProblems(STUDIO, path, rel), []);
			const sb = JSON.parse(readFileSync(path, 'utf8')) as J;
			sb.scenes[4].narration = "Badger's red flag: a recruiter named tbrenning who wants you to run their code.";
			sb.thumbnails[1].text = 'Ask tbrenning first';
			writeFileSync(path, JSON.stringify(sb));
			const problems = publicStoryboardProblems(STUDIO, path, rel);
			assert.ok(problems.some((p) => /R4\.(?:named-cue|unknown-word)/.test(p)), problems.join('\n'));
			assert.ok(problems.some((p) => /R4\.unknown-word at thumbnails/.test(p)), problems.join('\n'));
		});
	});
});

// ---------------------------------------------------------------------------------------------------------------
// the weekly's person mark is sticky

const news = (name: string, url: string, ref: string) => ({id: 'coindesk', url, title: `${name} drained of $3 million`, excerpt: `${name} was drained of $3 million on Tuesday, the team said in a post.`, publishedUtc: ref.split('@')[1], ref, tier: 'B', publisher: 'CoinDesk', kind: 'news'});
const trackerOfPerson = {id: 'slowmist-hacked', url: 'https://hacked.slowmist.io/x', title: 'SlowMist Hacked: sablewick (2026-11-25)', excerpt: 'sablewick · target: Wallet · reported loss $400,000', publishedUtc: null, ref: 'slowmist-hacked@2026-11-25$400000', tier: 'A', publisher: 'SlowMist', kind: 'structured', tracker: true, eventDate: DAY};

describe('the weekly person mark is sticky (verify5 major)', () => {
	const REF = 'coindesk@2026-11-25T10:00:00Z';
	const person = (id: string) => incident({id, protocol: 'Zentrix', type: 'exploit', dateUtc: DAY, lane: 'crypto', publicOmit: 'personRecord', sources: [news('Zentrix', 'https://www.coindesk.com/a', REF), trackerOfPerson] as never});
	const org = (id: string) => incident({id, protocol: 'Zentrix', type: 'exploit', dateUtc: DAY, lane: 'crypto', sources: [news('Zentrix', 'https://www.coindesk.com/a', REF)] as never});
	for (const [label, ids] of [['another id that shares the article', [`${DAY}-w20261126-1`, `${DAY}-zentrix`]], ['the same id on both days', [`${DAY}-zentrix`, `${DAY}-zentrix`]]] as const)
		it(label, () => {
			const entries = judge(unionWeek([weekFile('2026-11-26', [person(ids[0])]), weekFile('2026-11-27', [org(ids[1])])], WEEK), {now: NOW});
			for (const e of entries) {
				if (e.id === ids[0] || e.mergedIds.includes(ids[0])) {
					assert.ok(aboutAPerson(e.inc), `${e.id} is about a person`);
					assert.ok(e.reasons.includes(PERSON_REASON), e.reasons.join(' | '));
					assert.equal(e.eligible, false);
				}
				assert.ok(!e.inc.sources.some((s) => s.id === 'slowmist-hacked'), `${e.id} carries the person's record`);
				if (!aboutAPerson(e.inc)) assert.deepEqual(e.mergedIds.filter((m) => m === ids[0] && ids[0] !== ids[1]), [], 'a person row is never merged');
			}
		});
});

// ---------------------------------------------------------------------------------------------------------------
// the weekly merge applies the identity rules

describe('the weekly never merges two incidents on an ambiguous ref (verify5 major)', () => {
	const mk = (name: string, url: string, ref: string, amt: number) =>
		incident({id: `${DAY}-${name.toLowerCase()}`, protocol: name, type: 'exploit', dateUtc: DAY, lane: 'crypto', sources: [{...news(name, url, ref), title: `${name} drained of $${amt} million`}] as never, reportedLosses: [{amountUsd: amt * 1e6, by: 'coindesk', url, quote: `$${amt} million`, field: 'title', tier: 'B', ref}] as never});
	for (const ref of ['coindesk@2026-11-25T10:00:00Z', 'rekt-news@2026-11-25T00:00:00Z'])
		it(ref, () => {
			const es = unionWeek([weekFile('2026-11-26', [mk('Zentrix', 'https://www.coindesk.com/a', ref, 3), mk('Ostrova', 'https://www.coindesk.com/b', ref, 2)])], WEEK);
			assert.equal(es.length, 2, es.map((e) => e.id).join(', '));
			assert.ok(es.every((e) => e.mergedIds.length === 0));
			assert.ok(es.every((e) => e.inc.sources.length === 1));
		});
	it('two withheld incidents (no names to compare) that share a same-second ref stay two', () => {
		const ref = 'coindesk@2026-11-25T10:00:00Z';
		// read from a public copy (fresh clone): no headline, no link, the ref only
		const w = (id: string, amt: number) => {
			const x = mk('Unknown subject', '', ref, amt);
			return {...x, id, subjectVetted: false, sources: x.sources.map((s) => ({...s, url: '', title: '', excerpt: '', textMissing: true}))} as RadarIncident;
		};
		const es = unionWeek([weekFile('2026-11-26', [w(`${DAY}-w20261126-1`, 3), w(`${DAY}-w20261126-2`, 2)])], WEEK);
		assert.ok(es.every((e) => e.inc.sources.length === 1), 'the sources survive (public form)');
		assert.equal(es.length, 2, es.map((e) => `${e.id} ${e.mergedIds.join(',')}`).join(' | '));
	});
	it('one row with two articles of one outlet that share a same-second ref keeps both', () => {
		const ref = 'coindesk@2026-11-25T10:00:00Z';
		const row = mk('Zentrix', 'https://www.coindesk.com/a', ref, 3);
		(row.sources as unknown as J[]).push({...news('Zentrix', 'https://www.coindesk.com/a-follow-up', ref)});
		const es = unionWeek([weekFile('2026-11-26', [row])], WEEK);
		assert.equal(es[0].inc.sources.length, 2);
	});
	it('two different names never merge on a shared clean ref, and one story under two ids still does', () => {
		const ref = 'coindesk@2026-11-25T11:00:00Z';
		const a = mk('Zentrix', 'https://www.coindesk.com/a', ref, 3);
		const b = mk('Ostrova', 'https://www.coindesk.com/a', ref, 3);
		assert.equal(unionWeek([weekFile('2026-11-26', [a]), weekFile('2026-11-27', [b])], WEEK).length, 2);
		const again = {...a, id: `${DAY}-w20261127-1`};
		const merged = unionWeek([weekFile('2026-11-26', [a]), weekFile('2026-11-27', [again])], WEEK);
		assert.equal(merged.length, 1);
		assert.equal(merged[0].mergedIds.length, 1);
	});
});

// ---------------------------------------------------------------------------------------------------------------
// --include / --lead of a row about a person

describe('--include and --lead say why a row about a person is refused (verify5 minor)', () => {
	it('--lead names the reason', () => {
		const p = incident({id: `${DAY}-w20261126-3`, protocol: 'Withheld', subjectVetted: false, type: 'exploit', dateUtc: DAY, lane: 'crypto', publicOmit: 'personRecord'});
		const entries = judge(unionWeek([weekFile('2026-11-26', [p])], WEEK), {now: NOW, lead: p.id, include: [p.id]});
		const r = planRundown(entries, {now: NOW, lead: p.id, include: [p.id]});
		assert.ok(!r.ok);
		// fewer than the minimum stories fails before the lead; the lead message is pinned in public-review-r3
		assert.ok(entries[0].reasons.includes(PERSON_REASON));
	});
});

// ---------------------------------------------------------------------------------------------------------------
// radar-30d with the ambiguous set

describe('radar-30d counts incidents with the ambiguous set (verify5 major)', () => {
	it('two withheld incidents that share a same-second ref are two, and the count says "up to"', () => {
		const ref = 'coindesk@2026-11-20T10:00:00Z';
		const w = (id: string, url: string) => incident({id, protocol: 'Withheld', subjectVetted: false, subjectCanonical: null as never, type: 'exploit', dateUtc: '2026-11-20', lane: 'crypto', sources: [{...news('Withheld', url, ref)}] as never});
		const x = w('2026-11-20-w20261121-1', 'https://www.coindesk.com/x');
		const y = w('2026-11-20-w20261121-2', 'https://www.coindesk.com/y');
		const today = incident({id: '2026-11-28-zentrix', protocol: 'Zentrix', type: 'exploit', dateUtc: '2026-11-28', lane: 'crypto', sources: [news('Zentrix', 'https://www.coindesk.com/z', 'coindesk@2026-11-28T09:00:00Z')] as never});
		const files = Array.from({length: 8}, (_, i) => ({date: `2026-11-${String(20 + i).padStart(2, '0')}`, path: `x/${i}.json`}));
		const hist = (ambiguous?: Set<string>): RadarHistory => ({files, incidents: new Map([x, y].map((v) => [v.id, {incident: v, seenOn: ['2026-11-20']}])), from: '2026-10-29', to: '2026-11-28', generalStories: new Map(), generalFiles: [], problems: [], ...(ambiguous ? {ambiguousRefs: ambiguous} : {})});
		const without = radarComparison(today, hist()).opp.detail ?? '';
		const withSet = radarComparison(today, hist(new Set([ref]))).opp.detail ?? '';
		assert.match(without, /logged 2 exploit incidents/, 'the old count merged them');
		assert.match(withSet, /logged up to 3 exploit incidents/, withSet);
	});
});

// ---------------------------------------------------------------------------------------------------------------
// staged script without approval

describe('a staged storyboard needs the approved approval.public.json (verify5 minor)', () => {
	const sha = (f: string) => createHash('sha256').update(readFileSync(join(STUDIO, 'content', 'zoora-security', SLUG, f))).digest('hex');
	const approval = {schema: 'zoora-security/approval-public@1', slug: SLUG, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha('storyboard.json'), episodeSha256: sha('episode.json'), developing: false, postApproval: []};
	const run = async (o: {write?: J | null; stageApproval?: boolean; tracked?: boolean}) => {
		const root = mkdtempSync(join(tmpdir(), 'r5-approval-'));
		try {
			const dir = join(root, 'content', 'zoora-security', SLUG);
			mkdirSync(dir, {recursive: true});
			cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), dir, {recursive: true, filter: (p) => !/(?:brief|approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
			if (o.write) writeJsonFile(join(dir, 'approval.public.json'), o.write);
			const rel = `content/zoora-security/${SLUG}`;
			const paths = [`${rel}/storyboard.json`, ...(o.stageApproval ? [`${rel}/approval.public.json`] : [])];
			// D7: a real repository; the approval is staged, committed (tracked) or left untracked on disk
			stagedRepo(root, paths, o.tracked === false ? [`${rel}/approval.public.json`] : []);
			const r = await runCheckPublic({root, mode: 'staged', exec: realExec});
			return r.problems.filter((p) => /without the owner's approval/.test(p));
		} finally {
			rmSync(root, {recursive: true, force: true});
		}
	};
	it('no approval: refused', async () => assert.equal((await run({write: null})).length, 1));
	it('an approval on disk that is neither staged nor committed: refused', async () => assert.equal((await run({write: approval, tracked: false})).length, 1));
	it('an approval whose decision is not approved: refused', async () => assert.equal((await run({write: {...approval, decision: 'rejected'}, stageApproval: true})).length, 1));
	it('the approved record staged with it: accepted', async () => assert.deepEqual(await run({write: approval, stageApproval: true}), []));
	it('the approved record already committed and unchanged: accepted', async () => assert.deepEqual(await run({write: approval, tracked: true}), []));
});

// ---------------------------------------------------------------------------------------------------------------
// the weekly One Fix: closed vocabularies

describe('the weekly One Fix tip id and topic are closed vocabularies (verify5 minor)', () => {
	const base = {week: '2026-W48', slug: '2026-11-29-weekly', generatedAt: '2026-11-29T10:00:00Z', rundown: [], sources: []};
	it('a name slug in either field becomes null, and a forged document is refused', () => {
		const v = oneFixVocabulary();
		assert.ok(v.tipIds.has('opsec-wallets') && v.topics.has('phishing'), 'channel.json is read');
		const w = publicWeeklyBrief({...base, oneFix: {from: 'opsec-tip', tipId: 'qvexley-tip', topic: 'quorrin-vexley'}});
		assert.deepEqual([w.oneFix?.tipId, w.oneFix?.topic], [null, null]);
		assert.deepEqual(validatePublicBrief(w), []);
		const ok = publicWeeklyBrief({...base, oneFix: {from: 'opsec-tip', tipId: 'opsec-wallets', topic: 'phishing'}});
		assert.deepEqual([ok.oneFix?.tipId, ok.oneFix?.topic], ['opsec-wallets', 'phishing']);
		const forged = {...ok, oneFix: {from: 'opsec-tip', tipId: 'quorrin-vexley', topic: 'talvo-brenning', incidentId: null}};
		const p = validatePublicBrief(forged);
		assert.ok(p.some((x) => x.startsWith('oneFix.tipId')) && p.some((x) => x.startsWith('oneFix.topic')), p.join(' | '));
	});
});

// ---------------------------------------------------------------------------------------------------------------
// stored vetting and the withheld label

describe('a full file\'s stored vetting counts only with basis "structuredRecord" (verify5 minor, D6)', () => {
	it('a missing, null, misspelt, "record" or pre-D6 "allowlist" basis vets nothing', () => {
		const t = tempRoot();
		try {
			for (const [basis, vetted] of [['structuredRecord', true], ['allowlist', false], [undefined, false], [null, false], ['structuredrecord', false], ['allowlisted', false], ['record', false]] as const) {
				const row = {...incident({id: '2026-11-24-fixtureswap', protocol: 'FixtureSwap'})} as J;
				if (basis === undefined) delete row.subjectBasis;
				else row.subjectBasis = basis;
				const path = join(t.root, `r-${String(basis)}.json`);
				writeJsonFile(path, {...radarFile([row as RadarIncident], '2026-11-24'), mode: 'live'});
				const r = readRadarFile(path, '2026-11-24', 'live');
				assert.ok(r.ok, !r.ok ? r.error : '');
				if (r.ok) assert.equal(r.file.top[0].subjectVetted, vetted, String(basis));
			}
		} finally {
			t.cleanup();
		}
	});
	it('the withheld label gives the reason', () => {
		const org = incident({id: '2026-11-24-w20261124-1', protocol: 'Marlowfen Labs', subjectVetted: false});
		assert.match(incidentTitle(org), /subject withheld: not on the reviewed allowlist/);
		assert.match(incidentTitle({...org, publicOmit: 'personRecord'}), /subject withheld: it may be a person/);
	});
});

// ---------------------------------------------------------------------------------------------------------------
// mutation survivors of round 5

describe('round-5 mutation survivors (N09, N10, N12)', () => {
	const allow = new Set(['Zentrix', 'Vaultora', 'Zentrix (Quorrin)']);
	it('N09: "zentrix-vaultora" is not two allowlist slugs joined by "and"', () => {
		assert.ok(publicIncidentIdOk('2026-11-24-zentrix-and-vaultora', allow));
		assert.ok(!publicIncidentIdOk('2026-11-24-zentrix-vaultora', allow));
	});
	it('N12: an allowlist entry holding "(" is refused as a subject', () => {
		assert.ok(subjectOk('Zentrix', allow));
		assert.ok(!subjectOk('Zentrix (Quorrin)', allow));
	});
	it('N10: a brief.public.json whose subject is an allowlist string but has no subjectBasis cannot name the folder', () => {
		withBinance((dir) => {
			const rel = `content/zoora-security/${SLUG}/brief.public.json`;
			assert.deepEqual(folderProblems(dir, rel, SLUG), []);
			const pb = JSON.parse(readFileSync(join(dir, 'brief.public.json'), 'utf8')) as J;
			delete pb.incident.subjectBasis;
			writeFileSync(join(dir, 'brief.public.json'), JSON.stringify(pb));
			assert.ok(folderProblems(dir, rel, SLUG).some((p) => /not a public folder slug/.test(p)));
		});
	});
});
