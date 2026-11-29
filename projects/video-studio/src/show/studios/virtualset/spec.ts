/**
 * The virtual set as a news studio (pure; SPEC §6.1-§6.3, D10, D11, D16). The look's own cameras and walls
 * (cameras.ts, walls.ts), unchanged, behind the studio contract:
 *  - camera(): the §6.2 table. Zoo's singles are `anchor` (graphic right: the bay is on his right, so zooL points and
 *    zooR is a substitute), Badger's are `badger`, the establishing two-shot is `wide` on the neutral backdrop and
 *    `two` while a story picture is up, the end screen is the new `wideL`, and every vertical intent takes `short`.
 *  - boxes(): the podcast box object itself where the card stays on the podcast's side; mirrored (with `from`
 *    flipped, so CardIn never slides across Zoo) where it flips; the §6.3 boxes for the headline meter and the red flag.
 *  - slots(): §6.3. Starting values the matrix (tests/studio-virtualset.test.ts) proved wrong are listed in
 *    SLOT_CHANGES, in studio units, with the rule that moved them.
 *  - problems(): the look's own geometry rules (its former tests/layout.test.ts, without the furniture rules), at
 *    rest and at the camera's push-in about its anchor: the wall is pushed in with the hosts, so the art-edge rule
 *    must hold pushed in too (D16).
 * Push-in (D16): every camera starts at 1; a camera runs at 1.03 only where the whole matrix passes with it.
 */
import type {Format, ShowSegment} from '../../types.ts';
import type {Box} from '../../diagram/layout.ts';
import type {ShotName} from '../../layout/shots.ts';
import {shotNames} from '../../layout/shots.ts';
import {SEGMENT_BOXES, type SegmentBoxes} from '../../layout/boxes.ts';
import {STAGE} from '../../layout/stage.ts';
import {tokenLightness} from '../../studio/checks.ts';
import type {CameraCtx, CameraSlots, CameraSpec, GraphicSide, StudioSpec, TopicId} from '../../studio/types.ts';
import {V_DEVELOPING, V_LANE, V_LOWER_THIRD, V_SEGMENT_TAG, V_TAG_ROW, vCardBoxes, vHostBoxes, verticalRole} from '../../studio/vertical.ts';
import {TOPIC_IDS} from '../../studio/types.ts';
import {CAMS, clearZone, DESK_GEOMETRY, type CamId} from './cameras.ts';
import {CITY, WALLS, type Wall} from './walls.ts';
import {BLEED_PAST, EDGE, HERO, HERO_ART, placeHero} from './backdrops/heroArt.ts';
import {placeCity, SETS, sunOf, towerTop} from './backdrops/neutralCity.ts';
import {CAPTION_LANE} from './graphics/lanes.ts';
import {T} from './tokens.ts';

type Pick = {id: CamId | 'full'; graphic: GraphicSide; point?: boolean; substitute?: boolean};

/** §6.2. Intents a format never asks for map to the nearest camera, flagged as substitutes, so camera() is total. */
const PICK: Record<Format, Record<ShotName, Pick>> = {
	landscape: {
		wide: {id: 'two', graphic: null}, // `wide` on the neutral backdrop (camera())
		zooR: {id: 'anchor', graphic: 'right', substitute: true},
		zooL: {id: 'anchor', graphic: 'right', point: true},
		badgerR: {id: 'badger', graphic: 'right', substitute: true},
		badgerC: {id: 'badger', graphic: null},
		wideL: {id: 'wideL', graphic: null},
		none: {id: 'full', graphic: null},
		two: {id: 'two', graphic: null, substitute: true},
		zoo: {id: 'anchor', graphic: 'right', substitute: true},
		badger: {id: 'badger', graphic: null, substitute: true},
	},
	vertical: {
		two: {id: 'short', graphic: null},
		zoo: {id: 'short', graphic: null, substitute: true},
		badger: {id: 'short', graphic: null, substitute: true},
		none: {id: 'board', graphic: null},
		wide: {id: 'short', graphic: null, substitute: true},
		zooR: {id: 'short', graphic: null, substitute: true},
		zooL: {id: 'short', graphic: null, substitute: true},
		badgerR: {id: 'short', graphic: null, substitute: true},
		badgerC: {id: 'short', graphic: null, substitute: true},
		wideL: {id: 'short', graphic: null, substitute: true},
	},
};

