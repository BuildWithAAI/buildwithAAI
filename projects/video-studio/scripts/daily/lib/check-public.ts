/**
 * check-public (spec "public copy" 6.6): a READ-ONLY check of every file the automated path is about to commit.
 *
 *   node scripts/daily/run.ts check-public --staged    the files staged in git (git diff --cached, read-only)
 *   node scripts/daily/run.ts check-public --all       every tracked file under content/zoora-security (on disk without git)
 *
 * Only these paths may be committed by the daily and weekly path; any other staged path is refused:
 *   content/zoora-security/radar/<date>.json, content/zoora-security/radar/weekly/<date>.json  (radar.py publish --check)
 *   content/zoora-security/<slug>/brief.public.json     (validatePublicBrief)
 *   content/zoora-security/<slug>/approval.public.json  (validatePublicApproval)
 *   content/zoora-security/<slug>/storyboard.json       (the news gate in public mode: names, sources, field table)
 *   content/zoora-security/<slug>/episode.json          (validatePublicEpisode)
 * Exit 0 only if every check passes. Problems name the path and the rule, never a value.
 * --staged trusts only reviewed inputs (D2, D7): it refuses to run unless the gate's own code and data (GATE_INPUTS), as
 * read from disk and hashed here, equal HEAD and, when the branch has an upstream, the upstream; --all warns. --staged
 * validates the STAGED BLOBS (D7a: the bytes the commit will carry, read with git cat-file), never the working tree.
 * --staged runs only on the checkout its own code comes from (cli.ts). A staged storyboard.json or episode.json must have
 * the sha256 its approval.public.json records, and a local approval.json next to it must agree (D7e).
 */
import {createHash} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {loadChannel} from './channel.ts';
import type {Exec, ExecResult} from './exec.ts';
import {minutes} from './exec.ts';
import {episodeForKit, kitSources, readStoryboard} from './kit-adapter.ts';
import {loadSplitter} from './narration.ts';
import {SUBJECT_BASIS, useStudioRoot, publicBriefChecked, publicFormOf, publicSlugOk, publicWeeklyBrief, readPublicBrief, subjectOk, validatePublicApproval, validatePublicBrief, WEEKLY_PUBLIC_SCHEMA} from './public-brief.ts';
import {isFullSchema} from './radar.ts';
import {TYPE_WORDS} from './radar.ts';
import type {BriefSource, DailyBrief} from './types.ts';
import {isRecord, sha256, writeJson} from './util.ts';
import {NOT_ON_ALLOWLIST, vocabularyProblem} from '../../news/lib/names.ts';
import {runGate} from '../../news/lib/run.ts';
import {parseStrictJson} from '../../news/lib/strict-json.ts';

export const PUBLIC_PATHS: Array<{re: RegExp; kind: 'radar' | 'brief' | 'approval' | 'storyboard' | 'episode'}> = [
	{re: /^content\/zoora-security\/radar\/(?:weekly\/)?\d{4}-\d{2}-\d{2}\.json$/, kind: 'radar'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/brief\.public\.json$/, kind: 'brief'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/approval\.public\.json$/, kind: 'approval'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/storyboard\.json$/, kind: 'storyboard'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/episode\.json$/, kind: 'episode'},
];

/**
 * D7(d): git is run by an absolute path, the first of this closed list that exists (never a bare "git" looked up on
 * PATH, where a wrapper could answer for it). None found: the check refuses with one line.
 */
export const GIT_PATHS: readonly string[] = ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'];
export const gitBinary = (candidates: readonly string[] = GIT_PATHS): string | null => candidates.find((p) => existsSync(p)) ?? null;
export const NO_GIT = `no git at ${GIT_PATHS.join(', ')}`;

/**
 * The environment of every git command of this check: every GIT_* variable removed (GIT_DIR / GIT_WORK_TREE could point
 * git at another repository whose HEAD holds an edit; GIT_CONFIG_* could add settings). D7 removed the stat-cache
 * settings (fsmonitor, untrackedCache, trustctime, checkStat): no command of this check asks git about the working tree
 * any more. The gate inputs on disk are hashed here (gateInputChanges), and the staged content is read from the object
 * store (git cat-file), which no index flag, filter or stat setting changes. Every call also passes --no-replace-objects,
 * so a replace ref cannot make cat-file or ls-tree show other bytes than the commit carries. Read-only commands only.
 */
export const gitEnv = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([k]) => !/^GIT_/i.test(k)));
export const safeGit = (exec: Exec, cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env, candidates: readonly string[] = GIT_PATHS): ExecResult => {
	const bin = gitBinary(candidates);
	if (!bin) return {status: null, stdout: '', stderr: '', durationMs: 0, error: NO_GIT};
	return exec({cmd: bin, args: ['--no-replace-objects', ...args], cwd, env: gitEnv(env), timeoutMs: minutes(1)});
};

/** git's object id of these bytes ("blob <size>\0" + bytes; sha1, or sha256 in a sha256 repository). */
export const blobId = (bytes: Buffer, algo: 'sha1' | 'sha256' = 'sha1'): string => createHash(algo).update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const algoOf = (oid: string): 'sha1' | 'sha256' => (oid.length === 64 ? 'sha256' : 'sha1');

