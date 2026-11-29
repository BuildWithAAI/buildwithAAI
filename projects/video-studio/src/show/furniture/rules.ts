/**
 * Furniture rules (pure; SPEC §7.2, D7, D18, D19): what the one furniture kit draws at one composition frame.
 *  - F0: the layer is drawn once per frame, outside every scene transition. The scene is the one spanAt() picks (the
 *    incoming scene wins), so during a fade, slide or wipe the outgoing scene shows no second tag row or DEVELOPING.
 *  - F1-F3: the topic tag on every frame of a scene whose staging has one; DEVELOPING exactly once (developingSite);
 *    the headline plate only on headline scenes and only with THIS scene's publishers (never without them).
 *  - A backdrop wipe shows the new scene's own tag from its first frame, as its picture (studio/wipe.ts); the render's
 *    first headline plate is there from frame 0.
 *  - F4: landscape with captions on: the lower third collapses to the tag row at tagRowCaptioned, no headline.
 *  - F6: worst-case row boxes for the layout tests. Heights are §6.3's fixed heights; widths are the slots' maxW.
 * Podcast mode (or a camera without slots) returns null: HeaderRow draws as today.
 */
import type {Format, ShowStoryboard} from '../types.ts';
import type {Box} from '../diagram/layout.ts';
import {spanAt} from '../timing.ts';
import {newsSegmentTag, str} from '../segments.ts';
import {scenePublishers} from '../sources.ts';
import {showLabel} from '../ui.ts';
import type {FurniturePlacement, LowerThirdSlot, PlannedScene, Staged, TagLabelKey, TagRowSlot} from '../studio/types.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {runAt, shortRuns, type RunScene} from '../studio/opening.ts';

/** Fixed row heights (px, §6.3 and F6). The DEVELOPING tab is 84 tall with "as of" on its own line, 56 without. */
export const FURNITURE_ROWS = {
	landscape: {tag: 44, developing: 84, developingBare: 56, plate1: 72, plate2: 110, source: 48, gap: 12},
	vertical: {tag: 48, developing: 84, developingBare: 56, plate1: 96, plate2: 150, source: 44, gap: 12},
} as const;

/** L1: the rundown card's developing marker: widest drawn (px, T5b probe in en and es) and height. */
export const RUNDOWN_MARK_MAXW = 260;
export const RUNDOWN_MARK_H = 40;

/** §8.3: local frame the headline plate and its source wipe in, on a headline scene that opens its segment. */
export const PLATE_IN = 4;
/** Frames the plate and source take to wipe in (both together: a headline never shows without its source). */
export const PLATE_WIPE = 8;

/**
 * The tag row at its worst case: maxW wide from its aligned edge; as tall as the DEVELOPING tab when it is up. A
 * stacked row (slot.stack) is the tag's line plus the tab's line: under the tag ('down'), or with the tag above ('up').
 */
export const tagRowBox = (slot: TagRowSlot, developing: boolean, format: Format, stacked = false): Box => {
	const H = FURNITURE_ROWS[format];
	const x = slot.align === 'left' ? slot.x : slot.x - slot.maxW;
	if (!(stacked && developing && slot.stack)) return {x, y: slot.y, w: slot.maxW, h: developing ? H.developing : H.tag};
	return {x, y: slot.stack === 'down' ? slot.y : slot.y - H.tag - H.gap, w: slot.maxW, h: H.tag + H.gap + H.developing};
};

/**
 * Where the tag and the DEVELOPING tab of a tag row sit (left edge and top of each), given their fitted widths and the
 * tab's height. Side by side: the tag, a gap, then the tab, from the slot's aligned edge, tops at the slot's y.
 * Stacked: each on its own line at the aligned edge; 'down' puts the tab under the tag, 'up' keeps the tab at the
 * slot's y and lifts the tag above it. A row without `stack` is never stacked.
 */
export const tagRowLayout = (slot: TagRowSlot, format: Format, tagW: number | null, dev: {w: number; h: number} | null, stacked: boolean): {tag: {x: number; y: number} | null; dev: {x: number; y: number} | null} => {
	const H = FURNITURE_ROWS[format];
	const at = (w: number) => (slot.align === 'left' ? slot.x : slot.x - w);
	if (stacked && slot.stack && tagW !== null && dev) {
		if (slot.stack === 'down') return {tag: {x: at(tagW), y: slot.y}, dev: {x: at(dev.w), y: slot.y + H.tag + H.gap}};
		return {tag: {x: at(tagW), y: slot.y - H.tag - H.gap}, dev: {x: at(dev.w), y: slot.y}};
	}
	const w = (tagW ?? 0) + (tagW !== null && dev ? H.gap : 0) + (dev?.w ?? 0);
	const x0 = at(w);
	return {tag: tagW !== null ? {x: x0, y: slot.y} : null, dev: dev ? {x: x0 + (tagW !== null ? tagW + H.gap : 0), y: slot.y} : null};
};

