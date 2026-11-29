/**
 * The public copy of an episode folder (spec "public copy" sections 6.2, 6.3 and 6.5).
 *
 * brief.json, WRITER.md, research.md and approval.json hold source text (headlines, excerpts, quotes, links, the owner's
 * reply) and stay on the machine (gitignored). What is committed for the cross-day needs (coverage, corrections) is a
 * DEFAULT-DENY projection: brief.public.json and approval.public.json. A field is copied only when it is listed below,
 * and every string is checked by a strict validator (an id pattern, a date, a closed vocabulary, a sources.json
 * publisher or address, a canonical VETTED subject). Anything else is refused, so a new brief field never reaches the
 * public file until someone lists it here.
 *
 * Storyboard sources are built from sources.json only (6.3): "<publisher> article, <date>" and the source's registered
 * public address, never the headline or the article's link (a link's path, or a personal blog's host, can name a person).
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {STUDIO_ROOT} from './paths.ts';
import {normName} from './match.ts';
import type {BriefSource, DailyBrief} from './types.ts';
import {GENERAL_CATEGORIES} from './types.ts';
import {isRecord} from './util.ts';
import {readStrictJson} from '../../news/lib/strict-json.ts';

export const DAILY_PUBLIC_SCHEMA = 'zoora-security/daily-brief-public@1';
export const WEEKLY_PUBLIC_SCHEMA = 'zoora-security/weekly-brief-public@1';
export const APPROVAL_PUBLIC_SCHEMA = 'zoora-security/approval-public@1';
export const SOURCES_JSON = join(STUDIO_ROOT, 'scripts', 'radar', 'sources.json');
export const ALLOWLIST_JSON = join(STUDIO_ROOT, 'scripts', 'news', 'allowlist.json');
export const CHANNEL_JSON = join(STUDIO_ROOT, 'content', 'zoora-security', 'channel.json');

// ---------------------------------------------------------------------------------------------------------------
// sources.json: the registry of outlets (ids, publisher names, reviewed public addresses)

export type RegistryEntry = {id: string; name: string; url: string; publicUrl?: string};
export type Registry = Map<string, RegistryEntry>;

const registries = new Map<string, Registry>();
const extraRoots: string[] = [];
/**
 * A studio root other than this checkout (a scratch root, a test root) adds its own scripts/radar/sources.json to the
 * default registry, so the outlets its radar runs read are citeable there. prepare, build, weekly and check-public
 * call this with their --root.
 */
export const useStudioRoot = (root: string): void => {
	const p = join(root, 'scripts', 'radar', 'sources.json');
	if (p !== SOURCES_JSON && existsSync(p) && !extraRoots.includes(p)) extraRoots.push(p);
	const a = join(root, 'scripts', 'news', 'allowlist.json');
	if (a !== ALLOWLIST_JSON && existsSync(a) && !extraAllowlists.includes(a)) extraAllowlists.push(a);
	const c = join(root, 'content', 'zoora-security', 'channel.json');
	if (c !== CHANNEL_JSON && existsSync(c) && !extraChannels.includes(c)) extraChannels.push(c);
};
const extraAllowlists: string[] = [];
const extraChannels: string[] = [];

/**
 * The closed vocabularies of the weekly's One Fix (repair round 5, P1): a tip id is an id of channel.json "opsecTips",
 * a topic is a key of channel.json "evergreen" or the topic of an OPSEC tip. Read from this checkout's channel.json and
 * a studio root's (useStudioRoot); a missing file gives empty sets (nothing passes).
 */
export const oneFixVocabulary = (): {tipIds: Set<string>; topics: Set<string>} => {
	const tipIds = new Set<string>();
	const topics = new Set<string>();
	for (const path of [CHANNEL_JSON, ...extraChannels])
		try {
			const d = JSON.parse(readFileSync(path, 'utf8')) as unknown;
			if (!isRecord(d)) continue;
			if (isRecord(d.evergreen)) for (const k of Object.keys(d.evergreen)) topics.add(k);
			for (const t of Array.isArray(d.opsecTips) ? d.opsecTips : [])
				if (isRecord(t)) {
					if (typeof t.id === 'string') tipIds.add(t.id);
					if (typeof t.topic === 'string') topics.add(t.topic);
				}
		} catch {
			// fail closed
		}
	return {tipIds, topics};
};

/** The radar's sources.json as a map by id (read once per path; without a path, this checkout's plus useStudioRoot's). A missing or broken file gives an empty registry: nothing can be cited. */
export const loadRegistry = (path?: string): Registry => {
	if (path === undefined) {
		const key = `merged:${extraRoots.join('|')}`;
		const memo = registries.get(key);
		if (memo) return memo;
		const merged: Registry = new Map(loadRegistry(SOURCES_JSON));
		for (const p of extraRoots) for (const [k, v] of loadRegistry(p)) if (!merged.has(k)) merged.set(k, v);
		registries.set(key, merged);
		return merged;
	}
	const hit = registries.get(path);
	if (hit) return hit;
	const out: Registry = new Map();
	try {
		const d = JSON.parse(readFileSync(path, 'utf8')) as unknown;
		if (isRecord(d) && Array.isArray(d.sources))
			for (const s of d.sources)
				if (isRecord(s) && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.url === 'string')
					out.set(s.id, {id: s.id, name: s.name, url: s.url, ...(typeof s.publicUrl === 'string' ? {publicUrl: s.publicUrl} : {})});
	} catch {
		// fail closed: an empty registry cites nothing
	}
	registries.set(path, out);
	return out;
};

/** The reviewed public address of a source (radar publish.registered_public_url): its publicUrl, else <scheme>://<host>/ of its own url. */
export const registeredPublicUrl = (sourceId: string, reg: Registry = loadRegistry()): string | null => {
	const s = reg.get(sourceId);
	if (!s) return null;
	if (s.publicUrl && /^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/._-]*$/.test(s.publicUrl)) return s.publicUrl;
	const m = /^(https?):\/\/([A-Za-z0-9.-]+)/.exec(s.url);
	return m ? `${m[1]}://${m[2].toLowerCase()}/` : null;
};
export const isRegisteredPublicUrl = (url: string, reg: Registry = loadRegistry()): boolean => [...reg.keys()].some((id) => registeredPublicUrl(id, reg) === url);
export const publisherName = (sourceId: string, reg: Registry = loadRegistry()): string | null => reg.get(sourceId)?.name ?? null;

/** The feed (a sources.json id) a brief source is cited as: its feed, else its publisherId (hand sources). */
export const citedFeed = (s: {feed?: string; publisherId?: string}, reg: Registry = loadRegistry()): string | null =>
	s.feed && reg.has(s.feed) ? s.feed : s.publisherId && reg.has(s.publisherId) ? s.publisherId : null;

