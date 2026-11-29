/**
 * The one vertical (Short, 1080 x 1920) grid of the three news studios (pure; round C2). Every news studio's Short
 * cameras share these screen numbers, so a cut from one studio's Short camera to another's keeps the header strip,
 * the headline plate, the card and the caption lane in the same place:
 *
 *   y 204-288    the header strip: the topic tag and DEVELOPING side by side from the left, one row, one place (L4;
 *                round D: DEVELOPING was at the right edge, 600 px from its tag)
 *   y 300-494    the lower third (headline plate + source), only on the Zoo single (`shortZoo`) a headline scene takes
 *   y 300-1176   the full card of every card scene (one treatment: the `board` camera, the studio's wall around it)
 *   y ~1300      the desk top; the desk's dark band (slab, console lip, teal-ruled band) ends by y 1381 (70-72%)
 *   y 1362-1536  the caption lane, 16 px under that band, inside the Shorts safe area (bottom 384 px are the player's):
 *                the newsroom's from 1362; the ops desk's and the virtual set's from 1397, under the channel mark (L5)
 *
 * C2 repair: a Short whose first scene has a card opens on the hosts (studio/opening.ts), and each studio keeps its
 * identity in every camera (ops icon column, newsroom windows, lamps and ON AIR, the channel mark on every desk).
 * C2 repair 2 (art check): the two-shots carry the hosts about 1.4x the round-3 size (NEWS_V_TWO_BAND); a Short
 * changes camera inside a scene (studio/opening.ts runs) so no card stays up 7 s without the hosts and the Short ends
 * on them; the red flag and One Fix cards are sized to their one line (V_CARD_H). With the hosts in shot the story
 * picture keeps to the corner the two faces' clear zones leave (CV4c: one head width), 43-46% of the width; it is
 * shown large (75-80%) on the board, held V_HERO_HOLD frames before every card and on a long hosts scene's cutaway.
 *
 * Which camera a vertical scene takes (verticalRole): a scene with a card (the cold-open kicker and, C4, the cards named
 * after a host excepted) and a full-frame intent take the studio's `board` (no hosts: the story picture large on the wall, held before the card
 * by D20, then the card over it); a headline without a card takes the Zoo single (the lower third needs the room above
 * Zoo's clear zone, and the landscape headline is a Zoo single too); everything else keeps the hosts' cameras.
 */
import type {Box} from '../diagram/layout.ts';
import type {SegmentBoxes} from '../layout/boxes.ts';
import type {ShotName} from '../layout/shots.ts';
import type {ShowSegment} from '../types.ts';
import type {CameraCtx, DevelopingRightSlot, LowerThirdSlot, SegmentTagSlot, TagRowSlot} from './types.ts';

/**
 * The header strip: the tag row from the left, full width. Round D (round C's open art and standards finding, L4): the
 * category tag and DEVELOPING sit side by side in this one row (was maxW 500 with DEVELOPING alone at the right edge,
 * V_DEVELOPING, about 600 px away). No Short camera has a developingRight slot any more.
 */
export const V_TAG_ROW: TagRowSlot = {x: 54, y: 204, maxW: 972, align: 'left'};
/** Before round D: DEVELOPING alone at the header row's right. Kept for the furniture probe's old-layout cases; no camera uses it. */
export const V_DEVELOPING: DevelopingRightSlot = {right: 1026, y: 204, maxW: 440};
export const V_SEGMENT_TAG: SegmentTagSlot = {x: 54, y: 204, maxW: 500};

/** The headline plate and its source, under the header strip, full width (the Zoo single's clear zone starts lower). */
export const V_LOWER_THIRD: LowerThirdSlot = {x: 54, y: 300, edge: 'top', maxW: 972, sourceAlign: 'left', sourceMaxW: 972};

