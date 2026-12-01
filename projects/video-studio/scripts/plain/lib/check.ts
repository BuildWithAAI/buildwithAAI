/**
 * The plain-words findings (pure). Owner rule, 2026-12-01: explain what is going on in simple words, for people who
 * have never used crypto, and give them ways to understand it.
 *
 *   P1 unexplained-term  error    a glossary term is heard (spoken side) or shown in the captions (display side) and
 *                                 nothing explains it nearby (same sentence, next sentence, the same scene's or shot's
 *                                 on-screen text) and it was not explained earlier
 *   P2 long-sentence     warning  more than 18 words; error above 26
 *   P3 dense-figures     warning  more than two figures in one sentence
 *   P4 reading-level     warning  Flesch-Kincaid grade of the whole narration above 8.0 (syllables are a heuristic)
 *   P5 no-reason-to-care warning  no sentence speaks to the viewer ("you", "your")
 */
import {compileGlossary, explains, findTerms, type Compiled, type Glossary} from './glossary.ts';
import type {ScriptInput} from './input.ts';
import {addressesViewer, escapeRe, figures, fkGrade, maskAll, norm, splitSentences, wordCount} from './text.ts';

export const LIMITS = {wordsWarn: 18, wordsError: 26, figures: 2, grade: 8.0} as const;

export type Code = 'P1' | 'P2' | 'P3' | 'P4' | 'P5';
export const NAMES: Record<Code, string> = {P1: 'unexplained-term', P2: 'long-sentence', P3: 'dense-figures', P4: 'reading-level', P5: 'no-reason-to-care'};

export type Finding = {code: Code; name: string; level: 'error' | 'warning'; where: string; sentence: string | null; term?: string; heard?: string; plain: string; message: string};
export type Report = {
	tool: 'plain-words-check';
	rule: string;
	input: {path: string; kind: ScriptInput['kind']};
	stats: {units: number; sentences: number; words: number; grade: number};
	findings: Finding[];
	errors: number;
	warnings: number;
	exit: 0 | 1;
};

export const RULE = 'Owner, 2026-12-01: explanations need to be simple so enough people can understand, and give them ways to understand it.';

type Sent = {unit: number; text: string; scan: string};

/** Words in a wording, counted at spaces. */
const nWords = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** The wording a P1 message suggests: the entry's `short` (eight words or fewer), else its `plain` when that is short. */
export const suggestion = (e: {plain: string; short?: string}): string | null => e.short ?? (nWords(e.plain) <= 8 ? e.plain : null);

const outletMask = (outlets: string[]): RegExp | null => {
	if (!outlets.length) return null;
	// "examplewire.news" is also heard as "examplewire news" (the spoken side)
	const forms = [...new Set(outlets.flatMap((o) => [o, o.replace(/\./g, ' ')]))];
	const alts = forms.sort((a, b) => b.length - a.length).map((o) => norm(o).trim().split(/\s+/).map(escapeRe).join('\\s+'));
	return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})(?:'s)?(?![\\p{L}\\p{N}])`, 'giu');
};