/**
 * "<publisher> article, <YYYY-MM-DD>", "<publisher> record, <date>" (a tracker: the record's date), "<publisher> report,
 * <date>" (a listed report); "undated" when there is no date. The publisher is the sources.json name, never a feed's
 * own text. Null when the feed is not registered (such a source cannot be cited in a storyboard).
 */
export const citeAsFor = (feed: string, o: {tracker?: boolean; listedReport?: boolean; publishedAt?: string | null; eventDate?: string | null}, reg: Registry = loadRegistry()): string | null => {
	const name = publisherName(feed, reg);
	if (!name) return null;
	const word = o.tracker ? 'record' : o.listedReport ? 'report' : 'article';
	const raw = o.tracker ? (o.eventDate ?? o.publishedAt) : (o.publishedAt ?? null);
	const date = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : 'undated';
	return `${name} ${word}, ${date}`;
};

/** citeAs and urlPublic for a brief source, from sources.json only. */
export const publicFormOf = (s: Pick<BriefSource, 'feed' | 'tracker' | 'listedReport' | 'publishedAt' | 'eventDate'> & {publisherId?: string; kind?: string}, reg: Registry = loadRegistry()): {citeAs: string; urlPublic: string} | null => {
	const feed = citedFeed(s, reg);
	if (!feed) return null;
	// a brief source of kind tracker is a database record (a listed report is its own word)
	const tracker = s.tracker === true || (s.kind === 'tracker' && !s.listedReport) || s.kind === 'structured';
	const citeAs = citeAsFor(feed, {tracker, listedReport: s.listedReport, publishedAt: s.publishedAt, eventDate: s.eventDate}, reg);
	const urlPublic = registeredPublicUrl(feed, reg);
	return citeAs && urlPublic ? {citeAs, urlPublic} : null;
};

// ---------------------------------------------------------------------------------------------------------------
// vetted subjects (spec section 3; repair round 3, P2: a name is public ONLY as an exact allowlist string. The record
// rule (rule 2, a name vetted from a DefiLlama record's shape) is removed here as in the radar: there is no other basis)

const ALLOW_KEYS = ['organisations', 'protocols', 'securityFirms', 'chains'] as const;

const allowlists = new Map<string, Set<string>>();
/**
 * The allowlist strings a subject may EQUAL: the entries of the four keys of section 3, as the allowlist spells them
 * (radar vet.is_allowlist_string). An alias-group member is NOT one (repair round 4, parity with Python): the radar
 * publishes the group's entry, never the alias.
 */
export const vetStrings = (path?: string): Set<string> => {
	if (path === undefined) {
		// this checkout's allowlist, plus a studio root's own (useStudioRoot)
		const key = `merged:${extraAllowlists.join('|')}`;
		const memo = allowlists.get(key);
		if (memo) return memo;
		const merged = new Set([ALLOWLIST_JSON, ...extraAllowlists].flatMap((p) => [...vetStrings(p)]));
		// a string another allowlist puts on a never-vet list never vets either (fail closed across merged lists)
		const never = neverLists();
		for (const x of [...merged]) if (!never || never.never.has(normName(x))) merged.delete(x);
		allowlists.set(key, merged);
		return merged;
	}
	const hit = allowlists.get(path);
	if (hit) return hit;
	const out = new Set<string>();
	try {
		const d = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
		for (const k of ALLOW_KEYS) for (const x of Array.isArray(d[k]) ? (d[k] as unknown[]) : []) if (typeof x === 'string' && x.trim()) out.add(x);
		// a string on a never-vet list (blocked, officials, show, terms, ambiguousNames) never vets, as in radar vet._index
		// (repair round 2: TS accepted the overlapping entries Python refuses)
		const never = new Set(['blocked', 'officials', 'show', 'terms', 'ambiguousNames'].flatMap((k) => (Array.isArray(d[k]) ? (d[k] as unknown[]) : []).filter((x): x is string => typeof x === 'string').map(normName)));
		for (const x of [...out]) if (never.has(normName(x))) out.delete(x);
	} catch {
		// fail closed: nothing vets
	}
	allowlists.set(path, out);
	return out;
};

const NEVER_KEYS = ['blocked', 'officials', 'show', 'terms', 'ambiguousNames'] as const;
export type NeverLists = {never: Set<string>};
const nevers = new Map<string, NeverLists | null>();
/**
 * The allowlist's never-vet lists: whole names of blocked, officials, show, terms and ambiguousNames. A string on one
 * of them never vets, even when another key of the allowlist lists it. Null when this checkout's allowlist cannot be
 * read (fail closed: vetStrings then vets nothing).
 */
export const neverLists = (path?: string): NeverLists | null => {
	if (path === undefined) {
		const key = `merged:${extraAllowlists.join('|')}`;
		if (nevers.has(key)) return nevers.get(key) ?? null;
		const base = neverLists(ALLOWLIST_JSON);
		const merged = base ? {never: new Set(base.never)} : null;
		if (merged) for (const p of extraAllowlists) for (const n of neverLists(p)?.never ?? []) merged.never.add(n);
		nevers.set(key, merged);
		return merged;
	}
	if (nevers.has(path)) return nevers.get(path) ?? null;
	let out: NeverLists | null = null;
	try {
		const d = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
		const list = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]) : []).filter((x): x is string => typeof x === 'string');
		out = {never: new Set(NEVER_KEYS.flatMap((k) => list(k).map(normName)))};
	} catch {
		out = null;
	}
	nevers.set(path, out);
	return out;
};