/** Round C's caption lane (16 px under a desk slab that ended by 1346; the podcast's Short lane). News Shorts use V_LANE_D. */
export const V_LANE: Box = {x: 130, y: 1362, w: 820, h: 174};
/** Round D: the one news Short caption lane, 16 px under a desk that ends by y 1381 (newsroom, ops desk, virtual set). */
export const V_LANE_D: Box = {x: 130, y: 1397, w: 820, h: 139};
/**
 * The desk top ends by this y in every vertical news studio camera (the lane starts 16 px under it). Round D: 1346 ->
 * 1381 for the newsroom (the desk sits lower in the phone frame, round C's open art finding); the ops desk and the
 * virtual set already ended theirs by 1381.
 */
export const V_DESK_LINE = 1381;

/** The one full-card treatment: every card of a Short, any segment, any studio (the source line under it). */
export const V_CARD: Box = {x: 54, y: 300, w: 972, h: 820};
export const V_CARD_SOURCE: Box = {x: 54, y: 1132, w: 972, h: 44};
/**
 * C2 repair 2: a card is sized to what it holds, from the same top and width (one treatment): the red flag and the One
 * Fix hold one line under their segment label, so they end at y 860 (the board's wall shows under them).
 */
export const V_CARD_H: Partial<Record<ShowSegment, number>> = {badgerRedFlag: 560, zooOneFix: 560};
export const vCardBoxes = (seg: ShowSegment, withSource: boolean): SegmentBoxes => {
	const h = V_CARD_H[seg] ?? V_CARD.h;
	const card = h === V_CARD.h ? V_CARD : {...V_CARD, h};
	return {card, source: withSource ? {...V_CARD_SOURCE, y: card.y + h + 12} : null, from: 'top'};
};
/** The cold-open kicker and the sign-off button chip on the hosts' cameras: under the header strip, above every face. */
export const V_KICKER: Box = {x: 54, y: 300, w: 972, h: 80};
/** A source line on a hosts' camera (a scene without a card that cites one): under the kicker's place. */
export const V_HOST_SOURCE: Box = {x: 54, y: 392, w: 972, h: 44};
/**
 * C4: the cards named after a host (Badger's red flag, Zoo's one fix) go over the hosts' camera, so the named host stays
 * in the lower part of the frame (on the board they filled the frame with no host in shot). The card stands in the
 * upper right, over the story picture's corner: right of Zoo's face clear zone (it ends by x 536 in every studio's
 * two-shot and Zoo single) and above Badger's (from y 872), its source line too; the header strip stays clear above it.
 */
export const V_HOST_CARD_SEGS: ReadonlySet<ShowSegment> = new Set(['badgerRedFlag', 'zooOneFix']);
export const V_HOST_CARD: Box = {x: 560, y: 300, w: 466, h: 500};
/** The boxes of a segment on the hosts' cameras: the cold open's kicker, or (C4) a host-named card; nothing else. */
export const vHostBoxes = (seg: ShowSegment, from: SegmentBoxes['from']): SegmentBoxes =>
	V_HOST_CARD_SEGS.has(seg)
		? {card: V_HOST_CARD, source: {x: V_HOST_CARD.x, y: V_HOST_CARD.y + V_HOST_CARD.h + 12, w: V_HOST_CARD.w, h: V_CARD_SOURCE.h}, from: 'top'}
		: {card: V_KICKER, source: seg === 'coldOpen' ? null : V_HOST_SOURCE, from};

/** The vertical camera a news scene takes (see the file comment). */
export type VerticalRole = 'board' | 'headline' | 'hosts';
export const verticalRole = (intent: ShotName, ctx: CameraCtx): VerticalRole => {
	if (intent === 'none') return 'board';
	if (ctx.hasCard && V_HOST_CARD_SEGS.has(ctx.seg)) return 'hosts';
	if (ctx.hasCard && ctx.seg !== 'coldOpen') return 'board';
	return ctx.seg === 'headline' ? 'headline' : 'hosts';
};

/** The Short's channel mark (studio/ShortMark.tsx): right edge (px) and text size; the square and gap follow the virtual set's. */
export const SHORT_MARK = {right: 950, size: 26, sq: 12, gap: 10, maxW: 420} as const;