/**
 * D16 push-in per camera, raised to 1.03 only where the matrix passes with it. `two`, `anchor`, `short` and `wideL`
 * stay at 1: pushed in, the story object ends closer than EDGE to the frame edge. `badger` stays at 1: its outline
 * would reach 6.13 px.
 */
export const PUSH: Record<CamId, number> = {wide: 1.03, two: 1, anchor: 1, badger: 1, short: 1, shortZoo: 1, board: 1, wideL: 1};

/**
 * D20: cameras whose story picture is seen. `wide` has no bay (the open shows NEUTRAL only, and is used only on the
 * neutral backdrop); `wideL`'s bay is always under the end card.
 */
export const FRAMES_HERO: Record<CamId, boolean> = {wide: false, two: true, anchor: true, badger: true, short: true, shortZoo: true, board: true, wideL: false};

const NO_DRESSING = {logo: false, onAir: false} as const;

const full = (format: Format, intent: ShotName, substitute: boolean): CameraSpec => ({
	studio: 'virtualset',
	format,
	intent,
	id: 'full',
	S: 1,
	tx: 0,
	ty: 0,
	cast: [],
	badgerGround: STAGE[format].badger,
	push: 1,
	pushAnchor: {x: 0, y: 0},
	graphic: null,
	point: false,
	full: true,
	framesHero: false,
	dressing: NO_DRESSING,
	substitute,
});

/** C2: a vertical scene's role (studio/vertical.ts) overrides the intent's pick: cards on the board, headlines on Zoo. */
const verticalPick = (intent: ShotName, ctx: CameraCtx | undefined): Pick => {
	const p = PICK.vertical[intent];
	if (!ctx) return p;
	const role = verticalRole(intent, ctx);
	if (role === 'board') return p.id === 'board' ? p : {id: 'board', graphic: null, substitute: true};
	if (role === 'headline') return {id: 'shortZoo', graphic: null, substitute: true};
	return p.id === 'board' ? {id: 'short', graphic: null, substitute: true} : p;
};

export const vsCamera = (format: Format, intent: ShotName, topic: TopicId, ctx?: CameraCtx): CameraSpec => {
	const p = format === 'vertical' ? verticalPick(intent, ctx) : PICK[format][intent];
	if (p.id === 'full') return full(format, intent, !!p.substitute);
	const id: CamId = p.id === 'two' && intent === 'wide' && topic === 'neutral' ? 'wide' : p.id;
	const c = CAMS[id];
	return {
		studio: 'virtualset',
		format,
		intent,
		id,
		S: c.S,
		tx: c.tx,
		ty: c.ty,
		cast: c.cast,
		badgerGround: STAGE[format].badger,
		push: PUSH[id],
		pushAnchor: c.at,
		graphic: format === 'vertical' ? null : p.graphic,
		point: !!p.point,
		full: false,
		framesHero: FRAMES_HERO[id],
		dressing: NO_DRESSING,
		substitute: !!p.substitute,
	};
};

// --- boxes (§6.3)

const L = SEGMENT_BOXES.landscape;
const V = SEGMENT_BOXES.vertical;
/** The headline's Rekt Meter on Zoo's right, under the segment tag, above the lower third's row. */
const METER: SegmentBoxes = {card: {x: 1000, y: 138, w: 824, h: 598}, source: {x: 1000, y: 748, w: 824, h: 44}, from: 'right'};
/**
 * C4 (L5): every card on Zoo's single, with its source line, ends above the channel mark at the band's right end
 * (bandMarkBox, from y 858), so the mark stays up on the singles as on board B (the explainer and the desk card ran to
 * y 950 and their source lines to 1010, and the mark gave way for the whole scene).
 */
