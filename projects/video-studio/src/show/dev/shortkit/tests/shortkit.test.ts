// Shortkit's pure parts: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "src/show/dev/shortkit/tests/*.test.ts"
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseScript, publishersOf, developingText, splitSourceLine, sourceRowText, detailFits} from '../script.ts';
import {timeShotWords, spreadSpoken, syllables} from '../words.ts';
import {layoutIssues, boxes, detailY, detailH, DETAIL, FACES_DEFAULT, H} from '../layout.ts';
import {planShortAudio, gainProbe} from '../audioPlan.ts';
import {asManifest} from '../../../../../scripts/audio/sfx/sfx.ts';
import {parseManifest} from '../../../../../scripts/audio/music/manifest.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..', '..');
const shot = (id: string, framing: 'two-shot' | 'host', o: Record<string, unknown> = {}) => ({
	id,
	framing,
	text: 'Example Exchange paused withdrawals, Example Wire reports.',
	spoken: 'Example Exchange paused withdrawals, Example Wire reports.',
	words: 7,
	estSeconds: 5,
	onScreen: {tag: 'INCIDENT', developing: false, asOf: null, headline: 'Example Exchange pauses withdrawals', source: 'Source: Example Wire', ...o},
	facts: [],
});
const script = (shots: unknown[]) => ({title: 't', totalEstSeconds: 10, shots, sources: [{id: 'ew', label: 'Example Wire', publishedAt: '2026-11-29'}]});
const errors = (raw: unknown) => parseScript(raw).issues.filter((i) => i.level === 'error').map((i) => i.message);

test('a good script parses', () => {
	const r = parseScript(script([shot('sh1', 'two-shot'), shot('sh2', 'host')]));
	assert.ok(r.script);
	assert.deepEqual(errors(script([shot('sh1', 'two-shot'), shot('sh2', 'host')])), []);
});

test('neighbouring shots must alternate framing', () => {
	assert.ok(errors(script([shot('sh1', 'host'), shot('sh2', 'host')])).some((m) => m.includes('alternate')));
});

test('DEVELOPING needs its as-of time', () => {
	assert.ok(errors(script([shot('sh1', 'host', {developing: true})])).some((m) => m.includes('asOf')));
	assert.deepEqual(developingText('2026-11-29T15:00:00Z', 'en'), {label: 'DEVELOPING', asOf: 'as of Nov 29, 15:00 UTC'});
});

test('every outlet on screen must be in the sources list', () => {
	assert.ok(errors(script([shot('sh1', 'host', {source: 'Source: Other Outlet'})])).some((m) => m.includes('Other Outlet')));
	assert.deepEqual(publishersOf('Sources: A, 2026-11-01; B'), ['A, 2026-11-01', 'B']);
	assert.equal(publishersOf('Our check: A'), null);
	assert.deepEqual(splitSourceLine('Our check: A and B'), {label: 'Our check', text: 'A and B'});
	assert.ok(errors(script([shot('sh1', 'host', {source: 'Zoo advice'})])).some((m) => m.includes('<Label>: <text>')));
	assert.ok(errors(script([shot('sh1', 'host', {source: 'Source: Example Wire. Example Wire adds that a small number of networks remain paused for maintenance today.'})])).some((m) => m.includes('too long')));
	assert.equal(sourceRowText('A article, 2026-11-27', '2026-11-27', 'en'), 'A article, 2026-11-27');
	assert.equal(sourceRowText('Example Wire', '2026-11-29', 'en'), 'Example Wire · Nov 29, 2026');
});

test('spoken text may not keep digits; a headline that cannot fit is refused', () => {
	assert.ok(errors(script([shot('sh1', 'host', {}), {...shot('sh2', 'two-shot'), spoken: 'It lost $4.2M.'}])).some((m) => m.includes('digits')));
	assert.ok(errors(script([shot('sh1', 'host', {headline: 'A very long headline that keeps going and going well past anything two lines of the plate could ever hold at its floor size, then keeps going for another long stretch of words nobody reads'})])).some((m) => m.includes('fit')));
});

