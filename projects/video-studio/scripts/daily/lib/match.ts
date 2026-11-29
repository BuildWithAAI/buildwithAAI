/**
 * Is this the same incident? Radar ids are "<earliest date>-<name slug>" and can change between days (a database
 * record lands with an earlier date, the display name flips), so the daily matches incidents the way the radar's
 * history does (scripts/radar/radarlib/history.py match_previous): the same id, or the protocol's aliases match
 * (an exact alias, or one name as a whole word inside the other) and the incident dates are within 3 days.
 * Near-miss spellings never match on their own: "Prism" is not "Prisma Finance" and "Sonne" is not "Sonnet".
 * A port of the radar's norm_name / core_name / aliases_for / names_match (Python), kept in step with it.
 */
import {AI_TYPES, GENERAL_CATEGORIES} from './types.ts';
import {daysBetween, isDate} from './util.ts';

/** Generic trailing words of a protocol name (radar textutil._GENERIC_SUFFIX). */
const GENERIC_SUFFIX = new Set([
	'cex', 'dex', 'amm', 'perps', 'perp', 'lend', 'lending', 'finance', 'protocol', 'network', 'labs', 'dao', 'exchange', 'markets', 'market', 'bridge', 'swap', 'international',
	'wallet', 'wallets', 'token', 'vault', 'vaults', 'pool', 'pools', 'app', 'platform', 'foundation', 'v1', 'v2', 'v3', 'v4', 'chain', 'official', 'io', 'xyz', 'fi',
]);

/** Words that are never an alias on their own (radar cluster.ALIAS_STOP). */
const ALIAS_STOP = new Set([
	'bitcoin', 'ethereum', 'solana', 'bsc', 'base', 'polygon', 'arbitrum', 'optimism', 'avalanche', 'tron', 'crypto', 'defi', 'dex', 'cex', 'bridge', 'protocol', 'exchange', 'wallet', 'the',
	'network', 'chain', 'token', 'app', 'vault', 'lend', 'finance', 'labs', 'users', 'supply chain', 'unknown', 'other', 'hack', 'exploit', 'north korea', 'dprk', 'lazarus',
]);

/** Lower-case ASCII-folded name with punctuation flattened to single spaces (radar norm_name). */
export const normName = (name: string): string =>
	(name ?? '')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/’/g, "'")
		.replace(/'s /g, ' ')
		.replace(/[^a-z0-9.]+/g, ' ')
		.replace(/(?<![a-z0-9])\.|\.(?![a-z0-9])/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The name without parentheticals and generic trailing words: "Chainflip AMM" -> "chainflip" (radar core_name). */
export const coreName = (name: string): string => {
	const tokens = normName((name ?? '').replace(/\([^)]*\)/g, ' ')).split(' ').filter(Boolean);
	while (tokens.length > 1 && GENERIC_SUFFIX.has(tokens[tokens.length - 1])) tokens.pop();
	while (tokens.length > 1 && tokens[0] === 'the') tokens.shift();
	return tokens.join(' ');
};

const validAlias = (a: string): boolean => {
	const s = a.trim();
	return !!s && !ALIAS_STOP.has(s) && (s.length >= 3 || /\d/.test(s));
};

/** Every alias of a protocol name: the full and core names, with and without spaces, and one-word parentheticals. */
export const aliasesFor = (name: string): Set<string> => {
	const out = new Set<string>();
	if (!name) return out;
	const full = normName(name.replace(/\([^)]*\)/g, ' '));
	const core = coreName(name);
	for (const c of [full, core, full.replace(/ /g, ''), core.replace(/ /g, '')]) if (validAlias(c)) out.add(c);
	for (const m of name.matchAll(/\(([^)]*)\)/g)) {
		const inner = m[1].trim();
		if (inner && !inner.includes(' ') && validAlias(normName(inner))) out.add(normName(inner));
	}
	return out;
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** An exact alias, or one name as a whole word inside the other (4 characters or more). Never a near miss. */
export const namesMatch = (a: Set<string>, b: Set<string>): boolean => {
	if (!a.size || !b.size) return false;
	for (const x of a) if (b.has(x)) return true;
	for (const x of a)
		for (const y of b) {
			const [short, long] = x.length <= y.length ? [x, y] : [y, x];
			if (short.length >= 4 && new RegExp(`(?<![a-z0-9])${esc(short)}(?![a-z0-9])`).test(long)) return true;
		}
	return false;
};

