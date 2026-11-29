/**
 * Picks today's story: the primary candidate plus two alternates (for when the primary fails a gate). Pure: the
 * caller supplies the candidates, our previous episodes and a function that says which real (strong, not template)
 * analyses each candidate has. "No video today" is the normal outcome whenever nothing qualifies.
 */
import {createHash} from 'node:crypto';
import type {PreviousEpisode} from './history.ts';
import {duplicateRefs, sameIncident} from './match.ts';
import {incidentName, incidentTitle, sourceKeysOf, subjectKnown, subjectOf, typeName} from './radar.ts';
import type {CandidateSummary, RadarIncident, Selection} from './types.ts';
import {isGeneralStory} from './types.ts';
import {subjectOk} from './public-brief.ts';
import {slugify} from './util.ts';

export const COVERED_DAYS = 14;

export const POLICY = [
	"Candidates are the radar's top and also-seen incidents, best score first.",
	"A daily Short needs all of: confirmed status; the radar's sourcing check (2 or more independent sources, a mechanism a source states, a strong evergreen fix); no approved episode about the same incident (same radar id, or the same protocol within 3 days) in the last 14 days; and at least one strong analysis that is not a daily template: a pattern from our own radar history (3 or more same-type incidents in 7 or more daily radar files), or a Solana fund-flow trace from published addresses. The DefiLlama 30-day comparison and the side-by-side figures are templates: they may support a real analysis, never replace it.",
	'An explained disagreement between sources (a source says why the figures differ) is real analysis too, but only a person can find that explanation: the owner can pick such a story by hand.',
	'The primary is the best-scoring eligible incident; the alternates are the next two eligible ones.',
	'If nothing is eligible, there is no video today. Developing stories are listed for the owner but never picked automatically (a "what we know" Short needs his call: prepare --pick <id>).',
	'Only one daily video per day: once a video for the date is approved, prepare picks nothing new unless --pick is given.',
	"Both lanes compete on the same rules: an AI-security incident (prompt injection, a malicious AI tool, deepfake fraud...) needs the same confirmation, sourcing and real analysis as a crypto one; the radar scores it on concrete harm when no source states a dollar figure.",
	"A crypto-news story (regulation, enforcement, launch, company) needs all of: confirmed status (a primary document, or two outlets that do not credit each other); the radar's bar for the lane (two independent outlet groups, no disagreement on the stage, a known organisation as the actor, a source that says who is affected); no approved episode about the same story in the last 14 days (the same document or a shared article, or a related id); and at least one real analysis. Held stories (a person as subject or target, one aggregator, a rumour) are never candidates.",
	'All three lanes compete on score; ties go to the security lanes. A Short is made only on days when a story is worth it: "no video today" is the normal outcome.',
];

export const dateSlugFor = (date: string, inc: RadarIncident): string => {
	// a subject that may be a person never names the episode's folder: its type and a short stable key instead. P2
	// (repair round 3): the folder name is committed, so it is named only after an exact allowlist string (subjectOk)
	if (!subjectKnown(inc) || !subjectOk(subjectOf(inc))) return `${date}-${slugify(typeName(inc), 32)}-${createHash('sha256').update(inc.id).digest('hex').slice(0, 6)}`;
	// named: from the radar's id, which is the slug of the CANONICAL vetted subject (spec 2.5), else the canonical string
	const fromId = inc.id.replace(/^\d{4}-\d{2}-\d{2}-/, '');
	return `${date}-${slugify(fromId || subjectOf(inc), 40)}`;
};

/**
 * A row the public radar copy leaves out because it is about a person (spec 2.2): the radar's own mark (publicOmit,
 * repair round 3: every person signal it has), its personRisk, or a member that is a person's incident-database record
 * (its stored title is the parser's "[named person]" form, or the record was joined with its words withheld). Such a
 * row is never a video: never picked automatically, --pick refuses it, and the weekly's judge() refuses it whatever
 * --include or --lead say, so no committed file ever traces a row the public copy omits.
 */
export const aboutAPerson = (inc: RadarIncident): boolean =>
	// any publicOmit mark (personRisk, personRecord, personHeld): the radar writes it on every run, and `radar.py
	// publish` writes it into a full file it re-projects (repair round 4)
	!!inc.publicOmit ||
	inc.personRisk === true ||
	// a tracker record that is a person's: the parser's or the cluster's form, or its own text the redaction marked
	// (radar vet.person_row_member, publish._person_record_row; a full file written before the mark)
	inc.sources.some((s) => (s.kind === 'structured' || s.tracker === true) && (s.textWithheld === 'person-subject record' || /\[named person\]/.test(`${s.title ?? ''} ${s.excerpt ?? ''}`)));
export const PERSON_REASON = 'about a person: the public radar copy omits this row, and it is never a video';

export type SelectContext = {
	date: string;
	previous: PreviousEpisode[];
	strongAnalysis: (inc: RadarIncident) => {available: string[]; why: string[]};
	pick?: string;
	/** Refs never used as identity (repair round 3): on two source entries of a recent radar file (history.ambiguousRefsIn). */
	ambiguous?: ReadonlySet<string>;
};

