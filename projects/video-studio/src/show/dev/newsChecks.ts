/**
 * T9, the news furniture DOM check (dev tool, needs the preinstalled browser; SPEC §9 T9, K4). It renders frames of a
 * news storyboard's episode and Shorts and reads the rendered DOM's `data-news` elements on every one of them:
 *  - F2: exactly one data-news="developing" on a frame whose scene is developing (D18), none on any other frame, and
 *    the label text drawn exactly once on the whole frame (a stray header-row badge would make two);
 *  - F1: at most one topic tag, present exactly when the scene has a tag, reading that tag's label;
 *  - F3: a headline plate only on a headline scene, only with its source tier, and both from THIS scene (its title,
 *    every publisher it cites); a landscape headline scene shows its plate from the plate's entry frame on (vertical:
 *    unless its card carries the title, D9);
 *  - every furniture element lies inside the frame;
 *  - a card's source line (data-part="sourceLine") only with its card: never before the card enters, and never over a
 *    card whose first node, bullet or row is not up yet (repair round 2).
 * Frames: the first 40 of every scene (every cut, wipe and authored transition starts there, and the outgoing scene's
 * tail is drawn under them), the last 2 of every scene, and every 15th frame.
 *  - no news element lies under a review badge (data-badge="review");
 *  - L1 (round 3): DEVELOPING only on a scene of a developing story (listed in news.stories under an incident one of
 *    whose scenes carries onScreen.developing) or a Badger beat inside such a run; worked out from the storyboard, not
 *    from the staging that draws it;
 *  - L2: in a Short, the picture drawn (data-backdrop / data-topic) is the one the backdrop rule gives the scene
 *    (resolveBackdrop);
 *  - L3: in the episode, the picture drawn is always the scene's own (never the outgoing story's), from the scene's
 *    first frame the tag is not the previous scene's (when they differ), and no source line names a publisher the
 *    scene does not cite;
 *  - plan-time warnings (plan.issues, staging.heroShort) are printed and counted as violations.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/newsChecks.ts [--slug news-studios-demo] \
 *     [--channel _dev] [--renders episode,<shortId>,...] [--out <dir>, default <tmpdir>/news-checks/<slug>] [--concurrency 2] [--every 15]
 *   ... newsChecks.ts --selftest   planted DOM facts, each with its exact message (no browser)
 * The bundle gets one extra entry module (written to the temp dir, never into src/) that logs the data-news elements
 * each time Remotion marks a frame ready. Writes <out>/news-checks.json; exit 0 = no violation, 1 = violations, 2 = error.
 */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderFrames, selectComposition} from '@remotion/renderer';
import type {ShowStoryboard, Timeline} from '../types.ts';
import {showMockTimeline} from './mockTimeline.ts';
import {developingStoryLabels, newsStories, resolveBackdrop, stageShow} from '../studio/resolve.ts';
import {spanAt, spansFrames} from '../timing.ts';
import {carriedBullets, opensSegmentIn, planShow, staticCard, type ShowPlan} from '../perf/plan.ts';
import {showLabel} from '../ui.ts';
import {scenePublishers} from '../sources.ts';
import {str} from '../segments.ts';
import {PLATE_IN, tagKeyAt} from '../furniture/rules.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const TAG = '[news-dom]';
const FIRST = 40;

type Item = {kind: string; text: string; x: number; y: number; w: number; h: number};
type Facts = {frame: number; items: Item[]; texts: string[]; pictures?: string[]};
export type Violation = {render: string; frame: number; scene: string; rule: string; msg: string};

