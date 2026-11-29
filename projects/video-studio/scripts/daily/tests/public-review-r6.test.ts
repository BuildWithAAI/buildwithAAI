/**
 * Public copy, sixth verification (repair round 7), in a real temporary git repository:
 *  - D2 (verify6:day-two major): check-public --staged trusts only reviewed inputs. It refuses to run, exit 1, when
 *    scripts/news, scripts/daily or scripts/radar differ from HEAD (a tracked change or an untracked file that is not
 *    ignored); --all warns and runs. An unstaged allowlist edit that would let a staged storyboard pass is refused.
 *  - verify6:code minor 2: approval.public.json names the exact bytes approved; a storyboard edited after the approval
 *    is refused.
 * Every name here is made up (Marlowfen).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {gateInputChanges, gateInputsMessage, runCheckPublic} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const FOLDER = `content/zoora-security/${SLUG}`;

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', args, {cwd, encoding: 'utf8', env: {...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

/** A repository with the committed binance folder, the real allowlist and sources.json, all committed (HEAD). */
const repo = () => {
	const top = mkdtempSync(join(tmpdir(), 'check-public-r6-'));
	const root = join(top, 'projects', 'video-studio');
	for (const f of ['scripts/news/allowlist.json', 'scripts/radar/sources.json', 'content/zoora-security/channel.json']) {
		mkdirSync(join(root, f, '..'), {recursive: true});
		cpSync(join(STUDIO, f), join(root, f));
	}
	mkdirSync(join(root, 'scripts', 'daily'), {recursive: true});
	writeFileSync(join(root, 'scripts', 'daily', 'README.md'), 'the daily (placeholder)\n');
	mkdirSync(join(root, FOLDER), {recursive: true});
	for (const f of ['brief.public.json', 'storyboard.json', 'episode.json']) cpSync(join(STUDIO, FOLDER, f), join(root, FOLDER, f));
	git(top, 'init', '-q');
	git(top, 'add', '-A');
	git(top, 'commit', '-q', '-m', 'base');
	const approve = () =>
		writeFileSync(
			join(root, FOLDER, 'approval.public.json'),
			`${JSON.stringify({schema: 'zoora-security/approval-public@1', slug: SLUG, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha(join(root, FOLDER, 'storyboard.json')), episodeSha256: sha(join(root, FOLDER, 'episode.json')), developing: false, postApproval: []}, null, 2)}\n`,
		);
	const editStoryboard = (from: string, to: string) => {
		const p = join(root, FOLDER, 'storyboard.json');
		const before = readFileSync(p, 'utf8');
		assert.ok(before.includes(from));
		writeFileSync(p, before.replace(from, to));
	};
	const stage = () => git(root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
	const check = async (mode: 'staged' | 'all' = 'staged') => {
		const logs: string[] = [];
		const r = await runCheckPublic({root, mode, exec: realExec, log: (l) => logs.push(l), ...(mode === 'all' ? {paths: [`${FOLDER}/storyboard.json`]} : {})});
		return {...r, logs};
	};
	return {top, root, approve, editStoryboard, stage, check, cleanup: () => rmSync(top, {recursive: true, force: true})};
};

/** The storyboard names a made-up organisation that is not on the reviewed allowlist (mid-sentence: R4.unknown-name). */
const NAMED: [string, string] = ["led to Binance's signing service", "led to Marlowfen's signing service"];

describe('D2: check-public --staged trusts only reviewed inputs (verify6:day-two major)', () => {
	it('a clean tree: the approved, staged binance folder passes', async () => {
		const t = repo();
		try {
			t.approve();
			t.stage();
			const r = await t.check();
			assert.equal(r.exitCode, 0, r.logs.join('\n'));
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: [], upstream: false});
		} finally {
			t.cleanup();
		}
	});

	it('an unstaged allowlist edit that would let a staged storyboard pass: --staged refuses to run (exit 1), --all warns', async () => {
		const t = repo();
		try {
			t.editStoryboard(...NAMED);
			t.approve();
			t.stage();
			// the reviewed allowlist refuses the name
			const clean = await t.check();
			assert.equal(clean.exitCode, 1);
			assert.ok(clean.problems.some((p) => /news gate \(public\) R4\./.test(p)), clean.problems.join('\n'));
			assert.ok(clean.logs.some((l) => /only the owner adds names to scripts\/news\/allowlist\.json, in a reviewed edit/.test(l)), 'the fix hint never says "add it"');
			// the session adds the name to the allowlist on disk and does not stage it
			const allowPath = join(t.root, 'scripts', 'news', 'allowlist.json');
			const allow = JSON.parse(readFileSync(allowPath, 'utf8')) as {organisations: string[]};
			allow.organisations.push('Marlowfen');
			writeFileSync(allowPath, JSON.stringify(allow, null, 2));
			// a developer's --all now passes the storyboard (the edit WOULD let it pass), with a clear warning
			const all = await t.check('all');
			assert.equal(all.exitCode, 0, all.problems.join('\n'));
			assert.ok(all.logs.some((l) => /WARNING: the gate's own code and data .* differ from HEAD/.test(l)), all.logs.join('\n'));
			// the automated path's gate refuses to run at all
			const staged = await t.check();
			assert.equal(staged.exitCode, 1);
			assert.deepEqual(staged.checked, []);
			assert.match(staged.problems[0], /^REFUSED: the gate's own code and data \(scripts\/news, scripts\/daily, scripts\/radar and the 6 other files the gate imports or reads\) differ from HEAD or its upstream: 1 changed, missing or extra file\(s\).*commit nothing and report this/);
			assert.ok(!staged.problems.join('\n').includes('Marlowfen'), 'the refusal names paths, never a value');
		} finally {
			t.cleanup();
		}
	});

	it('an untracked file under scripts/news: refused; an ignored file does not count', async () => {
		const t = repo();
		try {
			t.approve();
			t.stage();
			writeFileSync(join(t.root, '.gitignore'), 'scripts/news/words.txt\n');
			git(t.root, 'add', '.gitignore');
			git(t.root, 'commit', '-q', '-m', 'ignore');
			t.stage();
			writeFileSync(join(t.root, 'scripts', 'news', 'words.txt'), 'ignored\n');
			assert.equal((await t.check()).exitCode, 0, 'a gitignored file is not an input change');
			writeFileSync(join(t.root, 'scripts', 'news', 'extra-names.json'), '{}\n');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*differ from HEAD or its upstream: 1 changed, missing or extra file\(s\), e\.g\. scripts\/news\/extra-names\.json/);
		} finally {
			t.cleanup();
		}
	});

	it('an edited scripts/radar/sources.json: refused (staged or not)', async () => {
		const t = repo();
		try {
			t.approve();
			t.stage();
			const p = join(t.root, 'scripts', 'radar', 'sources.json');
			writeFileSync(p, readFileSync(p, 'utf8').replace(/\s*$/, '\n\n'));
			assert.equal((await t.check()).exitCode, 1);
			git(t.root, 'add', 'scripts/radar/sources.json');
			const r = await t.check();
			assert.equal(r.exitCode, 1, 'a staged edit of a gate input is not HEAD either');
			assert.match(r.problems[0], /scripts\/radar\/sources\.json/);
		} finally {
			t.cleanup();
		}
	});

	it('git status failing: --staged refuses, --all warns', () => {
		const failing = gateInputsMessage({ok: false, error: 'git status failed (exit 128)'});
		assert.match(failing ?? '', /could not be compared with HEAD/);
		assert.equal(gateInputsMessage({ok: true, changed: [], upstream: false}), null);
	});
});

describe('approval.public.json names the approved bytes (verify6:code minor 2)', () => {
	it('a storyboard edited after the approval is refused; an approval without the hashes is refused', async () => {
		const t = repo();
		try {
			t.approve();
			t.editStoryboard('Use a spare laptop', 'Use a spare computer');
			t.stage();
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((p) => p === `${FOLDER}/storyboard.json: not the file the owner approved (its sha256 differs from approval.public.json): rebuild, send the new packet and approve again; never edit a script after APPROVE`), r.problems.join('\n'));
			// the same storyboard approved: passes
			t.approve();
			t.stage();
			assert.equal((await t.check()).exitCode, 0);
			// an approval without the hashes (the round-5 form): refused
			const ap = join(t.root, FOLDER, 'approval.public.json');
			const {storyboardSha256: _s, episodeSha256: _e, ...old} = JSON.parse(readFileSync(ap, 'utf8')) as Record<string, unknown>;
			writeFileSync(ap, JSON.stringify(old));
			t.stage();
			const o = await t.check();
			assert.equal(o.exitCode, 1);
			assert.ok(o.problems.some((p) => /approval\.public\.json: storyboardSha256: not a sha256/.test(p)), o.problems.join('\n'));
			assert.ok(o.problems.some((p) => /staged without the owner's approval/.test(p)), o.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a staged episode.json when the approval recorded none (episodeSha256 null) is refused', async () => {
		const t = repo();
		try {
			t.approve();
			const ap = join(t.root, FOLDER, 'approval.public.json');
			writeFileSync(ap, JSON.stringify({...(JSON.parse(readFileSync(ap, 'utf8')) as object), episodeSha256: null}));
			const p = join(t.root, FOLDER, 'episode.json');
			writeFileSync(p, `${readFileSync(p, 'utf8')}\n`);
			git(t.root, 'add', `${FOLDER}/episode.json`, `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.ok(r.problems.includes(`${FOLDER}/episode.json: not the file the owner approved (its sha256 differs from approval.public.json): rebuild, send the new packet and approve again; never edit a script after APPROVE`), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// D5 (verify6:day-two 3, verify6:code 3): a withheld row whose id changed because its only refs were ambiguous

describe('possibly covered: check by hand (D5)', async () => {
	const {possiblyCovered} = await import('../lib/corrections.ts');
	const {runPrepare} = await import('../lib/prepare.ts');
	const {dayPaths} = await import('../lib/paths.ts');
	const {fakeExec, fixtureSwap, incident, NOW, seedRadarDay, tempRoot, writeJsonFile} = await import('./helpers.ts');
	const MID = 'examplewire@2026-11-19T00:00:00Z';
	const EPISODE_ID = '2026-11-19-w20261120-1';
	const approvedWithheld = (root: string) => {
		const slug = '2026-11-20-exploit-0a1b2c';
		const dir = join(root, 'content', 'zoora-security', slug);
		writeJsonFile(join(dir, 'approval.public.json'), {schema: 'zoora-security/approval-public@1', slug, decision: 'approved', approvedAt: '2026-11-20T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: 'b'.repeat(64), episodeSha256: null, developing: false, postApproval: []});
		writeJsonFile(join(dir, 'brief.public.json'), {version: 1, schema: 'zoora-security/daily-brief-public@1', channel: 'zoora-security', slug, date: '2026-11-20', generatedAt: '2026-11-20T10:00:00Z', status: 'confirmed', format: 'daily-short', incident: {id: EPISODE_ID, subject: null, subjectWithheld: true, type: 'exploit', lane: 'crypto', dateUtc: '2026-11-19', status: 'confirmed', mechanismStatus: 'stated', mechanismKnown: true, userSide: false, docRef: null, sourceKeys: [MID]}, sources: [{id: 'examplewire', feed: 'examplewire', ref: MID, publisher: 'Example Wire', tier: 'B', kind: 'news', publishedAt: '2026-11-19', eventDate: null, citeAs: 'Example Wire article, 2026-11-19', urlPublic: 'https://news.example.com/'}], reportedLosses: [], radar: {runDate: '2026-11-20', mode: 'live', publicPath: 'content/zoora-security/radar/2026-11-20.json'}});
		writeJsonFile(join(dir, 'storyboard.json'), {scenes: [{id: 's01', narration: 'A pool was drained [src:examplewire].'}]});
		return slug;
	};
	// today's withheld row: a new id (its only ref is a midnight ref, never identity), and the radar's D5 mark
	const today = (mark: boolean) =>
		incident({id: '2026-11-19-w20261124-1', protocol: 'Unknown subject', subjectVetted: false, subjectCanonical: null, dateUtc: '2026-11-19', type: 'exploit', lane: 'crypto', status: 'confirmed', ...(mark ? {possiblySameAs: EPISODE_ID} : {}), sources: [{id: 'examplewire', url: 'https://news.example.com/pool', ref: MID, title: 'Pool drained', excerpt: 'A pool was drained.', publishedUtc: '2026-11-19', tier: 'B', publisher: 'Example Wire', kind: 'news'}] as never});

	it('an approved episode the radar does not match, and a row marked "possibly the same": listed, never matched', () => {
		const t = tempRoot();
		try {
			const slug = approvedWithheld(t.root);
			const contentRoot = join(t.root, 'content', 'zoora-security');
			const file = (mark: boolean) => ({schema: 'zoora-security/radar@1', runDate: '2026-11-24', top: [today(mark)], alsoSeen: [], general: null}) as never;
			assert.deepEqual(possiblyCovered({contentRoot, radar: file(true), date: '2026-11-24'}), [{slug, episodeIncidentId: EPISODE_ID, radarIncidentId: '2026-11-19-w20261124-1'}]);
			assert.deepEqual(possiblyCovered({contentRoot, radar: file(false), date: '2026-11-24'}), [], 'no mark: nothing (and never a match)');
			assert.deepEqual(possiblyCovered({contentRoot, radar: file(true), date: '2026-12-10'}), [], 'outside the 14-day window');
		} finally {
			t.cleanup();
		}
	});

	it('prepare.md says "possibly covered: check by hand" under the corrections to check', () => {
		const t = tempRoot();
		try {
			approvedWithheld(t.root);
			seedRadarDay(t.root, [fixtureSwap(), today(true)]);
			const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
			assert.ok(r.exitCode === 0 || r.exitCode === 3, r.messages.join('\n'));
			const md = readFileSync(dayPaths(t.root, '2026-11-24').prepareMd, 'utf8');
			assert.match(md, /## Corrections to check by hand \(1\)\n\n- `2026-11-19-w20261124-1`: possibly covered: check by hand\. The radar marks it as possibly the same as `2026-11-19-w20261120-1`/);
			assert.ok(r.messages.some((m) => /possibly covered: check by hand/.test(m)), r.messages.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// verify6:day-two minor 4: no empty quoted title in the weekly rundown

describe('the weekly rundown prints no quoted title when none is stored', async () => {
	const {rundownMd} = await import('../lib/weekly-run.ts');
	const {incident} = await import('./helpers.ts');
	const entry = (title: string) =>
		({id: '2026-11-21-w20261124-1', inWeek: {date: '2026-11-23', publisher: 'Example Wire', tier: 'B', title, why: 'Example Wire reports it (read from the public radar copy: no headline stored)'}, notAbout: [{publisher: 'Example Post', tier: 'B', publishedUtc: '2026-11-23T10:00:00Z', title, reason: 'a round-up'}], downgraded: null, kind: 'incident', laneGroup: 'security', inc: incident({id: '2026-11-21-w20261124-1', protocol: 'Unknown subject'}), mergedIds: [], seenOn: [], lastReadUtc: '2026-11-24T10:00:00Z', weeklyScore: 50, weekDate: '2026-11-23', wentBack: false, storedWords: 0, articles: 1, eligible: false, leadEligible: false, reasons: ['thin']}) as never;
	const md = (title: string) => rundownMd({week: '2026-W48', line: 'x', decision: 'y', entries: [entry(title)], rundown: null, toPin: [], held: 0, files: [], sweepNote: ''});
	it('a public-copy item: no ""', () => {
		const out = md('');
		assert.ok(!out.includes('""'), out);
		assert.match(out, /Example Wire \(B\), Example Wire reports it/);
		assert.match(out, /Example Post \(B, 2026-11-23\): a round-up\./);
	});
	it('a stored title is still quoted', () => assert.match(md('Pool drained'), /Example Wire \(B\), "Pool drained", Example Wire reports it/));
});

// ---------------------------------------------------------------------------------------------------------------
// D1 downstream: a row the radar omits as a person row under a VETTED subject (subjectVetted, an allowlisted canonical
// name, a named id in the local full file, publicOmit "personRecord") is never named and never a video

describe('D1: a person row under an allowlisted subject is never named, picked or included', async () => {
	const {subjectKnown, incidentTitle, incidentName} = await import('../lib/radar.ts');
	const {aboutAPerson, dateSlugFor, PERSON_REASON, selectCandidates} = await import('../lib/select.ts');
	const {runPrepare} = await import('../lib/prepare.ts');
	const {fakeExec, fixtureSwap, NOW, seedRadarDay, tempRoot} = await import('./helpers.ts');
	const d1 = () => ({...fixtureSwap(), subjectVetted: true, subjectBasis: 'structuredRecord' as const, subjectCanonical: 'FixtureSwap', publicOmit: 'personRecord' as const});

	it('the vetted name is withheld everywhere the daily prints it', () => {
		const plain = {...fixtureSwap(), subjectVetted: true, subjectBasis: 'structuredRecord' as const, subjectCanonical: 'FixtureSwap'};
		assert.equal(subjectKnown(plain), true, 'unmarked, the same row is named (the test is not vacuous)');
		const inc = d1();
		assert.equal(subjectKnown(inc), false);
		assert.equal(aboutAPerson(inc), true);
		for (const text of [incidentTitle(inc), incidentName(inc), dateSlugFor('2026-11-24', inc)]) assert.ok(!/fixtureswap/i.test(text), text);
		assert.match(incidentTitle(inc), /subject withheld: it may be a person/);
	});

	it('never picked automatically, and --pick refuses it', () => {
		const ctx = {date: '2026-11-24', previous: [], strongAnalysis: () => ({available: ['radar-30d'], why: []})};
		const auto = selectCandidates([d1()], ctx);
		assert.equal(auto.primary, null);
		assert.ok(auto.considered[0]?.reasons.includes(PERSON_REASON));
		const t = tempRoot();
		try {
			seedRadarDay(t.root, [d1()]);
			const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW, pick: '2026-11-23-fixtureswap'});
			assert.notEqual(r.exitCode, 0, r.messages.join('\n'));
			assert.ok(r.messages.some((m) => /about a person/.test(m)), r.messages.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

// ---------------------------------------------------------------------------------------------------------------
// D4: check-public's storyboard check fails closed, with the command, when the vocabulary is not the pinned one

describe('D4: the public storyboard check fails closed without the pinned vocabulary', async () => {
	const {DEFAULT_VOCABULARY_FILES, useVocabularyFiles} = await import('../../news/lib/names.ts');
	const {publicStoryboardProblems} = await import('../lib/check-public.ts');
	it('a wrong pin: one problem line that names the build command', () => {
		const dir = mkdtempSync(join(tmpdir(), 'r6-pin-'));
		try {
			const pin = join(dir, 'words.sha256');
			writeFileSync(pin, `${'0'.repeat(64)}  words.txt\n`);
			useVocabularyFiles({...DEFAULT_VOCABULARY_FILES, pin});
			const abs = join(STUDIO, FOLDER, 'storyboard.json');
			const p = publicStoryboardProblems(STUDIO, abs, `${FOLDER}/storyboard.json`);
			assert.equal(p.length, 1, p.join('\n'));
			assert.match(p[0], /public vocabulary unavailable: .*does not match the pin.*fails closed: run \.venv-voice\/bin\/python scripts\/news\/build-words\.py \(after scripts\/voice\/setup\.sh, which installs misaki from scripts\/voice\/requirements\.txt\)/);
		} finally {
			useVocabularyFiles(null);
			rmSync(dir, {recursive: true, force: true});
		}
		assert.deepEqual(publicStoryboardProblems(STUDIO, join(STUDIO, FOLDER, 'storyboard.json'), `${FOLDER}/storyboard.json`), [], 'the pinned list: the committed storyboard passes');
	});
});