test('spoken words cover the speech runs in order and never sit in a pause', () => {
	const runs = [{start: 0.2, end: 1.2}, {start: 1.8, end: 3.0}];
	const t = spreadSpoken('one two three four five six'.split(' '), runs);
	assert.equal(t.length, 6);
	for (let i = 1; i < t.length; i++) assert.ok(t[i].start >= t[i - 1].start);
	for (const w of t) assert.ok(runs.some((r) => w.start >= r.start - 1e-9 && w.end <= r.end + 1e-9), JSON.stringify(w));
	assert.equal(syllables('withdrawals'), 3);
});

test('a written figure takes the time of the spoken words it stands for', () => {
	const w = timeShotWords('The loss was $4.2M today.', 'The loss was four point two million dollars today.', [{start: 0, end: 4}], 1000);
	assert.deepEqual(w.map((x) => x.text), ['The', 'loss', 'was', '$4.2M', 'today.']);
	const fig = w[3];
	assert.ok(fig.endMs - fig.startMs > 1500, `figure spans ${fig.endMs - fig.startMs} ms`);
	assert.ok(w[4].startMs >= fig.endMs - 1);
	assert.ok(w[0].startMs >= 1000);
});

test('the layout keeps off the faces and inside the safe area; a face band under the plate is caught', () => {
	assert.deepEqual(layoutIssues(), []);
	assert.ok(layoutIssues({top: 0.12, bottom: 0.3}).length > 0);
});

test('the sound plan: one bed on the clock, a pop on the card, hash and probe', () => {
	const music = parseManifest(JSON.parse(readFileSync(join(ROOT, 'public/audio/music/manifest.json'), 'utf8')));
	const sfx = asManifest(JSON.parse(readFileSync(join(ROOT, 'public/audio/sfx/manifest.json'), 'utf8')));
	const p = planShortAudio({lang: 'en', slug: 't', durationInFrames: 600, shots: [{id: 'sh1', from: 0, frames: 525, speech: [{start: 0.2, end: 17}]}], card: {from: 525, frames: 75}, mood: 'neutral', music, sfx});
	assert.equal(p.beds.length, 1);
	assert.equal(p.beds[0].cue, 'bed-show-neutral-underscore');
	assert.equal(p.sfx.length, 1);
	assert.equal(p.sfx[0].eventFrame, 525);
	assert.match(p.hash, /^[0-9a-f]{64}$/);
	assert.deepEqual(p.voiceFree, [{from: 525, to: 600, why: 'sources card (no narration)'}]);
	const g = gainProbe(p);
	assert.equal(g[0].gains[0].length, 3);
});

test('the detail tier: two lines at most, under the source tier, above the faces', () => {
	const caveat = 'Example Wire adds: a small number of networks remain paused for maintenance.';
	// a caveat too long for the one-line source tier fits the two-line detail tier, and the script accepts it
	assert.ok(errors(script([shot('sh1', 'host', {source: `Source: Example Wire. ${caveat}`})])).some((m) => m.includes('too long')));
	assert.ok(detailFits(caveat));
	assert.deepEqual(errors(script([shot('sh1', 'host', {detail: caveat}), shot('sh2', 'two-shot', {detail: null})])), []);
	// longer than two lines at the floor: refused before anything renders
	const long = `${caveat} ${caveat} ${caveat}`;
	assert.equal(detailFits(long), false);
	assert.ok(errors(script([shot('sh1', 'host', {detail: long})])).some((m) => m.includes('detail tier')));
	assert.ok(errors(script([shot('sh1', 'host', {detail: 42})])).some((m) => m.includes('onScreen.detail')));
	// geometry: right under the source tier of a one- or two-line plate, never into the faces or out of the safe area
	const lt = boxes().lowerThird;
	const d = boxes().detail;
	assert.equal(d.y, lt.y + lt.h, 'the worst-case detail tier starts where the worst-case lower third ends');
	assert.ok(detailY(1) < detailY(2));
	assert.equal(detailH(), Math.ceil(DETAIL.textH + 2 * 4 + 2 * DETAIL.padY));
	assert.ok(d.y + d.h <= FACES_DEFAULT.top * H, `detail tier ends at y ${d.y + d.h}, faces start at ${FACES_DEFAULT.top * H}`);
	assert.deepEqual(layoutIssues(), []);
	assert.ok(layoutIssues({top: 0.3, bottom: 0.5}).some((m) => m.startsWith('detail ')), 'a face band reaching y 576 is caught on the detail tier');
});
