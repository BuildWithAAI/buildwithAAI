/**
 * The crypto-news lane rules (owner decisions, 2026-11-28): new codes under the existing rule numbers, added on top of
 * rules.ts. Nothing here relaxes a rule there. "The crypto-news lane" is the radar's lane "general" (regulation,
 * enforcement and court actions, launches, company events); it is not the general claim gate (scripts/claims).
 *
 * A story is an incident of the brief. Its units are every narration sentence and on-screen string of its scenes
 * (weekly: storyboard.news.stories; a daily Short of a crypto-news story: every scene), plus the title, the Short
 * titles, the thumbnails and any line outside its scenes (the cold open, the rundown) that names its actor.
 *
 *   INPUT.weekly-stories            a weekly round-up lists its stories and their scenes
 *   R1.weekly-cross-story           a story's scene cites another story's source
 *   R1.weekly-story-unsourced       a story with no claim from a tier-A or tier-B source of its own
 *   R1.story-sentence-unsourced     a factual line of a story scene without a [src] tag
 *   R1.general-figure-role          a figure said without its role, or as a loss
 *   R1.figure-qualifier-dropped     "sought", "proposed", "up to", "nearly" ... dropped from a figure
 *   R2.weekly-story-label           a developing story of the round-up without its own label and line
 *   R3.story-unattributed           a tagged line of a crypto-news story that does not say who reports it
 *   R3.legal-status-dropped         an allegation without its allegation verb and its owner
 *   R3.verdict-language             a verdict word with no adverse decision about that party in the cited text
 *   R3.conduct-after-dismissal      the conduct stated as fact although the case was dismissed, dropped or lost
 *   R3.own-claim                    a company's own performance, safety or backing claim stated as fact
 *   R4.general-source-form          a crypto-news source in storyboard.sources not in the form "<Publisher> article, <date>"
 *   R4.source-legal-name            an unknown capitalised word next to a legal verb in a source title
 *   R6.stage-upgraded               a final word the cited text does not use
 *   R6.stage-marker-missing         a provisional stage, and a sentence about the actor without a provisional marker
 *   R6.time-word                    "this week", "today", a weekday or "new" that the cited text does not say
 *   R7.fund-flow-unsupported        a fund-flow analysis in a round-up with no on-chain or tracker source
 *   R8.correction-scene-missing     a recorded correction of the brief with no correction scene
 *   R9.fund-flows, .token-sale, .market-reaction, .legal-advice (every storyboard)
 *   R9.financial-metrics, .market-value, .token-launch (crypto-news stories)
 */
import {onScreenStrings, resolveAttribution, type Ctx, type Unit} from './context.ts';
import {splitSentences} from './evidence.ts';
import {
	ACCUSATIONS,
	ACTOR_REF,
	ALLEGATION_OWNER,
	ALLEGATION_PAST,
	ALLEGATION_VERB,
	COMPANY_SPEAKS,
	DENIAL,
	DEVELOPING_WORDS,
	FIGURE_BOUND_WORDS,
	FIGURE_QUALIFIER_WORDS,
	FIGURE_ROLE_WORDS,
	LEGAL_ADVERSE,
	LEGAL_ALLEGED,
	LEGAL_FAVOURABLE,
	LEGAL_SETTLED,
	LEGAL_TITLE_VERB,
	LOSS_ROLE,
	NEGATED_CTA,
	NON_FACTUAL,
	OWN_CLAIM,
	OWN_SEGMENTS,
	PARTY_ROLE,
	PRICE_ADDED,
	PRICE_ALLOWED,
	STAGE_FINAL,
	STAGE_PROVISIONAL,
	TIME_WORDS,
	VERDICT_FAMILIES,
	VERDICT_WORDS,
} from './lexicon.ts';
import {ORG_SUFFIXES, PERSON_CUES} from './names.ts';
import {extractNumbers} from './numbers.ts';
import {clip, COMMON, contentStems, coverage, findAll, norm, normalizePunct, unique} from './text.ts';
import type {BriefFigure, BriefIncident, RuleId, Severity, Where} from './types.ts';

export type Add = (rule: RuleId, code: string, severity: Severity, where: Where, message: string, fix: string, evidence?: string) => void;