/** The entries of a NUL-terminated "git ls-tree -r -z" or "git ls-files -s -z" listing. */
type TreeEntry = {mode: string; oid: string; stage: number};
const parseTree = (stdout: string): Map<string, TreeEntry> => {
	const out = new Map<string, TreeEntry>();
	for (const rec of stdout.split('\0')) {
		const tab = rec.indexOf('\t');
		if (tab < 0) continue;
		const f = rec.slice(0, tab).split(' ');
		// ls-tree: <mode> <type> <oid>; ls-files -s: <mode> <oid> <stage>
		const e = f.length === 3 && /^[0-9a-f]{40,64}$/.test(f[2]) ? {mode: f[0], oid: f[2], stage: 0} : {mode: f[0], oid: f[1], stage: Number(f[2])};
		const path = rec.slice(tab + 1);
		// an unmerged path has several entries: keep the first non-zero stage so it is seen as unmerged
		const prev = out.get(path);
		if (!prev || e.stage !== 0) out.set(path, e);
	}
	return out;
};

export type CheckPublicResult = {exitCode: 0 | 1 | 2; checked: string[]; problems: string[]};

/**
 * D10: every file this check reads is parsed STRICTLY (scripts/news/lib/strict-json.ts): a repeated key, a byte-order
 * mark, bytes that are not UTF-8, text after the document, NaN or Infinity, or a lone surrogate is refused, because
 * JSON.parse keeps only the last value of a repeated key while the committed bytes still carry the earlier one. The
 * problem names the rule (and a key's path), never a value.
 */
const strictRead = (p: string): {ok: true; value: unknown} | {ok: false; problem: string} => {
	let buf: Buffer;
	try {
		buf = readFileSync(p);
	} catch {
		return {ok: false, problem: 'cannot be read'};
	}
	return parseStrictJson(buf);
};
const readJsonFile = (p: string): unknown => {
	const r = strictRead(p);
	return r.ok ? r.value : undefined;
};

const stringsOf = (v: unknown, out: string[] = []): string[] => {
	if (typeof v === 'string') out.push(v);
	else if (Array.isArray(v)) for (const x of v) stringsOf(x, out);
	else if (isRecord(v)) for (const x of Object.values(v)) stringsOf(x, out);
	return out;
};
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * episode.json in public form: its sources are exactly kitSources of the committed storyboard, and every other field is
 * what episodeForKit makes from the storyboard and channel.json (tags may add the type words, the CTA an explainer link
 * from channel.json, the disclosures the developing line, youtubeVideoId an 11-character id). Nothing else.
 */
export const validatePublicEpisode = async (episode: unknown, storyboard: unknown, channelJsonPath: string): Promise<string[]> => {
	const p: string[] = [];
	if (!isRecord(episode)) return ['episode: not a JSON object'];
	const {sb} = readStoryboard(storyboard);
	if (!sb) return ['episode: the storyboard next to it cannot be read'];
	let channel;
	try {
		channel = loadChannel(channelJsonPath);
	} catch {
		return ['episode: channel.json cannot be read'];
	}
	if (!same(episode.sources, kitSources(sb.sources))) p.push('episode.sources: not the public form of the storyboard sources (kitSources)');
	const {split} = await loadSplitter();
	const want = episodeForKit({sb, channel, split, developing: false, incidentType: null, evergreenUrl: null}) as Record<string, unknown>;
	const typeWords = new Set(Object.keys(TYPE_WORDS).map((t) => t.replace(/-/g, ' ')));
	const explainers = new Set(Object.values(channel.evergreen).map((e) => e.url).filter((u): u is string => !!u));
	// own keys only (verify13): `in` also finds Object.prototype members, so "__proto__" or "constructor" would pass unchecked
	for (const k of Object.keys(episode)) if (!Object.hasOwn(want, k) && k !== 'youtubeVideoId') p.push(`episode.${k}: field not made by the kit adapter`);
	for (const [k, v] of Object.entries(want)) {
		const got = episode[k];
		if (k === 'sources') continue;
		if (k === 'youtubeVideoId') {
			if (!(got === null || (typeof got === 'string' && /^[A-Za-z0-9_-]{11}$/.test(got)))) p.push('episode.youtubeVideoId: not null or a video id');
		} else if (k === 'tags') {
			if (!Array.isArray(got) || !got.every((t) => (v as string[]).includes(t) || typeWords.has(String(t)))) p.push('episode.tags: a tag the kit adapter does not make');
		} else if (k === 'cta') {
			const extra = typeof got === 'string' && got.startsWith(channel.ctaDefault) ? got.slice(channel.ctaDefault.length) : null;
			if (extra === null || !(extra === '' || [...explainers].some((u) => extra === ` Explainer: ${u}`.slice(0, 200 - channel.ctaDefault.length)))) p.push('episode.cta: not the channel CTA (with an optional explainer link from channel.json)');
		} else if (k === 'disclosures') {
			if (!Array.isArray(got) || !got.every((d) => d === 'DEVELOPING STORY: details may change. Corrections will be pinned in the comments.')) p.push('episode.disclosures: a disclosure the kit adapter does not make');
		} else if (!same(got, v)) p.push(`episode.${k}: differs from what the kit adapter makes from the storyboard and channel.json`);
	}
	return p;
};

/**
 * The episode folder's name is committed text as well (repair round 2): it must be the slug of the folder's
 * brief.public.json, that brief's own slug must be in public form for its vetted subject (or neutral, or weekly), and the
 * file's own slug (brief, approval, the storyboard of episode.json) must be the folder's. A folder without a
 * brief.public.json is refused.
 */
