/**
 * The news-studio contract (pure, no JSX). Every studio, the staging resolver, the furniture kit and the plan code
 * against these types. Spec: scratchpad/studios/SPEC.md §5 (ids, cameras, slots, staging, furniture), §3 (categories).
 *
 *  - Studio: a set the show is drawn in. `podcast` is today's set; it is used only outside news mode and can never be
 *    chosen by an override (D4). The three news studios share one camera vocabulary: scenes keep asking for the
 *    engine's ShotNames and each studio maps the name to its own camera (D5).
 *  - Topic: the backdrop picture behind the hosts, chosen per story from its category and stage (D1, §3).
 *  - Furniture: the rule-bearing text (topic tag, DEVELOPING with "as of", headline, source tier, segment tag), drawn
 *    once per frame by the engine's one kit in slots each camera supplies (D7, §7.2).
 */
import type React from 'react';
import type {Format, ShowSegment} from '../types.ts';
import type {Cast, Dressing, ShotName} from '../layout/shots.ts';
import type {SegmentBoxes} from '../layout/boxes.ts';
import type {Box} from '../diagram/layout.ts';
import type {Issue} from '../types.ts';
import type {ShowSpan} from '../timing.ts';

export const STUDIO_IDS = ['podcast', 'newsroom', 'virtualset', 'opsroom'] as const;
export type StudioId = (typeof STUDIO_IDS)[number];
export const NEWS_STUDIO_IDS = ['newsroom', 'virtualset', 'opsroom'] as const;
export type NewsStudioId = (typeof NEWS_STUDIO_IDS)[number];
/** D11: head and tail scenes go home (with the neutral backdrop). */
export const HOME_STUDIO: NewsStudioId = 'newsroom';
/** D11: the landscape outroEndScreen's studio; T6 asserts it has a `wideL` camera. */
export const OUTRO_STUDIO: NewsStudioId = 'virtualset';
/**
 * Round D (owner decision 2026-11-29: colour, a newscaster room, Badger right next to Zoo at one desk): the news
 * studios restyled to it. Default staging (a category's studio, the explainer's virtual set) lands only in these; any
 * other studio is reached only through an explicit `news.staging` override, which raises `staging.notRestyled`, as
 * does an outro end screen (OUTRO_STUDIO, a known exception: the newsroom has no end-screen camera yet).
 */
const restyled = new Set<NewsStudioId>(['newsroom']);
export const RESTYLED_STUDIOS: ReadonlySet<NewsStudioId> = restyled;
/**
 * Tests only: run `fn` as if `ids` were the restyled studios, then restore the set. The ops desk and the virtual set
 * keep their own rules (reached by override); the tests that prove those rules stage with round C's routing.
 */
export const withRestyledStudios = <T>(ids: readonly NewsStudioId[], fn: () => T): T => {
	const saved = [...restyled];
	const restore = () => {
		restyled.clear();
		for (const id of saved) restyled.add(id);
	};
	restyled.clear();
	for (const id of ids) restyled.add(id);
	let out: T;
	try {
		out = fn();
	} catch (e) {
		restore();
		throw e;
	}
	if (out instanceof Promise) return out.finally(restore) as T;
	restore();
	return out;
};
/** The studio a default (not overridden) staging lands in: its own when restyled, else home. */
export const onAirStudio = (s: NewsStudioId): NewsStudioId => (RESTYLED_STUDIOS.has(s) ? s : HOME_STUDIO);
/** Which side of the frame Zoo stands on in each studio's Zoo singles (for staging.sideFlip); T6 checks it against the cameras. */
export const ZOO_SINGLE_SIDE: Record<StudioId, Partial<Record<ShotName, 'left' | 'right'>>> = {
	podcast: {zooR: 'right', zooL: 'left'},
	// round D (owner 2026-11-29): Badger sits right next to Zoo, so the newsroom's Zoo single has him on the right
	newsroom: {zooR: 'right', zooL: 'right'},
	virtualset: {zooR: 'left', zooL: 'left'},
	opsroom: {zooR: 'right', zooL: 'right'},
};

/** Backdrops drawn in EVERY news studio today. A new id here forces every studio's Record<TopicId, ...>. */
export const TOPIC_IDS = ['neutral', 'hack', 'courts', 'launch', 'opsec'] as const;
export type TopicId = (typeof TOPIC_IDS)[number];
/** The backdrop of head, tail and outro scenes, and of every category without drawn art (§3). */
export const HOME_TOPIC: TopicId = 'neutral';

