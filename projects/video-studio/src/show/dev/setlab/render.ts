/**
 * Set lab renderer (dev tool). Bundles src/show/dev/setlab/index.ts once, renders the cameras of one design as PNG
 * stills with one browser, measures them (measure.ts), and tiles one labelled contact sheet per design.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/setlab/render.ts --design a --all
 *       [--camera wide] [--out <dir>] [--bundle <dir>] [--no-measure] [--clip [camera]] [--push 1.04]
 *
 * Writes into <out> (default out/setlab/<design>):
 *   <design>-<camera>.png         every camera with every switch on (story, lower third, tags, channel mark, ON AIR;
 *                                 the card on cardWide)
 *   <design>-sheet.png            the contact sheet, each tile labelled with its camera
 *   <design>-measures.json        per camera: colour shares, each character's contrast against what is behind him,
 *                                 the lower third's (or tag row's) WCAG contrast; also the design's problems
 *   measure/                      the extra frames the measures need (no characters, no furniture, text only)
 *   <design>-<camera>-clip.mp4    with --clip: the 4-second clip (slow push-in), rendered at concurrency 2
 * Exit 1 when the design has problems (resolve.ts designProblems); the frames are still written.
 */
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {browserExecutable} from '../../../../scripts/qa/lib/bundle.ts';
import {CAMERA_ROLE, LAB_CAMERAS, type LabCameraId, type Rect, type SetLabProps} from './types.ts';
import {castContrast, colours, loadPng, textContrast} from './measure.ts';
import {DESIGN_KEYS} from './designs/keys.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..', '..');

const argv = process.argv.slice(2);
const has = (n: string) => argv.includes(`--${n}`);
const arg = (n: string): string | undefined => {
	const i = argv.indexOf(`--${n}`);
	const v = i >= 0 ? argv[i + 1] : undefined;
	return v && !v.startsWith('--') ? v : undefined;
};

type Info = {design: string; label: string; problems: string[]; outlinePx: number; cast: Partial<Record<'zoo' | 'badger', {head: Rect; shoulders: Rect}>>; storyBox: Rect | null};

const design = arg('design') as SetLabProps['design'] | undefined;
if (!design || !(DESIGN_KEYS as readonly string[]).includes(design)) {
	console.error('usage: render.ts --design a|b|c|p|p1|p2|p3 (--all | --camera <id>) [--out dir] [--bundle dir] [--no-measure] [--clip [camera]] [--push 1.04]');
	process.exit(2);
}
const one = arg('camera') as LabCameraId | undefined;
if (one && !LAB_CAMERAS.includes(one)) {
	console.error(`unknown camera ${one}; cameras: ${LAB_CAMERAS.join(', ')}`);
	process.exit(2);
}
const cameras: LabCameraId[] = has('all') || !one ? [...LAB_CAMERAS] : [one];
const out = resolve(arg('out') ?? join(ROOT, 'out', 'setlab', design));
const mdir = join(out, 'measure');
mkdirSync(mdir, {recursive: true});

const font = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'].find(existsSync);