export const folderProblems = (dir: string, rel: string, ownSlug: unknown): string[] => {
	const folder = basename(dir);
	const pbPath = join(dir, 'brief.public.json');
	const pbRead = strictRead(pbPath);
	if (!pbRead.ok && existsSync(pbPath)) return [`${rel}: brief.public.json in its folder: not strict JSON (D10): ${pbRead.problem}`];
	const pb = pbRead.ok ? pbRead.value : undefined;
	if (!isRecord(pb)) return [`${rel}: no readable brief.public.json in its folder (the folder name is checked against it)`];
	const p: string[] = [];
	if (pb.slug !== folder) p.push(`${rel}: the folder name is not the slug of its brief.public.json`);
	if (ownSlug !== undefined && ownSlug !== folder) p.push(`${rel}: its slug is not the folder name`);
	if (pb.schema === WEEKLY_PUBLIC_SCHEMA) {
		if (!/^\d{4}-\d{2}-\d{2}-weekly$/.test(folder)) p.push(`${rel}: a weekly folder is named <date>-weekly`);
		return p;
	}
	const inc = isRecord(pb.incident) ? pb.incident : {};
	// P2 and D6: a folder is named after a subject only when the brief's subject is an exact allowlist string with the
	// structured-record basis
	const subject = inc.subjectBasis === SUBJECT_BASIS && subjectOk(inc.subject) ? (inc.subject as string) : null;
	const id = typeof inc.id === 'string' ? {id: inc.id, category: isRecord(inc.general) ? String(inc.general.category ?? '') : null} : undefined;
	if (!publicSlugOk(folder, subject, id)) p.push(`${rel}: the folder name is not a public folder slug (vetted subject, neutral type and hash, or weekly)`);
	return p;
};

/**
 * The checks of one path (relative to root). `view` is where the content is read: the working tree for --all, the
 * staged blobs written to a private temp tree for --staged (D7a). The gate's own code and data are always read from
 * root, which --staged has already compared with HEAD (D7b).
 */
const checkOne = async (root: string, view: string, rel: string, exec: Exec): Promise<string[]> => {
	const spec = PUBLIC_PATHS.find((x) => x.re.test(rel));
	if (!spec) return [`${rel}: not a path the automated path may commit (only public radar copies and an episode's storyboard.json, episode.json, brief.public.json, approval.public.json)`];
	const abs = join(view, rel);
	if (!existsSync(abs)) return []; // a deletion is fine
	const read = strictRead(abs);
	if (!read.ok) return [`${rel}: not strict JSON (D10): ${read.problem}`];
	const doc = read.value;
	const dir = dirname(abs);
	switch (spec.kind) {
		case 'radar': {
			if (isRecord(doc) && isFullSchema(doc.schema)) return [`${rel}: a FULL radar file (it must live in .cache/radar/full)`];
			const date = basename(rel, '.json');
			// isolated mode (no PYTHON* variables, no user site, no script directory ahead of the standard library) and a
			// fresh bytecode cache, so no in-tree .pyc and no planted module is ever loaded (repair round 7)
			const pycache = mkdtempSync(join(tmpdir(), 'check-public-pyc-'));
			try {
				const r = exec({cmd: 'python3', args: ['-I', '-X', `pycache_prefix=${pycache}`, join('scripts', 'radar', 'radar.py'), 'publish', '--date', date, '--public-dir', dirname(abs), '--check'], cwd: root, env: process.env, timeoutMs: minutes(2)});
				return r.status === 0 && !r.error ? [] : [`${rel}: radar.py publish --check failed (exit ${r.status ?? 'none'})`];
			} finally {
				rmSync(pycache, {recursive: true, force: true});
			}
		}
		case 'brief':
			return [...folderProblems(dir, rel, isRecord(doc) ? doc.slug : null), ...validatePublicBrief(doc).map((x) => `${rel}: ${x}`)];
		case 'approval':
			return [...folderProblems(dir, rel, isRecord(doc) ? doc.slug : null), ...validatePublicApproval(doc, readPublicBrief(dir)?.incident.subject ?? null).map((x) => `${rel}: ${x}`)];
		case 'storyboard':
			return publicStoryboardProblems(root, abs, rel, doc);
		case 'episode': {
			const sbPath = join(dir, 'storyboard.json');
			if (!existsSync(sbPath)) return [`${rel}: no storyboard.json next to it`];
			const sbRead = strictRead(sbPath);
			if (!sbRead.ok) return [`${rel}: storyboard.json next to it: not strict JSON (D10): ${sbRead.problem}`];
			const sbDoc = sbRead.value;
			return [...folderProblems(dir, rel, isRecord(sbDoc) ? sbDoc.slug : null), ...(await validatePublicEpisode(doc, sbDoc, join(root, 'content', 'zoora-security', 'channel.json'))).map((x) => `${rel}: ${x}`)];
		}
	}
};

/**
 * The public check of a storyboard (the news gate in public mode against brief.public.json, and the folder's own
 * checks): what check-public runs before a commit, and what build runs in its gates step before the voice (repair
 * round 4), so a storyboard that names a subject off the allowlist is NOT READY before the owner ever sees it. `abs` may
 * lie in the staged view (D7a); the gate's allowlist, vocabulary and corrections are read from root.
 */
export const publicStoryboardProblems = (root: string, abs: string, rel: string, given?: unknown): string[] => {
	const dir = dirname(abs);
	const read = given === undefined ? strictRead(abs) : {ok: true as const, value: given};
	if (!read.ok) return [`${rel}: not strict JSON (D10): ${read.problem}`];
	const doc = read.value;
	if (!existsSync(join(dir, 'brief.public.json'))) return [`${rel}: no brief.public.json next to it (the public gate needs it)`];
	const vocab = vocabularyProblem();
	if (vocab) return [`${rel}: ${vocab}`];
	const run = runGate({slug: basename(dir), studioRoot: root, storyboardPath: abs, briefPath: join(dir, 'brief.public.json'), contentRoot: dirname(dir), correctionsPath: join(root, 'content', 'zoora-security', 'corrections.json'), outDir: null, mode: 'public', generalGate: 'off'});
	return [...folderProblems(dir, rel, isRecord(doc) ? doc.slug : null), ...run.result.findings.filter((f) => f.severity === 'error').map((f) => `${rel}: news gate (public) ${f.code} at ${f.where.surface}`)];
};

