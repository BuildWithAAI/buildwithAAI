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
 * --staged trusts only reviewed inputs (D2): it refuses to run unless the gate's own code and data (GATE_INPUTS) equal
 * HEAD; --all warns. --staged runs only on the checkout its own code comes from (cli.ts). A staged storyboard.json or episode.json must have the sha256 its approval.public.json records.
 */
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {loadChannel} from './channel.ts';
import type {Exec} from './exec.ts';
import {minutes} from './exec.ts';
import {episodeForKit, kitSources, readStoryboard} from './kit-adapter.ts';
import {loadSplitter} from './narration.ts';
import {useStudioRoot, publicBriefChecked, publicFormOf, publicSlugOk, publicWeeklyBrief, readPublicBrief, subjectOk, validatePublicApproval, validatePublicBrief, WEEKLY_PUBLIC_SCHEMA} from './public-brief.ts';
import {isFullSchema} from './radar.ts';
import {TYPE_WORDS} from './radar.ts';
import type {BriefSource, DailyBrief} from './types.ts';
import {isRecord, sha256, writeJson} from './util.ts';
import {NOT_ON_ALLOWLIST, vocabularyProblem} from '../../news/lib/names.ts';
import {runGate} from '../../news/lib/run.ts';

export const PUBLIC_PATHS: Array<{re: RegExp; kind: 'radar' | 'brief' | 'approval' | 'storyboard' | 'episode'}> = [
	{re: /^content\/zoora-security\/radar\/(?:weekly\/)?\d{4}-\d{2}-\d{2}\.json$/, kind: 'radar'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/brief\.public\.json$/, kind: 'brief'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/approval\.public\.json$/, kind: 'approval'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/storyboard\.json$/, kind: 'storyboard'},
	{re: /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/episode\.json$/, kind: 'episode'},
];

/**
 * Every git command of this check (verify8 major): git is told not to trust what a repository's own config or the
 * environment can make it report. The environment loses every GIT_* variable (GIT_DIR / GIT_WORK_TREE could point git
 * at another repository whose HEAD holds an edit) and carries this configuration instead (GIT_CONFIG_COUNT, which wins
 * over every config file): core.fsmonitor=false (a hook named in .git/config could answer "nothing changed"),
 * core.untrackedCache=false, and core.trustctime=true with core.checkStat=default (a same-size edit with its mtime
 * restored still changes the ctime). Read-only commands only.
 */
export const SAFE_GIT_CONFIG: ReadonlyArray<readonly [string, string]> = [['core.fsmonitor', 'false'], ['core.untrackedCache', 'false'], ['core.trustctime', 'true'], ['core.checkStat', 'default']];
export const gitEnv = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => {
	const out: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(env).filter(([k]) => !/^GIT_/i.test(k)));
	out.GIT_CONFIG_COUNT = String(SAFE_GIT_CONFIG.length);
	SAFE_GIT_CONFIG.forEach(([k, v], i) => {
		out[`GIT_CONFIG_KEY_${i}`] = k;
		out[`GIT_CONFIG_VALUE_${i}`] = v;
	});
	return out;
};
export const safeGit = (exec: Exec, cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env) => exec({cmd: 'git', args, cwd, env: gitEnv(env), timeoutMs: minutes(1)});

export type CheckPublicResult = {exitCode: 0 | 1 | 2; checked: string[]; problems: string[]};

const readJsonFile = (p: string): unknown => {
	try {
		return JSON.parse(readFileSync(p, 'utf8')) as unknown;
	} catch {
		return undefined;
	}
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
	for (const k of Object.keys(episode)) if (!(k in want) && k !== 'youtubeVideoId') p.push(`episode.${k}: field not made by the kit adapter`);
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
	const pb = readJsonFile(join(dir, 'brief.public.json'));
	if (!isRecord(pb)) return [`${rel}: no readable brief.public.json in its folder (the folder name is checked against it)`];
	const p: string[] = [];
	if (pb.slug !== folder) p.push(`${rel}: the folder name is not the slug of its brief.public.json`);
	if (ownSlug !== undefined && ownSlug !== folder) p.push(`${rel}: its slug is not the folder name`);
	if (pb.schema === WEEKLY_PUBLIC_SCHEMA) {
		if (!/^\d{4}-\d{2}-\d{2}-weekly$/.test(folder)) p.push(`${rel}: a weekly folder is named <date>-weekly`);
		return p;
	}
	const inc = isRecord(pb.incident) ? pb.incident : {};
	// P2: a folder is named after a subject only when the brief's subject is an exact allowlist string
	const subject = inc.subjectBasis === 'allowlist' && subjectOk(inc.subject) ? (inc.subject as string) : null;
	const id = typeof inc.id === 'string' ? {id: inc.id, category: isRecord(inc.general) ? String(inc.general.category ?? '') : null} : undefined;
	if (!publicSlugOk(folder, subject, id)) p.push(`${rel}: the folder name is not a public folder slug (vetted subject, neutral type and hash, or weekly)`);
	return p;
};

