/**
 * The committed storyboard is DEFAULT-DENY (spec "public copy" 6.4, R4b): every string path of a storyboard is classified
 * here, and a string at a path that is not in the table is an error naming the path, so a new storyboard field fails the
 * gate until someone classifies it.
 *
 *   unit        already name-checked by the gate (narration, onScreen strings, titles, thumbnail text, analysis detail)
 *   note        free text the person-name rules now also read (strictly, as narration sentences), with no claim, citation
 *               or number rule: analysis method and basis, claim waivers, diagram nodes, the Rekt Meter's source line,
 *               the developing label, showUi strings, Badger's beats
 *   vocab       a closed set or a lowercase code (type, segment, reactions, expressions, formats, a waiver's rule id ...)
 *   id          scene, short, thumbnail and analysis ids in a fixed numbered form (ID_FORMS), the scene and source ids
 *               they point at (which must exist), the analysis opportunity (a closed list), the incident ids, the slug
 *   structural  dates
 *   sources     storyboard.sources: checked by R4 source-public-form (built from sources.json only)
 *
 * Paths use [] for any array index and * for any object key at that level.
 *
 * Repair round 3 (verify3:code): the check walks EVERY leaf and EVERY key, not only string values. A number, boolean or
 * null is allowed only at a path NONSTRING_FIELDS lists with that type; every object key must lead to a listed path;
 * the keys under scenes[].onScreen and showUi are closed sets (the keys the show reads, ONSCREEN_KEYS, SHOWUI_KEYS);
 * an unknown key is an error whatever its value (a key is committed text, and a name in it would be published).
 */

export type FieldClass = 'unit' | 'note' | 'vocab' | 'id' | 'structural' | 'sources';

export const STORYBOARD_FIELDS: ReadonlyArray<readonly [string, FieldClass]> = [
	// unit: the gate's name-checked surfaces (context.ts: narration, onScreenStrings, title, shorts, thumbnails, analysis)
	['title', 'unit'],
	['scenes[].narration', 'unit'],
	['scenes[].onScreen.*', 'unit'],
	['scenes[].onScreen.*[]', 'unit'],
	['shorts[].title', 'unit'],
	['thumbnails[].text', 'unit'],
	['analysis[].detail', 'unit'],
	// note: free text, now name-checked as well
	['analysis[].method', 'note'],
	['analysis[].basis', 'note'],
	['scenes[].claimWaivers[].match', 'note'],
	['scenes[].claimWaivers[].reason', 'note'],
	['scenes[].diagram.nodes[]', 'note'],
	['scenes[].diagram.nodes[].label', 'note'],
	['scenes[].rekt.source', 'note'],
	['scenes[].rekt.alt.source', 'note'],
	['news.developing.label', 'note'],
	['showUi.*', 'note'],
	['showUi.*[]', 'note'],
	['scenes[].badgerBeats[]', 'note'],
	['scenes[].badgerBeats[].text', 'note'],
	['scenes[].badgerBeats[].caption', 'note'],
	// vocab: closed sets and lowercase codes
	['channel', 'vocab'],
	['lang', 'vocab'],
	['sourceLang', 'vocab'],
	['news.format', 'vocab'],
	['scenes[].type', 'vocab'],
	['scenes[].segment', 'vocab'],
	['scenes[].transitionIn', 'vocab'],
	['scenes[].badger.reaction', 'vocab'],
	['scenes[].badger.pose', 'vocab'],
	['scenes[].badgerBeats[].reaction', 'vocab'],
	['scenes[].badgerBeats[].after', 'vocab'],
	['scenes[].zoo.expression', 'vocab'],
	['scenes[].zoo.pose', 'vocab'],
	['thumbnails[].expression', 'vocab'],
	['thumbnails[].badgerReaction', 'vocab'],
	['scenes[].claimWaivers[].rule', 'vocab'],
	['sources[].status', 'vocab'],
	['analysis[].kind', 'vocab'],
	['news.stories[].slot', 'vocab'],
	['news.categories.*', 'vocab'],
	['news.stages.*', 'vocab'],
	// id
	['slug', 'id'],
	['scenes[].id', 'id'],
	['shorts[].id', 'id'],
	['shorts[].sceneIds[]', 'id'],
	['thumbnails[].id', 'id'],
	['analysis[].id', 'id'],
	['analysis[].sceneIds[]', 'id'],
	['analysis[].sourceIds[]', 'id'],
	['analysis[].opportunity', 'id'],
	['news.incidentIds[]', 'id'],
	['news.stories[].incidentId', 'id'],
	['news.stories[].sceneIds[]', 'id'],
	// structural
	['news.developing.asOf', 'structural'],
	['sources[].accessed', 'structural'],
	['sources[].publishedAt', 'structural'],
	// sources (R4 source-public-form)
	['sources[].id', 'sources'],
	['sources[].title', 'sources'],
	['sources[].url', 'sources'],
	['sources[].publisher', 'sources'],
	// never allowed: R4 source-public-form refuses it with its own code
	['sources[].quote', 'sources'],
];

