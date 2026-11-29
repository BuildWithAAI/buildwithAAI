/**
 * T9, the news furniture DOM check (dev tool, needs the preinstalled browser; SPEC §9 T9, K4). It renders frames of a
 * news storyboard's episode and Shorts and reads the rendered DOM's `data-news` elements on every one of them:
 *  - F2: exactly one data-news="developing" on a frame whose scene is developing (D18), none on any other frame, and
 *    the label text drawn exactly once on the whole frame (a stray header-row badge would make two);
 *  - F1: at most one topic tag, present exactly when the scene has a tag, reading that tag's label;
 *  - F3: a headline plate only on a headline scene, only with its source tier, and both from THIS scene (its title,
 *    every publisher it cites); a landscape headline scene shows its plate from the plate's entry frame on (vertical:
 *    unless its card carries the title, D9);
 *  - every furniture element lies inside the frame.
 * Frames: the first 40 of every scene (every cut, wipe and authored transition starts there, and the outgoing scene's
 * tail is drawn under them), the last 2 of every scene, and every 15th frame.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/newsChecks.ts [--slug news-studios-demo] \
 *     [--channel _dev] [--renders episode,<shortId>,...] [--out <dir>] [--concurrency 2] [--every 15]
 * The bundle gets one extra entry module (written to the temp dir, never into src/) that logs the data-news elements
 * each time Remotion marks a frame ready. Writes <out>/news-checks.json; exit 0 = no violation, 1 = violations, 2 = error.
 */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderFrames, selectComposition} from '@remotion/renderer';
import type {ShowStoryboard, Timeline} from '../types.ts';
import {showMockTimeline} from './mockTimeline.ts';
import {stageShow} from '../studio/resolve.ts';
import {spanAt} from '../timing.ts';
import {showLabel} from '../ui.ts';
import {scenePublishers} from '../sources.ts';
import {str} from '../segments.ts';
import {PLATE_IN} from '../furniture/rules.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const TAG = '[news-dom]';
const FIRST = 40;

type Item = {kind: string; text: string; x: number; y: number; w: number; h: number};
type Facts = {frame: number; items: Item[]; texts: string[]};
export type Violation = {render: string; frame: number; scene: string; rule: string; msg: string};

/** In-page probe: wraps remotion_setFrame to learn the frame, and logs the data-news elements when the frame is ready. */
const PROBE = `(() => {
  let frame = null, ready = false, setFrame;
  const report = () => {
    const f = frame ?? window.remotion_initialFrame ?? 0;
    const items = [...document.querySelectorAll('[data-news]')].map((el) => {
      const r = el.getBoundingClientRect();
      return {kind: el.getAttribute('data-news'), text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim(), x: r.x, y: r.y, w: r.width, h: r.height};
    });
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { const t = n.textContent.trim(); if (t) texts.push(t); }
    console.log(${JSON.stringify(TAG)} + JSON.stringify({frame: f, items, texts}));
  };
  Object.defineProperty(window, 'remotion_setFrame', {configurable: true, get: () => setFrame,
    set: (fn) => { setFrame = (f, ...rest) => { frame = f; return fn(f, ...rest); }; }});
  Object.defineProperty(window, 'remotion_renderReady', {configurable: true, get: () => ready,
    set: (v) => { ready = v; if (v === true) report(); }});
})();
`;

const arg = (name: string, def?: string): string | undefined => {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? process.argv[i + 1] : def;
};

/** The frames T9 looks at: the first 40 and last 2 of every scene, and every `every`-th frame. */
export const checkFrames = (spans: Array<{from: number; durationInFrames: number}>, total: number, every: number): number[] => {
	const set = new Set<number>();
	for (const s of spans) {
		for (let i = 0; i < Math.min(FIRST, s.durationInFrames); i++) set.add(s.from + i);
		for (let i = Math.max(0, s.durationInFrames - 2); i < s.durationInFrames; i++) set.add(s.from + i);
	}
	for (let f = 0; f < total; f += every) set.add(f);
	return [...set].filter((f) => f >= 0 && f < total).sort((a, b) => a - b);
};

