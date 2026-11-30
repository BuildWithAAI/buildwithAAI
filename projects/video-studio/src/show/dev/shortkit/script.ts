/**
 * Shortkit: reads and checks the writer's script.json (pure). It refuses what would put a wrong or unreadable thing on
 * screen; it does NOT judge the facts (that is the news gate's job, before the script reaches this tool).
 */
import type {Lang} from '../../types.ts';
import {formatAsOf, formatDate, parseIso} from '../../sources.ts';
import {EN_SHOW_UI} from '../../ui.ts';
import {headlineFits, PLATE_PAD, plateWidth} from '../../furniture/headlineFit.ts';
import {V_LOWER_THIRD} from '../../studio/vertical.ts';
import {fitText, prepText} from '../../../episode/text/fit.ts';
import {DETAIL} from './layout.ts';
import type {ShortScript, ScriptShot} from './types.ts';

export type Issue = {level: 'error' | 'warning'; where: string; message: string};

/** Seconds of speech a shot may hold (one camera shot of the outside service). */
export const SHOT_SEC = {min: 4, max: 9} as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * A source line "<Label>: <text>" -> {label, text}, drawn VERBATIM by the engine's source tier as "<label>: <text>"
 * (attribution is never shortened). null when the line has no "Label:" prefix.
 */
export const splitSourceLine = (line: string): {label: string; text: string} | null => {
	const m = /^\s*([^:]{1,40}?)\s*:\s*(.+?)\s*$/.exec(line);
	return m ? {label: m[1], text: m[2]} : null;
};

/** The items of a "Source(s):" line ("A; B" -> ["A", "B"]); null for any other label. */
export const publishersOf = (line: string): string[] | null => {
	const s = splitSourceLine(line);
	if (!s || !/^sources?$/i.test(s.label)) return null;
	return s.text
		.split(/\s*;\s*/)
		.map((x) => x.trim())
		.filter(Boolean);
};

/** The source tier's text width limit (px): the vertical plate width minus the tier's padding (SourceTier PAD 40). */
export const SOURCE_TEXT_W = V_LOWER_THIRD.sourceMaxW - 40;

/**
 * Does an onScreen.detail fit the detail tier (two lines at the 24 px floor, DETAIL.textW wide)? Measured with the plate
 * face's glyph table, wider than the body face the tier draws with, so this errs long (as the source check does).
 */
export const detailFits = (text: string): boolean => {
	const spec = DETAIL.spec;
	const r = fitText(prepText(text, spec, 'en'), {maxWidth: DETAIL.textW, maxHeight: DETAIL.textH, maxSize: spec.maxSize, minSize: spec.minSize, maxLines: spec.maxLines, lineHeight: spec.lineHeight, lang: 'en'}, plateWidth);
	return !r.overflow && r.lines.length <= spec.maxLines;
};

/** The DEVELOPING tab's text for a shot (the engine's labels; an ISO time is drawn as the engine draws "as of"). */
export const developingText = (asOf: string | null, lang: Lang): {label: string; asOf: string | null} => {
	if (!asOf) return {label: EN_SHOW_UI.developing, asOf: null};
	const t = asOf.trim();
	const text = parseIso(t) ? `${EN_SHOW_UI.asOf} ${formatAsOf(t, lang)}` : t;
	return {label: EN_SHOW_UI.developing, asOf: text};
};

/** A source's date for the sources card. */
export const sourceDate = (iso: string, lang: Lang): string => (parseIso(iso) ? formatDate(iso, lang) : iso);

/** A sources-card row: the label, and the date unless the label already carries it. */
export const sourceRowText = (label: string, publishedAt: string, lang: Lang): string => {
	const day = /^\d{4}-\d{2}-\d{2}/.exec(publishedAt.trim())?.[0];
	return day && label.includes(day) ? label : `${label} · ${sourceDate(publishedAt, lang)}`;
};

