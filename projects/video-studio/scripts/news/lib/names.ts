/**
 * Names in a text: known names (allowlist + brief), personal-name patterns (rule R4) and the entities a claim names
 * (rule R1 checks they appear in the cited excerpt). Heuristic and deliberately conservative: an unknown two-word
 * capitalised name is treated as a person until the allowlist says otherwise. Pure.
 */
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {findKnown, type AllowEntry, type AllowIndex, type KnownMatch} from './allowlist.ts';
import {COMMON, isAllCaps, isCapitalized, normalizePunct, stripPossessive, tokenize, type Tok} from './text.ts';

// Common given names that are rarely English words or brands (no May, Will, Grant, Chase, Mark, Rose, Jordan...).
const FIRST_NAMES_LIST = `
aaron abdul abigail adam adrian ahmed aidan alan albert alberto alejandro alex alexander alexandra alexis alfred ali
alice alicia alison allan allison alvin amanda amir amit amy ana anatoly anders andre andrea andreas andrei andres andrew
andy angela angelo anita ann anna anne anthony anton antonio arjun arnold arthur arturo ashley ashok barbara barron barry
beatriz ben benjamin bernard beth betty beverly bilal bjorn blake bob bobby boris brandon brendan brenda brian bruce
bruno bryan caitlin cameron carl carla carlos carmen carol caroline carolyn casey catherine cathie cecilia cesar
changpeng charles charlie charlotte cheryl chris christian christina christine christopher cindy claire claudia clayton
cody colin connor craig cristina curtis cynthia dale damian dan dana daniel daniela danielle danny darius darren dave
david davide dean deborah denis dennis derek diana diane diego dimitri dmitry dominic donald donna doug douglas duncan
dylan edgar eduardo edward elena eli elijah elizabeth ellen elon emily emma enrique eric erica erik ethan eugene evan
evelyn fabian farhan fatima federico felipe felix fernando francesca francesco francis francisco frederick gabriel
gabriela gareth gary gavin geoffrey george gerald gerardo gina giorgio giovanni giuseppe glenn gonzalo gordon graham
gregory greg gustavo hakan hamza hannah hans harold harry hassan hayden heather hector heidi helen henry herbert hideo
hiroshi howard hugo hussein ian igor ilya irene isaac isabel isabella ivan jack jacob jacqueline jake james jamie jane
janet janice jared jason javier jean jeff jeffrey jennifer jenny jeremy jerome jerry jesse jessica jihan jill jim jimmy
joan joao joe joel johan johann john johnny jon jonathan jordi jorge jose joseph josh joshua juan judith julia julian
julie julio justin kai kamal karen karl kate katherine kathleen kathryn kathy katie keith kelly ken kenneth kenji kevin
khalid kirk kristen kristin kyle lance laura lauren lawrence leah leo leon leonard leonardo leslie liam linda lisa
lorenzo louis lucas lucia luis luke maggie manuel marc marcel marco marcus margaret maria marie marina mario marisa marta
martin mary mateo matt matteo matthew maurice maxim maxwell megan melania melissa michael michel michelle miguel mikhail
mike milan miles mohamed mohammad mohammed molly monica morris muhammad nadia nancy naomi natalia natalie nathan neil
nicholas nick nicolas nicole nikhil nikolai nina noah norman oleg oliver olivia omar oscar owen pablo pamela patricia
patrick paul paula pavel pedro peter philip philippe pierre pietro priya rachel rafael rahul raj rajesh ralph ramon randy
raphael raul ravi raymond rebecca reza ricardo richard rick ricky rob robert roberto robin rodrigo roger roman ronald ross
roy russell ryan sabrina sahil sam samantha samir samuel sandra sanjay sara sarah satoshi scott sean sebastian sergei
sergey sergio seth shane shannon sharon shawn sheila simon sofia sophia sophie stanislav stefan stefano stephanie stephen
steve steven stuart susan sven tamara tanya tara ted teresa terry thomas tim timothy timmy tobias todd tom tomas tommy
tony tracy travis trevor tyler valentina valerie vanessa vasily veronica vicente victor vikram vincent vitalik vivek
vladimir walter wayne wei wendy wesley william xavier yannick yasmin yuri yusuf zachary zoe
`;
export const FIRST_NAMES = new Set(FIRST_NAMES_LIST.split(/\s+/).filter(Boolean));

/** A run ending in one of these is an organisation, not a person ("Acme Security Group", "Example Wire"). */
export const ORG_SUFFIXES = new Set(
	`capital finance financial network networks protocol labs lab group exchange bridge wallet chain dao foundation markets
market swap pay bank ventures security securities holdings inc ltd llc corp corporation company co partners research
analytics intelligence technologies technology tech systems fund money coin token bureau department agency office police
service services court commission ministry authority council association institute university times news post journal
wire daily media magazine tracker alliance club union trust dex vault vaults lend lending portal studio studios games
gaming arena bot bots drainer drainers ai finance protocols platform app apps project dapp network digital global
international solutions industries`.split(/\s+/),
);

/** Place words: a capitalised run that starts or ends with one is a place ("North Carolina"), not a person. */
const PLACE_WORDS = new Set(
	`north south east west central new san los las saint st port fort lake mount island islands republic kingdom state
states city county province district bay valley beach harbor harbour coast korea china russia america york francisco
kong arabia emirates africa europe asia japan iran israel india brazil argentina mexico canada australia singapore dubai
dhabi zealand ireland germany france spain italy turkey ukraine poland netherlands switzerland thailand vietnam
philippines indonesia malaysia nigeria kenya taiwan carolina dakota jersey hampshire virginia angeles vegas`.split(/\s+/),
);