/**
 * The paths that hold a number or a boolean (the show's and the episode engine's own types: src/episode/types.ts
 * StoryboardScene, src/show/types.ts RektReport and BadgerBeat). Anything else that is not a string is an error.
 */
export const NONSTRING_FIELDS: ReadonlyArray<readonly [string, 'number' | 'boolean']> = [
	['version', 'number'],
	['fiction', 'boolean'],
	['news.developing', 'boolean'],
	['scenes[].minDurationSec', 'number'],
	['scenes[].showSources', 'boolean'],
	['scenes[].badger.present', 'boolean'],
	['scenes[].zoo.present', 'boolean'],
	['scenes[].chart.seed', 'number'],
	['scenes[].chart.illustrative', 'boolean'],
	['scenes[].chart.candles.from', 'number'],
	['scenes[].chart.candles.to', 'number'],
	['scenes[].rekt.usd', 'number'],
	['scenes[].rekt.alt.usd', 'number'],
	['scenes[].badgerBeats[].hold', 'number'],
	['scenes[].badgerBeats[].after', 'number'],
	['thumbnails[].badger', 'boolean'],
];

/**
 * The onScreen keys the show and the episode engine read (src/show/segments.ts str/list, the scene components and
 * src/episode): a closed set. Read from src/show by hand, not imported (another team owns it); a new key the show
 * learns is added here after a review.
 */
export const ONSCREEN_KEYS = ['attribution', 'badgerCue', 'bullets', 'button', 'correct', 'cues', 'date', 'detail', 'developing', 'disclosure', 'explainer', 'fix', 'flag', 'how', 'kicker', 'label', 'links', 'loss', 'lossAlt', 'lowerThird', 'nodes', 'pair', 'quote', 'ref', 'source', 'steps', 'tell', 'title', 'wrong'] as const;
/** The showUi label keys (src/show/types.ts ShowUiLabels and the news tag labels of src/show/studio/types.ts TagLabelKey). */
export const SHOWUI_KEYS = [
	'developing', 'developingMark', 'asOf', 'reportedBy', 'alsoReported', 'logScale', 'rektMeter', 'howItWorked', 'conceptOnly', 'redFlag', 'oneFix', 'scamOfTheWeek', 'howItWorks', 'howItWillWork', 'tell', 'fix', 'correction', 'weSaid', 'correct', 'sources', 'source', 'accessed', 'linksBelow', 'explainer', 'latest', 'subscribe', 'linkedBelow',
	'tagHack', 'tagScam', 'tagAiSecurity', 'tagOpsecTip', 'tagRegulation', 'tagEnforcement', 'tagLaunch', 'tagCompany', 'tagCorrection',
] as const;

/** The keys a storyboard source may have in public form (spec 6.3); anything else (a quote above all) is refused by R4. */
export const SOURCE_KEYS = ['id', 'title', 'url', 'publisher', 'publishedAt', 'accessed', 'status'] as const;

const compile = (pattern: string): RegExp =>
	new RegExp(`^${pattern.replace(/[.+?^${}()|\\]/g, '\\$&').replace(/\[\]/g, '\\[\\]').replace(/\*/g, '[^.\\[\\]]+')}$`);
const TABLE = STORYBOARD_FIELDS.map(([p, c]) => ({re: compile(p), cls: c, pattern: p}));
const NONSTRING = NONSTRING_FIELDS.map(([p, t]) => ({re: compile(p), type: t}));
/** Every path a key may lead to: the prefixes (at "." and "[]") of the listed patterns. */
const PREFIXES = [...new Set([...STORYBOARD_FIELDS, ...NONSTRING_FIELDS].flatMap(([p]) => {
	const out: string[] = [];
	for (let i = 1; i <= p.length; i++) if (i === p.length || p[i] === '.' || p[i] === '[') out.push(p.slice(0, i));
	return out;
}))].map(compile);
const KEY_SHAPE = /^[A-Za-z][A-Za-z0-9]{0,40}$/;
const ONSCREEN_SET = new Set<string>(ONSCREEN_KEYS);
const SHOWUI_SET = new Set<string>(SHOWUI_KEYS);
/** Maps keyed by incident id (checked as ids below), not by field name. */
const ID_KEYED = new Set(['news.categories', 'news.stages']);