/** The F1-F3 rules on one frame's DOM facts. */
export const frameViolations = (render: string, sb: ShowStoryboard, staged: ReturnType<typeof stageShow>, vertical: boolean, facts: Facts, size: {w: number; h: number}): Violation[] => {
	const out: Violation[] = [];
	const span = spanAt(staged.spans, facts.frame);
	if (!span) return [{render, frame: facts.frame, scene: '-', rule: 'span', msg: 'no scene at this frame'}];
	const k = staged.spans.indexOf(span);
	const st = staged.scenes[k];
	const sc = sb.scenes[span.index];
	const local = facts.frame - span.from;
	const bad = (rule: string, msg: string) => out.push({render, frame: facts.frame, scene: span.id, rule, msg});
	const of = (kind: string) => facts.items.filter((i) => i.kind === kind);

	const dev = of('developing');
	if (st.developing) {
		if (dev.length !== 1) bad('F2', `${dev.length} data-news="developing" elements on a developing frame (want exactly 1)`);
		else {
			if (!dev[0].text.includes(st.developing.label)) bad('F2', `DEVELOPING reads "${dev[0].text}", not "${st.developing.label}"`);
			if (st.developing.asOf && !dev[0].text.includes(st.developing.asOf)) bad('F2', `DEVELOPING has no "${st.developing.asOf}" ("${dev[0].text}")`);
		}
		const n = facts.texts.filter((t) => t === st.developing?.label).length;
		if (n !== 1) bad('F2', `the label "${st.developing.label}" is drawn ${n} times on the frame (want 1)`);
	} else if (dev.length) bad('F2', `${dev.length} data-news="developing" on a frame that is not developing`);

	const tags = of('tag');
	if (tags.length > 1) bad('F1', `${tags.length} topic tags on one frame`);
	if (st.tag) {
		const want = showLabel(sb, st.tag);
		if (tags.length !== 1) bad('F1', `scene has tag ${want} but ${tags.length} tag elements are drawn`);
		else if (tags[0].text !== want) bad('F1', `tag reads "${tags[0].text}", want "${want}"`);
	} else if (tags.length) bad('F1', `a tag ("${tags[0].text}") on a scene with no tag`);

	const heads = of('headline');
	const srcs = of('source');
	if (heads.length > 1) bad('F3', `${heads.length} headline plates on one frame`);
	if (srcs.length > heads.length) bad('F3', `${srcs.length} lower-third source tiers for ${heads.length} headline plates`);
	if (heads.length && span.segment !== 'headline') bad('F3', `a headline plate ("${heads[0].text}") on a ${span.segment} scene`);
	if (heads.length && !srcs.length) bad('F3', 'a headline plate without its source tier');
	const title = str(sc, 'title');
	if (heads.length && title && heads[0].text !== title) bad('F3', `the plate reads "${heads[0].text}", not this scene's title "${title}"`);
	if (srcs.length) for (const p of scenePublishers(sb, sc)) if (!srcs[0].text.includes(p)) bad('F3', `the source tier "${srcs[0].text}" lacks this scene's publisher "${p}"`);
	const wantPlate = span.segment === 'headline' && !!title && !(vertical && sc.rekt) && local >= PLATE_IN;
	if (wantPlate && !heads.length) bad('F3', 'a headline scene shows no headline plate');

	for (const i of facts.items) {
		if (i.w <= 0 || i.h <= 0) bad('bounds', `data-news="${i.kind}" has no size`);
		else if (i.x < -0.5 || i.y < -0.5 || i.x + i.w > size.w + 0.5 || i.y + i.h > size.h + 0.5) bad('bounds', `data-news="${i.kind}" leaves the frame (${Math.round(i.x)},${Math.round(i.y)} ${Math.round(i.w)}x${Math.round(i.h)})`);
	}
	return out;
};