/** The DEVELOPING tab's worst-case box at a vertical camera's developingRight slot. */
export const developingRightBox = (slot: {right: number; y: number; maxW: number}): Box => ({x: slot.right - slot.maxW, y: slot.y, w: slot.maxW, h: FURNITURE_ROWS.vertical.developing});

/** Height of the landscape tag tier: the DEVELOPING tab when it is up, else the tag, else nothing. */
export const tagTierH = (format: Format, tag: boolean, developing: boolean): number => {
	if (format === 'vertical') return 0; // the vertical lower third has no tag tier: the header row carries tag and DEVELOPING
	return developing ? FURNITURE_ROWS.landscape.developing : tag ? FURNITURE_ROWS.landscape.tag : 0;
};

/** Lower-third rows top to bottom (tag tier when it has a height, plate, source tier), anchored at the slot's edge. */
export const lowerThirdLayout = (slot: LowerThirdSlot, lines: 1 | 2, tierH: number, format: Format): {tier: Box | null; plate: Box; source: Box} => {
	const H = FURNITURE_ROWS[format];
	const plateH = lines === 1 ? H.plate1 : H.plate2;
	const top = slot.edge === 'top' ? slot.y : slot.y - (tierH + plateH + H.source);
	const srcX = slot.sourceAlign === 'left' ? slot.x : slot.x + slot.maxW - slot.sourceMaxW;
	return {
		tier: tierH > 0 ? {x: slot.x, y: top, w: slot.maxW, h: tierH} : null,
		plate: {x: slot.x, y: top + tierH, w: slot.maxW, h: plateH},
		source: {x: srcX, y: top + tierH + plateH, w: slot.sourceMaxW, h: H.source},
	};
};

/** F6: the lower third's rows at their worst-case widths, with a topic tag in the tier (landscape). */
export const lowerThirdRows = (slot: LowerThirdSlot, lines: 1 | 2, developing: boolean, format: Format): Box[] => {
	const r = lowerThirdLayout(slot, lines, tagTierH(format, true, developing), format);
	return [...(r.tier ? [r.tier] : []), r.plate, r.source];
};

/**
 * The worst-case boxes a placement draws (rows at their slots' maxW, as tall as DEVELOPING makes them, stacked when the
 * row may stack): what set dressing such as the hosts' name plates must stay clear of.
 */
export const placementBoxes = (p: FurniturePlacement, format: Format): Box[] => {
	const out: Box[] = [];
	if (p.lowerThird) out.push(...lowerThirdRows(p.lowerThird, 2, !!p.developing, format));
	if (p.tagRow) out.push(tagRowBox(p.tagRow, !!p.developing, format, true));
	if (p.developingRight) out.push(developingRightBox(p.developingRight));
	if (p.segmentTag && p.segmentTagSlot) out.push({x: p.segmentTagSlot.x, y: p.segmentTagSlot.y, w: p.segmentTagSlot.maxW, h: 60});
	return out;
};

const hits = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The desk signs (name plates) may show only where no furniture box or card covers any of them. */
export const signsClear = (signs: Box[], drawn: Box[]): boolean => !signs.some((s) => drawn.some((d) => hits(s, d)));

/**
 * News: whether a scene shows its desk signs (name plates, the virtual set's channel mark): never in podcast mode,
 * never under a lower third, never in a scene with a card (a cold-open kicker or a sign-off button chip is not one),
 * and only where no furniture row or the kicker/chip box covers a sign (decided per scene). `kicker`: the cold-open
 * kicker or the button chip's box, when the scene draws one.
 */
export const deskSignsShown = (o: {news: boolean; placement: FurniturePlacement | null; chip: boolean; hasCard: boolean; signs: Box[]; kicker: Box | null; format: Format}): boolean => {
	if (!o.news || !o.placement || o.placement.mode === 'lowerThird') return false;
	if (o.hasCard && !o.chip) return false;
	return signsClear(o.signs, [...placementBoxes(o.placement, o.format), ...(o.kicker ? [o.kicker] : [])]);
};

/**
 * Round D (round C's open standards finding: the chip was missing for 2.8 s before a card arrived): a scene's card
 * blocks the channel chip only from the frame it starts to enter (a static card: from the scene's first frame), and only
 * on a camera run that draws it. Before that the chip stays up.
 */
export const cardBlocksChipAt = (o: {cardShown: boolean; isStatic: boolean; enterAt: number; local: number}): boolean => o.cardShown && (o.isStatic || o.local >= o.enterAt);

