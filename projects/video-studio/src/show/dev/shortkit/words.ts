/**
 * Shortkit: word times for the captions of narration made elsewhere (pure).
 *
 * The project's aligner (scripts/voice/voicelib/align.py) maps Kokoro's OWN phoneme stream back to the words; it needs
 * the phoneme timings Kokoro returns while it speaks, so it cannot time a voice made by another service (and its 1:1
 * shortcut, used when the counts happen to match, would only hide that). There is no acoustic aligner in the project.
 * So the words are SPREAD over the speech measured in each file, anchored at its pauses:
 *  1. speech runs: where the file is voiced (measured by prep_narration.py with the audio engine's voice-activity
 *     rule, scripts/audio/audiolib/duck.py voice_activity), so the gaps between runs are the voice's pauses of
 *     0.15 s or more;
 *  2. the SPOKEN words are dealt to the runs in order (tokensPerRun): a voice pauses where a sentence or a clause ends
 *     far more often than inside one, so a pause is matched to a full stop or a comma when the run lengths allow it,
 *     and otherwise to the word boundary that fits the run lengths best (not, if it can be helped, right after "the");
 *  3. inside a run, each spoken word gets a share of that run's time by its pace weight (paceWeight: its letters,
 *     more for the last word of a clause), so no word sits in a pause and every run starts and ends on a word edge;
 *  4. each WRITTEN word (what the captions show: "$4.2M") takes the time of the spoken words it stands for
 *     ("four point two million dollars"): equal words are matched in order (longest common subsequence) and the words
 *     between two matches share the spoken words between them.
 * Until 2026-12-03 steps 2 and 3 did not exist: the words shared the whole file's speech by estimated syllables,
 * pauses or not, so a caption could run 0.7 s ahead of the voice after a slow phrase (found on a finished Short, in a
 * line with four pauses). Expect a caption within about a tenth of a second where the voice starts again after a pause
 * (when the pause went to the right word) and within a few tenths inside a phrase, not to the phone; the README has
 * the measurements and makeShort reports the method it used.
 */
import type {CaptionWord} from '../../../episode/captions/pages.ts';
import {leansNext} from '../../../episode/text/phrasing.ts';

export type Span = {start: number; end: number};

export const norm = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Estimated syllables of an English word (vowel groups; never under 1; digits count 1 each). Not used for timing
 * since 2026-12-03: a word's letters predict its share of a phrase better (see paceWeight).
 */
export const syllables = (w: string): number => {
	const s = w.toLowerCase().replace(/[^a-z0-9]/g, '');
	if (!s) return 1;
	const digits = (s.match(/[0-9]/g) ?? []).length;
	const letters = s.replace(/[0-9]/g, '');
	let n = (letters.match(/[aeiouy]+/g) ?? []).length;
	if (letters.length > 2 && /[^aeiouy]e$/.test(letters) && !/[^aeiouy]le$/.test(letters)) n -= 1; // silent e
	return Math.max(1, n + digits);
};

/**
 * A word whose last period belongs to the word, not to a sentence: letters with periods ("U.S.", "e.g.", "a.m.") and
 * the titles and company forms below, spelled exactly so. A voice does not stop after "U.S." in "the U.S. office",
 * and a full stop that is not one would draw a pause to it for nothing (found in review, 2026-12-03). So such a word
 * is never taken as the end of a clause or a sentence, even where it happens to end one ("... in the U.S. The firm"):
 * a pause that does fall after it is reported as inside a clause, which is where a person looks first.
 */
