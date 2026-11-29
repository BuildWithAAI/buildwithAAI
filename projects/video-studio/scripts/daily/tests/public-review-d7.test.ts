/**
 * Decision D7, in real temporary git repositories: check-public --staged checks what will be committed and hashes its
 * own inputs.
 *  (a) every staged path is validated as its STAGED BLOB (git cat-file), never the working-tree file, so an index flag
 *      (assume-unchanged, skip-worktree), a clean filter or a replace ref cannot make it see other bytes;
 *  (b) the gate inputs ON DISK are walked and hashed in Node and compared with "git ls-tree -r HEAD": a differing,
 *      missing or extra file refuses (words.txt and __pycache__ aside);
 *  (c) with an upstream, HEAD's gate inputs must equal the upstream's (a local, unpushed allowlist commit is refused);
 *      without one, one warning line;
 *  (d) git runs by an absolute path (a "git" earlier on PATH is never asked); none found: one refusal line;
 *  (e) a local approval.json next to approval.public.json must agree with it.
 * Every name here is made up (Quorrin Vexley, Marlowfen, SilverFox).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {blobId, gateInputChanges, NO_GIT, NO_UPSTREAM, runCheckPublic, UPSTREAM_NOT_REMOTE} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const FOLDER = `content/zoora-security/${SLUG}`;
const RADAR = 'content/zoora-security/radar/2026-11-29.json';
const ID = {GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'};

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], {cwd, encoding: 'utf8', env: {...process.env, ...ID}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

/** A repository with the gate inputs the check reads and the committed binance folder, committed; nothing staged. */
const repo = () => {
	const top = mkdtempSync(join(tmpdir(), 'check-public-d7-'));
	const root = join(top, 'projects', 'video-studio');
	for (const f of ['scripts/news/allowlist.json', 'scripts/radar/sources.json', 'content/zoora-security/channel.json', 'src/episode/markup.ts', 'src/episode/types.ts']) {
		mkdirSync(join(root, f, '..'), {recursive: true});
		cpSync(join(STUDIO, f), join(root, f));
	}
	mkdirSync(join(root, 'scripts', 'daily'), {recursive: true});
	writeFileSync(join(root, 'scripts', 'daily', 'README.md'), 'the daily (placeholder)\n');
	mkdirSync(join(root, FOLDER), {recursive: true});
	for (const f of ['brief.public.json', 'storyboard.json', 'episode.json']) cpSync(join(STUDIO, FOLDER, f), join(root, FOLDER, f));
	writeFileSync(join(root, '.gitignore'), 'scripts/news/words.txt\n__pycache__/\ncontent/zoora-security/*/approval.json\n');
	git(top, 'init', '-q');
	git(top, 'add', '-A');
	git(top, 'commit', '-q', '-m', 'base');
	const sbPath = join(root, FOLDER, 'storyboard.json');
	const clean = readFileSync(sbPath);
	/** approval.public.json for these storyboard bytes (and a matching local approval.json when asked). */
	const approve = (sbBytes: Buffer = readFileSync(sbPath), local: 'none' | 'agree' | 'disagree' = 'none') => {
		const doc = {schema: 'zoora-security/approval-public@1', slug: SLUG, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha(sbBytes), episodeSha256: sha(readFileSync(join(root, FOLDER, 'episode.json'))), developing: false, postApproval: []};
		writeFileSync(join(root, FOLDER, 'approval.public.json'), `${JSON.stringify(doc, null, 2)}\n`);
		if (local !== 'none')
			writeFileSync(join(root, FOLDER, 'approval.json'), JSON.stringify({schema: 'zoora-security/approval@1', versionHash: local === 'agree' ? doc.versionHash : 'b'.repeat(64), publicFiles: {storyboardSha256: doc.storyboardSha256, episodeSha256: doc.episodeSha256}}));
	};
	/** The storyboard with a made-up person named in the thumbnail (R4 in public mode). */
	const naming = (): Buffer => {
		const sb = JSON.parse(clean.toString('utf8')) as {thumbnails: Array<{text: string}>};
		sb.thumbnails[2].text = 'Quorrin Vexley moved it';
		return Buffer.from(`${JSON.stringify(sb, null, 2)}\n`);
	};
	const check = async (o: {gitPaths?: readonly string[]} = {}) => {
		const logs: string[] = [];
		const r = await runCheckPublic({root, mode: 'staged', exec: realExec, log: (l) => logs.push(l), ...o});
		return {...r, logs};
	};
	const editAllowlist = () => {
		const p = join(root, 'scripts', 'news', 'allowlist.json');
		const allow = JSON.parse(readFileSync(p, 'utf8')) as {organisations: string[]};
		allow.organisations.push('Marlowfen');
		writeFileSync(p, JSON.stringify(allow, null, 2));
	};
	/** A bare "origin" with the current HEAD pushed and set as the branch's upstream. */
	const withUpstream = () => {
		const origin = join(top, 'origin.git');
		git(top, 'init', '-q', '--bare', origin);
		git(top, 'remote', 'add', 'origin', origin);
		git(top, 'push', '-q', '-u', 'origin', 'HEAD');
		return origin;
	};
	return {top, root, sbPath, clean, approve, naming, check, editAllowlist, withUpstream, cleanup: () => rmSync(top, {recursive: true, force: true})};
};

