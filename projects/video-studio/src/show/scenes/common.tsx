/**
 * Shared scene plumbing: the scene context, the camera stage for the scene's shot (characters from the global
 * performance plan), card entry, and the per-scene source line.
 *  - The stage is the scene's staged studio seen through its planned camera (studio/StudioStage.tsx); a full-frame
 *    camera draws the studio's flat ground (the podcast set: nothing, the root ground as before).
 *  - Card boxes come from the studio (spec.boxes); the podcast set returns today's boxes by reference.
 *  - A held scene (plan cardEnterAt, D20) keeps its card and its source line off until the card enters.
 */
import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {Format, Lang, ShowScene, ShowSegment, ShowStoryboard} from '../types';
import type {TimelineScene} from '../../episode/types';
import type {ShowSpan} from '../timing';
import {badgerStateAt, buttonChipBox, cardEntrySide, cardStatic, heroCoveredFrom, openingCam, pushAt, zooStateAt, type ShowPlan} from '../perf/plan';
import {FRAME} from '../layout/shots';
import type {SegmentBoxes} from '../layout/boxes';
import {Enter, SourceLine, type Box, type From} from '../graphics/parts';
import {scenePublishers} from '../sources';
import {showLabel} from '../ui';
import type {CameraSpec, SceneStaging, SetFrame, Staged} from '../studio/types';
import {STUDIO_SPECS} from '../studio/registry';
import {STUDIO_LAYERS} from '../studio/layers';
import {StudioStage} from '../studio/StudioStage';
import {placementAt, placementBoxes, signsClear} from '../furniture/rules';
import {wipeBarX, wipeTopic} from '../studio/wipe';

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

/** A held scene's card (and its source line) is off before the planned entry frame. */
export const cardHeld = (ctx: SceneCtx, local: number): boolean => {
	const at = ctx.plan.scenes[ctx.k].cardEnterAt;
	return at !== null && local < at;
};

/**
 * News: the desk signs (name plates) show in a scene with no card (a cold-open kicker or a sign-off button chip is not
 * one) and no lower third, and only where no furniture row, card or chip would cover a plate (decided per scene).
 */
const deskSignsUp = (ctx: SceneCtx, cam: SceneCtx['cam']): boolean => {
	const sp = ctx.plan.scenes[ctx.k];
	const p = scenePlacement(ctx);
	if (!ctx.staged.news || !p || p.mode === 'lowerThird') return false;
	const chip = ctx.seg === 'coldOpen' || (ctx.seg === 'desk' && !sp.hasCard);
	if (sp.hasCard && !chip) return false;
	const signs = STUDIO_SPECS[cam.studio].signBoxes?.(ctx.format, cam) ?? [];
	const kicker = ctx.seg === 'coldOpen' ? STUDIO_SPECS[cam.studio].boxes(ctx.format, 'coldOpen', cam).card : chip ? buttonChipBox(ctx.format, cam) : null;
	return signsClear(signs, [...placementBoxes(p, ctx.format), ...(kicker ? [kicker] : [])]);
};

/** The set through this scene's camera, with Zoo and Badger as the plan has them at this frame. */
export const SceneStage: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const local = useCurrentFrame();
	const g = ctx.span.from + local;
	const sp = ctx.plan.scenes[ctx.k];
	const news = ctx.staged.news;
	// news: a studio change that would jump Zoo across the frame opens on the establishing camera (plan.openingCam)
	const opening = news ? openingCam(ctx.plan, ctx.k) : null;
	const shotCam = opening && local < opening.until ? opening.cam : sp.cam;
	// a Short's graphics card covers the wall: drop the wall dressing behind it rather than let it peek out
	const cam = ctx.format === 'vertical' && sp.hasCard && ctx.seg !== 'coldOpen' ? {...shotCam, dressing: {logo: false, onAir: false}} : shotCam;
	// news: the story picture stays up until the card has landed over it, then goes (no piece of it peeks out)
	const covered = news ? heroCoveredFrom(ctx.plan, ctx.k, ctx.segmentStart) : null;
	// news: a backdrop change inside the studio swaps the whole picture on one frame behind a crossing bar (wipe.ts)
	const set: SetFrame = {
		cam,
		backdrop: news ? {to: wipeTopic(local, sp.staging.wipeFrom, sp.staging.topic), from: null, local} : {to: sp.staging.topic, from: sp.staging.wipeFrom, local},
		heroHidden: news ? covered !== null && local >= covered : sp.heroHidden,
		onAir: g >= ctx.plan.onAirFrom,
		deskSigns: deskSignsUp(ctx, shotCam),
		frame: g,
		cardUp: news && sp.hasCard && ctx.seg !== 'coldOpen' && local >= (cardStatic(ctx.plan, ctx.k, ctx.segmentStart) ? 0 : sp.reveals.card),
		channelName: ctx.channelName,
		lang: ctx.lang,
	};
	return (
		<StudioStage
			layers={STUDIO_LAYERS[cam.studio]}
			set={set}
			zoo={!cam.full && cam.cast.includes('zoo') ? zooStateAt(ctx.plan, ctx.k, g) : null}
			badger={!cam.full && cam.cast.includes('badger') ? badgerStateAt(ctx.plan, g) : null}
			push={pushAt(ctx.plan, ctx.k, g)}
			wipeBarX={news && sp.staging.wipeFrom !== null ? wipeBarX(local, FRAME[ctx.format].width) : null}
		/>
	);
};

/** The side a card (and its source line) slides in from (plan.ts cardEntrySide). */
export const cardFrom = (ctx: SceneCtx): From => cardEntrySide(ctx.staged.news, ctx.format, boxesOf(ctx).from);

/** A card that slides in from its side when its segment starts (and is simply there on a continuing scene). */
export const CardIn: React.FC<{ctx: SceneCtx; box: Box; at: number; children: React.ReactNode}> = ({ctx, box, at, children}) => {
	// a held card enters at its planned frame even on a continuing scene (the story picture shows first); a Short's
	// first news card and a full-frame news card are simply there
	if (cardStatic(ctx.plan, ctx.k, ctx.segmentStart)) return <>{children}</>;
	return (
		<Enter at={at} from={cardFrom(ctx)} box={box} frameSize={frameSize(ctx.format)}>
			{children}
		</Enter>
	);
};

/** "Source: ..." for the facts this scene states, under its card. */
export const SceneSource: React.FC<{ctx: SceneCtx; box?: Box | null}> = ({ctx, box}) => {
	const local = useCurrentFrame();
	const b = box === undefined ? boxesOf(ctx).source : box;
	const pubs = scenePublishers(ctx.sb, ctx.sc);
	if (!b || !pubs.length || cardHeld(ctx, local)) return null;
	const line = <SourceLine label={showLabel(ctx.sb, 'source')} publishers={pubs} box={b} lang={ctx.lang} />;
	const card = boxesOf(ctx).card;
	if (!ctx.staged.news || !card || cardStatic(ctx.plan, ctx.k, ctx.segmentStart)) return line;
	// news: the source line rides in on its card's slide (same frame, side and offset), never before or apart from it
	return (
		<Enter at={ctx.plan.scenes[ctx.k].reveals.card} from={cardFrom(ctx)} box={card} frameSize={frameSize(ctx.format)}>
			{line}
		</Enter>
	);
};
