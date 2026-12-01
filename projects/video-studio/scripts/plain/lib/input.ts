/**
 * Read what the viewer hears and sees from a show storyboard (a content folder with storyboard.json) or a Short
 * script.json (the shortkit shape). Reads only the given path.
 *
 * Each unit (scene or shot) has two sides. `text` is what the captions show (figures in digits): it is used for word
 * counts, figures and reading level. `spoken` is what the viewer hears: unexplained terms are looked for in both, so a
 * word that is only in the spoken line is still checked.
 * Storyboard: `text` is the narration's display side (src/episode/markup.ts displayText: `{display|spoken}` -> display,
 * `[src:id]` removed) and `spoken` its spoken side (spokenText); its on-screen text is every string under `onScreen`.
 * Short script: `text` is the shot's `text` (else `spoken`), `spoken` is its `spoken` (else `text`); its on-screen text
 * is `onScreen.headline` and `onScreen.detail`.
 * The file is parsed strictly (decision D10, scripts/news/lib/strict-json.ts): a repeated key is bad input.
 * Outlet names (storyboard `sources[].publisher` and the outlet part of each source title; script `sources[].label`)
 * are collected so a term inside an outlet's name is never a finding.
 */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {displayText, MarkupError, spokenText} from '../../../src/episode/markup.ts';
import {parseStrictJson} from '../../news/lib/strict-json.ts';

export type Unit = {id: string; text: string; spoken: string; onScreen: string[]};
export type ScriptInput = {kind: 'storyboard' | 'short-script'; file: string; units: Unit[]; outlets: string[]};

export class InputError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** "examplewire.news article, 2026-11-06" -> "examplewire.news"; "Example Tracker record" -> "Example Tracker". */
export const outletOf = (label: string): string =>
	label
		.replace(/\s*[,(·]\s*\d{4}.*$/, '')
		.replace(/\s+(?:article|record|post|post-mortem|report|page|blog|filing|release|statement|thread|data|tracker|listing|entry)s?$/i, '')
		.trim();

const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObj(v) ? Object.values(v).flatMap(strings) : []);

const uniq = (xs: string[]): string[] => [...new Set(xs.map((x) => x.trim()).filter((x) => x.length >= 3))];

export const fromStoryboard = (raw: Record<string, unknown>, file: string): ScriptInput => {
	if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) throw new InputError(`${file}: "scenes" missing or empty`);
	const units = raw.scenes.map((s, i): Unit => {
		if (!isObj(s)) throw new InputError(`${file}: scenes[${i}] is not an object`);
		const id = isStr(s.id) ? s.id : `scenes[${i}]`;
		if (typeof s.narration !== 'string') throw new InputError(`${file}: ${id}: "narration" must be text`);
		let text: string;
		let spoken: string;
		try {
			text = displayText(s.narration);
			spoken = spokenText(s.narration);
		} catch (e) {
			if (e instanceof MarkupError) throw new InputError(`${file}: ${id}: narration markup: ${e.message}`);
			throw e;
		}
		return {id, text, spoken, onScreen: strings(s.onScreen)};
	});
	const sources = Array.isArray(raw.sources) ? raw.sources.filter(isObj) : [];
	const outlets = uniq(sources.flatMap((s) => [isStr(s.publisher) ? s.publisher : '', isStr(s.title) ? outletOf(s.title) : '']));
	return {kind: 'storyboard', file, units, outlets};
};

export const fromShortScript = (raw: Record<string, unknown>, file: string): ScriptInput => {
	if (!Array.isArray(raw.shots) || raw.shots.length === 0) throw new InputError(`${file}: "shots" missing or empty`);
	const units = raw.shots.map((s, i): Unit => {
		if (!isObj(s)) throw new InputError(`${file}: shots[${i}] is not an object`);
		const id = isStr(s.id) ? s.id : `shots[${i}]`;
		const text = isStr(s.text) ? s.text : isStr(s.spoken) ? s.spoken : null;
		const spoken = isStr(s.spoken) ? s.spoken : text;
		if (text === null || spoken === null) throw new InputError(`${file}: ${id}: needs "spoken" (or "text")`);
		const o = isObj(s.onScreen) ? s.onScreen : {};
		return {id, text: text.trim(), spoken: spoken.trim(), onScreen: [o.headline, o.detail].filter(isStr)};
	});
	const sources = Array.isArray(raw.sources) ? raw.sources.filter(isObj) : [];
	const outlets = uniq(sources.flatMap((s) => (isStr(s.label) ? [outletOf(s.label)] : [])));
	return {kind: 'short-script', file, units, outlets};
};

/** A script with no spoken or shown words (an unfilled skeleton) is bad input, never "no errors". */
export const requireWords = (input: ScriptInput): ScriptInput => {
	if (!input.units.some((u) => /[\p{L}\p{N}]/u.test(u.text) || /[\p{L}\p{N}]/u.test(u.spoken))) throw new InputError(`${input.file}: nothing to check: no spoken words`);
	return input;
};

/** A content folder (its storyboard.json) or a JSON file: a storyboard (has scenes) or a Short script (has shots). */
export const loadInput = (path: string): ScriptInput => {
	if (!path || !existsSync(path)) throw new InputError(`not found: ${path}`);
	const file = statSync(path).isDirectory() ? join(path, 'storyboard.json') : path;
	if (!existsSync(file)) throw new InputError(`no storyboard.json in ${path}`);
	const parsed = parseStrictJson(readFileSync(file));
	if (!parsed.ok) throw new InputError(`${file}: not strict JSON (${parsed.problem})`);
	const raw = parsed.value;
	if (!isObj(raw)) throw new InputError(`${file}: not a JSON object`);
	const input = Array.isArray(raw.scenes) ? fromStoryboard(raw, file) : Array.isArray(raw.shots) ? fromShortScript(raw, file) : null;
	if (input) return requireWords(input);
	throw new InputError(`${file}: neither a storyboard ("scenes") nor a Short script ("shots")`);
};