export const STORY_CATEGORIES = ['hack', 'scam', 'ai-security', 'opsec-tip', 'regulation', 'enforcement', 'launch', 'company', 'correction', 'neutral'] as const;
export type StoryCategory = (typeof STORY_CATEGORIES)[number];
/** The radar's stage words (general.py:352-457), plus 'unstated'. */
export const STORY_STAGES = ['withdrawn', 'considered', 'proposed', 'advanced', 'passed', 'in-force', 'alleged', 'decided', 'settled', 'cancelled', 'postponed', 'announced', 'live', 'reported', 'completed', 'unstated'] as const;
export type StoryStage = (typeof STORY_STAGES)[number];

export type TagLabelKey = 'tagHack' | 'tagScam' | 'tagAiSecurity' | 'tagOpsecTip' | 'tagRegulation' | 'tagEnforcement' | 'tagLaunch' | 'tagCompany' | 'tagCorrection';
/** Tag labels longer than this (English default or a showUi override) raise `tag.long`; §6.3's tag-row widths assume it. */
export const TAG_MAX_CHARS = 12;
/** News segment names (showUi rektMeter, howItWorked, ...) are probed (T5b) and validated to this length (segment.long). */
export const SEGMENT_MAX_CHARS = 24;
/** News mode: the sign-off button's text (onScreen.button) is probed (T5b) and validated to this length (button.long). */
export const BUTTON_MAX_CHARS = 16;
/** News mode: a headline title over this many characters raises `headline.long` (it may need two lines at the floor). */
export const HEADLINE_LONG_CHARS = 70;
/** News mode, landscape: more than `max` studio changes starting inside any `windowSec` window raises `staging.changes`. */
export const STUDIO_CHANGES = {max: 2, windowSec: 60} as const;

/**
 * One row of the §3 table. `topic` is the backdrop when the story reaches a final stage (or always, when
 * `finalStages` is absent); a story whose stage is not in `finalStages` gets `neutral`. `drawn` false: the category
 * has no art of its own yet (`staging.fallbackBackdrop`), so `topic` is `neutral`.
 */
/** finalStages: the art only at these stages; notFinalStages: never at these (the art otherwise). */
export type CategoryDefault = {studio: NewsStudioId; topic: TopicId; tag: TagLabelKey | null; drawn: boolean; finalStages?: readonly StoryStage[]; notFinalStages?: readonly StoryStage[]};
// categories.ts: export const CATEGORY_DEFAULTS: Record<StoryCategory, CategoryDefault>  (the §3 table)
// categories.ts: export const categoryFromIncident = (i: {lane?: string; type?: string; category?: string}): StoryCategory
// categories.ts: export const topicFor = (c: StoryCategory, stage?: string): TopicId

/** Where a scene's card sits relative to the on-camera host; drives glances, the point gesture and box side. */
export type GraphicSide = 'left' | 'right' | null;

/** One studio camera, resolved for one shot intent. Stage units -> screen px: (tx + x*S, ty + y*S). */
export type CameraSpec = {
	studio: StudioId;
	format: Format;
	intent: ShotName; // what the scene asked for (shotForScene, or SceneStaging.intent)
	id: string; // the studio's own camera id: 'wide', 'two', 'zoo', 'point', 'anchor', 'badger', 'short', 'wideL', 'full', ...
	S: number;
	tx: number;
	ty: number;
	cast: Cast[]; // [] for full-frame
	badgerGround: {x: number; y: number}; // Badger's ground point in stage units (Zoo's is 0, 0)
	push: number; // 1 = no push-in
	pushAnchor: {x: number; y: number}; // screen px the push-in scales about
	graphic: GraphicSide; // always null on vertical cameras
	point: boolean; // Zoo's point gesture lands on the card (graphic 'right' + Zoo single)
	full: boolean; // full-frame graphic: no set, the studio's full-frame ground
	framesHero: boolean; // the story picture is in shot (D20; false for opsroom `badger`, podcast and full)
	dressing: Dressing; // podcast: logo + ON AIR as today; news: logo false, onAir = sign in shot
	substitute: boolean; // the studio has no camera for `intent` and lent this one
};

export type CameraCtx = {seg: ShowSegment; topic: TopicId; hasCard: boolean};

