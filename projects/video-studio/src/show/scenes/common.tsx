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
import {badgerStateAt, pushAt, zooStateAt, type ShowPlan} from '../perf/plan';
import {FRAME} from '../layout/shots';
import type {SegmentBoxes} from '../layout/boxes';
import {Enter, SourceLine, type Box} from '../graphics/parts';
import {scenePublishers} from '../sources';
import {showLabel} from '../ui';
import type {CameraSpec, SceneStaging, SetFrame, Staged} from '../studio/types';
import {STUDIO_SPECS} from '../studio/registry';
import {STUDIO_LAYERS} from '../studio/layers';
import {StudioStage} from '../studio/StudioStage';
import {placementAt} from '../furniture/rules';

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

/** The set through this scene's camera, with Zoo and Badger as the plan has them at this frame. */
export const SceneStage: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const local = useCurrentFrame();
	const g = ctx.span.from + local;
	const sp = ctx.plan.scenes[ctx.k];
	const news = ctx.staged.news;
	// a Short's graphics card covers the wall: drop the wall dressing behind it rather than let it peek out
	const cam = ctx.format === 'vertical' && sp.hasCard && ctx.seg !== 'coldOpen' ? {...sp.cam, dressing: {logo: false, onAir: false}} : sp.cam;
	const set: SetFrame = {
		cam,
		backdrop: {to: sp.staging.topic, from: sp.staging.wipeFrom, local},
		heroHidden: sp.heroHidden,
		onAir: g >= ctx.plan.onAirFrom,
		// decided per scene: no lower third and no card in this scene
		deskSigns: news && !sp.hasCard && scenePlacement(ctx)?.mode !== 'lowerThird',
		frame: g,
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
		/>
	);
};

/** A card that slides in from its side when its segment starts (and is simply there on a continuing scene). */
export const CardIn: React.FC<{ctx: SceneCtx; box: Box; at: number; children: React.ReactNode}> = ({ctx, box, at, children}) => {
	const b = boxesOf(ctx);
	// a held card enters at its planned frame even on a continuing scene (the story picture shows first)
	if (!ctx.segmentStart && ctx.plan.scenes[ctx.k].cardEnterAt === null) return <>{children}</>;
	return (
		<Enter at={at} from={b.from} box={box} frameSize={frameSize(ctx.format)}>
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
	return <SourceLine label={showLabel(ctx.sb, 'source')} publishers={pubs} box={b} lang={ctx.lang} />;
};