/** In-page probe: wraps remotion_setFrame to learn the frame, and logs the data-news elements when the frame is ready. */
const PROBE = `(() => {
  let frame = null, ready = false, setFrame;
  const report = () => {
    const f = frame ?? window.remotion_initialFrame ?? 0;
    const items = [...document.querySelectorAll('[data-news],[data-badge="review"],[data-part="sourceLine"]')].map((el) => {
      // a wrapper of absolutely placed children has no box of its own: take the union of every box inside it
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const n of [el, ...el.querySelectorAll('*')]) {
        const r = n.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.width); y1 = Math.max(y1, r.y + r.height);
      }
      const box = x0 === Infinity ? {x: 0, y: 0, w: 0, h: 0} : {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
      return {kind: el.getAttribute('data-news') ?? (el.getAttribute('data-part') === 'sourceLine' ? 'cardSource' : 'review'), text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim(), ...box};
    });
    // the story picture each studio draws: data-backdrop (virtual set, ops desk), data-topic on the newsroom's backdrop
    const pictures = [...document.querySelectorAll('[data-backdrop],[data-part="backdrop"][data-topic]')].map((el) => el.getAttribute('data-backdrop') ?? el.getAttribute('data-topic'));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { const t = n.textContent.trim(); if (t) texts.push(t); }
    console.log(${JSON.stringify(TAG)} + JSON.stringify({frame: f, items, texts, pictures}));
  };
  Object.defineProperty(window, 'remotion_setFrame', {configurable: true, get: () => setFrame,
    set: (fn) => { setFrame = (f, ...rest) => { frame = f; return fn(f, ...rest); }; }});
  Object.defineProperty(window, 'remotion_renderReady', {configurable: true, get: () => ready,
    // React may commit the new frame just after Remotion marks it ready: read the DOM one task later, and only if
    // the page is still ready on the same frame (the renderer takes its screenshot after a round trip, so it is)
    set: (v) => { ready = v; if (v === true) { const f = frame; setTimeout(() => { if (ready && frame === f) report(); }, 0); } }});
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

/**
 * L1, from the storyboard alone: the scenes of a render that may show DEVELOPING: every scene listed under a developing
 * story (developingStoryLabels: one of its scenes carries onScreen.developing), except a correction, and a Badger beat
 * that follows one of them (in a Short: any beat, which carries the lead story).
 */
export const developingScenes = (sb: ShowStoryboard, staged: ReturnType<typeof stageShow>, vertical: boolean): Set<string> => {
	const dev = developingStoryLabels(sb);
	const ids = new Set(newsStories(sb).filter((st) => dev.has(st.incidentId)).flatMap((st) => st.sceneIds));
	const short = vertical && staged.spans.some((sp) => ids.has(sp.id));
	const out = new Set<string>();
	let open = false;
	staged.spans.forEach((sp) => {
		if (sp.segment === 'beat') {
			if (open || short) out.add(sp.id);
			return;
		}
		open = ids.has(sp.id) && sp.segment !== 'correction';
		if (open) out.add(sp.id);
	});
	return out;
};

/** The F1-F3 rules on one frame's DOM facts. */
export const frameViolations = (render: string, sb: ShowStoryboard, staged: ReturnType<typeof stageShow>, vertical: boolean, facts: Facts, size: {w: number; h: number}, plan?: ShowPlan): Violation[] => {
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
	// the tag the furniture rules give this frame (a backdrop wipe keeps the outgoing tag until the picture swaps)
	const tagKey = tagKeyAt(staged, k, local);
	if (tagKey) {
		const want = showLabel(sb, tagKey);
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
	// the plate's wipe starts at PLATE_IN with nothing shown yet, so it is on screen from the next frame
	const wantPlate = span.segment === 'headline' && !!title && !(vertical && sc.rekt) && local > PLATE_IN;
	if (wantPlate && !heads.length) bad('F3', 'a headline scene shows no headline plate');

	// a card's source line comes only with its card, and never over a card with nothing on it yet
	const cardSrc = of('cardSource').filter((i) => i.w > 0 && i.h > 0 && i.x < size.w && i.x + i.w > 0);
	if (plan && cardSrc.length) {
		const p = plan.scenes[k];
		const still = staticCard({news: true, full: p.cam.full, vertical, k, segmentStart: opensSegmentIn(staged.spans, k), held: p.cardEnterAt !== null});
		const cardAt = still ? 0 : p.reveals.card;
		// a desk card that keeps the bullets before it has content from its first frame
		const kept = carriedBullets(sb, staged.spans, k, vertical ? 'vertical' : 'landscape').length > 0;
		const first = !kept && ['howItWorked', 'desk', 'scamOfTheWeek'].includes(span.segment) ? p.reveals.items[0] : undefined;
		if (!p.hasCard) bad('source', 'a card source line on a scene with no card');
		else if (local < cardAt) bad('source', `a card source line before its card (card enters at local ${cardAt}, frame is local ${local})`);
		else if (first !== undefined && local < first) bad('source', `a card source line over a card with no content yet (first item at local ${first}, frame is local ${local})`);
	}

	// L1: DEVELOPING belongs to a developing story's own scenes (and the Badger beats among them), never to a head or
	// tail scene, a tip, a correction or the sign-off
	if (dev.length && !developingScenes(sb, staged, vertical).has(span.id)) bad('L1', `DEVELOPING on the ${span.segment} scene ${span.id}, which is not a scene of a developing story`);
	// L2 / L3: the picture behind the hosts is the scene's own
	const pics = [...new Set(facts.pictures ?? [])];
	const wantPic = vertical ? resolveBackdrop(sb, span.id) : st.topic;
	for (const pic of pics) if (pic !== wantPic) bad(vertical ? 'L2' : 'L3', `the ${pic} picture is drawn on ${span.id}, whose picture is ${wantPic}${vertical ? ' (the backdrop rule)' : ''}`);
	// L3: from the first frame of a scene, never the previous scene's tag or another scene's source
	const prevTag = k > 0 ? staged.scenes[k - 1].tag : null;
	if (prevTag && prevTag !== st.tag && tags.some((t) => t.text === showLabel(sb, prevTag))) bad('L3', `the previous scene's tag "${showLabel(sb, prevTag)}" is drawn on ${span.id}`);
	const pubsHere = scenePublishers(sb, sc);
	for (const c of of('cardSource').filter((i) => i.w > 0 && i.h > 0)) if (pubsHere.length && !pubsHere.some((p) => c.text.includes(p))) bad('L3', `the source line "${c.text}" names none of ${span.id}'s publishers`);

	// no news element under a review badge (DEV FIXTURE, SILENT PREVIEW, MACHINE TRANSLATION sit in a reserved band)
	const sized = (i: Item) => i.w > 0 && i.h > 0;
	const meets = (a: Item, b: Item) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
	for (const r of of('review').filter(sized))
		for (const i of facts.items.filter((x) => x.kind !== 'review' && sized(x) && meets(x, r))) bad('review', `data-news="${i.kind}" ("${i.text}") is under the review badge "${r.text}"`);

	for (const i of facts.items) {
		// a card's source line slides in with its card from beyond the frame edge: not furniture
		if (i.kind === 'review' || i.kind === 'cardSource') continue;
		// a segment tag before its entrance frame draws nothing; a rule-bearing element with no size is not on screen
		if (i.w <= 0 || i.h <= 0) {
			if (i.kind !== 'segment') bad('bounds', `data-news="${i.kind}" has no size`);
		}
		else if (i.x < -0.5 || i.y < -0.5 || i.x + i.w > size.w + 0.5 || i.y + i.h > size.h + 0.5) bad('bounds', `data-news="${i.kind}" leaves the frame (${Math.round(i.x)},${Math.round(i.y)} ${Math.round(i.w)}x${Math.round(i.h)})`);
	}
	return out;
};

