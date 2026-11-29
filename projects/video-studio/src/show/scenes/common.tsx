/**
 * Shared scene plumbing: the scene context, the camera stage for the scene's shot (characters from the global
 * performance plan), card entry, and the per-scene source line.
 *  - The stage is the scene's staged studio seen through its planned camera (studio/StudioStage.tsx); a full-frame
 *    camera draws the studio's flat ground (the podcast set: nothing, the root ground as before).
 *  - Card boxes come from the studio (spec.boxes); the podcast set returns today's boxes by reference.
 *  - A held scene (plan cardEnterAt, D20) keeps its card and its source line off until the card enters (sourceLinePlan).
 */
import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {Format, Lang, ShowScene, ShowSegment, ShowStoryboard} from '../types';
import type {TimelineScene} from '../../episode/types';
import type {ShowSpan} from '../timing';
import {badgerStateAt, buttonChipBox, cardEntrySide, cardStatic, heroCoveredFrom, planRunAt, pushAt, sourceLinePlan, sourceLineUp, wipeBarShown, zooStateAt, type ShowPlan} from '../perf/plan';
import {FRAME} from '../layout/shots';
import type {SegmentBoxes} from '../layout/boxes';
import {Enter, SourceLine, type Box, type From} from '../graphics/parts';
import {scenePublishers} from '../sources';
import {showLabel} from '../ui';
import {newsSegmentTag, str} from '../segments';
import type {CameraSpec, SceneStaging, SetFrame, Staged} from '../studio/types';
import {STUDIO_SPECS} from '../studio/registry';
import {STUDIO_LAYERS} from '../studio/layers';
import {StudioStage} from '../studio/StudioStage';
import {channelMarkUp, deskSignsShown, markShown, placementAt} from '../furniture/rules';
import {stageBackdrop} from '../studio/wipe';
import {ChannelBug} from '../furniture/ChannelBug';

export type SceneCtx = {
	format: Format;
	lang: Lang;
	sb: ShowStoryboard;
	sc: ShowScene;
	tl: TimelineScene;
	span: ShowSpan;
	k: number; // index of the span in plan.spans
	seg: ShowSegment;
	plan: ShowPlan;
	channelName: string | null;
	/** True when the previous scene was another segment (the tag and cards make their entrance). */
	segmentStart: boolean;
	/** This scene's staging (podcast outside news mode) and its planned camera. */
	staging: SceneStaging;
	cam: CameraSpec;
	/** The whole render's staging (the furniture rules read it) and whether burned-in captions are on. */
	staged: Staged;
	captions: boolean;
};

export const frameSize = (format: Format) => FRAME[format];
export const boxesOf = (ctx: SceneCtx): SegmentBoxes => STUDIO_SPECS[ctx.cam.studio].boxes(ctx.format, ctx.seg, ctx.cam);

/** News mode: what the furniture layer shows over this scene (static per scene; null in podcast mode). */
export const scenePlacement = (ctx: SceneCtx) => (ctx.staged.news ? placementAt(ctx.sb, ctx.staged, ctx.plan.scenes, ctx.span.from, ctx.captions) : null);

/** News: what covers a sign on this camera run: the scene's card and source (when this run draws them), its kicker or chip. */
const signBlockers = (ctx: SceneCtx, cam: SceneCtx['cam'], cardShown: boolean, drawnOnly = false) => {
	const sp = ctx.plan.scenes[ctx.k];
	// drawnOnly (the channel mark): a desk scene without a card blocks only when it draws its button chip
	const chip = ctx.seg === 'coldOpen' || (ctx.seg === 'desk' && !sp.hasCard && (!drawnOnly || !!str(ctx.sc, 'button')));
	const spec = STUDIO_SPECS[cam.studio];
	const kicker = ctx.seg === 'coldOpen' ? spec.boxes(ctx.format, 'coldOpen', cam).card : chip ? buttonChipBox(ctx.format, cam) : null;
	// a card that this camera run does not draw (an opening or cutaway) covers no sign (C4)
	const b = sp.hasCard && cardShown ? spec.boxes(ctx.format, ctx.seg, cam) : null;
	return {chip, kicker, blockers: [b?.card, b?.source, kicker].filter((x): x is NonNullable<typeof x> => !!x)};
};

