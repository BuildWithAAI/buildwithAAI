/**
 * Contracts of the daily orchestrator (channel 2, zoora-security), v1, 2026-11-24.
 *
 *   radar file (scripts/radar, read only)  ->  brief.json + WRITER.md (prepare)
 *   storyboard.json (the writer)           ->  gates, voice, render, thumbnails, publish kit, approval packet (build)
 *   the owner's APPROVE reply              ->  approval.json, announcer and Threat Brief drafts (approve)
 *
 * brief.json is also read by the news claim gate (scripts/news/lib/brief.ts, normalizeBrief): the fields it reads
 * (status, incidents, sources, facts, entities) follow its curated-brief shape. Everything else is extra and ignored
 * there.
 */

// ---------------------------------------------------------------------------------------------------------------
// The radar's daily file (schema "zoora-security/radar@1"): only the fields used here.

export type Tier = 'A' | 'B' | 'C';

/**
 * The radar's lanes: crypto security, AI security, both, or "general" (the crypto-news lane, owner 2026-11-28: regulation,
 * enforcement and court actions, launches, company events). Older radar files have none (crypto).
 */
export type Lane = 'crypto' | 'ai' | 'both' | 'general';

/** The categories of the crypto-news lane (scripts/radar/radarlib/general.py). */
export const GENERAL_CATEGORIES = ['regulation', 'enforcement', 'launch', 'company'] as const;
export const isGeneralStory = (x: {lane?: string | null}): boolean => x.lane === 'general';

/** The radar's AI-security incident types (scripts/radar/radarlib/classify.py AI_TYPES). */
export const AI_TYPES = ['prompt-injection', 'ai-agent-exploit', 'malicious-ai-tool', 'model-supply-chain', 'ai-data-exposure', 'ai-assisted-attack', 'deepfake-fraud', 'ai-phishing', 'ai-washing'] as const;

/** An AI-security story: an AI type in the ai or both lane (a crypto mechanism keeps the crypto rules). */
export const isAiStory = (x: {type?: string; lane?: string}): boolean => (AI_TYPES as readonly string[]).includes(x.type ?? '') && x.lane !== 'crypto';

export type RadarSource = {
	id: string; // the radar FEED id: two articles from one feed share it
	url: string;
	title: string;
	excerpt?: string | null;
	publishedUtc?: string | null;
	tier: Tier;
	publisher?: string;
	kind?: string; // structured | postmortem | blog | news
	eventDate?: string | null;
	hedge?: string; // the hedge word the radar found in this source ("suspected", "potential"...)
	redacted?: {names?: number; code?: number};
	referenceUrl?: string | null;
	referenceNote?: string;
	/** An incident database (DefiLlama, SlowMist): it seeds, dates and sizes an incident but never confirms it alone. */
	tracker?: boolean;
	/** A tracker entry whose only reference is a post on X: nobody here could read it. */
	unverified?: boolean;
	/** What this source says about the mechanism, and the sentence that says it (280 characters or fewer). */
	mechanismStatus?: 'stated' | 'suspected' | 'unknown';
	qualifier?: string | null;
	/** A source from an earlier radar run that has rotated out of its feed (still counts, never a retraction). */
	carried?: boolean;
	/** The lane this item is in (crypto, ai or both). */
	lane?: Lane;
	/** Another outlet's report listed by an incident database (the AI Incident Database): discovery only. */
	listedReport?: boolean;
	/** The database's own page for the listed report (never fetched). */
	trackerUrl?: string;
	/** The article's link spells a person's name: the radar kept only the outlet's address (url) and this key. */
	urlWithheld?: string;
	urlRef?: string;
	/** A single researcher's blog: one outlet's vote, never a confirmation on its own. */
	confirmsAlone?: boolean;
	/** The organisation whose own statement this outlet relays (radar status rule), or null. */
	statement?: string | null;
	/** Who the outlet relays (used only to tell outlets apart): two outlets with one origin are one vote. */
	origin?: string | null;
	/** A newsletter round-up of several stories: never counts for a status. */
	roundup?: boolean;
	/** The crypto-news lane: an item from a markets section, let in as a business event (radar general.py). */
	priceSection?: boolean;
	// ---- the crypto-news lane (radar general block) ----
	/** Does this source vote for the story's status (tier A/B, not a rumour, not hedged)? */
	votes?: boolean;
	/** "<Publisher> article, <date>": how the source is listed in storyboard.sources and the description. */
	citeAs?: string;
	/** The outlet's wording was withheld (a possible personal name): title is generated, excerpt empty. */
	textWithheld?: string;
	category?: string;
	stage?: string;
	outcome?: string;
	rumour?: boolean;
	credits?: unknown;
	onRecord?: boolean;
	priceWording?: boolean;
	promoWording?: boolean;
	/** A primary host's kind once the owner approves one (regulator, court, law-enforcement, project). */
	briefKind?: string;
	/**
	 * The name-free ref of the item (spec "public copy" 2.3): "<source id>@<published UTC>" for an article,
	 * "<source id>@<record date>$<whole USD|na>" for a database record. What every comparison across days uses.
	 */
	ref?: string;
	/** Why the source voted (or not) for the status (the radar's vote code, spec 4.2). */
	vote?: string;
	/** Read from a PUBLIC radar file: no title, excerpt or link were stored (url is ''). */
	textMissing?: boolean;
};

