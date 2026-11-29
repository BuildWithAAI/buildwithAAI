/**
 * Decision D10: the strict JSON parser (lib/strict-json.ts) that every reader of a public file uses.
 * - Its value equals JSON.parse's on every committed JSON file under content/ and scripts/news, and on generated
 *   documents (nested values, escapes, surrogate pairs, "__proto__", integer-like keys, -0, exponents).
 * - Each strict rule refuses: a repeated key (top level, nested, written with an escape), text after the document,
 *   a byte-order mark, invalid UTF-8, NaN / Infinity / -Infinity, a number too large to be finite, a lone surrogate.
 * - The news gate refuses a storyboard with a repeated "narration" and never prints the hidden value.
 * Every name here is made up (Tamsel Orvik, Brannoch).
 */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {runGate} from '../lib/run.ts';
import {parseStrictJson} from '../lib/strict-json.ts';

const STUDIO = join(import.meta.dirname, '..', '..', '..');
const SLUG = '2026-11-24-binance';
const HIDDEN = 'Tamsel Orvik of Brannoch lost his savings to this hack.';

const jsonFiles = (dir: string, out: string[] = []): string[] => {
	for (const e of readdirSync(dir)) {
		const p = join(dir, e);
		if (statSync(p).isDirectory()) jsonFiles(p, out);
		else if (e.endsWith('.json')) out.push(p);
	}
	return out;
};

/** A seeded generator of JSON values that exercise the parser's corners. */
const generated = (seed: number, count: number): unknown[] => {
	let s = seed;
	const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
	const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
	const STRINGS = ['', 'plain', 'é ü ß', 'quote " and \\ backslash', 'line\nbreak\ttab', '\u0001\u001f', 'emoji 😀 pair', '\u2028\u2029', '/slash', '__proto__', 'constructor', '0', '10', '-1', ' spaced key '];
	const NUMBERS = [0, -0, 1, -1, 1.5, 1e21, 1e-7, 123456789012345680000, 5e-324, 1.7976931348623157e308, 0.1 + 0.2];
	const value = (depth: number): unknown => {
		const r = rnd();
		if (depth > 4 || r < 0.35) return pick<unknown>([...STRINGS, ...NUMBERS, true, false, null]);
		if (r < 0.65) return Array.from({length: Math.floor(rnd() * 4)}, () => value(depth + 1));
		const o: Record<string, unknown> = {};
		for (let i = Math.floor(rnd() * 5); i > 0; i--) Object.defineProperty(o, pick(STRINGS), {value: value(depth + 1), enumerable: true, writable: true, configurable: true});
		return o;
	};
	return Array.from({length: count}, () => value(0));
};

describe('D10: the strict parser equals JSON.parse', () => {
	it('on every committed JSON file under content/ and scripts/news', () => {
		const files = [...jsonFiles(join(STUDIO, 'content')), ...jsonFiles(join(STUDIO, 'scripts', 'news'))];
		assert.ok(files.length > 20, `${files.length} files`);
		for (const f of files) {
			const bytes = readFileSync(f);
			const r = parseStrictJson(bytes);
			assert.ok(r.ok, `${f}: ${r.ok ? '' : r.problem}`);
			assert.deepStrictEqual(r.value, JSON.parse(bytes.toString('utf8')), f);
		}
	});

	it('on generated documents, compact and indented, and on hand-written escapes and white space', () => {
		const texts = generated(20261129, 400).flatMap((v) => [JSON.stringify(v), JSON.stringify(v, null, 2), JSON.stringify(v, null, '\t')]);
		texts.push(' \t\r\n{"a" : [ 1 , 2e+3 , -0.5E-2 ] , "b":"\\u00e9\\/\\b\\f\\n\\r\\t\\"\\\\" , "c":"\\ud83d\\ude00"}\r\n', '"\\uD83D\\uDE00"', '[]', '{}', '0', '-0', 'null', '1E4', '-12.5e-3');
		for (const t of texts) {
			const r = parseStrictJson(t);
			assert.ok(r.ok, `${t.slice(0, 80)}: ${r.ok ? '' : r.problem}`);
			assert.deepStrictEqual(r.value, JSON.parse(t), t.slice(0, 80));
			assert.deepStrictEqual(parseStrictJson(Buffer.from(t, 'utf8')), r, 'bytes and text agree');
		}
	});

	it('refuses what JSON.parse refuses', () => {
		for (const t of ['', '{', '[1,]', '{"a":1,}', "{'a':1}", '{"a" 1}', '01', '1.', '.5', '+1', '"\\x"', '"\\u12"', '"a\nb"', 'tru', '[1 2]', '{"a":1}}', ' {}'])
			assert.equal(parseStrictJson(t).ok, false, JSON.stringify(t));
	});
});

