/**
 * The reviewed word list (scripts/plain/glossary.json): validation and the compiled matchers (pure).
 */
import {maskAll, norm, phraseRe} from './text.ts';

export type GlossaryEntry = {term: string; aliases: string[]; plain: string; short?: string; explainers: string[]; note?: string; skip?: string[]};
export type Glossary = {version: number; terms: GlossaryEntry[]};

export type CompiledTerm = {index: number; entry: GlossaryEntry; explainers: RegExp[]};
export type CompiledForm = {term: number; form: string; re: RegExp};
export type Compiled = {terms: CompiledTerm[]; forms: CompiledForm[]; skips: RegExp[]};

export class GlossaryError extends Error {}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

/** Check the shape of glossary.json and that no spelling belongs to two terms. Throws GlossaryError. */
export const parseGlossary = (raw: unknown): Glossary => {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new GlossaryError('glossary: not a JSON object');
	const r = raw as Record<string, unknown>;
	if (!Array.isArray(r.terms) || r.terms.length === 0) throw new GlossaryError('glossary: "terms" must be a non-empty list');
	const seen = new Map<string, string>();
	const terms = r.terms.map((t, i): GlossaryEntry => {
		const w = `glossary terms[${i}]`;
		if (typeof t !== 'object' || t === null || Array.isArray(t)) throw new GlossaryError(`${w}: not an object`);
		const e = t as Record<string, unknown>;
		if (!isStr(e.term)) throw new GlossaryError(`${w}: "term" missing`);
		if (!isStrList(e.aliases)) throw new GlossaryError(`${w} (${e.term}): "aliases" must be a list of text`);
		if (!isStr(e.plain)) throw new GlossaryError(`${w} (${e.term}): "plain" missing`);
		if (!isStrList(e.explainers) || e.explainers.length === 0) throw new GlossaryError(`${w} (${e.term}): "explainers" must be a non-empty list of text`);
		if (e.short !== undefined && !isStr(e.short)) throw new GlossaryError(`${w} (${e.term}): "short" must be text`);
		if (e.note !== undefined && !isStr(e.note)) throw new GlossaryError(`${w} (${e.term}): "note" must be text`);
		if (e.skip !== undefined && !isStrList(e.skip)) throw new GlossaryError(`${w} (${e.term}): "skip" must be a list of text`);
		for (const f of [e.term, ...e.aliases]) {
			const k = norm(f).replace(/[\s-]+/g, ' ').trim();
			if (seen.has(k)) throw new GlossaryError(`${w} (${e.term}): "${f}" is already listed under "${seen.get(k)}"`);
			seen.set(k, e.term);
		}
		return {term: e.term, aliases: e.aliases, plain: e.plain, ...(e.short ? {short: e.short as string} : {}), explainers: e.explainers, ...(e.note ? {note: e.note as string} : {}), ...(e.skip ? {skip: e.skip as string[]} : {})};
	});
	return {version: typeof r.version === 'number' ? r.version : 1, terms};
};

/** Matchers: every spelling (plural too), longest first, so "hot wallet" is found before "wallet". */
export const compileGlossary = (g: Glossary): Compiled => {
	const terms = g.terms.map((entry, index): CompiledTerm => ({index, entry, explainers: [...entry.explainers, entry.plain, ...(entry.short ? [entry.short] : [])].map((x) => phraseRe(x, true))}));
	const forms = g.terms
		.flatMap((e, term) => [e.term, ...e.aliases].map((form) => ({term, form, re: phraseRe(form, true)})))
		.sort((a, b) => b.form.length - a.form.length);
	const skips = g.terms.flatMap((e) => (e.skip ?? []).map((s) => phraseRe(s, false)));
	return {terms, forms, skips};
};

export type TermHit = {term: number; start: number; end: number; text: string};

/**
 * Glossary terms in a text (already normalised and with outlet names masked). Everyday phrases listed under "skip"
 * are masked first; a longer spelling masks the shorter ones inside it. Returns the hits and the text with every hit
 * masked (so an explainer is never found inside the term itself).
 */
export const findTerms = (text: string, c: Compiled): {hits: TermHit[]; masked: string} => {
	let masked = text;
	for (const re of c.skips) masked = maskAll(masked, re);
	const hits: TermHit[] = [];
	for (const f of c.forms) {
		for (const m of masked.matchAll(f.re)) {
			hits.push({term: f.term, start: m.index, end: m.index + m[0].length, text: text.slice(m.index, m.index + m[0].length)});
			masked = masked.slice(0, m.index) + ' '.repeat(m[0].length) + masked.slice(m.index + m[0].length);
		}
	}
	return {hits: hits.sort((a, b) => a.start - b.start), masked};
};

/** Does `text` (normalised, terms masked) carry one of the term's explainers, its plain wording or its short wording? */
export const explains = (text: string, t: CompiledTerm): boolean => t.explainers.some((re) => {
	re.lastIndex = 0;
	return re.test(text);
});