const ANCHOR_CARD: SegmentBoxes = {card: {x: 1000, y: 138, w: 824, h: 660}, source: {x: 1000, y: 810, w: 824, h: 44}, from: 'right'};
/** The red flag on Badger's right (the bay side): 634 px wide, the narrowest card (K1). */
const RED_FLAG: SegmentBoxes = {card: {x: 1190, y: 138, w: 634, h: 700}, source: {x: 1190, y: 850, w: 634, h: 44}, from: 'right'};
/** C2, vertical: every card is the one full card on the board; the hosts' cameras carry only the kicker and chip. */
const V_BOARD = Object.fromEntries(Object.entries(V).map(([seg, b]) => [seg, vCardBoxes(seg as ShowSegment, b.source !== null)])) as Record<ShowSegment, SegmentBoxes>;
const V_HOSTS = Object.fromEntries(Object.entries(V).map(([seg, b]) => [seg, vHostBoxes(seg as ShowSegment, b.from)])) as Record<ShowSegment, SegmentBoxes>;

/** The two-shots' cold-open kicker (and sign-off button chip) bottom right: the tag row holds the desk band's left. */
export const KICKER_RIGHT: SegmentBoxes = {card: {x: 1264, y: 930, w: 560, h: 72}, source: null, from: 'right'};

const vsBoxes = (format: Format, seg: ShowSegment, cam: CameraSpec): SegmentBoxes => {
	if (format === 'vertical') return cam.full ? V[seg] : cam.id === 'board' ? V_BOARD[seg] : V_HOSTS[seg];
	if ((cam.id === 'wide' || cam.id === 'two') && seg === 'coldOpen') return KICKER_RIGHT;
	if (cam.id === 'anchor') {
		if (seg === 'headline') return METER;
		// the podcast draws these left of a zooR Zoo; here Zoo is on the left, so they move right
		// C3: a hosted Scam of the Week staged here (a studio override) takes the desk card's place
		if (seg === 'correction' || seg === 'desk' || seg === 'scamOfTheWeek' || seg === 'howItWorked' || seg === 'zooOneFix') return ANCHOR_CARD;
	}
	if (cam.id === 'badger' && seg === 'badgerRedFlag') return RED_FLAG;
	return L[seg];
};

// --- slots (§6.3)

/**
 * Where §6.3's starting values were changed (studio units, px) and why:
 *  - wide/two/anchor lowerThird.y 1010 -> 1026: the tallest lower third (242 px) would start on the desk top's silver
 *    surface in `wide` (top 768, surface ends at 772.3); at 1026 it starts at 784, on the slate edge, in all three.
 *  - wide tagRow/tagRowCaptioned.maxW 900 -> 880: at 900 the row starts at x 924, inside Zoo's clear zone (to 943.7).
 *  - wide/two segmentTag {96, 54, 800} -> null: no news segment draws a segment tag on a two-shot (§7.1), and at
 *    y 54-114 it would enter Zoo's clear zone in `two` (from y 108.9) and in `wide` pushed in (from y 106.9).
 *  - short lowerThird source right, sourceMaxW 440 -> source left, sourceMaxW 972: a 400 px text box cannot hold a
 *    40-character publisher at the 24 px floor (T5b probe), and attribution is never shortened (F3, F5). Left-aligned
 *    under the plate the tier spans y 746-790, which ends above Zoo's clear zone (from y 804.8).
 */
