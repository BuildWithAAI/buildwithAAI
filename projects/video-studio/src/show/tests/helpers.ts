/** Shared test helpers: the dev fixture, deep clones and issue filters. */
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Issue, ShowStoryboard, Timeline} from '../types.ts';
import {showMockTimeline} from '../dev/mockTimeline.ts';
import {NEWS_STUDIO_IDS, withRestyledStudios} from '../studio/types.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(HERE, '..', 'dev', 'fixtures');
export const REPO = join(HERE, '..', '..', '..');

export const fixture = (slug = 'zoo-badger-demo'): ShowStoryboard => JSON.parse(readFileSync(join(FIXTURES, slug, 'storyboard.json'), 'utf8')) as ShowStoryboard;
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
export const codes = (issues: Issue[], level: 'error' | 'warning' = 'error'): string[] => issues.filter((i) => i.level === level).map((i) => i.code);
export const mock = (sb: ShowStoryboard): Timeline => showMockTimeline(sb, {fps: 30});

/** A "real" (non-mock) timeline for channel checks: the mock with the voice step's shape. */
export const voiced = (sb: ShowStoryboard, voice = 'im_nicola'): Timeline => ({...mock(sb), mock: undefined, voice, model: {file: 'kokoro-v1.0.int8.onnx', sha256: 'x'}});

/**
 * Round D (owner decision 2026-11-29): default staging lands only in the restyled newsroom; the ops desk and the
 * virtual set are reached only by a `news.staging` override (studio/types.ts RESTYLED_STUDIOS). Their own rules still
 * hold there, so a test that proves a rule in those studios stages with round C's routing (every news studio a
 * default may reach) through `roundC`, and `bothRoutings` proves a rule under the pilot's routing AND round C's.
 */
export const roundC = <T>(fn: () => T): T => withRestyledStudios(NEWS_STUDIO_IDS, fn);
export const bothRoutings = (fn: () => void): void => {
	fn();
	roundC(fn);
};
