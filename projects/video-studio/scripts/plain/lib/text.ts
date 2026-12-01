/**
 * Text helpers for the plain-words check (pure): sentence splitting, word and figure counts, a syllable heuristic,
 * the Flesch-Kincaid grade, whole-word phrase matching and masking. No file access.
 */

/** Lower case, straight quotes, single spaces. Keeps the length of the text unless spaces collapse. */
export const norm = (s: string): string =>
	s
		.replace(/[‘’ʼ]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[‐-–]/g, '-')
		.toLowerCase();

const ESC = /[.*+?^${}()|[\]\\]/g;
export const escapeRe = (s: string): string => s.replace(ESC, '\\$&');

const L = '[\\p{L}\\p{N}]';

/**
 * A whole-word, case-insensitive pattern for a phrase. Spaces and hyphens inside the phrase match either.
 * With `plural`, the last word also matches its plural ("mixer" -> "mixers", "suspension" -> "suspensions",
 * "liquidity" -> "liquidities").
 */
export const phraseSource = (phrase: string, plural: boolean): string => {
	const words = norm(phrase)
		.trim()
		.split(/[\s-]+/)
		.filter(Boolean);
	if (!words.length) throw new Error(`empty phrase: ${JSON.stringify(phrase)}`);
	const parts = words.map(escapeRe);
	if (plural) {
		const last = words[words.length - 1];
		if (/[^aeiou]y$/.test(last)) parts[parts.length - 1] = `${escapeRe(last.slice(0, -1))}(?:y|ies)`;
		else if (/[a-z]$/.test(last)) parts[parts.length - 1] = `${escapeRe(last)}(?:s|es)?`;
	}
	const head = /^[\p{L}\p{N}]/u.test(words[0]) ? `(?<!${L})` : '';
	const tail = /[\p{L}\p{N}]$/u.test(words[words.length - 1]) ? `(?!${L})` : '';
	return `${head}${parts.join('[\\s-]+')}${tail}`;
};

export const phraseRe = (phrase: string, plural: boolean): RegExp => new RegExp(phraseSource(phrase, plural), 'giu');

/** Replace [start, end) with spaces, keeping every other index where it was. */
export const maskSpan = (s: string, start: number, end: number): string => s.slice(0, start) + ' '.repeat(end - start) + s.slice(end);

/** Mask every match of `re` in `s` (already normalised). */
export const maskAll = (s: string, re: RegExp): string => {
	let out = s;
	for (const m of s.matchAll(re)) out = maskSpan(out, m.index, m.index + m[0].length);
	return out;
};

/** Words that end a sentence only when followed by a lower-case word, never before a capital. */
const ABBREV = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'vs', 'inc', 'ltd', 'co', 'corp', 'jr', 'sr', 'no', 'e.g', 'i.e', 'etc', 'approx']);

/**
 * Split display text into sentences. A sentence ends at . ! ? or … followed by white space (or the end), so "$6.36",
 * "examplewire.news" and "1,400" never split. "U.S." and listed abbreviations never end a sentence.
 */
