/**
 * Plan snapshots (dev tool, Node; SPEC §9 T0): planShow's JSON for 8 cases, taken on the engine before the news
 * studios, so the podcast set can be proven unchanged (T7 deep-equals new plans to these, ignoring only new fields).
 * Reads only the copied inputs in tests/fixtures/plan-snapshots/inputs/ (dev/planSnapshotInputs.ts makes them).
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/planSnapshot.ts --check   (default; exit 1 on a difference)
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/planSnapshot.ts --write   (only before any engine edit)
 * Spans, frames and seed are built as the render builds them (load.ts, Show.tsx).
 */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Format, ShowStoryboard, Timeline} from '../types.ts';
import {episodeSpans, shortSpans, spansFrames} from '../timing.ts';
import {planShow, type ShowPlan} from '../perf/plan.ts';

const FPS = 30;
export const SNAPSHOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'plan-snapshots');

/**
 * The 8 cases. `shortId` null: the episode's spans. The weekly fixture has no Short, so its 8th case plans the
 * episode's spans in the vertical format (every vertical shot rule over 12 scenes).
 */
export type SnapshotCase = {id: string; input: string; format: Format; shortId: string | null};
export const SNAPSHOT_CASES: SnapshotCase[] = [
	{id: 'binance-episode', input: 'binance', format: 'landscape', shortId: null},
	{id: 'binance-short1', input: 'binance', format: 'vertical', shortId: 'short1'},
	{id: 'ship-cyberattacks-episode', input: 'ship-cyberattacks', format: 'landscape', shortId: null},
	{id: 'ship-cyberattacks-short1', input: 'ship-cyberattacks', format: 'vertical', shortId: 'short1'},
	{id: 'dev-episode', input: 'dev-zoo-badger-demo', format: 'landscape', shortId: null},
	{id: 'dev-short1', input: 'dev-zoo-badger-demo', format: 'vertical', shortId: 'short1'},
	{id: 'weekly-episode', input: 'good-weekly-roundup', format: 'landscape', shortId: null},
	{id: 'weekly-episode-vertical', input: 'good-weekly-roundup', format: 'vertical', shortId: null},
];

export const snapshotInput = (input: string): {sb: ShowStoryboard; tl: Timeline} => {
	const dir = join(SNAPSHOT_DIR, 'inputs', input);
	return {sb: JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8')) as ShowStoryboard, tl: JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8')) as Timeline};
};

/** planShow for one case, from the copied inputs (as JSON: what the snapshot stores). */
export const planCase = (c: SnapshotCase): ShowPlan => {
	const {sb, tl} = snapshotInput(c.input);
	const spans = c.shortId ? shortSpans(sb, tl, c.shortId, FPS) : episodeSpans(sb, tl, FPS);
	const seed = `${sb.slug}:${sb.lang}:${c.format}:${c.shortId ?? 'episode'}`;
	return planShow({sb, tl, spans, format: c.format, fps: FPS, frames: spansFrames(spans), seed});
};

export const snapshotFile = (c: SnapshotCase): string => join(SNAPSHOT_DIR, `${c.id}.json`);
export const readSnapshot = (c: SnapshotCase): ShowPlan => JSON.parse(readFileSync(snapshotFile(c), 'utf8')) as ShowPlan;
const asJson = (p: ShowPlan): ShowPlan => JSON.parse(JSON.stringify(p)) as ShowPlan;

/** The first path where two JSON values differ (for a readable failure). */
const firstDiff = (a: unknown, b: unknown, at = '$'): string | null => {
	if (isDeepStrictEqual(a, b)) return null;
	if (a && b && typeof a === 'object' && typeof b === 'object') {
		for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
			const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
			if (d) return d;
		}
	}
	return `${at}: ${JSON.stringify(a)?.slice(0, 120)} != ${JSON.stringify(b)?.slice(0, 120)}`;
};

if (import.meta.url === `file://${process.argv[1]}`) {
	const write = process.argv.includes('--write');
	let bad = 0;
	if (write) mkdirSync(SNAPSHOT_DIR, {recursive: true});
	for (const c of SNAPSHOT_CASES) {
		const plan = asJson(planCase(c));
		if (write) {
			writeFileSync(snapshotFile(c), `${JSON.stringify(plan)}\n`);
			console.log(`${c.id}: written (${plan.frames} frames, ${plan.scenes.length} scenes)`);
			continue;
		}
		const d = firstDiff(plan, readSnapshot(c));
		if (d) bad++;
		console.log(`${c.id}: ${d ? `DIFFERS at ${d}` : 'equal'}`);
	}
	if (!write) console.log(bad ? `${bad} of ${SNAPSHOT_CASES.length} snapshots differ` : `all ${SNAPSHOT_CASES.length} snapshots equal`);
	process.exit(bad ? 1 : 0);
}
