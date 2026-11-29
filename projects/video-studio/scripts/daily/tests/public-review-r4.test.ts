/**
 * Repair round 4 of the public copy (verify4), the daily side.
 *  - major: a withheld subject is never proposed to the writer (tracker-30d detail, WRITER names line).
 *  - major: `radar.py publish` marks the full file it re-projects, so aboutAPerson sees every row the public copy omits.
 *  - minor: check-public --all checks tracked files only; subjectOk and the id test split names as the radar does and
 *    never publish an alias as itself.
 * Every name here is made up (FixtureSwap, Quorrin Vexley, Zentrix, Brindlemoor, Kelvane ...).
 */
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {indexSources, mustNotSayFor} from '../lib/brief.ts';
import {runCheckPublic} from '../lib/check-public.ts';
import {correctionCandidates} from '../lib/corrections.ts';
import type {ExecRequest} from '../lib/exec.ts';
import {loadTrackerRows} from '../lib/history.ts';
import {trackerComparison} from '../lib/opportunities.ts';
import {allowlistIdOk, joinParts, subjectOk} from '../lib/public-brief.ts';
import {readRadarFile, subjectKnown} from '../lib/radar.ts';
import {aboutAPerson} from '../lib/select.ts';
import type {RadarIncident} from '../lib/types.ts';
import {DATE, defillamaCache, fixtureBridge, fixtureSwap, incident, radarFile, tempRoot, writeJsonFile} from './helpers.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');