/** A money figure of a crypto-news story: a fine, a raise, a settlement ... never a loss. */
export type GeneralFigure = {amount: number; currency?: string; role: string; qualifier?: string | null; bound?: string | null; by: string; url?: string; urlRef?: string; quote: string; field?: string; tier?: string};

/** What the radar's general block says about a story, beyond the incident fields (radar.ts storyAsIncident). */
export type GeneralInfo = {
	category: string;
	categoryLabel: string;
	stage: string;
	stageLabel: string;
	stageClass: 'provisional' | 'final';
	stageNote: string | null;
	outcome: string | null;
	actors: string[];
	figures: GeneralFigure[];
	reach: {value: number; reason: string} | null;
	headline: {text: string; publisher?: string; generated?: boolean} | null;
	relatedIncidentIds: string[];
	relatedIds: string[];
	docRef: string | null;
	timingStated: boolean;
	followUp: boolean;
	firstRadarDate: string | null;
	stageHistory: Array<{stage: string; radarDate: string}>;
	/**
	 * The stage each outlet gives the act (the radar's stageBySource), outlet and stage only: the radar's quotes are
	 * left out, since a quote can come from an outlet whose wording was withheld.
	 */
	stageBySource: Array<{publisher: string; stage: string; stageLabel: string}>;
	/**
	 * The outlets give different stages (the radar's "sources disagree on the stage"). The story is then told at no
	 * single stage: stageLabel says so, stageClass is provisional, and it is never picked automatically.
	 */
	stageDisputed: boolean;
};

/** A held story (a person as the subject or target, tier C only, a rumour): category, stage, outlet and reason only. */
export type GeneralHeld = {id: string; category: string; stage: string; reason: string; publishers: string[]; dateUtc: string};
export type GeneralCorrection = {storyId: string; previousRadarDate: string; changes: string[]; correctionCandidate: boolean};
export type GeneralBlock = {schema: string; stories: RadarIncident[]; held: GeneralHeld[]; corrections: GeneralCorrection[]; counts: Record<string, unknown>};

export type RadarFact = {text: string; sourceId: string; url: string; quote: string; field: string};

export type RadarLoss = {amountUsd: number; by: string; url: string; quote: string; field: string; tier: string; ref?: string; textMissing?: boolean};