/** One sheet: landscape tiles 640x360 three to a row, the vertical tiles 202x360 after them; a label strip under each tile. */
const sheet = (tiles: Array<{file: string; label: string; vertical: boolean}>, file: string) => {
	const W = 1920;
	let x = 0;
	let y = 0;
	const pos: string[] = [];
	const parts: string[] = [];
	tiles.forEach((t, i) => {
		const tw = t.vertical ? 202 : 640;
		if (x + tw > W) {
			x = 0;
			y += 388;
		}
		pos.push(`${x}_${y}`);
		const label = t.label.replace(/[:\\',]/g, ' ');
		const size = t.vertical ? 15 : 18;
		// the label sits in a strip UNDER the tile, so it never hides the desk, the source line or the badge
		const text = font ? `,drawtext=fontfile=${font}:text='${label}':x=6:y=h-21:fontsize=${size}:fontcolor=0xF4F6F8` : '';
		parts.push(`[${i}:v]scale=${tw}:360,pad=${tw}:388:0:0:color=0x0B0C0F${text}[t${i}]`);
		x += tw;
	});
	const H = y + 388;
	const inputs = tiles.flatMap((t) => ['-i', t.file]);
	const stack = tiles.length === 1 ? `[t0]pad=${W}:${H}:color=0x555A60[out]` : `${tiles.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${tiles.length}:layout=${pos.join('|')}:fill=0x555A60,pad=${W}:${H}:color=0x555A60[out]`;
	execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${parts.join(';')};${stack}`, '-map', '[out]', '-frames:v', '1', file]);
};

const main = async () => {
	const bundleDir = arg('bundle');
	// round D lab hygiene: a bundle made here without --bundle (about 300 MB in the temp dir) is removed when the run ends,
	// so repeated runs no longer fill the disk
	const ownBundle = !(bundleDir && existsSync(join(bundleDir, 'index.html')));
	const serveUrl = ownBundle ? await bundle({entryPoint: join(HERE, 'index.ts'), outDir: bundleDir, publicDir: join(ROOT, 'public')}) : (bundleDir as string);
	const exe = browserExecutable();
	const browserExecutableOpt = exe ?? undefined;
	const browser = await openBrowser('chrome', {browserExecutable: browserExecutableOpt});
	const report: Record<string, unknown> = {};
	const tiles: Array<{file: string; label: string; vertical: boolean}> = [];
	let problems: string[] = [];
	try {
		const still = async (props: SetLabProps, file: string): Promise<Info> => {
			const composition = await selectComposition({serveUrl, id: 'SetLab', inputProps: props, puppeteerInstance: browser, browserExecutable: browserExecutableOpt});
			await renderStill({composition, serveUrl, output: file, frame: 0, inputProps: composition.props, imageFormat: 'png', puppeteerInstance: browser, browserExecutable: browserExecutableOpt, overwrite: true});
			return (composition.props as SetLabProps).info as Info;
		};
		for (const camera of cameras) {
			const base: SetLabProps = {design, camera};
			const file = join(out, `${design}-${camera}.png`);
			const info = await still(base, file);
			problems = info.problems;
			const vertical = CAMERA_ROLE[camera].format === 'vertical';
			// a vertical tile is 202 px wide: its label is the camera id only
			tiles.push({file, label: vertical ? `${design} · ${camera}` : `${design} · ${camera} · ${info.label}`, vertical});
			console.log(`${camera}: ${file} (outline ${info.outlinePx.toFixed(2)} px)`);
			if (has('no-measure')) continue;
			const noCast = join(mdir, `${camera}-nocast.png`);
			const noFurn = join(mdir, `${camera}-nofurniture.png`);
			const textOnly = join(mdir, `${camera}-text.png`);
			await still({...base, cast: false}, noCast);
			await still({...base, furniture: false}, noFurn);
			// the lower third alone (or the tag row alone where the camera has none); no card, no chip
			await still({...base, channelMark: false, card: false}, textOnly);
			const full = loadPng(file);
			const nc = loadPng(noCast);
			const cast: Record<string, unknown> = {};
			for (const [who, b] of Object.entries(info.cast)) {
				if (!b) continue;
				cast[who] = {head: castContrast(full, nc, b.head), shoulders: castContrast(full, nc, b.shoulders)};
			}
			report[camera] = {
				label: info.label,
				outlinePx: Math.round(info.outlinePx * 100) / 100,
				colours: colours(full),
				cast,
				text: textContrast(loadPng(textOnly), loadPng(noFurn)),
			};
		}
		if (has('clip')) {
			const cc = (arg('clip') as LabCameraId | undefined) ?? 'wide';
			const props: SetLabProps = {design, camera: cc, clip: true, pushTo: arg('push') ? Number(arg('push')) : undefined};
			const composition = await selectComposition({serveUrl, id: 'SetLab', inputProps: props, puppeteerInstance: browser, browserExecutable: browserExecutableOpt});
			const file = join(out, `${design}-${cc}-clip.mp4`);
			await renderMedia({composition, serveUrl, codec: 'h264', outputLocation: file, inputProps: composition.props, concurrency: 2, puppeteerInstance: browser, browserExecutable: browserExecutableOpt, overwrite: true});
			console.log(`clip: ${file}`);
		}
	} finally {
		await browser.close({silent: true});
		if (ownBundle && !bundleDir) rmSync(serveUrl, {recursive: true, force: true});
	}
	const sheetFile = join(out, `${design}-sheet.png`);
	sheet(tiles, sheetFile);
	console.log(`sheet: ${sheetFile}`);
	if (!has('no-measure')) {
		const file = join(out, `${design}-measures.json`);
		writeFileSync(file, JSON.stringify({design, problems, cameras: report}, null, 1) + '\n');
		console.log(`measures: ${file}`);
		for (const [cam, r] of Object.entries(report) as Array<[string, any]>) {
			const c = Object.entries(r.cast as Record<string, any>)
				.map(([who, v]) => `${who} head ΔL* ${v.head?.deltaL ?? '-'} (${v.head?.wcag ?? '-'}:1) shoulders ΔL* ${v.shoulders?.deltaL ?? '-'}`)
				.join('; ');
			const t = r.text ? `text ${r.text.pairs.map((p: any) => `${p.a}/${p.b} ${p.wcag}:1`).join(', ')}; plate vs set ${r.text.plateVsSet}:1` : 'text -';
			console.log(`  ${cam.padEnd(8)} top3 ${r.colours.top3Share} colour ${r.colours.colourShare} | ${c} | ${t}`);
		}
	}
	if (problems.length) {
		console.error(`design ${design} has ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
		process.exitCode = 1;
	}
};

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
