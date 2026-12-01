/**
 * Plain-words check: a writer's check for the owner's rule of 2026-12-01 (see README.md). Not a build gate.
 *
 *   node scripts/plain/check.ts <content folder | script.json> [--out-dir <dir>] [--json]
 *
 * Exit 0: no errors (warnings allowed). 1: errors. 2: bad input (missing path, not JSON, unknown shape, bad markup,
 * or an invalid glossary).
 */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkScript} from './lib/check.ts';
import {GlossaryError, parseGlossary} from './lib/glossary.ts';
import {InputError, loadInput} from './lib/input.ts';
import {humanReport, markdownReport} from './lib/report.ts';

export const GLOSSARY_PATH = join(dirname(fileURLToPath(import.meta.url)), 'glossary.json');

const USAGE = 'usage: node scripts/plain/check.ts <content folder | script.json> [--out-dir <dir>] [--json]';

export const main = (argv: string[]): number => {
	let path: string | null = null;
	let outDir: string | null = null;
	let json = false;
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === '--json') json = true;
		else if (a === '--out-dir') {
			outDir = argv[++i] ?? null;
			if (!outDir) {
				process.stderr.write(`--out-dir needs a folder\n${USAGE}\n`);
				return 2;
			}
		} else if (a === '-h' || a === '--help') {
			process.stdout.write(`${USAGE}\n`);
			return 0;
		} else if (a.startsWith('--')) {
			process.stderr.write(`unknown option ${a}\n${USAGE}\n`);
			return 2;
		} else if (path === null) path = a;
		else {
			process.stderr.write(`one path only\n${USAGE}\n`);
			return 2;
		}
	}
	if (!path) {
		process.stderr.write(`${USAGE}\n`);
		return 2;
	}
	try {
		const glossary = parseGlossary(JSON.parse(readFileSync(GLOSSARY_PATH, 'utf8')));
		const report = checkScript(loadInput(path), glossary);
		if (outDir) {
			const dir = resolve(outDir);
			mkdirSync(dir, {recursive: true});
			writeFileSync(join(dir, 'plain-report.json'), JSON.stringify(report, null, '\t') + '\n');
			writeFileSync(join(dir, 'plain-report.md'), markdownReport(report));
		}
		process.stdout.write(json ? JSON.stringify(report, null, '\t') + '\n' : humanReport(report));
		return report.exit;
	} catch (e) {
		if (e instanceof InputError || e instanceof GlossaryError || e instanceof SyntaxError) {
			process.stderr.write(`plain-words check: bad input: ${e.message}\n`);
			return 2;
		}
		throw e;
	}
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