export type RadarIncident = {
	id: string;
	title: string;
	protocol: string;
	/**
	 * The radar knows the subject (an AI product or company, an allowlisted organisation, a database record), rather
	 * than reading it from a headline's shape. Only the AI and both lanes act on false (radar.ts subjectKnown): crypto
	 * names always count as known, as they did before the radar exported this field.
	 */
	subjectKnown?: boolean;
	/**
	 * The radar's warning that the subject, read from a headline, may be a person's name ("Kruw", whose wallet was
	 * drained): never allowlisted, in any lane, and the daily names the incident by its type (radar.ts subjectKnown).
	 */
	personRisk?: boolean;
	/** The radar left this row out of its public copy because it is about a person (repair round 3): never a video. */
	publicOmit?: 'personRisk' | 'personRecord' | 'personHeld';
	/**
	 * D5 (repair round 7): the radar's note, in its local full file only, that this withheld row may be the same incident
	 * as an earlier one (its only shared refs are ambiguous; lane, type and date agree with exactly one earlier row). For
	 * a person to check: it never matches, carries or corrects anything (corrections.ts possiblyCovered).
	 */
	possiblySameAs?: string;
	/**
	 * The radar VETTED the subject (spec "public copy" section 3): an allowlisted organisation, protocol, security firm or
	 * chain, or a checked incident-database record. Only a vetted subject is ever named (radar.ts subjectKnown), and then
	 * by subjectCanonical, its canonical spelling.
	 */
	subjectVetted?: boolean;
	subjectCanonical?: string | null;
	/** How the subject vetted (D6): "structuredRecord", a structured organisation record of a closed tracker list (the only basis). */
	subjectBasis?: 'structuredRecord' | null;
	/** Read from a PUBLIC radar file: titles, excerpts, facts and links are not there. */
	textMissing?: boolean;
	/** crypto, ai or both (older radar files: crypto). */
	lane?: Lane;
	chains: string[];
	type: string;
	dateUtc: string;
	reportedLosses: RadarLoss[];
	status: 'confirmed' | 'developing';
	statusReason?: string;
	sources: RadarSource[];
	postMortemUrl?: string | null;
	evergreenTopic: string | null;
	notes?: string[];
	typeReason?: string;
	mechanismKnown?: boolean;
	/** stated: a source states the mechanism; suspected: only hedged; unknown: no source states it. */
	mechanismStatus?: 'stated' | 'suspected' | 'unknown';
	/** The source and sentence behind a suspected or unknown mechanism. */
	mechanismNote?: {sourceId: string; url: string; publisher?: string; status?: string; text?: string | null};
	/** A user-side incident (a trader's or user's key, device or API key), not the platform's own systems. */
	userSide?: boolean;
	/** Why the incident date is missing or bounded ("incident date not stated"). */
	dateNote?: string;
	firstSeenUtc?: string;
	facts: RadarFact[];
	score: {total: number; factors?: Record<string, {value: number; weight: number; points: number; reason: string}>};
	shortReady: {ready: boolean; missing: string[]};
	/** Set for a story of the crypto-news lane (lane "general"); such a story is never in top or alsoSeen. */
	general?: GeneralInfo;
};

export type RadarFile = {
	schema: string;
	runDate: string;
	generatedUtc: string;
	mode: string;
	userAgent?: string;
	top: RadarIncident[];
	alsoSeen: RadarIncident[];
	// repair round 5: the radar lists an unclustered item by outlet, date and reason only (no title, excerpt or link)
	unclustered?: Array<{sourceId: string; tier: string; title?: string; url?: string; urlRef?: string; publishedUtc?: string | null; excerpt?: string; reason?: string; wordsWithheld?: boolean}>;
	corrections?: RadarCorrection[];
	sources?: Array<{id: string; name?: string; tier?: string; status?: string; httpStatus?: number | null; fetchedUtc?: string | null; items?: number; warnings?: string[]}>;
	counts?: Record<string, number>;
	/** The crypto-news lane's block; absent in files written before the lane existed ("the lane did not run that day"). */
	general?: GeneralBlock;
	/** Mapped from a PUBLIC radar copy (radar.ts publicToRadarFile): no source text, only structured fields. */
	public?: boolean;
};

/** The radar's correction candidate: what changed for an incident since an earlier radar run. */
export type RadarCorrection = {incidentId: string; protocol: string; previousRadarDate: string; changes: string[]};