/** News: the desk signs (name plates) of this scene through camera `cam` (furniture/rules.ts deskSignsShown). */
const deskSignsUp = (ctx: SceneCtx, cam: SceneCtx['cam'], cardShown = true): boolean => {
	const sp = ctx.plan.scenes[ctx.k];
	const spec = STUDIO_SPECS[cam.studio];
	const {chip, kicker, blockers} = signBlockers(ctx, cam, cardShown);
	if (spec.signsYield === 'overlap') return markShown({news: ctx.staged.news, placement: scenePlacement(ctx), signs: spec.signBoxes?.(ctx.format, cam) ?? [], blockers, format: ctx.format});
	return deskSignsShown({news: ctx.staged.news, placement: scenePlacement(ctx), chip, hasCard: sp.hasCard, signs: spec.signBoxes?.(ctx.format, cam) ?? [], kicker, format: ctx.format});
};

/** The set through this scene's camera, with Zoo and Badger as the plan has them at this frame. */
export const SceneStage: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const local = useCurrentFrame();
	const g = ctx.span.from + local;
	const sp = ctx.plan.scenes[ctx.k];
	const news = ctx.staged.news;
	// news: a scene may change camera inside itself (studio/opening.ts runs: a Short's opening, cutaways and picture;
	// landscape, studio/pacing.ts: the establishing opening and cutaways at sentence boundaries), the card drawn only on
	// its own runs
	const run = news ? planRunAt(ctx.plan, ctx.k, local) : null;
	const shotCam = run ? run.cam : sp.cam;
	const cardShown = run ? run.card : true;
	// a Short's graphics card covers the wall: drop the wall dressing behind it rather than let it peek out
	const cam = ctx.format === 'vertical' && sp.hasCard && cardShown && ctx.seg !== 'coldOpen' ? {...shotCam, dressing: {logo: false, onAir: false}} : shotCam;
	// news: the story picture stays up until the card has landed over it, then goes (no piece of it peeks out)
	const covered = news ? heroCoveredFrom(ctx.plan, ctx.k, ctx.segmentStart) : null;
	// news: a backdrop change inside the studio shows the new picture whole from frame 0 under a crossing bar (wipe.ts)
	// (a Short's card that covers the picture from the first frame hides the swap: no bar, plan.wipeBarShown)
	const stage = stageBackdrop(news, news && !wipeBarShown(ctx.plan, ctx.k, ctx.segmentStart) ? null : sp.staging.wipeFrom, sp.staging.topic, local, FRAME[ctx.format].width);
	const set: SetFrame = {
		cam,
		backdrop: stage.backdrop,
		heroHidden: news ? cardShown && covered !== null && local >= covered : sp.heroHidden,
		onAir: g >= ctx.plan.onAirFrom,
		deskSigns: deskSignsUp(ctx, shotCam, cardShown),
		frame: g,
		fps: ctx.plan.fps,
		cardUp: news && cardShown && sp.hasCard && ctx.seg !== 'coldOpen' && local >= (cardStatic(ctx.plan, ctx.k, ctx.segmentStart) ? 0 : sp.reveals.card),
		channelName: ctx.channelName,
		lang: ctx.lang,
	};
	// C5 (L5): the channel mark in the bottom strap of a studio whose own mark is part of the set, wherever nothing covers it
	// (the scene's cards are drawn in its own camera's boxes, so those block it on every run too)
	const bug = news ? (STUDIO_SPECS[shotCam.studio].channelBug?.(ctx.format, shotCam) ?? null) : null;
	const lane = ctx.captions ? STUDIO_SPECS[shotCam.studio].captionBand(ctx.format, shotCam) : null;
	// round D: the scene's card blocks the chip only once it starts to enter (furniture/rules.ts channelMarkUp)
	const bugUp = channelMarkUp({
		news,
		placement: scenePlacement(ctx),
		bug,
		channelName: ctx.channelName,
		lane,
		format: ctx.format,
		card: {cardShown, isStatic: cardStatic(ctx.plan, ctx.k, ctx.segmentStart), enterAt: sp.reveals.card, local},
		blockers: (cardIn) => [...signBlockers(ctx, shotCam, cardIn, true).blockers, ...signBlockers(ctx, ctx.cam, cardIn, true).blockers],
	});
	return (
		<>
			<StudioStage
				layers={STUDIO_LAYERS[cam.studio]}
				set={set}
				zoo={!cam.full && cam.cast.includes('zoo') ? zooStateAt(ctx.plan, ctx.k, g) : null}
				badger={!cam.full && cam.cast.includes('badger') ? badgerStateAt(ctx.plan, g) : null}
				push={pushAt(ctx.plan, ctx.k, g)}
				wipeBarX={stage.barX}
			/>
			{bugUp && bug && ctx.channelName ? <ChannelBug box={bug} name={ctx.channelName} lang={ctx.lang} /> : null}
		</>
	);
};