/** Furniture slots of one news camera (screen px, before push-in; furniture is never pushed). */
/**
 * x = the aligned edge; y = top of the row. `stack`: where the row puts DEVELOPING on its own line when the tag and
 * DEVELOPING do not fit side by side (measured at render): 'down' under the tag, 'up' at y with the tag lifted above
 * it. Without `stack` the row never stacks, so the T5b probe must show a TAG_MAX_CHARS tag beside the longest
 * DEVELOPING fits it (en, es); a row that holds no DEVELOPING (vertical: it is at developingRight) needs none.
 */
export type TagRowSlot = {x: number; y: number; maxW: number; align: 'left' | 'right'; stack?: 'up' | 'down'};
/**
 * y is the lower third's edge named by `edge` (bottom: the source tier ends at y; top: the first tier starts at y); x is
 * its left edge. `align` (default left): the edge the tag tier and the plate hug, so a lower third under a right-hand
 * tag-row home keeps the tag in that home (L4).
 */
export type LowerThirdSlot = {x: number; y: number; edge: 'top' | 'bottom'; maxW: number; sourceAlign: 'left' | 'right'; sourceMaxW: number; align?: 'left' | 'right'};
/** Vertical only: DEVELOPING right-aligned at `right`, top at y. */
export type DevelopingRightSlot = {right: number; y: number; maxW: number};
/** The recurring segment name (60 px tall): left edge x, top y. */
export type SegmentTagSlot = {x: number; y: number; maxW: number};
export type CameraSlots = {
	lowerThird: LowerThirdSlot | null; // null: this camera never carries the full lower third
	tagRow: TagRowSlot; // topic tag + DEVELOPING when no lower third is up (vertical: the header row's left part)
	tagRowCaptioned: TagRowSlot; // landscape with captions on (lower third collapses to this)
	developingRight: DevelopingRightSlot | null; // vertical only: DEVELOPING at the header row's right
	segmentTag: SegmentTagSlot | null; // the recurring segment name on card scenes
	captions: Box;
};

/** Pure part of a studio: everything the tests need. */
/** C5 (L5): the landscape channel mark's chip in the bottom strap (y 980-1024: under the cards' source lines, above the review badges). */
export const CHANNEL_BUG = {w: 300, h: 44, y: 980} as const;