export const SLOT_CHANGES = [
	'wide/two/anchor lowerThird.y 1010 -> 1026 (lower third on the desk top in wide)',
	'wide tagRow.maxW 900 -> 880 (Zoo clear zone)',
	'wide/two segmentTag -> null (never drawn on a two-shot; Zoo clear zone)',
	'short lowerThird source right 440 -> left 972 (the source tier must hold a 40-character publisher)',
	'wide/two tagRow {1824, 54, right} -> {96, 922, left, stack up} and the kicker to the right {1264, 930} (repair round 1: one tag place on the desk band, as anchor and badger)',
	'round 3 (L4): one tag-row home for every camera (wideL included), captions on or off: {96, 784, 880, left} (was {96, 922} with stack up; captioned {1824, 54} or {96, 784}); the lower thirds hang from it (edge top at 784; were edge bottom at 1026, the same tallest top)',
	'round C2 (Shorts redesign, studio/vertical.ts): short S 1.15 -> 1.3 (Zoo at x 174, desk top 1300; was the pair centred at {540, 1138}); the picture top right (bay x 482-1054, y 330-720; was above both anchors, x 446-1054, base 548); its lower third {54,596,top,972} -> none (the headline takes shortZoo); caption lane CAPTION_BAND (1312) -> V_LANE {130,1348,820,188}',
	'round C2: new shortZoo (S 1.45, Zoo at x 188, desk top 1296): lower third {54,300,top,972} under the header strip, the picture beside Zoo (bay x 531-1054, y 518-1000)',
	'round C2: new board (no hosts, S 1.3): the picture large (bay x 106-1054, y 380-1000), for every card scene and the full-frame intent; every vertical card is V_CARD {54,300,972,820} + source {54,1132,972,44} (was V_TWO on the two-shot, V_FULL full frame on the plain ground)',
	'C2 repair (L5): the vertical desk top 1300 (1296 on shortZoo) -> 1240 in every Short camera, so the teal-ruled band starts by y 1362 and carries the channel mark (BAND_MARK_V: right-aligned at x 950, 30 px tall, 4 px under the band top); the Short caption lane V_LANE {130,1348,820,188} -> LANE_V {130,1397,820,139} under it; the pictures and ground stripes 60 px higher (short bay base 720 -> 660, shortZoo and board 1000 -> 940)',
	"C2 repair 2 (art check, all Shorts): short S 1.3 -> 1.42 (Zoo's head 205 -> 224 px, NEWS_V_TWO_BAND), Zoo at x 174 -> 180, desk top stays 1240 (the band and its lane); the bay {482-1054, 330-660} -> {520-1054, 306-620} (right of Zoo's zone, x 502, above Badger's, y 629), horizon 630 -> 590, stripes [640,670],[1120,1242] -> [600,640],[1100,1242], sun x 900 -> 965 (at 1.42 it stood within two head widths over Badger's head); shortZoo stays 1.45 (at 1.55 his zone would reach the plate)",
	"C2 repair 2: the teal-ruled slate band ends at BAND_END_V 1552 (16 px under the caption lane) and the studio floor (T.ground) runs on below it (was slate to the frame's foot: 600 px of flat black between caption pages)",
	'C2 repair 2: the red flag and the One Fix cards sized to their one line: V_CARD {54,300,972,820} -> {54,300,972,560}, source at 872 (studio/vertical.ts V_CARD_H)',
	'round C4 (L5): anchor cards (desk, correction, Scam of the Week: RIGHT {1000,138,824,812} + source y 966; howItWorked {1000,138,824,812} + source 966; zooOneFix {1000,180,824,660} + source 856) -> ANCHOR_CARD {1000,138,824,660} + source {1000,810,824,44}, so the channel mark (from y 858) stays up on the single',
] as const;

/** L4: the one landscape tag-row home of the virtual set: on the lower band's slate edge, bottom left (as board B). */
export const HOME_ROW = {x: 96, y: 784, maxW: 880, align: 'left'} as const;

const LANE_L = CAPTION_LANE.landscape;
/**
 * C2 repair: the virtual set's Short caption lane starts lower than the shared V_LANE (1348): its desk is higher
 * (cameras.ts, top 1240), the teal-ruled band starts by y 1362 and carries the channel mark (bandMarkBox) above the
 * lane. 139 px still holds two caption lines at the 44 px floor in every supported language (hi lines are 1.16 x: 138.3).
 */
export const LANE_V: Box = {x: V_LANE.x, y: 1397, w: V_LANE.w, h: 1536 - 1397};
/** C2 repair 2: a Short's teal-ruled band ends here (16 px under the lane's foot); the studio floor runs on below it. */
export const BAND_END_V = 1552;