/** Words right before a capitalised word that mark it as a person (roles, titles, kinship). */
export const PERSON_CUES = new Set(
	`mr mrs ms miss dr sir dame lord lady prof professor ceo cto coo cfo ciso founder co-founder cofounder chairman
chairwoman chairperson president director developer dev devs engineer employee staffer hacker attacker suspect suspects
scammer fraudster influencer trader whale researcher investigator sleuth analyst journalist reporter programmer insider
victim owner minister secretary attorney prosecutor judge senator sen rep representative governor mayor agent detective
officer spokesperson spokesman spokeswoman executive manager advisor adviser member citizen resident teen teenager man
woman boy girl brother sister father mother son daughter wife husband named dubbed alias aka nicknamed defendant
plaintiff lawyer streamer youtuber podcaster billionaire entrepreneur investor admin administrator moderator user
pseudonymous anonymous commissioner chief inspector sergeant superintendent constable deputy assistant acting
general chair head ambassador congressman congresswoman lawmaker official prosecutors justice magistrate counsel
nurse teacher doctor pastor priest gamer cybercriminal criminal elderly grandson granddaughter grandchild nephew niece uncle
aunt cousin retiree pensioner grandmother grandfather grandma grandpa mom mum dad parent`.split(/\s+/),
);

// "and" is not a connector: it would merge "Example Security Group and North Carolina" into one name
const CONNECTORS = new Set(['of', 'the', 'de', 'da', 'del', 'van', 'von', 'der', 'den', 'bin', 'al', 'la', 'le', 'du', 'dos', 'das', 'di', '&']);
const MONTHS = new Set('january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split(' '));
const DAYS = new Set('monday tuesday wednesday thursday friday saturday sunday'.split(' '));

const APPOSITION =
	/^\s*,\s*(?:the\s+|a\s+|an\s+|its\s+|their\s+|our\s+)?(?:former\s+|ex-|co-|chief\s+|lead\s+|alleged\s+|pseudonymous\s+|anonymous\s+)?(?:founder|co-founder|cofounder|ceo|cto|coo|cfo|developer|dev|engineer|employee|hacker|attacker|suspect|trader|influencer|researcher|investigator|analyst|executive|spokesperson|spokesman|spokeswoman|director|owner|insider|whale|programmer|victim|defendant|lawyer|attorney|partner|manager|head)\b/i;
const AGE_AFTER = /^\s*,\s*(?:aged\s+)?\d{1,2}\s*,/i;
/** "<Name> said/says/told ...": whoever speaks is a person unless allowlisted (an organisation is in the allowlist). */
const SPEECH_AFTER = /^(?:['’]s)?\s+(?:also\s+|later\s+|then\s+|now\s+)?(?:said|says|told|tells|added|adds|wrote|writes|posted|tweeted|explained|explains|noted|notes|warned|warns|claimed|claims|argued|argues|insisted|insists|denied|denies|admitted|admits|stated|states|believes|thinks|recalled|recalls|testified)\b/i;
/** Roles after which the next word is the person's name or handle, even in lower case ("investigator zachxbt"). */
const HANDLE_CUES = new Set(
	`investigator investigators researcher researchers analyst analysts sleuth sleuths influencer influencers youtuber streamer
podcaster journalist reporter founder co-founder cofounder ceo cto coo cfo trader whale`.split(/\s+/),
);
/** Roles whose name follows only as an apposition between commas ("the engineer, teng, opened ..."). */
const APPOSITION_CUES = new Set('engineer developer dev employee staffer recruiter user hacker attacker suspect victim worker contractor admin'.split(' '));
/** Words that commonly follow those roles and are not names. */
export const AFTER_ROLE_OK = new Set(
	`team group community firm firms report reports account accounts laptop laptops machine computer device devices credentials
role interview interviews job jobs offer offers position salary access wallet wallets key keys data tool tools platform
side network who that which whose and or but with at in on of for from to by as was were is are has had have will would
could can may might did does do said says told found traced flagged posted wrote noted linked estimated reported believes
thinks first also later then now group's firm's interface experience error side end base behavior behaviour education
protection safety security support onboarding agreement consent identity address email phone password session flow
journey portal forum crew gang collective campaign kit playbook tactic technique toolkit dashboard desk feed post
thread channel blog note alert profile handle page site say warn note find show argue believe think suspect agree explain
confirm estimate`.split(/\s+/),
);

/**
 * A subject name that reads as a person: a role or person word followed by another word ("Trader Kruw", "Investor
 * Kiro", "Memecoin Whale Kruw"), or a given name followed by another word ("John Smith"), unless that word names an
 * organisation or is a verb or noun ("Whale Finance", "Developer Tools"). Used where a radar subject read from a
 * headline would otherwise be allowlisted (a radar file read directly, the daily's other candidates).
 */
export const looksPersonal = (name: string): boolean => {
	const words = (name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) ?? []).map((w) => w.replace(/['’]s$/, ''));
	for (let i = 0; i + 1 < words.length; i++) {
		const [a, b] = [words[i] ?? '', words[i + 1] ?? ''];
		if (ORG_SUFFIXES.has(b) || AFTER_ROLE_OK.has(b) || PERSON_CUES.has(b) || /^\d/.test(b)) continue;
		if (PERSON_CUES.has(a) || FIRST_NAMES.has(a)) return true;
	}
	return false;
};

export type PersonReason =
	| 'two-word-name'
	| 'handle'
	| 'title-or-role'
	| 'apposition'
	| 'age'
	| 'first-name'
	| 'source-person'
	| 'blocked'
	| 'placeholder'
	| 'unknown-name'
	| 'unknown-name-in-sources'
	| 'unknown-word-headline'
	| 'identifying-detail'
	| 'speaker-name'
	| 'role-handle'
	| 'lowercase-name'
	| 'unknown-word'
	| 'named-cue'
	| 'initial-name'
	| 'mixed-case';

export type PersonHit = {text: string; start: number; end: number; reason: PersonReason; severity: 'error' | 'warning'};
export type EntityRef = {text: string; start: number; end: number; kind: 'known' | 'org' | 'acronym' | 'unknown'; entry?: AllowEntry; sentenceStart: boolean};

export type NameScan = {known: KnownMatch[]; persons: PersonHit[]; entities: EntityRef[]};

export type NameContext = {
	idx: AllowIndex;
	/** Title, label or thumbnail text (often Title Case or ALL CAPS): unknown words there are errors. */
	short?: boolean;
	/** Lower-case tokens of person-like names found in the brief's excerpts (cross-check for a lone surname). */
	sourcePersonTokens?: Set<string>;
	/** Normalised brief text, to tell an unknown organisation named by a source from a name nobody sourced. */
	briefText?: string;
	/** Words seen in lower case in the sources or the storyboard: capitalised only at a sentence start, so not names. */
	lowerWords?: Set<string>;
};

const lw = (t: string) => stripPossessive(t).toLowerCase().replace(/\.$/, '');

const sentenceStarts = (toks: Tok[], src: string): boolean[] =>
	toks.map((t, i) => {
		if (i === 0) return true;
		const gap = src.slice(toks[i - 1].end, t.start);
		return /[.!?:;…"“(\n—]|\s-\s/.test(gap) && !/^\.\d/.test(gap);
	});

const nameLike = (t: string): boolean => {
	const s = stripPossessive(t);
	if (/\d/.test(s) || s.startsWith('$') || s.startsWith('#')) return false;
	if (s.replace(/[^\p{L}]/gu, '').length < 2) return false; // single letters and initials
	if (s.includes('.') && !/^(?:\p{L}\.)+$/u.test(s)) return false; // domains (rekt.news) are not person names
	return isCapitalized(s);
};

/**
 * Scan one text. `short` texts (titles, thumbnails, labels) are often in Title Case or ALL CAPS, so their common words
 * are skipped and any remaining unknown word is an error.
 */
export const scanNames = (text: string, ctx: NameContext): NameScan => {
	const src = normalizePunct(text);
	const toks = tokenize(src);
	const starts = sentenceStarts(toks, src);
	const known = findKnown(toks, ctx.idx, src);
	const persons: PersonHit[] = [];
	const entities: EntityRef[] = [];
	const used = new Array<boolean>(toks.length).fill(false);
	for (const k of known) {
		// a product name that is also a personal name ("Claude", "Codex") next to a person cue is checked as a name
		if (k.entry.ambiguous && personCueAround(toks, k.startTok, src, known)) continue;
		for (let i = k.startTok; i < k.endTok; i++) used[i] = true;
		if (k.entry.category === 'blocked') persons.push({text: k.text, start: k.start, end: k.end, reason: 'blocked', severity: 'error'});
		else entities.push({text: k.text, start: k.start, end: k.end, kind: 'known', entry: k.entry, sentenceStart: starts[k.startTok]});
	}
	for (const m of src.matchAll(/\[\s*named person\s*\]/gi))
		persons.push({text: m[0], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, reason: 'placeholder', severity: 'error'});
	for (const m of src.matchAll(/\b\d{1,2}-year-old\b/gi))
		persons.push({text: m[0], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, reason: 'identifying-detail', severity: 'error'});

	// lower-case names and handles: "investigator zachxbt", "the engineer, richard teng, opened ...", "richard teng"
	for (let k = 0; k + 1 < toks.length; k++) {
		const cue = lw(toks[k].text);
		const next = toks[k + 1];
		const nw = lw(next.text);
		const gap = src.slice(toks[k].end, next.start);
		if (used[k + 1] || isCapitalized(next.text) || COMMON.has(nw) || AFTER_ROLE_OK.has(nw) || /^\d/.test(nw)) continue;
		const cued = (HANDLE_CUES.has(cue) && /^\s*,?\s*$/.test(gap)) || (APPOSITION_CUES.has(cue) && /^\s*,\s*$/.test(gap) && /^\s*,/.test(src.slice(next.end, next.end + 40).replace(/^\s+[\p{Ll}][\p{L}'-]*/u, '')));
		if (cued && !/(?:ed|ing|ly|s)$/.test(nw) && nw.length >= 3) {
			const two = toks[k + 2] && !isCapitalized(toks[k + 2].text) && /^\s+$/.test(src.slice(next.end, toks[k + 2].start)) && !COMMON.has(lw(toks[k + 2].text)) && !AFTER_ROLE_OK.has(lw(toks[k + 2].text)) && !/(?:ed|ing|ly)$/.test(lw(toks[k + 2].text)) ? toks[k + 2] : null;
			const end = two ? two.end : next.end;
			persons.push({text: src.slice(next.start, end), start: next.start, end, reason: 'role-handle', severity: 'error'});
			continue;
		}
		if (FIRST_NAMES.has(nw) && toks[k + 2]) {
			const third = toks[k + 2];
			const tw = lw(third.text);
			if (!isCapitalized(third.text) && /^\s+$/.test(src.slice(next.end, third.start)) && !COMMON.has(tw) && !AFTER_ROLE_OK.has(tw) && !/(?:ed|ing|ly)$/.test(tw) && tw.length >= 2)
				persons.push({text: src.slice(next.start, third.end), start: next.start, end: third.end, reason: 'lowercase-name', severity: 'error'});
		}
	}
	if (toks[0] && !isCapitalized(toks[0].text) && FIRST_NAMES.has(lw(toks[0].text)) && toks[1] && !isCapitalized(toks[1].text) && !COMMON.has(lw(toks[1].text)) && !AFTER_ROLE_OK.has(lw(toks[1].text)))
		persons.push({text: src.slice(toks[0].start, toks[1].end), start: toks[0].start, end: toks[1].end, reason: 'lowercase-name', severity: 'error'});

	const headline = isHeadlineCase(toks, !!ctx.short);
	let i = 0;
	while (i < toks.length) {
		const t = toks[i];
		if (used[i]) {
			i++;
			continue;
		}
		if (t.text.startsWith('@') && t.text.length > 2) {
			persons.push({text: t.text, start: t.start, end: t.end, reason: 'handle', severity: 'error'});
			i++;
			continue;
		}
		if (!nameLike(t.text)) {
			i++;
			continue;
		}
		// a run of capitalised tokens, connectors allowed between them
		let j = i + 1;
		while (j < toks.length && !used[j]) {
			const gap = src.slice(toks[j - 1].end, toks[j].start);
			if (!/^[\s-]*$/.test(gap)) break;
			if (nameLike(toks[j].text)) {
				j++;
				continue;
			}
			if (CONNECTORS.has(toks[j].text.toLowerCase()) && j + 1 < toks.length && !used[j + 1] && nameLike(toks[j + 1].text) && /^\s+$/.test(src.slice(toks[j].end, toks[j + 1].start))) {
				j += 2;
				continue;
			}
			break;
		}
		analyseRun(toks.slice(i, j), i, starts, src, ctx, headline, persons, entities);
		i = j;
	}
	return {known, persons, entities: entities.sort((a, b) => a.start - b.start)};
};

/**
 * A person cue around the one-word known name at token i: a role, title or kinship word in the two words before it
 * ("researcher Claude", "her sister Gemma"), an age or a role apposition after it ("Claude, 34,", "Claude, a
 * developer,"), a speech verb followed by he/she/his/her in the same sentence ("Codex said he wrote ..."), or another
 * capitalised word that is not a known name right next to it ("Ernest Claude", "Claude Dupont").
 */
const personCueAround = (toks: Tok[], i: number, src: string, known: KnownMatch[]): boolean => {
	const t = toks[i];
	const before = src.slice(Math.max(0, t.start - 40), t.start);
	const prevWords = (before.match(/[\p{L}-]+\.?/gu) ?? []).slice(-2).map((x) => x.toLowerCase().replace(/\.$/, ''));
	if (prevWords.some((x) => PERSON_CUES.has(x))) return true;
	const after = src.slice(t.end);
	if (APPOSITION.test(after) || AGE_AFTER.test(after)) return true;
	if (SPEECH_AFTER.test(after) && /^[^.!?]*\b(?:he|she|his|her|him|hers|himself|herself)\b/i.test(after)) return true;
	const isKnownAt = (j: number) => known.some((k) => j >= k.startTok && j < k.endTok);
	const adjacent = (j: number, gap: string) => j >= 0 && j < toks.length && /^\s+$/.test(gap) && nameLike(toks[j].text) && !isKnownAt(j) && !COMMON.has(lw(toks[j].text));
	if (i > 0 && adjacent(i - 1, src.slice(toks[i - 1].end, t.start))) return true;
	if (i + 1 < toks.length && adjacent(i + 1, src.slice(t.end, toks[i + 1].start))) return true;
	return false;
};

/** Title Case or ALL CAPS: at least 80% of the words capitalised (short labels may have 1-2 words). */
const isHeadlineCase = (toks: Tok[], short: boolean): boolean => {
	const words = toks.filter((t) => /\p{L}/u.test(t.text));
	if (!words.length || (!short && words.length < 3)) return false;
	const caps = words.filter((t) => isCapitalized(t.text) || isAllCaps(t.text)).length;
	return caps / words.length >= 0.8;
};

const analyseRun = (
	runIn: Tok[],
	offsetIn: number,
	starts: boolean[],
	src: string,
	ctx: NameContext,
	headline: boolean,
	persons: PersonHit[],
	entities: EntityRef[],
) => {
	let run = runIn;
	let offset = offsetIn;
	// a leading title or role is a cue, not part of the name: "Commissioner Avery Example" -> "Avery Example"
	let lead = 0;
	while (lead < run.length - 1 && PERSON_CUES.has(lw(run[lead].text))) lead++;
	if (lead === run.length - 1 && PERSON_CUES.has(lw(run[lead].text))) return;
	if (lead) {
		run = run.slice(lead);
		offset += lead;
	}
	const words = run.map((t) => lw(t.text));
	const span = (a: number, b: number) => ({text: src.slice(run[a].start, run[b].end), start: run[a].start, end: run[b].end});
	// an organisation: "Acme Security Group", "Example Wire"
	if (run.length >= 2 && ORG_SUFFIXES.has(words[words.length - 1])) {
		entities.push({...span(0, run.length - 1), kind: 'org', sentenceStart: starts[offset]});
		return;
	}
	// split the run at words that are not names: a capitalised common word at a sentence start, or any common word in a
	// headline; months and weekdays always
	const parts: Array<{a: number; b: number}> = [];
	let a = -1;
	for (let k = 0; k < run.length; k++) {
		const w = words[k];
		const drop = MONTHS.has(w) || DAYS.has(w) || (CONNECTORS.has(w) && !isCapitalized(run[k].text)) || (COMMON.has(w) && (starts[offset + k] || headline));
		if (drop) {
			if (a >= 0) parts.push({a, b: k - 1});
			a = -1;
		} else if (a < 0) a = k;
	}
	if (a >= 0) parts.push({a, b: run.length - 1});
	for (const p of parts) {
		// trim connectors at the edges
		let s = p.a;
		let e = p.b;
		while (s <= e && CONNECTORS.has(words[s])) s++;
		while (e >= s && CONNECTORS.has(words[e])) e--;
		if (s > e) continue;
		const sub = words.slice(s, e + 1);
		const hit = span(s, e);
		const atStart = starts[offset + s];
		if (sub.length >= 2) {
			if (ORG_SUFFIXES.has(sub[sub.length - 1])) {
				entities.push({...hit, kind: 'org', sentenceStart: atStart});
				continue;
			}
			if (PLACE_WORDS.has(sub[0]) || PLACE_WORDS.has(sub[sub.length - 1])) {
				entities.push({...hit, kind: 'org', sentenceStart: atStart});
				continue;
			}
			if (sub.every((w, k) => isAllCaps(stripPossessive(run[s + k].text)) && w.length <= 6) && !headline) {
				for (let k = s; k <= e; k++) entities.push({...span(k, k), kind: 'acronym', sentenceStart: starts[offset + k]});
				continue;
			}
			persons.push({...hit, reason: 'two-word-name', severity: 'error'});
			continue;
		}
		// one word
		const w = sub[0];
		const raw = stripPossessive(run[s].text);
		const before = src.slice(Math.max(0, hit.start - 40), hit.start);
		const prevWords = (before.match(/[\p{L}-]+\.?/gu) ?? []).slice(-2).map((x) => x.toLowerCase().replace(/\.$/, ''));
		const after = src.slice(hit.end);
		if (prevWords.some((x) => PERSON_CUES.has(x))) {
			persons.push({...hit, reason: 'title-or-role', severity: 'error'});
			continue;
		}
		if (APPOSITION.test(after)) {
			persons.push({...hit, reason: 'apposition', severity: 'error'});
			continue;
		}
		if (AGE_AFTER.test(after)) {
			persons.push({...hit, reason: 'age', severity: 'error'});
			continue;
		}
		if (FIRST_NAMES.has(w)) {
			persons.push({...hit, reason: 'first-name', severity: 'error'});
			continue;
		}
		if (ctx.sourcePersonTokens?.has(w)) {
			persons.push({...hit, reason: 'source-person', severity: 'error'});
			continue;
		}
		if (isAllCaps(raw) && raw.length <= 6 && !headline) {
			entities.push({...hit, kind: 'acronym', sentenceStart: atStart});
			continue;
		}
		// "China-based", "Lazarus-linked": a known place or organisation with a hyphenated suffix
		const baseWord = raw.replace(/-(?:based|linked|backed|led|owned|tied|affiliated|related|sponsored|funded|run|style|era|born|made)$/i, '').toLowerCase();
		if (baseWord !== raw.toLowerCase() && (ctx.idx.byFirst.get(baseWord) ?? []).some((en) => en.tokens.length === 1 && en.category !== 'blocked')) continue;
		// "<Name> said ...": a speaker that is not an allowlisted organisation is a person, at a sentence start too
		if (SPEECH_AFTER.test(after) && !COMMON.has(w)) {
			entities.push({...hit, kind: 'unknown', sentenceStart: atStart});
			persons.push({...hit, reason: 'speaker-name', severity: 'error'});
			continue;
		}
		if (COMMON.has(w)) continue;
		if ((atStart || headline) && ctx.lowerWords?.has(w)) continue;
		const inBrief = !!ctx.briefText && new RegExp(`(?:^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}])`, 'u').test(ctx.briefText);
		entities.push({...hit, kind: 'unknown', sentenceStart: atStart});
		// fail closed: only allowlisted organisations pass. A word the sources use is still unknown to us (a surname the
		// radar missed, a pseudonym such as an operator's handle); only a sentence-initial word the sources never
		// capitalise stays a warning, because it may just be an ordinary word starting the sentence.
		if (headline) persons.push({...hit, reason: 'unknown-word-headline', severity: 'error'});
		else if (atStart) persons.push({...hit, reason: inBrief ? 'unknown-name-in-sources' : 'unknown-name', severity: inBrief ? 'error' : 'warning'});
		else persons.push({...hit, reason: inBrief ? 'unknown-name-in-sources' : 'unknown-name', severity: 'error'});
	}
};

// A token with a digit, "." or "_" inside it that is still a number, a unit, a version or an acronym (never a handle or
// an ENS name): "3.5", "24h", "2FA", "10x", "31st", "v2", "L2", "ERC-20", "EIP-7702", "CVE-2026-1234", "U.S.", "Web3".
const NOT_A_HANDLE = [
	/^\d[\d.,]*(?:[A-Za-z]{1,3}|%)?$/,
	/^[A-Za-z]{1,2}-?\d+s?$/,
	/^\d{4}-\d{2}-\d{2}(?:T\d{2})?$/,
	// the pipeline's own file and field names ("brief.json", "storyboard.analysis"): a closed list of words
	/^(?:brief|storyboard|research|episode|approval|corrections|channel|allowlist|sources|writer|radar)(?:\.(?:public|json|md|analysis|sources|scenes|incidents|facts))*$/i,
	/^[A-Z]{2,6}(?:-\d+)+$/,
	/^[A-Z]{2,6}\d+$/,
	/^(?:\p{L}\.)+\p{L}?\.?$/u,
	/^[Ww]eb\d$/,
];

/**
 * The stricter reading of a text in public mode (the committed storyboard, check-public; repair round 4, P2): a name is
 * public ONLY as an exact allowlist entry. A capitalised run with an organisation's or a place's shape ("Quorrin Vexley
 * Capital", "Marlowfen Labs", "Vexley Wallet"), which the full scan reads as an organisation, is an unknown name unless
 * the allowlist matched it; and a token with a handle's or an ENS name's shape (a digit, "." or "_" inside a word:
 * "qvexley99", "sablewick.eth", "qv_2") is refused unless the allowlist matched it. Allowlist matches are consumed by
 * the scan (scan.known), so only what is left is checked; okToken admits a closed list more (the caller passes the
 * registered source ids of sources.json). Nothing is added to the full-mode scan.
 */
export const publicOnlyPersons = (text: string, scan: NameScan, okToken: (raw: string) => boolean = () => false): PersonHit[] => {
	const out: PersonHit[] = [];
	for (const e of scan.entities)
		if (e.kind === 'org') out.push({text: e.text, start: e.start, end: e.end, reason: 'unknown-name', severity: 'error'});
	const inKnown = (start: number, end: number) => scan.known.some((k) => start >= k.start && end <= k.end);
	// D8: an allowlist match spelled exactly as the entry (findKnown itself ignores case), from the reviewed file only
	const exactKnown = (start: number, end: number) =>
		scan.known.some((k) => start >= k.start && end <= k.end && REVIEWED_CATEGORIES.has(k.entry.category) && stripPossessive(k.text).replace(/\s+/g, ' ') === k.entry.name);
	const reported = (start: number, end: number) => scan.persons.some((p) => p.severity === 'error' && start >= p.start && end <= p.end);
	const src = normalizePunct(text);
	const toks = tokenize(src);
	// "<initial>. <Name>" is read once, on whole fields (rules.ts), where a sentence split cannot cut it apart
	for (let k = 0; k < toks.length; k++) {
		const t = toks[k];
		let raw = stripPossessive(t.text).replace(/\.$/, '');
		if (raw.startsWith('@')) continue; // a handle is refused by the scan already
		// a hashtag or a $-tag is read without its sign, by the same default-deny checks as any word (verify8): only a
		// number ("#1", "$5"), a number with a unit ("$2.5m") or a tag the allowlist matches ("$<ticker>") passes
		const sign = /^[$#]/.test(raw) ? 1 : 0;
		raw = raw.slice(sign);
		if (!/\p{L}/u.test(raw)) continue;
		// D8: a token with an inner capital (a lower-case letter right before an upper-case one, or before a hyphen or an
		// apostrophe and then an upper-case one: "SilverFox", "Silver-Fox", "crypto-King"; with or without its # or $
		// sign) is never split into parts: it passes only spelled exactly as a reviewed allowlist entry (case-sensitive;
		// with a sign it never is, as the match then carries the sign) or as a term of scripts/news/mixed-case.json
		if (INNER_CAPITAL.test(raw)) {
			if (!exactKnown(t.start, t.end) && !mixedCaseTerms().has(raw)) out.push({text: t.text, start: t.start, end: t.end, reason: 'mixed-case', severity: 'error'});
			continue;
		}
		if (okToken(raw) || inKnown(t.start + sign, t.end)) continue;
		if (/[\d._]/u.test(raw)) {
			if (!NOT_A_HANDLE.some((re) => re.test(raw))) out.push({text: t.text, start: t.start, end: t.end, reason: 'handle', severity: 'error'});
			continue;
		}
		// a word right after a naming cue ("known as", "named", "called", "alias", "username" ...) is a name or a handle
		// unless it is a grammar word or a word the roles take ("a user named quorrin", "known as sablewick")
		const before = src.slice(Math.max(0, t.start - 24), t.start);
		if (NAMING_CUE.test(before) && !COMMON.has(lw(raw)) && !AFTER_ROLE_OK.has(lw(raw))) {
			out.push({text: t.text, start: t.start, end: t.end, reason: 'named-cue', severity: 'error'});
			continue;
		}
		if (reported(t.start, t.end)) continue;
		// default-deny (P1): a word of any case, sentence-first ones included, passes only as an allowlist match, a
		// registered outlet, a number, unit or version (NOT_A_HANDLE) or a word of the closed vocabulary (words.txt)
		// a capitalised word mid-sentence that the allowlist did not match is refused by the scan already
		// (unknown-name); here every part of every word (hyphen and apostrophe parts; a camelCase token never reaches this point, D8) must be a word
		const bare = raw.replace(/(?:n['’]t|['’](?:ve|re|ll|d|m))$/i, '');
		// a capital letter and an apostrophe before a word ("O'<word>", "D'<word>") is a surname's prefix, not a word:
		// the one-letter part is never skipped there (the allowlist, matched above, is the only way such a token passes)
		if (/^\p{Lu}['’]\p{L}/u.test(bare)) {
			out.push({text: t.text, start: t.start, end: t.end, reason: 'unknown-word', severity: 'error'});
			continue;
		}
		for (const part of bare.split(/[-'’]/u)) {
			if (!/\p{L}/u.test(part) || part.length < 2) continue;
			const w = part.toLowerCase();
			if (COMMON.has(w) || MONTHS.has(w) || inVocabulary(w)) continue;
			out.push({text: t.text, start: t.start, end: t.end, reason: 'unknown-word', severity: 'error'});
			break;
		}
	}
	return out;
};

/**
 * "<initial>. <Name>" ("Q. Vexley", "Q. Baker"): an initial and a name, whatever the name (repair round 5). Run on a
 * whole field too (rules.ts): the narration's sentence split would cut "Q." and "Baker" apart.
 */
export const initialNames = (text: string, scan: NameScan): PersonHit[] => {
	const out: PersonHit[] = [];
	const src = normalizePunct(text);
	const inKnown = (start: number, end: number) => scan.known.some((k) => start >= k.start && end <= k.end);
	for (const m of src.matchAll(/(?<![\p{L}\p{N}.])(\p{Lu})\.\s*(\p{Lu}[\p{L}'’-]*)/gu)) {
		const word = lw(m[2]);
		const at = (m.index ?? 0) + m[0].length - m[2].length;
		if (COMMON.has(word) || inKnown(at, at + m[2].length)) continue;
		out.push({text: m[0], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, reason: 'initial-name', severity: 'error'});
	}
	return out;
};

/**
 * D8: the allowlist categories an exact mixed-case match may come from (the reviewed scripts/news/allowlist.json):
 * never "blocked" (an individual's handle) and never a name the brief adds for the day (incident, source, entity).
 */
const REVIEWED_CATEGORIES: ReadonlySet<string> = new Set(['show', 'publisher', 'securityFirm', 'organisation', 'protocol', 'chain', 'agency', 'place', 'term', 'group', 'official']);

/**
 * D8: the short reviewed list of mixed-case terms that are not names (scripts/news/mixed-case.json, a gate input that
 * only the owner edits). A token with an inner capital passes only as one of these, exactly, or as an exact allowlist
 * entry. Unreadable: no term passes (fail closed).
 */
export const MIXED_CASE_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'mixed-case.json');
let MIXED: Set<string> | null = null;
/** D8: an inner capital (after a lower-case letter, directly or across one hyphen or apostrophe). */
export const INNER_CAPITAL = /\p{Ll}[-'’]?\p{Lu}/u;
export const mixedCaseTerms = (): ReadonlySet<string> => {
	if (MIXED) return MIXED;
	try {
		const d = JSON.parse(readFileSync(MIXED_CASE_FILE, 'utf8')) as {terms?: unknown};
		MIXED = new Set(Array.isArray(d.terms) ? d.terms.filter((x): x is string => typeof x === 'string') : []);
	} catch {
		MIXED = new Set();
	}
	return MIXED;
};

/** The words before a token that make it a name or a handle (repair round 5). */
const NAMING_CUE = /\b(?:known\s+as|named|called|calls\s+(?:himself|herself|themselves)|alias|aka|a\.k\.a\.?|username|user\s*name|handle|nicknamed|nickname|dubbed|pseudonym|goes\s+by|went\s+by)\s+["“'‘]?$/i;

/**
 * The public-mode vocabulary (decision D4): scripts/news/words.txt is NOT committed. It is generated by build-words.py
 * from the pinned misaki package in .venv-voice, and the committed scripts/news/words.sha256 pins its exact bytes. The
 * loader builds it once when it is missing (fixed argv, no shell), verifies the hash, and otherwise FAILS CLOSED: the
 * public gate refuses to run with a one-line message that names the command.
 */
export type VocabularyFiles = {words: string; pin: string; python: string; builder: string; cwd: string};
const NEWS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_DIR = join(NEWS_DIR, '..', '..');
export const DEFAULT_VOCABULARY_FILES: VocabularyFiles = {words: join(NEWS_DIR, 'words.txt'), pin: join(NEWS_DIR, 'words.sha256'), python: join(STUDIO_DIR, '.venv-voice', 'bin', 'python'), builder: join(NEWS_DIR, 'build-words.py'), cwd: STUDIO_DIR};
export const VOCABULARY_FIX = 'run .venv-voice/bin/python scripts/news/build-words.py (after scripts/voice/setup.sh, which installs misaki from scripts/voice/requirements.txt) from projects/video-studio';

/** Load and verify the word list; build it once when it is missing. Never throws. */
export const loadVocabularyWords = (f: VocabularyFiles): {ok: true; words: string[]; refused: string[]} | {ok: false; message: string} => {
	const fail = (why: string) => ({ok: false as const, message: `public vocabulary unavailable: ${why}; the public gate fails closed: ${VOCABULARY_FIX}.`});
	let pin: string;
	try {
		pin = (/^[0-9a-f]{64}\b/.exec(readFileSync(f.pin, 'utf8').trim()) ?? [''])[0];
	} catch {
		return fail('scripts/news/words.sha256 (the committed pin) cannot be read');
	}
	if (!pin) return fail('scripts/news/words.sha256 holds no sha256');
	if (!existsSync(f.words) && existsSync(f.python)) spawnSync(f.python, [f.builder, '--out', f.words], {cwd: f.cwd, stdio: 'ignore', shell: false, timeout: 120_000});
	let bytes: Buffer;
	try {
		bytes = readFileSync(f.words);
	} catch {
		return fail('scripts/news/words.txt is missing and could not be built');
	}
	if (createHash('sha256').update(bytes).digest('hex') !== pin) return fail('scripts/news/words.txt does not match the pin in scripts/news/words.sha256');
	const lines = bytes.toString('utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
	return {ok: true, words: lines.filter((l) => !l.startsWith('!')), refused: lines.filter((l) => l.startsWith('!')).map((l) => l.slice(1))};
};

let VOCAB_FILES: VocabularyFiles = DEFAULT_VOCABULARY_FILES;
let VOCAB: {ok: true; set: Set<string>; refused: Set<string>} | {ok: false; message: string} | null = null;
/** Tests only: read the vocabulary from other files (null: the real ones). Resets the cache. */
export const useVocabularyFiles = (f: VocabularyFiles | null): void => {
	VOCAB_FILES = f ?? DEFAULT_VOCABULARY_FILES;
	VOCAB = null;
};
const loadVocabulary = () => {
	if (VOCAB) return VOCAB;
	const r = loadVocabularyWords(VOCAB_FILES);
	VOCAB = r.ok ? {ok: true, set: new Set([...r.words, ...COMMON, ...AFTER_ROLE_OK, ...ORG_SUFFIXES, ...PERSON_CUES, ...MONTHS, ...DAYS]), refused: new Set(r.refused)} : r;
	// no name is in the set: build-words.py leaves FIRST_NAMES and NAME_ONLY out of words.txt (the pin holds it to that),
	// the gate's own word lists hold none, and inVocabulary refuses both lists before any stemming (D3a)
	return VOCAB;
};
/** Why the public vocabulary cannot be used (the gate then fails closed), or null. */
export const vocabularyProblem = (): string | null => {
	const v = loadVocabulary();
	return v.ok ? null : v.message;
};
/** The public-mode vocabulary (words.txt) plus the gate's own word lists, and the refused NAME_ONLY entries. Throws when unavailable. */
const vocabulary = (): {set: Set<string>; refused: Set<string>} => {
	const v = loadVocabulary();
	if (!v.ok) throw new Error(v.message);
	return v;
};

/** A lower-case word of the vocabulary, or an inflection of one ("drained", "wallets", "recruiters", "copied"). */
export const inVocabulary = (w: string): boolean => {
	const {set: v, refused} = vocabulary();
	// D3(a): a given name (and a NAME_ONLY entry of build-words.py) is never a word of the vocabulary, also not through
	// the stemmer ("<word>es", "<word>r")
	const isName = (x: string) => FIRST_NAMES.has(x) || refused.has(x);
	if (isName(w)) return false;
	// ... nor is its plural ("the carters", "logans": verify7), even when the plural is a word of its own
	if (w.endsWith('s') && isName(w.slice(0, -1))) return false;
	if (/(?:s|x|z|ch|sh)es$/.test(w) && isName(w.slice(0, -2))) return false; // "-es" only after a sibilant: "times" is not "tim" + "es"
	if (v.has(w)) return true;
	const stems: string[] = [];
	const add = (x: string) => x.length >= 2 && stems.push(x);
	for (const [suffix, repl] of [['ies', 'y'], ['ied', 'y'], ['ier', 'y'], ['iest', 'y'], ['ily', 'y'], ['es', ''], ['s', ''], ['ed', ''], ['ed', 'e'], ['d', ''], ['ing', ''], ['ing', 'e'], ['er', ''], ['er', 'e'], ['ers', ''], ['ers', 'e'], ['est', ''], ['ly', ''], ['ness', ''], ['ment', ''], ['ments', '']] as const)
		if (w.endsWith(suffix)) {
			const base = w.slice(0, -suffix.length);
			add(base + repl);
			// a doubled final consonant: "stopped", "dropping"
			if (repl === '' && /([b-df-hj-np-tv-z])\1$/.test(base)) add(base.slice(0, -1));
		}
	return stems.some((x) => v.has(x));
};

const PERSON_TOKEN_REASONS: ReadonlySet<PersonReason> = new Set<PersonReason>(['two-word-name', 'title-or-role', 'apposition', 'age', 'speaker-name']);
/** The cues that mark a person beyond doubt (a role, an apposition, an age, a speech verb): never a Title Case pair alone. */
export const STRONG_PERSON_REASONS: ReadonlySet<PersonReason> = new Set<PersonReason>(['title-or-role', 'apposition', 'age', 'speaker-name']);
/** Lower-case tokens of person-like names in a text (two-word names and role-cued names), for the surname cross-check. */
export const personTokensIn = (text: string, idx: AllowIndex, reasons: ReadonlySet<PersonReason> = PERSON_TOKEN_REASONS): Set<string> => {
	const out = new Set<string>();
	const scan = scanNames(text, {idx});
	for (const p of scan.persons)
		if (reasons.has(p.reason))
			for (const t of tokenize(p.text)) {
				const w = lw(t.text);
				if (!CONNECTORS.has(w) && !COMMON.has(w) && !PERSON_CUES.has(w) && w.length > 1) out.add(w);
			}
	return out;
};

export const personMessage = (p: PersonHit): string => {
	switch (p.reason) {
		case 'two-word-name':
			return `"${p.text}" looks like a personal name`;
		case 'handle':
			return `"${p.text}" is a social handle (a personal identifier)`;
		case 'title-or-role':
			return `"${p.text}" follows a title or role word, so it reads as a person's name`;
		case 'apposition':
			return `"${p.text}" is described by a role ("…, the founder"), so it reads as a person's name`;
		case 'age':
			return `"${p.text}" is given with an age, so it reads as a person's name`;
		case 'first-name':
			return `"${p.text}" is a common given name`;
		case 'source-person':
			return `"${p.text}" is part of a personal name that appears in the sources`;
		case 'blocked':
			return `"${p.text}" is an individual's handle or nickname (allowlist "blocked")`;
		case 'placeholder':
			return `"${p.text}" is the radar's redaction placeholder; it would be read aloud`;
		case 'identifying-detail':
			return `"${p.text}" is an identifying detail about an individual`;
		case 'unknown-word-headline':
			return `"${p.text}" in a title, label or thumbnail is not a known organisation, protocol, place or term`;
		case 'unknown-name-in-sources':
			return `"${p.text}" is not on the allowlist (it does appear in the sources)`;
		case 'unknown-name':
			return `"${p.text}" is not a known organisation, protocol, place or term, and no source names it`;
		case 'speaker-name':
			return `"${p.text}" is quoted as speaking ("said", "says", "told") and is not an allowlisted organisation, so it reads as a person`;
		case 'role-handle':
			return `"${p.text}" follows a role ("investigator", "engineer"), so it reads as a person's name or handle (lower case included)`;
		case 'lowercase-name':
			return `"${p.text}" reads as a personal name written in lower case`;
		case 'unknown-word':
			return `"${p.text}" is not an allowlisted name and not a word of the public vocabulary (scripts/news/words.txt; a capitalised word must be a COMMON word), so it may be a name or a handle`;
		case 'named-cue':
			return `"${p.text}" follows a naming cue ("named", "known as", "alias", "username" ...), so it reads as a person's name or handle`;
		case 'initial-name':
			return `"${p.text}" is an initial and a name`;
		case 'mixed-case':
			return `"${p.text}" has a capital letter inside the word (the shape of a handle or a nickname: "SilverFox", "#CryptoKid"), and it is not spelled exactly as a reviewed allowlist entry or a term of scripts/news/mixed-case.json`;
	}
};

/** The fix hint for a name that is not on the reviewed allowlist (decision D2), in every mode: never "add it". */
export const NOT_ON_ALLOWLIST = 'A name that is not on the reviewed allowlist is never published: only the owner adds names to scripts/news/allowlist.json, in a reviewed edit. Until then, name the incident by its type ("the protocol", "this incident").';

export const personFix = (p: PersonHit): string => {
	switch (p.reason) {
		case 'placeholder':
			return 'Describe the role instead ("the exchange\'s CEO", "a developer") or drop the mention.';
		case 'identifying-detail':
			return 'Drop ages and other personal details; describe roles only.';
		case 'blocked':
		case 'handle':
			return 'Do not name individuals or their handles. Describe the role ("an on-chain investigator") and attribute to an organisation.';
		case 'unknown-name-in-sources':
		case 'unknown-name':
		case 'unknown-word':
		case 'unknown-word-headline':
		case 'speaker-name':
		case 'mixed-case':
			return `${NOT_ON_ALLOWLIST} If it is a person, remove it and describe the role.`;
		default:
			return 'Replace the name with the role ("the exchange\'s CEO", "a developer"). An official is named only when already on the reviewed allowlist ("officials"); only the owner adds names to scripts/news/allowlist.json, in a reviewed edit.';
	}
};
