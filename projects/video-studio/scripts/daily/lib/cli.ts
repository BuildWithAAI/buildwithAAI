/**
 * CLI for the daily orchestrator. Exit codes:
 *   prepare  0 brief ready · 3 no video today · 1 error · 2 usage
 *   build    0 packet ready to approve · 1 packet written but NOT ready (or error) · 2 usage
 *   approve  0 approved and drafts written · 1 refused (not ready, stale, wrong reply) · 2 usage
 *   status   0
 *   publish-brief  0 brief.public.json written · 1 refused (its check failed) · 2 usage
 *   check-public   0 every file passes · 1 a file fails or a path is not allowed · 2 usage or git failed
 */
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {realExec, type Exec} from './exec.ts';
import {STUDIO_ROOT} from './paths.ts';
import {isDate, parseDateSlug} from './util.ts';

export const HELP = `Daily orchestrator for channel 2 (zoora-security). Run from projects/video-studio.

  node scripts/daily/run.ts prepare [--date YYYY-MM-DD] [--radar live|reuse|offline] [--pick <incident id>]
                                    [--format daily-short|what-we-know] [--force]
      Runs the radar (for the UTC day), picks today's story and 2 alternates, writes
      content/zoora-security/<date>-<slug>/brief.json and WRITER.md, out/daily/<date>/prepare.{json,md} (with any
      corrections to pin) and the day's Threat Brief draft from the radar (out/daily/<date>/threat-brief/).
      --date defaults to today in America/Chicago. --radar reuse reads the file an earlier run wrote (no fetches).
      Exit 0 brief ready, 3 no video today (the normal outcome without real analysis), 1 error.

  node scripts/daily/run.ts build <date-slug> [--only gates] [--skip voice,render,thumbnails,publish-kit]
      Runs the general claim gate (if present), the news gate, the voice (im_nicola), the ShowShort render, the
      thumbnails and the publish kit, then writes out/approval/<date-slug>/approval.html, approval.md and packet.json.
      Exit 0 ready to approve, 1 not ready (the packet says why).

  node scripts/daily/run.ts approve <date-slug> --reply "APPROVE <date-slug>" [--by owner] [--youtube-id <id>]
      Records content/zoora-security/<date-slug>/approval.json (who, when, version hashes) after checking the reply
      and that nothing changed since the packet was built, then writes the announcer and Threat Brief drafts and
      calls the creator-hub tools (a dry run unless the owner opted in: see docs/DAILY_BRIEF.md step 7).
      Never uploads: uploads stay manual in YouTube Studio.
      Later, --youtube-id <id> (without --reply) records the id of the manual upload and refreshes the drafts.

  node scripts/daily/run.ts status <date-slug>

  node scripts/daily/run.ts weekly prepare [--week 2026-W48] [--radar live|reuse|offline] [--lead <id>]
                                           [--include <id,id>] [--exclude <id,id>] [--allow-thin] [--force]
      The weekly broadcast (5 to 8 minutes, several stories). Reads the week's daily radar files and one 7-day sweep,
      plans the rundown and writes content/zoora-security/<Sunday>-weekly/brief.json, WRITER.md and research.md, plus
      out/daily/<week>/rundown.{md,json}. --week defaults to this week in America/Chicago.
      Exit 0 brief ready, 3 no broadcast this week (too few stories, too little sourced material, or a thin week
      without --allow-thin), 1 error.

  node scripts/daily/run.ts weekly check <Sunday>-weekly
      The pre-checks (length, labels, corrections, real analysis), the general claim gate and the news gate.
      Exit 0 pass, 1 findings. It never voices or renders: the weekly voice, render, packet and approve steps are not
      built yet, so no weekly broadcast can be approved or published.

  node scripts/daily/run.ts publish-brief <slug> [--migrate]
      Writes content/zoora-security/<slug>/brief.public.json from the local brief.json (the committed, default-deny
      public brief: no headlines, excerpts, quotes or links; a subject only when it vetted). It refuses a brief whose
      public form fails its check (a source id, slug or subject that is not in public form). --migrate also accepts a
      legacy brief (daily-brief@1) and rewrites storyboard.json sources and episode.json sources to the public form.

  node scripts/daily/run.ts check-public --staged | --all
      READ-ONLY. Checks every file the scheduled task is about to commit (--staged: git's staged files; --all: every
      tracked file under content/zoora-security, every file there without git; untracked work is not checked): only public radar copies and an episode's storyboard.json,
      episode.json, brief.public.json and approval.public.json are allowed, and each must pass its check (radar.py
      publish --check, the public brief and approval checks, the news gate in public mode, the episode check).
      Exit 0 only if everything passes; otherwise it prints the path and rule only.

Common options: --root <video-studio dir> (default: this checkout), --json (print the result as JSON).`;