// ---------------------------------------------------------------------------------------------------------------
// brief.json (content/zoora-security/<date>-<slug>/brief.json)

/** The news gate's source kinds (scripts/news/lib/types.ts SourceKind). */
export type SourceKind = 'news' | 'security-firm' | 'post-mortem' | 'project' | 'tracker' | 'law-enforcement' | 'regulator' | 'court' | 'on-chain' | 'other';

export type BriefSource = {
	id: string; // unique in the brief: the feed id, then <feed>-2, <feed>-3 for more articles from one feed
	feed: string; // the radar feed id, or "defillama-30d" for the tracker rows of the 30-day comparison
	url: string;
	title: string;
	publisher: string;
	kind: SourceKind;
	tier: Tier;
	publishedAt?: string | null;
	eventDate?: string | null;
	/** One stored excerpt (280 characters or fewer), or several (tracker rows). Feed text: untrusted, escape it. */
	excerpt?: string;
	excerpts?: string[];
	hedge?: string;
	redactedNames?: number;
	note?: string;
	/** An incident database: seeds and sizes an incident, never confirms it alone. */
	tracker?: boolean;
	/** A tracker entry whose only reference is an X post nobody here could read. */
	unverified?: boolean;
	/** Another outlet's report listed by an incident database: discovery only (read the original, never the listing). */
	listedReport?: boolean;
	/** The radar's lane of the item, its withheld form for storyboard.sources, and (weekly briefs) its incident. */
	lane?: string;
	/**
	 * How the source is listed in storyboard.sources and the description (spec 6.3): "<publisher> article, <date>",
	 * "<publisher> record, <date>" or "<publisher> report, <date>" ("undated" when there is none). Never the headline.
	 */
	citeAs?: string;
	/** The source's registered public address (sources.json publicUrl, else its own home page): never the article's link. */
	urlPublic?: string;
	/** The name-free ref of the article or record (radar.ts sourceKey), for matching across days. */
	ref?: string;
	incidentId?: string;
	votes?: boolean;
};

export type FactKind = 'radar-fact' | 'excerpt' | 'tracker-row';

export type BriefFact = {
	id: string; // f1.. radar facts · e1.. stored excerpts · t1.. tracker rows
	text: string;
	sourceIds: string[];
	excerpts: Array<{sourceId: string; text: string}>;
	incidentId: string;
	quote?: string; // the part of the excerpt that carries the fact (always a substring of it)
	kind: FactKind;
};

/** nameKnown false: an AI or both-lane name the radar read from a headline's shape (subjectKnown false); the news gate never allowlists it. */
export type BriefIncident = {
	id: string;
	name: string;
	status: 'confirmed' | 'developing';
	date: string;
	role: 'primary' | 'comparison';
	nameKnown?: boolean;
	aliases?: string[];
	/** The crypto-news lane (read by the news gate's lane rules): category, stage, outcome, the acting side's names. */
	lane?: string;
	category?: string;
	stage?: string;
	stageLabel?: string;
	stageClass?: string;
	outcome?: string;
	actors?: string[];
	ownClaim?: boolean;
	relatedIds?: string[];
	/** Weekly briefs: the rundown slot ("lead", "story-2", "scam"). */
	slot?: string;
};

/** A figure of a crypto-news story as the brief carries it (the news gate checks role, qualifier and bound). */
export type BriefFigure = {incidentId: string; sourceId: string; publisher: string; role: string; amount: number; currency: string; qualifier?: string; bound?: string; quote: string; tier: string};

export type OpportunityKind = 'comparison' | 'pattern' | 'fund-flow' | 'stat';

