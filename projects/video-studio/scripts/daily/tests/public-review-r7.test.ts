/**
 * Public copy, seventh verification (repair round 8 of the public copy), D2 hardening, in a real temporary git repository:
 *  - verify7 major: GATE_INPUTS covers every file the check imports or reads outside scripts/{news,daily,radar}
 *    (src/episode/markup.ts, src/episode/types.ts, scripts/batch/lib/week.ts, scripts/publish-kit/limits.ts,
 *    content/zoora-security/channel.json and corrections.json). A test keeps it equal to the import closure of run.ts.
 *  - verify7 major: an index flag that hides a change (assume-unchanged, skip-worktree) and an ignored file other than
 *    words.txt and __pycache__ (a file excluded through .git/info/exclude) make --staged refuse; the radar check runs
 *    python3 -I with a fresh pycache prefix.
 *  - verify7 major: check-public --staged runs only on the checkout its own code comes from (--root elsewhere: refused).
 * Every name here is made up (Marlowfen).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, relative, resolve} from 'node:path';
import {describe, it} from 'node:test';
import {GATE_INPUTS, gateInputChanges, runCheckPublic} from '../lib/check-public.ts';
import {main} from '../lib/cli.ts';
import {realExec, type ExecRequest} from '../lib/exec.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const FOLDER = `content/zoora-security/${SLUG}`;

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', args, {cwd, encoding: 'utf8', env: {...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

/** The import closure (relative imports, type imports included) of the given entry files, as studio-relative paths. */
const importClosure = (entries: string[]): string[] => {
	const seen = new Set<string>();
	const stack = entries.map((e) => resolve(STUDIO, e));
	while (stack.length) {
		const f = stack.pop() as string;
		if (seen.has(f)) continue;
		seen.add(f);
		const src = readFileSync(f, 'utf8');
		for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
			const t = resolve(dirname(f), m[1] ?? m[2]);
			if (existsSync(t)) stack.push(t);
		}
	}
	return [...seen].map((f) => relative(STUDIO, f).split('\\').join('/')).sort();
};
const covered = (p: string) => GATE_INPUTS.some((g) => p === g || p.startsWith(`${g}/`));

