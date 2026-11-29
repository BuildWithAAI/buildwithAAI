/**
 * Lint of the news-studio code (SPEC §9 T8): src/show/studio/**, src/show/studios/** and src/show/furniture/**.
 * The source is parsed (TypeScript AST), so comments never count; only identifiers, string literals, object keys, JSX
 * names and calls are read. Drawn shapes are not seen here: U8's QA looks at them.
 *  - no import from src/show/dev; no dev fixture furniture, review filter or brand font loader;
 *  - no literal 'en' passed to useFit, measureFor or fontFor (the render's language is used);
 *  - no colour literals (#hex, rgb(, hsl() and no opacity, gradient, blur or filter (Array.prototype.filter is a call);
 *  - furniture text never clips: no overflow 'hidden', no textOverflow;
 *  - no chart, candle, ticker, rocket, up-arrow or price-tag names, except the imported palette tokens CHART_LIGHT and
 *    CHART_DARK (§6.1 g);
 *  - money.ts is imported only by the Rekt Meter and its existing users.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = resolve(HERE, '..', '..', '..');
const SHOW = join(PROJECT, 'src', 'show');
const ROOTS = ['studio', 'studios', 'furniture'].map((d) => join(SHOW, d));

const PALETTE_TOKENS = new Set(['CHART_LIGHT', 'CHART_DARK']);
const MARKET = /chart|candle|ticker|rocket|arrowUp|priceTag/i;
const BANNED_NAMES = /DEV FIXTURE|FixtureBadge|DevBadge|grayscale|loadBrandFonts/;
const EFFECTS = /opacity|gradient|blur/i;
const COLOUR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
const LANG_FNS = new Set(['useFit', 'measureFor', 'fontFor']);

const walkFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		return statSync(p).isDirectory() ? walkFiles(p) : /\.tsx?$/.test(n) ? [p] : [];
	});

const nameOf = (n: ts.PropertyName | ts.JsxAttributeName): string | null => (ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : null);

/** Every lint problem in one source file. `file` is its path (it decides furniture-only rules and import targets). */
export const lintSource = (file: string, text: string): string[] => {
	const rel = relative(PROJECT, file);
	const furniture = rel.startsWith(join('src', 'show', 'furniture'));
	const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
	const out: string[] = [];
	const at = (n: ts.Node) => `${rel}:${src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1}`;
	const imported = new Set<string>();
	const visit = (n: ts.Node): void => {
		if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
			const spec = n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) ? n.moduleSpecifier.text : null;
			if (spec?.startsWith('.')) {
				const target = relative(PROJECT, resolve(dirname(file), spec));
				if (target === join('src', 'show', 'dev') || target.startsWith(join('src', 'show', 'dev') + '/')) out.push(`${at(n)} imports from src/show/dev (${spec})`);
				if (/(^|\/)money(\.ts)?$/.test(spec)) out.push(`${at(n)} imports money.ts (${spec})`);
			}
			if (ts.isImportDeclaration(n) && n.importClause) {
				const c = n.importClause;
				if (c.name) imported.add(c.name.text);
				const b = c.namedBindings;
				if (b && ts.isNamedImports(b)) for (const e of b.elements) imported.add((e.propertyName ?? e.name).text);
			}
			return; // the specifier is a path, not a drawn string
		}
		if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) {
			const t = n.text;
			if (MARKET.test(t) && !(PALETTE_TOKENS.has(t) && imported.has(t))) out.push(`${at(n)} market-like name "${t}"`);
			if (BANNED_NAMES.test(t)) out.push(`${at(n)} dev-only name "${t}"`);
			if (EFFECTS.test(t)) out.push(`${at(n)} effect name "${t}"`);
			if (furniture && t === 'textOverflow') out.push(`${at(n)} textOverflow in furniture`);
		}
		if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) {
			const t = n.text;
			if (COLOUR.test(t)) out.push(`${at(n)} colour literal "${t.slice(0, 40)}"`);
			if (EFFECTS.test(t)) out.push(`${at(n)} effect string "${t.slice(0, 40)}"`);
			if (BANNED_NAMES.test(t)) out.push(`${at(n)} dev-only string "${t.slice(0, 40)}"`);
		}
		if ((ts.isPropertyAssignment(n) || ts.isJsxAttribute(n)) && nameOf(n.name) === 'filter') out.push(`${at(n)} filter property`);
		if (furniture && ts.isPropertyAssignment(n) && nameOf(n.name) === 'overflow' && ts.isStringLiteral(n.initializer) && n.initializer.text === 'hidden') out.push(`${at(n)} overflow hidden in furniture`);
		if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && LANG_FNS.has(n.expression.text) && n.arguments.some((a) => ts.isStringLiteral(a) && a.text === 'en'))
			out.push(`${at(n)} literal 'en' passed to ${n.expression.text}`);
		ts.forEachChild(n, visit);
	};
	visit(src);
	return out;
};