const SHAPE_BAD = /[()[\]{}@/\\#|:]/;

/**
 * A published subject (P2): exactly an allowlist string, spelled as the allowlist spells it (or "A and B" / "A, B and
 * C" of them), after the rule 0 shape gate. Nothing else is ever public: a name becomes public only by a person adding
 * it to scripts/news/allowlist.json in a reviewed edit. D6: the string alone is not enough; the radar must also back it
 * by a structured organisation record (SUBJECT_BASIS), and that is the only basis a public file carries.
 */
/**
 * D6: the only basis of a published subject. The radar (scripts/radar/radarlib/vet.py BASIS) writes it when a tracker on
 * its closed list of organisation trackers has a record whose own name field vets to the allowlist entry and whose own
 * category is on its closed list of organisation categories, and no member ties a person to the subject (D1). Any other
 * value ("allowlist", "record", a misspelling, none) names nothing.
 */
export const SUBJECT_BASIS = 'structuredRecord' as const;

export const subjectOk = (subject: unknown, allow: Set<string> = vetStrings()): boolean => {
	if (typeof subject !== 'string' || !subject || SHAPE_BAD.test(subject)) return false;
	if (allow.has(subject)) return true;
	const parts = joinParts(subject);
	return parts.length > 1 && parts.every((p) => allow.has(p));
};

/** ["A"] or the parts of "A and B" / "A, B and C", split as the radar splits them (vet._parts: the LAST " and ", then ", "). */
export const joinParts = (raw: string): string[] => {
	const k = raw.lastIndexOf(' and ');
	if (k < 0) return [raw];
	return [...raw.slice(0, k).split(', '), raw.slice(k + ' and '.length)];
};

// ---------------------------------------------------------------------------------------------------------------
// ids and slugs (spec 2.5 and 6.2)

/** The radar's slug (textutil.slugify): norm_name, dots to dashes, anything else to one dash, 48 characters. */
export const radarSlug = (name: string, limit = 48): string => normName(name).replace(/\./g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, limit).replace(/-+$/g, '') || 'unknown';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const NEUTRAL_INCIDENT = /^(?:\d{4}-\d{2}-\d{2}|undated)-w\d{8}-\d+(?:-\d+)?$/;
export const NEUTRAL_LISTED = /^listed-\d{4}-\d{2}-\d{2}-\d+(?:-\d+)?$/;
export const NEUTRAL_STORY = new RegExp(`^g-\\d{4}-\\d{2}-\\d{2}-(?:${GENERAL_CATEGORIES.join('|')})-w\\d{8}-\\d+(?:-\\d+)?$`);
export const HAND_ID = /^hand-\d{4}-\d{2}-\d{2}-\d{1,2}$/;

/** An incident or story id in public form for its own published subject (or neutral). */
export const publicIdOk = (id: string, subject: string | null, category?: string | null): boolean => {
	if (typeof id !== 'string') return false;
	if (NEUTRAL_INCIDENT.test(id) || NEUTRAL_LISTED.test(id) || NEUTRAL_STORY.test(id) || HAND_ID.test(id)) return true;
	if (!subject) return false;
	if (id.startsWith('g-')) {
		if (!category) return false;
		const actors = subject.split(/, | and /);
		const slug = radarSlug(`${actors.slice(0, 2).map((a) => radarSlug(a)).join('-')}-${category}`);
		return new RegExp(`^g-\\d{4}-\\d{2}-\\d{2}-${esc(slug)}(?:-\\d+)?$`).test(id);
	}
	return new RegExp(`^(?:\\d{4}-\\d{2}-\\d{2}|undated)-${esc(radarSlug(subject))}(?:-\\d+)?$`).test(id);
};

const slugSets = new WeakMap<Set<string>, Set<string>>();
const slugsOf = (allow: Set<string>): Set<string> => {
	let s = slugSets.get(allow);
	if (!s) slugSets.set(allow, (s = new Set([...allow].map((a) => radarSlug(a)))));
	return s;
};
/** Can the dash tokens be cut into 1..max allowlist slugs joined by "-" only? */
const dashParts = (tokens: string[], slugs: Set<string>, max: number): boolean => {
	const ok = (i: number, left: number): boolean => {
		if (!left) return false;
		for (let j = tokens.length; j > i; j--) {
			if (!slugs.has(tokens.slice(i, j).join('-'))) continue;
			if (j === tokens.length || ok(j, left - 1)) return true;
		}
		return false;
	};
	return tokens.length > 0 && ok(0, max);
};
/**
 * Is the slug that of one allowlist string, or of "A and B" / "A, B and C" of them, as the radar slugs a joined subject
 * ("a-and-b", "a-b-and-c")? A comma join appears only before the final "and" (repair round 4: "a-b" alone, a comma
 * join the radar never writes, is refused). At most `max` parts.
 */
const segments = (tokens: string[], slugs: Set<string>, max: number): boolean => {
	if (slugs.has(tokens.join('-'))) return true;
	for (let k = 1; k < tokens.length - 1; k++)
		if (tokens[k] === 'and' && slugs.has(tokens.slice(k + 1).join('-')) && dashParts(tokens.slice(0, k), slugs, max - 1)) return true;
	return false;
};
const withoutCounter = (slug: string): string[] => {
	const bare = slug.replace(/-\d+$/, '');
	return bare !== slug ? [slug, bare] : [slug];
};
/**
 * A NAMED incident id whose slug is made only of allowlist entries (vetStrings): "<date>-<slug>" or
 * "<date>-<slug>-<n>", where <slug> is the radar slug of an allowlist string or of "A and B" / "A, B and C" of them
 * (radar publish._incident_id_ok for a published subject). Never a name the allowlist does not hold.
 */
export const allowlistIdOk = (id: string, allow: Set<string> = vetStrings()): boolean => {
	const m = /^(?:\d{4}-\d{2}-\d{2}|undated)-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(typeof id === 'string' ? id : '');
	if (!m) return false;
	const slugs = slugsOf(allow);
	return withoutCounter(m[1]).some((x) => segments(x.split('-'), slugs, 3));
};
/** A NAMED crypto-news story id "g-<date>-<slug(actor 1)>[-<slug(actor 2)>]-<category>[-<n>]" of allowlisted actors (radar _story_id_ok). */
export const allowlistStoryIdOk = (id: string, allow: Set<string> = vetStrings()): boolean => {
	const m = /^g-\d{4}-\d{2}-\d{2}-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(typeof id === 'string' ? id : '');
	if (!m) return false;
	const slugs = slugsOf(allow);
	return withoutCounter(m[1]).some((x) => {
		const cat = GENERAL_CATEGORIES.find((c) => x.endsWith(`-${c}`));
		return !!cat && dashParts(x.slice(0, -(cat.length + 1)).split('-'), slugs, 2);
	});
};
/**
 * THE public id test (repair round 3): an incident or story id is public when it is neutral (w-counter, listed, hand)
 * or made only of allowlist slugs: exactly the ids the radar's public copy publishes. The daily public brief, the
 * weekly public brief, the weekly skeleton and the storyboard gate all use it; no id is ever vetted from a record.
 */
export const publicIncidentIdOk = (id: string, allow: Set<string> = vetStrings()): boolean =>
	publicIdOk(id, null) || allowlistIdOk(id, allow) || allowlistStoryIdOk(id, allow);
const weeklyIdOk = publicIncidentIdOk;

/** The type words a neutral episode slug may carry (select.ts dateSlugFor of a withheld subject). */
export const TYPE_SLUG_WORDS = ['exploit', 'phishing', 'wallet drainer', 'rug pull', 'key compromise', 'social engineering', 'bridge exploit', 'oracle manipulation', 'governance attack', 'prompt injection', 'AI agent exploit', 'malicious AI tool', 'AI model supply-chain attack', 'data exposure through an AI tool', 'AI-assisted attack', 'deepfake or voice-clone scam', 'AI-generated phishing', 'AI-washing case', 'regulation story', 'court or enforcement story', 'launch or upgrade', 'company story', 'security incident', 'crypto news story', 'AI-security incident'];
const daySlug = (s: string, max: number): string =>
	s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '');

/**
 * A folder slug in public form: from a vetted subject, neutral (type and a hash of the id), the weekly's, or (with the
 * incident's id, itself in public form) the slug select.ts dateSlugFor makes from that id.
 */