/** A repository with the committed binance folder and every gate input outside the three folders, all committed. */
const repo = () => {
	const top = mkdtempSync(join(tmpdir(), 'check-public-r7-'));
	const root = join(top, 'projects', 'video-studio');
	const files = ['scripts/news/allowlist.json', 'scripts/radar/sources.json', 'content/zoora-security/channel.json', 'src/episode/markup.ts', 'src/episode/types.ts'];
	for (const f of files) {
		mkdirSync(join(root, f, '..'), {recursive: true});
		cpSync(join(STUDIO, f), join(root, f));
	}
	mkdirSync(join(root, FOLDER), {recursive: true});
	for (const f of ['brief.public.json', 'storyboard.json', 'episode.json']) cpSync(join(STUDIO, FOLDER, f), join(root, FOLDER, f));
	writeFileSync(join(root, '.gitignore'), 'scripts/news/words.txt\n__pycache__/\n');
	git(top, 'init', '-q');
	git(top, 'add', '-A');
	git(top, 'commit', '-q', '-m', 'base');
	writeFileSync(
		join(root, FOLDER, 'approval.public.json'),
		`${JSON.stringify({schema: 'zoora-security/approval-public@1', slug: SLUG, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha(join(root, FOLDER, 'storyboard.json')), episodeSha256: sha(join(root, FOLDER, 'episode.json')), developing: false, postApproval: []}, null, 2)}\n`,
	);
	git(root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
	const check = async () => {
		const logs: string[] = [];
		const r = await runCheckPublic({root, mode: 'staged', exec: realExec, log: (l) => logs.push(l)});
		return {...r, logs};
	};
	return {top, root, check, cleanup: () => rmSync(top, {recursive: true, force: true})};
};

describe('D2: every file the gate imports or reads is a gate input (verify7 major)', () => {
	it('the import closure of the daily CLI (and of the news gate it runs) lies inside GATE_INPUTS', () => {
		const closure = importClosure(['scripts/daily/run.ts', 'scripts/news/lib/run.ts']);
		assert.ok(closure.includes('src/episode/markup.ts'), 'the closure reaches the markup parser');
		assert.deepEqual(closure.filter((p) => !covered(p)), []);
	});

	it('the channel files the check reads are gate inputs', () => {
		for (const f of ['content/zoora-security/channel.json', 'content/zoora-security/corrections.json']) assert.ok(covered(f), f);
	});

	it('a clean tree passes; an unstaged edit to src/episode/markup.ts or channel.json makes --staged refuse', async () => {
		const t = repo();
		try {
			const clean = await t.check();
			assert.equal(clean.exitCode, 0, clean.logs.join('\n'));
			for (const f of ['src/episode/markup.ts', 'content/zoora-security/channel.json']) {
				const p = join(t.root, f);
				const before = readFileSync(p, 'utf8');
				writeFileSync(p, `${before}\n`);
				const r = await t.check();
				assert.equal(r.exitCode, 1, f);
				assert.deepEqual(r.checked, []);
				assert.match(r.problems[0], new RegExp(`^REFUSED: .*differ from HEAD.*${f.replace(/[./]/g, (c) => `\\${c}`)}`));
				writeFileSync(p, before);
			}
			assert.equal((await t.check()).exitCode, 0, 'restored: passes again');
		} finally {
			t.cleanup();
		}
	});
});

describe('D2: index flags and ignored files cannot hide a change (verify7 major)', () => {
	it('assume-unchanged or skip-worktree on an edited allowlist: --staged refuses', async () => {
		for (const flag of ['--assume-unchanged', '--skip-worktree']) {
			const t = repo();
			try {
				const p = join(t.root, 'scripts', 'news', 'allowlist.json');
				const allow = JSON.parse(readFileSync(p, 'utf8')) as {protocols: string[]};
				allow.protocols.push('Marlowfen');
				writeFileSync(p, JSON.stringify(allow, null, 2));
				git(t.root, 'update-index', flag, 'scripts/news/allowlist.json');
				assert.equal(git(t.root, 'status', '--porcelain', '--', 'scripts/news'), '', 'git status alone sees nothing');
				const r = await t.check();
				assert.equal(r.exitCode, 1, flag);
				// D7(b): the file on disk is hashed and compared with HEAD's blob; the flag changes nothing
				assert.match(r.problems[0], /^REFUSED: .*scripts\/news\/allowlist\.json/);
				assert.ok(gateInputChanges(t.root, realExec).ok && (gateInputChanges(t.root, realExec) as {changed: string[]}).changed.includes('M  scripts/news/allowlist.json (differs from HEAD)'));
				assert.ok(!r.problems.join('\n').includes('Marlowfen'), 'paths only, never a value');
			} finally {
				t.cleanup();
			}
		}
	});

	it('a file hidden by .git/info/exclude under scripts/radar: refused; words.txt and __pycache__ do not count', async () => {
		const t = repo();
		try {
			writeFileSync(join(t.root, 'scripts', 'news', 'words.txt'), 'ignored\n');
			mkdirSync(join(t.root, 'scripts', 'radar', '__pycache__'), {recursive: true});
			writeFileSync(join(t.root, 'scripts', 'radar', '__pycache__', 'radar.cpython-313.pyc'), 'x');
			assert.equal((await t.check()).exitCode, 0, 'the hash-pinned words.txt and bytecode caches are allowed');
			writeFileSync(join(t.top, '.git', 'info', 'exclude'), 'projects/video-studio/scripts/radar/json.py\n');
			writeFileSync(join(t.root, 'scripts', 'radar', 'json.py'), 'raise SystemExit(0)\n');
			assert.equal(git(t.root, 'status', '--porcelain', '--untracked-files=all', '--', 'scripts/radar'), '', 'git status alone sees nothing');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*scripts\/radar\/json\.py/);
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: ['?? scripts/radar/json.py (not in HEAD)'], upstream: false});
		} finally {
			t.cleanup();
		}
	});

	it('the radar check runs python3 in isolated mode with a fresh bytecode cache', async () => {
		const calls: ExecRequest[] = [];
		const exec = (req: ExecRequest) => {
			calls.push(req);
			return {status: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false};
		};
		await runCheckPublic({root: STUDIO, mode: 'all', exec: exec as never, paths: ['content/zoora-security/radar/2026-11-28.json']});
		const py = calls.find((c) => c.cmd === 'python3');
		assert.ok(py, 'the radar check ran');
		assert.deepEqual(py.args.slice(0, 2), ['-I', '-X']);
		assert.match(py.args[2], /^pycache_prefix=.+check-public-pyc-/);
		assert.ok(!py.args[2].startsWith(`pycache_prefix=${STUDIO}`), 'never an in-tree cache');
	});
});

describe('D2: --staged runs only on its own checkout (verify7 major)', () => {
	it('--root naming another directory: refused before anything is checked (exit 1)', async () => {
		const other = mkdtempSync(join(tmpdir(), 'check-public-r7-root-'));
		try {
			const out: string[] = [];
			const calls: ExecRequest[] = [];
			const code = await main(['check-public', '--staged', '--root', other], {out: (s) => out.push(s), exec: ((req: ExecRequest) => (calls.push(req), {status: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false})) as never});
			assert.equal(code, 1);
			assert.match(out.join('\n'), /REFUSED: --staged runs only on the checkout its own code comes from/);
			assert.deepEqual(calls, [], 'nothing ran');
		} finally {
			rmSync(other, {recursive: true, force: true});
		}
	});
});