export const parseScript = (raw: unknown): {script: ShortScript | null; issues: Issue[]} => {
	const issues: Issue[] = [];
	const err = (where: string, message: string) => issues.push({level: 'error', where, message});
	const warn = (where: string, message: string) => issues.push({level: 'warning', where, message});
	if (!isObj(raw)) return {script: null, issues: [{level: 'error', where: 'script', message: 'not a JSON object'}]};
	if (!isStr(raw.title)) err('title', 'missing');
	if (!Array.isArray(raw.shots) || raw.shots.length === 0) err('shots', 'missing or empty');
	if (!Array.isArray(raw.sources) || raw.sources.length === 0) err('sources', 'missing or empty (the last card lists them)');
	if (issues.length) return {script: null, issues};

	const sources = (raw.sources as unknown[]).map((s, i) => {
		const w = `sources[${i}]`;
		if (!isObj(s) || !isStr(s.id) || !isStr(s.label) || !isStr(s.publishedAt)) err(w, 'needs id, label and publishedAt');
		else if (!parseIso(s.publishedAt)) warn(w, `publishedAt "${s.publishedAt}" is not an ISO date; it is shown as written`);
		return s as ShortScript['sources'][number];
	});
	const labels = new Set(sources.filter(isObj).map((s) => String(s.label).trim()));

	const ids = new Set<string>();
	const shots = (raw.shots as unknown[]).map((s, i): ScriptShot => {
		const w = isObj(s) && isStr(s.id) ? s.id : `shots[${i}]`;
		if (!isObj(s)) {
			err(w, 'not an object');
			return s as ScriptShot;
		}
		if (!isStr(s.id) || !/^[A-Za-z0-9_-]+$/.test(s.id)) err(w, 'id must be letters, digits, - or _ (it names the clip and narration files)');
		else if (ids.has(s.id)) err(w, 'duplicate id');
		else ids.add(s.id);
		if (s.framing !== 'two-shot' && s.framing !== 'host') err(w, `framing must be "two-shot" or "host" (got ${JSON.stringify(s.framing)})`);
		if (!isStr(s.text)) err(w, 'text missing');
		else if (!/[.!?]["')\]]?$/.test(s.text.trim())) err(w, 'text must end at a sentence end');
		if (!isStr(s.spoken)) err(w, 'spoken missing');
		else if (/[0-9$%€£#@&]/.test(s.spoken)) err(w, 'spoken still has digits or symbols: write them out as words');
		if (typeof s.estSeconds === 'number' && (s.estSeconds < SHOT_SEC.min || s.estSeconds > SHOT_SEC.max)) warn(w, `estSeconds ${s.estSeconds} is outside ${SHOT_SEC.min}-${SHOT_SEC.max} s`);
		const o = s.onScreen;
		if (!isObj(o)) err(w, 'onScreen missing');
		else {
			if (!isStr(o.tag)) err(w, 'onScreen.tag missing');
			if (typeof o.developing !== 'boolean') err(w, 'onScreen.developing must be true or false');
			if (o.developing === true && !isStr(o.asOf)) err(w, 'a DEVELOPING shot needs onScreen.asOf (its as-of time)');
			if (o.developing === false && isStr(o.asOf)) warn(w, 'onScreen.asOf is set on a shot that is not developing: it is not drawn');
			if (!isStr(o.headline)) err(w, 'onScreen.headline missing');
			else if (!headlineFits(o.headline, 'vertical', V_LOWER_THIRD.maxW - 2 * PLATE_PAD)) err(w, `onScreen.headline "${o.headline}" does not fit the plate in two lines: shorten it`);
			if (!isStr(o.source)) err(w, 'onScreen.source missing');
			else {
				const sp = splitSourceLine(o.source);
				if (!sp) err(w, `onScreen.source must read "<Label>: <text>", e.g. "Source: <outlet>" (got "${o.source}")`);
				else {
					// one line at the 24 px floor; the plate face's glyph table is wider than the source face, so this errs long
					if (plateWidth(o.source, 24) > SOURCE_TEXT_W) err(w, `onScreen.source "${o.source}" is too long for the one-line source tier (about ${Math.round(plateWidth(o.source, 24))} px at the 24 px floor, room ${SOURCE_TEXT_W} px): shorten it (the full sources are on the last card)`);
					const items = publishersOf(o.source);
					if (items) {
						for (const it of items) if (![...labels].some((l) => it === l || it.startsWith(l))) err(w, `onScreen.source item "${it}" does not start with a label in sources[] (the last card must list every outlet shown)`);
					} else warn(w, `onScreen.source "${o.source}" is not a "Source:" line: its outlets are not checked against sources[]`);
				}
			}
		}
		if (isObj(o) && o.detail !== undefined && o.detail !== null) {
			if (!isStr(o.detail)) err(w, 'onScreen.detail must be text or null');
			else if (!detailFits(o.detail)) err(w, `onScreen.detail "${o.detail}" does not fit the detail tier in two lines at the 24 px floor (room ${DETAIL.textW} px a line): shorten it`);
		}
		if (!Array.isArray(s.facts)) warn(w, 'facts should list the FACTS.md ids this shot uses');
		return s as ScriptShot;
	});
	shots.forEach((s, i) => {
		if (i > 0 && isObj(s) && isObj(shots[i - 1]) && s.framing === shots[i - 1].framing) err(s.id, `same framing as ${shots[i - 1].id} (neighbouring shots must alternate)`);
	});
	if (issues.some((x) => x.level === 'error')) return {script: null, issues};
	return {script: {title: raw.title as string, totalEstSeconds: Number(raw.totalEstSeconds) || 0, shots, sources}, issues};
};
