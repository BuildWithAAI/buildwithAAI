/**
 * Story category -> studio, backdrop and tag (pure; SPEC §3). The show owns this table; the news pipeline's writers
 * call `categoryFromIncident` (or copy it) to fill `news.categories` (§4.4).
 *
 *  - Tag words name the kind of story, never a verdict (D15): a `rug` is an INCIDENT, not SCAM WATCH, because its
 *    sources may call it alleged.
 *  - Courts and launch art only for final stages: a missing or unknown stage counts as the least final, so
 *    enforcement and launch fall back to `neutral` (§3 "Stage", Q4).
 *  - The courthouse and gavel say a court ruled (standards review, repair round 2): only an enforcement story at
 *    `decided` gets them. A settlement (no ruling) and every regulation story (a rule passed by a legislature is not
 *    a ruling) get the plain wall until a drawing of their own exists (owner question Q4).
 *  - No market imagery in any studio: trading and listing stories are `launch` or `company`.
 */
import {HOME_STUDIO, HOME_TOPIC, STORY_STAGES, type CategoryDefault, type StoryCategory, type StoryStage, type TagLabelKey, type TopicId} from './types.ts';

export const CATEGORY_DEFAULTS: Record<StoryCategory, CategoryDefault> = {
	// the open vault says funds were taken: an alleged incident (an alleged rug, a disputed vote) gets the plain wall
	hack: {studio: 'opsroom', topic: 'hack', tag: 'tagHack', drawn: true, notFinalStages: ['alleged']},
	scam: {studio: 'opsroom', topic: 'neutral', tag: 'tagScam', drawn: false},
	'ai-security': {studio: 'opsroom', topic: 'neutral', tag: 'tagAiSecurity', drawn: false},
	'opsec-tip': {studio: 'virtualset', topic: 'opsec', tag: 'tagOpsecTip', drawn: true},
	regulation: {studio: 'newsroom', topic: HOME_TOPIC, tag: 'tagRegulation', drawn: true},
	enforcement: {studio: 'newsroom', topic: 'courts', tag: 'tagEnforcement', drawn: true, finalStages: ['decided']},
	launch: {studio: 'virtualset', topic: 'launch', tag: 'tagLaunch', drawn: true, finalStages: ['announced', 'live']},
	company: {studio: 'newsroom', topic: 'neutral', tag: 'tagCompany', drawn: false},
	correction: {studio: 'newsroom', topic: 'neutral', tag: 'tagCorrection', drawn: false},
	neutral: {studio: HOME_STUDIO, topic: HOME_TOPIC, tag: null, drawn: true},
};

/** English defaults of the tag labels (§3; owner question Q1). EN_SHOW_UI carries the same words. */
export const TAG_LABEL_EN: Record<TagLabelKey, string> = {
	tagHack: 'INCIDENT',
	tagScam: 'SCAM WATCH',
	tagAiSecurity: 'AI SECURITY',
	tagOpsecTip: 'OPSEC TIP',
	tagRegulation: 'REGULATION',
	tagEnforcement: 'ENFORCEMENT',
	tagLaunch: 'LAUNCHES',
	tagCompany: 'INDUSTRY',
	tagCorrection: 'CORRECTION',
};

/** Radar incident types (classify.py CRYPTO_TYPES, AI_TYPES) -> category. */
const TYPE_CATEGORY: Record<string, StoryCategory> = {
	exploit: 'hack',
	'key-compromise': 'hack',
	bridge: 'hack',
	oracle: 'hack',
	governance: 'hack',
	rug: 'hack',
	other: 'hack',
	phishing: 'scam',
	drainer: 'scam',
	'social-engineering': 'scam',
	'ai-phishing': 'scam',
	'deepfake-fraud': 'scam',
	'prompt-injection': 'ai-security',
	'ai-agent-exploit': 'ai-security',
	'malicious-ai-tool': 'ai-security',
	'model-supply-chain': 'ai-security',
	'ai-data-exposure': 'ai-security',
	'ai-assisted-attack': 'ai-security',
	'ai-washing': 'company',
};

/** General-lane categories (general.py CATEGORIES) -> category. */
const GENERAL_CATEGORY: Record<string, StoryCategory> = {regulation: 'regulation', enforcement: 'enforcement', launch: 'launch', company: 'company'};

/** The "Comes from" column of §3: a radar incident's lane, type and general-lane category -> story category. Unknown -> `neutral`. */
export const categoryFromIncident = (i: {lane?: string; type?: string; category?: string}): StoryCategory => {
	const general = i.category && Object.hasOwn(GENERAL_CATEGORY, i.category) ? GENERAL_CATEGORY[i.category] : null;
	if (i.lane === 'general') return general ?? 'neutral';
	if (i.type && Object.hasOwn(TYPE_CATEGORY, i.type)) return TYPE_CATEGORY[i.type];
	return general ?? 'neutral';
};

export const isStoryStage = (s: unknown): s is StoryStage => typeof s === 'string' && (STORY_STAGES as readonly string[]).includes(s);

/** The backdrop of a story: the category's art when it is drawn and the stage is final (or the category has no stages). */
export const topicFor = (c: StoryCategory, stage?: string): TopicId => {
	const d = CATEGORY_DEFAULTS[c];
	if (!d.drawn) return HOME_TOPIC;
	if (d.notFinalStages && isStoryStage(stage) && d.notFinalStages.includes(stage)) return HOME_TOPIC;
	if (!d.finalStages) return d.topic;
	return isStoryStage(stage) && d.finalStages.includes(stage) ? d.topic : HOME_TOPIC;
};