/**
 * --selftest: planted DOM facts on the demo fixture, each with the exact message T9 must give (proof that T9 can fail).
 * Pure: no browser. Exit 0 when every planted case gives exactly its messages.
 */
export const selfTest = (): string[] => {
	const sb = JSON.parse(readFileSync(join(ROOT, 'src', 'show', 'dev', 'fixtures', 'news-studios-demo', 'storyboard.json'), 'utf8')) as ShowStoryboard;
	const st = stageShow(sb, showMockTimeline(sb), 'landscape', null, 30);
	const at = (id: string, local = 20) => (st.spans.find((s) => s.id === id) as {from: number}).from + local;
	const box = {x: 100, y: 900, w: 300, h: 40};
	const dev: Item = {kind: 'developing', text: 'DEVELOPING as of Nov 29, 06:00 UTC', ...box};
	const tag = (text: string, o: Partial<Item> = {}): Item => ({kind: 'tag', text, ...box, ...o});
	const plate: Item = {kind: 'headline', text: 'Example Court orders FixtureVault to return deposits', ...box, y: 950};
	const src: Item = {kind: 'source', text: 'Source: Example Wire International Security Desk', ...box, y: 1000};
	const badge: Item = {kind: 'review', text: 'DEV FIXTURE · not real news', x: 1456, y: 982, w: 368, h: 44};
	const cases: Array<[string, Facts, string[]]> = [
		['two DEVELOPING on s04', {frame: at('s04'), items: [dev, dev, tag('INCIDENT')], texts: ['DEVELOPING', 'DEVELOPING']}, ['[F2] 2 data-news="developing" elements on a developing frame (want exactly 1)', '[F2] the label "DEVELOPING" is drawn 2 times on the frame (want 1)']],
		['DEVELOPING on s07', {frame: at('s07'), items: [dev, tag('ENFORCEMENT'), plate, src], texts: ['DEVELOPING']}, ['[F2] 1 data-news="developing" on a frame that is not developing', '[L1] DEVELOPING on the headline scene s07, which is not a scene of a developing story']],
		['no tag on s04', {frame: at('s04'), items: [dev], texts: ['DEVELOPING']}, ['[F1] scene has tag INCIDENT but 0 tag elements are drawn']],
		['plate on desk s08', {frame: at('s08'), items: [tag('ENFORCEMENT'), plate, src], texts: []}, ['[F3] a headline plate ("Example Court orders FixtureVault to return deposits") on a desk scene', '[F3] the plate reads "Example Court orders FixtureVault to return deposits", not this scene\'s title "What happened"']],
		['plate without source on s07', {frame: at('s07'), items: [tag('ENFORCEMENT'), plate], texts: []}, ['[F3] a headline plate without its source tier']],
		['tag off frame on s07', {frame: at('s07'), items: [tag('ENFORCEMENT', {x: 1900}), plate, src], texts: []}, ['[bounds] data-news="tag" leaves the frame (1900,900 300x40)']],
		['DEVELOPING under the review badge on s04', {frame: at('s04'), items: [{...dev, x: 1475, y: 922, w: 347, h: 84}, tag('INCIDENT'), badge], texts: ['DEVELOPING']}, ['[review] data-news="developing" ("DEVELOPING as of Nov 29, 06:00 UTC") is under the review badge "DEV FIXTURE · not real news"']],
		['clean s07', {frame: at('s07', 30), items: [tag('ENFORCEMENT'), plate, src, {...badge, y: 1031}], texts: []}, []],
	];
	// a card's source line: before the card, over an empty card, on a scene with no card; and the wipe's tag rule
	const tl = showMockTimeline(sb);
	const plan = planShow({sb, tl, spans: st.spans, format: 'landscape', fps: 30, frames: spansFrames(st.spans), seed: 'selftest', staged: st});
	const pk = (id: string) => plan.scenes[st.spans.findIndex((x) => x.id === id)];
	const srcLine = (text: string): Item => ({kind: 'cardSource', text, x: 96, y: 966, w: 500, h: 44});
	const s04 = pk('s04');
	cases.push(
		['source before the s04 card', {frame: at('s04', s04.reveals.card - 1), items: [dev, tag('INCIDENT'), srcLine('Source: FixtureSwap')], texts: ['DEVELOPING']}, [`[source] a card source line before its card (card enters at local ${s04.reveals.card}, frame is local ${s04.reveals.card - 1})`]],
		['source on the card-less s10', {frame: at('s10', 10), items: [tag('INDUSTRY'), srcLine('Source: FixtureChain')], texts: []}, ['[source] a card source line on a scene with no card']],
		['clean s18: its card keeps the bullets of s17', {frame: at('s18', 2), items: [dev, tag('REGULATION'), srcLine('Source: Example Wire')], texts: ['DEVELOPING']}, []],
		['clean s04 with its card', {frame: at('s04', s04.reveals.card + 12), items: [dev, tag('INCIDENT'), srcLine('Source: FixtureSwap')], texts: ['DEVELOPING']}, []],
		// L3 (round 3): from the first frame of s09 the tag and the picture are its own, never the court story's
		['the court tag and courthouse on s09', {frame: at('s09', 1), items: [tag('ENFORCEMENT')], texts: [], pictures: ['courts']}, ['[F1] tag reads "ENFORCEMENT", want "INDUSTRY"', '[L3] the courts picture is drawn on s09, whose picture is neutral', '[L3] the previous scene\'s tag "ENFORCEMENT" is drawn on s09']],
		['the new tag and picture on s09', {frame: at('s09', 1), items: [tag('INDUSTRY')], texts: [], pictures: ['neutral']}, []],
		['the court card\'s source line on s09', {frame: at('s09', 20), items: [tag('INDUSTRY'), {...plate, text: 'FixtureChain says it has completed the move of its customer support desk'}, {...src, text: 'Source: FixtureChain'}, srcLine('Source: Example Wire International Security Desk')], texts: [], pictures: ['neutral']}, ['[source] a card source line on a scene with no card', '[L3] the source line "Source: Example Wire International Security Desk" names none of s09\'s publishers']],
		// L1: the room explanation is a head scene: no DEVELOPING there (F2 sees the staging, L1 the storyboard)
		['DEVELOPING on the head scene s02b', {frame: at('s02b'), items: [dev], texts: ['DEVELOPING']}, ['[F2] 1 data-news="developing" on a frame that is not developing', '[L1] DEVELOPING on the desk scene s02b, which is not a scene of a developing story']],
	);
	const fails: string[] = [];
	for (const [name, facts, want] of cases) {
		const got = frameViolations('episode', sb, st, false, facts, {w: 1920, h: 1080}, plan).map((v) => `[${v.rule}] ${v.msg}`);
		if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
	}
	// L2: a Short's sign-off shows the plain wall (the backdrop rule), not the lead story's courthouse
	const vs = stageShow(sb, showMockTimeline(sb), 'vertical', 'short-courts', 30);
	const s21 = (vs.spans.find((x) => x.id === 's21') as {from: number}).from + 20;
	const short: Array<[string, Facts, string[]]> = [
		['the courthouse behind the courts Short\'s sign-off', {frame: s21, items: [], texts: [], pictures: ['courts']}, ['[L2] the courts picture is drawn on s21, whose picture is neutral (the backdrop rule)']],
		['the plain wall behind the courts Short\'s sign-off', {frame: s21, items: [], texts: [], pictures: ['neutral']}, []],
	];
	for (const [name, facts, want] of short) {
		const got = frameViolations('short-courts', sb, vs, true, facts, {w: 1080, h: 1920}).map((v) => `[${v.rule}] ${v.msg}`);
		if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
	}
	return fails;
};

