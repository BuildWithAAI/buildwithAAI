/**
 * Shortkit renderer (dev tool): outside-made shot clips + their narration files + our script -> one finished vertical
 * Short (1080 x 1920, 30 fps, H.264 + AAC), with the engine's own graphics and the project's sound. See README.md here.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/shortkit/makeShort.ts \
 *     --script script.json --clips <dir with sh1.mp4 ...> --narration <dir with sh1.wav ...> --out short.mp4 \
 *     [--music on|off] [--mood neutral|tension|light] [--concurrency 1|2] [--sheet sheet.png] [--badge "TEXT"] \
 *     [--faces 0.35,0.52] [--channel-name "Zoodger News"] [--python <venv python>] [--keep]
 *
 * Steps: check the script and the layout -> prepare the narration (prep_narration.py: 48 kHz, -14 LUFS, speech runs)
 * -> time the shots and the caption words -> plan the sound (audioPlan.ts) -> bundle and render the picture with the
 * lossless mix beside it, then the voice stem -> master (src/audio/tools/master_mix.py) -> the Episode's audio gate
 * (src/episode/tools/audio_check.py) -> a report next to the output. Everything is local: the temporary folder (next
 * to --out) holds the copies and the bundle and is deleted at the end (unless --keep).
 * Exit: 0 delivered, gate passed; 1 delivered but the gate or the master failed (see the reports); 2 bad input or a
 * step failed.
 */
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync, spawnSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {browserExecutable} from '../../../../scripts/qa/lib/bundle.ts';
import {parseScript, splitSourceLine, developingText, sourceRowText} from './script.ts';
import {layoutIssues, FACES_DEFAULT} from './layout.ts';
import {timeShotWords, pauseCuts, type PauseCut} from './words.ts';
import {planShortAudio, gainProbe, type ShowMood} from './audioPlan.ts';
import {buildPages, type CaptionPage} from '../../../episode/captions/pages.ts';
import {asManifest} from '../../../../scripts/audio/sfx/sfx.ts';
import {parseManifest} from '../../../../scripts/audio/music/manifest.ts';
import type {KitProps, KitShot} from './types.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..', '..');
const FPS = 30;
/** The breath after each shot's narration before the cut (seconds), and the sources card's length. */
export const BREATH_SEC = 0.25;
export const CARD_SEC = 2.5;

const argv = process.argv.slice(2);
const all = (n: string): string[] => argv.flatMap((a, i) => (a === `--${n}` && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []));
const arg = (n: string): string | undefined => all(n)[0];
const has = (n: string) => argv.includes(`--${n}`);
const die = (msg: string, code = 2): never => {
	console.error(msg);
	process.exit(code);
};

const usage = 'usage: makeShort.ts --script <script.json> --clips <dir> --narration <dir> --out <short.mp4> [--music on|off] [--mood neutral|tension|light] [--concurrency 1|2] [--sheet <png>] [--badge <text>] [--faces 0.35,0.52] [--channel-name <name>] [--python <python>] [--keep]';

type Probe = {durationSec: number; width: number; height: number; fps: number; frames: number};
const probe = (file: string): Probe => {
	const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_packets:format=duration', '-of', 'json', file], {encoding: 'utf8'}));
	const s = j.streams?.[0];
	if (!s) throw new Error(`${file}: no video stream`);
	const [n, d] = String(s.r_frame_rate).split('/').map(Number);
	return {durationSec: Number(j.format.duration), width: s.width, height: s.height, fps: d ? n / d : n, frames: Number(s.nb_read_packets)};
};

const run = (cmd: string, args: string[], what: string): number => {
	const r = spawnSync(cmd, args, {stdio: 'inherit', cwd: ROOT});
	if (r.error) die(`${what}: ${r.error.message}`);
	return r.status ?? 2;
};