describe('a withheld subject is never proposed to the writer (verify4 major)', () => {
	const withheld = (): RadarIncident => ({...fixtureSwap(), subjectVetted: false, subjectCanonical: null, subjectBasis: null} as unknown as RadarIncident);
	it('the tracker-30d detail says "this incident", never the protocol or the record name', () => {
		const t = tempRoot();
		try {
			writeJsonFile(join(t.root, 'c.json'), defillamaCache());
			const rows = loadTrackerRows(join(t.root, 'c.json'), '2026-09-26', DATE);
			const named = trackerComparison(fixtureSwap(), rows, {from: '2026-10-26', to: DATE}).opp.detail ?? '';
			const hidden = trackerComparison(withheld(), rows, {from: '2026-10-26', to: DATE}).opp.detail ?? '';
			assert.match(named, /FixtureSwap's/, 'a vetted subject is named (the test is not vacuous)');
			assert.ok(hidden.length > 0);
			assert.doesNotMatch(hidden, /FixtureSwap/);
			assert.match(hidden, /this incident's \$4,200,000 loss/);
		} finally {
			t.cleanup();
		}
	});
	it('the names line says the subject is withheld and only allowlisted organisations are named', () => {
		const line = (inc: RadarIncident) => mustNotSayFor(inc, indexSources(inc), false).find((m) => m.rule === 'names')?.text ?? '';
		assert.match(line(withheld()), /subject is WITHHELD/);
		assert.match(line(withheld()), /this key compromise/);
		assert.doesNotMatch(line(fixtureSwap()), /WITHHELD/);
		for (const inc of [withheld(), fixtureSwap()]) {
			assert.match(line(inc), /exact entry of scripts\/news\/allowlist\.json/);
			assert.doesNotMatch(line(inc), /Organisations, protocols and agencies are fine/);
		}
	});
});

describe('a re-projected legacy full file marks every row the public copy omits (verify4 major)', () => {
	it('radar.py publish writes publicOmit; readRadarFile + aboutAPerson then flag exactly the omitted rows', () => {
		const dir = mkdtempSync(join(tmpdir(), 'r4-legacy-'));
		try {
			const full = join(dir, 'full');
			const pub = join(dir, 'public');
			mkdirSync(full, {recursive: true});
			// a person's loss recorded under a tracker: its own text carries the redaction mark, and no publicOmit yet
			const person = incident({id: '2026-11-23-w20261124-7', protocol: 'Unknown subject', subjectVetted: false, subjectCanonical: null, subjectBasis: null, sources: [{id: 'slowmist-hacked', url: 'https://hacked.slowmist.io/', title: 'SlowMist Hacked: Kelvane (2026-11-23)', excerpt: 'Kelvane user [named person] lost funds.', publishedUtc: null, tier: 'A', publisher: 'SlowMist', kind: 'structured', eventDate: '2026-11-23'}]} as never);
			const doc = radarFile([fixtureBridge(), person]);
			assert.ok(!aboutAPerson({...person, sources: person.sources.map((s) => ({...s, excerpt: 'Kelvane lost funds.'}))}), 'without the mark the row is not flagged');
			writeFileSync(join(full, `${DATE}.json`), JSON.stringify(doc));
			const r = spawnSync('python3', [join('scripts', 'radar', 'radar.py'), 'publish', '--date', DATE, '--full-dir', full, '--public-dir', pub], {cwd: STUDIO, encoding: 'utf8'});
			assert.equal(r.status, 0, r.stderr);
			const after = JSON.parse(readFileSync(join(full, `${DATE}.json`), 'utf8'));
			const marks = [...after.top, ...after.alsoSeen].map((x: {id: string; publicOmit?: string}) => [x.id, x.publicOmit ?? null]);
			assert.deepEqual(marks, [[fixtureBridge().id, null], [person.id, 'personRecord']]);
			const publicIds = new Set(JSON.parse(readFileSync(join(pub, `${DATE}.json`), 'utf8')).top.map((x: {id: string}) => x.id));
			const read = readRadarFile(join(full, `${DATE}.json`), DATE, 'live');
			assert.ok(read.ok);
			if (!read.ok) return;
			for (const inc of [...read.file.top, ...read.file.alsoSeen]) {
				const omitted = ![...publicIds].some((id) => typeof id === 'string' && (id === inc.id || (inc.id === fixtureBridge().id && /-w\d{8}-\d+$/.test(id))));
				if (inc.id === person.id) assert.ok(omitted && aboutAPerson(inc), inc.id);
				else assert.ok(!aboutAPerson(inc), inc.id);
			}
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	});
});

describe('check-public --all checks tracked files only (verify4 minor)', () => {
	it('lists with git ls-files --cached (no untracked work), and the disk without git', async () => {
		const seen: string[][] = [];
		const exec = (req: ExecRequest) => {
			seen.push([req.cmd, ...req.args]);
			if (req.args[0] === 'ls-files') return {status: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false};
			return {status: 0, stdout: '', stderr: '', durationMs: 0, timedOut: false};
		};
		const r = await runCheckPublic({root: STUDIO, mode: 'all', exec: exec as never});
		assert.equal(r.exitCode, 0);
		const ls = seen.find((a) => a[2] === 'ls-files' && a.includes('content/zoora-security'));
		assert.ok(ls && ls.includes('--cached') && !ls.includes('--others'), JSON.stringify(ls));
		// without git: every file on disk under content/zoora-security (a skeleton there is checked, and fails)
		const t = tempRoot();
		try {
			const dir = join(t.root, 'content', 'zoora-security', '2026-11-29-key-compromise-abc123');
			writeJsonFile(join(dir, 'storyboard.json'), {slug: '2026-11-29-key-compromise-abc123'});
			const nogit = (req: ExecRequest) => ({status: 128, stdout: '', stderr: 'not a git repository', durationMs: 0, timedOut: false, ...(req.cmd === 'git' ? {} : {})});
			const r2 = await runCheckPublic({root: t.root, mode: 'all', exec: nogit as never});
			assert.ok(r2.checked.includes('content/zoora-security/2026-11-29-key-compromise-abc123/storyboard.json'), r2.checked.join(', '));
			assert.equal(r2.exitCode, 1);
		} finally {
			t.cleanup();
		}
	});
});

describe('subjects and ids split as the radar splits them (verify4 minor, parity)', () => {
	const allow = new Set(['Zentrix', 'Brindlemoor', 'Kelvane']);
	it('"A and B and C" is refused; "A, B and C" and "A and B" pass', () => {
		assert.deepEqual(joinParts('Zentrix, Brindlemoor and Kelvane'), ['Zentrix', 'Brindlemoor', 'Kelvane']);
		assert.ok(subjectOk('Zentrix, Brindlemoor and Kelvane', allow));
		assert.ok(subjectOk('Zentrix and Brindlemoor', allow));
		assert.ok(!subjectOk('Zentrix and Brindlemoor and Kelvane', allow));
		assert.ok(!subjectOk('Zentrix, Brindlemoor', allow));
		assert.ok(!subjectOk('Zentrix and Quorrin Vexley', allow));
	});
	it('a comma join appears in an id only before the final "and"', () => {
		for (const id of ['2026-11-28-zentrix', '2026-11-28-zentrix-and-brindlemoor', '2026-11-28-zentrix-brindlemoor-and-kelvane', '2026-11-28-zentrix-2'])
			assert.ok(allowlistIdOk(id, allow), id);
		for (const id of ['2026-11-28-zentrix-brindlemoor', '2026-11-28-zentrix-and-brindlemoor-and-kelvane', '2026-11-28-quorrin-vexley'])
			assert.ok(!allowlistIdOk(id, allow), id);
	});
	it('Python agrees on every case', () => {
		const path = join(mkdtempSync(join(tmpdir(), 'parity-')), 'allowlist.json');
		writeFileSync(path, JSON.stringify({organisations: [...allow], aliases: [['Zentrix', 'ZTX']]}));
		const cases = ['Zentrix, Brindlemoor and Kelvane', 'Zentrix and Brindlemoor', 'Zentrix and Brindlemoor and Kelvane', 'Zentrix, Brindlemoor', 'ZTX', 'Zentrix'];
		const py = spawnSync('python3', ['-c', 'import json,sys; sys.path.insert(0, "scripts/radar"); from radarlib import vet; a=json.load(open(sys.argv[1])); print(json.dumps([vet.is_allowlist_string(n, a) for n in json.loads(sys.argv[2])]))', path, JSON.stringify(cases)], {cwd: STUDIO, encoding: 'utf8'});
		assert.equal(py.status, 0, py.stderr);
		assert.deepEqual(JSON.parse(py.stdout), cases.map((c) => subjectOk(c, allow)));
	});
});

// ---------------------------------------------------------------------------------------------------------------
// mutation survivors pinned (verify4 minor): the two ambiguity sources of the corrections check, and subjectKnown's
// allowlist backstop

const REF = 'examplewire@2026-11-25T10:00:00Z';
const approvedFolder = (root: string, slug: string, loss: number, twoSourcesOneRef = false) => {
	const dir = join(root, 'content', 'zoora-security', slug);
	const src = {id: 'examplewire', feed: 'examplewire', ref: REF, publisher: 'Example Wire', tier: 'B', kind: 'news', publishedAt: '2026-11-25T10:00:00Z', eventDate: null, citeAs: 'Example Wire article, 2026-11-25', urlPublic: 'https://news.example.com/'};
	writeJsonFile(join(dir, 'approval.public.json'), {schema: 'zoora-security/approval-public@1', slug, decision: 'approved', approvedAt: '2026-11-26T12:00:00Z', versionHash: 'a'.repeat(64), developing: false, postApproval: []});
	writeJsonFile(join(dir, 'brief.public.json'), {version: 1, schema: 'zoora-security/daily-brief-public@1', channel: 'zoora-security', slug, date: '2026-11-26', generatedAt: '2026-11-26T10:00:00Z', status: 'confirmed', format: 'daily-short', incident: {id: '2026-11-25-fixtureswap', subject: 'FixtureSwap', subjectBasis: 'structuredRecord', subjectWithheld: false, type: 'exploit', lane: 'crypto', dateUtc: '2026-11-25', status: 'confirmed', mechanismStatus: 'stated', mechanismKnown: true, userSide: false, docRef: null, sourceKeys: [REF]}, sources: twoSourcesOneRef ? [src, {...src, id: 'examplewire-2'}] : [src], reportedLosses: [{sourceId: 'examplewire', amountUsd: loss, tier: 'B'}], radar: {runDate: '2026-11-26', mode: 'live', publicPath: null}});
	writeJsonFile(join(dir, 'storyboard.json'), {scenes: [{id: 's01', narration: 'A loss was reported [src:examplewire].'}]});
};
const withheldRow = (id: string, loss: number): RadarIncident =>
	incident({id, protocol: 'Unknown subject', subjectVetted: false, subjectCanonical: null, dateUtc: '2026-11-25', type: 'exploit', lane: 'crypto', status: 'confirmed', sources: [{id: 'examplewire', url: `https://news.example.com/${id}`, ref: REF, title: 'Pool drained', excerpt: 'A pool was drained.', publishedUtc: '2026-11-25T10:00:00Z', tier: 'B', publisher: 'Example Wire', kind: 'news'}] as never, reportedLosses: [{amountUsd: loss, by: 'examplewire', url: `https://news.example.com/${id}`, ref: REF, quote: String(loss), field: 'excerpt', tier: 'B'}] as never});

describe('the corrections check: a ref two entries share is never identity (verify4 minor, T17/T18)', () => {
	const run = (root: string, rows: RadarIncident[]) => correctionCandidates({contentRoot: join(root, 'content', 'zoora-security'), correctionsPath: join(root, 'content', 'zoora-security', 'corrections.json'), radar: radarFile(rows, '2026-11-27') as never, date: '2026-11-27'});
	it('one withheld row with the aired ref and a new figure: a candidate (the control)', () => {
		const t = tempRoot();
		try {
			approvedFolder(t.root, '2026-11-26-fixtureswap', 3_000_000);
			assert.equal(run(t.root, [withheldRow('2026-11-25-w20261127-2', 2_000_000)]).length, 1);
		} finally {
			t.cleanup();
		}
	});
	it("the ref on two rows of TODAY's radar file only: no candidate", () => {
		const t = tempRoot();
		try {
			approvedFolder(t.root, '2026-11-26-fixtureswap', 3_000_000);
			// the second row shares the ref but is another incident (another type, another month): only the duplicate in
			// today's file makes the ref ambiguous
			const other = {...withheldRow('2026-10-01-w20261127-3', 5_000_000), type: 'phishing', dateUtc: '2026-10-01', lane: 'ai'} as RadarIncident;
			assert.deepEqual(run(t.root, [other]), [], 'the other row alone never matches the aired incident');
			assert.deepEqual(run(t.root, [withheldRow('2026-11-25-w20261127-2', 2_000_000), other]), []);
		} finally {
			t.cleanup();
		}
	});
	it('the ref on two sources of the aired BRIEF only: no candidate', () => {
		const t = tempRoot();
		try {
			approvedFolder(t.root, '2026-11-26-fixtureswap', 3_000_000, true);
			assert.deepEqual(run(t.root, [withheldRow('2026-11-25-w20261127-2', 2_000_000)]), []);
		} finally {
			t.cleanup();
		}
	});
});

describe('subjectKnown: a stale full row vetted before P2 is not known when its name is off the allowlist (T21/T24)', () => {
	it('Quorrin Vexley vetted by an old run is not known; an allowlist entry is', () => {
		assert.equal(subjectKnown(incident({id: '2026-11-25-quorrin-vexley', protocol: 'Quorrin Vexley', subjectVetted: true, subjectCanonical: 'Quorrin Vexley', subjectBasis: 'record' as never})), false);
		assert.equal(subjectKnown(incident({id: '2026-11-25-binance', protocol: 'Binance', subjectVetted: true, subjectCanonical: 'Binance'})), true);
	});
});
