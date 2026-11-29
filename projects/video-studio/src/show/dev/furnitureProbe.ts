/**
 * T5b furniture width probe runner (dev tool; SPEC §9, risk K1). Bundles src/show/dev/furnitureProbeIndex.ts once and
 * renders one still per case: every studio camera slot (tag row, captioned tag row, lower third, vertical
 * developingRight) with the longest tag label, DEVELOPING and the longest "as of", a 70-character headline and a
 * 40-character source, in en and es, at the kit's 24 px floors. A useFit throw fails that case. It prints each
 * measured width against its slot's maxW and exits 1 when a case threw or a width is over its slot.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/furnitureProbe.ts --out <dir> [--bundle <dir>]
 * Slots come from src/show/studios/<id>/spec.ts when a studio unit has landed, else from the SPEC §6.3 values below.
 * Writes <out>/widths.txt, <out>/widths.json and the stills. Needs the preinstalled browser; no network.
 */
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import type {Format, Lang} from '../types.ts';
import type {CameraSlots, DevelopingText, FurnitureTone, NewsStudioId, StudioSpec} from '../studio/types.ts';
import {NEWS_STUDIO_IDS, TAG_MAX_CHARS} from '../studio/types.ts';
import {TAG_LABEL_EN} from '../studio/categories.ts';
import {formatAsOf} from '../sources.ts';
import {FURNITURE_TONE} from '../furniture/rules.ts';
import type {ProbeCase} from './furnitureProbe.tsx';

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
type Words = {tags: string[]; developing: string; asOf: string; source: string; headline: string};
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
	},
	es: {
		tags: ES_TAGS,
		developing: 'EN DESARROLLO',
		asOf: `a fecha de ${longestAsOf('es')}`,
		source: 'Fuente',
		headline: 'FixtureSwap y Example Court cierran la disputa del puente FixtureChain', // 70 characters
	},
};
const PUBLISHERS = ['Example Wire International Security Desk', 'Example Ledger']; // the first is the 40-character stress name

// ---- slots: SPEC §6.3 starting values, used for a studio whose spec.ts has not landed
type SlotSet = {studio: NewsStudioId; format: Format; camera: string; slots: CameraSlots};
const LANE_L = {x: 460, y: 876, w: 1000, h: 144};
const lt = (x: number, y: number, maxW: number, edge: 'top' | 'bottom' = 'bottom', sourceAlign: 'left' | 'right' = 'left', sourceMaxW = maxW) => ({x, y, edge, maxW, sourceAlign, sourceMaxW});
const row = (x: number, y: number, maxW: number, align: 'left' | 'right') => ({x, y, maxW, align});
const land = (studio: NewsStudioId, camera: string, lower: CameraSlots['lowerThird'], tagRow: CameraSlots['tagRow'], captioned: CameraSlots['tagRow'] = tagRow): SlotSet => ({
	studio, format: 'landscape', camera, slots: {lowerThird: lower, tagRow, tagRowCaptioned: captioned, developingRight: null, segmentTag: null, captions: LANE_L},
});
const VROW = row(54, 204, 500, 'left');
const vert = (studio: NewsStudioId, camera: string, lower: CameraSlots['lowerThird']): SlotSet => ({
	studio, format: 'vertical', camera, slots: {lowerThird: lower, tagRow: VROW, tagRowCaptioned: VROW, developingRight: {right: 1026, y: 204, maxW: 440}, segmentTag: null, captions: {x: 130, y: 1312, w: 820, h: 188}},
});
const TOP_RIGHT = row(1824, 54, 900, 'right');
const SPEC_SLOTS: Record<NewsStudioId, SlotSet[]> = {
	newsroom: [
		land('newsroom', 'two', lt(96, 960, 1300), TOP_RIGHT),
		land('newsroom', 'zoo', lt(96, 1000, 880), row(96, 922, 880, 'left'), row(96, 784, 880, 'left')),
		land('newsroom', 'point', null, row(96, 922, 780, 'left'), row(96, 784, 780, 'left')),
		land('newsroom', 'badger', null, row(1824, 922, 760, 'right'), row(1824, 784, 760, 'right')),
		land('newsroom', 'full', null, TOP_RIGHT),
		vert('newsroom', 'short', lt(54, 730, 972)),
		vert('newsroom', 'shortZoo', null),
		vert('newsroom', 'full', null),
	],
	virtualset: [
		land('virtualset', 'two', lt(96, 1010, 1196), TOP_RIGHT),
		land('virtualset', 'anchor', lt(96, 1010, 880), row(96, 922, 880, 'left'), row(96, 784, 880, 'left')),
		land('virtualset', 'badger', null, row(96, 922, 1000, 'left'), row(96, 784, 1000, 'left')),
		land('virtualset', 'wideL', null, row(1824, 54, 792, 'right')),
		land('virtualset', 'full', null, TOP_RIGHT),
		vert('virtualset', 'short', lt(54, 596, 972, 'top', 'right', 440)),
		vert('virtualset', 'full', null),
	],
	opsroom: [
		land('opsroom', 'wide', lt(96, 958, 1150), TOP_RIGHT),
		land('opsroom', 'anchor', lt(96, 1000, 900), row(1824, 922, 760, 'right'), row(1824, 784, 760, 'right')),
		land('opsroom', 'badger', null, row(96, 922, 1000, 'left'), row(96, 784, 1000, 'left')),
		land('opsroom', 'full', null, TOP_RIGHT),
		vert('opsroom', 'short', lt(66, 746, 948)),
		vert('opsroom', 'full', null),
	],
};