export const summarize = (inc: RadarIncident, rank: number, ctx: SelectContext): CandidateSummary => {
	const reasons: string[] = [];
	if (aboutAPerson(inc)) reasons.push(PERSON_REASON);
	const general = isGeneralStory(inc);
	if (inc.status !== 'confirmed') reasons.push(general ? 'developing: not confirmed by a primary document or by two outlets that do not credit each other' : 'developing: not confirmed by an unhedged tier-A source or two tier-B outlets');
	if (!inc.shortReady.ready) for (const m of inc.shortReady.missing) if (m !== 'not confirmed') reasons.push(`radar short check: ${m}`);
	if (inc.general?.stageDisputed && !inc.shortReady.missing.includes('sources disagree on the stage')) reasons.push('radar short check: sources disagree on the stage');
	// the same story under another id, or its twin in another lane (a forfeiture action about a hack we covered)
	const related = new Set([...(inc.general?.relatedIds ?? []), ...(inc.general?.relatedIncidentIds ?? [])]);
	const covered = ctx.previous.find(
		(p) =>
			p.approved &&
			p.date !== ctx.date &&
			// every lane matches on a shared ref (spec 5.2); a withheld subject is matched by refs or the fallback key only
			(sameIncident({id: p.incidentId, protocol: p.protocol ?? null, date: p.incidentDate ?? null, lane: p.lane ?? null, type: p.type ?? null, docRef: p.docRef ?? null, sourceKeys: p.sourceKeys ?? null, amounts: p.amounts ?? null}, {id: inc.id, protocol: subjectKnown(inc) ? subjectOf(inc) : null, date: inc.dateUtc || inc.firstSeenUtc || null, lane: inc.lane ?? null, type: inc.type, docRef: inc.general?.docRef ?? null, sourceKeys: sourceKeysOf(inc), amounts: inc.reportedLosses.map((l) => l.amountUsd)}, {ambiguous: ctx.ambiguous}) ||
				(!!p.incidentId && related.has(p.incidentId)) ||
				(p.relatedIds ?? []).includes(inc.id)),
	);
	if (covered) reasons.push(`already covered: ${covered.slug} was approved within ${COVERED_DAYS} days`);
	const a = ctx.strongAnalysis(inc);
	if (!a.available.length) reasons.push(`no real analysis: no strong analysis that is not a daily template (${a.why.join('; ') || 'none found'})`);
	return {
		rank,
		incidentId: inc.id,
		dateSlug: dateSlugFor(ctx.date, inc),
		title: incidentTitle(inc),
		protocol: incidentName(inc),
		status: inc.status,
		type: inc.type,
		evergreenTopic: inc.evergreenTopic,
		score: inc.score.total,
		shortReady: inc.shortReady.ready,
		missing: inc.shortReady.missing,
		eligible: reasons.length === 0,
		reasons,
		strongAnalysis: a.available,
		chains: inc.chains,
		lane: inc.lane ?? 'crypto',
		// a story whose outlets disagree on the stage is listed at none of them
		...(inc.general ? {category: inc.general.category, stage: inc.general.stageDisputed ? 'sources disagree' : inc.general.stage} : {}),
	};
};

/** `candidates` best score first. */
export const selectCandidates = (candidates: RadarIncident[], ctx0: SelectContext): Selection => {
	// a ref on two source entries of today's candidates is ambiguous as well (two items of one outlet and second)
	const ctx = {...ctx0, ambiguous: new Set([...(ctx0.ambiguous ?? []), ...duplicateRefs(candidates.map((c) => c.sources.map((s) => s.ref || s.urlRef || s.url || '')))])};
	const considered = candidates.map((inc, i) => summarize(inc, i + 1, ctx));
	const approvedToday = ctx.previous.find((p) => p.approved && p.date === ctx.date);
	if (ctx.pick) {
		const picked = considered.find((c) => c.incidentId === ctx.pick);
		if (!picked)
			return {policy: POLICY, primary: null, alternates: [], considered, decision: 'no-video', decisionReason: `--pick ${ctx.pick}: the radar has no such incident today (it has: ${considered.map((c) => c.incidentId).join(', ') || 'none'}).`, picked: ctx.pick};
		if (picked.reasons.includes(PERSON_REASON))
			return {policy: POLICY, primary: null, alternates: [], considered, decision: 'no-video', decisionReason: `--pick ${ctx.pick}: ${PERSON_REASON}.`, picked: ctx.pick};
		const alternates = considered.filter((c) => c.eligible && c !== picked).slice(0, 2);
		return {
			policy: POLICY,
			primary: picked,
			alternates,
			considered,
			decision: 'video',
			decisionReason: picked.eligible ? `Picked by hand (--pick ${ctx.pick}); it meets every rule.` : `Picked by hand (--pick ${ctx.pick}) although: ${picked.reasons.join('; ')}.`,
			picked: ctx.pick,
		};
	}
	if (approvedToday)
		return {policy: POLICY, primary: null, alternates: [], considered, decision: 'no-video', decisionReason: `A video for ${ctx.date} is already approved (${approvedToday.slug}); one daily video per day. Use --pick to prepare another one anyway.`};
	const eligible = considered.filter((c) => c.eligible);
	if (!eligible.length) {
		const confirmed = considered.filter((c) => c.status === 'confirmed');
		const why = !considered.length
			? 'The radar found no candidate incidents today.'
			: !confirmed.length
				? 'Nothing is confirmed today: every candidate is still developing.'
				: 'No confirmed candidate passes every rule (see the reasons per candidate); real analysis or a clean short-ready check is missing.';
		return {policy: POLICY, primary: null, alternates: [], considered, decision: 'no-video', decisionReason: `${why} Publish nothing today.`};
	}
	return {policy: POLICY, primary: eligible[0], alternates: eligible.slice(1, 3), considered, decision: 'video', decisionReason: `Best-scoring eligible incident (score ${eligible[0].score}).`};
};
