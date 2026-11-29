/**
 * Runs the news claim gate for one slug: reads storyboard.json, brief.json, corrections.json and the allowlist,
 * applies the news rules, runs the general claim gate when it exists, and writes out/claims/news-<slug>.md and .json.
 */
import {join, relative} from 'node:path';
import {runGeneralGate, type GeneralGateMode} from './general-gate.ts';
import {readJson, writeAtomic, type JsonRead} from './io.ts';
import {renderMarkdown} from './report.ts';
import {GATE_VERSION, runRules, sortFindings, summarize, type RulesOutput} from './rules.ts';
import type {Finding, GateResult} from './types.ts';
import {SUBJECT_BASIS, subjectOk, useStudioRoot} from '../../daily/lib/public-brief.ts';
import {VOCABULARY_FIX, vocabularyProblem} from './names.ts';

export const SLUG_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,80}$/;
export const CHANNEL = 'zoora-security';

export type GateOptions = {
	slug: string;
	studioRoot: string;
	storyboardPath?: string;
	briefPath?: string;
	contentRoot?: string;
	correctionsPath?: string;
	allowlistPath?: string;
	/** null: do not write the report files */
	outDir?: string | null;
	generalGate?: GeneralGateMode;
	/** with a radar daily file as --brief: the incident id to read */
	incident?: string;
	/**
	 * public (spec "public copy" 6.4): the committed form only. The brief is brief.public.json; R4 (names, sources in
	 * public form) and R4b run with the allowlist plus the brief's canonical vetted subject; no claim rules, no general
	 * gate, no legacy exemption.
	 */
	mode?: 'full' | 'public';
	now?: string;
	env?: NodeJS.ProcessEnv;
};

export type GateRun = {result: GateResult; markdown: string; mdPath: string | null; jsonPath: string | null};

const rel = (root: string, p: string) => {
	const r = relative(root, p);
	return r.startsWith('..') ? p : r;
};

const isPublicBrief = (d: unknown): d is Record<string, unknown> =>
	!!d && typeof d === 'object' && /^zoora-security\/(?:daily|weekly)-brief-public@1$/.test(String((d as {schema?: unknown}).schema));

/**
 * A public brief (daily or weekly) as the gate's curated-brief input: its sources as their public form (url =
 * urlPublic, title = citeAs), its incident named only by the canonical vetted subject (else "subject withheld",
 * never allowlisted). No facts: public mode runs no claim rule.
 */
export const publicBriefAsBrief = (d: Record<string, unknown>): Record<string, unknown> => {
	const arr = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
	const inc = d.incident && typeof d.incident === 'object' ? (d.incident as Record<string, unknown>) : null;
	// P2 and D6: the subject is allowlisted for the gate only when it is an exact allowlist string with the structured-record
	// basis (validatePublicBrief's rule)
	const subject = inc && inc.subjectBasis === SUBJECT_BASIS && subjectOk(inc.subject) ? (inc.subject as string) : null;
	const incidents = inc
		? [{id: inc.id, name: subject ?? 'subject withheld', status: inc.status === 'developing' ? 'developing' : 'confirmed', date: inc.dateUtc, ...(subject ? {} : {nameKnown: false})}]
		: arr(d.rundown).map((r) => ({id: r.id, name: 'subject withheld', status: r.status === 'developing' ? 'developing' : 'confirmed', nameKnown: false}));
	return {
		schema: d.schema,
		slug: d.slug,
		generatedAt: d.generatedAt,
		status: d.status === 'developing' ? 'developing' : 'confirmed',
		incidents,
		sources: arr(d.sources).map((s) => ({id: s.id, url: s.urlPublic, title: s.citeAs, publisher: s.publisher, kind: s.kind ?? 'news', tier: s.tier, publishedAt: s.publishedAt ?? undefined, citeAs: s.citeAs, urlPublic: s.urlPublic})),
		facts: [],
		entities: [],
	};
};