const SLOTS: Record<CamId | 'fullL' | 'fullV', CameraSlots | null> = {
	wide: {
		lowerThird: {x: 96, y: HOME_ROW.y, edge: 'top', maxW: 1196, sourceAlign: 'left', sourceMaxW: 1196},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: null,
		captions: LANE_L,
	},
	two: {
		lowerThird: {x: 96, y: HOME_ROW.y, edge: 'top', maxW: 1196, sourceAlign: 'left', sourceMaxW: 1196},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: null,
		captions: LANE_L,
	},
	anchor: {
		lowerThird: {x: 96, y: HOME_ROW.y, edge: 'top', maxW: 880, sourceAlign: 'left', sourceMaxW: 880},
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 1000, y: 54, maxW: 824},
		captions: LANE_L,
	},
	badger: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: {x: 1190, y: 54, maxW: 634},
		captions: LANE_L,
	},
	// the end card (x from 1032) never meets the home row
	wideL: {
		lowerThird: null,
		tagRow: HOME_ROW,
		tagRowCaptioned: HOME_ROW,
		developingRight: null,
		segmentTag: null,
		captions: LANE_L,
	},
	short: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	// the plate ends at y 494, above Zoo's clear zone (from y 551)
	shortZoo: {lowerThird: V_LOWER_THIRD, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	board: {lowerThird: null, tagRow: V_TAG_ROW, tagRowCaptioned: V_TAG_ROW, developingRight: V_DEVELOPING, segmentTag: V_SEGMENT_TAG, captions: LANE_V},
	fullL: {
		lowerThird: null,
		tagRow: {x: 1824, y: 54, maxW: 900, align: 'right'},
		tagRowCaptioned: {x: 1824, y: 54, maxW: 900, align: 'right'},
		developingRight: null,
		segmentTag: {x: 96, y: 54, maxW: 800},
		captions: LANE_L,
	},
	fullV: {
		lowerThird: null,
		tagRow: {x: 54, y: 204, maxW: 500, align: 'left'},
		tagRowCaptioned: {x: 54, y: 204, maxW: 500, align: 'left'},
		developingRight: {right: 1026, y: 204, maxW: 440},
		segmentTag: {x: 54, y: 204, maxW: 500},
		captions: LANE_V,
	},
};

const slotKey = (format: Format, cam: CameraSpec): keyof typeof SLOTS => (cam.full ? (format === 'landscape' ? 'fullL' : 'fullV') : (cam.id as CamId));

// --- the look's geometry rules

const wallOf = (cam: CameraSpec): Wall => WALLS[cam.id as CamId];

/** Screen y where the desk's silver top ends (the slate edge starts): landscape furniture stays below it (T2 (5)). */
export const deskSurfaceBottom = (cam: CameraSpec): number => cam.ty + (STAGE[cam.format].deskTop + DESK_GEOMETRY.surface) * cam.S;

const r1 = (n: number) => n.toFixed(1);