/**
 * News (C3, L5): a desk sign that gives way only where it is covered (signsYield 'overlap': the virtual set's channel
 * mark) shows unless a furniture row, the scene's card or source line (`blockers`) or the kicker/chip covers it;
 * never in podcast mode. Decided per scene, as deskSignsShown.
 */
export const markShown = (o: {news: boolean; placement: FurniturePlacement | null; signs: Box[]; blockers: Box[]; format: Format}): boolean =>
	o.news && !!o.placement && o.signs.length > 0 && signsClear(o.signs, [...placementBoxes(o.placement, o.format), ...o.blockers]);

/**
 * Round D repair (review:engineering d1, M03): the strap channel mark of one frame, as SceneStage draws it. The scene's
 * card blocks it only once the card starts to enter (cardBlocksChipAt), so `blockers` is asked with that, never with
 * "the card is drawn in this run" (which took the chip down for the whole scene).
 */
export const channelMarkUp = (o: {
	news: boolean;
	placement: FurniturePlacement | null;
	bug: Box | null;
	channelName: string | null;
	lane: Box | null;
	format: Format;
	card: {cardShown: boolean; isStatic: boolean; enterAt: number; local: number};
	blockers: (cardIn: boolean) => Box[];
}): boolean => {
	if (!o.bug || !o.channelName) return false;
	const cardIn = cardBlocksChipAt(o.card);
	return markShown({news: o.news, placement: o.placement, signs: [o.bug], blockers: [...o.blockers(cardIn), ...(o.lane ? [o.lane] : [])], format: o.format});
};

/** News, landscape: the Rekt Meter draws its own source line only when no lower third carries the scene's source. */
export const meterSourceShown = (p: FurniturePlacement | null): boolean => p?.mode !== 'lowerThird';

/** Where the one DEVELOPING of a placement is drawn (F2); null when the frame is not developing. */
export const developingSite = (p: FurniturePlacement): 'tagTier' | 'tagRow' | 'right' | null => {
	if (!p.developing) return null;
	if (p.developingRight) return 'right';
	// the tag tier exists only under a landscape lower third (there is never a tag row beside it); vertical uses the row
	if (p.mode === 'lowerThird' && p.lowerThird && !p.tagRow) return 'tagTier';
	if (p.tagRow) return 'tagRow';
	throw new Error(`furniture: scene ${p.sceneId} is developing but has no place for DEVELOPING`);
};

/** Where the topic tag of a placement is drawn (F1); null when the scene has none. */
export const tagSite = (p: FurniturePlacement): 'tagTier' | 'tagRow' | null => {
	if (!p.tag) return null;
	if (p.mode === 'lowerThird' && p.lowerThird && !p.tagRow) return 'tagTier';
	if (p.tagRow) return 'tagRow';
	throw new Error(`furniture: scene ${p.sceneId} has a topic tag but no place for it`);
};

/** True when scene k opens its segment (the previous non-beat span is another segment): its segment tag wipes in. */
export const opensSegmentAt = (staged: Staged, k: number): boolean => {
	for (let i = k - 1; i >= 0; i--) if (staged.spans[i].segment !== 'beat') return staged.spans[i].segment !== staged.spans[k].segment;
	return true;
};

/**
 * The topic tag of scene k at scene-local frame `local`: the scene's own from its first frame, a backdrop wipe
 * included (L3: the new picture is whole from local 0, so a tag never names one story over another story's picture).
 */
export const tagKeyAt = (staged: Staged, k: number, _local: number): TagLabelKey | null => staged.scenes[k].tag;

/** The planned scenes with their staging, as the Short's camera runs read them (one array per plan, so runs memoize). */
const withStaging = new WeakMap<PlannedScene[], RunScene[]>();
const runScenes = (staged: Staged, planned: PlannedScene[]): RunScene[] => {
	let out = withStaging.get(planned);
	if (!out) withStaging.set(planned, (out = planned.map((p, i) => ({...p, staging: staged.scenes[i]}))));
	return out;
};

/**
 * Landscape (C5): the one lower-third slot a headline scene keeps through all its camera runs, the narrowest of them
 * (every studio anchors its plates at one edge), so the headline never re-wraps on a cutaway (it did: two lines in
 * the single's 880 px plate, one line in the two-shot's 1300 px plate).
 */
export const scenePlate = (staged: Staged, planned: PlannedScene[], k: number): LowerThirdSlot | null => {
	const own = planned[k].slots?.lowerThird ?? null;
	const all = [own, ...shortRuns(staged.spans, runScenes(staged, planned), k).map((r) => r.slots?.lowerThird ?? null)].filter((x): x is LowerThirdSlot => x !== null);
	return all.length ? all.reduce((a, x) => (x.maxW < a.maxW ? x : a)) : null;
};