/**
 * --all: every file under content/zoora-security that git tracks, read from disk (a developer's check). Untracked work
 * in progress (a skeleton storyboard, an unapproved folder) is not committed, so it is not checked here; it is checked
 * by --staged once staged. Without git (a copy of the tree, or no git binary), every file on disk is checked.
 */
const listAll = (root: string, exec: Exec): {ok: true; paths: string[]} | {ok: false; error: string} => {
	const args = ['ls-files', '--cached', '--', join('content', 'zoora-security')];
	const r = safeGit(exec, root, args);
	if (r.status !== 0 || r.error) {
		const inside = safeGit(exec, root, ['rev-parse', '--is-inside-work-tree']);
		if (inside.status === 0 && !inside.error) return {ok: false, error: `git ${args[0]} failed (exit ${r.status ?? 'none'})`};
		return {ok: true, paths: diskFiles(root, join('content', 'zoora-security'))};
	}
	return {ok: true, paths: r.stdout.split('\n').map((x) => x.trim()).filter(Boolean)};
};

/**
 * --staged (D7a): what the commit will carry. The index (git ls-files -s) is compared with HEAD (git ls-tree -r) here,
 * entry by entry: every path whose index entry is new or differs from HEAD is staged, with its object id. The WHOLE
 * repository is listed (repair round 2: a path staged outside the project is refused); a staged deletion is not
 * listed as a path to check (it adds no bytes), but a staged deletion of anything other than a public file is refused
 * (deleted: it would remove a gate input, a test or any other reviewed file from the commit); an unmerged path is
 * refused. Nothing here asks git about the working tree.
 */
