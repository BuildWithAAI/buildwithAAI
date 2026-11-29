/**
 * check-public, public-copy repair round 2: a path staged outside the project is refused (git diff --relative hid it),
 * and an episode folder's name is checked against its brief.public.json for every kind of file in it, not only the
 * storyboard. Every name here is made up (Quorrin Vexley).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runCheckPublic} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';
import {runPrepare} from '../lib/prepare.ts';
import {fakeExec, NOW, seedRadarDay, stagedRepo, tempRoot} from './helpers.ts';

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', args, {cwd, encoding: 'utf8', env: {...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};

describe('check-public (repair round 2)', () => {
	it('refuses a file staged outside the project directory', async () => {
		const repo = mkdtempSync(join(tmpdir(), 'check-public-r2-'));
		try {
			const project = join(repo, 'projects', 'video-studio');
			mkdirSync(project, {recursive: true});
			git(repo, 'init', '-q');
			git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'base');
			writeFileSync(join(repo, 'notes-outside.txt'), 'Quorrin Vexley wrote this\n');
			git(repo, 'add', 'notes-outside.txt');
			const logs: string[] = [];
			const r = await runCheckPublic({root: project, mode: 'staged', exec: realExec, log: (l) => logs.push(l)});
			assert.equal(r.exitCode, 1, logs.join('\n'));
			assert.ok(r.problems.some((p) => p.startsWith('notes-outside.txt')), r.problems.join('\n'));
			assert.ok(!r.problems.join('\n').includes('Quorrin'), 'problems name the path, never the content');
		} finally {
			rmSync(repo, {recursive: true, force: true});
		}
	});

	it('refuses a brief.public.json copied into a folder whose name is not its slug', async () => {
		const t = tempRoot({news: true});
		try {
			seedRadarDay(t.root);
			const p = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
			assert.equal(p.exitCode, 0, p.messages.join('\n'));
			const slug = p.dateSlug as string;
			stagedRepo(t.root, [`content/zoora-security/${slug}/brief.public.json`]);
			const good = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(good.exitCode, 0, good.problems.join('\n'));
			const bad = '2026-11-24-quorrin-vexley';
			mkdirSync(join(t.root, 'content', 'zoora-security', bad), {recursive: true});
			cpSync(join(t.root, 'content', 'zoora-security', slug, 'brief.public.json'), join(t.root, 'content', 'zoora-security', bad, 'brief.public.json'));
			stagedRepo(t.root, [`content/zoora-security/${bad}/brief.public.json`]);
			const r = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(r.exitCode, 1);
			assert.ok(r.problems.some((x) => /folder name is not the slug/.test(x)), r.problems.join('\n'));
			// an approval or episode file alone in such a folder is refused too
			writeFileSync(join(t.root, 'content', 'zoora-security', bad, 'approval.public.json'), JSON.stringify({schema: 'zoora-security/approval-public@1', slug: bad, decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), developing: false, postApproval: []}));
			stagedRepo(t.root, [`content/zoora-security/${bad}/approval.public.json`]);
			const a = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(a.exitCode, 1);
			assert.ok(a.problems.some((x) => /folder name/.test(x)), a.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe('the allowlist\'s never-vet lists win in TypeScript as in Python (repair round 2)', () => {
	it('a name on organisations and ambiguousNames never vets', async () => {
		const {vetStrings, subjectOk, allowlistIdOk} = await import('../lib/public-brief.ts');
		const dir = mkdtempSync(join(tmpdir(), 'never-vet-'));
		try {
			const path = join(dir, 'allowlist.json');
			writeFileSync(path, JSON.stringify({organisations: ['Zentrix', 'Brindlemoor'], ambiguousNames: ['Brindlemoor'], protocols: ['Kelvane'], terms: ['kelvane'], aliases: [['Zentrix', 'ZTX']]}));
			const allow = vetStrings(path);
			// an alias names its group's entry; it is never published as itself (repair round 4, as Python)
			assert.ok(allow.has('Zentrix') && !allow.has('ZTX'));
			assert.equal(subjectOk('ZTX', allow), false);
			assert.ok(!allow.has('Brindlemoor') && !allow.has('Kelvane'), [...allow].join(', '));
			assert.equal(subjectOk('Brindlemoor', allow), false);
			assert.equal(allowlistIdOk('2026-11-24-brindlemoor', allow), false);
			const py = spawnSync('python3', ['-c', 'import json,sys; sys.path.insert(0, "scripts/radar"); from radarlib import vet; a=json.load(open(sys.argv[1])); print(json.dumps([vet.vet_name(n, a) for n in ("Zentrix","Brindlemoor","Kelvane")] + [vet.is_allowlist_string(n, a) for n in ("Brindlemoor","Kelvane","ZTX")]))', path], {cwd: join(import.meta.dirname, '..', '..', '..'), encoding: 'utf8'});
			assert.equal(py.status, 0, py.stderr);
			assert.deepEqual(JSON.parse(py.stdout), ['Zentrix', null, null, false, false, false]);
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});