const vsProblems = (format: Format, cam: CameraSpec, topic: TopicId): string[] => {
	const out: string[] = [];
	if (cam.full) return out;
	const c = CAMS[cam.id as CamId];
	const wall = wallOf(cam);
	const where = `virtualset/${format}/${cam.id}/${topic}`;
	const pa = cam.pushAnchor;
	const ks = cam.push > 1 ? [1, cam.push] : [1];
	const px = (x: number, k: number) => pa.x + (x - pa.x) * k;
	const py = (y: number, k: number) => pa.y + (y - pa.y) * k;
	const at = (k: number) => (k > 1 ? ' (pushed in)' : '');
	const zones = Object.values(c.heads).map(clearZone);
	const hits = (a: {x0: number; x1: number; y0: number; y1: number}, z: {x: number; y: number; w: number; h: number}) => a.x0 < z.x + z.w && z.x < a.x1 && a.y0 < z.y + z.h && z.y < a.y1;

	// the story object: whole, inside its bay, outside every clear zone, standing on the ground
	if (topic !== 'neutral' && wall.bay) {
		const bay = wall.bay;
		const art = HERO_ART[topic];
		const p = placeHero(bay, art, c.W);
		for (const k of ks) {
			if (art.bleed === undefined) {
				const end = px(p.rect.x1, k);
				if (end > c.W - EDGE + 0.01) out.push(`${where}: the story object ends ${r1(c.W - end)} px from the frame edge${at(k)} (needs ${EDGE})`);
			} else {
				const kept = px(p.x + art.x1 * p.k, k);
				if (kept > c.W - EDGE + 0.01) out.push(`${where}: the kept part of the story object ends ${r1(c.W - kept)} px from the frame edge${at(k)} (needs ${EDGE})`);
				if (px(p.bleedEnd!, k) < c.W + BLEED_PAST) out.push(`${where}: the bleeding slab ends at ${r1(px(p.bleedEnd!, k))}${at(k)}, it must pass ${c.W + BLEED_PAST}`);
			}
			if (py(p.rect.y0, k) < c.safe.top) out.push(`${where}: the story object's top ${r1(py(p.rect.y0, k))} is above the safe area${at(k)}`);
		}
		if (p.rect.x0 < bay.x0 - 0.01) out.push(`${where}: the story object starts left of its bay`);
		if (p.rect.y0 < bay.top - 0.01) out.push(`${where}: the story object's top ${r1(p.rect.y0)} is above its bay (${bay.top})`);
		for (const post of wall.posts) if (p.rect.x0 < post + 5 + 12) out.push(`${where}: the story object touches the post at ${post}`);
		for (const z of zones) if (hits(p.rect, z)) out.push(`${where}: the story object enters a face's clear zone`);
		if (!(bay.base > wall.horizon && p.rect.y1 < wall.sill)) out.push(`${where}: the story object's ground line is not on the ground plane`);
		if (p.k < 0.5) out.push(`${where}: the story object's scale ${p.k.toFixed(2)} is too small to read`);
		if (p.k * HERO.h <= 300) out.push(`${where}: the story picture is under 300 px tall`);
	}

	// NEUTRAL: at least 3 towers, inside the frame (pushed in too) and out of the calm ranges; the sun never behind a head
	if (topic === 'neutral') {
		const towers = placeCity(wall);
		if (towers.length < 3) out.push(`${where}: a city needs at least 3 towers (${towers.length})`);
		const minTop = format === 'vertical' ? c.safe.top : 16;
		for (const t of towers) {
			for (const k of ks) if (py(towerTop(wall, t), k) < minTop) out.push(`${where}: tower ${t.set}${t.i} tops out at ${py(towerTop(wall, t), k).toFixed(0)}${at(k)}`);
			for (const z of zones) if (hits({x0: t.x, x1: t.x + t.w, y0: towerTop(wall, t), y1: wall.horizon}, z)) out.push(`${where}: tower ${t.set}${t.i} stands in a clear zone`);
		}
		const sun = sunOf(wall);
		if (sun) {
			const disc = {x0: sun.x - sun.r, x1: sun.x + sun.r, y0: sun.y - sun.r, y1: sun.y + sun.r};
			for (const h of Object.values(c.heads)) {
				const grown = {x: h.x - 0.25 * h.w, y: h.y - 2 * h.w, w: 1.5 * h.w, h: 1e4};
				if (hits(disc, grown)) out.push(`${where}: the sun stands behind a head`);
			}
			// only the centred open keeps the sun between the two anchors
			if (cam.id !== 'wide') for (const z of zones) if (hits(disc, z)) out.push(`${where}: the sun is inside a clear zone`);
			for (const t of towers) if (!(t.x + t.w <= disc.x0 || t.x >= disc.x1)) out.push(`${where}: a tower covers the sun`);
			for (const post of wall.posts) if (Math.abs(post - sun.x) <= sun.r + 12) out.push(`${where}: a post cuts the sun`);
		} else if (wall.bay) out.push(`${where}: no room for the sun`);
		if (cam.id === 'wide' && wall.sunX !== c.at.x) out.push(`${where}: the open's sun is not between the anchors`);
		if (Math.max(...SETS.a.map((t) => t.h), ...SETS.b.map((t) => t.h)) > CITY.towerMax) out.push(`${where}: a tower is taller than ${CITY.towerMax}`);
	}

	// the wall: posts and the far city stay out of the faces; light behind Zoo
	for (const post of wall.posts) for (const [a, b] of wall.calm) if (!(post + 5 <= a || post - 5 >= b)) out.push(`${where}: post ${post} stands in a calm range`);
	const zoo = c.heads.zoo;
	if (zoo && format === 'landscape') {
		if (!(wall.horizon > zoo.y + zoo.h && wall.horizon < wall.sill)) out.push(`${where}: the horizon crosses Zoo's head`);
		if (!(wall.horizon - 22 * wall.S > zoo.y + zoo.h + 22 * c.S)) out.push(`${where}: the far city's roofline is at neck height`);
	}
	if (!wall.lightBands.every(([a, b]) => b > a && a >= wall.horizon)) out.push(`${where}: a ground band starts above the horizon`);
	if (format === 'vertical')
		for (const h of Object.values(c.heads))
			for (const [a, b] of wall.lightBands) for (const y of [a, b]) if (!(y < h.y - 30 || y > h.y + h.h + 10)) out.push(`${where}: a ground stripe edge at ${y} runs through a face`);
	return out;
};

