// Shortkit's pure parts: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "src/show/dev/shortkit/tests/*.test.ts"
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseScript, publishersOf, developingText, splitSourceLine, sourceRowText, detailFits} from '../script.ts';
import {timeShotWords, spreadSpoken, syllables, tokensPerRun, pauseCuts, endsClause, endsSentence, paceWeight, PACE, SPREAD_COST} from '../words.ts';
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

const toks = (s: string) => s.split(' ');
/** speech runs laid end to end: [length, pause before it] pairs, starting at `at` seconds */
const runsOf = (parts: Array<[number, number]>, at = 0.1) => {
	let t = at;
	return parts.map(([len, pause]) => {
		t += pause;
		const r = {start: t, end: t + len};
		t += len;
		return r;
	});
};

test('a pause is matched to the comma or the full stop before it, and no word sits ahead of the voice', () => {
	// five clause groups spoken at uneven pace (the third is fast, the second slow), four pauses
	const t = toks('In our view, more fake links could follow. Never share your phrase, which unlocks your wallet, with sites promising refunds.');
	const runs = runsOf([[0.61, 0], [1.25, 0.23], [1.1, 0.37], [1.21, 0.22], [1.47, 0.24]]);
	assert.deepEqual(tokensPerRun(t, runs), [3, 5, 4, 4, 4]);
	const spans = spreadSpoken(t, runs);
	let i = 0;
	for (const [r, k] of [3, 5, 4, 4, 4].entries()) {
		assert.ok(Math.abs(spans[i].start - runs[r].start) < 1e-9, `the first word after pause ${r} starts with the voice`);
		assert.ok(Math.abs(spans[i + k - 1].end - runs[r].end) < 1e-9, `the last word before pause ${r + 1} ends with the voice`);
		i += k;
	}
	for (let k = 1; k < spans.length; k++) assert.ok(spans[k].start >= spans[k - 1].end - 1e-9);
});

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test('a long pause goes to the full stop even when the run lengths fit a neighbouring word better', () => {
	const t = toks('Example Exchange paused withdrawals today. Coins are safe.');
	const w = t.map(paceWeight);
	// 3 s of speech; the first run is exactly as long as the first FOUR words take at the average pace,
	// so the lengths alone say "today." comes after the pause; a 0.5 s pause says the sentence ended before it
	const len1 = (3 * sum(w.slice(0, 4))) / sum(w);
	assert.deepEqual(tokensPerRun(t, runsOf([[len1, 0], [3 - len1, 0.5]])), [5, 3]);
	// a pause of 0.15 s is hardly a pause: there the lengths decide
	assert.deepEqual(tokensPerRun(t, runsOf([[len1, 0], [3 - len1, 0.15]])), [4, 4]);
	// and a long pause does not win at any price: a run that would be far off pace gives it to the word boundary that fits
	assert.deepEqual(tokensPerRun(t, runsOf([[0.4, 0], [2.6, 0.5]])), [1, 7]);
});

test('a pause inside a clause goes where the lengths fit, but not right after a leaning word', () => {
	const t = toks('Example Wire reports the attacker moved every coin, then left.');
	const w = t.map(paceWeight);
	const u = 0.05; // seconds per unit of pace weight
	// the first run ends 60% of the way through "the": the lengths alone put the pause after "the", not after "reports"
	const len1 = (sum(w.slice(0, 3)) + 0.6 * w[3]) * u;
	const len2 = (sum(w.slice(3, 8)) - 0.6 * w[3]) * u;
	const len3 = sum(w.slice(8)) * u;
	assert.deepEqual(tokensPerRun(t, runsOf([[len1, 0], [len2, 0.2], [len3, 0.3]])), [3, 5, 2]);
	// between two words that do not lean, the lengths decide: 60% of the way through "moved" goes after "moved"
	const m1 = (sum(w.slice(0, 5)) + 0.6 * w[5]) * u;
	const m2 = (sum(w.slice(5, 8)) - 0.6 * w[5]) * u;
	assert.deepEqual(tokensPerRun(t, runsOf([[m1, 0], [m2, 0.2], [len3, 0.3]])), [6, 2, 2]);
	assert.ok(SPREAD_COST.midClause > 4 * SPREAD_COST.leanBefore);
	assert.ok(endsClause('coin,') && endsClause('left.') && endsClause('said:') && endsClause('why?"') && endsClause('-'));
	assert.ok(!endsClause('the') && !endsClause("owners'") && !endsClause('well-known'));
});

