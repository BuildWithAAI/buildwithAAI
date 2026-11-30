/**
 * Show overlay renderer (dev tool). Lays the engine's real furniture of one show render, and its narration, over one
 * or two background clips made elsewhere. See README.md here.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/overlay/render.ts \
 *       --slug 2026-11-29-weekly --from 0 --to 30 --bg clip1.mp4 [--bg clip2.mp4@15.1] --out overlay.mp4 \
 *       [--channel zoora-security] [--lang en] [--captions] [--concurrency 1|2]
 *
 * `--bg <file>[@<sec>]`: a clip and the show second its first frame plays at. Without @, the first clip starts at
 * --from and the second right after the first ends. A clip shorter than its window holds its last frame.
 * Everything is local: the clips are copied into a temporary public folder (next to --out, or under --work <dir>) with only this slug's timeline and
 * narration, the bundle is made without the webpack cache (node_modules is shared), and both are deleted at the end.
 */
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {browserExecutable} from '../../../../scripts/qa/lib/bundle.ts';
import type {OverlayBackground, OverlayProps} from './types.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..', '..');

const argv = process.argv.slice(2);
const all = (n: string): string[] => argv.flatMap((a, i) => (a === `--${n}` && argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []));
const arg = (n: string): string | undefined => all(n)[0];
const has = (n: string) => argv.includes(`--${n}`);

const usage = () => {
	console.error('usage: render.ts --slug <slug> --from <sec> --to <sec> --bg <file>[@<sec>] [--bg <file>[@<sec>]] --out <file.mp4> [--channel zoora-security] [--lang en] [--captions] [--concurrency 1|2]');
	process.exit(2);
};

const slug = arg('slug');
const out = arg('out');
const fromSec = Number(arg('from') ?? '0');
const toSec = Number(arg('to') ?? 'NaN');
const bgArgs = all('bg');
const channel = arg('channel') ?? 'zoora-security';
const lang = arg('lang') ?? 'en';
const concurrency = Number(arg('concurrency') ?? '1');
if (!slug || !out || !Number.isFinite(fromSec) || !Number.isFinite(toSec) || toSec <= fromSec || bgArgs.length < 1 || bgArgs.length > 2) usage();
if (!(concurrency >= 1 && concurrency <= 2)) {
	console.error('--concurrency must be 1 or 2 (the machine is shared)');
	process.exit(2);
}

type Probe = {durationSec: number; width: number; height: number; fps: string};
const probe = (file: string): Probe => {
	const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', file], {encoding: 'utf8'}));
	const s = j.streams?.[0];
	if (!s) throw new Error(`${file}: no video stream`);
	return {durationSec: Number(j.format.duration), width: s.width, height: s.height, fps: s.r_frame_rate};
};

const main = async () => {
	const tl = join(ROOT, 'public', 'generated', channel, slug as string, lang, 'timeline.json');
	if (!existsSync(tl)) throw new Error(`no timeline at ${tl}: run the voice step for this slug first`);
	const timeline = JSON.parse(readFileSync(tl, 'utf8')) as {narration?: string; totalMs: number};
	const narration = timeline.narration ?? `generated/${channel}/${slug}/${lang}/narration.wav`;

	// the temporary folder sits next to the output (or under --work), never in a shared temp dir
	const parent = resolve(arg('work') ?? dirname(resolve(out as string)));
	mkdirSync(parent, {recursive: true});
	const work = mkdtempSync(join(parent, '.overlay-tmp-'));
	try {
		// a small public folder: this slug's timeline and narration, and the clips
		const pub = join(work, 'public');
		const put = (rel: string, src: string) => {
			mkdirSync(dirname(join(pub, rel)), {recursive: true});
			copyFileSync(src, join(pub, rel));
		};
		put(`generated/${channel}/${slug}/${lang}/timeline.json`, tl);
		put(narration, join(ROOT, 'public', narration));
		const backgrounds: OverlayBackground[] = [];
		let next = fromSec;
		bgArgs.forEach((a, i) => {
			const m = /^(.*?)(?:@(\d+(?:\.\d+)?))?$/.exec(a) as RegExpExecArray;
			const file = resolve(m[1]);
			if (!existsSync(file)) throw new Error(`background ${i + 1}: no file at ${file}`);
			const p = probe(file);
			const ratio = p.width / p.height;
			if (Math.abs(ratio - 16 / 9) > 0.01) console.warn(`background ${i + 1}: ${p.width}x${p.height} is not 16:9; it is cropped to fill 1920x1080`);
			const atSec = m[2] !== undefined ? Number(m[2]) : next;
			const src = `overlay/bg-${i + 1}${extname(file).toLowerCase() || '.mp4'}`;
			put(src, file);
			backgrounds.push({src, atSec, durationSec: p.durationSec});
			next = atSec + p.durationSec;
			console.log(`background ${i + 1}: ${file} (${p.width}x${p.height}, ${p.fps} fps, ${p.durationSec.toFixed(2)} s) from show ${atSec.toFixed(2)} s`);
		});
		if (backgrounds.length === 2 && backgrounds[1].atSec <= backgrounds[0].atSec) throw new Error('the second clip must start after the first');
		if (backgrounds[0].atSec > fromSec) console.warn(`the first clip starts at ${backgrounds[0].atSec} s, after --from ${fromSec} s: the frames before it are black`);

		const serveUrl = await bundle({entryPoint: join(HERE, 'index.ts'), outDir: join(work, 'bundle'), publicDir: pub, rootDir: ROOT, enableCaching: false});
		const inputProps: OverlayProps = {channel, slug: slug as string, lang: lang as OverlayProps['lang'], fromSec, toSec, backgrounds, ...(has('captions') ? {captions: true} : {})};
		const exe = browserExecutable() ?? undefined;
		const composition = await selectComposition({serveUrl, id: 'ShowOverlay', inputProps, browserExecutable: exe});
		const file = resolve(out as string);
		mkdirSync(dirname(file), {recursive: true});
		let last = -1;
		await renderMedia({
			composition,
			serveUrl,
			codec: 'h264',
			outputLocation: file,
			inputProps: composition.props,
			concurrency,
			browserExecutable: exe,
			imageFormat: 'png',
			pixelFormat: 'yuv420p',
			colorSpace: 'bt709',
			crf: 12,
			x264Preset: 'slow',
			overwrite: true,
			onProgress: ({progress}) => {
				const p = Math.floor(progress * 10);
				if (p !== last) {
					last = p;
					console.log(`rendering ${p * 10}%`);
				}
			},
		});
		console.log(`done: ${file} (${composition.durationInFrames} frames, show ${fromSec}-${(fromSec + composition.durationInFrames / composition.fps).toFixed(2)} s)`);
	} finally {
		rmSync(work, {recursive: true, force: true});
	}
};

main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
