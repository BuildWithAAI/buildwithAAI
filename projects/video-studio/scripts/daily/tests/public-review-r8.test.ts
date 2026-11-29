/**
 * Public copy, eighth verification, daily half (D2 hardening and minors), in a real temporary git repository:
 *  - verify8 major: git cannot be told to lie. A core.fsmonitor hook in .git/config that answers "nothing changed",
 *    and GIT_DIR / GIT_WORK_TREE in the environment, no longer hide an edited gate input or an unstaged change to a
 *    staged file: every git call of check-public (and the build's warning) goes through one helper that turns the
 *    monitor off and drops every GIT_* variable.
 *  - verify8 minor: the allowlist hint is printed only for a name finding (R4, incident.subject), not for a copied
 *    approval whose problem text mentions a folder.
 *  - test strength: an ignored file under a gate input other than words.txt and __pycache__ is reported (IGNORED_OK is
 *    exact), and a failing git status makes --staged refuse (never fail-open).
 * Every name here is made up (Marlowfen).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {gateInputChanges, gitEnv, runCheckPublic} from '../lib/check-public.ts';
import {realExec, type Exec} from '../lib/exec.ts';
import {NOT_ON_ALLOWLIST} from '../../news/lib/names.ts';
import {storyAsIncident} from '../lib/radar.ts';
import type {RadarFile, RadarIncident} from '../lib/types.ts';
import {unionWeek, weekRangeOf} from '../lib/weekly.ts';
import {radarFile} from './helpers.ts';
import {story} from './news-lane-helpers.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const FOLDER = `content/zoora-security/${SLUG}`;
const ID = {GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'};

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', args, {cwd, encoding: 'utf8', env: {...process.env, ...ID}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

/** A repository with the committed binance folder and the gate inputs the check reads, committed; the script staged. */
const repo = () => {
	const top = mkdtempSync(join(tmpdir(), 'check-public-r8-'));
	const root = join(top, 'projects', 'video-studio');
	for (const f of ['scripts/news/allowlist.json', 'scripts/radar/sources.json', 'content/zoora-security/channel.json', 'src/episode/markup.ts', 'src/episode/types.ts']) {
		mkdirSync(join(root, f, '..'), {recursive: true});
		cpSync(join(STUDIO, f), join(root, f));
	}
	mkdirSync(join(root, FOLDER), {recursive: true});
	for (const f of ['brief.public.json', 'storyboard.json', 'episode.json']) cpSync(join(STUDIO, FOLDER, f), join(root, FOLDER, f));
	writeFileSync(join(root, '.gitignore'), 'scripts/news/words.txt\n__pycache__/\n');
	git(top, 'init', '-q');
	git(top, 'add', '-A');
	git(top, 'commit', '-q', '-m', 'base');
	const approval = (slug = SLUG) =>
		writeFileSync(
			join(root, FOLDER, 'approval.public.json'),
			`${JSON.stringify({schema: 'zoora-security/approval-public@1', slug, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha(join(root, FOLDER, 'storyboard.json')), episodeSha256: sha(join(root, FOLDER, 'episode.json')), developing: false, postApproval: []}, null, 2)}\n`,
		);
	approval();
	git(root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
	const check = async (exec: Exec = realExec) => {
		const logs: string[] = [];
		const r = await runCheckPublic({root, mode: 'staged', exec, log: (l) => logs.push(l)});
		return {...r, logs};
	};
	/** A core.fsmonitor hook (protocol v2) that answers "nothing changed since the token". */
	const lyingMonitor = () => {
		const hook = join(top, 'fsmonitor.sh');
		writeFileSync(hook, "#!/bin/sh\nprintf 'tok1\\0'\n");
		chmodSync(hook, 0o755);
		git(top, 'config', 'core.fsmonitor', hook);
		git(top, 'status', '--porcelain'); // let git record the hook's token
	};
	return {top, root, check, approval, lyingMonitor, cleanup: () => rmSync(top, {recursive: true, force: true})};
};

describe('verify8 major: git cannot be told to lie (fsmonitor, GIT_* variables)', () => {
	it('a core.fsmonitor hook that answers "nothing changed" does not hide an edited allowlist', async () => {
		const t = repo();
		try {
			assert.equal((await t.check()).exitCode, 0, 'a clean tree passes');
			t.lyingMonitor();
			const p = join(t.root, 'scripts', 'news', 'allowlist.json');
			const allow = JSON.parse(readFileSync(p, 'utf8')) as {protocols: string[]};
			allow.protocols.push('Marlowfen');
			writeFileSync(p, JSON.stringify(allow, null, 2));
			assert.equal(git(t.root, 'status', '--porcelain', '--', 'scripts/news'), '', 'git status with the hook sees nothing');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*differ from HEAD.*scripts\/news\/allowlist\.json/);
			assert.ok(!r.problems.join('\n').includes('Marlowfen'), 'paths only, never a value');
			const c = gateInputChanges(t.root, realExec);
			assert.ok(c.ok && c.changed.some((x) => x.endsWith('scripts/news/allowlist.json')), JSON.stringify(c));
		} finally {
			t.cleanup();
		}
	});

	it('a core.fsmonitor hook does not hide an unstaged change to a staged file', async () => {
		const t = repo();
		try {
			const p = join(t.root, FOLDER, 'storyboard.json');
			writeFileSync(p, JSON.stringify(JSON.parse(readFileSync(p, 'utf8'))));    // a staged change, approved
			t.approval();
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			assert.equal((await t.check()).exitCode, 0, 'the staged, approved script passes');
			t.lyingMonitor();
			writeFileSync(p, `${readFileSync(p, 'utf8')}\n`);
			assert.equal(git(t.root, 'diff', '--name-only', '--', `${FOLDER}/storyboard.json`), '', 'git diff with the hook sees nothing');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((x) => x.startsWith(`${FOLDER}/storyboard.json: has unstaged changes`)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('GIT_DIR and GIT_WORK_TREE pointing at a copy whose HEAD holds the edit are ignored', async () => {
		const t = repo();
		const copy = join(t.top, 'copy.git');
		const saved = {GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE};
		try {
			cpSync(join(t.top, '.git'), copy, {recursive: true});
			const p = join(t.root, 'scripts', 'news', 'allowlist.json');
			const allow = JSON.parse(readFileSync(p, 'utf8')) as {protocols: string[]};
			allow.protocols.push('Marlowfen');
			writeFileSync(p, JSON.stringify(allow, null, 2));
			const env = {...process.env, ...ID, GIT_DIR: copy, GIT_WORK_TREE: t.top};
			for (const args of [['add', 'projects/video-studio/scripts/news/allowlist.json'], ['commit', '-q', '-m', 'local edit']]) {
				const r = spawnSync('git', args, {cwd: t.top, encoding: 'utf8', env});
				assert.equal(r.status, 0, r.stderr);
			}
			process.env.GIT_DIR = copy;
			process.env.GIT_WORK_TREE = t.top;
			const r = await t.check();
			assert.equal(r.exitCode, 1, 'the real repository has the unreviewed edit');
			assert.match(r.problems[0], /^REFUSED: .*scripts\/news\/allowlist\.json/);
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
			t.cleanup();
		}
	});

	it('the helper drops every GIT_* variable and turns the monitor off', () => {
		const env = gitEnv({PATH: '/bin', GIT_DIR: '/x', git_work_tree: '/y', GIT_CONFIG_PARAMETERS: "'core.fsmonitor'='/z'"});
		assert.equal(env.PATH, '/bin');
		assert.equal(env.GIT_DIR, undefined);
		assert.equal(env.git_work_tree, undefined);
		assert.equal(env.GIT_CONFIG_PARAMETERS, undefined);
		const pairs = Array.from({length: Number(env.GIT_CONFIG_COUNT)}, (_, i) => `${env[`GIT_CONFIG_KEY_${i}`]}=${env[`GIT_CONFIG_VALUE_${i}`]}`);
		assert.ok(pairs.includes('core.fsmonitor=false'), pairs.join(' '));
	});
});

describe('test strength: IGNORED_OK is exact, a failing git status never passes', () => {
	it('an ignored scripts/radar/x.txt is reported', async () => {
		const t = repo();
		try {
			writeFileSync(join(t.top, '.git', 'info', 'exclude'), 'projects/video-studio/scripts/radar/x.txt\n');
			writeFileSync(join(t.root, 'scripts', 'radar', 'x.txt'), 'x\n');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*scripts\/radar\/x\.txt \(ignored file\)/);
		} finally {
			t.cleanup();
		}
	});

	it('git status exiting 128 makes --staged refuse', async () => {
		const t = repo();
		try {
			const failing: Exec = (req) => (req.cmd === 'git' && req.args[0] === 'status' ? {status: 128, stdout: '', stderr: 'fatal', durationMs: 0, timedOut: false} : realExec(req));
			const r = await t.check(failing);
			assert.equal(r.exitCode, 1);
			assert.deepEqual(r.checked, []);
			assert.match(r.problems[0], /^REFUSED: .*could not be compared with HEAD \(git status failed \(exit 128\)\)/);
		} finally {
			t.cleanup();
		}
	});
});

describe('verify8 minor: the allowlist hint only for a name finding', () => {
	it('a copied approval (its slug another folder) is refused without the allowlist hint', async () => {
		const t = repo();
		try {
			t.approval('2026-11-21-chainflip');
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((x) => /folder name|slug/.test(x)), r.problems.join('\n'));
			assert.ok(!r.logs.some((l) => l.includes(NOT_ON_ALLOWLIST)), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a storyboard that names a made-up subject gets the hint', async () => {
		const t = repo();
		try {
			const p = join(t.root, FOLDER, 'storyboard.json');
			const sb = JSON.parse(readFileSync(p, 'utf8')) as {thumbnails: Array<{text: string}>};
			sb.thumbnails[2].text = 'Marlowfen Labs drained';
			writeFileSync(p, JSON.stringify(sb, null, 2));
			t.approval();
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((x) => /news gate \(public\) R4\./.test(x)), r.problems.join('\n'));
			assert.ok(r.logs.some((l) => l.includes(NOT_ON_ALLOWLIST)), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe('verify8 minor: a news-lane item read from a public copy has no quoted title in the rundown', () => {
	const week = weekRangeOf('2026-W48')!;
	const entryOf = (textMissing: boolean) => {
		const st = story();
		st.sources = st.sources.map((x: Record<string, unknown>) => ({...x, publishedUtc: '2026-11-24T10:00:00Z', votes: true, ...(textMissing ? {textMissing: true, url: '', title: '', ref: `${String(x.id)}@2026-11-24T10:00:00Z`} : {})}));
		const file = {...(radarFile([], '2026-11-29') as unknown as RadarFile), generatedUtc: '2026-11-29T10:00:00Z', general: {schema: 'zoora-security/radar-general@1', stories: [storyAsIncident(st) as RadarIncident], held: [], corrections: [], counts: {}}} as unknown as RadarFile;
		return unionWeek([{date: '2026-11-29', path: 'radar/2026-11-29.json', sha256: 'x', sweep: true, file}], week).find((e) => e.kind === 'general');
	};

	it('no citeAs placeholder in quotes for a stored-words-less source; the full file keeps its title', () => {
		const pub = entryOf(true);
		assert.ok(pub?.inWeek, 'the story is in the week');
		assert.equal(pub.inWeek.title, '');
		const full = entryOf(false);
		assert.ok(full?.inWeek);
		assert.notEqual(full.inWeek.title, '');
	});
});