const main = async () => {
	const channel = arg('channel', '_dev') as string;
	const slug = arg('slug', 'news-studios-demo') as string;
	const every = Number(arg('every', '15'));
	const concurrency = Number(arg('concurrency', '2'));
	const out = resolve(arg('out', join(ROOT, 'out', 'show', 'news-checks', slug)) as string);
	mkdirSync(out, {recursive: true});
	const sbFile = channel === '_dev' ? join(ROOT, 'src', 'show', 'dev', 'fixtures', slug, 'storyboard.json') : join(ROOT, 'content', channel, slug, 'storyboard.json');
	const sb = JSON.parse(readFileSync(sbFile, 'utf8')) as ShowStoryboard;
	const tlFile = join(ROOT, 'public', 'generated', channel, slug, 'en', 'timeline.json');
	const tl: Timeline = existsSync(tlFile) ? JSON.parse(readFileSync(tlFile, 'utf8')) : showMockTimeline(sb);
	const renders = (arg('renders') ?? ['episode', ...(sb.shorts ?? []).map((s) => s.id)].join(',')).split(',');

	const probeDir = mkdtempSync(join(tmpdir(), 'news-checks-'));
	const probeFile = join(probeDir, 'newsDomProbe.js');
	writeFileSync(probeFile, PROBE);
	const serveUrl: string = await bundle({
		entryPoint: join(ROOT, 'src', 'show', 'index.ts'),
		rootDir: ROOT,
		publicDir: join(ROOT, 'public'),
		enableCaching: false,
		onProgress: () => undefined,
		webpackOverride: (c) => ({...c, entry: [probeFile, ...(Array.isArray(c.entry) ? c.entry : [c.entry as string])]}),
	});
	const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE ?? (await import(join(ROOT, 'scripts', 'qa', 'lib', 'bundle.ts'))).browserExecutable();
	const browser = await openBrowser('chrome', {browserExecutable, logLevel: 'error'});
	const violations: Violation[] = [];
	const summary: Array<{render: string; frames: number; checked: number; developingFrames: number; violations: number}> = [];
	for (const render of renders) {
		const vertical = render !== 'episode';
		const shortId = vertical ? render : null;
		const staged = stageShow(sb, tl, vertical ? 'vertical' : 'landscape', shortId, 30);
		const id = vertical ? 'ShowShort' : 'ShowEpisode';
		const inputProps = {channel, slug, lang: 'en', ...(shortId ? {shortId} : {})};
		const composition = await selectComposition({serveUrl, id, inputProps, puppeteerInstance: browser, logLevel: 'error', timeoutInMilliseconds: 120_000});
		const frames = checkFrames(staged.spans, composition.durationInFrames, every);
		const facts = new Map<number, Facts>();
		const collect = async (list: number[]) =>
			renderFrames({
				composition, serveUrl, inputProps, frames: list, imageFormat: 'none', outputDir: null, concurrency, puppeteerInstance: browser, logLevel: 'error', timeoutInMilliseconds: 120_000,
				onStart: () => undefined, onFrameUpdate: () => undefined,
				onBrowserLog: (log) => {
					if (!log.text.startsWith(TAG)) return;
					const f = JSON.parse(log.text.slice(TAG.length)) as Facts;
					facts.set(f.frame, f); // the last report of a frame is its final DOM
				},
			});
		await collect(frames);
		const missing = frames.filter((f) => !facts.has(f));
		if (missing.length) await collect(missing);
		const still = frames.filter((f) => !facts.has(f));
		for (const f of still) violations.push({render, frame: f, scene: spanAt(staged.spans, f)?.id ?? '-', rule: 'probe', msg: 'the page reported no DOM facts for this frame'});
		const size = {w: composition.width, h: composition.height};
		let n = 0;
		let devFrames = 0;
		for (const f of frames) {
			const fa = facts.get(f);
			if (!fa) continue;
			const v = frameViolations(render, sb, staged, vertical, fa, size);
			n += v.length;
			violations.push(...v);
			if (fa.items.some((i) => i.kind === 'developing')) devFrames++;
		}
		summary.push({render, frames: composition.durationInFrames, checked: frames.length - still.length, developingFrames: devFrames, violations: n + still.length});
		console.log(`${render}: ${frames.length - still.length}/${frames.length} frames checked, ${devFrames} with DEVELOPING, ${n + still.length} violation(s)`);
	}
	await browser.close({silent: true});
	writeFileSync(join(out, 'news-checks.json'), JSON.stringify({slug, renders: summary, violations}, null, 1));
	for (const v of violations.slice(0, 40)) console.log(`  ${v.render} f${v.frame} ${v.scene} [${v.rule}] ${v.msg}`);
	console.log(`T9: ${summary.reduce((a, s) => a + s.checked, 0)} frames checked, ${violations.length} violation(s) -> ${join(out, 'news-checks.json')}`);
	process.exit(violations.length ? 1 : 0);
};

const isMain = (() => {
	try {
		return import.meta.url === `file://${process.argv[1]}`;
	} catch {
		return false;
	}
})();

if (isMain)
	main().catch((e) => {
		console.error(e);
		process.exit(2);
	});