/**
 * A card's title: its own, or (C2 repair 2) in a news Short, where the header strip carries the topic tag instead of
 * the segment name, the segment's name (the red flag and the One Fix: "Badger's red flag", "Zoo's one fix").
 */
export const cardTitle = (ctx: SceneCtx): string | null => {
	const own = str(ctx.sc, 'title');
	if (own || !(ctx.staged.news && ctx.format === 'vertical')) return own;
	const key = newsSegmentTag(ctx.seg, ctx.sc, ctx.staging, ctx.sb.news?.stages);
	return key ? showLabel(ctx.sb, key) : null;
};

/** The side a card (and its source line) slides in from (plan.ts cardEntrySide). */
export const cardFrom = (ctx: SceneCtx): From => cardEntrySide(ctx.staged.news, ctx.format, boxesOf(ctx).from);

/** A card that slides in from its side when its segment starts (and is simply there on a continuing scene). */
/** News: the scene's card layer is off while a run of another camera is on (studio/opening.ts, studio/pacing.ts). */
const useCardShown = (ctx: SceneCtx): boolean => {
	const local = useCurrentFrame();
	return !ctx.staged.news || planRunAt(ctx.plan, ctx.k, local).card;
};

export const CardIn: React.FC<{ctx: SceneCtx; box: Box; at: number; children: React.ReactNode}> = ({ctx, box, at, children}) => {
	const shown = useCardShown(ctx);
	if (!shown) return null;
	// a held card enters at its planned frame even on a continuing scene (the story picture shows first); a Short's
	// first news card and a full-frame news card are simply there
	if (cardStatic(ctx.plan, ctx.k, ctx.segmentStart)) return <>{children}</>;
	return (
		<Enter at={at} from={cardFrom(ctx)} box={box} frameSize={frameSize(ctx.format)} news={ctx.staged.news}>
			{children}
		</Enter>
	);
};

/** "Source: ..." for the facts this scene states, under its card (when: plan.ts sourceLinePlan). */
export const SceneSource: React.FC<{ctx: SceneCtx; box?: Box | null}> = ({ctx, box}) => {
	const local = useCurrentFrame();
	const shown = useCardShown(ctx);
	const b = box === undefined ? boxesOf(ctx).source : box;
	const pubs = scenePublishers(ctx.sb, ctx.sc);
	const card = boxesOf(ctx).card;
	const when = sourceLinePlan(ctx.plan, ctx.k, ctx.segmentStart, !!card);
	if (!shown || !b || !pubs.length || !sourceLineUp(when, local)) return null;
	const line = <SourceLine label={showLabel(ctx.sb, 'source')} publishers={pubs} box={b} lang={ctx.lang} news={ctx.staged.news} />;
	if (!when.slide || !card) return line;
	// news: the source line rides in on its card's slide (same frame, side and offset), never before or apart from it
	return (
		<Enter at={when.slide.at} from={cardFrom(ctx)} box={card} frameSize={frameSize(ctx.format)} news={ctx.staged.news}>
			{line}
		</Enter>
	);
};
