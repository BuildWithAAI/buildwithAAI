/**
 * Shortkit: word times for the captions of narration made elsewhere (pure).
 *
 * The project's aligner (scripts/voice/voicelib/align.py) maps Kokoro's OWN phoneme stream back to the words; it needs
 * the phoneme timings Kokoro returns while it speaks, so it cannot time a voice made by another service (and its 1:1
 * shortcut, used when the counts happen to match, would only hide that). There is no acoustic aligner in the project.
 * So the words are SPREAD over the speech measured in each file:
 *  1. speech runs: where the file is voiced (the engine's voice-activity rule, src/audio/core/speech.ts);
 *  2. each SPOKEN word gets a share of the speech time by its estimated syllables, laid over the runs in order, and a
 *     word that would straddle a pause is moved wholly to the side that holds most of it;
 *  3. each WRITTEN word (what the captions show: "$4.2M") takes the time of the spoken words it stands for
 *     ("four point two million dollars"): equal words are matched in order (longest common subsequence) and the words
 *     between two matches share the spoken words between them.
 * Expect captions within a few tenths of a second, not to the phone; makeShort reports the spread it used.
 */
import type {CaptionWord} from '../../../episode/captions/pages.ts';

export type Span = {start: number; end: number};

export const norm = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Estimated syllables of an English word (vowel groups; never under 1; digits count 1 each). */
export const syllables = (w: string): number => {
	const s = w.toLowerCase().replace(/[^a-z0-9]/g, '');
	if (!s) return 1;
	const digits = (s.match(/[0-9]/g) ?? []).length;
	const letters = s.replace(/[0-9]/g, '');
	let n = (letters.match(/[aeiouy]+/g) ?? []).length;
	if (letters.length > 2 && /[^aeiouy]e$/.test(letters) && !/[^aeiouy]le$/.test(letters)) n -= 1; // silent e
	return Math.max(1, n + digits);
};

/** Spoken tokens laid over the speech runs (seconds, file time). */
export const spreadSpoken = (tokens: string[], runs: Span[]): Span[] => {
	const rs = runs.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
	if (!tokens.length) return [];
	if (!rs.length) throw new Error('no speech found in the narration file');
	const total = rs.reduce((s, r) => s + (r.end - r.start), 0);
	const wts = tokens.map(syllables);
	const W = wts.reduce((a, b) => a + b, 0);
	// speech-time position -> file time
	const at = (x: number): {t: number; run: number} => {
		let acc = 0;
		for (let i = 0; i < rs.length; i++) {
			const len = rs[i].end - rs[i].start;
			if (x <= acc + len + 1e-9 || i === rs.length - 1) return {t: rs[i].start + Math.min(len, Math.max(0, x - acc)), run: i};
			acc += len;
		}
		return {t: rs[rs.length - 1].end, run: rs.length - 1};
	};
	let c = 0;
	return wts.map((w) => {
		const a0 = (c / W) * total;
		c += w;
		const a1 = (c / W) * total;
		const s = at(a0 + 1e-6);
		const e = at(a1 - 1e-6);
		if (s.run === e.run) return {start: s.t, end: e.t};
		// straddles a pause: keep it in the run that holds most of it
		const before = rs[s.run].end - s.t;
		const after = e.t - rs[e.run].start;
		return before >= after ? {start: s.t, end: rs[s.run].end} : {start: rs[e.run].start, end: e.t};
	});
};

/** Longest common subsequence of two token lists (pairs of indexes, in order). */
export const lcsPairs = (a: string[], b: string[]): Array<[number, number]> => {
	const n = a.length;
	const m = b.length;
	const L: number[][] = Array.from({length: n + 1}, () => new Array<number>(m + 1).fill(0));
	for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] && a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
	const out: Array<[number, number]> = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (a[i] && a[i] === b[j]) {
			out.push([i, j]);
			i++;
			j++;
		} else if (L[i + 1][j] >= L[i][j + 1]) i++;
		else j++;
	}
	return out;
};

/**
 * Caption words for one shot: the written words with times (ms, composition time = offsetMs + file time).
 * `runs` are the speech runs of the shot's narration file (seconds, file time).
 */
export const timeShotWords = (text: string, spoken: string, runs: Span[], offsetMs: number): CaptionWord[] => {
	const written = text.trim().split(/\s+/).filter(Boolean);
	const said = spoken.trim().split(/\s+/).filter(Boolean);
	const st = spreadSpoken(said, runs);
	const pairs = lcsPairs(written.map(norm), said.map(norm));
	const out: Array<Span | null> = written.map(() => null);
	// groups between anchors: [wi0, wi1) written <-> [si0, si1) spoken
	const anchors: Array<[number, number]> = [[-1, -1], ...pairs, [written.length, said.length]];
	for (let k = 0; k < anchors.length; k++) {
		const [wi, si] = anchors[k];
		if (wi >= 0 && wi < written.length) out[wi] = st[si];
		if (k + 1 >= anchors.length) break;
		const [wn, sn] = anchors[k + 1];
		const w0 = wi + 1;
		const s0 = si + 1;
		if (wn <= w0) continue;
		if (sn > s0) {
			const a = st[s0].start;
			const b = st[sn - 1].end;
			const ws = written.slice(w0, wn).map(syllables);
			const W = ws.reduce((x, y) => x + y, 0);
			let c = 0;
			for (let q = w0; q < wn; q++) {
				const x0 = a + ((b - a) * c) / W;
				c += ws[q - w0];
				out[q] = {start: x0, end: a + ((b - a) * c) / W};
			}
		} else {
			// written words with no spoken counterpart (a dash, a symbol): a moment at the boundary
			const t = si >= 0 ? st[si].end : (st[0]?.start ?? 0);
			for (let q = w0; q < wn; q++) out[q] = {start: t, end: t};
		}
	}
	return written.map((w, i) => {
		const s = out[i] as Span;
		return {text: w, startMs: Math.round(offsetMs + s.start * 1000), endMs: Math.round(offsetMs + s.end * 1000)};
	});
};