const isSpec = (v: unknown): v is StudioSpec => typeof v === 'object' && v !== null && typeof (v as StudioSpec).slots === 'function' && typeof (v as StudioSpec).cameras === 'function';

/** A landed studio's slots (every camera of both formats), or null when its spec.ts is not there or does not load. */
const studioSlots = async (id: NewsStudioId): Promise<{sets: SlotSet[]; tone: FurnitureTone; from: string} | null> => {
	const file = join(ROOT, 'src', 'show', 'studios', id, 'spec.ts');
	if (!existsSync(file)) return null;
	try {
		const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
		const spec = Object.values(mod).find((v): v is StudioSpec => isSpec(v) && v.id === id);
		if (!spec) return null;
		const sets: SlotSet[] = [];
		// several intents share one camera id (every vertical intent takes `short`): probe each distinct slot set once,
		// and name a camera whose intents give different slots by its intent too, so case ids and stills never collide
		const seen = new Map<string, string[]>();
		for (const format of ['landscape', 'vertical'] as Format[])
			for (const cam of spec.cameras(format)) {
				const slots = spec.slots(format, cam);
				if (!slots) continue;
				const key = `${format}/${cam.id}`;
				const json = JSON.stringify(slots);
				const prior = seen.get(key) ?? [];
				if (prior.includes(json)) continue;
				seen.set(key, [...prior, json]);
				sets.push({studio: id, format, camera: prior.length ? `${cam.id}.${cam.intent}` : cam.id, slots});
			}
		return {sets, tone: spec.furnitureTone, from: `src/show/studios/${id}/spec.ts`};
	} catch (e) {
		console.warn(`${id}: spec.ts did not load (${(e as Error).message.split('\n')[0]}); using the SPEC §6.3 values`);
		return null;
	}
};

const casesFor = (set: SlotSet, tone: FurnitureTone, lang: 'en' | 'es'): ProbeCase[] => {
	const w = WORDS[lang];
	const dev: DevelopingText = {label: w.developing, asOf: w.asOf};
	const base = {lang: lang as Lang, tone, tag: longest(w.tags), developing: dev, sourceLabel: w.source, headline: null};
	const id = `${set.studio}/${set.format}/${set.camera}`;
	const s = set.slots;
	const out: ProbeCase[] = [];
	const vertical = set.format === 'vertical';
	out.push({...base, id: `${id}/tagRow`, tagRow: s.tagRow, ...(vertical && s.developingRight ? {developingRight: s.developingRight} : {})});
	if (!vertical && JSON.stringify(s.tagRowCaptioned) !== JSON.stringify(s.tagRow)) out.push({...base, id: `${id}/tagRowCaptioned`, tagRow: s.tagRowCaptioned});
	if (s.lowerThird) out.push({...base, id: `${id}/lowerThird`, lowerThird: s.lowerThird, headline: {text: w.headline, publishers: PUBLISHERS}, ...(vertical ? {tag: null, developing: null} : {})});
	// TAG_MAX_CHARS stress: twelve wide capitals (informational; the tag.long budget, not a real label)
	out.push({...base, id: `${id}/tagRow-stress`, tag: 'M'.repeat(TAG_MAX_CHARS), tagRow: s.tagRow, ...(vertical && s.developingRight ? {developingRight: s.developingRight} : {})});
	return out;
};

type Measured = {id: string; lang: string; row: M; tier: M; plate: (NonNullable<M> & {h: number | null}) | null; source: M; developingRight: M};
type M = {w: number | null; maxW: number} | null;