test('every run holds a word when there are enough words; spare runs stay empty; nothing throws', () => {
	// no punctuation at all: the split still follows the run lengths
	assert.deepEqual(tokensPerRun(toks('one two three four five six'), [{start: 0.2, end: 1.2}, {start: 1.8, end: 3.0}]), [3, 3]);
	assert.deepEqual(tokensPerRun(toks('one two three four five six'), [{start: 0.2, end: 0.6}, {start: 1.8, end: 3.8}]), [1, 5]);
	// fewer words than runs: the longer run takes the word
	assert.deepEqual(tokensPerRun(['Hello.'], [{start: 0, end: 0.2}, {start: 0.6, end: 1.4}]), [0, 1]);
	assert.deepEqual(spreadSpoken(['Hello.'], [{start: 0, end: 0.2}, {start: 0.6, end: 1.4}]), [{start: 0.6, end: 1.4}]);
	assert.deepEqual(tokensPerRun([], [{start: 0, end: 1}, {start: 2, end: 3}]), [0, 0]);
	assert.deepEqual(tokensPerRun(toks('one two'), []), []);
	assert.throws(() => spreadSpoken(toks('one two'), []), /no speech/);
	// one run takes everything; runs out of order or empty are put right first
	assert.deepEqual(tokensPerRun(toks('one two three'), [{start: 0, end: 2}]), [3]);
	assert.deepEqual(tokensPerRun(toks('one two three four'), [{start: 3, end: 4}, {start: 1, end: 1}, {start: 0, end: 1}]), [2, 2]);
	// many shapes, made from a fixed seed: the counts add up, every run holds a word, the words stay in order inside their runs
	let seed = 20261203;
	const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
	const vocab = toks('the a of example wallet paused, coins. reports withdrawals today: never connect your phrase, sites refunds. which attacker moved every');
	for (let k = 0; k < 400; k++) {
		const n = 1 + Math.floor(rnd() * 24);
		const R = 1 + Math.floor(rnd() * 6);
		const t = Array.from({length: n}, () => vocab[Math.floor(rnd() * vocab.length)]);
		const runs = runsOf(Array.from({length: R}, () => [0.1 + rnd() * 3, 0.15 + rnd() * 0.6] as [number, number]));
		const counts = tokensPerRun(t, runs);
		assert.equal(counts.length, R);
		assert.equal(counts.reduce((a, b) => a + b, 0), n);
		if (n >= R) assert.ok(counts.every((c) => c >= 1), `${JSON.stringify(counts)} for ${n} words in ${R} runs`);
		const spans = spreadSpoken(t, runs);
		assert.equal(spans.length, n);
		let i = 0;
		counts.forEach((c, r) => {
			for (let q = i; q < i + c; q++) {
				assert.ok(spans[q].start >= runs[r].start - 1e-9 && spans[q].end <= runs[r].end + 1e-9 && spans[q].end > spans[q].start);
				if (q > 0) assert.ok(spans[q].start >= spans[q - 1].end - 1e-9);
			}
			i += c;
		});
	}
});