export const classify = (path: string): FieldClass | null => TABLE.find((t) => t.re.test(path))?.cls ?? null;

export type StringLeaf = {path: string; concrete: string; value: string};

/** Every string leaf of a value, with its pattern path (indices as []) and its concrete path. */
export const stringLeaves = (v: unknown, path = '', concrete = '', out: StringLeaf[] = []): StringLeaf[] => {
	if (typeof v === 'string') out.push({path, concrete, value: v});
	else if (Array.isArray(v)) v.forEach((x, i) => stringLeaves(x, `${path}[]`, `${concrete}[${i}]`, out));
	else if (v && typeof v === 'object')
		for (const [k, x] of Object.entries(v as Record<string, unknown>)) stringLeaves(x, path ? `${path}.${k}` : k, concrete ? `${concrete}.${k}` : k, out);
	return out;
};

/**
 * The closed set of every vocab path (review round 1: a pattern let a lower-cased name through). Copied from the
 * engine's and the show's own unions (src/episode/types.ts, src/episode/validate.ts, src/characters/types.ts,
 * src/thumbnails/spec.ts, src/show/types.ts) and the daily's codes; a value outside its set is an error.
 */
const STAGES = ['unstated', 'considered', 'proposed', 'advanced', 'withdrawn', 'passed', 'in-force', 'alleged', 'settled', 'decided', 'announced', 'postponed', 'cancelled', 'live', 'reported', 'completed'];
export const VOCAB_SETS: Record<string, readonly string[]> = {
	channel: ['zoora-security', 'zoora-ai', '_dev'],
	lang: ['en', 'es', 'pt-br', 'hi', 'it', 'zh', 'ja'],
	sourceLang: ['en', 'es', 'pt-br', 'hi', 'it', 'zh', 'ja'],
	'news.format': ['daily-short', 'what-we-know', 'weekly-roundup'],
	'scenes[].type': ['hook', 'talk', 'chart', 'steps', 'quote', 'cta', 'endscreen'],
	'scenes[].segment': ['coldOpen', 'headline', 'howItWorked', 'badgerRedFlag', 'zooOneFix', 'scamOfTheWeek', 'correction', 'sources', 'outroEndScreen', 'beat', 'desk'],
	'scenes[].transitionIn': ['cut', 'fade', 'slide', 'wipe'],
	'scenes[].badger.reaction': ['neutral', 'happy', 'worried', 'shocked', 'judge', 'lookUp'],
	'scenes[].badger.pose': ['stand', 'sit', 'lie', 'walk', 'lookUp'],
	'scenes[].badgerBeats[].reaction': ['judge', 'lookUp', 'earsBack', 'slowBlink', 'happy', 'shocked'],
	'scenes[].zoo.expression': ['neutral', 'happy', 'worried', 'shocked'],
	'scenes[].zoo.pose': ['stand', 'point', 'typing'],
	'thumbnails[].expression': ['neutral', 'happy', 'worried', 'shocked'],
	'thumbnails[].badgerReaction': ['neutral', 'happy', 'worried', 'shocked', 'judge'],
	'scenes[].claimWaivers[].rule': ['factual', 'income'],
	'sources[].status': ['verified', 'unverified'],
	'analysis[].kind': ['comparison', 'pattern', 'fund-flow', 'stat'],
	'news.categories.*': ['regulation', 'enforcement', 'launch', 'company'],
	'news.stages.*': STAGES,
};
const SLOT = /^(?:lead|story-\d{1,2}|scam-of-the-week)$/;
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const DATEISH = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z?)?$/;
const INCIDENT_ID_PATHS = new Set(['news.incidentIds[]', 'news.stories[].incidentId']);

/**
 * The fixed structural form of every storyboard-own id (public-copy repair round 2: a free lowercase id was a place a
 * writer could put a name slug, and nothing read it). A letter suffix on a scene id ("s04b") is one letter only.
 */