const main = async () => {
	const out = resolve(arg('out', join(tmpdir(), 'furniture-probe')) as string);
	mkdirSync(join(out, 'stills'), {recursive: true});
	const sets: SlotSet[] = [];
	const tones: Record<string, FurnitureTone> = {};
	const origin: string[] = [];
	for (const id of NEWS_STUDIO_IDS) {
		const landed = await studioSlots(id);
		if (landed) {
			sets.push(...landed.sets);
			tones[id] = landed.tone;
			origin.push(`${id}: ${landed.from}`);
		} else {
			sets.push(...SPEC_SLOTS[id]);
			tones[id] = FURNITURE_TONE[id];
			origin.push(`${id}: SPEC §6.3 values (no spec.ts yet)`);
		}
	}
	const cases: Record<Format, ProbeCase[]> = {landscape: [], vertical: []};
	for (const set of sets) for (const lang of ['en', 'es'] as const) cases[set.format].push(...casesFor(set, tones[set.studio], lang));
	const bundleDir = arg('bundle');
	const serveUrl = bundleDir && existsSync(join(bundleDir, 'index.html')) ? bundleDir : await bundle({entryPoint: join(ROOT, 'src', 'show', 'dev', 'furnitureProbeIndex.ts'), outDir: bundleDir});
	const browserExecutable = browserPath();
	const browser = await openBrowser('chrome', {browserExecutable});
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
					output: join(out, 'stills', `${list[i].id.replace(/\//g, '_')}_${list[i].lang}.png`),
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
	const lines: string[] = [`furniture width probe (T5b), ${new Date().toISOString()}`, ...origin.map((o) => `slots  ${o}`), ''];
	const over: string[] = [];
	const throws: string[] = [];
	const stress: string[] = []; // informational: the TAG_MAX_CHARS budget is not a guaranteed fit (K1)
	lines.push(['case'.padEnd(46), 'lang', 'part'.padEnd(16), 'width', 'maxW', 'verdict'].join('  '));
	for (const r of results) {
		const name = r.c.id.padEnd(46);
		if (r.error || !r.m) {
			const msg = r.error ?? 'no measurement logged';
			lines.push(`${name}  ${r.c.lang.padEnd(4)}  THROW ${msg}`);
			if (!r.c.id.endsWith('-stress')) throws.push(`${r.c.id} ${r.c.lang}: ${msg}`);
			else stress.push(`${r.c.id} ${r.c.lang}: ${msg}`);
			continue;
		}
		const parts: Array<[string, M]> = [['tag row', r.m.row], ['tag tier', r.m.tier], ['headline plate', r.m.plate], ['source tier', r.m.source], ['developingRight', r.m.developingRight]];
		for (const [part, v] of parts) {
			if (!v) continue;
			const fits = v.w !== null && v.w <= v.maxW;
			const verdict = v.w === null ? 'none drawn' : fits ? 'ok' : `OVER by ${v.w - v.maxW}`;
			const extra = part === 'headline plate' && r.m.plate?.h ? ` (h ${r.m.plate.h})` : '';
			lines.push(`${name}  ${r.c.lang.padEnd(4)}  ${part.padEnd(16)}  ${String(v.w ?? '-').padStart(5)}  ${String(v.maxW).padStart(4)}  ${verdict}${extra}`);
			if (v.w !== null && !fits && !r.c.id.endsWith('-stress')) over.push(`${r.c.id} ${r.c.lang} ${part}: ${v.w} > ${v.maxW}`);
		}
	}
	lines.push('', `cases ${results.length}, throws ${throws.length} (stress rows excluded), over ${over.length}`);
	for (const t of throws) lines.push(`THROW  ${t}`);
	for (const o of over) lines.push(`OVER   ${o}`);
	if (stress.length) {
		lines.push('', `stress (informational, not failures): ${stress.length} rows where ${TAG_MAX_CHARS} wide capitals throw. Every real label fits, but a dubbed tag at the TAG_MAX_CHARS budget can throw beside DEVELOPING in these rows.`);
		for (const t of stress) lines.push(`STRESS ${t}`);
	}
	writeFileSync(join(out, 'widths.txt'), lines.join('\n') + '\n');
	writeFileSync(join(out, 'widths.json'), JSON.stringify(results.map((r) => ({id: r.c.id, lang: r.c.lang, error: r.error, m: r.m})), null, 1));
	console.log(lines.join('\n'));
	process.exit(throws.length || over.length ? 1 : 0);
};

main().catch((e) => {
	console.error(e);
	process.exit(2);
});