describe('D10: each strict rule refuses, naming the rule (and a key and its path), never a value', () => {
	const refused = (input: string | Buffer, want: string) => {
		const r = parseStrictJson(input);
		assert.equal(r.ok, false, `accepted: ${String(input).slice(0, 60)}`);
		if (!r.ok) {
			assert.ok(r.problem.startsWith(want), `${r.problem} (want ${want})`);
			assert.ok(!/Tamsel|Brannoch/.test(r.problem), r.problem);
		}
	};
	it('a repeated key: top level, nested, written with a unicode escape, both values valid', () => {
		refused(`{"top": ${JSON.stringify({note: HIDDEN})}, "top": []}`, 'repeated key "top" at $.top');
		refused(`{"scenes": [{"id": "s1"}, {"narration": "${HIDDEN}", "id": "s2", "narration": "Fine."}]}`, 'repeated key "narration" at $.scenes[1].narration');
		refused(`{"to\\u0070": "${HIDDEN}", "top": 1}`, 'repeated key "top" at $.top');
		refused('{"slug": "a", "slug": "a"}', 'repeated key "slug" at $.slug');
		refused(`{"a b": {"x": 1, "\\u0078": 2}}`, 'repeated key "x" at $["a b"].x');
	});
	it('text after the document', () => {
		refused(`{"a": 1}\n{"note": "${HIDDEN}"}`, 'text after the JSON document');
		refused('{"a": 1} x', 'text after the JSON document');
	});
	it('a byte-order mark (bytes or text)', () => {
		refused(Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]), 'a byte-order mark at the start');
		refused('\ufeff{}', 'a byte-order mark at the start');
	});
	it('invalid UTF-8', () => {
		refused(Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]), 'not valid UTF-8');
		refused(Buffer.from([0x22, 0xed, 0xa0, 0x80, 0x22]), 'not valid UTF-8'); // an encoded surrogate
	});
	it('NaN, Infinity, -Infinity and a number too large to be finite', () => {
		refused('{"a": [NaN]}', 'NaN, Infinity or -Infinity at $.a[0]');
		refused('{"a": Infinity}', 'NaN, Infinity or -Infinity at $.a');
		refused('{"a": -Infinity}', 'NaN, Infinity or -Infinity at $.a');
		refused('{"a": 1e400}', 'a number too large to be finite at $.a');
	});
	it('a lone surrogate, in a value or a key', () => {
		refused('{"a": "x\\ud800"}', 'a lone surrogate at $.a');
		refused('{"a": "\\udc00y"}', 'a lone surrogate at $.a');
		refused('{"a": "\\ude00\\ud83d"}', 'a lone surrogate at $.a');
		refused('{"\\ud800": 1}', 'a lone surrogate at $ (a key)');
	});
});

describe('D10: the news gate reads a storyboard strictly', () => {
	for (const mode of ['public', 'full'] as const)
		it(`${mode} mode: a storyboard with a repeated "narration" is refused with INPUT.read, naming the key and path`, () => {
			const dir = mkdtempSync(join(tmpdir(), 'd10-gate-'));
			try {
				cpSync(join(STUDIO, 'content', 'zoora-security', SLUG), join(dir, SLUG), {recursive: true, filter: (p) => !/(?:approval)\.json$|WRITER\.md$|research\.md$/.test(p)});
				const sbPath = join(dir, SLUG, 'storyboard.json');
				const text = readFileSync(sbPath, 'utf8');
				const gate = () => runGate({slug: SLUG, studioRoot: STUDIO, contentRoot: dir, outDir: null, mode, generalGate: 'off', ...(mode === 'full' ? {briefPath: join(dir, SLUG, 'brief.public.json')} : {})}).result.findings.filter((f) => f.severity === 'error');
				const before = gate();
				assert.ok(!before.some((f) => f.code === 'INPUT.read'), before.map((f) => f.message).join('\n'));
				const at = text.indexOf('"narration"');
				assert.ok(at > 0);
				writeFileSync(sbPath, `${text.slice(0, at)}"narration": ${JSON.stringify(HIDDEN)},\n      ${text.slice(at)}`);
				const errors = gate();
				const read = errors.find((f) => f.code === 'INPUT.read');
				assert.ok(read, errors.map((f) => f.code).join(' '));
				assert.match(read.message, /repeated key "narration" at \$\.scenes\[0\]\.narration/);
				assert.ok(!errors.some((f) => /Tamsel|Brannoch/.test(`${f.message} ${f.fix} ${JSON.stringify(f.where)}`)), 'the hidden value is never printed');
			} finally {
				rmSync(dir, {recursive: true, force: true});
			}
		});
});