export type IncidentRef = {id?: string | null; protocol?: string | null; date?: string | null; lane?: string | null; type?: string | null; docRef?: string | null; sourceKeys?: readonly string[] | null; amounts?: readonly number[] | null};

const RECORD_REF = /^([a-z0-9][a-z0-9-]{1,40}@\d{4}-\d{2}-\d{2})\$(\d{1,15}|na)$/;
const NEWS_REF = /^[a-z0-9][a-z0-9-]{1,40}@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** A news ref whose time is midnight (radar cluster.date_only_ref): a feed that gives a date only, so every item of that outlet and day shares it. */
export const dateOnlyRef = (ref?: string | null): boolean => !!ref && NEWS_REF.test(ref) && ref.endsWith('T00:00:00Z');
/** The refs that occur more than once across `lists` (radar cluster.duplicate_refs): one outlet's two items of the same second, two rows of one file. */
export const duplicateRefs = (lists: Iterable<readonly (string | null | undefined)[]>): Set<string> => {
	const seen = new Set<string>();
	const dup = new Set<string>();
	for (const list of lists) for (const r of list) if (r) (seen.has(r) ? dup : seen).add(r);
	return dup;
};
/**
 * Repair round 3 (blocking, radar cluster.ref_ambiguous): a ref that may stand for two different articles is never
 * identity: a midnight news ref, or one in `ambiguous` (it occurs on more than one source entry of the radar file,
 * the brief, or a history file).
 */
export const refAmbiguous = (ref?: string | null, ambiguous?: ReadonlySet<string> | null): boolean => !!ref && (dateOnlyRef(ref) || !!ambiguous?.has(ref));
/**
 * Two keys name the same article or record, for IDENTITY (radar cluster.refs_equal): equal strings, and never a record
 * ref that states no amount ("$na"). Two different records of one tracker on one date without an amount share the same
 * "$na" ref, and a migrated "$na" ref stood for any record of that source and date, so such a ref never makes two
 * incidents one (public-copy review, round 1); the name-free fallback key still can.
 */
export const refsEqual = (a?: string | null, b?: string | null, ambiguous?: ReadonlySet<string> | null): boolean => {
	if (!a || !b) return false;
	const na = (x: string) => RECORD_REF.exec(x)?.[2] === 'na';
	return !na(a) && !na(b) && !refAmbiguous(a, ambiguous) && !refAmbiguous(b, ambiguous) && a === b;
};
export const shareRef = (a?: readonly string[] | null, b?: readonly string[] | null, ambiguous?: ReadonlySet<string> | null): boolean => (a ?? []).some((x) => (b ?? []).some((y) => refsEqual(x, y, ambiguous)));

/** The organisations a crypto-news story names ("A and B", "A, B and C"), normalised. */
const actorsOf = (protocol: string): Set<string> => new Set(protocol.split(/, | and /).map(normName).filter(Boolean));

/**
 * The name-free fallback key (radar history.fallback_match, spec 4.3) for an incident whose name is withheld and that
 * shares no ref: compatible lanes and type families, dates within 1 day, and a reported loss within 5% on both sides.
 */
export const fallbackMatch = (a: IncidentRef, b: IncidentRef): boolean => {
	if (!lanesCompatible(a.lane, b.lane) || !familiesCompatible(a.type, b.type)) return false;
	if (!isDate(a.date) || !isDate(b.date) || Math.abs(daysBetween(a.date, b.date)) > 1) return false;
	return (a.amounts ?? []).some((x) => (b.amounts ?? []).some((y) => x > 0 && y > 0 && Math.abs(x - y) <= 0.05 * Math.max(x, y)));
};