export const publicSlugOk = (slug: string, subject: string | null, id?: {id: string; category?: string | null}): boolean => {
	if (typeof slug !== 'string') return false;
	if (id && publicIdOk(id.id, subject, id.category ?? null) && !NEUTRAL_INCIDENT.test(id.id) && !NEUTRAL_STORY.test(id.id) && !HAND_ID.test(id.id)) {
		const m = /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(slug);
		if (m && m[2] === daySlug(id.id.replace(/^\d{4}-\d{2}-\d{2}-/, ''), 40)) return true;
	}
	if (/^\d{4}-\d{2}-\d{2}-weekly$/.test(slug)) return true;
	const neutral = TYPE_SLUG_WORDS.map((w) => esc(daySlug(w, 32))).join('|');
	if (new RegExp(`^\\d{4}-\\d{2}-\\d{2}-(?:${neutral})-[0-9a-f]{6}$`).test(slug)) return true;
	if (!subject) return false;
	const forms = new Set([daySlug(subject, 40), radarSlug(subject, 40)]);
	return [...forms].some((f) => f && new RegExp(`^\\d{4}-\\d{2}-\\d{2}-${esc(f)}(?:-\\d+)?$`).test(slug));
};

const REF_SID = '[a-z0-9][a-z0-9-]{1,40}';
export const NEWS_REF = new RegExp(`^${REF_SID}@\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$`);
export const RECORD_REF = new RegExp(`^(${REF_SID}@\\d{4}-\\d{2}-\\d{2})\\$(\\d{1,15}|na)$`);
/**
 * A name-free ref "<sources.json id>@<UTC time>" or "<sources.json id>@<date>$<amount|na>" (radar publish._ref_ok):
 * its source part must be a REGISTERED outlet id (repair round 3: a free slug there could spell a person's name).
 */
export const isRef = (s: unknown, reg: Registry = loadRegistry()): s is string => typeof s === 'string' && (NEWS_REF.test(s) || RECORD_REF.test(s)) && reg.has(s.split('@')[0]);

/** A brief source id: a sources.json id (-2, -3 ... for more articles), h<n>, hist-<n>, the 30-day tracker list, or a weekly slot prefix. */
export const sourceIdOk = (id: string, reg: Registry = loadRegistry()): boolean => {
	if (typeof id !== 'string') return false;
	const bare = id.replace(/^s\d{1,2}-/, '');
	if (/^h\d{1,3}$/.test(bare) || /^hist-\d{1,3}$/.test(bare) || bare === 'defillama-30d') return true;
	const m = /^(.*?)(?:-(\d{1,3}))?$/.exec(bare);
	return !!m && (reg.has(bare) || (!!m[2] && reg.has(m[1])));
};

// ---------------------------------------------------------------------------------------------------------------
// the closed vocabularies a public brief may carry