export const ID_FORMS: Record<string, RegExp> = {
	'scenes[].id': /^s\d{1,3}[a-z]?$/,
	'shorts[].id': /^short\d{1,2}$/,
	'thumbnails[].id': /^t\d{1,2}$/,
	'analysis[].id': /^a\d{1,2}$/,
};
/** The analysis opportunities the daily and the weekly offer (opportunities.ts, weekly-writer.ts), "s<n>-" for a weekly story's. */
export const OPPORTUNITY_IDS = ['tracker-30d', 'radar-30d', 'general-pattern-30d', 'outlet-count', 'fund-flow', 'figures', 'stage-timeline', 'week-in-numbers', 'sourcing-audit', 'claims-vs-record'] as const;
const OPPORTUNITY = new RegExp(`^(?:s\\d{1,2}-)?(?:${OPPORTUNITY_IDS.join('|')})$`);
/** Id paths that point at a scene of the same storyboard, and at a source of its sources list. */
const SCENE_REF_PATHS = new Set(['shorts[].sceneIds[]', 'analysis[].sceneIds[]', 'news.stories[].sceneIds[]']);
const SOURCE_REF_PATHS = new Set(['analysis[].sourceIds[]']);

export type FieldProblem = {path: string; rule: 'unknown-field' | 'vocab' | 'id' | 'structural'; message: string};

/** What the id checks compare with: the brief's incident ids, a check that an id is in public form, the folder slug. */
export type FieldContext = {incidentIds?: readonly string[]; idOk?: (id: string) => boolean; slug?: string; sourceIdOk?: (id: string) => boolean};