// --- CV4b: what the backdrop shows behind Zoo's torso

/** Zoo's torso in stage units: the rig's shoulder width (246, manifest proportions), from his chin down to the desk top. */
export const ZOO_TORSO = {x: -123, y: -739, w: 246, h: 194} as const;

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/**
 * The palette token the backdrop shows at screen point (x, y) of this camera (no push: the push-in scales the hosts
 * and the wall together). Story objects and towers count as their darkest token (T.ink); clouds and the far city
 * count as what lies under them or as the ground tone, so the answer is never lighter than the picture.
 */
export const backdropTokenAt = (cam: CameraSpec, topic: TopicId, x: number, y: number, wall: Wall = wallOf(cam)): string => {
	if (y > wall.sill) return T.slate; // the desk
	for (const post of wall.posts) if (Math.abs(x - post) <= 5) return T.ink;
	if (topic !== 'neutral' && wall.bay) {
		const r = placeHero(wall.bay, HERO_ART[topic], wall.W).rect;
		if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return T.ink;
	}
	if (topic === 'neutral') for (const t of placeCity(wall)) if (x >= t.x && x <= t.x + t.w && y >= towerTop(wall, t) && y <= wall.horizon + 6) return T.ink;
	if (y >= wall.horizon) return wall.lightBands.some(([a, b]) => y >= a && y <= b) ? T.sky : T.ground;
	if (wall.horizon - y <= 92 * wall.S) return T.ground; // the far city's tallest block
	const sun = topic === 'neutral' ? sunOf(wall) : null;
	if (sun && inEllipse(x, y, sun.x, sun.y, sun.r, sun.r)) return T.light;
	const rx = Math.max(wall.W, 1400);
	if (inEllipse(x, y, wall.glowX, wall.horizon, rx, 290 * wall.S)) return T.sky;
	if (inEllipse(x, y, wall.glowX, wall.horizon, rx * 1.04, 388 * wall.S)) return T.ground;
	return T.dusk;
};

/** CV4b: every backdrop token behind Zoo's torso keeps L* >= 60 (sampled on a 9 x 5 grid). [] = clean. */
export const torsoProblems = (cam: CameraSpec, topic: TopicId, wall: Wall = wallOf(cam)): string[] => {
	if (cam.full || !cam.cast.includes('zoo')) return [];
	const found = new Map<string, number>();
	let n = 0;
	for (let i = 0; i <= 8; i++)
		for (let j = 0; j <= 4; j++) {
			const x = cam.tx + (ZOO_TORSO.x + (ZOO_TORSO.w * i) / 8) * cam.S;
			const y = cam.ty + (ZOO_TORSO.y + (ZOO_TORSO.h * j) / 4) * cam.S;
			n++;
			const tk = backdropTokenAt(cam, topic, x, y, wall);
			if (tokenLightness(tk) < 60) found.set(tk, (found.get(tk) ?? 0) + 1);
		}
	return [...found].map(([tk, count]) => `virtualset/${cam.format}/${cam.id}/${topic}: Zoo's torso stands in front of ${tk} (L* ${tokenLightness(tk).toFixed(1)}) at ${count} of ${n} points (CV4b keeps L* >= 60)`);
};