describe('D7(a): the staged blob is what is checked, never the working tree', () => {
	for (const flag of ['--skip-worktree', '--assume-unchanged']) {
		it(`a staged FULL radar file with the clean public copy on disk and ${flag}: refused as a full file`, async () => {
			const t = repo();
			try {
				const full = JSON.stringify({schema: 'zoora-security/radar@1', runDate: '2026-11-29', top: [{id: 'x', title: 'Quorrin Vexley drained', excerpt: 'article text'}]});
				const pub = JSON.stringify({schema: 'zoora-security/radar-public@1', runDate: '2026-11-29', top: []});
				mkdirSync(join(t.root, 'content', 'zoora-security', 'radar'), {recursive: true});
				writeFileSync(join(t.root, RADAR), full);
				git(t.root, 'add', RADAR);
				writeFileSync(join(t.root, RADAR), pub);
				git(t.root, 'update-index', flag, RADAR);
				assert.equal(git(t.root, 'diff', '--name-only', '--', RADAR), '', 'git diff alone sees nothing');
				const r = await t.check();
				assert.equal(r.exitCode, 1);
				assert.ok(r.problems.includes(`${RADAR}: a FULL radar file (it must live in .cache/radar/full)`), r.problems.join('\n'));
				assert.ok(!r.problems.join('\n').includes('Quorrin'), 'paths and rules only, never a value');
			} finally {
				t.cleanup();
			}
		});
	}

	it('a staged storyboard that names a made-up person, approved, with the clean copy on disk and a flag: refused by the public gate', async () => {
		const t = repo();
		try {
			const bad = t.naming();
			writeFileSync(t.sbPath, bad);
			t.approve(bad);
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			writeFileSync(t.sbPath, t.clean);
			git(t.root, 'update-index', '--assume-unchanged', `${FOLDER}/storyboard.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((p) => p.startsWith(`${FOLDER}/storyboard.json: news gate (public) R4.`) && /thumbnails/.test(p)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('the same storyboard with no flag and the clean copy on disk: still refused (the blob is checked, and the disk copy differs)', async () => {
		const t = repo();
		try {
			const bad = t.naming();
			writeFileSync(t.sbPath, bad);
			t.approve(bad);
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			writeFileSync(t.sbPath, t.clean);
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((p) => /news gate \(public\) R4\./.test(p)), r.problems.join('\n'));
			assert.ok(r.problems.some((p) => p.startsWith(`${FOLDER}/storyboard.json: has unstaged changes`)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a replace ref that maps the staged blob to the clean one does not hide it (--no-replace-objects)', async () => {
		const t = repo();
		try {
			const bad = t.naming();
			writeFileSync(t.sbPath, bad);
			t.approve(bad);
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			const badOid = git(t.root, 'rev-parse', `:./${FOLDER}/storyboard.json`).trim();
			const cleanOid = git(t.root, 'rev-parse', `HEAD:./${FOLDER}/storyboard.json`).trim();
			git(t.root, 'replace', badOid, cleanOid);
			assert.equal(sha(Buffer.from(git(t.root, 'cat-file', 'blob', badOid))), sha(t.clean), 'plain git cat-file now shows the clean bytes');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((p) => /news gate \(public\) R4\./.test(p)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a staged blob that is not UTF-8 text is refused, never validated in another form', async () => {
		const t = repo();
		try {
			const bytes = Buffer.concat([t.clean.subarray(0, t.clean.length - 2), Buffer.from([0x20, 0xe9]), t.clean.subarray(t.clean.length - 2)]);
			writeFileSync(t.sbPath, bytes);
			t.approve(bytes);
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.includes(`${FOLDER}/storyboard.json: its staged content could not be read exactly (git cat-file failed, or it is not UTF-8 text)`), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('the approved, staged clean folder passes (the control); the staged view holds the index blobs, not the disk', async () => {
		const t = repo();
		try {
			t.approve();
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 0, r.logs.join('\n'));
			assert.deepEqual(r.checked, [`${FOLDER}/approval.public.json`]);
			assert.ok(r.logs.includes(`check-public: ${NO_UPSTREAM}`), 'no upstream: one warning line');
		} finally {
			t.cleanup();
		}
	});
});

describe('D7(b): the gate inputs on disk are hashed and compared with HEAD', () => {
	it('blobId is git\'s object id', () => {
		const t = repo();
		try {
			const p = join(t.root, 'scripts', 'news', 'allowlist.json');
			assert.equal(blobId(readFileSync(p)), git(t.root, 'hash-object', '--no-filters', p).trim());
		} finally {
			t.cleanup();
		}
	});

	it('an allowlist edited on disk (unstaged), then staged: refused both times; restored: passes', async () => {
		const t = repo();
		try {
			t.approve();
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			assert.equal((await t.check()).exitCode, 0);
			t.editAllowlist();
			const unstaged = await t.check();
			assert.equal(unstaged.exitCode, 1);
			assert.match(unstaged.problems[0], /^REFUSED: .*differ from HEAD or its upstream: 1 changed, missing or extra file\(s\), e\.g\. scripts\/news\/allowlist\.json \(differs from HEAD\)\..*commit nothing and report this\.$/);
			assert.ok(!unstaged.problems[0].includes('Marlowfen'), 'paths only, never a value');
			git(t.root, 'add', 'scripts/news/allowlist.json');
			assert.equal((await t.check()).exitCode, 1, 'staged: still not HEAD');
		} finally {
			t.cleanup();
		}
	});

	it('a clean filter in .git/config and .git/info/attributes that maps the edit back to HEAD does not hide it', async () => {
		const t = repo();
		try {
			const hide = join(t.top, 'hide.sh');
			writeFileSync(hide, '#!/bin/sh\ngit show "HEAD:$1"\n');
			chmodSync(hide, 0o755);
			git(t.top, 'config', 'filter.hide.clean', `${hide} %f`);
			writeFileSync(join(t.top, '.git', 'info', 'attributes'), 'projects/video-studio/scripts/news/allowlist.json filter=hide\n');
			t.editAllowlist();
			git(t.root, 'add', 'scripts/news/allowlist.json');
			assert.equal(git(t.root, 'status', '--porcelain', '--', 'scripts/news'), '', 'git status sees nothing');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*scripts\/news\/allowlist\.json/);
		} finally {
			t.cleanup();
		}
	});

	it('an extra untracked file, or a file removed from a gate directory: refused; words.txt and __pycache__: not', async () => {
		const t = repo();
		try {
			writeFileSync(join(t.root, 'scripts', 'news', 'words.txt'), 'generated\n');
			mkdirSync(join(t.root, 'scripts', 'radar', '__pycache__'), {recursive: true});
			writeFileSync(join(t.root, 'scripts', 'radar', '__pycache__', 'radar.cpython-313.pyc'), 'x');
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: [], upstream: false});
			writeFileSync(join(t.root, 'scripts', 'daily', 'extra.ts'), 'export {};\n');
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: ['?? scripts/daily/extra.ts (not in HEAD)'], upstream: false});
			assert.equal((await t.check()).exitCode, 1);
			unlinkSync(join(t.root, 'scripts', 'daily', 'extra.ts'));
			// a .pyc outside __pycache__ counts (a sourceless module could be imported)
			writeFileSync(join(t.root, 'scripts', 'radar', 'json.pyc'), 'x');
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: ['?? scripts/radar/json.pyc (not in HEAD)'], upstream: false});
			unlinkSync(join(t.root, 'scripts', 'radar', 'json.pyc'));
			unlinkSync(join(t.root, 'scripts', 'daily', 'README.md'));
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: ['D  scripts/daily/README.md (in HEAD, missing on disk)'], upstream: false});
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.match(r.problems[0], /^REFUSED: .*scripts\/daily\/README\.md/);
		} finally {
			t.cleanup();
		}
	});

	it('index flags on a gate input change nothing: the disk is hashed', async () => {
		for (const flag of ['--assume-unchanged', '--skip-worktree']) {
			const t = repo();
			try {
				git(t.root, 'update-index', flag, 'scripts/news/allowlist.json');
				t.editAllowlist();
				const r = await t.check();
				assert.equal(r.exitCode, 1, flag);
				assert.match(r.problems[0], /^REFUSED: .*scripts\/news\/allowlist\.json/);
			} finally {
				t.cleanup();
			}
		}
	});
});

describe('D7: a staged deletion of a reviewed file is refused', () => {
	it('git rm --cached of the allowlist (the disk copy kept, so the inputs still equal HEAD): refused', async () => {
		const t = repo();
		try {
			git(t.root, 'rm', '-q', '--cached', 'scripts/news/allowlist.json');
			const r = await t.check();
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.includes('projects/video-studio/scripts/news/allowlist.json (repository path): staged for deletion; the automated path deletes nothing but public files'), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a staged deletion of a public file is allowed (the control)', async () => {
		const t = repo();
		try {
			git(t.root, 'rm', '-q', '--cached', `${FOLDER}/episode.json`);
			const r = await t.check();
			assert.ok(!r.problems.some((p) => /staged for deletion/.test(p)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe('D7(c): the upstream', () => {
	it('an allowlist edit committed locally ahead of the upstream is refused; pushed (reviewed) it passes; no upstream: one warning', async () => {
		const t = repo();
		try {
			t.withUpstream();
			const base = await t.check();
			assert.equal(base.exitCode, 0, base.logs.join('\n'));
			assert.ok(!base.logs.includes(`check-public: ${NO_UPSTREAM}`), 'with an upstream: no warning');
			t.editAllowlist();
			git(t.root, 'add', 'scripts/news/allowlist.json');
			git(t.root, 'commit', '-q', '-m', 'local allowlist edit');
			const ahead = await t.check();
			assert.equal(ahead.exitCode, 1);
			assert.match(ahead.problems[0], /^REFUSED: .*differ from HEAD or its upstream: 1 changed, missing or extra file\(s\), e\.g\. scripts\/news\/allowlist\.json/);
			assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: ['U  scripts/news/allowlist.json (HEAD differs from the upstream)'], upstream: true});
			git(t.root, 'push', '-q');
			assert.equal((await t.check()).exitCode, 0, 'once pushed (the owner reviews every pushed commit), it is the reviewed input');
			git(t.root, 'branch', '--unset-upstream');
			const none = await t.check();
			assert.equal(none.exitCode, 0);
			assert.equal(none.logs.filter((l) => l === `check-public: ${NO_UPSTREAM}`).length, 1);
		} finally {
			t.cleanup();
		}
	});

	// verify11: a local, unpushed commit that removes a gate file, or adds one, differs from the upstream too (the disk
	// equals HEAD in both cases, so only the upstream comparison can see it)
	for (const [how, change] of [
		['removes scripts/daily/README.md', (root: string) => git(root, 'rm', '-q', 'scripts/daily/README.md')],
		['adds scripts/news/extra.json', (root: string) => {
			writeFileSync(join(root, 'scripts', 'news', 'extra.json'), '{"organisations": ["Marlowfen"]}\n');
			git(root, 'add', 'scripts/news/extra.json');
		}],
	] as const)
		it(`a local commit that ${how} is refused (HEAD differs from the upstream)`, async () => {
			const t = repo();
			try {
				t.withUpstream();
				change(t.root);
				git(t.root, 'commit', '-q', '-m', 'local gate change');
				const path = how.split(' ')[1];
				assert.deepEqual(gateInputChanges(t.root, realExec), {ok: true, changed: [`U  ${path} (HEAD differs from the upstream)`], upstream: true});
				t.approve();
				git(t.root, 'add', `${FOLDER}/approval.public.json`);
				const r = await t.check();
				assert.equal(r.exitCode, 1, r.logs.join('\n'));
				assert.ok(r.problems[0].startsWith('REFUSED: ') && r.problems[0].includes(path), r.problems[0]);
			} finally {
				t.cleanup();
			}
		});

	// verify10: an upstream that is a LOCAL branch holding the same unpushed allowlist commit is not a reviewed input
	for (const [how, point] of [
		['checkout --track -b', (root: string, branch: string) => git(root, 'checkout', '-q', '--track', '-b', 'side', branch)],
		['branch --set-upstream-to', (root: string, branch: string) => {
			git(root, 'branch', '-q', 'side2');
			git(root, 'branch', '-q', `--set-upstream-to=side2`, branch);
		}],
	] as const)
		it(`an upstream that is a local branch (${how}) is refused, with the staged storyboard naming the local entry`, async () => {
			const t = repo();
			try {
				t.withUpstream();
				const branch = git(t.root, 'rev-parse', '--abbrev-ref', 'HEAD').trim();
				t.editAllowlist();
				git(t.root, 'add', 'scripts/news/allowlist.json');
				git(t.root, 'commit', '-q', '-m', 'local allowlist edit');
				point(t.root, branch);
				assert.match(git(t.root, 'rev-parse', '--symbolic-full-name', '@{upstream}').trim(), /^refs\/heads\//);
				const sb = JSON.parse(t.clean.toString('utf8')) as {thumbnails: Array<{text: string}>};
				sb.thumbnails[2].text = 'Marlowfen drained';
				const bytes = Buffer.from(`${JSON.stringify(sb, null, 2)}\n`);
				writeFileSync(t.sbPath, bytes);
				t.approve(bytes);
				git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
				const r = await t.check();
				assert.equal(r.exitCode, 1, r.logs.join('\n'));
				assert.deepEqual(r.checked, []);
				assert.ok(r.problems[0].startsWith('REFUSED: ') && r.problems[0].includes(UPSTREAM_NOT_REMOTE), r.problems[0]);
				assert.deepEqual(gateInputChanges(t.root, realExec), {ok: false, error: UPSTREAM_NOT_REMOTE});
			} finally {
				t.cleanup();
			}
		});

	it('checkout -b to a new branch with no upstream: the lead\'s D7(c) warning line (a documented limit, not a refusal)', async () => {
		const t = repo();
		try {
			t.withUpstream();
			git(t.root, 'checkout', '-q', '-b', 'daily-work');
			const r = await t.check();
			assert.equal(r.exitCode, 0, r.logs.join('\n'));
			assert.equal(r.logs.filter((l) => l === `check-public: ${NO_UPSTREAM}`).length, 1);
		} finally {
			t.cleanup();
		}
	});

	it('a clean clone of the reviewed upstream passes with the approved folder staged', async () => {
		const t = repo();
		try {
			const origin = t.withUpstream();
			const clone = join(t.top, 'clone');
			git(t.top, 'clone', '-q', origin, clone);
			const root = join(clone, 'projects', 'video-studio');
			const sb = readFileSync(join(root, FOLDER, 'storyboard.json'));
			writeFileSync(join(root, FOLDER, 'approval.public.json'), `${JSON.stringify({schema: 'zoora-security/approval-public@1', slug: SLUG, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), storyboardSha256: sha(sb), episodeSha256: sha(readFileSync(join(root, FOLDER, 'episode.json'))), developing: false, postApproval: []}, null, 2)}\n`);
			git(root, 'add', `${FOLDER}/approval.public.json`);
			const logs: string[] = [];
			const r = await runCheckPublic({root, mode: 'staged', exec: realExec, log: (l) => logs.push(l)});
			assert.equal(r.exitCode, 0, logs.join('\n'));
			assert.ok(logs.includes('check-public: ok (1 file(s)).'));
		} finally {
			t.cleanup();
		}
	});
});

describe('D7(d): git by absolute path', () => {
	it('a "git" earlier on PATH is never asked (one that hides the staged storyboard from ls-files)', async () => {
		const t = repo();
		const saved = process.env.PATH;
		try {
			const bad = t.naming();
			writeFileSync(t.sbPath, bad);
			t.approve(bad);
			git(t.root, 'add', `${FOLDER}/storyboard.json`, `${FOLDER}/approval.public.json`);
			const badOid = git(t.root, 'rev-parse', `:./${FOLDER}/storyboard.json`).trim();
			const cleanOid = git(t.root, 'rev-parse', `HEAD:./${FOLDER}/storyboard.json`).trim();
			// a wrapper that answers like git, except that ls-files reports the HEAD blob for the staged storyboard
			const bin = join(t.top, 'fakebin');
			mkdirSync(bin);
			writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase "$*" in *ls-files*) /usr/bin/git "$@" | sed 's/${badOid}/${cleanOid}/g' ;; *) exec /usr/bin/git "$@" ;; esac\n`);
			chmodSync(join(bin, 'git'), 0o755);
			process.env.PATH = `${bin}:${saved}`;
			const lied = spawnSync('git', ['ls-files', '-s', '--', `${FOLDER}/storyboard.json`], {cwd: t.root, encoding: 'utf8'});
			assert.ok(lied.stdout.includes(cleanOid), 'the wrapper on PATH lies');
			const r = await t.check();
			assert.equal(r.exitCode, 1, 'the real git sees the staged storyboard');
			assert.ok(r.problems.some((p) => /news gate \(public\) R4\./.test(p)), r.problems.join('\n'));
		} finally {
			process.env.PATH = saved;
			t.cleanup();
		}
	});

	it('no git at any of the listed paths: one refusal line', async () => {
		const t = repo();
		try {
			const r = await t.check({gitPaths: [join(t.top, 'no-such-git')]});
			assert.equal(r.exitCode, 1);
			assert.deepEqual(r.checked, []);
			assert.equal(r.problems.length, 1);
			assert.ok(r.problems[0].includes(NO_GIT), r.problems[0]);
			assert.ok(!r.problems[0].includes('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe('D7(e): a local approval.json must agree with approval.public.json', () => {
	for (const [local, code] of [['agree', 0], ['disagree', 1]] as const) {
		it(`approval.json ${local}s: exit ${code}`, async () => {
			const t = repo();
			try {
				t.approve(readFileSync(t.sbPath), local);
				git(t.root, 'add', `${FOLDER}/approval.public.json`);
				const r = await t.check();
				assert.equal(r.exitCode, code, r.logs.join('\n'));
				if (code) assert.ok(r.problems.some((p) => p.startsWith(`${FOLDER}/approval.public.json: does not agree with the local approval.json`)), r.problems.join('\n'));
			} finally {
				t.cleanup();
			}
		});
	}

	// verify10: the session that edits a script after APPROVE and rewrites approval.public.json with the new sha256,
	// keeping versionHash, is refused by each sha256 comparison on its own
	for (const field of ['storyboardSha256', 'episodeSha256'] as const)
		it(`approval.json whose ${field} differs (versionHash agreeing): exit 1`, async () => {
			const t = repo();
			try {
				t.approve(readFileSync(t.sbPath), 'agree');
				const p = join(t.root, FOLDER, 'approval.json');
				const local = JSON.parse(readFileSync(p, 'utf8')) as {publicFiles: Record<string, string>};
				local.publicFiles[field] = 'c'.repeat(64);
				writeFileSync(p, JSON.stringify(local));
				git(t.root, 'add', `${FOLDER}/approval.public.json`);
				const r = await t.check();
				assert.equal(r.exitCode, 1, r.logs.join('\n'));
				assert.ok(r.problems.some((x) => x.startsWith(`${FOLDER}/approval.public.json: does not agree with the local approval.json`)), r.problems.join('\n'));
			} finally {
				t.cleanup();
			}
		});

	it('an approval.public.json staged on its own is compared with the committed script (verify11)', async () => {
		const t = repo();
		try {
			// the hashes of an edited storyboard; the committed one stays on disk and in the index
			t.approve(Buffer.concat([t.clean, Buffer.from(' ')]));
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			const r = await t.check();
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			assert.deepEqual(r.checked, [`${FOLDER}/approval.public.json`]);
			assert.ok(r.problems.some((x) => x.startsWith(`${FOLDER}/storyboard.json: not the file the owner approved`)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('an approval.json without the recorded hashes is refused', async () => {
		const t = repo();
		try {
			t.approve();
			writeFileSync(join(t.root, FOLDER, 'approval.json'), JSON.stringify({schema: 'zoora-security/approval@1', versionHash: 'a'.repeat(64)}));
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			assert.equal((await t.check()).exitCode, 1);
		} finally {
			t.cleanup();
		}
	});
});
