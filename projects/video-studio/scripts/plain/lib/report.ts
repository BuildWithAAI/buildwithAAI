/** Human and Markdown forms of a plain-words report (pure). Every sentence shown is quoted from the checked file. */
import type {Finding, Report} from './check.ts';

const line = (f: Finding): string[] => {
	const out = [`${f.level === 'error' ? 'ERROR' : 'warn '} ${f.code} ${f.name}  ${f.where}${f.sentence ? `  "${f.sentence}"` : ''}`];
	out.push(`      ${f.message}`);
	if (f.code === 'P1') out.push(`      plain wording: ${f.term} = "${f.plain}"`);
	else out.push(`      fix: ${f.plain}`);
	return out;
};

export const humanReport = (r: Report): string => {
	const unit = r.input.kind === 'storyboard' ? 'scenes' : 'shots';
	const out = [`plain-words check: ${r.input.path} (${r.input.kind}, ${r.stats.units} ${unit}, ${r.stats.sentences} sentences, ${r.stats.words} words, grade ${r.stats.grade.toFixed(1)})`];
	for (const f of r.findings) out.push(...line(f));
	out.push(`${r.errors} error${r.errors === 1 ? '' : 's'}, ${r.warnings} warning${r.warnings === 1 ? '' : 's'}: ${r.errors ? 'fix every error (exit 1)' : r.warnings ? 'no errors (exit 0); read the warnings' : 'no errors (exit 0)'}`);
	return out.join('\n') + '\n';
};

const md = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[`*_[\]<>]/g, (c) => `\\${c}`).replace(/\s*\n\s*/g, ' ');

export const markdownReport = (r: Report): string => {
	const out = [
		'# Plain-words check',
		'',
		`> ${md(r.rule)}`,
		'',
		`- Input: ${md(r.input.path)} (${r.input.kind})`,
		`- ${r.stats.units} ${r.input.kind === 'storyboard' ? 'scenes' : 'shots'}, ${r.stats.sentences} sentences, ${r.stats.words} words, reading grade ${r.stats.grade.toFixed(1)} (a rough guide)`,
		`- **${r.errors} errors, ${r.warnings} warnings** (exit ${r.exit})`,
		'',
	];
	if (!r.findings.length) out.push('No findings.', '');
	else {
		out.push('| Level | Code | Where | Sentence | What to do |', '| --- | --- | --- | --- | --- |');
		for (const f of r.findings) out.push(`| ${f.level} | ${f.code} ${f.name} | ${md(f.where)} | ${f.sentence ? md(f.sentence) : '-'} | ${md(f.message)}${f.code === 'P1' ? ` Plain wording: ${md(f.plain)}` : ` ${md(f.plain)}`} |`);
		out.push('');
	}
	return out.join('\n');
};