/**
 * L5: the channel mark ("Zoodger News", the render's channelName) at the right end of the lower band, as board B:
 * landscape studio cameras (a Short's: BAND_MARK_V). Right edge 1824, a 56 px row centred 88 px below the
 * band's top edge (the desk front), so it clears the tag-row home and the lower third (x to 1292) on the left and the
 * kicker or sign-off chip (from y 930) below. It is a desk sign that gives way where a card, its source line, a
 * furniture row or a chip covers it (signsYield 'overlap', furniture/rules.ts markShown).
 */
export const BAND_MARK = {right: 1824, w: 420, h: 56, below: 88} as const;
/**
 * C2 repair (L5), a Short: the mark right-aligned at x 950 (out of the buttons column), 30 px tall, 4 px under the
 * band's top edge, above the caption lane (LANE_V, from 1397). Always drawn: no card, plate or caption reaches it.
 */
export const BAND_MARK_V = {right: 950, w: 420, h: 30, below: 4} as const;
export const bandMarkBox = (cam: CameraSpec): Box | null => {
	if (cam.full) return null;
	const top = cam.ty + (STAGE[cam.format].deskTop + DESK_GEOMETRY.surface + DESK_GEOMETRY.edge) * cam.S;
	if (cam.format === 'vertical') return {x: BAND_MARK_V.right - BAND_MARK_V.w, y: Math.round(top + BAND_MARK_V.below), w: BAND_MARK_V.w, h: BAND_MARK_V.h};
	// a low desk (the Badger close-up) keeps the mark inside SAFE, above the review badges' band
	return {x: BAND_MARK.right - BAND_MARK.w, y: Math.min(Math.round(top + BAND_MARK.below - BAND_MARK.h / 2), 1026 - BAND_MARK.h), w: BAND_MARK.w, h: BAND_MARK.h};
};

export const virtualsetSpec: StudioSpec = {
	id: 'virtualset',
	topics: TOPIC_IDS,
	badgerGround: {landscape: STAGE.landscape.badger, vertical: STAGE.vertical.badger},
	furnitureTone: 'onDark',
	cameras: (format) => {
		const out: CameraSpec[] = [];
		for (const intent of shotNames(format))
			for (const topic of ['neutral', 'hack'] as const) {
				const cam = vsCamera(format, intent, topic);
				if (!out.some((o) => o.intent === cam.intent && o.id === cam.id)) out.push(cam);
			}
		// C2: the Zoo single a Short's headline takes (no intent routes there without the scene)
		if (format === 'vertical') out.push(vsCamera(format, 'two', 'neutral', {seg: 'headline', topic: 'neutral', hasCard: false}));
		return out;
	},
	camera: (format, intent, ctx) => vsCamera(format, intent, ctx.topic, ctx),
	boxes: vsBoxes,
	slots: (format, cam) => SLOTS[slotKey(format, cam)],
	captionBand: (format) => (format === 'vertical' ? LANE_V : CAPTION_LANE[format]),
	// the landscape mark is a desk sign that gives way only where it is covered (C3: it gave way to every lower third
	// and card, so the episode never showed it); the Short's is always up (L5)
	signBoxes: (_format, cam) => {
		const b = cam.format === 'landscape' ? bandMarkBox(cam) : null;
		return b ? [b] : [];
	},
	signsYield: 'overlap',
	problems: vsProblems,
};

/** For the layers: the wall a camera draws (null for full-frame). */
export const wallFor = (cam: CameraSpec): Wall | null => (cam.full ? null : wallOf(cam));
export type {Box};