const main = async () => {
	if (process.argv.includes('--selftest')) {
		const fails = selfTest();
		for (const f of fails) console.log(`FAIL ${f}`);
		console.log(`T9 self-test: ${fails.length ? `${fails.length} planted case(s) wrong` : 'every planted defect gives its exact message'}`);
		process.exit(fails.length ? 1 : 0);
	}
	const channel = arg('channel', '_dev') as string;
	const slug = arg('slug', 'news-studios-demo') as string;
	const every = Number(arg('every', '15'));
	const concurrency = Number(arg('concurrency', '2'));
	// scratch by default: a reviewer's run never writes under out/
	const out = resolve(arg('out', join(tmpdir(), 'news-checks', slug)) as string);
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
		// plan-time warnings (staging.heroShort): printed and counted, a weekly must have none
		const plan = planShow({sb, tl, spans: staged.spans, format: vertical ? 'vertical' : 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'news-checks', staged});
		for (const i of plan.issues) {
			console.log(`${render}: plan ${i.level} ${i.code} ${i.where}: ${i.msg}`);
			violations.push({render, frame: -1, scene: i.where, rule: 'plan', msg: `${i.code}: ${i.msg}`});
		}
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
			const v = frameViolations(render, sb, staged, vertical, fa, size, plan);
			n += v.length;
			violations.push(...v);
			if (fa.items.some((i) => i.kind === 'developing')) devFrames++;
		}
		summary.push({render, frames: composition.durationInFrames, checked: frames.length - still.length, developingFrames: devFrames, violations: n + still.length});
		console.log(`${render}: ${frames.length - still.length}/${frames.length} frames checked, ${devFrames} with DEVELOPING, ${n + still.length} violation(s)`);
	}
	await browser.close({silent: true});
	rmSync(probeDir, {recursive: true, force: true});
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