type Staged = {ok: true; top: string; prefix: string; index: Map<string, TreeEntry>; paths: Array<{rel: string; oid: string}>; outside: string[]; unmerged: string[]; deleted: string[]} | {ok: false; error: string};
const listStaged = (root: string, exec: Exec): Staged => {
	const git = (cwd: string, args: string[]) => safeGit(exec, cwd, args);
	const fail = (r: ExecResult, what: string) => ({ok: false as const, error: r.error === NO_GIT ? NO_GIT : `git ${what} failed (exit ${r.status ?? 'none'})`});
	const pre = git(root, ['rev-parse', '--show-prefix']);
	if (pre.status !== 0 || pre.error) return fail(pre, 'rev-parse');
	const prefix = pre.stdout.trim();
	const topR = git(root, ['rev-parse', '--show-toplevel']);
	const top = topR.stdout.trim();
	if (topR.status !== 0 || topR.error || !top) return fail(topR, 'rev-parse');
	const idx = git(top, ['ls-files', '-s', '-z']);
	if (idx.status !== 0 || idx.error) return fail(idx, 'ls-files');
	const head = git(top, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']);
	if (head.status !== 0 || head.error) return fail(head, 'ls-tree');
	const index = parseTree(idx.stdout);
	const headTree = parseTree(head.stdout);
	const paths: Array<{rel: string; oid: string}> = [];
	const outside: string[] = [];
	const unmerged: string[] = [];
	for (const [p, e] of index) {
		const h = headTree.get(p);
		if (e.stage === 0 && h && h.oid === e.oid && h.mode === e.mode) continue;
		if (!p.startsWith(prefix)) outside.push(p);
		else if (e.stage !== 0) unmerged.push(p.slice(prefix.length));
		else paths.push({rel: p.slice(prefix.length), oid: e.oid});
	}
	const deleted = [...headTree.keys()].filter((p) => !index.has(p) && !(p.startsWith(prefix) && PUBLIC_PATHS.some((x) => x.re.test(p.slice(prefix.length)))));
	return {ok: true, top, prefix, index, paths: paths.sort((a, b) => a.rel.localeCompare(b.rel)), outside: outside.sort(), unmerged: unmerged.sort(), deleted: deleted.sort()};
};

/** Every file under <root>/<sub>, as paths relative to root with "/" (the --all listing without git). */
const diskFiles = (root: string, sub: string): string[] => {
	const out: string[] = [];
	const walk = (relDir: string) => {
		for (const e of readdirSync(join(root, relDir), {withFileTypes: true})) {
			const r = `${relDir}/${e.name}`;
			if (e.isDirectory()) walk(r);
			else if (e.isFile()) out.push(r);
		}
	};
	if (existsSync(join(root, sub))) walk(sub.split(/[\\/]/).join('/'));
	return out.sort();
};

/**
 * --all checks only the committed kinds of file under content/zoora-security (the radar's README, channel.json, the
 * backlog and corrections.json are not part of the automated path); --staged refuses any staged path outside the list.
 */
const ALL_SCOPE = /^content\/zoora-security\/(?:radar\/.*\.(?:json|md)|\d{4}-\d{2}-\d{2}-[^/]+\/.+)$/;

/** The four files of an episode folder that are ever committed (the staged view holds their index blobs). */
const EPISODE_PUBLIC = ['brief.public.json', 'approval.public.json', 'storyboard.json', 'episode.json'];
const EPISODE_FILE = /^(content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+)\/(?:brief\.public|approval\.public|storyboard|episode)\.json$/;

/**
 * D7(a): the staged view. Every staged public path, and the other public files of each episode folder it touches, are
 * written from the INDEX (git cat-file blob <oid>) into a private temp tree, at the same relative paths; the checks read
 * that tree, so what they validate is what the commit carries. Each blob's bytes are hashed here and must give its
 * object id (an unreadable or non-UTF-8 blob is refused, never validated in another form).
 */
const stagedView = (root: string, st: Extract<Staged, {ok: true}>, exec: Exec): {view: string; problems: string[]; unreadable: Set<string>} => {
	const view = mkdtempSync(join(tmpdir(), 'check-public-staged-'));
	const problems: string[] = [];
	const unreadable = new Set<string>();
	const want = new Map<string, string>();
	for (const {rel, oid} of st.paths) if (PUBLIC_PATHS.some((x) => x.re.test(rel))) want.set(rel, oid);
	for (const folder of new Set([...want.keys()].map((p) => EPISODE_FILE.exec(p)?.[1]).filter((x): x is string => !!x)))
		for (const f of EPISODE_PUBLIC) {
			const rel = `${folder}/${f}`;
			const e = st.index.get(`${st.prefix}${rel}`);
			if (e && e.stage === 0 && !want.has(rel)) want.set(rel, e.oid);
		}
	for (const [rel, oid] of want) {
		const r = safeGit(exec, root, ['cat-file', 'blob', oid]);
		const bytes = Buffer.from(r.stdout ?? '', 'utf8');
		if (r.status !== 0 || r.error || blobId(bytes, algoOf(oid)) !== oid) {
			problems.push(`${rel}: its staged content could not be read exactly (git cat-file failed, or it is not UTF-8 text)`);
			unreadable.add(rel);
			continue;
		}
		mkdirSync(dirname(join(view, rel)), {recursive: true});
		writeFileSync(join(view, rel), bytes);
	}
	return {view, problems, unreadable};
};

/**
 * An episode's script (storyboard.json, episode.json) is committed only after the owner's APPROVE (repair round 5):
 * the folder's approval.public.json, valid (decision "approved"), must be in the commit (staged with it, or committed
 * and unchanged in the index), and it must name the exact bytes staged (verify6 minor): the sha256 of the folder's
 * storyboard.json and episode.json in the staged view (the staged copy, else the committed one; also when only the
 * approval is staged, verify11) must equal the approval's storyboardSha256 and episodeSha256. Everything is read from
 * the staged view (D7a). D7(e): when the local approval.json (gitignored, written by the approve command with
 * approval.public.json) lies next to it on disk, its versionHash and both sha256 values must agree with the public one.
 * approval.public.json comes only from the approve command; one written by hand with no approval.json is a documented
 * limit (L5): the owner reviews every pushed commit.
 */
const approvalProblems = (root: string, view: string, paths: string[], unreadable: ReadonlySet<string> = new Set()): string[] => {
	const out: string[] = [];
	const scripts = paths.filter((p) => /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/(?:storyboard|episode)\.json$/.test(p));
	const approvals = paths.filter((p) => /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/approval\.public\.json$/.test(p));
	const folders = new Set([...scripts, ...approvals].map((p) => p.slice(0, p.lastIndexOf('/'))));
	for (const folder of folders) {
		const rel = `${folder}/approval.public.json`;
		const doc = readJsonFile(join(view, rel));
		const valid = isRecord(doc) && validatePublicApproval(doc, readPublicBrief(join(view, folder))?.incident.subject ?? null).length === 0;
		const own = scripts.filter((x) => x.startsWith(`${folder}/`));
		if (own.length && !valid) {
			out.push(`${folder}: its storyboard.json or episode.json is staged without the owner's approval: stage the folder's approval.public.json (decision "approved", with the approved files' hashes, written by the approve command) with it, and only after the owner's APPROVE`);
			continue;
		}
		if (!isRecord(doc)) continue;
		// the folder's script as the commit will carry it: the staged copy, or the committed one when it is not staged
		// (the staged view holds both); an approval staged on its own must name those bytes too (verify11)
		for (const f of ['storyboard.json', 'episode.json']) {
			const p = `${folder}/${f}`;
			const want = f === 'storyboard.json' ? doc.storyboardSha256 : doc.episodeSha256;
			const abs = join(view, p);
			// a script missing from the commit (a staged deletion) is a mismatch too (verify12): the approval would name
			// bytes the commit does not carry. Only an episode.json the approval records as null may be absent.
			const got = existsSync(abs) ? sha256(readFileSync(abs)) : null;
			// a staged script whose blob could not be read is already refused by its own line (verify13): it is not missing
			if (got === null && unreadable.has(p)) continue;
			if (got === null && want !== null)
				out.push(`${rel}: staged without its approved script (${f} is missing from the commit): approve again, and never delete an approved script`);
			else if (got !== want)
				out.push(`${p}: not the file the owner approved (its sha256 differs from approval.public.json): rebuild, send the new packet and approve again; never edit a script after APPROVE`);
		}
		const local = join(root, folder, 'approval.json');
		if (existsSync(local)) {
			const aRead = strictRead(local);
			if (!aRead.ok) {
				out.push(`${rel}: the local approval.json next to it: not strict JSON (D10): ${aRead.problem}`);
				continue;
			}
			const a = aRead.value;
			const files = isRecord(a) && isRecord(a.publicFiles) ? a.publicFiles : null;
			if (!isRecord(a) || !files || a.versionHash !== doc.versionHash || files.storyboardSha256 !== doc.storyboardSha256 || files.episodeSha256 !== doc.episodeSha256)
				out.push(`${rel}: does not agree with the local approval.json next to it (versionHash and both sha256 values must be the ones the approve command wrote): approval.public.json comes only from the approve command`);
		}
	}
	return out;
};

/**
 * The gate's own code and data (decision D2): the news gate (its allowlist, vocabulary pin and rules), the daily (this
 * check) and the radar (sources.json and publish --check), plus every file outside those folders that the check imports
 * or reads (repair round 7): the markup parser the news gate reads narration through, the type file next to it, the
 * week and platform-limit helpers the daily imports, and the channel's channel.json and corrections.json (CTA, tags,
 * explainer links, pinned corrections). A test keeps this list equal to the import closure of scripts/daily/run.ts.
 * check-public --staged trusts only reviewed inputs, so these files ON DISK must equal HEAD (and the upstream): D7(b).
 */
export const GATE_INPUTS = [
	'scripts/news',
	'scripts/daily',
	'scripts/radar',
	'scripts/batch/lib/week.ts',
	'scripts/publish-kit/limits.ts',
	'src/episode/markup.ts',
	'src/episode/types.ts',
	'content/zoora-security/channel.json',
	'content/zoora-security/corrections.json',
] as const;

/**
 * D7(b): the closed list of files under GATE_INPUTS that may exist on disk without being in HEAD: the ignored files that
 * occur there today, namely the generated vocabulary scripts/news/words.txt (its bytes are pinned by the committed
 * words.sha256, which IS compared) and Python bytecode inside __pycache__ directories (never read: the radar check runs
 * with its own fresh pycache prefix). Any other file, ignored by .gitignore or not (a *.log, a .pyc outside
 * __pycache__), is refused as extra.
 */
export const IGNORED_OK = (p: string): boolean => p === 'scripts/news/words.txt' || /(?:^|\/)__pycache__\/[^/]+\.pyc$/.test(p);

type GateCheck = {ok: true; changed: string[]; upstream: boolean} | {ok: false; error: string};

/** D7(c): the branch's upstream must be a remote-tracking branch (refs/remotes/...), never a local branch. */
export const UPSTREAM_NOT_REMOTE = "the branch's upstream is not a remote-tracking branch (a local branch is not a reviewed input)";

/**
 * D7(b, c): the entries of GATE_INPUTS that are not the reviewed ones, or why they could not be read. The files ON DISK
 * are walked here (never "git status") and each one's git blob id is computed in Node and compared with the ids
 * "git ls-tree -r HEAD" lists for those paths: a differing, missing or extra file is reported (IGNORED_OK aside). No
 * index flag, filter, attribute or stat setting enters this comparison. D7(c): when the branch has an upstream
 * ("@{upstream}" resolves), HEAD's tree for those paths must also equal the upstream's, so a local, unpushed commit that
 * edits the allowlist is reported; with no upstream, `upstream` is false (the caller prints one warning line).
 */
export const gateInputChanges = (root: string, exec: Exec, env: NodeJS.ProcessEnv = process.env, candidates: readonly string[] = GIT_PATHS): GateCheck => {
	const git = (args: string[]) => safeGit(exec, root, args, env, candidates);
	const fail = (r: ExecResult, what: string): GateCheck => ({ok: false, error: r.error === NO_GIT ? NO_GIT : `git ${what} failed (exit ${r.status ?? 'none'})`});
	const pre = git(['rev-parse', '--show-prefix']);
	if (pre.status !== 0 || pre.error) return fail(pre, 'rev-parse');
	const prefix = pre.stdout.trim();
	const treeOf = (rev: string): Map<string, TreeEntry> | ExecResult => {
		const r = git(['ls-tree', '-r', '-z', '--full-name', rev, '--', ...GATE_INPUTS]);
		if (r.status !== 0 || r.error) return r;
		return new Map([...parseTree(r.stdout)].filter(([p]) => p.startsWith(prefix)).map(([p, e]) => [p.slice(prefix.length), e]));
	};
	const head = treeOf('HEAD');
	if (!(head instanceof Map)) return fail(head, 'ls-tree');
	const changed: string[] = [];
	// the files on disk, hashed here (a symbolic link is hashed as git hashes it: its target text)
	const disk = new Map<string, {oid: (algo: 'sha1' | 'sha256') => string; link: boolean}>();
	const visit = (rel: string) => {
		let st;
		try {
			st = lstatSync(join(root, rel));
		} catch {
			return;
		}
		if (st.isDirectory()) {
			for (const e of readdirSync(join(root, rel))) visit(`${rel}/${e}`);
		} else if (st.isSymbolicLink()) {
			const target = Buffer.from(readlinkSync(join(root, rel)));
			disk.set(rel, {oid: (a) => blobId(target, a), link: true});
		} else if (st.isFile()) {
			disk.set(rel, {oid: (a) => blobId(readFileSync(join(root, rel)), a), link: false});
		} else changed.push(`?? ${rel} (not a regular file)`);
	};
	for (const g of GATE_INPUTS) visit(g);
	for (const [p, e] of head) {
		const d = disk.get(p);
		if (!d) changed.push(`D  ${p} (in HEAD, missing on disk)`);
		else if (d.link !== (e.mode === '120000') || d.oid(algoOf(e.oid)) !== e.oid) changed.push(`M  ${p} (differs from HEAD)`);
	}
	for (const p of disk.keys()) if (!head.has(p) && !IGNORED_OK(p)) changed.push(`?? ${p} (not in HEAD)`);
	// D7(c): the upstream, when there is one
	const up = git(['rev-parse', '--verify', '--quiet', '@{upstream}']);
	const upstream = up.status === 0 && !up.error && /^[0-9a-f]{40,64}$/.test(up.stdout.trim());
	if (upstream) {
		// only a remote-tracking branch is a reviewed upstream: "checkout --track" or "branch --set-upstream-to" can name
		// a LOCAL branch that holds the same unpushed commit (verify10)
		const name = git(['rev-parse', '--symbolic-full-name', '@{upstream}']);
		if (name.status !== 0 || name.error || !name.stdout.trim().startsWith('refs/remotes/')) return {ok: false, error: UPSTREAM_NOT_REMOTE};
		const theirs = treeOf(up.stdout.trim());
		if (!(theirs instanceof Map)) return fail(theirs, 'ls-tree');
		for (const p of new Set([...head.keys(), ...theirs.keys()])) {
			const a = head.get(p);
			const b = theirs.get(p);
			if (!a || !b || a.oid !== b.oid || a.mode !== b.mode) changed.push(`U  ${p} (HEAD differs from the upstream)`);
		}
	}
	return {ok: true, changed: changed.sort((a, b) => a.slice(3).localeCompare(b.slice(3))), upstream};
};

/** The one-line message when the gate's inputs are not the reviewed ones (refusal for --staged, warning otherwise). */
export const gateInputsMessage = (c: GateCheck): string | null => {
	const what = `the gate's own code and data (${GATE_INPUTS.slice(0, 3).join(', ')} and the ${GATE_INPUTS.length - 3} other files the gate imports or reads)`;
	if (!c.ok) return c.error === NO_GIT || c.error === UPSTREAM_NOT_REMOTE ? `${what} could not be checked: ${c.error}` : `${what} could not be compared with HEAD (${c.error})`;
	if (!c.changed.length) return null;
	return `${what} differ from HEAD or its upstream: ${c.changed.length} changed, missing or extra file(s), e.g. ${c.changed.slice(0, 3).map((x) => x.slice(3)).join(', ')}. Only reviewed inputs are trusted; only the owner changes these files, in a reviewed and pushed commit`;
};

/** D7(c): the one warning line when the branch has no upstream. */
export const NO_UPSTREAM = "WARNING: this branch has no upstream, so the gate's own code and data were compared with HEAD only (a local, unpushed commit to them would not be seen).";

export const runCheckPublic = async (o: {root: string; mode: 'staged' | 'all'; exec: Exec; paths?: string[]; log?: (l: string) => void; gitPaths?: readonly string[]}): Promise<CheckPublicResult> => {
	const log = o.log ?? (() => {});
	useStudioRoot(o.root);
	if (o.mode === 'staged' && o.paths) throw new Error('check-public --staged reads its paths from the index (paths is for --all only)');
	const problems: string[] = [];
	// D2/D7: --staged (the automated path's gate) refuses to run on unreviewed gate code or data; --all (a developer's
	// check) warns and runs
	const c = gateInputChanges(o.root, o.exec, process.env, o.gitPaths);
	const inputs = gateInputsMessage(c);
	if (inputs && o.mode === 'staged') {
		const msg = `REFUSED: ${inputs}. Nothing was checked: commit nothing and report this.`;
		log(`check-public: ${msg}`);
		return {exitCode: 1, checked: [], problems: [msg]};
	}
	if (inputs) log(`check-public: WARNING: ${inputs}. The results below come from those unreviewed inputs; check-public --staged would refuse to run.`);
	if (c.ok && !c.upstream) log(`check-public: ${NO_UPSTREAM}`);
	let paths: string[];
	let view = o.root;
	let tempView: string | null = null;
	let unreadable: Set<string> = new Set();
	try {
		if (o.mode === 'all') {
			if (o.paths) paths = o.paths;
			else {
				const l = listAll(o.root, o.exec);
				if (!l.ok) {
					log(`check-public: ${l.error}`);
					return {exitCode: 2, checked: [], problems: [l.error]};
				}
				paths = l.paths;
			}
			paths = paths.filter((p) => ALL_SCOPE.test(p) && !/radar\/README\.md$/.test(p));
		} else {
			const st = listStaged(o.root, o.exec);
			if (!st.ok) {
				log(`check-public: ${st.error}`);
				return {exitCode: 2, checked: [], problems: [st.error]};
			}
			paths = st.paths.map((x) => x.rel);
			for (const x of st.outside) problems.push(`${x} (repository path): staged outside this project; the automated path commits only public files of content/zoora-security`);
			for (const x of st.unmerged) problems.push(`${x}: unmerged in the index; resolve it first`);
			for (const x of st.deleted) problems.push(`${x} (repository path): staged for deletion; the automated path deletes nothing but public files`);
			const sv = stagedView(o.root, st, o.exec);
			view = tempView = sv.view;
			unreadable = sv.unreadable;
			problems.push(...sv.problems);
			// the commit carries the staged blob; a disk copy that differs (an edit after git add) is refused as well, so a
			// later "git commit -a" or "git commit <path>" cannot carry unchecked bytes. The disk file is hashed here.
			for (const {rel, oid} of st.paths) {
				const abs = join(o.root, rel);
				let same = false;
				try {
					same = lstatSync(abs).isFile() && blobId(readFileSync(abs), algoOf(oid)) === oid;
				} catch {
					same = false;
				}
				if (!same) problems.push(`${rel}: has unstaged changes (the copy on disk is not the staged one): stage it again or restore it`);
			}
		}
		for (const p of paths) {
			// a radar .md under content/ is a readable full file: never committed
			if (/^content\/zoora-security\/radar\/.*\.md$/.test(p) && !/README\.md$/.test(p)) {
				problems.push(`${p}: a readable radar file (only the public JSON copy is committed)`);
				continue;
			}
			problems.push(...(await checkOne(o.root, view, p, o.exec)));
		}
		if (o.mode === 'staged') problems.push(...approvalProblems(o.root, view, paths, unreadable));
	} finally {
		if (tempView) rmSync(tempView, {recursive: true, force: true});
	}
	for (const x of problems) log(`check-public: ${x}`);
	if (problems.length) {
		log(`check-public: FAIL (${problems.length} problem(s) in ${paths.length} file(s)). Unstage everything and commit nothing: this folder is not committed.`);
		// what the operator does next (repair round 3, P2): never edit a gate or a file to pass
		// only when a name rule fired; a D10 line can name incident.subject as the path of a repeated key (verify13)
		if (problems.some((x) => !x.includes('not strict JSON (D10)') && /news gate \(public\) R4\.|incident\.subject/.test(x)))
			log(`check-public: ${NOT_ON_ALLOWLIST} Do not edit the allowlist, a gate or a public file to make this pass.`);
	} else log(`check-public: ok (${paths.length} file(s)).`);
	return {exitCode: problems.length ? 1 : 0, checked: paths, problems};
};


// ---------------------------------------------------------------------------------------------------------------
// publish-brief <slug> [--migrate] (spec 6.2 and section 7)

export type PublishBriefResult = {exitCode: 0 | 1; written: string[]; problems: string[]};

/**
 * brief.public.json from the local brief.json, refused on any problem. --migrate accepts a legacy brief (@1: the
 * subject only when it equals an allowlist entry; an id not in public form becomes hand-<date>-1) and rewrites the
 * storyboard's sources and episode.json's sources to the public form (title = citeAs, url = the registered address,
 * no quote). A source with no public form is reported and left as it is: the gate then refuses it, by design.
 */
export const runPublishBrief = (o: {root: string; slug: string; migrate?: boolean; log?: (l: string) => void}): PublishBriefResult => {
	const log = o.log ?? (() => {});
	useStudioRoot(o.root);
	const dir = join(o.root, 'content', 'zoora-security', o.slug);
	const refuse = (problems: string[]): PublishBriefResult => {
		for (const x of problems) log(`publish-brief: ${x}`);
		log(`publish-brief: REFUSED (${problems.length} problem(s)); nothing was written.`);
		return {exitCode: 1, written: [], problems};
	};
	const brief = readJsonFile(join(dir, 'brief.json'));
	if (!isRecord(brief)) return refuse([`no readable brief.json in content/zoora-security/${o.slug}`]);
	const schema = String(brief.schema ?? '');
	const legacy = /@1$/.test(schema) || !schema;
	if (legacy && !o.migrate) return refuse([`brief.json is ${schema || 'unversioned'} (before the public form): pass --migrate`]);
	let doc: unknown;
	let problems: string[];
	if (/weekly-brief@/.test(schema)) {
		doc = publicWeeklyBrief(brief as Parameters<typeof publicWeeklyBrief>[0]);
		const kept = new Set((doc as {sources: Array<{id: string}>}).sources.map((s) => s.id));
		problems = [...(Array.isArray(brief.sources) ? brief.sources.filter(isRecord).filter((s) => !kept.has(String(s.id))).map(() => 'a source has no public form') : []), ...validatePublicBrief(doc)];
	} else {
		const r = publicBriefChecked(brief as unknown as DailyBrief, {legacy});
		doc = r.doc;
		problems = r.problems;
	}
	if (problems.length) return refuse(problems);
	const written: string[] = [];
	writeJson(join(dir, 'brief.public.json'), doc);
	written.push(`content/zoora-security/${o.slug}/brief.public.json`);
	if (o.migrate) {
		const sbPath = join(dir, 'storyboard.json');
		const sbRaw = readJsonFile(sbPath);
		if (isRecord(sbRaw) && Array.isArray(sbRaw.sources)) {
			const byId = new Map(((brief.sources as unknown[]) ?? []).filter(isRecord).map((s) => [String(s.id), s as unknown as BriefSource]));
			sbRaw.sources = (sbRaw.sources as unknown[]).filter(isRecord).map((s) => {
				const b = byId.get(String(s.id));
				const form = b ? publicFormOf(b) : null;
				if (!form) {
					log(`publish-brief: storyboard source "${String(s.id)}" has no public form; left as it is (the news gate refuses it)`);
					return s;
				}
				return {id: s.id, title: form.citeAs, url: form.urlPublic, publisher: form.citeAs.replace(/ (?:article|record|report), (?:\d{4}-\d{2}-\d{2}|undated)$/, ''), ...(typeof s.publishedAt === 'string' ? {publishedAt: s.publishedAt} : {}), ...(typeof s.accessed === 'string' ? {accessed: s.accessed} : {}), status: typeof s.status === 'string' ? s.status : 'verified'};
			});
			writeJson(sbPath, sbRaw);
			written.push(`content/zoora-security/${o.slug}/storyboard.json`);
			const epPath = join(dir, 'episode.json');
			const ep = readJsonFile(epPath);
			const {sb} = readStoryboard(sbRaw);
			if (isRecord(ep) && sb) {
				ep.sources = kitSources(sb.sources);
				writeJson(epPath, ep);
				written.push(`content/zoora-security/${o.slug}/episode.json`);
			}
		}
	}
	for (const w of written) log(`publish-brief: wrote ${w}`);
	return {exitCode: 0, written, problems: []};
};
