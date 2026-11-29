/**
 * T5b furniture width probe runner (dev tool; SPEC §9, risk K1). Bundles src/show/dev/furnitureProbeIndex.ts once and
 * renders one still per case: every studio camera slot (tag row, captioned tag row, lower third, vertical
 * developingRight) with the longest tag label, DEVELOPING and the longest "as of", a 70-character headline and a
 * 40-character source, in en and es, at the kit's 24 px floors. Stress rows put a TAG_MAX_CHARS tag of the widest
 * capital beside DEVELOPING in every tag row and lower-third tag tier. A useFit throw fails the case, stress rows
 * included. It prints each measured width against its slot's maxW, checks every drawn element lies inside the
 * slot's worst-case envelope (studio/checks.ts, the boxes the T2 matrices check), and exits 1 on any throw, width
 * over a slot, element outside its envelope or missing still.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/furnitureProbe.ts --out <dir> [--bundle <dir>]
 * Slots come from src/show/studios/<id>/spec.ts. Writes <out>/widths.txt, <out>/widths.json and the stills. Needs
 * the preinstalled browser; no network.
 */
import {existsSync, mkdirSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import type {Format, Lang} from '../types.ts';
import type {Box} from '../diagram/layout.ts';
import type {CameraSlots, DevelopingText, FurnitureTone, NewsStudioId, StudioSpec} from '../studio/types.ts';
import {BUTTON_MAX_CHARS, NEWS_STUDIO_IDS, SEGMENT_MAX_CHARS, TAG_MAX_CHARS} from '../studio/types.ts';
import {buttonChipBox} from '../perf/plan.ts';
import {EN_SHOW_UI} from '../ui.ts';
import type {ShowUiLabels} from '../types.ts';
import {TAG_LABEL_EN} from '../studio/categories.ts';
import {formatAsOf} from '../sources.ts';
import {developingRightBox, lowerThirdEnvelope, segmentTagBox, tagRowEnvelope} from '../studio/checks.ts';
import type {ProbeCase} from './furnitureProbe.tsx';
import {PLATE_GLYPHS} from '../furniture/plateGlyphs.ts';
import {headlineFits, narrowestPlate, PLATE_PAD} from '../furniture/headlineFit.ts';
import {RUNDOWN_MARK_MAXW} from '../furniture/rules.ts';

/** The segment names a news scene can show (segments.ts SEGMENT_SPECS tags plus the explainer's news wordings). */
const SEGMENT_KEYS: Array<keyof ShowUiLabels> = ['rektMeter', 'howItWorked', 'howItWorks', 'howItWillWork', 'redFlag', 'oneFix', 'scamOfTheWeek', 'correction', 'sources'];

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');

const arg = (name: string, def?: string): string | undefined => {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? process.argv[i + 1] : def;
};

const browserPath = (): string | null => {
	if (process.env.REMOTION_BROWSER_EXECUTABLE) return process.env.REMOTION_BROWSER_EXECUTABLE;
	const root = '/opt/pw-browsers';
	if (!existsSync(root)) return null;
	const dir = readdirSync(root)
		.filter((d) => /^chromium_headless_shell-\d+$/.test(d))
		.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
	const bin = dir ? join(root, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell') : '';
	return bin && existsSync(bin) ? bin : null;
};

// ---- the strings: made-up names only, each the longest of its kind
type Words = {tags: string[]; developing: string; asOf: string; source: string; headline: string; segments: string[]; mark: string};
/** Spanish stand-ins for a dubbed storyboard's showUi (each tag within TAG_MAX_CHARS). */
const ES_TAGS = ['INCIDENTE', 'ESTAFAS', 'SEGURIDAD IA', 'TIP OPSEC', 'REGULACIÓN', 'SANCIONES', 'LANZAMIENTOS', 'INDUSTRIA', 'CORRECCIÓN'];
const longest = (xs: string[]): string => xs.reduce((a, b) => (b.length > a.length ? b : a));
/** The longest "as of" date the formatter prints in a language (every month, two-digit day). */
const longestAsOf = (lang: string): string => longest(Array.from({length: 12}, (_, m) => formatAsOf(`2026-${String(m + 1).padStart(2, '0')}-28T23:59:00Z`, lang)));
const WORDS: Record<'en' | 'es', Words> = {
	en: {
		tags: Object.values(TAG_LABEL_EN),
		developing: 'DEVELOPING',
		asOf: `as of ${longestAsOf('en')}`,
		source: 'Source',
		headline: 'FixtureSwap and Example Court settle the FixtureChain bridge disputes!', // 70 characters (headline.long bound)
		segments: SEGMENT_KEYS.map((k) => EN_SHOW_UI[k]),
		mark: EN_SHOW_UI.developingMark,
	},
	es: {
		tags: ES_TAGS,
		developing: 'EN DESARROLLO',
		asOf: `a fecha de ${longestAsOf('es')}`,
		source: 'Fuente',
		headline: 'FixtureSwap y Example Court cierran la disputa del puente FixtureChain', // 70 characters
		// Spanish stand-ins for the segment names, plus one at the segment.long budget
		mark: 'en desarrollo',
		segments: ['Medidor Rekt', 'Cómo funcionó', 'Cómo funciona', 'Cómo funcionará', 'Alerta roja de Badger', 'El único arreglo de Zoo', 'La estafa de la semana', 'Corrección', 'Fuentes', 'Señal de alarma de Badger'.slice(0, SEGMENT_MAX_CHARS)],
	},
};
const PUBLISHERS = ['Example Wire International Security Desk', 'Example Ledger']; // the first is the 40-character stress name
/** The stress tag: TAG_MAX_CHARS of the widest capital (wider than M in the heading face), the tag.long budget. */
const STRESS_TAG = 'W'.repeat(TAG_MAX_CHARS);

// ---- slots: every camera of every studio's spec.ts
type SlotSet = {studio: NewsStudioId; format: Format; camera: string; intents: string[]; slots: CameraSlots};

const isSpec = (v: unknown): v is StudioSpec => typeof v === 'object' && v !== null && typeof (v as StudioSpec).slots === 'function' && typeof (v as StudioSpec).cameras === 'function';

/** A studio's slots (every camera of both formats) and tone, from its spec.ts. */
const studioSlots = async (id: NewsStudioId): Promise<{sets: SlotSet[]; tone: FurnitureTone; chips: Array<{format: Format; box: Box}>}> => {
	const file = join(ROOT, 'src', 'show', 'studios', id, 'spec.ts');
	const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
	const spec = Object.values(mod).find((v): v is StudioSpec => isSpec(v) && v.id === id);
	if (!spec) throw new Error(`${file} exports no StudioSpec with id ${id}`);
	// several intents share one camera id (every vertical intent takes `short`): one case per distinct slot set,
	// named by the camera id and, where one id has several slot sets, by the intents that give each
	const byId = new Map<string, SlotSet[]>();
	for (const format of ['landscape', 'vertical'] as Format[])
		for (const cam of spec.cameras(format)) {
			const slots = spec.slots(format, cam);
			if (!slots) continue;
			const key = `${format}/${cam.id}`;
			const list = byId.get(key) ?? [];
			const same = list.find((x) => JSON.stringify(x.slots) === JSON.stringify(slots));
			if (same) same.intents.push(cam.intent);
			else list.push({studio: id, format, camera: cam.id, intents: [cam.intent], slots});
			byId.set(key, list);
		}
	const sets = [...byId.values()].flatMap((list) => (list.length > 1 ? list.map((x) => ({...x, camera: `${x.camera}.${x.intents.join('+')}`})) : list));
	// the sign-off chip: a desk scene with only a button, on the studio's establishing camera (plan.ts buttonChipBox)
	const chips = (['landscape', 'vertical'] as Format[]).flatMap((format) => {
		const box = buttonChipBox(format, spec.camera(format, format === 'landscape' ? 'wide' : 'two', {seg: 'desk', topic: 'neutral', hasCard: false}));
		return box ? [{format, box}] : [];
	});
	return {sets, tone: spec.furnitureTone, chips};
};

/** R5: the end-screen camera (intent wideL) only ever shows the outro, which has no topic tag. */
const carriesTag = (set: SlotSet): boolean => !set.intents.every((i) => i === 'wideL');

const casesFor = (set: SlotSet, tone: FurnitureTone, lang: 'en' | 'es'): ProbeCase[] => {
	const w = WORDS[lang];
	const dev: DevelopingText = {label: w.developing, asOf: w.asOf};
	const tag = carriesTag(set) ? longest(w.tags) : null;
	const base = {lang: lang as Lang, tone, tag, developing: dev, sourceLabel: w.source, headline: null, format: set.format};
	const id = `${set.studio}/${set.format}/${set.camera}`;
	const s = set.slots;
	const out: ProbeCase[] = [];
	const vertical = set.format === 'vertical';
	const right = vertical && s.developingRight ? {developingRight: s.developingRight} : {};
	const headline = {text: w.headline, publishers: PUBLISHERS};
	out.push({...base, id: `${id}/tagRow`, tagRow: s.tagRow, ...right});
	// the segment tag at its slot, with the language's longest segment name (validation keeps them to SEGMENT_MAX_CHARS)
	if (s.segmentTag) out.push({...base, id: `${id}/segmentTag`, tag: null, developing: null, segment: {label: longest(w.segments), slot: s.segmentTag}});
	if (!vertical && JSON.stringify(s.tagRowCaptioned) !== JSON.stringify(s.tagRow)) out.push({...base, id: `${id}/tagRowCaptioned`, tagRow: s.tagRowCaptioned});
	if (s.lowerThird) out.push({...base, id: `${id}/lowerThird`, lowerThird: s.lowerThird, headline, ...(vertical ? {tag: null, developing: null} : {})});
	// stress: a TAG_MAX_CHARS tag of the widest capital beside DEVELOPING, in each row and tag tier that carries a tag
	if (tag) {
		out.push({...base, id: `${id}/tagRow-stress`, tag: STRESS_TAG, tagRow: s.tagRow, ...right});
		if (!vertical && JSON.stringify(s.tagRowCaptioned) !== JSON.stringify(s.tagRow)) out.push({...base, id: `${id}/tagRowCaptioned-stress`, tag: STRESS_TAG, tagRow: s.tagRowCaptioned});
		if (s.lowerThird && !vertical) out.push({...base, id: `${id}/lowerThird-stress`, tag: STRESS_TAG, lowerThird: s.lowerThird, headline});
	}
	return out;
};

type Rect = {x: number; y: number; w: number; h: number};
type M = {w: number | null; maxW: number} | null;
type Measured = {id: string; lang: string; row: M; tier: M; segment: M; plate: (NonNullable<M> & {h: number | null}) | null; source: M; developingRight: M; chip: M; mark: M; stacked: boolean; rects: Array<{kind: string; r: Rect}>};

/** The worst-case envelopes (T2's boxes) a case's elements must lie inside. */
const envelopes = (c: ProbeCase, format: Format): Box[] => [
	...(c.tagRow ? [tagRowEnvelope(format, c.tagRow)] : []),
	...(c.developingRight ? [developingRightBox(format, c.developingRight)] : []),
	...(c.lowerThird ? lowerThirdEnvelope(format, c.lowerThird).map((l) => l.box) : []),
	...(c.segment ? [segmentTagBox(c.segment.slot)] : []),
	...(c.chip ? [c.chip.box] : []),
	...(c.mark ? [{x: c.mark.right - RUNDOWN_MARK_MAXW, y: c.mark.cy - 20, w: RUNDOWN_MARK_MAXW, h: 40}] : []),
];

/**
 * The longest headline of the widest capital (four-letter words of W) that headlineFit.ts accepts in the narrowest
 * lower-third plate of a format: the validation bound (headline.overflow) the probe proves renders without a throw.
 */
const boundHeadline = (format: Format): string => {
	const w = narrowestPlate(format);
	let text = 'WWWW';
	// bounded: an empty glyph table (before the first --write-glyphs) would accept any length
	while (text.length < 400 && headlineFits(`${text} WWWW`, format, w)) text += ' WWWW';
	return text;
};
const within = (r: Rect, b: Box): boolean => r.x >= b.x - 0.5 && r.y >= b.y - 0.5 && r.x + r.w <= b.x + b.w + 0.5 && r.y + r.h <= b.y + b.h + 0.5;

const main = async () => {
	const out = resolve(arg('out', join(tmpdir(), 'furniture-probe')) as string);
	rmSync(join(out, 'stills'), {recursive: true, force: true}); // a still left by an earlier run never counts
	mkdirSync(join(out, 'stills'), {recursive: true});
	const sets: SlotSet[] = [];
	const tones: Record<string, FurnitureTone> = {};
	const chips: Array<{studio: NewsStudioId; format: Format; box: Box}> = [];
	for (const id of NEWS_STUDIO_IDS) {
		const landed = await studioSlots(id);
		sets.push(...landed.sets);
		tones[id] = landed.tone;
		chips.push(...landed.chips.map((c) => ({studio: id, ...c})));
	}
	const cases: Record<Format, ProbeCase[]> = {landscape: [], vertical: []};
	for (const set of sets) for (const lang of ['en', 'es'] as const) cases[set.format].push(...casesFor(set, tones[set.studio], lang));
	// the sign-off chip at the button.long budget, in the widest capital (no language has a wider one-line button)
	for (const c of chips)
		for (const lang of ['en', 'es'] as const)
			cases[c.format].push({id: `${c.studio}/${c.format}/chip`, format: c.format, lang, tone: tones[c.studio], tag: null, developing: null, sourceLabel: WORDS[lang].source, headline: null, chip: {text: 'W'.repeat(BUTTON_MAX_CHARS), box: c.box}});
	// the headline.overflow bound: the longest accepted headline of the widest capital in each format's narrowest plate
	for (const format of process.argv.includes('--write-glyphs') ? [] : (['landscape', 'vertical'] as Format[])) {
		const w = narrowestPlate(format);
		const set = sets.find((x) => x.format === format && x.slots.lowerThird && x.slots.lowerThird.maxW - 2 * PLATE_PAD === w);
		if (!set?.slots.lowerThird) throw new Error(`furniture probe: no ${format} lower third is ${w + 2 * PLATE_PAD} px wide`);
		for (const lang of ['en', 'es'] as const)
			cases[format].push({id: `${set.studio}/${format}/${set.camera}/headline-bound`, format, lang, tone: tones[set.studio], tag: null, developing: null, sourceLabel: WORDS[lang].source, headline: {text: boundHeadline(format), publishers: PUBLISHERS}, lowerThird: set.slots.lowerThird});
	}
	// the rundown card's developing marker (landscape desk card's right edge), in each language
	for (const lang of ['en', 'es'] as const) cases.landscape.push({id: 'rundown/landscape/mark', format: 'landscape', lang, tone: 'onLight', tag: null, developing: null, sourceLabel: WORDS[lang].source, headline: null, mark: {text: WORDS[lang].mark, right: 1784, cy: 400}});
	const all = [...cases.landscape, ...cases.vertical];
	const still = (c: ProbeCase) => join(out, 'stills', `${c.id.replace(/\//g, '_')}_${c.lang}.png`);
	const names = all.map(still);
	const dupes = names.filter((n, i) => names.indexOf(n) !== i);
	if (dupes.length) throw new Error(`furniture probe: case ids collide, so stills would overwrite each other: ${[...new Set(dupes)].join(', ')}`);
	const bundleDir = arg('bundle');
	const serveUrl = bundleDir && existsSync(join(bundleDir, 'index.html')) ? bundleDir : await bundle({entryPoint: join(ROOT, 'src', 'show', 'dev', 'furnitureProbeIndex.ts'), outDir: bundleDir});
	const browserExecutable = browserPath();
	const browser = await openBrowser('chrome', {browserExecutable});
	// the plate face's glyph table (furniture/plateGlyphs.ts): measured in en and es, checked (or written with --write-glyphs)
	const glyphDrift: string[] = [];
	const measuredGlyphs: Record<string, Record<string, number>> = {};
	for (const lang of ['en', 'es'] as const) {
		const inputProps = {lang};
		const composition = await selectComposition({serveUrl, id: 'GlyphProbe', inputProps, browserExecutable, puppeteerInstance: browser});
		await renderStill({
			composition, serveUrl, frame: 0, inputProps, imageFormat: 'png', puppeteerInstance: browser, browserExecutable, overwrite: true,
			output: join(out, 'stills', `glyphs_${lang}.png`),
			onBrowserLog: (log) => {
				const hit = /GLYPH_PROBE (\{.*\})/.exec(log.text);
				if (hit) measuredGlyphs[lang] = (JSON.parse(hit[1]) as {widths: Record<string, number>}).widths;
			},
		});
		const got = measuredGlyphs[lang];
		if (!got) glyphDrift.push(`${lang}: no glyph measurement logged`);
		else if (!process.argv.includes('--write-glyphs'))
			for (const ch of Array.from(PLATE_GLYPHS.chars)) {
				const want = PLATE_GLYPHS.widths[ch];
				if (want === undefined || Math.abs(got[ch] - want) > 0.01) glyphDrift.push(`${lang}: glyph ${JSON.stringify(ch)} measures ${got[ch]}, the table has ${want}`);
			}
	}
	if (process.argv.includes('--write-glyphs') && measuredGlyphs.en) {
		const file = join(ROOT, 'src', 'show', 'furniture', 'plateGlyphs.ts');
		const differs = Object.keys(measuredGlyphs.en).filter((ch) => measuredGlyphs.es?.[ch] !== measuredGlyphs.en[ch]);
		if (differs.length) glyphDrift.push(`es measures ${differs.length} glyphs differently from en: one table cannot hold both`);
		else {
			const body = Object.entries(measuredGlyphs.en).map(([ch, w]) => `\t\t${JSON.stringify(ch)}: ${w},`).join('\n');
			writeFileSync(file, `/**\n * Advance widths of the lower-third plate face (Montserrat 800) at \`size\` px, per glyph, as the browser measures them.\n * Written and checked by the T5b probe (dev/furnitureProbe.ts --write-glyphs; a plain run fails on drift), never by\n * hand. Read by furniture/headlineFit.ts.\n */\nexport const PLATE_GLYPHS = {\n\trole: 'heading',\n\tweight: 800,\n\tsize: 100,\n\tchars: ${JSON.stringify(PLATE_GLYPHS.chars)},\n\twidths: {\n${body}\n\t} as Record<string, number>,\n} as const;\n`);
			console.log(`wrote ${file} (${Object.keys(measuredGlyphs.en).length} glyphs, en = es)`);
		}
	}
	const results: Array<{c: ProbeCase; m: Measured | null; error: string | null}> = [];
	for (const format of ['landscape', 'vertical'] as Format[]) {
		const list = cases[format];
		if (!list.length) continue;
		const id = format === 'landscape' ? 'FurnitureProbe' : 'FurnitureProbeV';
		const inputProps = {format, cases: list};
		const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable, puppeteerInstance: browser});
		for (let i = 0; i < list.length; i++) {
			let m: Measured | null = null;
			let error: string | null = null;
			try {
				await renderStill({
					composition, serveUrl, frame: i, inputProps, imageFormat: 'png', puppeteerInstance: browser, browserExecutable, overwrite: true,
					output: still(list[i]),
					onBrowserLog: (log) => {
						const hit = /FURNITURE_PROBE (\{.*\})/.exec(log.text);
						if (hit) m = JSON.parse(hit[1]) as Measured;
					},
				});
			} catch (e) {
				error = (e as Error).message.split('\n')[0];
			}
			results.push({c: list[i], m, error});
			process.stdout.write(error ? 'x' : '.');
		}
	}
	await browser.close({silent: true});
	process.stdout.write('\n');
	// the table: one line per measured element, OVER where it is wider than its slot
	const lines: string[] = [`furniture width probe (T5b), ${new Date().toISOString()}`, ...NEWS_STUDIO_IDS.map((o) => `slots  ${o}: src/show/studios/${o}/spec.ts`), `stress tag "${STRESS_TAG}" (TAG_MAX_CHARS ${TAG_MAX_CHARS}); stacked = DEVELOPING on its own line (TagRowSlot.stack)`, ''];
	const over: string[] = [];
	const throws: string[] = [];
	const outside: string[] = [];
	lines.push(['case'.padEnd(52), 'lang', 'part'.padEnd(16), 'width', 'maxW', 'verdict'].join('  '));
	for (const r of results) {
		const name = r.c.id.padEnd(52);
		if (r.error || !r.m) {
			const msg = r.error ?? 'no measurement logged';
			lines.push(`${name}  ${r.c.lang.padEnd(4)}  THROW ${msg}`);
			throws.push(`${r.c.id} ${r.c.lang}: ${msg}`);
			continue;
		}
		const parts: Array<[string, M]> = [['segment tag', r.m.segment], ['tag row', r.m.row], ['tag tier', r.m.tier], ['headline plate', r.m.plate], ['source tier', r.m.source], ['developingRight', r.m.developingRight], ['button chip', r.m.chip], ['rundown mark', r.m.mark]];
		for (const [part, v] of parts) {
			if (!v) continue;
			const fits = v.w !== null && v.w <= v.maxW;
			const verdict = v.w === null ? 'none drawn' : fits ? 'ok' : `OVER by ${v.w - v.maxW}`;
			const extra = part === 'headline plate' && r.m.plate?.h ? ` (h ${r.m.plate.h})` : part === 'tag row' && r.m.stacked ? ' (stacked)' : '';
			lines.push(`${name}  ${r.c.lang.padEnd(4)}  ${part.padEnd(16)}  ${String(v.w ?? '-').padStart(5)}  ${String(v.maxW).padStart(4)}  ${verdict}${extra}`);
			if (v.w !== null && !fits) over.push(`${r.c.id} ${r.c.lang} ${part}: ${v.w} > ${v.maxW}`);
		}
		const env = envelopes(r.c, r.c.format);
		for (const e of r.m.rects) if (!env.some((b) => within(e.r, b))) outside.push(`${r.c.id} ${r.c.lang} ${e.kind} ${JSON.stringify(e.r)} is outside its worst-case envelope`);
	}
	const missing = all.filter((c) => !existsSync(still(c))).map((c) => `${c.id} ${c.lang}`);
	const stacked = results.filter((r) => r.m?.stacked).map((r) => `${r.c.id} ${r.c.lang}`);
	lines.push('', `cases ${results.length} (stress rows included), throws ${throws.length}, over ${over.length}, outside envelope ${outside.length}, stills ${all.length - missing.length} of ${all.length}, stacked ${stacked.length}, glyph drift ${glyphDrift.length}`);
	lines.push(`headline bound (headline.overflow): landscape "${boundHeadline('landscape')}" (${boundHeadline('landscape').length} chars) in ${narrowestPlate('landscape')} px; vertical "${boundHeadline('vertical')}" (${boundHeadline('vertical').length} chars) in ${narrowestPlate('vertical')} px`);
	for (const g of glyphDrift) lines.push(`GLYPH    ${g}`);
	for (const t of throws) lines.push(`THROW    ${t}`);
	for (const o of over) lines.push(`OVER     ${o}`);
	for (const o of outside) lines.push(`OUTSIDE  ${o}`);
	for (const m of missing) lines.push(`NOSTILL  ${m}`);
	for (const st of stacked) lines.push(`STACKED  ${st}`);
	writeFileSync(join(out, 'widths.txt'), lines.join('\n') + '\n');
	writeFileSync(join(out, 'widths.json'), JSON.stringify(results.map((r) => ({id: r.c.id, lang: r.c.lang, error: r.error, m: r.m})), null, 1));
	console.log(lines.join('\n'));
	process.exit(throws.length || over.length || outside.length || missing.length || glyphDrift.length ? 1 : 0);
};

main().catch((e) => {
	console.error(e);
	process.exit(2);
});