test('a word\'s pace weight: its letters, more when spelled out or at the end of a clause, nothing for a dash', () => {
	assert.equal(paceWeight('wallet'), PACE.word + 6);
	assert.equal(paceWeight('wallet,'), PACE.word + 6 + PACE.clauseEnd);
	assert.equal(paceWeight('"wallet."'), PACE.word + 6 + PACE.clauseEnd);
	assert.ok(paceWeight('withdrawals') > paceWeight('the') && paceWeight('the') > 0);
	// read letter by letter: two letters, no vowel, or three consonants in a row; a short name that reads as a word is not
	for (const t of ['US', 'NFT', 'USDC', "USDC's"]) assert.ok(paceWeight(t) >= PACE.word + PACE.spelledLetter * t.replace(/[^A-Z]/g, '').length, t);
	assert.equal(paceWeight('APE'), PACE.word + 3);
	assert.equal(paceWeight('Example'), PACE.word + 7);
	// a written figure stands for whole spoken words
	assert.equal(paceWeight('$4.2M'), PACE.word + 1 + 2 * PACE.digit);
	assert.equal(paceWeight('-'), 0);
	assert.equal(paceWeight('\u2014'), 0);
	// a dash between words takes no time and nothing breaks; a line of dashes only still gets times
	const withDash = spreadSpoken(toks('Coins left - then stopped.'), [{start: 0, end: 2}]);
	assert.equal(withDash.length, 5);
	assert.equal(withDash[2].end - withDash[2].start, 0);
	assert.ok(Math.abs(withDash[4].end - 2) < 1e-9);
	assert.equal(spreadSpoken(['-', '-'], [{start: 0, end: 1}]).length, 2);
	assert.deepEqual(tokensPerRun(['-', '-', '-'], [{start: 0, end: 1}, {start: 2, end: 3}]).reduce((x, y) => x + y, 0), 3);
});

test('a long pause goes to the full stop, not to a comma two words on', () => {
	// the run lengths alone fit "So far," before the pause a little better; the voice stops longer at a full stop
	const t = toks('Our check: the coins left through the gate. So far, Example Wire reports one attacker used it.');
	const first = t.slice(0, 8).reduce((n, w) => n + paceWeight(w), 0);
	const second = t.slice(8).reduce((n, w) => n + paceWeight(w), 0);
	const twoMore = paceWeight('So') + paceWeight('far,');
	// 6 s of speech; the first run is as long as its eight words plus half of "So far," would take
	const len1 = (6 * (first + twoMore * 0.6)) / (first + second);
	const runs = runsOf([[len1, 0], [6 - len1, 0.45]]);
	assert.deepEqual(tokensPerRun(t, runs), [8, 9]);
	assert.ok(endsSentence('gate.') && endsSentence('why?"') && !endsSentence('far,') && !endsSentence('check:'));
	assert.ok(SPREAD_COST.midClause > SPREAD_COST.comma && SPREAD_COST.comma > 0);
});

test('the report lists each pause with the words around it, and says which ones fell inside a clause', () => {
	const t = toks('Example Wire reports the attacker moved every coin, then left. Coins are safe.');
	const w = t.map(paceWeight);
	const u = 0.05;
	// four runs: "Example Wire reports" | "the attacker moved every coin," | "then left." | "Coins are safe."
	const runs = runsOf([[sum(w.slice(0, 3)) * u, 0], [sum(w.slice(3, 8)) * u, 0.2], [sum(w.slice(8, 10)) * u, 0.3], [sum(w.slice(10)) * u, 0.5]]);
	assert.deepEqual(tokensPerRun(t, runs), [3, 5, 2, 3]);
	assert.deepEqual(pauseCuts(t, runs), [
		{after: 'reports', before: 'the', pauseSec: 0.2, at: 'inside'},
		{after: 'coin,', before: 'then', pauseSec: 0.3, at: 'clause'},
		{after: 'left.', before: 'Coins', pauseSec: 0.5, at: 'sentence'},
	]);
	// one run has no pause; a run left empty (more runs than words) has no word on one side and is left out
	assert.deepEqual(pauseCuts(t, [{start: 0, end: 4}]), []);
	assert.deepEqual(pauseCuts(['Hello.'], [{start: 0, end: 0.4}, {start: 0.7, end: 1.2}]), []);
	assert.deepEqual(pauseCuts([], runs), []);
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
