/**
 * Decision D10: every public file is parsed STRICTLY wherever it is checked. JSON.parse keeps only the LAST value of a
 * repeated key, so before D10 a staged radar copy could hide a whole full file under an earlier "top", and a storyboard
 * could hide narration under an earlier "narration", while every check validated the last value (verify12). Here each
 * of the four episode files and the radar copy is staged with a repeated key (top level, nested, written with a
 * unicode escape, both values valid), text after the document, a byte-order mark, NaN or Infinity, invalid UTF-8 and a
 * lone surrogate: check-public --staged refuses each in one line that names the file and the rule (for a key: the key
 * and its path) and never prints the hidden value.
 * Also verify12's minor: an approval staged together with a deletion of its script is refused; and verify13's findings:
 * episode.json keys named after Object.prototype members, the strict secondary reads (the folder's brief, the storyboard
 * next to an episode, the local approval.json) and no misleading second line next to a D10 refusal.
 * Every name here is made up (Tamsel Orvik, Brannoch).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runCheckPublic} from '../lib/check-public.ts';
import {realExec} from '../lib/exec.ts';
import {readPublicBrief} from '../lib/public-brief.ts';
import {readRadarFile} from '../lib/radar.ts';
import {readJson} from '../lib/util.ts';
import {NOT_ON_ALLOWLIST} from '../../news/lib/names.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const FOLDER = `content/zoora-security/${SLUG}`;
const RADAR = 'content/zoora-security/radar/2026-11-28.json';
const ID = {GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 't@example.com'};
const HIDDEN = 'Tamsel Orvik of Brannoch lost his savings to this hack.';
/** A made-up stand-in for a FULL radar file (headlines and excerpts), hidden under an earlier "top". */
const HIDDEN_FULL = {schema: 'zoora-security/radar@1', top: [{title: 'Tamsel Orvik drained the bridge', excerpt: 'Brannoch article text', url: 'https://example.com/x'}]};
const leaks = (lines: string[]) => lines.some((l) => /Tamsel|Orvik|Brannoch|example\.com/.test(l));

const git = (cwd: string, ...args: string[]) => {
	const r = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], {cwd, encoding: 'utf8', env: {...process.env, ...ID}});
	assert.equal(r.status, 0, r.stderr);
	return r.stdout;
};
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

/** A repository with the gate inputs the check reads and the committed binance folder; nothing staged. */
const repo = () => {
	const top = mkdtempSync(join(tmpdir(), 'check-public-d10-'));
	const root = join(top, 'projects', 'video-studio');
	for (const f of ['scripts/news/allowlist.json', 'scripts/radar/sources.json', 'content/zoora-security/channel.json', 'src/episode/markup.ts', 'src/episode/types.ts']) {
		mkdirSync(join(root, f, '..'), {recursive: true});
		cpSync(join(STUDIO, f), join(root, f));
	}
	mkdirSync(join(root, FOLDER), {recursive: true});
	for (const f of ['brief.public.json', 'storyboard.json', 'episode.json']) cpSync(join(STUDIO, FOLDER, f), join(root, FOLDER, f));
	writeFileSync(join(root, '.gitignore'), 'scripts/news/words.txt\n__pycache__/\ncontent/zoora-security/*/approval.json\n');
	git(top, 'init', '-q');
	git(top, 'add', '-A');
	git(top, 'commit', '-q', '-m', 'base');
	const check = async () => {
		const logs: string[] = [];
		const r = await runCheckPublic({root, mode: 'staged', exec: realExec, log: (l) => logs.push(l)});
		return {...r, logs};
	};
	/** Write bytes at a path, stage them, run the check, and put the index and the tree back as committed. */
	const stage = async (rel: string, bytes: Buffer) => {
		mkdirSync(join(root, rel, '..'), {recursive: true});
		writeFileSync(join(root, rel), bytes);
		git(root, 'add', rel);
		try {
			return await check();
		} finally {
			git(top, 'reset', '-q', '--hard');
			git(top, 'clean', '-qfd');
		}
	};
	return {top, root, check, stage, cleanup: () => rmSync(top, {recursive: true, force: true})};
};