/**
 * What the furniture layer draws at composition frame `frame` (§7.2). `planned` is parallel to `staged.spans`
 * (ScenePlan satisfies PlannedScene). Null: podcast mode, no scene at this frame, or a camera without slots.
 */
export const placementAt = (sb: ShowStoryboard, staged: Staged, planned: PlannedScene[], frame: number, captions: boolean): FurniturePlacement | null => {
	if (!staged.news) return null;
	const span = spanAt(staged.spans, frame);
	if (!span) return null;
	const k = staged.spans.indexOf(span);
	const staging = staged.scenes[k];
	const plan = planned[k];
	if (!staging || !plan || staging.sceneId !== span.id) throw new Error(`furniture: staging and plan are not parallel to the spans at scene ${span.id}`);
	// C2 repair: a Short changes camera inside a scene (studio/opening.ts runs), and C3 a landscape news scene too
	// (studio/pacing.ts); each run takes its camera's slots (landscape: one tag-row home per studio, L4)
	const run = plan.cam.studio !== 'podcast' ? runAt(staged.spans, runScenes(staged, planned), k, frame - span.from) : null;
	const open = run?.kind === 'open';
	// a headline's plate stays up through a run whose camera has no lower-third slot (a Badger close-up, a Short's
	// board picture): it keeps the scene's own camera's slot, so the headline never drops mid-scene (T9 F3)
	const keepPlate = span.segment === 'headline' && !!run && !run.slots?.lowerThird && !!plan.slots?.lowerThird;
	const slots = run ? (keepPlate ? plan.slots : run.slots) : plan.slots;
	if (!slots) return null;
	const sc = sb.scenes[span.index];
	const vertical = plan.cam.format === 'vertical';
	const tagKey = tagKeyAt(staged, k, frame - span.from);
	const tag = tagKey ? showLabel(sb, tagKey) : null;
	const developing = staging.developing;
	// D9/D19: the lower third only on headline scenes; a vertical headline with `rekt` carries its title in the card
	// (before the card, in the opening beat, the lower third carries it)
	// (a cutaway or the picture run of another camera never carries the plate)
	// (landscape: the plate stays up through the scene's own cutaways, as a broadcast lower third does)
	const lower = span.segment === 'headline' && slots.lowerThird !== null && (!vertical || open || (!sc.rekt && (!run || run.kind === 'scene' || run.kind === 'picture')));
	const collapsed = !vertical && captions; // F4
	const developingRight = vertical && developing && slots.developingRight ? slots.developingRight : null;
	let mode: FurniturePlacement['mode'];
	if (lower && !collapsed) mode = 'lowerThird';
	else if (tag || (developing && !developingRight)) mode = 'tagRow';
	else mode = 'none';
	let headline: FurniturePlacement['headline'] = null;
	if (mode === 'lowerThird') {
		const text = str(sc, 'title');
		if (!text) throw new Error(`furniture: headline scene ${sc.id} has no onScreen.title for its lower third`);
		const publishers = scenePublishers(sb, sc);
		if (!publishers.length) throw new Error(`furniture: headline scene ${sc.id} cites no source, so its lower third would show a headline without its source`);
		headline = {text, publishers};
	}
	// vertical: the header row carries the tag (and DEVELOPING without a developingRight slot) under the lower third,
	// which has no tag tier
	const rowSlot = collapsed ? slots.tagRowCaptioned : slots.tagRow;
	const tagRow = mode === 'tagRow' || (mode === 'lowerThird' && vertical && (tag || (developing && !developingRight))) ? rowSlot : null;
	// vertical: the segment tag gives way to whatever the header row carries (the topic tag, or DEVELOPING when the
	// camera has no developingRight), since both sit at its left (§6.3); it needs a slot
	const segKey = newsSegmentTag(span.segment, sc, staging, sb.news?.stages);
	const segmentTagSlot = segKey && slots.segmentTag && !(vertical && tagRow) ? slots.segmentTag : null;
	return {
		sceneId: span.id,
		mode,
		tone: STUDIO_SPECS[staging.studio].furnitureTone, // F7
		tag,
		developing,
		headline,
		segmentTag: segmentTagSlot && segKey ? showLabel(sb, segKey) : null,
		lowerThird: mode === 'lowerThird' ? (vertical ? slots.lowerThird : scenePlate(staged, planned, k) ?? slots.lowerThird) : null,
		tagRow,
		developingRight,
		segmentTagSlot,
		// §8.3: the plate wipes in only where the headline opens its segment; a continuing headline is simply there
		// (the render's first scene is simply there: a Short never opens on a tag with no headline)
		plateEnterAt: mode === 'lowerThird' && k > 0 && opensSegmentAt(staged, k) ? PLATE_IN : null,
	};
};
