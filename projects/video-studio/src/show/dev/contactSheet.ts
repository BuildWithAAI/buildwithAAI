/**
 * Contact sheet of a show render (dev tool): bundles src/show/index.ts once, picks the frames worth inspecting
 * (sampleFrames.ts: every scene's start, middle and end, Badger's beats at their peak, the Rekt Meter after its sweep,
 * the diagram after its last node), renders them as PNG stills with one browser, and tiles them into labelled sheets.
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/contactSheet.ts --format landscape|vertical \
 *     [--channel _dev] [--slug zoo-badger-demo] [--lang en] [--short short1] [--out <dir>] [--bundle <dir>] [--cols 4] \
 *     [--frames 10,200] [--channel-name "Name"] [--by-studio] [--rows 4]
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/contactSheet.ts --probes [--out <dir>]
 * --by-studio (news storyboards) tiles the frames of each studio on its own sheets: <format>-<studio>-sheet-<n>.png.
 * --probes renders the studio probe (dev/probeIndex.ts, ShowStudioProbe/V) through every camera of every news studio
 * on every backdrop, one sheet per studio and format: probe-<studio>-<format>.png (rows: backdrops; columns: cameras).
 * --channel-name sets the line under the show logo; omitted, the sheet shows what a render without the prop shows
 * (src/show/channel.ts: "Zoodger News" for zoora-security, none for _dev); --channel-name "" hides it.
 * Writes <out>/<format>/f<frame>.png and <out>/<format>-sheet-<n>.png. Needs ffmpeg and the preinstalled browser.
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import type {Format, ShowStoryboard, Timeline} from '../types.ts';
import {showMockTimeline} from './mockTimeline.ts';
import {sampleFrames, type Sample} from './sampleFrames.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {NEWS_STUDIO_IDS, TOPIC_IDS} from '../studio/types.ts';
import {shotNames, type ShotName} from '../layout/shots.ts';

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


type Tile = {file: string; label: string};

/** Tiles stills into labelled sheets: `cols` per row, at most `rows` rows per sheet. Returns the sheet paths. */
const tile = (files: Tile[], format: Format, cols: number, rows: number, out: string, name: string): string[] => {
	const tw = format === 'landscape' ? 640 : 300;
	const th = format === 'landscape' ? 360 : 534;
	const font = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'].find(existsSync);
	const perSheet = cols * rows;
	const sheets: string[] = [];
	for (let k = 0; k * perSheet < files.length; k++) {
		const batch = files.slice(k * perSheet, (k + 1) * perSheet);
		const inputs = batch.flatMap((f) => ['-i', f.file]);
		const label = (i: number) => batch[i].label.replace(/[:\\']/g, ' ');
		// round D repair (review:standards r1): the label sits in a band UNDER the whole scaled frame, never over its bottom
		// (it hid the DEV FIXTURE badge and the strap's foot on every landscape tile)
		const LB = font ? 34 : 0;
		const parts = batch.map((_, i) => `[${i}:v]scale=${tw}:${th}${font ? `,pad=iw:ih+${LB}:0:0:color=0x0B0C0F,drawtext=fontfile=${font}:text='${label(i)}':x=8:y=h-26:fontsize=18:fontcolor=0xF4F6F8` : ''}[t${i}]`);
		const n = Math.ceil(batch.length / cols);
		const layout = batch.map((_, i) => `${(i % cols) * tw}_${Math.floor(i / cols) * (th + LB)}`).join('|');
		const pad = batch.length === 1 ? `[t0]pad=${tw * cols}:${(th + LB) * n}[out]` : `${batch.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${batch.length}:layout=${layout}:fill=0xE6E8EB[out]`;
		const sheet = join(out, `${name}-sheet-${k + 1}.png`);
		execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${parts.join(';')};${pad}`, '-map', '[out]', '-frames:v', '1', sheet]);
		sheets.push(sheet);
	}
	return sheets;
};

/** --probes: every news studio through each of its distinct cameras (one per intent) on every backdrop. */
const probes = async () => {
	const out = resolve(arg('out', join(ROOT, 'out', 'show', 'contact', 'studio-probes')) as string);
	const bundleDir = arg('bundle');
	const serveUrl = bundleDir && existsSync(join(bundleDir, 'index.html')) ? bundleDir : await bundle({entryPoint: join(ROOT, 'src', 'show', 'dev', 'probeIndex.ts'), outDir: bundleDir});
	const browserExecutable = browserPath();
	const browser = await openBrowser('chrome', {browserExecutable});
	const sheets: string[] = [];
	for (const studio of NEWS_STUDIO_IDS) {
		for (const format of ['landscape', 'vertical'] as const) {
			const dir = join(out, studio, format);
			mkdirSync(dir, {recursive: true});
			const id = format === 'landscape' ? 'ShowStudioProbe' : 'ShowStudioProbeV';
			// one column per distinct camera; the first intent that reaches it names it
			const cams = new Map<string, ShotName>();
			for (const intent of shotNames(format) as ShotName[])
				for (const topic of TOPIC_IDS) {
					const cam = STUDIO_SPECS[studio].camera(format, intent, {seg: intent === 'wideL' ? 'outroEndScreen' : 'desk', topic, hasCard: false});
					if (!cams.has(cam.id)) cams.set(cam.id, intent);
				}
			const files: Tile[] = [];
			for (const topic of TOPIC_IDS)
				for (const [camId, intent] of cams) {
					const inputProps = {format, studio, intent, topic};
					const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable, puppeteerInstance: browser});
					const cam = STUDIO_SPECS[studio].camera(format, intent, {seg: intent === 'wideL' ? 'outroEndScreen' : 'desk', topic, hasCard: false});
					const file = join(dir, `${camId}-${topic}.png`);
					await renderStill({composition, serveUrl, output: file, frame: 0, inputProps, imageFormat: 'png', puppeteerInstance: browser, browserExecutable, overwrite: true});
					files.push({file, label: `${studio} ${cam.id}${cam.substitute ? ' (sub)' : ''} ${topic}`});
					process.stdout.write('.');
				}
			sheets.push(...tile(files, format, cams.size, TOPIC_IDS.length, out, `probe-${studio}-${format}`));
		}
	}
	await browser.close({silent: true});
	process.stdout.write('\n');
	console.log(sheets.join('\n'));
};

const main = async () => {
	if (process.argv.includes('--probes')) return probes();
	const format = (arg('format', 'landscape') as Format) ?? 'landscape';
	const channel = arg('channel', '_dev') as string;
	const slug = arg('slug', 'zoo-badger-demo') as string;
	const lang = arg('lang', 'en') as string;
	const shortId = arg('short');
	const out = resolve(arg('out', join(ROOT, 'out', 'show', 'contact', slug)) as string);
	const cols = Number(arg('cols', format === 'landscape' ? '4' : '6'));
	const channelName = arg('channel-name'); // undefined: the render's own default (channel.ts); "" hides the line
	const sbFile = channel === '_dev' ? join(ROOT, 'src', 'show', 'dev', 'fixtures', slug, lang === 'en' ? 'storyboard.json' : `storyboard.${lang}.json`) : join(ROOT, 'content', channel, slug, lang === 'en' ? 'storyboard.json' : `storyboard.${lang}.json`);
	const sb = JSON.parse(readFileSync(sbFile, 'utf8')) as ShowStoryboard;
	const tlFile = join(ROOT, 'public', 'generated', channel, slug, lang, 'timeline.json');
	const tl: Timeline = existsSync(tlFile) ? JSON.parse(readFileSync(tlFile, 'utf8')) : showMockTimeline(sb);
	const only = arg('frames');
	const picked = sampleFrames(sb, format, tl, shortId);
	const samples: Sample[] = only ? only.split(',').map((f) => ({frame: Number(f), label: `frame ${f}`})) : picked.samples;
	const dir = join(out, format);
	mkdirSync(dir, {recursive: true});
	const bundleDir = arg('bundle');
	const serveUrl = bundleDir && existsSync(join(bundleDir, 'index.html')) ? bundleDir : await bundle({entryPoint: join(ROOT, 'src', 'show', 'index.ts'), outDir: bundleDir});
	const id = format === 'vertical' ? 'ShowShort' : 'ShowEpisode';
	const inputProps = {channel, slug, lang, ...(shortId ? {shortId} : {}), ...(channelName !== undefined ? {channelName} : {})};
	const browserExecutable = browserPath();
	const browser = await openBrowser('chrome', {browserExecutable});
	const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable, puppeteerInstance: browser});
	const files: Array<{file: string; label: string; frame: number; studio: string}> = [];
	for (const s of samples) {
		const file = join(dir, `f${String(s.frame).padStart(5, '0')}.png`);
		await renderStill({composition, serveUrl, output: file, frame: s.frame, inputProps: composition.props, imageFormat: 'png', puppeteerInstance: browser, browserExecutable, overwrite: true});
		files.push({file, label: `${s.frame}  ${s.label}`, frame: s.frame, studio: ''});
		process.stdout.write('.');
	}
	await browser.close({silent: true});
	process.stdout.write('\n');
	const scenes = picked.scenes as Array<{id: string; studio: string; from: number; frames: number}>;
	const studioAt = (f: number) => scenes.find((x) => f >= x.from && f < x.from + x.frames)?.studio ?? 'none';
	for (const f of files) f.studio = studioAt(f.frame);
	const groups = process.argv.includes('--by-studio') ? [...new Set(files.map((f) => f.studio))].map((st) => ({name: `${format}-${st}`, files: files.filter((f) => f.studio === st)})) : [{name: format, files}];
	const sheets: string[] = [];
	for (const g of groups) sheets.push(...tile(g.files, format, cols, Number(arg('rows', '4')), out, g.name));
	writeFileSync(join(out, `${format}-samples.json`), JSON.stringify({frames: picked.frames, scenes: picked.scenes, samples}, null, 1));
	console.log(sheets.join('\n'));
};

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