/** The checks of one path (relative to root). */
const checkOne = async (root: string, rel: string, exec: Exec): Promise<string[]> => {
	const spec = PUBLIC_PATHS.find((x) => x.re.test(rel));
	if (!spec) return [`${rel}: not a path the automated path may commit (only public radar copies and an episode's storyboard.json, episode.json, brief.public.json, approval.public.json)`];
	const abs = join(root, rel);
	if (!existsSync(abs)) return []; // a deletion is fine
	const doc = readJsonFile(abs);
	if (doc === undefined) return [`${rel}: not valid JSON`];
	const dir = dirname(abs);
	switch (spec.kind) {
		case 'radar': {
			if (isRecord(doc) && isFullSchema(doc.schema)) return [`${rel}: a FULL radar file (it must live in .cache/radar/full)`];
			const date = basename(rel, '.json');
			// isolated mode (no PYTHON* variables, no user site, no script directory ahead of the standard library) and a
			// fresh bytecode cache, so no in-tree .pyc and no planted module is ever loaded (repair round 7)
			const pycache = mkdtempSync(join(tmpdir(), 'check-public-pyc-'));
			try {
				const r = exec({cmd: 'python3', args: ['-I', '-X', `pycache_prefix=${pycache}`, join('scripts', 'radar', 'radar.py'), 'publish', '--date', date, '--public-dir', dirname(rel), '--check'], cwd: root, env: process.env, timeoutMs: minutes(2)});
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
			const sbDoc = readJsonFile(sbPath);
			return [...folderProblems(dir, rel, isRecord(sbDoc) ? sbDoc.slug : null), ...(await validatePublicEpisode(doc, sbDoc, join(root, 'content', 'zoora-security', 'channel.json'))).map((x) => `${rel}: ${x}`)];
		}
	}
};

/**
 * The public check of a storyboard (the news gate in public mode against brief.public.json, and the folder's own
 * checks): what check-public runs before a commit, and what build runs in its gates step before the voice (repair
 * round 4), so a storyboard that names a subject off the allowlist is NOT READY before the owner ever sees it.
 */
export const publicStoryboardProblems = (root: string, abs: string, rel: string, doc: unknown = readJsonFile(abs)): string[] => {
	const dir = dirname(abs);
	if (doc === undefined) return [`${rel}: not valid JSON`];
	if (!existsSync(join(dir, 'brief.public.json'))) return [`${rel}: no brief.public.json next to it (the public gate needs it)`];
	const vocab = vocabularyProblem();
	if (vocab) return [`${rel}: ${vocab}`];
	const run = runGate({slug: basename(dir), studioRoot: root, storyboardPath: abs, briefPath: join(dir, 'brief.public.json'), contentRoot: dirname(dir), outDir: null, mode: 'public', generalGate: 'off'});
	return [...folderProblems(dir, rel, isRecord(doc) ? doc.slug : null), ...run.result.findings.filter((f) => f.severity === 'error').map((f) => `${rel}: news gate (public) ${f.code} at ${f.where.surface}`)];
};

/**
 * The paths to check: the staged ones, or (all) every file under content/zoora-security that git would commit.
 * --staged lists the WHOLE repository's staged paths (repair round 2: --relative hid a path staged outside the project,
 * which then went into the commit unchecked); a path outside the project is returned in `outside` and refused. Every
 * status but a deletion is listed (--diff-filter=d: type changes, unmerged and unknown entries are checked too).
 */
const listPaths = (root: string, mode: 'staged' | 'all', exec: Exec): {ok: true; paths: string[]; outside: string[]} | {ok: false; error: string} => {
	if (mode === 'all') {
		// tracked files only (repair round 4): untracked work in progress (a skeleton storyboard, an unapproved folder) is
		// not committed, so it is not checked here; it is checked by --staged once staged. Without git (a copy of the
		// tree), every file on disk is checked.
		const args = ['ls-files', '--cached', '--', join('content', 'zoora-security')];
		const r = safeGit(exec, root, args);
		if (r.status !== 0 || r.error) {
			const inside = safeGit(exec, root, ['rev-parse', '--is-inside-work-tree']);
			if (inside.status === 0 && !inside.error) return {ok: false, error: `git ${args[0]} failed (exit ${r.status ?? 'none'})`};
			return {ok: true, paths: diskFiles(root, join('content', 'zoora-security')), outside: []};
		}
		return {ok: true, paths: r.stdout.split('\n').map((x) => x.trim()).filter(Boolean), outside: []};
	}
	const pre = safeGit(exec, root, ['rev-parse', '--show-prefix']);
	if (pre.status !== 0 || pre.error) return {ok: false, error: `git rev-parse failed (exit ${pre.status ?? 'none'})`};
	const prefix = pre.stdout.trim();
	const top = safeGit(exec, root, ['rev-parse', '--show-toplevel']);
	if (top.status !== 0 || top.error || !top.stdout.trim()) return {ok: false, error: `git rev-parse failed (exit ${top.status ?? 'none'})`};
	const args = ['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d'];
	const r = safeGit(exec, top.stdout.trim(), args);
	if (r.status !== 0 || r.error) return {ok: false, error: `git ${args[0]} failed (exit ${r.status ?? 'none'})`};
	const all = r.stdout.split('\n').map((x) => x.trim()).filter(Boolean);
	return {ok: true, paths: all.filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length)), outside: all.filter((p) => !p.startsWith(prefix))};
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