/** Two paths name one directory (realpath); a path that cannot be resolved names none. */
const sameDir = (a: string, b: string): boolean => {
	try {
		return realpathSync(resolve(a)) === realpathSync(resolve(b));
	} catch {
		return false;
	}
};

const usage = (msg: string): number => {
	process.stderr.write(`daily: ${msg}\nRun with --help for usage.\n`);
	return 2;
};

export type MainDeps = {exec?: Exec; now?: () => Date; env?: NodeJS.ProcessEnv; out?: (s: string) => void; err?: (s: string) => void};

export const main = async (argv: string[], deps: MainDeps = {}): Promise<number> => {
	const out = deps.out ?? ((s: string) => process.stdout.write(`${s}\n`));
	const exec = deps.exec ?? realExec;
	const [cmd, ...rest] = argv;
	if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') {
		out(HELP);
		return cmd ? 0 : 2;
	}
	let parsed;
	try {
		parsed = parseArgs({
			args: rest,
			allowPositionals: true,
			options: {
				date: {type: 'string'},
				radar: {type: 'string'},
				pick: {type: 'string'},
				format: {type: 'string'},
				force: {type: 'boolean'},
				only: {type: 'string'},
				skip: {type: 'string'},
				reply: {type: 'string'},
				by: {type: 'string'},
				'youtube-id': {type: 'string'},
				week: {type: 'string'},
				lead: {type: 'string'},
				include: {type: 'string'},
				exclude: {type: 'string'},
				'allow-thin': {type: 'boolean'},
				root: {type: 'string'},
				json: {type: 'boolean'},
				migrate: {type: 'boolean'},
				staged: {type: 'boolean'},
				all: {type: 'boolean'},
				help: {type: 'boolean', short: 'h'},
			},
		});
	} catch (err) {
		return usage(err instanceof Error ? err.message : String(err));
	}
	const v = parsed.values;
	if (v.help) {
		out(HELP);
		return 0;
	}
	const root = v.root ?? STUDIO_ROOT;
	const log = v.json ? () => {} : out;
	const env = deps.env ?? process.env;

	if (cmd === 'prepare') {
		if (parsed.positionals.length) return usage('prepare takes no positional arguments');
		if (v.date !== undefined && !isDate(v.date)) return usage('--date must be YYYY-MM-DD');
		const radar = v.radar ?? 'live';
		if (radar !== 'live' && radar !== 'reuse' && radar !== 'offline') return usage('--radar must be live, reuse or offline');
		if (v.format !== undefined && v.format !== 'daily-short' && v.format !== 'what-we-know') return usage('--format must be daily-short or what-we-know');
		const {runPrepare} = await import('./prepare.ts');
		const r = runPrepare({root, date: v.date, radar, pick: v.pick, format: v.format as 'daily-short' | 'what-we-know' | undefined, force: v.force, exec, now: deps.now, env, log});
		if (v.json) out(JSON.stringify({exitCode: r.exitCode, date: r.date, dateSlug: r.dateSlug, decision: r.selection?.decision ?? null, reason: r.selection?.decisionReason ?? null, files: r.files, messages: r.messages}, null, 2));
		return r.exitCode;
	}

	if (cmd === 'weekly') {
		const [sub, target, ...more] = parsed.positionals;
		if ((sub !== 'prepare' && sub !== 'check') || more.length) return usage('weekly takes "prepare" or "check <Sunday>-weekly"');
		const list = (x?: string) => (x ?? '').split(',').map((t) => t.trim()).filter(Boolean);
		if (sub === 'prepare') {
			if (target) return usage('weekly prepare takes no positional argument (use --week 2026-W48)');
			if (v.week !== undefined && !/^\d{4}-?[Ww]\d{1,2}$/.test(v.week)) return usage('--week must be an ISO week such as 2026-W48');
			const radar = v.radar ?? 'live';
			if (radar !== 'live' && radar !== 'reuse' && radar !== 'offline') return usage('--radar must be live, reuse or offline');
			const {runWeeklyPrepare} = await import('./weekly-run.ts');
			const r = runWeeklyPrepare({root, week: v.week, radar, lead: v.lead, include: list(v.include), exclude: list(v.exclude), allowThin: v['allow-thin'], force: v.force, exec, now: deps.now, env, log});
			if (v.json) out(JSON.stringify({exitCode: r.exitCode, week: r.week, slug: r.slug, files: r.files, messages: r.messages}, null, 2));
			return r.exitCode;
		}
		if (!target || !parseDateSlug(target) || !/-weekly$/.test(target)) return usage('weekly check needs the broadcast\'s folder name, such as 2026-11-29-weekly');
		const {runWeeklyCheck} = await import('./weekly-run.ts');
		const r = await runWeeklyCheck({root, slug: target, exec, env, log});
		if (v.json) out(JSON.stringify(r, null, 2));
		return r.exitCode;
	}

	if (cmd === 'check-public') {
		if (parsed.positionals.length || v.staged === v.all) return usage('check-public takes exactly one of --staged or --all');
		if (v.staged && !sameDir(root, STUDIO_ROOT)) {
			// repair round 7: --staged compares --root with HEAD but runs this checkout's gate code and vocabulary, so the
			// two must be one checkout (a copied tree run against the real repository is refused)
			out('check-public: REFUSED: --staged runs only on the checkout its own code comes from (--root must be this checkout). Nothing was checked: commit nothing and report this.');
			return 1;
		}
		const {runCheckPublic} = await import('./check-public.ts');
		const r = await runCheckPublic({root, mode: v.staged ? 'staged' : 'all', exec, log: v.json ? () => {} : out});
		if (v.json) out(JSON.stringify(r, null, 2));
		return r.exitCode;
	}

	const slugArg = parsed.positionals[0];
	if (cmd === 'publish-brief') {
		if (parsed.positionals.length !== 1 || !slugArg || !parseDateSlug(slugArg)) return usage('publish-brief needs exactly one <date-slug>');
		const {runPublishBrief} = await import('./check-public.ts');
		const r = runPublishBrief({root, slug: slugArg, migrate: v.migrate === true, log});
		if (v.json) out(JSON.stringify(r, null, 2));
		return r.exitCode;
	}
	if (cmd === 'build' || cmd === 'approve' || cmd === 'status') {
		if (parsed.positionals.length !== 1 || !slugArg) return usage(`${cmd} needs exactly one <date-slug>`);
		if (!parseDateSlug(slugArg)) return usage(`"${slugArg}" is not a <date>-<slug> such as 2026-11-24-binance`);
	}
	if (cmd === 'build') {
		const skip = new Set((v.skip ?? '').split(',').map((s) => s.trim()).filter(Boolean));
		for (const s of skip) if (!['voice', 'render', 'thumbnails', 'publish-kit'].includes(s)) return usage(`--skip: unknown step "${s}"`);
		if (v.only !== undefined && v.only !== 'gates') return usage('--only takes "gates"');
		const {runBuild} = await import('./build.ts');
		const r = await runBuild({root, dateSlug: slugArg, exec, now: deps.now, env, log, skip, onlyGates: v.only === 'gates'});
		if (v.json) out(JSON.stringify(r.packet ?? {error: r.error}, null, 2));
		// a build that stops before its packet says why in one line (verify13: a D10 refusal was silent without --json)
		else if (r.error) log(`daily build: ${r.error}`);
		return r.exitCode;
	}
	if (cmd === 'approve') {
		const yt = v['youtube-id'];
		if (yt !== undefined && !/^[A-Za-z0-9_-]{11}$/.test(yt)) return usage('--youtube-id must be an 11-character YouTube video id');
		if (v.reply === undefined && yt === undefined) return usage('approve needs --reply "<the owner\'s reply>" (or --youtube-id <id> after the manual upload)');
		const by = v.by ?? 'owner';
		if (!/^[a-z][a-z0-9_-]{1,31}$/.test(by)) return usage('--by must be a short role such as "owner" (the repo is public: no personal names)');
		const {runApprove} = await import('./approve.ts');
		const r = await runApprove({root, dateSlug: slugArg, reply: v.reply, by, youtubeId: yt, exec, now: deps.now, env, log});
		if (v.json) out(JSON.stringify(r, null, 2));
		return r.exitCode;
	}
	if (cmd === 'status') {
		const {statusOf} = await import('./status.ts');
		const s = statusOf(root, slugArg);
		out(v.json ? JSON.stringify(s, null, 2) : s.lines.join('\n'));
		return 0;
	}
	return usage(`unknown command "${cmd}"`);
};