const main = async () => {
	const scriptPath = arg('script');
	const clipsDir = arg('clips');
	const narrDir = arg('narration');
	const out = arg('out');
	if (!scriptPath || !clipsDir || !narrDir || !out) die(usage);
	if (!out!.endsWith('.mp4')) die('--out must be an .mp4');
	const music = (arg('music') ?? 'on') !== 'off';
	const mood = (arg('mood') ?? 'neutral') as ShowMood;
	if (!['neutral', 'tension', 'light'].includes(mood)) die('--mood must be neutral, tension or light');
	const concurrency = Number(arg('concurrency') ?? '2');
	if (!(concurrency >= 1 && concurrency <= 2)) die('--concurrency must be 1 or 2 (the machine is shared)');
	const facesArg = (arg('faces') ?? `${FACES_DEFAULT.top},${FACES_DEFAULT.bottom}`).split(',').map(Number);
	const faces = {top: facesArg[0], bottom: facesArg[1]};
	const channelName = arg('channel-name') ?? 'Zoodger News';
	const badges = all('badge');
	const python = arg('python') ?? process.env.SHORTKIT_PYTHON ?? join(ROOT, '.venv-audio', 'bin', 'python');
	if (!existsSync(python)) die(`no Python for the audio steps at ${python}: pass --python <.venv-audio/bin/python> (scripts/audio setup)`);

	// 1. the script and the layout
	const {script, issues} = parseScript(JSON.parse(readFileSync(resolve(scriptPath!), 'utf8')));
	for (const i of issues) console[i.level === 'error' ? 'error' : 'warn'](`script ${i.level}: ${i.where}: ${i.message}`);
	if (!script) die('the script has errors: nothing rendered');
	const lay = layoutIssues(faces);
	if (lay.length) die(`layout:\n  ${lay.join('\n  ')}`);
	const s = script!;

	// 2. the clips
	const clipInfo = s.shots.map((sh) => {
		const f = join(resolve(clipsDir!), `${sh.id}.mp4`);
		if (!existsSync(f)) die(`no clip for ${sh.id}: ${f}`);
		const p = probe(f);
		if (Math.abs(p.width / p.height - 9 / 16) > 0.01) console.warn(`clip ${sh.id}: ${p.width}x${p.height} is not 9:16; it is cropped to fill 1080x1920`);
		if (Math.abs(p.fps - FPS) > 0.01) console.warn(`clip ${sh.id}: ${p.fps.toFixed(3)} fps, played at 30 fps by time (frames may repeat or drop)`);
		return {file: f, ...p};
	});

	const outAbs = resolve(out!);
	mkdirSync(dirname(outAbs), {recursive: true});
	const O = outAbs.replace(/\.mp4$/, '');
	const work = mkdtempSync(join(resolve(arg('work') ?? dirname(outAbs)), '.shortkit-tmp-'));
	const keep = has('keep');
	try {
		const pub = join(work, 'public');
		mkdirSync(join(pub, 'clips'), {recursive: true});
		// 3. the narration: 48 kHz mono, -14 LUFS, speech runs
		const prepReport = join(work, 'narration.json');
		const st = run(python, ['-B', join(HERE, 'prep_narration.py'), '--in', resolve(narrDir!), '--ids', s.shots.map((x) => x.id).join(','), '--out', join(pub, 'narration'), '--report', prepReport], 'prep_narration');
		if (st !== 0) die('preparing the narration failed');
		const prep = JSON.parse(readFileSync(prepReport, 'utf8')) as {files: Array<{id: string; durationSec: number; speech: Array<[number, number]>; speechSec: number; lufs: number; truePeakDbtp: number; inputLufs: number}>};
		const byId = new Map(prep.files.map((f) => [f.id, f]));

		// 4. timing: each shot = its narration + the breath; then the sources card
		let at = 0;
		const shots: KitShot[] = [];
		const captions: CaptionPage[] = [];
		const audioShots: Array<{id: string; from: number; frames: number; speech: Array<{start: number; end: number}>}> = [];
		const notes: string[] = [];
		const pauses: Array<PauseCut & {shot: string}> = [];
		s.shots.forEach((sh, i) => {
			const n = byId.get(sh.id)!;
			const frames = Math.ceil((n.durationSec + BREATH_SEC) * FPS);
			const narrationFrames = Math.ceil(n.durationSec * FPS);
			if (n.speechSec < 4 - 0.5 || n.speechSec > 9 + 0.5) notes.push(`${sh.id}: ${n.speechSec.toFixed(2)} s of speech (a shot should hold 4-9 s)`);
			const clip = clipInfo[i];
			if (clip.durationSec + 1 / FPS < frames / FPS) notes.push(`${sh.id}: the clip is ${clip.durationSec.toFixed(2)} s, the shot ${(frames / FPS).toFixed(2)} s: its last frame holds for ${(frames / FPS - clip.durationSec).toFixed(2)} s`);
			const src = `clips/${sh.id}.mp4`;
			copyFileSync(clip.file, join(pub, src));
			const o = sh.onScreen;
			shots.push({
				id: sh.id,
				from: at,
				durationInFrames: frames,
				clip: src,
				clipFrames: Math.max(1, Math.floor(clip.durationSec * FPS + 1e-6)),
				narration: `narration/${sh.id}.wav`,
				narrationFrames,
				tag: o.tag.toUpperCase(),
				developing: o.developing ? developingText(o.asOf, 'en') : null,
				headline: o.headline,
				source: splitSourceLine(o.source) as {label: string; text: string},
				detail: typeof o.detail === 'string' && o.detail.trim() ? o.detail.trim() : null,
			});
			const runs = n.speech.map(([a, b]) => ({start: a, end: b}));
			const words = timeShotWords(sh.text, sh.spoken, runs, (at / FPS) * 1000);
			for (const c of pauseCuts(sh.spoken.trim().split(/\s+/).filter(Boolean), runs)) pauses.push({shot: sh.id, ...c});
			const endMs = ((at + frames) / FPS) * 1000;
			for (const p of buildPages(words, {lang: 'en'})) captions.push({...p, endMs: Math.min(endMs, p.endMs), startMs: Math.max((at / FPS) * 1000, p.startMs)});
			audioShots.push({id: sh.id, from: at, frames, speech: runs.map((r) => ({start: at / FPS + r.start, end: at / FPS + r.end}))});
			at += frames;
		});
		const inside = pauses.filter((x) => x.at === 'inside');
		if (inside.length) notes.push(`captions: ${inside.length} of ${pauses.length} pauses were placed inside a clause, by run lengths alone; look at the captions there: ${inside.map((x) => `${x.shot} "${x.after} | ${x.before}"`).join(', ')}`);
		const card = {from: at, durationInFrames: Math.round(CARD_SEC * FPS), rows: s.sources.map((x) => sourceRowText(x.label, x.publishedAt, 'en'))};
		const durationInFrames = at + card.durationInFrames;

		// 5. the sound plan
		let plan: KitProps['audio'] = null;
		if (music) {
			const musicM = parseManifest(JSON.parse(readFileSync(join(ROOT, 'public', 'audio', 'music', 'manifest.json'), 'utf8')));
			const sfxM = asManifest(JSON.parse(readFileSync(join(ROOT, 'public', 'audio', 'sfx', 'manifest.json'), 'utf8')));
			plan = planShortAudio({lang: 'en', slug: basename(O), durationInFrames, shots: audioShots, card: {from: card.from, frames: card.durationInFrames}, mood, music: musicM, sfx: sfxM});
			for (const rel of [...plan.beds.map((b) => b.file), ...plan.sfx.map((c) => c.file)]) {
				mkdirSync(dirname(join(pub, rel)), {recursive: true});
				copyFileSync(join(ROOT, 'public', rel), join(pub, rel));
			}
			writeFileSync(`${O}.audio-plan.json`, JSON.stringify({...plan, gainProbe: gainProbe(plan)}, null, 1) + '\n');
		}
		const props: KitProps = {lang: 'en', channelName, shots, card, captions, badges, audio: plan, stems: null, durationInFrames};
		writeFileSync(join(work, 'props.json'), JSON.stringify(props));

		// 6. bundle and render: the picture with the lossless mix beside it, then the voice stem
		const serveUrl = await bundle({entryPoint: join(HERE, 'index.ts'), outDir: join(work, 'bundle'), publicDir: pub, rootDir: ROOT, enableCaching: false});
		const exe = browserExecutable() ?? undefined;
		const composition = await selectComposition({serveUrl, id: 'KitShort', inputProps: props, browserExecutable: exe});
		let last = -1;
		const picture = join(work, 'picture.mp4');
		const mix = join(work, 'mix.wav');
		await renderMedia({
			composition,
			serveUrl,
			codec: 'h264',
			outputLocation: picture,
			inputProps: props,
			concurrency,
			browserExecutable: exe,
			imageFormat: 'png',
			pixelFormat: 'yuv420p',
			colorSpace: 'bt709',
			crf: 12,
			x264Preset: 'slow',
			overwrite: true,
			separateAudioTo: mix,
			onProgress: ({progress}) => {
				const p = Math.floor(progress * 10);
				if (p !== last) {
					last = p;
					console.log(`rendering ${p * 10}%`);
				}
			},
		});
		const voice = join(work, 'voice.wav');
		const vprops: KitProps = {...props, stems: ['voice']};
		const vcomp = await selectComposition({serveUrl, id: 'KitShort', inputProps: vprops, browserExecutable: exe});
		await renderMedia({composition: vcomp, serveUrl, codec: 'wav', outputLocation: voice, inputProps: vprops, concurrency, browserExecutable: exe, overwrite: true});
		console.log('rendered the picture, the mix and the voice stem');

		// 7. master and gate
		const ms = run(python, ['-B', join(ROOT, 'src', 'audio', 'tools', 'master_mix.py'), '--wav', mix, '--video', picture, '--out', outAbs, '--wav-out', join(work, 'master.wav'), '--report', `${O}.master.json`], 'master_mix');
		if (ms > 1) die('the master step failed');
		let gs = 0;
		if (plan) {
			gs = run(python, ['-B', join(ROOT, 'src', 'episode', 'tools', 'audio_check.py'), '--plan', `${O}.audio-plan.json`, '--mix', mix, '--voice', voice, '--delivered', outAbs, '--picture', picture, '--master', `${O}.master.json`, '--report', `${O}.audio.json`], 'audio_check');
			if (gs === 2) die('the audio gate could not run (bad input)');
		} else notes.push('music off: the Episode audio gate needs a plan with a bed, so only the master step measured this file');

		// 8. contact sheet (one frame per second) and the report
		const sheet = arg('sheet');
		if (sheet) {
			const secs = Math.ceil(durationInFrames / FPS);
			const cols = 6;
			const rows = Math.ceil(secs / cols);
			execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', outAbs, '-vf', `fps=1,scale=270:480,drawtext=text='%{eif\\:t\\:d} s':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=6:color=white`, '-frames:v', '1', resolve(sheet)]);
		}
		const report = {
			output: outAbs,
			durationSec: +(durationInFrames / FPS).toFixed(3),
			shots: shots.map((x, i) => ({id: x.id, fromSec: +(x.from / FPS).toFixed(3), sec: +(x.durationInFrames / FPS).toFixed(3), narrationSec: prep.files[i].durationSec, speechSec: prep.files[i].speechSec, narrationLufsIn: prep.files[i].inputLufs, developing: !!x.developing})),
			sourcesCard: {fromSec: +(card.from / FPS).toFixed(3), sec: CARD_SEC},
			captions: {
				pages: captions.length,
				method: 'spread, anchored at the pauses: no aligner works on outside audio; the spoken words are dealt to each file\'s measured speech runs (a pause goes to a full stop or a comma when the run lengths allow), share each run by their letters, and written words take their spoken words\' time (words.ts)',
				pauses: {total: pauses.length, afterFullStop: pauses.filter((x) => x.at === 'sentence').length, afterComma: pauses.filter((x) => x.at === 'clause').length, insideClause: pauses.filter((x) => x.at === 'inside')},
			},
			music: music ? {mood, bed: plan?.beds[0].cue, effects: plan?.sfx.map((c) => c.id)} : null,
			master: existsSync(`${O}.master.json`) ? `${O}.master.json` : null,
			gate: plan ? `${O}.audio.json` : null,
			gateExit: gs,
			masterExit: ms,
			notes,
		};
		writeFileSync(`${O}.shortkit.json`, JSON.stringify(report, null, 1) + '\n');
		for (const n of notes) console.warn(`note: ${n}`);
		console.log(`done: ${outAbs} (${report.durationSec} s; master exit ${ms}, gate exit ${gs})`);
		if (ms !== 0 || gs !== 0) process.exitCode = 1;
	} finally {
		if (!keep) rmSync(work, {recursive: true, force: true});
		else console.log(`kept the work folder: ${work}`);
	}
};

main().catch((e) => {
	console.error(e instanceof Error ? (e.stack ?? e.message) : e);
	process.exit(2);
});