export const checkScript = (input: ScriptInput, glossary: Glossary, compiled: Compiled = compileGlossary(glossary)): Report => {
	const findings: Finding[] = [];
	const outletRe = outletMask(input.outlets);
	const prep = (s: string) => (outletRe ? maskAll(norm(s), outletRe) : norm(s));

	const sents: Sent[] = input.units.flatMap((u, unit) => splitSentences(u.text).map((text) => ({unit, text, scan: prep(text)})));
	// What the viewer hears: the spoken side, judged for terms only (a figure there is spelled out).
	const heardSents: Sent[] = input.units.flatMap((u, unit) => splitSentences(u.spoken).map((text) => ({unit, text, scan: prep(text)})));
	const screens = input.units.map((u) => u.onScreen.map((t) => findTerms(prep(t), compiled).masked));

	// P1: unit by unit, the caption side then the spoken side; a term explained once stays explained.
	const explained = new Set<number>();
	const reported = new Set<string>();
	const judge = (list: Sent[], unit: number) => {
		const scans = list.map((s) => (s.unit === unit || s.unit === unit + 1 ? findTerms(s.scan, compiled) : null));
		list.forEach((s, g) => {
			if (s.unit !== unit) return;
			const {hits, masked} = scans[g]!;
			for (const h of hits) {
				if (explained.has(h.term)) continue;
				const t = compiled.terms[h.term];
				const next = list[g + 1] && scans[g + 1] ? scans[g + 1]!.masked : '';
				if (explains(masked, t) || (next && explains(next, t)) || screens[s.unit].some((x) => explains(x, t))) {
					explained.add(h.term);
					continue;
				}
				const heard = s.scan.length === s.text.length ? s.text.slice(h.start, h.end) : h.text;
				const key = `${s.unit}:${h.term}`;
				if (reported.has(key)) continue;
				reported.add(key);
				const say = suggestion(t.entry);
				findings.push({
					code: 'P1',
					name: NAMES.P1,
					level: 'error',
					where: input.units[s.unit].id,
					sentence: s.text,
					term: t.entry.term,
					heard,
					plain: t.entry.plain,
					message: `"${heard}" is not explained where the viewer hears it. Explain it where it is first heard (the same sentence or the next, or on screen), as briefly as stays true (aim for eight words)${say ? `, e.g. "${t.entry.term}, ${say}"` : ''}. It means: ${t.entry.plain}.${t.entry.note ? ` Note: ${t.entry.note}` : ''}`,
				});
			}
		});
	};
	input.units.forEach((_, unit) => {
		judge(sents, unit);
		judge(heardSents, unit);
	});

	// P2, P3
	for (const s of sents) {
		const n = wordCount(s.text);
		if (n > LIMITS.wordsWarn) {
			const level = n > LIMITS.wordsError ? 'error' : 'warning';
			findings.push({code: 'P2', name: NAMES.P2, level, where: input.units[s.unit].id, sentence: s.text, plain: 'One idea per sentence: split it in two.', message: `${n} words (at most ${LIMITS.wordsWarn}; above ${LIMITS.wordsError} is an error).`});
		}
		const f = figures(s.text);
		if (f.length > LIMITS.figures) findings.push({code: 'P3', name: NAMES.P3, level: 'warning', where: input.units[s.unit].id, sentence: s.text, plain: 'Keep one or two figures in a sentence; move the rest on screen, to their own sentence, or cut them.', message: `${f.length} figures in one sentence: ${f.join('; ')}.`});
	}

	// P4, P5
	const all = sents.map((s) => s.text);
	const grade = Math.round(fkGrade(all) * 10) / 10;
	if (grade > LIMITS.grade) findings.push({code: 'P4', name: NAMES.P4, level: 'warning', where: 'whole script', sentence: null, plain: 'Shorter sentences and everyday words.', message: `Reading level (a school grade, Flesch-Kincaid, from a rough syllable count) is ${grade.toFixed(1)}; the target is ${LIMITS.grade.toFixed(1)} or lower.`});
	if (!all.some(addressesViewer)) findings.push({code: 'P5', name: NAMES.P5, level: 'warning', where: 'whole script', sentence: null, plain: 'Say once why it matters to an ordinary person: "If you ...", "Your ...".', message: 'No sentence speaks to the viewer ("you", "your").'});

	const order: Record<Code, number> = {P1: 1, P2: 2, P3: 3, P4: 4, P5: 5};
	const unitOrder = new Map(input.units.map((u, i) => [u.id, i]));
	findings.sort((a, b) => (unitOrder.get(a.where) ?? 1e9) - (unitOrder.get(b.where) ?? 1e9) || order[a.code] - order[b.code]);
	const errors = findings.filter((f) => f.level === 'error').length;
	return {
		tool: 'plain-words-check',
		rule: RULE,
		input: {path: input.file, kind: input.kind},
		stats: {units: input.units.length, sentences: sents.length, words: all.reduce((a, s) => a + wordCount(s), 0), grade},
		findings,
		errors,
		warnings: findings.length - errors,
		exit: errors ? 1 : 0,
	};
};