const V = {
	status: ['confirmed', 'developing'],
	format: ['daily-short', 'what-we-know', 'weekly-roundup'],
	lane: ['crypto', 'ai', 'both', 'general'],
	mechanismStatus: ['stated', 'suspected', 'unknown'],
	tier: ['A', 'B', 'C'],
	kind: ['news', 'security-firm', 'post-mortem', 'project', 'tracker', 'law-enforcement', 'regulator', 'court', 'on-chain', 'other'],
	stageClass: ['provisional', 'final'],
	category: [...GENERAL_CATEGORIES] as string[],
};
/** The radar's closed vocabularies a public brief may carry (radar publish.VOCAB; a test compares them). */
export const RADAR_VOCAB = {
	type: ['exploit', 'phishing', 'drainer', 'rug', 'key-compromise', 'social-engineering', 'bridge', 'oracle', 'governance', 'other', 'prompt-injection', 'ai-agent-exploit', 'malicious-ai-tool', 'model-supply-chain', 'ai-data-exposure', 'ai-assisted-attack', 'deepfake-fraud', 'ai-phishing', 'ai-washing', 'regulation', 'enforcement', 'launch', 'company'],
	category: ['regulation', 'enforcement', 'launch', 'company'],
	categoryLabel: ['regulation and policy', 'enforcement and courts', 'launches and upgrades', 'company and industry'],
	stage: ['unstated', 'considered', 'proposed', 'advanced', 'withdrawn', 'passed', 'in-force', 'alleged', 'settled', 'decided', 'announced', 'postponed', 'cancelled', 'live', 'reported', 'completed'],
	stageLabel: ['stage not stated', 'under consideration', 'proposed (not passed)', 'advanced (one step of several: not law yet)', 'passed or issued', 'in force', 'withdrawn, rejected or blocked', 'alleged (not decided by a court)', 'court or regulator decision', 'settled (a settlement is not a finding of wrongdoing)', 'announced (not done)', 'live', 'postponed', 'cancelled', 'completed', 'reported, not announced by the company', 'court or regulator decision against the defending party', 'decided for the defending party (dismissed, acquitted, dropped, overturned or pardoned)', 'court or regulator decision (the headline does not say who it favours)', 'sources disagree on the stage'],
	outcome: ['for', 'against', 'unknown', 'pending'],
} as const;
/** The radar's labels by stage and by category (general.STAGE_LABEL, CATEGORY_LABEL): an unknown label is replaced by the stage's or category's own. */
export const STAGE_LABEL: Record<string, string> = {'unstated': 'stage not stated', 'considered': 'under consideration', 'proposed': 'proposed (not passed)', 'advanced': 'advanced (one step of several: not law yet)', 'passed': 'passed or issued', 'in-force': 'in force', 'withdrawn': 'withdrawn, rejected or blocked', 'alleged': 'alleged (not decided by a court)', 'decided': 'court or regulator decision', 'settled': 'settled (a settlement is not a finding of wrongdoing)', 'announced': 'announced (not done)', 'live': 'live', 'postponed': 'postponed', 'cancelled': 'cancelled', 'completed': 'completed', 'reported': 'reported, not announced by the company'};
export const CATEGORY_LABEL: Record<string, string> = {'regulation': 'regulation and policy', 'enforcement': 'enforcement and courts', 'launch': 'launches and upgrades', 'company': 'company and industry'};
const inVocab = (k: keyof typeof RADAR_VOCAB, v: unknown): v is string => typeof v === 'string' && (RADAR_VOCAB[k] as readonly string[]).includes(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const DOCREF = /^(?:eip|bip):\d{1,6}$|^act:mica$/;

export type PublicSource = {id: string; feed: string; ref?: string; publisher: string; tier: string; kind: string; publishedAt?: string | null; eventDate?: string | null; tracker?: boolean; citeAs: string; urlPublic: string};
export type DailyBriefPublic = {
	version: 1;
	schema: typeof DAILY_PUBLIC_SCHEMA;
	channel: 'zoora-security';
	slug: string;
	date: string;
	generatedAt: string;
	status: string;
	format: string;
	incident: {
		id: string;
		subject: string | null;
		subjectBasis?: typeof SUBJECT_BASIS | null;
		subjectWithheld: boolean;
		type: string;
		lane: string;
		dateUtc: string;
		status: string;
		mechanismStatus?: string;
		mechanismKnown?: boolean;
		userSide?: boolean;
		docRef?: string | null;
		sourceKeys: string[];
		general?: {category: string; categoryLabel: string; stage: string; stageLabel: string; stageClass: string; outcome: string | null; relatedIds: string[]; relatedIncidentIds: string[]};
	};
	sources: PublicSource[];
	reportedLosses: Array<{sourceId: string; amountUsd: number; tier: string}>;
	radar: {runDate: string; mode: string; publicPath: string | null};
};

type Problems = string[];
const need = (p: Problems, ok: boolean, path: string, rule: string) => {
	if (!ok) p.push(`${path}: ${rule}`);
};

/** A brief source in public form, or null when it cannot be cited (its feed is not in sources.json). */
const publicSourceOf = (s: BriefSource & {publisherId?: string; ref?: string}, reg: Registry): PublicSource | null => {
	const feed = citedFeed(s, reg);
	const form = publicFormOf(s, reg);
	if (!feed || !form || !sourceIdOk(s.id, reg)) return null;
	return {
		id: s.id,
		feed,
		...(isRef(s.ref, reg) ? {ref: s.ref} : {}),
		publisher: publisherName(feed, reg) as string,
		tier: V.tier.includes(s.tier) ? s.tier : 'C',
		kind: V.kind.includes(s.kind) ? s.kind : 'other',
		publishedAt: typeof s.publishedAt === 'string' && ISO.test(s.publishedAt) ? s.publishedAt : null,
		eventDate: typeof s.eventDate === 'string' && DATE.test(s.eventDate) ? s.eventDate : null,
		...(s.tracker ? {tracker: true} : {}),
		citeAs: form.citeAs,
		urlPublic: form.urlPublic,
	};
};

/**
 * brief.public.json of a daily brief: listed fields only. The subject is published only when it vetted (brief.incident
 * .subject, set by brief.ts from the radar's canonical string) and passes subjectOk here; an incident id that is not in
 * public form for that subject becomes the neutral hand form (migration of legacy briefs).
 */
/**
 * The public brief and every reason it cannot be published as is: the validator's problems, plus each brief source that
 * has no public form (its id is not a sources.json id form, or its feed is not registered) and would otherwise be
 * left out silently. prepare and publish-brief refuse on any problem (fail closed).
 */
export const publicBriefChecked = (brief: DailyBrief, o: {reg?: Registry; allow?: Set<string>; publicPath?: string | null; legacy?: boolean} = {}): {doc: DailyBriefPublic; problems: string[]} => {
	const reg = o.reg ?? loadRegistry();
	const doc = publicBrief(brief, {...o, reg});
	const kept = new Set(doc.sources.map((s) => s.id));
	const problems = brief.sources.filter((s) => !kept.has(s.id)).map((s, i) => `sources[${brief.sources.indexOf(s) >= 0 ? brief.sources.indexOf(s) : i}]: no public form (its id is not a sources.json id form, or its feed or publisherId is not in sources.json)`);
	return {doc, problems: [...problems, ...validatePublicBrief(doc, o)]};
};

export const publicBrief = (brief: DailyBrief, o: {reg?: Registry; allow?: Set<string>; publicPath?: string | null; legacy?: boolean} = {}): DailyBriefPublic => {
	const reg = o.reg ?? loadRegistry();
	const allow = o.allow ?? vetStrings();
	const bi = brief.incident;
	// P2: whatever the local brief records, a subject is published only as an exact allowlist string; D6: and only with the
	// structured-record basis the radar wrote for it. A legacy brief (before D6) carries no such basis and publishes no name.
	const raw = typeof bi.subject === 'string' && bi.subjectBasis === SUBJECT_BASIS ? bi.subject : null;
	const subject = raw && subjectOk(raw, allow) ? raw : null;
	const g = bi.general;
	const category = g?.category ?? null;
	const id = publicIdOk(bi.id, subject, category) && publicIncidentIdOk(bi.id, allow) ? bi.id : `hand-${brief.date}-1`;
	const sources = brief.sources.map((s) => publicSourceOf(s, reg)).filter((x): x is PublicSource => !!x);
	const ids = new Set(sources.map((s) => s.id));
	return {
		version: 1,
		schema: DAILY_PUBLIC_SCHEMA,
		channel: 'zoora-security',
		slug: brief.slug,
		date: brief.date,
		generatedAt: brief.generatedAt,
		status: brief.status,
		format: brief.format,
		incident: {
			id,
			subject,
			...(subject ? {subjectBasis: SUBJECT_BASIS} : {}),
			subjectWithheld: !subject,
			type: inVocab('type', bi.type) ? bi.type : 'other',
			lane: V.lane.includes(bi.lane ?? 'crypto') ? (bi.lane ?? 'crypto') : 'crypto',
			dateUtc: DATE.test(bi.dateUtc ?? '') ? bi.dateUtc : '',
			status: bi.status,
			...(bi.mechanismStatus && V.mechanismStatus.includes(bi.mechanismStatus) ? {mechanismStatus: bi.mechanismStatus} : {}),
			mechanismKnown: bi.mechanismKnown === true,
			userSide: bi.userSide === true,
			docRef: typeof bi.docRef === 'string' && DOCREF.test(bi.docRef) ? bi.docRef : null,
			sourceKeys: [...new Set([...(bi.sourceKeys ?? []), ...brief.sources.map((s) => (s as {ref?: string}).ref)].filter((k) => isRef(k, reg)))],
			...(g
				? {
						general: {
							category: g.category,
							// closed vocabularies only (review round 1): an unknown label becomes the radar's own for the category or stage
							categoryLabel: inVocab('categoryLabel', g.categoryLabel) ? g.categoryLabel : (CATEGORY_LABEL[g.category] ?? g.categoryLabel),
							stage: g.stage,
							stageLabel: inVocab('stageLabel', g.stageLabel) ? g.stageLabel : (STAGE_LABEL[g.stage] ?? g.stageLabel),
							stageClass: V.stageClass.includes(g.stageClass) ? g.stageClass : 'provisional',
							outcome: inVocab('outcome', g.outcome) ? g.outcome : null,
							relatedIds: (g.relatedIds ?? []).filter((x) => publicIdOk(x, null)),
							relatedIncidentIds: (g.relatedIncidentIds ?? []).filter((x) => publicIdOk(x, null)),
						},
					}
				: {}),
		},
		sources,
		reportedLosses: (brief.reportedLosses ?? []).filter((l) => ids.has(l.sourceId) && Number.isFinite(l.amountUsd)).map((l) => ({sourceId: l.sourceId, amountUsd: l.amountUsd, tier: V.tier.includes(l.tier) ? l.tier : 'C'})),
		radar: {runDate: brief.radar.runDate, mode: brief.radar.mode === 'live' ? 'live' : 'offline-fixtures', publicPath: o.publicPath ?? brief.radar.publicPath ?? null},
	};
};

const ALLOWED = {
	top: ['version', 'schema', 'channel', 'slug', 'date', 'generatedAt', 'status', 'format', 'incident', 'sources', 'reportedLosses', 'radar'],
	incident: ['id', 'subject', 'subjectBasis', 'subjectWithheld', 'type', 'lane', 'dateUtc', 'status', 'mechanismStatus', 'mechanismKnown', 'userSide', 'docRef', 'sourceKeys', 'general'],
	general: ['category', 'categoryLabel', 'stage', 'stageLabel', 'stageClass', 'outcome', 'relatedIds', 'relatedIncidentIds'],
	source: ['id', 'feed', 'ref', 'publisher', 'tier', 'kind', 'publishedAt', 'eventDate', 'tracker', 'citeAs', 'urlPublic'],
	loss: ['sourceId', 'amountUsd', 'tier'],
	radar: ['runDate', 'mode', 'publicPath'],
};
const onlyKeys = (p: Problems, obj: unknown, keys: string[], path: string): obj is Record<string, unknown> => {
	if (!isRecord(obj)) {
		p.push(`${path}: not an object`);
		return false;
	}
	for (const k of Object.keys(obj)) if (!keys.includes(k)) p.push(`${path}.${k}: field not in the public brief's list`);
	return true;
};

const sourceProblems = (p: Problems, s: unknown, path: string, reg: Registry, keys = ALLOWED.source) => {
	if (!onlyKeys(p, s, keys, path)) return;
	need(p, typeof s.id === 'string' && sourceIdOk(s.id, reg), `${path}.id`, 'not a brief source id (sources.json id, h<n>, hist-<n>)');
	const feed = typeof s.feed === 'string' ? s.feed : typeof s.id === 'string' ? (s.id.replace(/^s\d{1,2}-/, '').replace(/-\d{1,3}$/, '')) : '';
	if ('feed' in s) need(p, typeof s.feed === 'string' && reg.has(s.feed), `${path}.feed`, 'not a sources.json id');
	need(p, typeof s.publisher === 'string' && s.publisher === publisherName(feed, reg), `${path}.publisher`, 'not the sources.json name of its feed');
	if ('ref' in s) need(p, isRef(s.ref, reg), `${path}.ref`, 'not a name-free ref of a sources.json outlet');
	if ('tier' in s) need(p, V.tier.includes(String(s.tier)), `${path}.tier`, 'not a tier');
	if ('kind' in s) need(p, V.kind.includes(String(s.kind)), `${path}.kind`, 'not a source kind');
	if ('publishedAt' in s) need(p, s.publishedAt === null || (typeof s.publishedAt === 'string' && ISO.test(s.publishedAt)), `${path}.publishedAt`, 'not a UTC time');
	if ('eventDate' in s) need(p, s.eventDate === null || (typeof s.eventDate === 'string' && DATE.test(s.eventDate)), `${path}.eventDate`, 'not a date');
	if ('tracker' in s) need(p, typeof s.tracker === 'boolean', `${path}.tracker`, 'not a boolean');
	const pub = publisherName(feed, reg);
	need(p, typeof s.citeAs === 'string' && !!pub && new RegExp(`^${esc(pub)} (?:article|record|report), (?:\\d{4}-\\d{2}-\\d{2}|undated)$`).test(s.citeAs), `${path}.citeAs`, 'not "<publisher> article|record|report, <date>"');
	need(p, typeof s.urlPublic === 'string' && s.urlPublic === registeredPublicUrl(feed, reg), `${path}.urlPublic`, 'not the registered public address of its source');
};

/** Every problem of a public brief (daily or weekly). Empty = valid. Problems name paths and rules, never values. */
export const validatePublicBrief = (doc: unknown, o: {reg?: Registry; allow?: Set<string>} = {}): string[] => {
	const reg = o.reg ?? loadRegistry();
	const allow = o.allow ?? vetStrings();
	const p: Problems = [];
	if (!isRecord(doc)) return ['brief: not a JSON object'];
	if (doc.schema === WEEKLY_PUBLIC_SCHEMA) return validatePublicWeekly(doc, reg, allow);
	if (doc.schema !== DAILY_PUBLIC_SCHEMA) return [`schema: not ${DAILY_PUBLIC_SCHEMA} or ${WEEKLY_PUBLIC_SCHEMA}`];
	if (!onlyKeys(p, doc, ALLOWED.top, 'brief')) return p;
	need(p, doc.version === 1, 'version', 'must be 1');
	need(p, doc.channel === 'zoora-security', 'channel', 'must be zoora-security');
	need(p, typeof doc.date === 'string' && DATE.test(doc.date), 'date', 'not a date');
	need(p, typeof doc.generatedAt === 'string' && ISO.test(doc.generatedAt), 'generatedAt', 'not a UTC time');
	need(p, V.status.includes(String(doc.status)), 'status', 'not a status');
	need(p, V.format.includes(String(doc.format)), 'format', 'not a format');
	const inc = doc.incident;
	let subject: string | null = null;
	if (onlyKeys(p, inc, ALLOWED.incident, 'incident')) {
		if (inc.subject !== null) {
			need(p, subjectOk(inc.subject, allow), 'incident.subject', 'not an exact allowlist string (a name is public only by a reviewed allowlist edit)');
			need(p, inc.subjectBasis === SUBJECT_BASIS, 'incident.subjectBasis', `a published subject has the basis "${SUBJECT_BASIS}" (D6: a structured organisation record; there is no other)`);
			if (subjectOk(inc.subject, allow)) subject = inc.subject as string;
		} else need(p, !('subjectBasis' in inc), 'incident.subjectBasis', 'only with a published subject');
		need(p, inc.subjectWithheld === (subject === null), 'incident.subjectWithheld', 'must say whether the subject is withheld');
		const g = inc.general;
		need(p, typeof inc.id === 'string' && publicIdOk(inc.id, subject, isRecord(g) ? String(g.category ?? '') : null) && publicIncidentIdOk(inc.id, allow), 'incident.id', 'not a public id for its subject (neutral, the slug of the allowlisted subject, or hand-<date>-<n>)');
		need(p, inVocab('type', inc.type), 'incident.type', 'not a radar type');
		need(p, V.lane.includes(String(inc.lane)), 'incident.lane', 'not a lane');
		need(p, inc.dateUtc === '' || (typeof inc.dateUtc === 'string' && DATE.test(inc.dateUtc)), 'incident.dateUtc', 'not a date');
		need(p, V.status.includes(String(inc.status)), 'incident.status', 'not a status');
		if ('mechanismStatus' in inc) need(p, V.mechanismStatus.includes(String(inc.mechanismStatus)), 'incident.mechanismStatus', 'not a mechanism status');
		for (const k of ['mechanismKnown', 'userSide'] as const) if (Object.hasOwn(inc, k)) need(p, typeof inc[k] === 'boolean', `incident.${k}`, 'not a boolean');
		if ('docRef' in inc) need(p, inc.docRef === null || (typeof inc.docRef === 'string' && DOCREF.test(inc.docRef)), 'incident.docRef', 'not a document ref');
		need(p, Array.isArray(inc.sourceKeys) && inc.sourceKeys.every((k) => isRef(k, reg)), 'incident.sourceKeys', 'name-free refs of sources.json outlets only');
		if ('general' in inc && onlyKeys(p, g, ALLOWED.general, 'incident.general')) {
			need(p, V.category.includes(String(g.category)), 'incident.general.category', 'not a category');
			need(p, inVocab('categoryLabel', g.categoryLabel), 'incident.general.categoryLabel', 'not a category label');
			need(p, inVocab('stageLabel', g.stageLabel), 'incident.general.stageLabel', 'not a stage label');
			need(p, inVocab('stage', g.stage), 'incident.general.stage', 'not a stage');
			need(p, V.stageClass.includes(String(g.stageClass)), 'incident.general.stageClass', 'not a stage class');
			need(p, g.outcome === null || inVocab('outcome', g.outcome), 'incident.general.outcome', 'not an outcome');
			for (const k of ['relatedIds', 'relatedIncidentIds'] as const) need(p, Array.isArray(g[k]) && (g[k] as unknown[]).every((x) => typeof x === 'string' && publicIdOk(x, null)), `incident.general.${k}`, 'neutral ids only');
		}
	}
	const incId = isRecord(inc) && typeof inc.id === 'string' ? {id: inc.id, category: isRecord(inc.general) ? String(inc.general.category ?? '') : null} : undefined;
	need(p, typeof doc.slug === 'string' && publicSlugOk(doc.slug, subject, incId), 'slug', 'not a public folder slug (vetted subject, neutral type and hash, or weekly)');
	const sources = Array.isArray(doc.sources) ? doc.sources : null;
	need(p, !!sources, 'sources', 'not a list');
	(sources ?? []).forEach((s, i) => sourceProblems(p, s, `sources[${i}]`, reg));
	const ids = new Set((sources ?? []).filter(isRecord).map((s) => s.id));
	const losses = Array.isArray(doc.reportedLosses) ? doc.reportedLosses : null;
	need(p, !!losses, 'reportedLosses', 'not a list');
	(losses ?? []).forEach((l, i) => {
		if (!onlyKeys(p, l, ALLOWED.loss, `reportedLosses[${i}]`)) return;
		need(p, ids.has(l.sourceId), `reportedLosses[${i}].sourceId`, 'not a source of this brief');
		need(p, typeof l.amountUsd === 'number' && Number.isFinite(l.amountUsd), `reportedLosses[${i}].amountUsd`, 'not a number');
		need(p, V.tier.includes(String(l.tier)), `reportedLosses[${i}].tier`, 'not a tier');
	});
	if (onlyKeys(p, doc.radar, ALLOWED.radar, 'radar')) {
		const r = doc.radar;
		need(p, typeof r.runDate === 'string' && DATE.test(r.runDate), 'radar.runDate', 'not a date');
		need(p, r.mode === 'live' || r.mode === 'offline-fixtures', 'radar.mode', 'not a mode');
		need(p, r.publicPath === null || (typeof r.publicPath === 'string' && /^content\/zoora-security\/radar\/(?:weekly\/)?\d{4}-\d{2}-\d{2}\.json$/.test(r.publicPath)), 'radar.publicPath', 'not a public radar path');
	}
	return p;
};

// ---------------------------------------------------------------------------------------------------------------
// the weekly's public brief

export type WeeklyBriefPublic = {
	schema: typeof WEEKLY_PUBLIC_SCHEMA;
	week: string;
	slug: string;
	generatedAt: string;
	rundown: Array<{id: string; lane: string; status: string}>;
	oneFix: {from: string; tipId: string | null; topic: string | null; incidentId: string | null} | null;
	sources: Array<{id: string; publisher: string; citeAs: string; urlPublic: string}>;
};


/** The weekly brief in public form: rundown ids (public form only), the One Fix's ids, and the cited sources in public form. */
export const publicWeeklyBrief = (b: {week: string; slug: string; generatedAt: string; rundown: Array<{incidentId: string; lane: string; status: string}>; scamOfTheWeek?: {incidentId: string; lane: string; status: string} | null; oneFix: {from: string; tipId?: string; topic: string; incidentId?: string} | null; sources: Array<BriefSource & {publisherId?: string}>}, reg: Registry = loadRegistry()): WeeklyBriefPublic => ({
	schema: WEEKLY_PUBLIC_SCHEMA,
	week: b.week,
	slug: b.slug,
	generatedAt: b.generatedAt,
	// every slot is kept (repair round 2): an id that is not in public form (publicIncidentIdOk: neutral, or made of
	// allowlist slugs, as the radar's public copy publishes it) is replaced by its slot number, never dropped
	rundown: [...b.rundown, ...(b.scamOfTheWeek ? [b.scamOfTheWeek] : [])].map((r, i) => ({id: weeklyIdOk(r.incidentId) ? r.incidentId : `slot-${i + 1}`, lane: V.lane.includes(r.lane) ? r.lane : 'crypto', status: V.status.includes(r.status) ? r.status : 'developing'})),
	oneFix: b.oneFix ? {from: b.oneFix.from === 'opsec-tip' ? 'opsec-tip' : 'incident', tipId: b.oneFix.tipId && oneFixVocabulary().tipIds.has(b.oneFix.tipId) ? b.oneFix.tipId : null, topic: b.oneFix.topic && oneFixVocabulary().topics.has(b.oneFix.topic) ? b.oneFix.topic : null, incidentId: b.oneFix.incidentId && weeklyIdOk(b.oneFix.incidentId) ? b.oneFix.incidentId : null} : null,
	sources: b.sources
		.map((s) => {
			const ps = publicSourceOf(s, reg);
			return ps ? {id: ps.id, publisher: ps.publisher, citeAs: ps.citeAs, urlPublic: ps.urlPublic} : null;
		})
		.filter((x): x is {id: string; publisher: string; citeAs: string; urlPublic: string} => !!x),
});

const validatePublicWeekly = (doc: Record<string, unknown>, reg: Registry, allow: Set<string>): string[] => {
	const p: Problems = [];
	onlyKeys(p, doc, ['schema', 'week', 'slug', 'generatedAt', 'rundown', 'oneFix', 'sources'], 'brief');
	need(p, typeof doc.week === 'string' && /^\d{4}-W\d{2}$/.test(doc.week), 'week', 'not an ISO week');
	need(p, typeof doc.slug === 'string' && /^\d{4}-\d{2}-\d{2}-weekly$/.test(doc.slug), 'slug', 'not a weekly slug');
	need(p, typeof doc.generatedAt === 'string' && ISO.test(doc.generatedAt), 'generatedAt', 'not a UTC time');
	(Array.isArray(doc.rundown) ? doc.rundown : [null]).forEach((r, i) => {
		if (!onlyKeys(p, r, ['id', 'lane', 'status'], `rundown[${i}]`)) return;
		need(p, typeof r.id === 'string' && (weeklyIdOk(r.id, allow) || r.id === `slot-${i + 1}`), `rundown[${i}].id`, 'a neutral id, the slug of an allowlist entry, or slot-<its position>');
		need(p, V.lane.includes(String(r.lane)), `rundown[${i}].lane`, 'not a lane');
		need(p, V.status.includes(String(r.status)), `rundown[${i}].status`, 'not a status');
	});
	if (doc.oneFix !== null && onlyKeys(p, doc.oneFix, ['from', 'tipId', 'topic', 'incidentId'], 'oneFix')) {
		const f = doc.oneFix;
		need(p, f.from === 'incident' || f.from === 'opsec-tip', 'oneFix.from', 'not incident or opsec-tip');
		const vocab = oneFixVocabulary();
		need(p, f.tipId === null || (typeof f.tipId === 'string' && vocab.tipIds.has(f.tipId)), 'oneFix.tipId', 'not an OPSEC tip id of channel.json');
		need(p, f.topic === null || (typeof f.topic === 'string' && vocab.topics.has(f.topic)), 'oneFix.topic', 'not an evergreen topic or OPSEC tip topic of channel.json');
		need(p, f.incidentId === null || (typeof f.incidentId === 'string' && weeklyIdOk(f.incidentId, allow)), 'oneFix.incidentId', 'a neutral id or the slug of an allowlist entry');
	}
	(Array.isArray(doc.sources) ? doc.sources : [null]).forEach((s, i) => sourceProblems(p, s, `sources[${i}]`, reg, ['id', 'publisher', 'citeAs', 'urlPublic']));
	return p;
};

// ---------------------------------------------------------------------------------------------------------------
// approval.public.json (spec 6.5)

export type ApprovalPublic = {schema: typeof APPROVAL_PUBLIC_SCHEMA; slug: string; decision: 'approved'; approvedAt: string; versionHash: string; storyboardSha256: string; episodeSha256: string | null; developing: boolean; postApproval: Array<{id: string; mode: string; status: string}>};
const PA = {id: ['announcer', 'threat-brief'], mode: ['local-draft', 'hub-dry-run', 'hub-live', 'hub-failed'], status: ['written', 'failed']};

/**
 * The owner's approval without his reply, his name, commands, notes or file lists: ids, hashes and closed vocabularies
 * only. storyboardSha256 and episodeSha256 are the sha256 of the exact bytes of storyboard.json and episode.json he
 * approved (verify6 minor; episodeSha256 null when the build wrote no episode.json): check-public refuses a staged
 * storyboard.json or episode.json whose bytes differ, and any staged episode.json when episodeSha256 is null.
 */
export const publicApproval = (a: {slug: string; decision: string; approvedAt: string; versionHash: string; developing: boolean; postApproval?: Array<{id: string; mode: string; status: string}>}, files: {storyboardSha256: string; episodeSha256: string | null}): ApprovalPublic => ({
	schema: APPROVAL_PUBLIC_SCHEMA,
	slug: a.slug,
	decision: 'approved',
	approvedAt: a.approvedAt,
	versionHash: a.versionHash,
	storyboardSha256: files.storyboardSha256,
	episodeSha256: files.episodeSha256,
	developing: a.developing === true,
	postApproval: (a.postApproval ?? []).filter((x) => PA.id.includes(x.id) && PA.mode.includes(x.mode) && PA.status.includes(x.status)).map((x) => ({id: x.id, mode: x.mode, status: x.status})),
});

export const validatePublicApproval = (doc: unknown, subject: string | null = null): string[] => {
	const p: Problems = [];
	if (!onlyKeys(p, doc, ['schema', 'slug', 'decision', 'approvedAt', 'versionHash', 'storyboardSha256', 'episodeSha256', 'developing', 'postApproval'], 'approval')) return p;
	need(p, doc.schema === APPROVAL_PUBLIC_SCHEMA, 'schema', `not ${APPROVAL_PUBLIC_SCHEMA}`);
	need(p, typeof doc.slug === 'string' && publicSlugOk(doc.slug, subject), 'slug', 'not a public folder slug');
	need(p, doc.decision === 'approved', 'decision', 'must be approved');
	need(p, typeof doc.approvedAt === 'string' && ISO.test(doc.approvedAt), 'approvedAt', 'not a UTC time');
	need(p, typeof doc.versionHash === 'string' && /^[0-9a-f]{64}$/.test(doc.versionHash), 'versionHash', 'not a sha256');
	need(p, typeof doc.storyboardSha256 === 'string' && /^[0-9a-f]{64}$/.test(doc.storyboardSha256), 'storyboardSha256', 'not a sha256 (the approved storyboard.json)');
	need(p, 'episodeSha256' in doc && (doc.episodeSha256 === null || (typeof doc.episodeSha256 === 'string' && /^[0-9a-f]{64}$/.test(doc.episodeSha256))), 'episodeSha256', 'not a sha256 or null (the approved episode.json)');
	need(p, typeof doc.developing === 'boolean', 'developing', 'not a boolean');
	(Array.isArray(doc.postApproval) ? doc.postApproval : [null]).forEach((x, i) => {
		if (!onlyKeys(p, x, ['id', 'mode', 'status'], `postApproval[${i}]`)) return;
		need(p, PA.id.includes(String(x.id)), `postApproval[${i}].id`, 'not a post-approval id');
		need(p, PA.mode.includes(String(x.mode)), `postApproval[${i}].mode`, 'not a mode');
		need(p, PA.status.includes(String(x.status)), `postApproval[${i}].status`, 'not a status');
	});
	return p;
};

/** Read brief.public.json (else null). */
export const readPublicBrief = (dir: string): DailyBriefPublic | null => {
	const path = join(dir, 'brief.public.json');
	if (!existsSync(path)) return null;
	const r = readStrictJson(path); // D10
	const d = r.ok ? r.value : null;
	return isRecord(d) && d.schema === DAILY_PUBLIC_SCHEMA && isRecord(d.incident) ? (d as unknown as DailyBriefPublic) : null;
};