export const splitSentences = (text: string): string[] => {
	const out: string[] = [];
	const t = text.replace(/\s+/g, ' ').trim();
	let start = 0;
	for (let i = 0; i < t.length; i++) {
		const ch = t[i];
		if (!/[.!?…]/.test(ch)) continue;
		let j = i + 1;
		while (j < t.length && /["')\]”’.!?…]/.test(t[j])) j++;
		if (j < t.length && t[j] !== ' ') continue;
		if (ch === '.') {
			const before = t.slice(start, i).split(' ').pop() ?? '';
			const w = before.toLowerCase().replace(/^["'(\[]+/, '');
			if (ABBREV.has(w) || /^(?:[a-z]\.)+[a-z]$/i.test(before)) continue;
		}
		const s = t.slice(start, j).trim();
		if (s) out.push(s);
		start = j + 1;
		i = j;
	}
	const rest = t.slice(start).trim();
	if (rest) out.push(rest);
	return out;
};

/** Words: white-space tokens with a letter or digit. "$6.36 billion" is two words. */
export const wordsOf = (s: string): string[] => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
export const wordCount = (s: string): number => wordsOf(s).length;

const NUM_WORDS = new Set([
	'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
	'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million', 'billion', 'trillion', 'point', 'percent',
]);
/** "November 24", "Oct. 3rd": a date, not a figure. */
const MONTH_DAY = /\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?)\s+\d{1,2}(?:st|nd|rd|th)?\b/gi;
const SCALE = new Set(['hundred', 'thousand', 'million', 'billion', 'trillion', 'point', 'percent']);

/**
 * Figures in a sentence: every number written in digits (an amount with its scale word is one figure; a bare year and
 * an ISO date are not counted), plus every run of number words that holds a scale word ("two hundred forty-seven
 * million dollars" is one figure, as a spoken-only line writes it).
 */
export const figures = (s: string): string[] => {
	const t = s.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ').replace(MONTH_DAY, '$1');
	const out: string[] = [];
	const digitRe = /(?<![\p{L}\p{N}.,])[$€£]?\d[\d,]*(?:\.\d+)?(?:\s*(?:%|percent\b|billion\b|million\b|thousand\b|trillion\b)|[kmbKMB](?![\p{L}]))?/gu;
	let rest = t;
	for (const m of t.matchAll(digitRe)) {
		const f = m[0].trim();
		rest = maskSpan(rest, m.index, m.index + m[0].length);
		if (/^(?:19|20)\d\d$/.test(f)) continue;
		out.push(f);
	}
	let run: string[] = [];
	const flush = () => {
		if (run.some((w) => SCALE.has(w))) out.push(run.join(' '));
		run = [];
	};
	for (const raw of rest.toLowerCase().split(/\s+/)) {
		const w = raw.replace(/^[^a-z]+|[^a-z-]+$/g, '');
		const parts = w.split('-');
		if (w && parts.every((p) => NUM_WORDS.has(p))) run.push(w);
		else if (w === 'and' && run.length) run.push(w);
		else {
			if (run[run.length - 1] === 'and') run.pop();
			flush();
		}
		if (/[.,;:!?]$/.test(raw)) flush();
	}
	flush();
	return out;
};

/**
 * Syllables of one word: a HEURISTIC (vowel groups, a silent final "e", acronyms read letter by letter, a figure as
 * two). Good enough for a reading-level warning, not for anything finer.
 */
export const syllables = (word: string): number => {
	const raw = word.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, '');
	if (!raw) return 0;
	if (/\d/.test(raw)) return 2;
	if (/^[A-Z]{2,5}s?$/.test(raw)) return [...raw.replace(/s$/, '')].reduce((n, c) => n + (c === 'W' ? 3 : 1), 0);
	const w = raw.toLowerCase().replace(/[^a-z]/g, '');
	if (!w) return 1;
	if (w.length <= 3) return 1;
	const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
	const groups = trimmed.match(/[aeiouy]{1,2}/g);
	return Math.max(1, groups ? groups.length : 1);
};

/** Flesch-Kincaid grade of a list of sentences (0 when there are no words). */
export const fkGrade = (sentences: string[]): number => {
	const ws = sentences.flatMap(wordsOf);
	const n = sentences.filter((s) => wordCount(s) > 0).length;
	if (!ws.length || !n) return 0;
	const syl = ws.reduce((a, w) => a + syllables(w), 0);
	return 0.39 * (ws.length / n) + 11.8 * (syl / ws.length) - 15.59;
};

/** Does the sentence speak to the viewer? A "you" inside double quotation marks is someone else's words, not Zoo's. */
export const addressesViewer = (s: string): boolean =>
	/(?<![\p{L}])(?:you|your|yours|yourself|you're|you've|you'll|you'd)(?![\p{L}])/iu.test(norm(s).replace(/"[^"]*"/g, ' '));