export type Story = {inc: BriefIncident; sceneIds: Set<string>; first: string | null; sourceIds: string[]; names: string[]; newsLane: boolean; listed: boolean};

const PARTY_ROLE_ONE = new RegExp(PARTY_ROLE.source, 'i');
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const at = (u: Unit): Where => ({surface: u.surface, scene: u.scene?.id, text: clip(u.display, 220)});
const isNewsLane = (inc: BriefIncident): boolean => inc.lane === 'general';
const namesOf = (inc: BriefIncident): string[] => unique([inc.name, ...inc.aliases, ...(inc.actors ?? [])].filter((n) => n && n.length >= 3 && !/reported by|subject withheld/i.test(n)));
const mentions = (text: string, names: string[]): boolean => names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, 'iu').test(normalizePunct(text)));

/** The brief sources of an incident: those that carry its id, else the sources of its facts. */
const sourcesOf = (ctx: Ctx, id: string): string[] => {
	const own = ctx.brief.sources.filter((s) => s.incidentId === id).map((s) => s.id);
	return own.length ? own : unique(ctx.brief.facts.filter((f) => f.incidentId === id).flatMap((f) => f.sourceIds));
};

/** The stories of a storyboard and the scenes that tell them. */
export const storiesOf = (ctx: Ctx): Story[] => {
	const listed = Array.isArray(ctx.sb.news?.stories) ? ctx.sb.news.stories : [];
	const out: Story[] = [];
	const make = (inc: BriefIncident, sceneIds: string[], isListed: boolean): Story => ({inc, sceneIds: new Set(sceneIds), first: sceneIds[0] ?? null, sourceIds: sourcesOf(ctx, inc.id), names: namesOf(inc), newsLane: isNewsLane(inc), listed: isListed});
	for (const st of listed) {
		if (!st || typeof st.incidentId !== 'string') continue;
		const inc = ctx.brief.incidents.find((i) => i.id === st.incidentId);
		if (inc) out.push(make(inc, Array.isArray(st.sceneIds) ? st.sceneIds.filter((x) => typeof x === 'string') : [], true));
	}
	// a weekly round-up never falls back: without news.stories it has no stories (INPUT.weekly-stories says so)
	if (out.length || ctx.sb.news?.format === 'weekly-roundup') return out;
	// a daily Short of one crypto-news story: every scene is the story's
	const ids = Array.isArray(ctx.sb.news?.incidentIds) ? ctx.sb.news.incidentIds : [];
	const lane = ctx.brief.incidents.filter(isNewsLane);
	const primary = lane.find((i) => ids.includes(i.id)) ?? (ctx.brief.incidents[0] && isNewsLane(ctx.brief.incidents[0]) ? ctx.brief.incidents[0] : undefined);
	return primary ? [make(primary, ctx.scenes.map((s) => s.id), false)] : [];
};

const segmentOf = (u: Unit): string => String((u.scene as unknown as {segment?: unknown} | undefined)?.segment ?? '');
const ownLine = (u: Unit): boolean => OWN_SEGMENTS.has(segmentOf(u)) || u.scene?.type === 'cta';

/** The party a verdict word is said of: an organisation or a role noun that stands closer before it than any attacker word. */
const partyBefore = (ctx: Ctx, text: string, index: number): string | null => {
	const before = text.slice(0, index);
	let party: {i: number; t: string} | null = null;
	for (const e of ctx.scan(text).entities) if (e.start < index && e.kind !== 'unknown' && e.entry?.category !== 'show' && e.entry?.category !== 'term' && e.entry?.category !== 'source' && (!party || e.start > party.i)) party = {i: e.start, t: e.text};
	for (const m of findAll(PARTY_ROLE, before)) if (!party || m.index > party.i) party = {i: m.index, t: m.text};
	const actor = [...before.matchAll(new RegExp(ACTOR_REF.source, 'gi'))].pop();
	if (!party) return actor ? null : (ctx.scan(text).entities.find((e) => e.kind !== 'unknown' && e.entry?.category !== 'show' && e.entry?.category !== 'term')?.text ?? null);
	return actor && (actor.index ?? 0) > party.i ? null : party.t;
};