const DOTTED_LETTERS = /^(?:\p{L}\.){2,}$/u;
const ABBREVIATIONS = new Set(['Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'Sr.', 'Jr.', 'St.', 'Gov.', 'Sen.', 'Rep.', 'Gen.', 'Inc.', 'Ltd.', 'Co.', 'Corp.', 'vs.']);
export const isAbbreviation = (token: string): boolean => {
	const core = token.replace(/^["'“‘(\[]+|["'”’)\]]+$/gu, '');
	return DOTTED_LETTERS.test(core) || ABBREVIATIONS.has(core);
};

/** A spoken word that ends a clause or a sentence: the voice may pause after it ("alert," "follow." "said:" "so -"). */
const CLAUSE_END = /[.,;:!?…—–-]["'”’)\]]*$/u;
const SENTENCE_END = /[.!?…]["'”’)\]]*$/u;
export const endsClause = (token: string): boolean => CLAUSE_END.test(token) && !isAbbreviation(token);
export const endsSentence = (token: string): boolean => SENTENCE_END.test(token) && !isAbbreviation(token);

/**
 * What a word's pace weight is made of (no unit: only a word's weight against its neighbours' matters).
 * Every word costs `word` before its first letter; a letter costs `letter`; a written digit stands for a whole spoken
 * word (`digit`); a short all-capitals token the voice most likely reads letter by letter (two letters, no vowel, or
 * three consonants in a row: "US", "NFT", "USDC", but not "APE") costs `spelledLetter` a letter, and so do letters
 * written with periods ("U.S."); the last word of a clause is drawn out (`clauseEnd`). Measured 2026-12-03 on 653
 * words of the local voice against its true word times and on 26 pauses of an outside voice: letters beat estimated
 * syllables on both (README, section 3).
 */
export const PACE = {word: 2, letter: 1, digit: 6, spelledLetter: 3, clauseEnd: 3} as const;

/** How long a word takes to say, against the words around it (0 for a token with no letter or digit: a dash). */
export const paceWeight = (token: string): number => {
	const letters = (token.match(/\p{L}/gu) ?? []).length;
	const digits = (token.match(/\p{N}/gu) ?? []).length;
	if (!letters && !digits) return 0;
	const core = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/u, '').replace(/\.$/u, '');
	const dotted = /^(?:\p{L}\.)+\p{L}$/u.test(core); // "U.S." and "U.S.'s", once the last period and the 's are off
	const spelled = dotted || (/^[A-Z]{2,5}$/.test(core) && (core.length === 2 || !/[AEIOU]/.test(core) || /[^AEIOU]{3}/.test(core)));
	return PACE.word + (spelled ? PACE.spelledLetter : PACE.letter) * letters + PACE.digit * digits + (endsClause(token) ? PACE.clauseEnd : 0);
};

/** The pace weights of a list of tokens; when none has a letter or a digit they count the same. */
const weights = (tokens: string[]): number[] => {
	const w = tokens.map(paceWeight);
	return w.some((x) => x > 0) ? w : w.map(() => 1);
};

/**
 * The costs tokensPerRun weighs (no unit; only their sizes against each other matter).
 * A run's fit is the squared natural log of (its measured length / the time its tokens would take at the file's
 * average pace): 0.03 for a run 20% off pace, 0.16 for 50% off, 0.48 for a run twice as slow or as fast. A short run
 * counts less (one emphasised word is often slow): its fit is scaled by weight / (weight + shortRun), and `shortRun`
 * is about two words.
 * A pause right after a full stop costs nothing. `midClause` is what a pause INSIDE a clause costs and `comma` what a
 * pause after a comma, a colon or a dash costs (a voice stops longer at a full stop, so a long pause goes to the full
 * stop when both would fit); both are charged in full for a pause of `pauseFull` seconds or more and not at all at
 * `pauseFrom`. `leanBefore` is added when the word before the pause leans on the next one ("the", "of", "your":
 * text/phrasing.ts). `emptyRun` is a run left without a word (only when there are fewer words than runs).
 */
export const SPREAD_COST = {midClause: 0.5, comma: 0.1, leanBefore: 0.1, pauseFrom: 0.1, pauseFull: 0.35, shortRun: 14, emptyRun: 1} as const;

const cleanRuns = (runs: Span[]): Span[] => runs.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);

/**
 * How many spoken tokens each speech run holds, in order (pure; the counts add up to tokens.length).
 *
 * Every split of the tokens over the runs is scored and the cheapest one wins (dynamic programming):
 *  - fit: how far each run's length is from the time its tokens would take at the file's average pace (paceWeight),
 *    as a ratio, so a 1.4 s run that would have to hold 1.9 s of words weighs more than a 3.1 s run that would have
 *    to hold 3.6 s;
 *  - pauses: a pause right after a full stop costs nothing, after a comma a little, inside a clause a lot
 *    (SPREAD_COST), each scaled by the pause's length, plus SPREAD_COST.leanBefore after a leaning word.
 *    Pace changes from phrase to phrase and a word's length is a guess, so a run's fit alone is not reliable to one
 *    word: the clause cost is set so a long pause goes to a full stop or a comma unless a run would be about twice
 *    off pace.
 * Every run holds at least one token when there are enough tokens; with fewer tokens than runs the spare runs stay
 * empty. One run takes everything.
 */
export const tokensPerRun = (tokens: string[], runs: Span[]): number[] => {
	const rs = cleanRuns(runs);
	const n = tokens.length;
	const R = rs.length;
	if (!R) return [];
	if (R === 1 || !n) return rs.map((_, r) => (r === 0 ? n : 0));
	const total = rs.reduce((s, r) => s + (r.end - r.start), 0);
	const pre = [0];
	for (const w of weights(tokens)) pre.push(pre[pre.length - 1] + w);
	const perUnit = total / pre[n];
	const fit = (r: number, c0: number, c1: number): number => {
		const k = pre[c1] - pre[c0];
		if (!(k > 0)) return SPREAD_COST.emptyRun;
		const off = Math.log((rs[r].end - rs[r].start) / (k * perUnit));
		return (off * off * k) / (k + SPREAD_COST.shortRun);
	};
	/** the pause before run r falls after token c - 1 */
	const cut = (r: number, c: number): number => {
		if (c <= 0 || c >= n || endsSentence(tokens[c - 1])) return 0;
		const pause = rs[r].start - rs[r - 1].end;
		const strength = Math.min(1, Math.max(0, (pause - SPREAD_COST.pauseFrom) / (SPREAD_COST.pauseFull - SPREAD_COST.pauseFrom)));
		if (endsClause(tokens[c - 1])) return SPREAD_COST.comma * strength;
		return SPREAD_COST.midClause * strength + (leansNext(tokens[c - 1], 'en') ? SPREAD_COST.leanBefore : 0);
	};
	const min1 = n >= R ? 1 : 0; // every run holds a word when there are enough words
	// best[r][c]: the cheapest way to give the first c tokens to runs 0..r; back[r][c]: where run r started
	const best: number[][] = Array.from({length: R}, () => new Array<number>(n + 1).fill(Infinity));
	const back: number[][] = Array.from({length: R}, () => new Array<number>(n + 1).fill(-1));
	for (let c = min1; c <= n; c++) best[0][c] = fit(0, 0, c);
	for (let r = 1; r < R; r++) {
		for (let c = min1 * (r + 1); c <= n; c++) {
			for (let c0 = min1 * r; c0 <= c - min1; c0++) {
				if (best[r - 1][c0] === Infinity) continue;
				const v = best[r - 1][c0] + cut(r, c0) + fit(r, c0, c);
				if (v < best[r][c] - 1e-9) {
					best[r][c] = v;
					back[r][c] = c0;
				}
			}
		}
	}
	const counts = new Array<number>(R).fill(0);
	let c = n;
	for (let r = R - 1; r >= 1; r--) {
		const c0 = back[r][c];
		counts[r] = c - c0;
		c = c0;
	}
	counts[0] = c;
	return counts;
};

/** Where one pause of a narration file fell among its spoken tokens: after a full stop, after a comma, or inside a clause. */
export type PauseCut = {after: string; before: string; pauseSec: number; at: 'sentence' | 'clause' | 'inside'};

/**
 * The pauses of a file as tokensPerRun placed them, in order (pure; for the report). A pause placed `inside` a clause
 * rests on the run lengths alone, so it is the place to look at first when a caption seems early or late.
 * A pause next to a run left empty (fewer tokens than runs) has no word on one side and is left out.
 */
export const pauseCuts = (tokens: string[], runs: Span[]): PauseCut[] => {
	const rs = cleanRuns(runs);
	const counts = tokensPerRun(tokens, rs);
	const out: PauseCut[] = [];
	let c = 0;
	for (let r = 1; r < rs.length; r++) {
		c += counts[r - 1];
		if (!counts[r - 1] || !counts[r]) continue;
		const prev = tokens[c - 1];
		out.push({after: prev, before: tokens[c], pauseSec: +(rs[r].start - rs[r - 1].end).toFixed(3), at: endsSentence(prev) ? 'sentence' : endsClause(prev) ? 'clause' : 'inside'});
	}
	return out;
};

/** Spoken tokens laid over the speech runs (seconds, file time): each run's own tokens share that run by pace weight. */
export const spreadSpoken = (tokens: string[], runs: Span[]): Span[] => {
	const rs = cleanRuns(runs);
	if (!tokens.length) return [];
	if (!rs.length) throw new Error('no speech found in the narration file');
	const counts = tokensPerRun(tokens, rs);
	const out: Span[] = [];
	let i = 0;
	counts.forEach((k, r) => {
		const wts = weights(tokens.slice(i, i + k));
		const W = wts.reduce((a, b) => a + b, 0);
		const len = rs[r].end - rs[r].start;
		let c = 0;
		for (const w of wts) {
			const start = rs[r].start + (len * c) / W;
			c += w;
			out.push({start, end: rs[r].start + (len * c) / W});
		}
		i += k;
	});
	return out;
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
			const ws = weights(written.slice(w0, wn));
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

/**
 * A shot's caption pages, kept inside the shot (pure). A page ends with the shot at the latest. A page that would come
 * up before the shot, or less than one frame into it, comes up on the shot's first frame: the voice starts a few
 * hundredths of a second into its file, so a first page due 3 ms after a cut used to miss that frame and leave a
 * one-frame hole in the captions at the cut (found in review, 2026-12-03). Both edges are whole milliseconds at or
 * just under the frame's own time, so a rounding error in a frame's time can neither hide a page on its first frame
 * nor hold it into the next shot. A page due exactly one frame in sits on the edge of the test: where a frame is not a
 * whole number of milliseconds (30 fps), rounding decides, and the page may come up one frame early.
 */
export const pagesInShot = <P extends {startMs: number; endMs: number}>(pages: P[], shotStartMs: number, shotEndMs: number, frameMs: number): P[] => {
	const from = Math.floor(shotStartMs);
	const to = Math.floor(shotEndMs);
	return pages.map((p) => ({...p, startMs: p.startMs - shotStartMs < frameMs ? from : p.startMs, endMs: Math.min(to, p.endMs)}));
};