/**
 * An episode's script (storyboard.json, episode.json) is committed only after the owner's APPROVE (repair round 5):
 * the folder's approval.public.json, valid (decision "approved"), must be staged with it or already committed and
 * unchanged on disk, and it must name the exact bytes staged (verify6 minor): the sha256 of a staged storyboard.json or
 * episode.json must equal the approval's storyboardSha256 or episodeSha256. A session that stages early, or edits the
 * script after the approval, is refused.
 */
const approvalProblems = (root: string, paths: string[], exec: Exec): string[] => {
	const out: string[] = [];
	const scripts = paths.filter((p) => /^content\/zoora-security\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/(?:storyboard|episode)\.json$/.test(p));
	const folders = new Set(scripts.map((p) => p.slice(0, p.lastIndexOf('/'))));
	for (const folder of folders) {
		const rel = `${folder}/approval.public.json`;
		const doc = readJsonFile(join(root, rel));
		const staged = paths.includes(rel);
		const run = (args: string[]) => safeGit(exec, root, args);
		const committed = () => {
			const t = run(['ls-files', '--error-unmatch', '--', rel]);
			if (t.status !== 0 || t.error) return false;
			const d = run(['diff', '--name-only', '--', rel]);
			return d.status === 0 && !d.error && !d.stdout.trim();
		};
		const valid = isRecord(doc) && validatePublicApproval(doc, readPublicBrief(join(root, folder))?.incident.subject ?? null).length === 0;
		if (!valid || !(staged || committed())) {
			out.push(`${folder}: its storyboard.json or episode.json is staged without the owner's approval: stage the folder's approval.public.json (decision "approved", with the approved files' hashes, written by the approve command) with it, and only after the owner's APPROVE`);
			continue;
		}
		for (const p of scripts.filter((x) => x.startsWith(`${folder}/`))) {
			const want = p.endsWith('/storyboard.json') ? doc.storyboardSha256 : doc.episodeSha256;
			const abs = join(root, p);
			if (existsSync(abs) && sha256(readFileSync(abs)) !== want)
				out.push(`${p}: not the file the owner approved (its sha256 differs from approval.public.json): rebuild, send the new packet and approve again; never edit a script after APPROVE`);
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
 * check-public --staged trusts only reviewed inputs, so these must equal HEAD: no tracked change, no untracked file, no
 * index flag that hides a change (assume-unchanged, skip-worktree), and no ignored file other than the generated
 * words.txt (whose bytes words.sha256 pins) and Python's __pycache__ (never read: the radar check runs with its own
 * fresh pycache prefix).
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

/** The ignored files under GATE_INPUTS that may exist: the generated, hash-pinned vocabulary and Python bytecode caches. */
const IGNORED_OK = (p: string): boolean => p === 'scripts/news/words.txt' || /(?:^|\/)__pycache__\/[^/]+\.pyc$/.test(p);

/**
 * The entries of GATE_INPUTS that are not the reviewed HEAD (read-only git commands), or why they could not be read:
 * a change or an untracked file (git status), an index entry flagged assume-unchanged or skip-worktree (git ls-files -v:
 * git status does not report those), and an ignored file outside IGNORED_OK (git ls-files --ignored: a file excluded
 * through .git/info/exclude is invisible to git status, and a module there could shadow one the check loads).
 */
export const gateInputChanges = (root: string, exec: Exec, env: NodeJS.ProcessEnv = process.env): {ok: true; changed: string[]} | {ok: false; error: string} => {
	const git = (args: string[]) => safeGit(exec, root, args, env);
	const lines = (out: string) => out.split('\n').map((x) => x.trimEnd()).filter(Boolean);
	const r = git(['status', '--porcelain', '--untracked-files=all', '--', ...GATE_INPUTS]);
	if (r.status !== 0 || r.error) return {ok: false, error: `git status failed (exit ${r.status ?? 'none'})`};
	const changed = lines(r.stdout);
	const flags = git(['ls-files', '-v', '--', ...GATE_INPUTS]);
	if (flags.status !== 0 || flags.error) return {ok: false, error: `git ls-files failed (exit ${flags.status ?? 'none'})`};
	// "H" is a plain tracked entry; "h"/"s" (assume-unchanged), "S" (skip-worktree), "M" (unmerged) and the rest are not
	for (const l of lines(flags.stdout)) if (!l.startsWith('H ')) changed.push(`!! ${l.slice(2)} (index flag ${l[0]})`);
	const ignored = git(['ls-files', '--others', '--ignored', '--exclude-standard', '--', ...GATE_INPUTS]);
	if (ignored.status !== 0 || ignored.error) return {ok: false, error: `git ls-files failed (exit ${ignored.status ?? 'none'})`};
	for (const l of lines(ignored.stdout)) if (!IGNORED_OK(l)) changed.push(`!! ${l} (ignored file)`);
	return {ok: true, changed};
};

/** The one-line message when the gate's inputs are not the reviewed ones (refusal for --staged, warning otherwise). */
export const gateInputsMessage = (c: {ok: true; changed: string[]} | {ok: false; error: string}): string | null => {
	const what = `the gate's own code and data (${GATE_INPUTS.slice(0, 3).join(', ')} and the ${GATE_INPUTS.length - 3} other files the gate imports or reads)`;
	if (!c.ok) return `${what} could not be compared with HEAD (${c.error})`;
	if (!c.changed.length) return null;
	return `${what} differ from HEAD: ${c.changed.length} changed or untracked file(s), e.g. ${c.changed.slice(0, 3).map((x) => x.slice(3)).join(', ')}. Only reviewed inputs are trusted; only the owner changes these files, in a reviewed commit`;
};

export const runCheckPublic = async (o: {root: string; mode: 'staged' | 'all'; exec: Exec; paths?: string[]; log?: (l: string) => void}): Promise<CheckPublicResult> => {
	const log = o.log ?? (() => {});
	useStudioRoot(o.root);
	let paths = o.paths;
	const problems: string[] = [];
	// D2: --staged (the automated path's gate) refuses to run on unreviewed gate code or data; --all (a developer's
	// check) warns and runs
	const inputs = gateInputsMessage(gateInputChanges(o.root, o.exec));
	if (inputs && o.mode === 'staged') {
		const msg = `REFUSED: ${inputs}. Nothing was checked: commit nothing and report this.`;
		log(`check-public: ${msg}`);
		return {exitCode: 1, checked: [], problems: [msg]};
	}
	if (inputs) log(`check-public: WARNING: ${inputs}. The results below come from those unreviewed inputs; check-public --staged would refuse to run.`);
	if (!paths) {
		const l = listPaths(o.root, o.mode, o.exec);
		if (!l.ok) {
			log(`check-public: ${l.error}`);
			return {exitCode: 2, checked: [], problems: [l.error]};
		}
		paths = l.paths;
		for (const x of l.outside) problems.push(`${x} (repository path): staged outside this project; the automated path commits only public files of content/zoora-security`);
	}
	if (o.mode === 'all') paths = paths.filter((p) => ALL_SCOPE.test(p) && !/radar\/README\.md$/.test(p));
	for (const p of paths) {
		// --staged checks files on disk: a staged path with unstaged changes would be checked in one form and committed in
		// another, so it is refused (git diff, read-only)
		if (o.mode === 'staged') {
			const d = safeGit(o.exec, o.root, ['diff', '--name-only', '--', p]);
			if (d.status !== 0 || d.error || d.stdout.trim()) {
				problems.push(`${p}: has unstaged changes (or git diff failed): the staged copy is not the one on disk; stage it again or restore it`);
				continue;
			}
		}
		// a radar .md under content/ is a readable full file: never committed
		if (/^content\/zoora-security\/radar\/.*\.md$/.test(p) && !/README\.md$/.test(p)) {
			problems.push(`${p}: a readable radar file (only the public JSON copy is committed)`);
			continue;
		}
		problems.push(...(await checkOne(o.root, p, o.exec)));
	}
	if (o.mode === 'staged') problems.push(...approvalProblems(o.root, paths, o.exec));
	for (const x of problems) log(`check-public: ${x}`);
	if (problems.length) {
		log(`check-public: FAIL (${problems.length} problem(s) in ${paths.length} file(s)). Unstage everything and commit nothing: this folder is not committed.`);
		// what the operator does next (repair round 3, P2): never edit a gate or a file to pass
		if (problems.some((x) => /news gate \(public\) R4\.|incident\.subject/.test(x)))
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