export const ruleNewsLane = (ctx: Ctx, add: Add): void => {
	const stories = storiesOf(ctx);
	const weekly = ctx.sb.news?.format === 'weekly-roundup';
	const word = DEVELOPING_WORDS[ctx.lang] ?? DEVELOPING_WORDS.en;
	const incById = new Map(ctx.brief.incidents.map((i) => [i.id, i]));
	const srcIncident = (id: string): string | undefined => ctx.briefSources.get(ctx.resolveId.get(id) ?? id)?.incidentId;
	const tierOf = (id: string) => ctx.briefSources.get(ctx.resolveId.get(id) ?? id)?.tier;
	/** Outlet names: attribution words, not content. */
	const pubWords = new Set(ctx.brief.sources.flatMap((x) => norm(x.publisher).split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3));

	/** The story a unit belongs to: by scene, else (cold open, rundown, title, thumbnails) by the actor it names. */
	const storyOf = (u: Unit): Story | null => {
		if (u.kind === 'analysis') return null;
		if (u.scene) {
			const byScene = stories.find((s) => s.sceneIds.has(u.scene!.id));
			if (byScene) return byScene;
		}
		const named = stories.filter((s) => mentions(u.display, s.names));
		if (named.length === 1) return named[0];
		return !u.scene && stories.length === 1 && !stories[0].listed ? stories[0] : null;
	};
	const rawFor = (u: Unit, st: Story): string[] => ctx.evidence(u.kind === 'sentence' && u.srcIds.length ? u.srcIds : st.sourceIds).raw;

	// ---- the weekly round-up -------------------------------------------------------------------------------------
	if (weekly) {
		const ids = Array.isArray(ctx.sb.news?.incidentIds) ? ctx.sb.news.incidentIds : [];
		const listed = Array.isArray(ctx.sb.news?.stories) ? ctx.sb.news.stories : [];
		const missing = ids.filter((id) => !listed.some((s) => s?.incidentId === id && Array.isArray(s.sceneIds) && s.sceneIds.length > 0));
		if (!listed.length || !ids.length || missing.length)
			add('INPUT', 'weekly-stories', 'error', {surface: 'news.stories'}, !ids.length ? 'A weekly round-up lists its incidents in news.incidentIds and their scenes in news.stories; this one lists none.' : `A weekly round-up needs news.stories with the scenes of every incident in news.incidentIds; missing: ${missing.join(', ') || 'all'}.`, 'Add news.stories: [{"incidentId": "<id>", "slot": "lead", "sceneIds": ["s03", "s04"]}] for every story (the weekly WRITER.md skeleton has them).');
		for (const s of listed) {
			if (!s || typeof s.incidentId !== 'string') continue;
			if (!incById.has(s.incidentId)) add('INPUT', 'weekly-stories', 'error', {surface: 'news.stories', text: s.incidentId}, `news.stories names "${s.incidentId}", which is not an incident of the brief.`, 'Use the incident ids of brief.json.');
			for (const sid of Array.isArray(s.sceneIds) ? s.sceneIds : []) if (!ctx.scenes.some((sc) => sc.id === sid)) add('INPUT', 'weekly-stories', 'error', {surface: 'news.stories', text: `${s.incidentId}: ${sid}`}, `news.stories lists scene "${sid}", which does not exist.`, 'List the scene ids that tell the story.');
		}
		for (const st of stories) {
			// each story cites its own sources
			for (const u of ctx.units) {
				if (u.kind !== 'sentence' || !u.scene || !st.sceneIds.has(u.scene.id)) continue;
				for (const id of u.srcIds) {
					const owner = srcIncident(id);
					if (!owner || owner === st.inc.id || !incById.has(owner) || !ids.includes(owner)) continue;
					if (stories.some((o) => o.inc.id === owner && o.sceneIds.has(u.scene!.id))) continue;
					add('R1', 'weekly-cross-story', 'error', at(u), `This scene tells "${st.inc.name}" but cites [src:${id}], a source of another story (${incById.get(owner)?.name ?? owner}).`, 'Each story cites its own sources. Move the sentence or cite this story\'s source.');
				}
			}
			// ...and at least one of them is a tier-A or tier-B source
			const carried = ctx.units.some((u) => u.kind === 'sentence' && u.srcIds.some((id) => srcIncident(id) === st.inc.id && tierOf(id) !== 'C' && tierOf(id) !== undefined));
			if (!carried) add('R1', 'weekly-story-unsourced', 'error', {surface: 'news.stories', scene: st.first ?? undefined, text: st.inc.name}, `The story "${st.inc.name}" has no claim that cites a tier-A or tier-B source of its own.`, 'Every story in the round-up needs at least one claim from a tier-A or tier-B source of its own.');
			// a developing story is labelled where it starts, whatever the title says
			if (st.inc.developing && st.first) {
				const sc = ctx.scenes.find((x) => x.id === st.first);
				const shown = !!sc && onScreenStrings(sc).some(({key, value}) => /^(?:title|bullets|label|badge|kicker|developing)(?:\[\d+\])?$/.test(key) && word.test(value));
				const firstLine = ctx.units.find((u) => u.kind === 'sentence' && u.scene?.id === st.first);
				if (!shown || !firstLine || !word.test(firstLine.spoken))
					add('R2', 'weekly-story-label', 'error', {surface: 'news.stories', scene: st.first, text: st.inc.name}, `"${st.inc.name}" is developing, but its first scene ${!shown ? 'shows no DEVELOPING label' : 'does not open by saying it is developing'}.`, 'Label this story: onScreen.developing: "DEVELOPING" on its headline and "This is a developing story." as its first line.');
			}
		}
		// a recorded correction of the week is said on air
		for (const c of ctx.brief.corrections ?? []) {
			const want = contentStems(c.correct);
			const ok = ctx.scenes.some((sc) => String((sc as unknown as {segment?: unknown}).segment) === 'correction' && typeof sc.onScreen?.correct === 'string' && coverage(want, contentStems(sc.onScreen.correct)) >= 0.8);
			if (!ok) add('R8', 'correction-scene-missing', 'error', {surface: `brief.corrections[${c.id}]`, text: clip(c.correct, 200)}, `The brief carries correction "${c.id}", but no correction scene states it.`, 'Add a scene with segment "correction" whose onScreen.correct is the corrected statement (and onScreen.date).');
		}
		// a fund-flow analysis is a trace, never a relabelled comparison
		for (const a of ctx.analysis) {
			if (a.kind !== 'fund-flow') continue;
			const traced = a.sourceIds.some((sid) => ['on-chain', 'tracker'].includes(ctx.briefSources.get(ctx.resolveId.get(sid) ?? sid)?.kind ?? ''));
			const offered = ctx.brief.opportunities.some((o) => o.available && /(?:^|-)fund-flow$/.test(o.id));
			if (!traced && !offered) add('R7', 'fund-flow-unsupported', 'error', {surface: `analysis[${a.id}]`, text: clip(a.detail, 200)}, 'This fund-flow analysis cites no on-chain or tracker source, and the brief offers no available fund-flow trace.', 'A fund-flow analysis is a trace from published addresses. Never relabel another analysis as fund-flow; without a trace, report the missing analysis to the owner.');
		}
	}

	// ---- storyboard.sources: the description's source list -----------------------------------------------------------
	for (const s of Array.isArray(ctx.sb.sources) ? ctx.sb.sources : []) {
		if (!s || typeof s !== 'object' || typeof s.title !== 'string') continue;
		const where: Where = {surface: 'storyboard.sources', text: `${String(s.id ?? '')}: ${clip(s.title, 120)}`};
		const bs = ctx.briefSources.get(ctx.resolveId.get(String(s.id)) ?? String(s.id));
		const lane = bs?.lane === 'general' || (bs?.incidentId ? incById.get(bs.incidentId)?.lane === 'general' : stories.some((st) => st.newsLane && st.sourceIds.includes(bs?.id ?? '')));
		if (bs && lane) {
			const day = bs.publishedAt && /^\d{4}-\d{2}-\d{2}/.test(bs.publishedAt) ? `, ${bs.publishedAt.slice(0, 10)}` : '';
			const want = bs.citeAs ?? `${bs.publisher} article${day}`;
			if (s.title.trim() !== want) add('R4', 'general-source-form', 'error', where, 'A crypto-news source is listed with its headline; court and policy headlines name people, and this list is published.', `Use the withheld form as the title: "${want}".`);
		}
		const toks = [...s.title.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)].map((m) => m[0].replace(/['’]s$/, '').replace(/\.$/, ''));
		const small = (w: string) => /^(?:of|the|a|an|in|on|for|to|by|and|over|after|is|was|were|are)$/i.test(w);
		const idxs = toks.map((_, i) => i).filter((i) => !small(toks[i]));
		const knownWord = (w: string): boolean => {
			const l = w.toLowerCase();
			return COMMON.has(l) || ORG_SUFFIXES.has(l) || PERSON_CUES.has(l) || /\d/.test(w) || (ctx.idx.byFirst.get(l) ?? []).some((en) => en.category !== 'blocked') || ctx.scan(w).known.length > 0;
		};
		for (let k = 0; k < idxs.length; k++) {
			const w = toks[idxs[k]];
			if (!/^\p{Lu}\p{L}{2,}/u.test(w) || knownWord(w)) continue;
			const near = [toks[idxs[k - 1]], toks[idxs[k + 1]]].filter(Boolean) as string[];
			const inKnownName = ctx.scan(s.title).known.some((kn) => kn.text.toLowerCase().split(/\s+/).includes(w.toLowerCase()));
			if (!inKnownName && near.some((x) => LEGAL_TITLE_VERB.test(x))) {
				add('R4', 'source-legal-name', 'error', where, `A source title in storyboard.sources puts "${w}", a word no list knows, next to a legal verb: it may be a person's name.`, 'Use the outlet and a neutral description ("<Publisher> article, <date>"), or add the organisation to the allowlist if it is one. Never a person.');
				break;
			}
		}
	}

	// ---- R9 additions ------------------------------------------------------------------------------------------------
	for (const u of ctx.units) {
		const st = storyOf(u);
		const lane = !!st?.newsLane;
		for (const t of unique([u.display, u.spoken])) {
			const cleaned = t.replace(PRICE_ALLOWED, (x) => ' '.repeat(x.length));
			for (const p of PRICE_ADDED) {
				if (p.scope === 'news-lane' && !lane) continue;
				for (const m of findAll(p.re, cleaned)) {
					if (p.skipAfter?.test(cleaned.slice(Math.max(0, m.index - 60), m.index))) continue;
					if (p.code === 'token-sale' && NEGATED_CTA.test(cleaned.slice(Math.max(0, m.index - 40), m.index))) continue;
					add('R9', p.code, 'error', {...at(u), surface: t === u.display ? u.surface : `${u.surface} (spoken)`}, `Contains ${p.label}: "${clip(m.text, 60)}".`, p.fix);
				}
			}
		}
	}

	// ---- per story -----------------------------------------------------------------------------------------------------
	for (const u of ctx.units) {
		const st = storyOf(u);
		if (!st) continue;
		const inc = st.inc;
		const inScene = !!u.scene && st.sceneIds.has(u.scene.id);
		const raw = rawFor(u, st);
		const rawText = raw.map(normalizePunct).join(' \n ');
		const text = normalizePunct(u.display);
		const namesActor = mentions(text, st.names);

		// every factual line of a story scene is sourced; in a crypto-news story it also says who reports it
		if (u.kind === 'sentence' && inScene && (st.listed || st.newsLane) && !ownLine(u)) {
			const ownData = ctx.analysis.some((a) => a.basis === 'own-data' && a.presentedIn.includes(u.scene!.id));
			const plain = text.replace(/[.!?]+$/, '').trim();
			const nonFactual = NON_FACTUAL.test(plain) && plain.split(/\s+/).length <= 8;
			if (!u.srcIds.length && !ownData && !nonFactual)
				add('R1', 'story-sentence-unsourced', 'error', at(u), 'A line in a story scene states something with no source tag.', 'Attribute every fact: end the sentence with [src:<id>] and say who reports it, make it part of an own-data analysis presented in this scene, or cut it.');
			else if (u.srcIds.length && st.newsLane && !resolveAttribution(ctx, u).resolved)
				add('R3', 'story-unattributed', 'error', at(u), 'A crypto-news claim that does not say who reports it.', 'Name the outlet or the organisation in the sentence: "<Outlet> reports …", "according to <Outlet>", "<Company> says …".');
		}
		if (!st.newsLane && !(u.kind === 'sentence' && u.srcIds.length && LEGAL_ALLEGED.test(rawText))) continue;

		// ---- legal status ----
		const decided = splitSentences(rawText);
		const adverse = decided.filter((s) => LEGAL_ADVERSE.test(s) && !LEGAL_FAVOURABLE.test(s));
		const favourable = inc.outcome === 'for' || (LEGAL_FAVOURABLE.test(rawText) && !adverse.length);
		const allegedOnly = (inc.category === 'enforcement' && (inc.stage === 'alleged' || inc.outcome === 'pending')) || (LEGAL_ALLEGED.test(rawText) && !adverse.length && !favourable);
		const hasVerb = ALLEGATION_VERB.test(text);
		const owner = ALLEGATION_OWNER.test(text) || ctx.scan(text).entities.some((e) => e.kind !== 'unknown' && !['show', 'term', 'source', 'publisher'].includes(e.entry?.category ?? '') && !st.names.some((n) => n.toLowerCase() === e.text.toLowerCase()));
		const denial = DENIAL.test(text) && namesActor;
		const conduct = [...findAll(VERDICT_WORDS, text).map((m) => m.text), ...ACCUSATIONS.flatMap((p) => findAll(p.re, text).map((m) => m.text))];
		// a line that says only what the cited text says about the settlement or the decision needs no allegation verb:
		// at least four fifths of its content words are in the stored sentence that reports it
		const outcomeSentences = decided.filter((s) => LEGAL_SETTLED.test(s) || LEGAL_ADVERSE.test(s) || LEGAL_FAVOURABLE.test(s));
		const lineStems = contentStems(text, pubWords);
		const outcomeLine = lineStems.size > 0 && outcomeSentences.some((s) => coverage(lineStems, contentStems(s)) >= 0.8);

		for (const m of findAll(VERDICT_WORDS, text)) {
			const party = partyBefore(ctx, text, m.index);
			if (!party) continue;
			const family = VERDICT_FAMILIES.find(([head]) => head.test(m.text))?.[1] ?? new RegExp(`\\b${esc(m.text)}`, 'i');
			const partyWords = norm(party).split(' ').filter((w) => w.length >= 3);
			const supported = adverse.some((s) => family.test(s) && (PARTY_ROLE_ONE.test(party) ? true : partyWords.some((w) => norm(s).includes(w))));
			if (!supported)
				add('R3', 'verdict-language', 'error', at(u), `Says "${m.text}" of ${party}, but no cited text reports a decision against ${party} in those words${/settle|agreed to pay|consent order/i.test(rawText) ? ' (a settlement is not a finding)' : ''}.`, 'No court has ruled so in the cited sources. Say what is alleged and by whom, or what was decided in the source\'s own words, or cut it.', clip(rawText, 280));
		}
		if (st.newsLane && favourable && conduct.length && !ALLEGATION_PAST.test(text))
			add('R3', 'conduct-after-dismissal', 'error', at(u), `States the conduct ("${conduct[0]}") as fact, but the cited text reports that the case was dismissed, dropped or decided for the party.`, 'Say what was alleged and that the case ended in the party\'s favour: "a court dismissed the lawsuit that accused …".', clip(rawText, 280));
		if (st.newsLane && allegedOnly && !favourable) {
			const applies = u.kind === 'sentence' ? u.srcIds.length > 0 && !ownLine(u) : namesActor || conduct.length > 0;
			if (applies && !outcomeLine && !((hasVerb && owner) || denial))
				add('R3', 'legal-status-dropped', 'error', at(u), `This story is an allegation${inc.stageLabel ? ` (stage: ${inc.stageLabel})` : ''}, but the line ${hasVerb ? 'does not say whose allegation it is' : 'carries no allegation verb'}.`, 'The source reports an allegation. Keep it one, with its owner: "<Authority> alleges …", "prosecutors charged …", "the lawsuit claims …", "<Company> denies …".', clip(rawText, 280));
		}
		if (!st.newsLane) continue;

		// ---- stage ----
		const cat = inc.category ?? '';
		for (const w of STAGE_FINAL[cat] ?? []) {
			const hit = w.re.exec(text);
			if (hit && !w.family.test(rawText))
				add('R6', 'stage-upgraded', 'error', at(u), `Says "${hit[0]}", but the cited text of this story never does${inc.stageLabel ? ` (the sources put it at "${inc.stageLabel}")` : ''}.`, `Say it as the sources do: planned, proposed, alleged or announced. A proposal is not a law, a charge is not a ruling, an announcement is not a launch.`, clip(rawText, 280));
		}
		if (inc.stageClass === 'provisional' && namesActor && (u.kind === 'sentence' ? u.srcIds.length > 0 : true) && STAGE_PROVISIONAL[cat] && !STAGE_PROVISIONAL[cat].test(text) && !denial)
			add('R6', 'stage-marker-missing', 'error', at(u), `The sources put this story at "${inc.stageLabel ?? inc.stage ?? 'a provisional stage'}", but this line about ${st.names[0] ?? 'it'} carries no word that says so.`, 'Keep the stage in every line about the actor: "proposed", "would", "alleges", "plans to", "announced".');

		// ---- time words ----
		for (const m of findAll(TIME_WORDS, text)) {
			const w = m.text.trim().toLowerCase();
			const same = /^new/.test(w) ? /\bnew(?:ly)?\b/i : new RegExp(`\\b${esc(w)}\\b`, 'i');
			if (!same.test(rawText)) {
				add('R6', 'time-word', 'error', at(u), `Says "${m.text.trim()}", but the cited text does not: the radar dates the reports, not the act.`, 'Drop the time word, or give the date the source gives. An old story must not sound new.', clip(rawText, 280));
				break;
			}
		}

		// ---- a company's own claims ----
		if (cat === 'launch' || cat === 'company') {
			for (const m of findAll(OWN_CLAIM, text)) {
				const said = COMPANY_SPEAKS.test(text) || st.names.some((n) => new RegExp(`${esc(n)}(?:['’]s)?\\s+(?:\\w+\\s+){0,3}?(?:says?|said|claims?|claimed|describes?|calls?|bills?)\\b|according to ${esc(n)}`, 'i').test(text));
				const inSource = new RegExp(`\\b${esc(m.text.trim()).replace(/\\ /g, '\\s+')}`, 'i').test(rawText);
				if (!said || !inSource)
					add('R3', 'own-claim', 'error', at(u), `"${m.text.trim()}" is the company's own claim${inSource ? '' : ', and the cited text does not even use the word'}.`, 'Say it as the company\'s claim, in the source\'s word ("<Company> says it is the fastest …"), or cut it. Never repeat performance, safety, audit or backing claims as fact.', clip(rawText, 280));
			}
		}

		// ---- figures by role ----
		const figures = (ctx.brief.figures ?? []).filter((f) => !f.incidentId || f.incidentId === inc.id);
		if (figures.length)
			for (const n of extractNumbers(u.display, {words: 'display'})) {
				if (n.kind !== 'money') continue;
				const f = figures.find((x: BriefFigure) => Math.abs(x.amount - n.value) <= 0.005 * Math.max(x.amount, 1));
				if (!f) continue;
				const sentence = splitSentences(text).find((s) => s.includes(n.raw.trim())) ?? text;
				const role = FIGURE_ROLE_WORDS[f.role];
				if (LOSS_ROLE.test(sentence) || (role && !role.test(sentence)))
					add('R1', 'general-figure-role', 'error', at(u), `"${n.raw.trim()}" is a ${f.role} in the source${f.publisher ? ` (${f.publisher})` : ''}, but the line ${LOSS_ROLE.test(sentence) ? 'calls it a loss' : 'does not say what it is'}.`, `The source gives this amount as a ${f.role}. Say it that way, and say whose figure it is.`, f.quote);
				const q = f.qualifier ? FIGURE_QUALIFIER_WORDS[f.qualifier] : undefined;
				const b = f.bound ? FIGURE_BOUND_WORDS[f.bound] : undefined;
				if ((q && !q.test(sentence)) || (b && !b.test(sentence)))
					add('R1', 'figure-qualifier-dropped', 'error', at(u), `The source gives "${n.raw.trim()}" as ${[f.qualifier, f.bound].filter(Boolean).join(', ')}, but the line states it flatly.`, `Keep the source's words: ${[f.qualifier ? `"${f.qualifier}"` : '', f.bound ? `"${f.bound}"` : ''].filter(Boolean).join(' and ')}.`, f.quote);
			}
	}
};