type Path = Array<string | number>;
const pathText = (p: Path) => `$${p.map((x) => (typeof x === 'number' ? `[${x}]` : `.${x}`)).join('')}`;
/** JSON text of doc with an extra pair put FIRST in the object at `at` (raw key and value text), or the value at `swap` replaced by raw text. */
const emit = (doc: unknown, o: {at?: Path; keyText?: string; valueText?: string; swap?: Path; raw?: string}): string => {
	const same = (a: Path | undefined, b: Path) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);
	const go = (v: unknown, path: Path): string => {
		if (same(o.swap, path)) return o.raw as string;
		if (Array.isArray(v)) return `[${v.map((x, i) => go(x, [...path, i])).join(', ')}]`;
		if (v && typeof v === 'object') {
			const parts = Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${go(x, [...path, k])}`);
			if (same(o.at, path)) parts.unshift(`${o.keyText}: ${o.valueText}`);
			return `{${parts.join(', ')}}`;
		}
		return JSON.stringify(v);
	};
	return `${go(doc, [])}\n`;
};
/** The path of the first object below the top level (depth first) that has a key. */
const firstNested = (doc: unknown): Path => {
	const walk = (v: unknown, path: Path): Path | null => {
		if (path.length && v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) return path;
		if (Array.isArray(v)) for (const [i, x] of v.entries()) { const r = walk(x, [...path, i]); if (r) return r; }
		else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { const r = walk(x, [...path, k]); if (r) return r; }
		return null;
	};
	const p = walk(doc, []);
	assert.ok(p, 'the document has a nested object');
	return p;
};
const getAt = (doc: unknown, p: Path): unknown => p.reduce<unknown>((v, k) => (v as Record<string | number, unknown>)[k], doc);
/** "top" for "top": the key written with a unicode escape (decoded, it is the same key). */
const escapedKey = (k: string) => `"\\u${k.charCodeAt(0).toString(16).padStart(4, '0')}${k.slice(1)}"`;

const approvalDoc = () => ({
	schema: 'zoora-security/approval-public@1',
	slug: SLUG,
	decision: 'approved',
	approvedAt: '2026-11-24T12:00:00Z',
	versionHash: 'a'.repeat(64),
	storyboardSha256: sha(readFileSync(join(STUDIO, FOLDER, 'storyboard.json'))),
	episodeSha256: sha(readFileSync(join(STUDIO, FOLDER, 'episode.json'))),
	developing: false,
	postApproval: [{id: 'threat-brief', mode: 'dry-run', status: 'drafted'}],
});
/** An approval that passes validatePublicApproval (approvalDoc keeps a nested object for the strict-rule variants). */
const validApproval = () => ({...approvalDoc(), postApproval: []});

/** The five public kinds: the committed document, the path it is staged at, and the top-level key repeated. */
const KINDS: Array<{kind: string; rel: string; doc: () => Record<string, unknown>; topKey: string; hidden: unknown}> = [
	{kind: 'radar copy', rel: RADAR, doc: () => JSON.parse(readFileSync(join(STUDIO, RADAR), 'utf8')), topKey: 'top', hidden: HIDDEN_FULL},
	{kind: 'storyboard.json', rel: `${FOLDER}/storyboard.json`, doc: () => JSON.parse(readFileSync(join(STUDIO, FOLDER, 'storyboard.json'), 'utf8')), topKey: 'title', hidden: HIDDEN},
	{kind: 'episode.json', rel: `${FOLDER}/episode.json`, doc: () => JSON.parse(readFileSync(join(STUDIO, FOLDER, 'episode.json'), 'utf8')), topKey: 'title', hidden: HIDDEN},
	{kind: 'brief.public.json', rel: `${FOLDER}/brief.public.json`, doc: () => JSON.parse(readFileSync(join(STUDIO, FOLDER, 'brief.public.json'), 'utf8')), topKey: 'slug', hidden: HIDDEN},
	{kind: 'approval.public.json', rel: `${FOLDER}/approval.public.json`, doc: approvalDoc, topKey: 'slug', hidden: HIDDEN},
];

/** Each variant: the staged bytes, and the rule the one-line refusal must name. */
const variants = (doc: Record<string, unknown>, topKey: string, hidden: unknown): Array<[string, Buffer, string]> => {
	const nested = firstNested(doc);
	const nk = Object.keys(getAt(doc, nested) as object)[0];
	const nv = [...nested, nk];
	const text = (s: string) => Buffer.from(s, 'utf8');
	const plain = JSON.stringify(doc, null, 2);
	const [before, after] = emit(doc, {swap: nv, raw: '"@@"'}).split('"@@"');
	return [
		['a repeated top-level key, the earlier value hidden', text(emit(doc, {at: [], keyText: JSON.stringify(topKey), valueText: JSON.stringify(hidden)})), `repeated key "${topKey}" at $.${topKey}`],
		['a repeated nested key, the earlier value hidden', text(emit(doc, {at: nested, keyText: JSON.stringify(nk), valueText: JSON.stringify(HIDDEN)})), `repeated key "${nk}" at ${pathText(nv)}`],
		['a repeated key written with a unicode escape', text(emit(doc, {at: [], keyText: escapedKey(topKey), valueText: JSON.stringify(hidden)})), `repeated key "${topKey}" at $.${topKey}`],
		['a repeated key whose two values are both valid', text(emit(doc, {at: [], keyText: JSON.stringify(topKey), valueText: JSON.stringify(doc[topKey])})), `repeated key "${topKey}" at $.${topKey}`],
		['text after the document', text(`${plain}\n${JSON.stringify({note: HIDDEN})}\n`), 'text after the JSON document'],
		['a byte-order mark', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), text(`${plain}\n`)]), 'a byte-order mark at the start'],
		['NaN', text(emit(doc, {swap: nv, raw: 'NaN'})), `NaN, Infinity or -Infinity at ${pathText(nv)}`],
		['Infinity', text(emit(doc, {swap: nv, raw: 'Infinity'})), `NaN, Infinity or -Infinity at ${pathText(nv)}`],
		['-Infinity', text(emit(doc, {swap: nv, raw: '-Infinity'})), `NaN, Infinity or -Infinity at ${pathText(nv)}`],
		['invalid UTF-8', Buffer.concat([text(before), Buffer.from([0x22, 0x54, 0xff, 0x22]), text(after)]), 'UTF-8'],
		['a lone surrogate', text(emit(doc, {swap: nv, raw: '"Tamsel \\ud800"'})), `a lone surrogate at ${pathText(nv)}`],
	];
};

describe('D10: check-public --staged parses every public file strictly', () => {
	for (const k of KINDS)
		it(`${k.kind}: every strict rule refuses the staged blob in one line, never printing the hidden value`, async () => {
			const t = repo();
			try {
				// the clean document parses and is not refused for its JSON
				const clean = await t.stage(k.rel, Buffer.from(`${JSON.stringify(k.doc(), null, 2)}\n`));
				assert.ok(!clean.problems.some((p) => /not strict JSON|UTF-8/.test(p)), clean.problems.join('\n'));
				for (const [name, bytes, rule] of variants(k.doc(), k.topKey, k.hidden)) {
					const r = await t.stage(k.rel, bytes);
					assert.equal(r.exitCode, 1, `${name}: ${r.logs.join('\n')}`);
					const line = r.problems.find((p) => p.startsWith(`${k.rel}: `) && p.includes(rule));
					assert.ok(line, `${name}: no refusal naming "${rule}":\n${r.problems.join('\n')}`);
					assert.ok(!line.includes('\n'), `${name}: one line`);
					if (rule !== 'UTF-8') assert.ok(line.startsWith(`${k.rel}: not strict JSON (D10): `), line);
					assert.ok(!leaks([...r.problems, ...r.logs]), `${name}: the hidden value is printed:\n${r.logs.join('\n')}`);
				}
			} finally {
				t.cleanup();
			}
		});

	it('the round-12 reproductions: a radar copy hiding a full file under an earlier "top", a storyboard hiding narration under an earlier "narration"', async () => {
		const t = repo();
		try {
			const radar = JSON.parse(readFileSync(join(STUDIO, RADAR), 'utf8')) as Record<string, unknown>;
			const r1 = await t.stage(RADAR, Buffer.from(emit(radar, {at: [], keyText: '"top"', valueText: JSON.stringify(HIDDEN_FULL)})));
			assert.ok(r1.problems.includes(`${RADAR}: not strict JSON (D10): repeated key "top" at $.top (a parser keeps only the last value)`), r1.problems.join('\n'));
			const sb = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'storyboard.json'), 'utf8')) as Record<string, unknown>;
			const r2 = await t.stage(`${FOLDER}/storyboard.json`, Buffer.from(emit(sb, {at: ['scenes', 0], keyText: '"narration"', valueText: JSON.stringify(HIDDEN)})));
			assert.ok(r2.problems.includes(`${FOLDER}/storyboard.json: not strict JSON (D10): repeated key "narration" at $.scenes[0].narration (a parser keeps only the last value)`), r2.problems.join('\n'));
			assert.ok(!leaks([...r1.logs, ...r2.logs]));
		} finally {
			t.cleanup();
		}
	});
});

describe("D10: the daily's and weekly's readers (prepare, build, approve, weekly) read strictly", () => {
	it('util.readJson, readPublicBrief and readRadarFile refuse a repeated key and name it, never the value', () => {
		const dir = mkdtempSync(join(tmpdir(), 'd10-readers-'));
		try {
			const brief = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'brief.public.json'), 'utf8')) as Record<string, unknown>;
			writeFileSync(join(dir, 'brief.public.json'), `${JSON.stringify(brief, null, 2)}\n`);
			assert.ok(readPublicBrief(dir), 'the committed brief reads');
			assert.ok(readJson(join(dir, 'brief.public.json')).ok);
			writeFileSync(join(dir, 'brief.public.json'), emit(brief, {at: [], keyText: '"slug"', valueText: JSON.stringify(HIDDEN)}));
			assert.equal(readPublicBrief(dir), null);
			const r = readJson(join(dir, 'brief.public.json'));
			assert.ok(!r.ok && r.error.includes('repeated key "slug" at $.slug') && !leaks([r.error]), JSON.stringify(r));
			const radar = JSON.parse(readFileSync(join(STUDIO, RADAR), 'utf8')) as Record<string, unknown>;
			writeFileSync(join(dir, '2026-11-28.json'), emit(radar, {at: [], keyText: '"top"', valueText: JSON.stringify(HIDDEN_FULL)}));
			const rr = readRadarFile(join(dir, '2026-11-28.json'), '2026-11-28', 'live', {allowPublic: true});
			assert.ok(!rr.ok && rr.error.includes('repeated key "top" at $.top') && !leaks([rr.error]), JSON.stringify(rr));
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});

describe('verify12 minor: an approval staged with a deletion of its approved script is refused', () => {
	for (const [how, file] of [['git rm', 'storyboard.json'], ['git rm --cached', 'storyboard.json'], ['git rm', 'episode.json']] as const)
		it(`${how} ${file} staged with approval.public.json: refused "without its approved script"`, async () => {
			const t = repo();
			try {
				// the approval names the committed bytes of both scripts (so it would pass on its own)
				writeFileSync(join(t.root, FOLDER, 'approval.public.json'), `${JSON.stringify(approvalDoc(), null, 2)}\n`);
				git(t.root, 'add', `${FOLDER}/approval.public.json`);
				const alone = await t.check();
				assert.ok(!alone.problems.some((p) => /approved script|not the file the owner approved/.test(p)), alone.problems.join('\n'));
				git(t.root, 'rm', '-q', ...(how === 'git rm' ? [] : ['--cached']), `${FOLDER}/${file}`);
				const r = await t.check();
				assert.equal(r.exitCode, 1, r.logs.join('\n'));
				assert.ok(r.problems.includes(`${FOLDER}/approval.public.json: staged without its approved script (${file} is missing from the commit): approve again, and never delete an approved script`), r.problems.join('\n'));
			} finally {
				t.cleanup();
			}
		});
});

describe('verify13: episode.json keys named after Object.prototype members are refused', () => {
	it('a staged episode.json with a top-level "__proto__", "constructor" and "toString" holding a name: "field not made by the kit adapter"', async () => {
		const t = repo();
		try {
			const text = readFileSync(join(STUDIO, FOLDER, 'episode.json'), 'utf8');
			const extra = `"__proto__": ${JSON.stringify({summary: HIDDEN})}, "constructor": ${JSON.stringify(HIDDEN)}, "toString": ${JSON.stringify(HIDDEN)}, `;
			const r = await t.stage(`${FOLDER}/episode.json`, Buffer.from(text.replace('{', `{${extra}`)));
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			for (const k of ['__proto__', 'constructor', 'toString'])
				assert.ok(r.problems.includes(`${FOLDER}/episode.json: episode.${k}: field not made by the kit adapter`), `${k}:\n${r.problems.join('\n')}`);
			assert.ok(!leaks([...r.problems, ...r.logs]), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe("verify13: check-public's secondary reads are strict too", () => {
	it('only episode.json staged: a committed brief.public.json and storyboard.json with a repeated key are refused, naming the rule', async () => {
		const t = repo();
		try {
			const brief = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'brief.public.json'), 'utf8')) as Record<string, unknown>;
			const sb = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'storyboard.json'), 'utf8')) as Record<string, unknown>;
			const ep = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'episode.json'), 'utf8')) as unknown;
			const rel = `${FOLDER}/episode.json`;
			const commit = (f: string, text: string) => {
				writeFileSync(join(t.root, FOLDER, f), text);
				git(t.top, 'add', '-A');
				git(t.top, 'commit', '-q', '-m', `repeated key in ${f}`);
			};
			// the folder's brief (folderProblems), with the storyboard clean
			commit('brief.public.json', emit(brief, {at: [], keyText: '"slug"', valueText: JSON.stringify(HIDDEN)}));
			const r1 = await t.stage(rel, Buffer.from(JSON.stringify(ep)));
			assert.equal(r1.exitCode, 1, r1.logs.join('\n'));
			assert.ok(r1.problems.includes(`${rel}: brief.public.json in its folder: not strict JSON (D10): repeated key "slug" at $.slug (a parser keeps only the last value)`), r1.problems.join('\n'));
			// the storyboard next to the episode, with the brief clean again
			commit('brief.public.json', `${JSON.stringify(brief, null, 2)}\n`);
			commit('storyboard.json', emit(sb, {at: ['scenes', 0], keyText: '"narration"', valueText: JSON.stringify(HIDDEN)}));
			const r = await t.stage(rel, Buffer.from(JSON.stringify(ep)));
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			assert.ok(r.problems.includes(`${rel}: storyboard.json next to it: not strict JSON (D10): repeated key "narration" at $.scenes[0].narration (a parser keeps only the last value)`), r.problems.join('\n'));
			assert.ok(!leaks([...r1.problems, ...r1.logs]), r1.logs.join('\n'));
			assert.ok(!leaks([...r.problems, ...r.logs]), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('the local approval.json next to a staged approval is read strictly', async () => {
		const t = repo();
		try {
			const a = validApproval();
			writeFileSync(join(t.root, FOLDER, 'approval.public.json'), `${JSON.stringify(a, null, 2)}\n`);
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			const local = {versionHash: a.versionHash, publicFiles: {storyboardSha256: a.storyboardSha256, episodeSha256: a.episodeSha256}};
			writeFileSync(join(t.root, FOLDER, 'approval.json'), `${JSON.stringify(local, null, 2)}\n`);
			const good = await t.check();
			assert.ok(!good.problems.some((p) => /approval\.json/.test(p)), good.problems.join('\n'));
			writeFileSync(join(t.root, FOLDER, 'approval.json'), emit(local, {at: [], keyText: '"versionHash"', valueText: JSON.stringify(HIDDEN)}));
			const r = await t.check();
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			assert.ok(r.problems.includes(`${FOLDER}/approval.public.json: the local approval.json next to it: not strict JSON (D10): repeated key "versionHash" at $.versionHash (a parser keeps only the last value)`), r.problems.join('\n'));
			assert.ok(!leaks([...r.problems, ...r.logs]), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});

describe('verify13: no misleading second line next to a D10 refusal', () => {
	it('a staged storyboard.json that is not UTF-8 is not also reported as "missing from the commit"', async () => {
		const t = repo();
		try {
			writeFileSync(join(t.root, FOLDER, 'approval.public.json'), `${JSON.stringify(validApproval(), null, 2)}\n`);
			git(t.root, 'add', `${FOLDER}/approval.public.json`);
			const sb = readFileSync(join(STUDIO, FOLDER, 'storyboard.json'));
			const r = await t.stage(`${FOLDER}/storyboard.json`, Buffer.concat([sb.subarray(0, sb.indexOf(0x22, 2) + 1), Buffer.from([0xff]), sb.subarray(sb.indexOf(0x22, 2) + 1)]));
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			assert.ok(r.problems.includes(`${FOLDER}/storyboard.json: its staged content could not be read exactly (git cat-file failed, or it is not UTF-8 text)`), r.problems.join('\n'));
			assert.ok(!r.problems.some((p) => /missing from the commit/.test(p)), r.problems.join('\n'));
		} finally {
			t.cleanup();
		}
	});

	it('a repeated incident.subject in brief.public.json prints the D10 line without the allowlist advice', async () => {
		const t = repo();
		try {
			const brief = JSON.parse(readFileSync(join(STUDIO, FOLDER, 'brief.public.json'), 'utf8')) as Record<string, unknown>;
			const r = await t.stage(`${FOLDER}/brief.public.json`, Buffer.from(emit(brief, {at: ['incident'], keyText: '"subject"', valueText: JSON.stringify(HIDDEN)})));
			assert.equal(r.exitCode, 1, r.logs.join('\n'));
			assert.ok(r.problems.some((p) => p.includes('repeated key "subject" at $.incident.subject')), r.problems.join('\n'));
			assert.ok(!r.logs.some((l) => l.includes(NOT_ON_ALLOWLIST)), r.logs.join('\n'));
		} finally {
			t.cleanup();
		}
	});
});
