/**
 * Strict JSON (decision D10): the one parser every reader of a public file uses (check-public, the news gate, the
 * daily's and the weekly's readers). JSON.parse keeps only the LAST value of a repeated key, so a check of the parsed
 * value would never see an earlier one that the committed bytes still carry. Strict means, for the whole document at
 * any depth: no repeated key in one object (compared after escapes are decoded), nothing but white space after the
 * document, no byte-order mark, valid UTF-8 only, no NaN, Infinity or -Infinity (nor a number too large to be finite),
 * no lone surrogate. A problem names the rule and, for a key, the key and its path; never a value.
 * The value returned equals JSON.parse's on the same text (a test compares them on every committed public file).
 */
import {readFileSync} from 'node:fs';

export type StrictJson = {ok: true; value: unknown} | {ok: false; problem: string};

class Refusal extends Error {}

const ascii = (s: string): string => JSON.stringify(s).replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
/** A key as it is printed: JSON-escaped, ASCII only, cut to 60 characters. */
const shown = (k: string): string => {
	const s = ascii(k);
	return s.length > 60 ? `${s.slice(0, 56)}..."` : s;
};
const step = (path: string, k: string): string => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? `${path}.${k}` : `${path}[${shown(k)}]`);
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const ESCAPES: Record<string, string> = {'"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t'};

const parseText = (text: string): unknown => {
	let i = 0;
	const fail = (what: string): never => {
		throw new Refusal(`${what} (at character ${i})`);
	};
	const ws = () => {
		while (i < text.length && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i++;
	};
	const str = (path: string): string => {
		i++; // the opening quote
		let out = '';
		for (;;) {
			if (i >= text.length) fail('not valid JSON: an unterminated string');
			const c = text[i];
			if (c === '"') break;
			if (c.charCodeAt(0) < 0x20) fail('not valid JSON: a control character inside a string');
			if (c !== '\\') {
				out += c;
				i++;
				continue;
			}
			const e = text[i + 1];
			if (e === 'u') {
				const hex = text.slice(i + 2, i + 6);
				if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('not valid JSON: a bad \\u escape');
				out += String.fromCharCode(parseInt(hex, 16));
				i += 6;
			} else if (e !== undefined && e in ESCAPES) {
				out += ESCAPES[e];
				i += 2;
			} else fail('not valid JSON: a bad escape');
		}
		i++; // the closing quote
		if (LONE_SURROGATE.test(out)) throw new Refusal(`a lone surrogate at ${path}`);
		return out;
	};
	const value = (path: string): unknown => {
		ws();
		const c = text[i];
		if (c === '{') {
			i++;
			const obj: Record<string, unknown> = {};
			const seen = new Set<string>();
			ws();
			if (text[i] === '}') {
				i++;
				return obj;
			}
			for (;;) {
				ws();
				if (text[i] !== '"') fail('not valid JSON: a key must be a string');
				const k = str(`${path} (a key)`);
				const kp = step(path, k);
				if (seen.has(k)) throw new Refusal(`repeated key ${shown(k)} at ${kp} (a parser keeps only the last value)`);
				seen.add(k);
				ws();
				if (text[i] !== ':') fail('not valid JSON: expected ":"');
				i++;
				// defineProperty: a "__proto__" key is an own property, as JSON.parse makes it
				Object.defineProperty(obj, k, {value: value(kp), enumerable: true, writable: true, configurable: true});
				ws();
				if (text[i] === ',') {
					i++;
					continue;
				}
				if (text[i] === '}') {
					i++;
					return obj;
				}
				fail('not valid JSON: expected "," or "}"');
			}
		}
		if (c === '[') {
			i++;
			const arr: unknown[] = [];
			ws();
			if (text[i] === ']') {
				i++;
				return arr;
			}
			for (;;) {
				arr.push(value(`${path}[${arr.length}]`));
				ws();
				if (text[i] === ',') {
					i++;
					continue;
				}
				if (text[i] === ']') {
					i++;
					return arr;
				}
				fail('not valid JSON: expected "," or "]"');
			}
		}
		if (c === '"') return str(path);
		for (const [word, v] of [['true', true], ['false', false], ['null', null]] as const)
			if (text.startsWith(word, i)) {
				i += word.length;
				return v;
			}
		if (/^-?(?:NaN|Infinity)/.test(text.slice(i, i + 9))) fail(`NaN, Infinity or -Infinity at ${path}`);
		NUMBER.lastIndex = i;
		const m = NUMBER.exec(text);
		if (!m) fail('not valid JSON: unexpected character');
		const n = Number(m![0]);
		if (!Number.isFinite(n)) fail(`a number too large to be finite at ${path}`);
		i += m![0].length;
		return n;
	};
	const v = value('$');
	ws();
	if (i < text.length) fail('text after the JSON document');
	return v;
};

/** Parse bytes (a file, a staged blob) or text strictly. */
export const parseStrictJson = (input: Uint8Array | string): StrictJson => {
	let text: string;
	if (typeof input === 'string') text = input;
	else {
		if (input.length >= 3 && input[0] === 0xef && input[1] === 0xbb && input[2] === 0xbf) return {ok: false, problem: 'a byte-order mark at the start'};
		try {
			text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(input);
		} catch {
			return {ok: false, problem: 'not valid UTF-8'};
		}
	}
	if (text.charCodeAt(0) === 0xfeff) return {ok: false, problem: 'a byte-order mark at the start'};
	try {
		return {ok: true, value: parseText(text)};
	} catch (err) {
		if (err instanceof Refusal) return {ok: false, problem: err.message};
		if (err instanceof RangeError) return {ok: false, problem: 'nested too deeply'};
		throw err;
	}
};

/** Read a file strictly; a problem is "<path>: <rule>" on one line. */
export const readStrictJson = (path: string): StrictJson => {
	let buf: Buffer;
	try {
		buf = readFileSync(path);
	} catch (err) {
		return {ok: false, problem: `${path}: cannot be read (${(err as NodeJS.ErrnoException).code ?? 'error'})`};
	}
	const r = parseStrictJson(buf);
	return r.ok ? r : {ok: false, problem: `${path}: ${r.problem}`};
};
