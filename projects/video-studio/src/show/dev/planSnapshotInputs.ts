/**
 * Copies the plan-snapshot inputs into tests/fixtures/plan-snapshots/inputs/<input>/ (dev tool, Node; SPEC §9 T0).
 * The only file that names the originals: planSnapshot.ts reads the copies, so a fresh clone (the timelines are
 * gitignored) or another team's edits cannot change what the snapshots are checked against.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/planSnapshotInputs.ts
 * Storyboards and voice timelines are copied byte for byte (already public, committed content: if a redaction ever
 * edits an original, apply the same edit to its copy). A `mock` timeline is the dev mock (dev/mockTimeline.ts) at 30 fps,
 * written once, so a later change to the mock does not move the snapshots either.
 */
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {ShowStoryboard} from '../types.ts';
import {showMockTimeline} from './mockTimeline.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const INPUTS_DIR = join(ROOT, 'src/show/tests/fixtures/plan-snapshots/inputs');

/** input id -> originals (paths from projects/video-studio). */
export const SOURCES: Record<string, {storyboard: string; timeline: string | 'mock'}> = {
	binance: {
		storyboard: 'content/zoora-security/2026-11-24-binance/storyboard.json',
		timeline: 'public/generated/zoora-security/2026-11-24-binance/en/timeline.json',
	},
	'ship-cyberattacks': {
		storyboard: 'content/zoora-security/2026-11-24-ship-cyberattacks/storyboard.json',
		timeline: 'public/generated/zoora-security/2026-11-24-ship-cyberattacks/en/timeline.json',
	},
	'dev-zoo-badger-demo': {storyboard: 'src/show/dev/fixtures/zoo-badger-demo/storyboard.json', timeline: 'mock'},
	'good-weekly-roundup': {storyboard: 'scripts/news/fixtures/zoora-security/good-weekly-roundup/storyboard.json', timeline: 'mock'},
};

export const copyInputs = (): string[] => {
	const done: string[] = [];
	for (const [id, src] of Object.entries(SOURCES)) {
		const dir = join(INPUTS_DIR, id);
		mkdirSync(dir, {recursive: true});
		copyFileSync(join(ROOT, src.storyboard), join(dir, 'storyboard.json'));
		if (src.timeline === 'mock') {
			const sb = JSON.parse(readFileSync(join(ROOT, src.storyboard), 'utf8')) as ShowStoryboard;
			writeFileSync(join(dir, 'timeline.json'), `${JSON.stringify(showMockTimeline(sb, {fps: 30}), null, 1)}\n`);
		} else copyFileSync(join(ROOT, src.timeline), join(dir, 'timeline.json'));
		done.push(`${id}: ${src.storyboard} + ${src.timeline === 'mock' ? 'mock timeline' : src.timeline}`);
	}
	return done;
};

if (import.meta.url === `file://${process.argv[1]}`) for (const line of copyInputs()) console.log(line);