test('the studio, studios and furniture code is clean (comments ignored)', () => {
	const files = ROOTS.flatMap(walkFiles);
	assert.ok(files.length > 40, `${files.length} files`);
	const problems = files.flatMap((f) => lintSource(f, readFileSync(f, 'utf8')));
	assert.deepEqual(problems, []);
});

test('the lint catches each planted defect with its message, and ignores comments', () => {
	const f = join(SHOW, 'studios', 'example', 'set.tsx');
	const ff = join(SHOW, 'furniture', 'Example.tsx');
	const one = (file: string, text: string) => lintSource(file, text);
	assert.deepEqual(one(f, "import {Probe} from '../../dev/Probe';\n"), ["src/show/studios/example/set.tsx:1 imports from src/show/dev (../../dev/Probe)"]);
	assert.deepEqual(one(f, "import {meterTicks} from '../../money';\n"), ['src/show/studios/example/set.tsx:1 imports money.ts (../../money)']);
	assert.deepEqual(one(f, "const s = {fill: '#29B8AD'};\n"), ['src/show/studios/example/set.tsx:1 colour literal "#29B8AD"']);
	assert.deepEqual(one(f, "const s = {fill: 'rgb(1, 2, 3)'};\n"), ['src/show/studios/example/set.tsx:1 colour literal "rgb(1, 2, 3)"']);
	assert.deepEqual(one(f, 'const x = <g fillOpacity={0.5} />;\n'), ['src/show/studios/example/set.tsx:1 effect name "fillOpacity"']);
	assert.deepEqual(one(f, 'const x = <linearGradient id="g" />;\n'), ['src/show/studios/example/set.tsx:1 effect name "linearGradient"']);
	assert.deepEqual(one(f, "const s = {filter: 'none'};\n"), ['src/show/studios/example/set.tsx:1 filter property']);
	assert.deepEqual(one(f, 'const a = [1, 2].filter((x) => x > 1);\n'), []);
	assert.deepEqual(one(f, "const fit = useFit(t, spec, 'en', 100, 40, 'x');\n"), ["src/show/studios/example/set.tsx:1 literal 'en' passed to useFit"]);
	assert.deepEqual(one(f, 'const priceTag = 1;\n'), ['src/show/studios/example/set.tsx:1 market-like name "priceTag"']);
	assert.deepEqual(one(f, 'const RocketLaunch = 1;\n'), ['src/show/studios/example/set.tsx:1 market-like name "RocketLaunch"']);
	assert.deepEqual(one(f, "import {CHART_DARK as ON_SLATE} from '../../../charts/tokens.ts';\nconst a = CHART_DARK;\n"), []);
	assert.deepEqual(one(f, 'const CHART_LIGHT = 1;\n'), ['src/show/studios/example/set.tsx:1 market-like name "CHART_LIGHT"'], 'only an imported palette token is allowed');
	assert.deepEqual(one(f, 'const x = <DevBadge />;\n'), ['src/show/studios/example/set.tsx:1 dev-only name "DevBadge"']);
	assert.deepEqual(one(f, "const x = 'DEV FIXTURE';\n"), ['src/show/studios/example/set.tsx:1 dev-only string "DEV FIXTURE"']);
	assert.deepEqual(one(ff, "const s = {overflow: 'hidden', textOverflow: 'ellipsis'};\n"), ['src/show/furniture/Example.tsx:1 overflow hidden in furniture', 'src/show/furniture/Example.tsx:1 textOverflow in furniture']);
	assert.deepEqual(one(f, "const s = {overflow: 'hidden'};\n"), [], 'overflow is a furniture-only rule');
	// comments never count
	assert.deepEqual(one(f, "// fill '#29B8AD', a rocket chart with opacity and blur, useFit(t, s, 'en')\n/* filter: blur(2px) priceTag */\nconst a = 1;\n"), []);
});

test('money.ts is imported only by the Rekt Meter and its existing users', () => {
	const importsMoney = (f: string): boolean => {
		const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, false, f.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
		return src.statements.some((st) => ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && resolve(dirname(f), st.moduleSpecifier.text).replace(/\.ts$/, '') === join(SHOW, 'money'));
	};
	const all = walkFiles(join(PROJECT, 'src')).filter(importsMoney);
	assert.deepEqual(all.map((f) => relative(PROJECT, f)).sort(), [
		// round D (owner decision 2026-11-29): the old network-desk style frames (dev/looks/newsroom) were removed with
		// the look they drew, so one importer fewer is allowed
		'src/show/graphics/RektMeter.tsx',
		'src/show/tests/contracts.test.ts',
		// C2 repair: the tall meter's label test reads the real tick labels (en, es)
		'src/show/tests/studio-c2repair.test.ts',
		'src/show/validate.ts',
	]);
});