const vocabOk = (leaf: StringLeaf, sb: unknown): boolean => {
	const set = Object.entries(VOCAB_SETS).find(([p]) => compile(p).test(leaf.path))?.[1];
	if (set) return set.includes(leaf.value);
	if (leaf.path === 'news.stories[].slot') return SLOT.test(leaf.value);
	if (leaf.path === 'scenes[].badgerBeats[].after') {
		// 'end', or a cue word of the same scene's narration (already name-checked there)
		if (leaf.value === 'end') return true;
		const si = /^scenes\[(\d+)\]/.exec(leaf.concrete);
		const scene = si ? (sb as {scenes?: Array<{narration?: unknown}>})?.scenes?.[Number(si[1])] : undefined;
		const words: string[] = typeof scene?.narration === 'string' ? (scene.narration.toLowerCase().match(/[a-z0-9']+/g) ?? []) : [];
		return /^[a-z0-9']{1,30}$/i.test(leaf.value) && words.includes(leaf.value.toLowerCase());
	}
	return false;
};

/**
 * R4b: every string of the storyboard sits at a classified path; a vocab string is in its path's closed set; an id has
 * the id shape, and (with a context) an incident id is one of the brief's AND in public form, and the slug is the
 * folder's. Returns the problems and the note texts the person rules must read (their concrete paths).
 */
export const storyboardFieldCheck = (sb: unknown, o: FieldContext = {}): {problems: FieldProblem[]; notes: StringLeaf[]} => {
	const problems: FieldProblem[] = [];
	const notes: StringLeaf[] = [];
	// every key and every non-string leaf (repair round 3): a key is committed text, so it is a field name of the table
	// (or a closed onScreen / showUi key, or an incident id under news.categories / news.stages); a number, boolean or
	// null sits only where NONSTRING_FIELDS lists its type
	const unknownKey = (concrete: string, why: string) => problems.push({path: concrete, rule: 'unknown-field', message: `storyboard key at "${concrete}" ${why}: a key is published like any value, so only reviewed field names are allowed (scripts/news/lib/storyboard-fields.ts).`});
	const walk = (v: unknown, path: string, concrete: string): void => {
		if (Array.isArray(v)) {
			v.forEach((x, i) => walk(x, `${path}[]`, `${concrete}[${i}]`));
			return;
		}
		if (v && typeof v === 'object') {
			for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
				const cp = concrete ? `${concrete}.${k}` : k;
				if (ID_KEYED.has(path)) {
					walk(x, `${path}.*`, cp);
					continue;
				}
				if (!KEY_SHAPE.test(k)) {
					unknownKey(cp, 'is not a plain field name');
					continue;
				}
				if (/(^|\.)onScreen$/.test(path) && path.startsWith('scenes[]') && !ONSCREEN_SET.has(k)) {
					unknownKey(cp, `is not an onScreen key the show reads (${ONSCREEN_KEYS.join(', ')})`);
					continue;
				}
				if (path === 'showUi' && !SHOWUI_SET.has(k)) {
					unknownKey(cp, 'is not a showUi label key of the show');
					continue;
				}
				const kp = path ? `${path}.${k}` : k;
				if (!PREFIXES.some((re) => re.test(kp))) {
					unknownKey(cp, 'is not a classified storyboard field');
					continue;
				}
				walk(x, kp, cp);
			}
			return;
		}
		if (typeof v === 'string') return; // the string table below
		const want = NONSTRING.find((n) => n.re.test(path))?.type;
		const got = typeof v === 'number' && Number.isFinite(v) ? 'number' : typeof v === 'boolean' ? 'boolean' : 'other';
		if (!want || want !== got) problems.push({path: concrete, rule: 'unknown-field', message: `storyboard field "${path}" holds a ${v === null ? 'null' : typeof v} where the table lists ${want ? `a ${want}` : 'no such value'} (scripts/news/lib/storyboard-fields.ts).`});
	};
	walk(sb, '', '');
	const doc = (sb ?? {}) as {scenes?: unknown; sources?: unknown};
	const idsOf = (list: unknown): Set<string> => new Set((Array.isArray(list) ? list : []).map((x) => (x && typeof x === 'object' ? (x as {id?: unknown}).id : undefined)).filter((x): x is string => typeof x === 'string'));
	const sceneIds = idsOf(doc.scenes);
	const sourceIds = idsOf(doc.sources);
	for (const leaf of stringLeaves(sb)) {
		const cls = classify(leaf.path);
		if (!cls) {
			problems.push({path: leaf.concrete, rule: 'unknown-field', message: `storyboard field "${leaf.path}" is not classified (scripts/news/lib/storyboard-fields.ts): a field nobody reviewed could publish a name.`});
			continue;
		}
		if (cls === 'note') notes.push(leaf);
		else if (cls === 'vocab' && !vocabOk(leaf, sb)) problems.push({path: leaf.concrete, rule: 'vocab', message: `"${leaf.path}" takes one value of its closed set, not free text.`});
		else if (cls === 'id' && !ID.test(leaf.value)) problems.push({path: leaf.concrete, rule: 'id', message: `"${leaf.path}" takes an id (lowercase letters, digits and dashes).`});
		else if (cls === 'id' && ID_FORMS[leaf.path] && !ID_FORMS[leaf.path].test(leaf.value))
			problems.push({path: leaf.concrete, rule: 'id', message: `"${leaf.path}" takes the fixed form ${ID_FORMS[leaf.path].source} (a numbered id, never words).`});
		else if (cls === 'id' && SCENE_REF_PATHS.has(leaf.path) && !(sceneIds.has(leaf.value) && ID_FORMS['scenes[].id'].test(leaf.value)))
			problems.push({path: leaf.concrete, rule: 'id', message: `"${leaf.path}" must name a scene id of this storyboard.`});
		else if (cls === 'id' && SOURCE_REF_PATHS.has(leaf.path) && !sourceIds.has(leaf.value) && !(o.sourceIdOk && o.sourceIdOk(leaf.value)))
			problems.push({path: leaf.concrete, rule: 'id', message: `"${leaf.path}" must name a source of this storyboard's sources list or a brief source id in its structural form (a sources.json id, -<n>, h<n>, hist-<n>, defillama-30d).`});
		else if (cls === 'id' && leaf.path === 'analysis[].opportunity' && !OPPORTUNITY.test(leaf.value))
			problems.push({path: leaf.concrete, rule: 'id', message: `"analysis[].opportunity" takes an opportunity id of the brief (${OPPORTUNITY_IDS.join(', ')}, or "s<n>-" and one of them).`});
		else if (cls === 'id' && INCIDENT_ID_PATHS.has(leaf.path) && ((o.incidentIds && !o.incidentIds.includes(leaf.value)) || (o.idOk && !o.idOk(leaf.value))))
			problems.push({path: leaf.concrete, rule: 'id', message: `"${leaf.path}" takes an incident id of the brief in public form (neutral, or the slug of a vetted subject).`});
		else if (cls === 'id' && leaf.path === 'slug' && o.slug !== undefined && leaf.value !== o.slug) problems.push({path: leaf.concrete, rule: 'id', message: '"slug" must be the episode folder\'s own slug.'});
		else if (cls === 'structural' && !DATEISH.test(leaf.value)) problems.push({path: leaf.concrete, rule: 'structural', message: `"${leaf.path}" takes a date.`});
	}
	// a key under news.categories / news.stages is an incident id (of the brief, in public form)
	const news = (sb as {news?: Record<string, unknown>} | null)?.news;
	for (const k of ['categories', 'stages'] as const) {
		const m = news?.[k];
		if (m && typeof m === 'object' && !Array.isArray(m))
			for (const key of Object.keys(m))
				if (!ID.test(key) || (o.incidentIds && !o.incidentIds.includes(key)) || (o.idOk && !o.idOk(key))) problems.push({path: `news.${k}`, rule: 'id', message: `a key of news.${k} must be an incident id of the brief in public form.`});
	}
	return {problems, notes};
};