/** An analysis the writer can present (rule R7: every daily video adds real analysis). */
export type Opportunity = {
	id: string;
	kind: OpportunityKind;
	basis: 'own-data' | 'source';
	/** strong: real analysis on its own. supporting: may sit next to a strong one, never alone. */
	strength: 'strong' | 'supporting';
	/**
	 * The same comparison every day (the DefiLlama 30-day list, the figures side by side). A daily Short needs at
	 * least one strong analysis that is NOT a template: a pattern from our radar history, a fund flow, or a
	 * disagreement between sources that a source explains. Older briefs without the field count as templates.
	 */
	template?: boolean;
	available: boolean;
	title: string;
	/** A proposed storyboard.analysis[].detail. The writer may reword it but keeps its numbers and meaning. */
	detail: string | null;
	method: string | null;
	sourceIds: string[];
	factIds: string[];
	numbers?: Record<string, number | string>;
	why: string;
	instructions?: string[];
};

export type MustNotSay = {rule: string; text: string};

export type CandidateSummary = {
	rank: number; // 1 = the radar's best score
	incidentId: string;
	dateSlug: string;
	title: string;
	protocol: string;
	status: 'confirmed' | 'developing';
	type: string;
	evergreenTopic: string | null;
	score: number;
	shortReady: boolean;
	missing: string[];
	eligible: boolean;
	reasons: string[];
	strongAnalysis: string[];
	chains: string[];
	lane?: Lane;
	category?: string;
	stage?: string;
};

export type Selection = {
	policy: string[];
	primary: CandidateSummary | null;
	alternates: CandidateSummary[];
	considered: CandidateSummary[];
	decision: 'video' | 'no-video';
	decisionReason: string;
	picked?: string; // --pick <incident id>
};

export const DAILY_BRIEF_SCHEMA = 'zoora-security/daily-brief@2';
/** Brief schemas a reader accepts: @1 (before the public copy: no citeAs/urlPublic) and @2. */
export const DAILY_BRIEF_SCHEMAS = ['zoora-security/daily-brief@1', DAILY_BRIEF_SCHEMA] as const;

export type DailyBrief = {
	version: 1;
	schema: (typeof DAILY_BRIEF_SCHEMAS)[number];
	channel: 'zoora-security';
	slug: string;
	date: string;
	generatedAt: string;
	/** The story's status. "developing" makes the news gate treat every fact in this brief as developing (fail closed). */
	status: 'confirmed' | 'developing';
	format: 'daily-short' | 'what-we-know';
	incident: {
		id: string;
		title: string;
		protocol: string;
		type: string;
		dateUtc: string;
		chains: string[];
		status: 'confirmed' | 'developing';
		statusReason: string | null;
		typeReason: string | null;
		mechanismKnown: boolean;
		/** stated, suspected or unknown (the radar's mechanismStatus); older briefs: from mechanismKnown. */
		mechanismStatus?: 'stated' | 'suspected' | 'unknown';
		/** The source and its sentence behind a suspected or unknown mechanism. */
		mechanismNote?: {sourceId: string; publisher: string; text: string} | null;
		userSide?: boolean;
		dateNote?: string | null;
		score: number;
		scoreReasons: Record<string, string>;
		shortReady: {ready: boolean; missing: string[]};
		postMortemUrl: string | null;
		notes: string[];
		/** crypto, ai, both or general (the radar's lane). */
		lane?: Lane;
		/** The crypto-news lane: category, stage, outcome, actors, and what a later run matches this story by. */
		general?: {category: string; categoryLabel: string; stage: string; stageLabel: string; stageClass: string; stageNote: string | null; outcome: string | null; actors: string[]; reach: string | null; timingStated: boolean; relatedIncidentIds: string[]; relatedIds: string[]};
		docRef?: string | null;
		sourceKeys?: string[];
		/** The canonical vetted subject (spec section 3), or null when the subject is withheld. */
		subject?: string | null;
		subjectBasis?: 'structuredRecord';
	};
	evergreenTopic: string | null;
	evergreen: {topic: string; title: string; url: string | null; status: string} | null;
	incidents: BriefIncident[];
	sources: BriefSource[];
	facts: BriefFact[];
	reportedLosses: Array<{sourceId: string; publisher: string; amountUsd: number; quote: string; tier: string}>;
	/** Money of a crypto-news story, each with its role; never a loss, never added up. */
	figures?: BriefFigure[];
	entities: Array<{name: string; kind: 'org' | 'protocol' | 'place' | 'other'}>;
	analysisOpportunities: Opportunity[];
	mustNotSay: MustNotSay[];
	alternates: CandidateSummary[];
	selection: {policy: string[]; primary: CandidateSummary; considered: CandidateSummary[]; picked?: string};
	radar: {path: string; sha256: string; runDate: string; generatedUtc: string; mode: string; publicPath?: string};
	history: {
		radarFiles: number;
		radarFrom: string;
		radarTo: string;
		trackerRows: number;
		trackerFetchedUtc: string | null;
		previousEpisodes: Array<{slug: string; incidentId: string | null; approved: boolean}>;
		notes: string[];
	};
	rules: string[];
	notes: string[];
};