export type StudioSpec = {
	id: StudioId;
	topics: readonly TopicId[];
	badgerGround: Record<Format, {x: number; y: number}>;
	furnitureTone: FurnitureTone;
	cameras(format: Format): CameraSpec[];
	camera(format: Format, intent: ShotName, ctx: CameraCtx): CameraSpec; // total over Format x ShotName
	boxes(format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes; // podcast: SEGMENT_BOXES[format][seg] BY REFERENCE
	slots(format: Format, cam: CameraSpec): CameraSlots | null; // podcast: null (HeaderRow as today)
	captionBand(format: Format, cam: CameraSpec): Box; // podcast: CAPTION_BAND[format] BY REFERENCE
	/** The desk signs (hosts' name plates) this camera shows, screen px; none when absent. */
	signBoxes?(format: Format, cam: CameraSpec): Box[];
	/**
	 * How its desk signs give way (C3): 'scene' (default) under any lower third or card in the scene; 'overlap' only
	 * where a card, its source line, a furniture row or a chip actually covers one (the virtual set's channel mark, L5).
	 */
	signsYield?: 'scene' | 'overlap';
	/**
	 * C5 (L5): the channel mark's box in the landscape bottom strap, in a studio whose own mark is part of the set (the
	 * newsroom wall sign, the ops monitor sign) and so is replaced by a story picture or hidden by a card. Drawn on every
	 * frame where nothing covers it (furniture/rules.ts markShown); absent: none.
	 */
	channelBug?(format: Format, cam: CameraSpec): Box | null;
	/** The look's own geometry checks, moved without their furniture rules. [] = clean. */
	problems(format: Format, cam: CameraSpec, topic: TopicId): string[];
};

/** What a studio's set layers receive at one frame. */
export type BackdropState = {to: TopicId; from: TopicId | null; local: number}; // local = frames since scene start; from null = no wipe
export type SetFrame = {
	cam: CameraSpec;
	backdrop: BackdropState;
	heroHidden: boolean; // = planned.heroHidden (decided per scene, never per frame)
	onAir: boolean; // g >= plan.onAirFrom
	/**
	 * This scene shows no lower third and no card (decided per scene, never per frame). Every studio may read it for
	 * desk dressing that sits where the lower third goes: the newsroom's two-shot name supers and plaque, the ops
	 * desk's console name plates and key panels. The engine sets it for every news scene, whatever the studio.
	 */
	deskSigns: boolean;
	frame: number; // global frame
	/** The composition's frame rate (round D repair: the newsroom times its window lights on it, not on a constant). */
	fps?: number;
	/** News: this scene's card has started to enter (the ops desk darkens the monitor column beside it). */
	cardUp?: boolean;
	channelName: string | null;
	lang: string;
};

/** React part of a studio. Back and Front draw inside the push group of ONE svg. */
export type StudioLayers = {
	ground: string; // palette token behind everything (the AbsoluteFill background)
	Back: React.FC<SetFrame>;
	Front: React.FC<SetFrame>;
	Overlay?: React.FC<SetFrame>; // podcast LogoPlate (HTML, same push transform); news: none
	FullFrame: React.FC<{format: Format; topic: TopicId}>;
};

/** One registry entry (studio/registry.ts, U7): the pure spec and its layers. */
export type Studio = {spec: StudioSpec; layers: StudioLayers};

/** A DEVELOPING label as drawn: the label text already resolved (D18 text rule) and the formatted "as of", if any. */
export type DevelopingText = {label: string; asOf: string | null};

/** Which §3 rule placed a scene ('podcast': not in news mode). */
export type StagingRule = 'podcast' | 'short' | 'listed' | 'beat' | 'segment' | 'fallback' | 'outro' | 'head' | 'tail' | 'middle';

/** Per-span staging (resolve.ts). */
export type SceneStaging = {
	sceneId: string;
	studio: StudioId;
	topic: TopicId;
	category: StoryCategory | null; // null: podcast mode, or a head/tail/outro scene with no story
	tag: TagLabelKey | null; // the tag drawn on this scene (§3: R1 and R3 rules)
	storyKey: string | null; // incident id
	intent: ShotName | null; // D21 override ('wide'); null = shotForScene
	holdHero: boolean; // D20 candidate; planShow decides cardEnterAt
	wipeFrom: TopicId | null; // landscape backdrop wipe from this topic (§4.3 step 7); null = none
	studioChange: boolean; // this span's studio differs from the previous span's
	forceCut: boolean; // the authored transition is replaced by a cut (studio change or wipe)
	developing: DevelopingText | null; // label already resolved (D18 text rule); null in podcast mode (HeaderRow reads developingOf)
	rule: StagingRule;
};
/** stageShow's result: `spans` already carry the forced cuts (timing.ts applyForcedCuts); `scenes` is parallel to it. */
export type Staged = {news: boolean; spans: ShowSpan[]; scenes: SceneStaging[]; issues: Issue[]};
// resolve.ts: export const stageShow = (sb, tl, format, shortId: string | null, fps: number): Staged

/** What the furniture rules need from the plan (ScenePlan satisfies it). */
export type PlannedScene = {cam: CameraSpec; hasCard: boolean; cardEnterAt: number | null; heroHidden: boolean; slots: CameraSlots | null};

/** Furniture tone per studio (F7): onLight = newsroom; onDark = virtualset, opsroom. */
export type FurnitureTone = 'onLight' | 'onDark';

/** What the furniture layer draws at one frame (furniture/rules.ts, pure). */
export type FurnitureMode = 'lowerThird' | 'tagRow' | 'none';
export type FurniturePlacement = {
	sceneId: string; // the span spanAt() picked (incoming wins)
	mode: FurnitureMode;
	tone: FurnitureTone;
	tag: string | null; // showLabel(sb, staging.tag)
	developing: DevelopingText | null;
	headline: {text: string; publishers: string[]} | null; // only in mode 'lowerThird', from THIS scene
	segmentTag: string | null;
	lowerThird: LowerThirdSlot | null;
	tagRow: TagRowSlot | null;
	developingRight: DevelopingRightSlot | null;
	segmentTagSlot: SegmentTagSlot | null;
	plateEnterAt: number | null; // local frame the headline plate + source wipe in; null = static
};
// furniture/rules.ts: export const placementAt = (sb, staged: Staged, planned: PlannedScene[], frame: number, captions: boolean): FurniturePlacement | null