/** A crypto-only and an AI-only incident are never one incident; "both" may be either; no lane (older files) is crypto. */
export const lanesCompatible = (a?: string | null, b?: string | null): boolean => {
	// the crypto-news lane ("general") is compatible only with itself: a hack episode never covers a regulation story
	// about the same company, and the reverse
	if (a === 'general' || b === 'general') return a === b;
	const x = a === 'ai' || a === 'both' ? a : 'crypto';
	const y = b === 'ai' || b === 'both' ? b : 'crypto';
	return !((x === 'crypto' && y === 'ai') || (x === 'ai' && y === 'crypto'));
};

/** 'ai' for an AI type, 'crypto' for a specific crypto mechanism, null for one that fits either (exploit, other, none). */
const typeFamily = (type?: string | null): 'ai' | 'crypto' | 'general' | null =>
	!type || type === 'exploit' || type === 'other' ? null : (GENERAL_CATEGORIES as readonly string[]).includes(type) ? 'general' : (AI_TYPES as readonly string[]).includes(type) ? 'ai' : 'crypto';

/** "DeepSeek" the token rug pull is not "DeepSeek" the chatbot's data exposure, whatever the lanes say. */
export const familiesCompatible = (a?: string | null, b?: string | null): boolean => {
	const fa = typeFamily(a);
	const fb = typeFamily(b);
	return !fa || !fb || fa === fb;
};

/**
 * The same incident: the same radar id, or matching names with dates within `days` of each other. With
 * `unknownDate: 'match'` a missing date on either side still matches on the name (the cautious direction for
 * "already covered": no repeat video); with 'no-match' it does not (the cautious direction for corrections: never
 * compare two different incidents).
 */
export const sameIncident = (a: IncidentRef, b: IncidentRef, o: {days?: number; unknownDate?: 'match' | 'no-match'; ambiguous?: ReadonlySet<string> | null} = {}): boolean => {
	if (a.id && b.id && a.id === b.id) return true;
	// crypto-news stories are named by their actors ("SEC", "South Korea"), which appear in many different stories a
	// week: never the name-and-date rule. The same story has the same document, or shares an article.
	if (a.lane === 'general' || b.lane === 'general') {
		if (a.lane !== b.lane) return false;
		if (a.docRef && b.docRef && a.docRef === b.docRef) return true;
		// repair round 3 (radar general._shared_keys): a shared ref never joins two stories that both name
		// organisations and share none of them
		if (a.protocol && b.protocol) {
			const x = actorsOf(a.protocol);
			if (![...actorsOf(b.protocol)].some((n) => x.has(n))) return false;
		}
		return shareRef(a.sourceKeys, b.sourceKeys, o.ambiguous);
	}
	// a crypto story and an AI story that share a name ("Cyber Bridge" and the "National Cyber Security Centre",
	// "Gemini" the exchange and "Google Gemini") are two incidents
	if (!lanesCompatible(a.lane, b.lane) || !familiesCompatible(a.type, b.type)) return false;
	// spec "public copy" 5.2: every lane matches on a shared article or record (name-free refs). Repair round 3 (radar
	// history.match_previous): a shared ref counts only when nothing contradicts it: never when both sides have names
	// and the names differ, and never an ambiguous ref (midnight, or on two entries of one file)
	const named = !!a.protocol && !!b.protocol && namesMatch(aliasesFor(a.protocol), aliasesFor(b.protocol));
	const contradicted = !!a.protocol && !!b.protocol && !named;
	if (!contradicted && shareRef(a.sourceKeys, b.sourceKeys, o.ambiguous)) return true;
	// a withheld subject has no name to compare: only the name-free fallback key
	if (!a.protocol || !b.protocol) return fallbackMatch(a, b);
	if (!named) return false;
	if (!isDate(a.date) || !isDate(b.date)) return (o.unknownDate ?? 'match') === 'match';
	return Math.abs(daysBetween(a.date, b.date)) <= (o.days ?? 3);
};
