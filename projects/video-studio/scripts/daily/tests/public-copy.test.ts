/**
 * The cutover to the public radar copy (spec "public copy" 4.1, 5 and 6, unit U3): readers of the public copy, history
 * from public copies only, name-free matching, the public brief and approval, the public form of sources, and
 * check-public. Every name here is made up (Zentrix, Quorrin Vexley, Example Wire ...).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runCheckPublic, runPublishBrief} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';
import {loadRadarHistory} from '../lib/history.ts';
import {kitSources} from '../lib/kit-adapter.ts';
import {sameIncident} from '../lib/match.ts';
import {runPrepare} from '../lib/prepare.ts';
import {publicApproval, validatePublicApproval} from '../lib/public-brief.ts';
import {publicToRadarFile, readRadarFile, subjectKnown} from '../lib/radar.ts';
import {runGate} from '../../news/lib/run.ts';
import {DATE, fakeExec, fixtureSwap, stagedRepo, goodStoryboard, NOW, publicRadarFile, publicRadarPath, radarFile, seedFull, seedPublic, seedRadarDay, tempRoot, writeJsonFile} from './helpers.ts';

const REF_A = 'example-wire@2026-11-23T08:00:00Z';
const REF_B = 'fixture-news@2026-11-23T09:30:00Z';

const twoPublic = (date: string) =>
	publicRadarFile(
		[
			{id: `${date}-w00000001-1`, subject: 'FixtureSwap', refs: [{id: 's1', ref: REF_A, publisher: 'Example Wire'}], losses: [{amountUsd: 4_200_000, by: 'Example Wire', ref: REF_A}]},
			{id: `${date}-w00000002-1`, subject: null, type: 'phishing', refs: [{id: 's1', ref: REF_B, publisher: 'Fixture News'}], losses: [{amountUsd: 900_000, by: 'Fixture News'}]},
		],
		date,
	);

describe('publicToRadarFile', () => {
	it('maps a public copy to the full-file shape: subjects vetted only when published, sources by ref with no text', () => {
		const r = publicToRadarFile(twoPublic(DATE) as unknown as Record<string, unknown>, DATE);
		assert.ok(r.ok, !r.ok ? r.error : '');
		if (!r.ok) return;
		const [named, withheld] = r.file.top;
		assert.equal(named.subjectVetted, true);
		assert.equal(named.protocol, 'FixtureSwap');
		assert.equal(subjectKnown(named), true);
		assert.equal(withheld.subjectVetted, false);
		assert.equal(subjectKnown(withheld), false);
		assert.ok(!JSON.stringify(withheld).includes('Quorrin'));
		assert.equal(named.sources[0].ref, REF_A);
		assert.equal(named.sources[0].textMissing, true);
		assert.ok(!named.sources[0].url, 'a public copy has no link');
		assert.equal(named.reportedLosses[0].amountUsd, 4_200_000);
	});

	it('refuses a full file and a wrong date', () => {
		assert.equal(publicToRadarFile(radarFile([fixtureSwap()]) as unknown as Record<string, unknown>, DATE).ok, false);
		assert.equal(publicToRadarFile(twoPublic(DATE) as unknown as Record<string, unknown>, '2026-11-23').ok, false);
	});
});

describe('readRadarFile', () => {
	it('never reads a public copy as a full file unless asked, and refuses a full file under content/', () => {
		const t = tempRoot();
		try {
			const pub = seedPublic(t.root, DATE, twoPublic(DATE));
			const r = readRadarFile(pub, DATE, 'live');
			assert.equal(r.ok, false);
			assert.ok(readRadarFile(pub, DATE, 'live', {allowPublic: true}).ok);
			const full = publicRadarPath(t.root, '2026-11-23');
			writeJsonFile(full, radarFile([fixtureSwap()], '2026-11-23'));
			const bad = readRadarFile(full, '2026-11-23', 'live', {allowPublic: true});
			assert.equal(bad.ok, false);
			if (!bad.ok) assert.match(bad.error, /under content\//);
		} finally {
			t.cleanup();
		}
	});
});

describe('loadRadarHistory', () => {
	it('prefers the full file, counts public-only days, and refuses a full file in the public folder', () => {
		const t = tempRoot();
		try {
			const fullDir = join(t.root, '.cache', 'radar', 'full');
			const pubDir = join(t.root, 'content', 'zoora-security', 'radar');
			seedFull(t.root, '2026-11-22', radarFile([fixtureSwap()], '2026-11-22'));
			seedPublic(t.root, '2026-11-22', twoPublic('2026-11-22'));
			seedPublic(t.root, '2026-11-23', twoPublic('2026-11-23'));
			writeJsonFile(publicRadarPath(t.root, '2026-11-21'), radarFile([fixtureSwap()], '2026-11-21'));
			const h = loadRadarHistory(fullDir, pubDir, '2026-11-01', '2026-11-24');
			assert.deepEqual(h.files.map((f) => [f.date, !!f.public]), [['2026-11-22', false], ['2026-11-23', true]]);
			assert.ok(h.incidents.size >= 3, `incidents ${h.incidents.size}`);
			assert.equal(h.problems.length, 1);
			assert.match(h.problems[0], /2026-11-21: .*under content\//);
		} finally {
			t.cleanup();
		}
	});

	it('with public copies only, history still counts incidents', () => {
		const t = tempRoot();
		try {
			for (const d of ['2026-11-20', '2026-11-21', '2026-11-22']) seedPublic(t.root, d, twoPublic(d));
			const h = loadRadarHistory(join(t.root, '.cache', 'radar', 'full'), join(t.root, 'content', 'zoora-security', 'radar'), '2026-11-01', '2026-11-24');
			assert.equal(h.files.length, 3);
			assert.ok(h.files.every((f) => f.public));
			assert.equal(h.incidents.size, 6);
		} finally {
			t.cleanup();
		}
	});
});

describe('name-free matching (sameIncident)', () => {
	it('matches on a shared news ref in every lane when nothing contradicts it', () => {
		assert.ok(sameIncident({protocol: 'FixtureSwap', date: '2026-11-23', lane: 'crypto', sourceKeys: [REF_A]}, {protocol: null, date: '2026-11-10', lane: 'crypto', sourceKeys: [REF_A]}));
		assert.ok(sameIncident({protocol: 'ExampleAgent', lane: 'ai', type: 'prompt-injection', sourceKeys: [REF_B]}, {protocol: 'ExampleAgent', lane: 'ai', type: 'prompt-injection', sourceKeys: [REF_B]}));
		// repair round 3 (blocking, verify3:leak): two named incidents whose names differ are never one through a shared
		// ref (one outlet's two articles of the same second share it)
		assert.ok(!sameIncident({protocol: 'ExampleAgent', lane: 'ai', type: 'prompt-injection', sourceKeys: [REF_B]}, {protocol: 'Zentrix', lane: 'ai', type: 'prompt-injection', sourceKeys: [REF_B]}));
	});
	it('a record ref matches only the same record with the same amount; a "$na" ref never makes two incidents one', () => {
		const a = 'defillama-hacks@2026-11-23$4200000';
		assert.ok(sameIncident({protocol: null, lane: 'crypto', sourceKeys: [a]}, {protocol: null, lane: 'crypto', sourceKeys: [a]}));
		// review round 1: a "$na" ref stood for any record of the source and date (two incidents took one id)
		assert.ok(!sameIncident({protocol: null, lane: 'crypto', sourceKeys: [a]}, {protocol: null, lane: 'crypto', sourceKeys: ['defillama-hacks@2026-11-23$na']}));
		assert.ok(!sameIncident({protocol: null, lane: 'crypto', sourceKeys: ['slowmist-hacked@2026-11-26$na']}, {protocol: null, lane: 'crypto', sourceKeys: ['slowmist-hacked@2026-11-26$na']}));
		assert.ok(!sameIncident({protocol: null, lane: 'crypto', date: '2026-11-23', sourceKeys: [a]}, {protocol: null, lane: 'crypto', date: '2026-11-23', sourceKeys: ['defillama-hacks@2026-11-23$9000000']}));
	});
	it('a withheld subject falls back to lane, family, a day and a loss within 5%', () => {
		const base = {protocol: null, lane: 'crypto', type: 'phishing', date: '2026-11-23', amounts: [1_000_000]};
		assert.ok(sameIncident(base, {...base, date: '2026-11-24', amounts: [1_040_000]}));
		assert.ok(!sameIncident(base, {...base, amounts: [1_100_000]}), '10% apart');
		assert.ok(!sameIncident(base, {...base, date: '2026-11-26'}), 'three days apart');
		assert.ok(!sameIncident(base, {...base, amounts: []}), 'no loss: no match');
	});
});

describe('prepare and the public copy', () => {
	it('refuses to prepare a video from the public copy of today', () => {
		const t = tempRoot({news: true});
		try {
			seedRadarDay(t.root);
			rmSync(join(t.root, '.cache', 'radar', 'full', `${DATE}.json`));
			seedPublic(t.root, DATE, twoPublic(DATE));
			const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
			assert.equal(r.exitCode, 1);
			assert.match(r.messages.join('\n'), /never prepared from the public copy/);
		} finally {
			t.cleanup();
		}
	});

	it('writes brief.public.json beside brief.json, and nothing under content/ holds a full radar file', () => {
		const t = tempRoot({news: true});
		try {
			seedRadarDay(t.root);
			const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
			assert.equal(r.exitCode, 0, r.messages.join('\n'));
			const dir = join(t.root, 'content', 'zoora-security', r.dateSlug as string);
			const pub = JSON.parse(readFileSync(join(dir, 'brief.public.json'), 'utf8'));
			assert.equal(pub.schema, 'zoora-security/daily-brief-public@1');
			const text = JSON.stringify(pub);
			assert.ok(!/excerpt|"quote"|"title"\s*:\s*"[^"]*(said|says)/i.test(text));
			for (const s of pub.sources) assert.match(s.citeAs, / (?:article|record|report), (?:\d{4}-\d{2}-\d{2}|undated)$/);
		} finally {
			t.cleanup();
		}
	});
});

describe('the public form of sources and approvals', () => {
	it('kitSources prints a public-form source as it is, and the tracker as defillama.com/hacks', () => {
		const out = kitSources([
			{id: 'defillama-hacks', title: 'DefiLlama record, 2026-11-23', url: 'https://defillama.com/hacks'},
			{id: 'coindesk', title: 'CoinDesk article, 2026-11-23', url: 'https://www.coindesk.com/'},
			{id: 'x', title: 'DefiLlama hacks: FixtureSwap (2026-11-23)', url: 'https://api.llama.fi/hacks#FixtureSwap@2026-11-23'},
		] as never);
		assert.equal(out[0].title, 'DefiLlama record, 2026-11-23');
		assert.equal(out[0].url, 'https://defillama.com/hacks');
		assert.deepEqual(out[1], {title: 'CoinDesk article, 2026-11-23', url: 'https://www.coindesk.com/'});
		assert.ok(!out.some((x) => /names a person/.test(x.title)), 'an outlet address in public form is not a withheld link');
		assert.equal(out[2].url, 'https://defillama.com/hacks');
	});

	it('approval.public.json keeps ids and closed vocabularies only: no reply, note or name', () => {
		const a = publicApproval({slug: '2026-11-24-fixtureswap', decision: 'approved', approvedAt: '2026-11-24T12:00:00Z', versionHash: 'a'.repeat(64), developing: false, postApproval: [{id: 'announcer', mode: 'local-draft', status: 'written'}], ...({note: 'Quorrin Vexley said ok', reply: 'APPROVE'} as object)} as never, {storyboardSha256: 'b'.repeat(64), episodeSha256: 'c'.repeat(64)});
		assert.ok(!('note' in a) && !('reply' in a));
		assert.deepEqual(validatePublicApproval(a, 'FixtureSwap'), []);
		assert.ok(validatePublicApproval({...a, note: 'x'}).length > 0, 'an extra key is refused');
		// the approved files' hashes are required (verify6 minor), and nothing but a sha256 is accepted there
		for (const k of ['storyboardSha256', 'episodeSha256'] as const) {
			const {[k]: _gone, ...without} = a;
			assert.ok(validatePublicApproval(without, 'FixtureSwap').some((x) => x.startsWith(k)), `${k} missing is refused`);
			assert.ok(validatePublicApproval({...a, [k]: 'Quorrin Vexley'}, 'FixtureSwap').some((x) => x.startsWith(k)), `${k} as text is refused`);
		}
	});
});

describe('publish-brief and check-public', () => {
	const prepared = () => {
		const t = tempRoot({news: true});
		seedRadarDay(t.root);
		const r = runPrepare({root: t.root, radar: 'reuse', exec: fakeExec().exec, now: () => NOW});
		assert.equal(r.exitCode, 0, r.messages.join('\n'));
		return {t, slug: r.dateSlug as string};
	};

	it('refuses a source id or a folder slug that carries a name', () => {
		const {t, slug} = prepared();
		try {
			const dir = join(t.root, 'content', 'zoora-security', slug);
			const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'));
			rmSync(join(dir, 'brief.public.json'));
			brief.sources[0].id = 'example-wire-quorrin-vexley';
			writeFileSync(join(dir, 'brief.json'), JSON.stringify(brief));
			const r1 = runPublishBrief({root: t.root, slug});
			assert.equal(r1.exitCode, 1);
			assert.ok(r1.problems.some((p) => /sources\[0\]/.test(p)), r1.problems.join('\n'));

			const bad = '2026-11-24-quorrin-vexley';
			const fresh = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'));
			fresh.sources[0].id = brief.sources[1]?.id ?? 'defillama-hacks';
			fresh.slug = bad;
			mkdirSync(join(t.root, 'content', 'zoora-security', bad), {recursive: true});
			writeFileSync(join(t.root, 'content', 'zoora-security', bad, 'brief.json'), JSON.stringify(fresh));
			const r2 = runPublishBrief({root: t.root, slug: bad});
			assert.equal(r2.exitCode, 1);
			assert.ok(r2.problems.some((p) => /^slug/.test(p)), r2.problems.join('\n'));
			assert.ok(!r2.problems.join('\n').includes('Quorrin'), 'problems name the rule, never the value');
		} finally {
			t.cleanup();
		}
	});

	it('check-public refuses a staged brief.json and approval.json and passes the public files', async () => {
		const {t, slug} = prepared();
		try {
			writeJsonFile(join(t.root, 'content', 'zoora-security', slug, 'approval.json'), {slug, decision: 'approved', reply: 'APPROVE'});
			stagedRepo(t.root, [`content/zoora-security/${slug}/brief.json`, `content/zoora-security/${slug}/approval.json`]);
			const bad = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(bad.exitCode, 1);
			assert.equal(bad.problems.length, 2, bad.problems.join('\n'));
			stagedRepo(t.root, [`content/zoora-security/${slug}/brief.public.json`]);
			const good = await runCheckPublic({root: t.root, mode: 'staged', exec: realExec});
			assert.equal(good.exitCode, 0, good.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('the gate in public mode reads brief.public.json and refuses a quote in the committed source list', () => {
		const {t, slug} = prepared();
		try {
			const dir = join(t.root, 'content', 'zoora-security', slug);
			const brief = JSON.parse(readFileSync(join(dir, 'brief.json'), 'utf8'));
			const opp = brief.analysisOpportunities.find((o: {id: string}) => o.id === 'tracker-30d');
			// the tracker analysis only: a radar-pattern detail that names record-vetted incidents is refused in public mode
			// (its allowlist is allowlist.json plus the brief's own subject), by design
			const sb = goodStoryboard(opp.detail, opp.method) as {sources: Array<Record<string, unknown>>};
			writeJsonFile(join(dir, 'storyboard.json'), sb);
			const ok = runGate({slug, studioRoot: t.root, outDir: null, mode: 'public'});
			const errors = (r: typeof ok) => r.result.findings.filter((f) => f.severity === 'error').map((f) => f.code);
			assert.deepEqual(errors(ok), [], ok.markdown);
			sb.sources[0].quote = 'Quorrin Vexley said the key was taken.';
			writeJsonFile(join(dir, 'storyboard.json'), sb);
			const bad = runGate({slug, studioRoot: t.root, outDir: null, mode: 'public'});
			assert.ok(errors(bad).includes('R4.source-quote'), errors(bad).join(', '));
			rmSync(join(dir, 'brief.public.json'));
			const none = runGate({slug, studioRoot: t.root, outDir: null, mode: 'public'});
			assert.ok(none.result.findings.some((f) => f.severity === 'error'), 'no public brief: refused');
		} finally {
			t.cleanup();
		}
	});
});

// Spec 8 (e), added with the migration (unit U4): the real tree. Repair round 3 (verify3:day-two): the paths are what git
// would commit, the TRACKED files plus the STAGED ones (git ls-files, git diff --cached; both read-only), so a storyboard
// in progress (untracked) on this machine does not fail the suite. Without git (a fresh export with no .git), the
// files on disk that the project .gitignore's content/zoora-security rules do not match are checked instead (an
// untracked folder cannot be told apart there and is checked too). `check-public --all` and `--staged` stay the
// gates for the real tree.
describe('the committed tree (spec 8 e)', () => {
	const studio = join(import.meta.dirname, '..', '..', '..');
	const contentRel = join('content', 'zoora-security');
	const ALL_SCOPE = /^content\/zoora-security\/(?:radar\/(?:weekly\/)?[^/]+\.(?:json|md)|\d{4}-\d{2}-\d{2}-[^/]+\/[^/]+)$/;
	const fromGit = (): string[] | null => {
		const tracked = spawnSync('git', ['ls-files', '--', contentRel], {cwd: studio, encoding: 'utf8'});
		const staged = spawnSync('git', ['diff', '--cached', '--name-only', '--relative', '--diff-filter=d', '--', contentRel], {cwd: studio, encoding: 'utf8'});
		if (tracked.status !== 0 || staged.status !== 0) return null;
		return [...new Set([...tracked.stdout.split('\n'), ...staged.stdout.split('\n')].map((x) => x.trim()).filter(Boolean))];
	};
	const fromDisk = (): string[] => {
		const out: string[] = [];
		const radar = join(studio, contentRel, 'radar');
		for (const sub of ['', 'weekly']) {
			const dir = join(radar, sub);
			if (!existsSync(dir)) continue;
			for (const f of readdirSync(dir)) if (/\.(json|md)$/.test(f)) out.push(['content/zoora-security/radar', sub, f].filter(Boolean).join('/'));
		}
		for (const d of readdirSync(join(studio, contentRel), {withFileTypes: true})) {
			if (!d.isDirectory() || !/^\d{4}-\d{2}-\d{2}-/.test(d.name)) continue;
			for (const f of readdirSync(join(studio, contentRel, d.name))) out.push(`content/zoora-security/${d.name}/${f}`);
		}
		// no git here (repair round 5: `git check-ignore` fails outside a repository, so nothing was filtered): the
		// project's own .gitignore lines for content/zoora-security are read and matched as globs (* = one path segment)
		const rules = readFileSync(join(studio, '.gitignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('content/zoora-security/') && !l.startsWith('!'));
		const globs = rules.map((g) => new RegExp(`^${g.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}${g.endsWith('/') ? '' : '(?:/.*)?'}$`));
		return out.filter((p) => !globs.some((re) => re.test(p)));
	};
	const listCommittable = (): string[] => (fromGit() ?? fromDisk()).filter((p) => ALL_SCOPE.test(p) && !/radar\/README\.md$/.test(p) && existsSync(join(studio, p)));

	it('gitignore keeps the episode folders\' source-text files local', () => {
		const gi = readFileSync(join(studio, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
		for (const f of ['brief.json', 'WRITER.md', 'research.md', 'approval.json']) assert.ok(gi.includes(`content/zoora-security/*/${f}`), f);
	});

	it('every committable file under content/zoora-security passes check-public', async () => {
		const paths = listCommittable();
		assert.ok(paths.some((p) => /radar\/\d{4}-\d{2}-\d{2}\.json$/.test(p)), 'the committed radar copies are listed');
		const r = await runCheckPublic({root: studio, mode: 'all', exec: realExec, paths});
		assert.deepEqual(r.problems, []);
		assert.equal(r.exitCode, 0);
	});
});