// ---------------------------------------------------------------------------------------------------------------
// Build steps and the approval packet

export type StepStatus = 'passed' | 'failed' | 'missing' | 'skipped' | 'warning';

export type StepResult = {
	id: 'general-gate' | 'news-gate' | 'public-gate' | 'voice' | 'render' | 'thumbnails' | 'publish-kit' | 'post-approval-preview';
	title: string;
	status: StepStatus;
	/** Does this status block approval? */
	blocking: boolean;
	note: string;
	command?: string[];
	exitCode?: number | null;
	durationMs?: number;
	outputTail?: string;
	artifacts?: Record<string, string>;
};

/** out/approval/<date-slug>/packet.json: what the owner reviewed. approve checks the hashes against the files. */
export type PacketSummary = {
	version: 1;
	schema: 'zoora-security/approval-packet@1';
	slug: string;
	builtAt: string;
	readyToApprove: boolean;
	blockers: string[];
	warnings: string[];
	developing: boolean;
	title: string;
	versions: {
		storyboard: {path: string; sha256: string | null};
		brief: {path: string; sha256: string | null};
		render: {path: string; sha256: string | null; bytes: number | null; durationSec: number | null};
		thumbnails: Array<{path: string; sha256: string | null}>;
		newsGate: {path: string; sha256: string | null; verdict: 'pass' | 'fail' | null};
		publishKit: {path: string; sha256: string | null};
	};
	steps: StepResult[];
	pinnedComment: string;
	files: {html: string; md: string};
};

/**
 * content/zoora-security/<date-slug>/approval.json: the owner's CONTENT approval of exactly the storyboard and render
 * he reviewed. It is not an upload authorization: its kind is "daily-content-approval", which the creator-hub
 * uploader (kind "youtube-upload-approval") refuses by design. Uploads stay manual in YouTube Studio.
 */
export type ApprovalRecord = {
	version: 1;
	schema: 'zoora-security/approval@1';
	kind: 'daily-content-approval';
	channel: 'zoora-security';
	slug: string;
	decision: 'approved';
	approvedBy: string;
	approvedAt: string;
	approvedAtLocal: string;
	via: string;
	reply: string;
	versionHash: string; // sha256 of "storyboard:<sha>\nrender:<sha>\n"
	versions: PacketSummary['versions'] & {packet: {path: string; sha256: string | null}};
	/** The sha256 of the approved storyboard.json and episode.json, as approval.public.json records them (D7e). */
	publicFiles?: {storyboardSha256: string; episodeSha256: string | null};
	developing: boolean;
	title: string;
	upload: {method: 'manual: YouTube Studio'; automated: false; youtubeVideoId: string | null; recordedAt: string | null; note: string};
	postApproval: PostApprovalResult[];
	history: Array<{at: string; event: string}>;
};

export type PostApprovalResult = {
	id: 'announcer' | 'threat-brief';
	/** hub-failed: the hub tool exited 0 but produced nothing (no "wrote" line, no new file): it never really ran. */
	mode: 'local-draft' | 'hub-dry-run' | 'hub-live' | 'hub-failed';
	status: 'written' | 'failed';
	note: string;
	files: string[];
	command?: string[];
	exitCode?: number | null;
};