export const runGate = (o: GateOptions): GateRun => {
	const root = o.studioRoot;
	// the studio root's own sources.json and allowlist (a test or scratch root) count, as in check-public
	useStudioRoot(root);
	const contentRoot = o.contentRoot ?? join(root, 'content', CHANNEL);
	const storyboardPath = o.storyboardPath ?? join(contentRoot, o.slug, 'storyboard.json');
	const publicMode = o.mode === 'public';
	const briefPath = o.briefPath ?? join(contentRoot, o.slug, publicMode ? 'brief.public.json' : 'brief.json');
	const correctionsPath = o.correctionsPath ?? join(contentRoot, 'corrections.json');
	const allowlistPath = o.allowlistPath ?? join(root, 'scripts', 'news', 'allowlist.json');
	const env = o.env ?? process.env;

	const pre: Finding[] = [];
	const inputErr = (surface: string, message: string, fix: string) => pre.push({rule: 'INPUT', code: 'INPUT.read', severity: 'error', where: {surface}, message, fix});
	const sb = readJson(storyboardPath);
	const br = readJson(briefPath);
	const co = readJson(correctionsPath);
	const al = readJson(allowlistPath);
	if (!sb.ok) inputErr('storyboard', `storyboard.json: ${sb.error}`, sb.missing ? `Write ${rel(root, storyboardPath)} first.` : 'Fix the JSON syntax.');
	if (!br.ok && !br.missing) inputErr('brief', `brief.json: ${br.error}`, 'Fix the JSON syntax (the radar writes this file).');
	if (!al.ok) inputErr('allowlist', `allowlist.json: ${al.error}`, 'Restore scripts/news/allowlist.json.');
	if (!co.ok && !co.missing) pre.push({rule: 'R8', code: 'R8.corrections-file', severity: 'error', where: {surface: 'corrections'}, message: `corrections.json: ${co.error}`, fix: 'Fix the JSON syntax.'});

	const data = (r: JsonRead) => (r.ok ? r.data : null);
	let rules: RulesOutput = {findings: [], claims: [], developing: {incidents: [], label: null, labelVia: null, spokenIn: null}, analysis: [], corrections: {applicable: [], pinnedComments: []}, citedSourceIds: []};
	if (publicMode && br.ok && !isPublicBrief(br.data)) inputErr('brief', `${rel(root, briefPath)} is not a public brief (brief.public.json).`, 'Public mode reads brief.public.json: run node scripts/daily/run.ts publish-brief <slug>.');
	const briefData = br.ok ? (publicMode ? (isPublicBrief(br.data) ? publicBriefAsBrief(br.data) : {}) : br.data) : br.missing ? null : {};
	// D4: the public vocabulary is generated and pinned; without it the public gate runs no rule and fails closed
	const vocab = publicMode ? vocabularyProblem() : null;
	if (vocab) pre.push({rule: 'INPUT', code: 'INPUT.vocabulary', severity: 'error', where: {surface: 'vocabulary'}, message: vocab, fix: VOCABULARY_FIX});
	if (sb.ok && !vocab) rules = runRules({storyboard: sb.data, brief: briefData, corrections: data(co), allowlist: al.ok ? al.data : {}, slug: o.slug, incidentId: o.incident, mode: publicMode ? 'public' : 'full'});
	// a brief that exists but does not parse is reported once (above), not again as "missing"
	const findings = [...pre, ...rules.findings.filter((f) => !(f.code === 'INPUT.brief-missing' && !br.ok && !br.missing))];

	const generalGate = runGeneralGate(root, {channel: CHANNEL, slug: o.slug, storyboard: storyboardPath, brief: briefPath, root, outDir: o.outDir === undefined ? join(root, 'out', 'claims') : o.outDir}, publicMode ? 'off' : (o.generalGate ?? 'auto'), env);
	if (generalGate.status === 'failed' || generalGate.status === 'error')
		findings.push({rule: 'GEN', code: `GEN.${generalGate.status}`, severity: 'error', where: {surface: 'general-gate'}, message: `The general claim gate ${generalGate.status === 'failed' ? 'failed' : 'could not run'}: ${generalGate.note}`, fix: 'Fix what its report lists (its output is at the end of this report), or see README "General claim gate".'});
	else if ((generalGate.status === 'not-found' || generalGate.status === 'skipped') && !publicMode)
		findings.push({rule: 'GEN', code: `GEN.${generalGate.status}`, severity: 'warning', where: {surface: 'general-gate'}, message: generalGate.note, fix: 'Nothing to fix here; the news rules ran in full. Run the general gate when scripts/claims lands.'});

	const sorted = sortFindings(findings);
	const errors = sorted.filter((f) => f.severity === 'error').length;
	const result: GateResult = {
		version: 1,
		gate: 'news-claim-gate',
		gateVersion: GATE_VERSION,
		channel: CHANNEL,
		slug: o.slug,
		checkedAt: o.now ?? new Date().toISOString(),
		verdict: errors ? 'fail' : 'pass',
		inputs: {
			storyboard: {path: rel(root, storyboardPath), sha256: sb.sha256},
			brief: {path: rel(root, briefPath), sha256: br.sha256},
			corrections: {path: rel(root, correctionsPath), sha256: co.sha256},
			allowlist: {path: rel(root, allowlistPath), sha256: al.sha256},
		},
		counts: {
			errors,
			warnings: sorted.filter((f) => f.severity === 'warning').length,
			infos: sorted.filter((f) => f.severity === 'info').length,
			claims: rules.claims.length,
			claimsOk: rules.claims.filter((c) => c.ok).length,
		},
		rules: summarize(sorted),
		findings: sorted,
		claims: rules.claims,
		developing: rules.developing,
		analysis: rules.analysis,
		corrections: rules.corrections,
		generalGate,
	};
	const markdown = renderMarkdown(result);
	let mdPath: string | null = null;
	let jsonPath: string | null = null;
	const outDir = o.outDir === undefined ? join(root, 'out', 'claims') : o.outDir;
	if (outDir !== null) {
		mdPath = join(outDir, `news-${o.slug}.md`);
		jsonPath = join(outDir, `news-${o.slug}.json`);
		writeAtomic(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
		writeAtomic(mdPath, markdown);
	}
	return {result, markdown, mdPath, jsonPath};
};
