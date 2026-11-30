/**
 * <ShowOverlay/> (dev tool): one or two background videos made elsewhere, played full frame, with the engine's REAL
 * on-screen furniture of one show render drawn on top for a time range, and that range of the narration as the sound.
 *
 * Nothing here draws text of its own. It builds the same staging and the same performance plan as Show.tsx
 * (stageShow + planShow, same seed), then mounts the same components the show mounts, at the same global frames:
 *  - furniture/Layer FurnitureLayer: topic tag, DEVELOPING, headline lower third with its source line (news mode)
 *  - studios/newsroom/set DeskPlate: the channel's name plate. In landscape the newsroom draws the channel name as
 *    this plate in its Front layer on every desk camera (not full frame), at DESK_PLATE (screen px); the outside clip
 *    replaces the drawn desk, so the plate is drawn here, under the same condition (layers.tsx Front)
 *  - furniture/ChannelBug: the strap chip on full-frame cameras, shown exactly when SceneStage (scenes/common.tsx) shows it
 *    (furniture/rules channelMarkUp with the same blockers; signBlockers is private there, so it is mirrored below)
 *  - captions/ShowCaptions: only when `captions` is on (the episode default is off, as in the pilot)
 *  - graphics/parts ReviewBadges: the same review badges (none on a reviewed, voiced, real-channel render)
 * Not drawn: anything a scene draws inside its own picture (the set, the cast, cards such as the rundown list, the
 * Rekt Meter or a diagram, the cold-open kicker). Those are part of the engine's scene drawing, not furniture.
 */
import React, {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, Freeze, Html5Audio, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useDelayRender, useVideoConfig} from 'remotion';
import type {ResolvedShow} from '../../load';
import type {Format} from '../../types';
import {resolveChannelName} from '../../channel';
import {stageShow} from '../../studio/resolve';
import {STUDIO_SPECS} from '../../studio/registry';
import type {CameraSpec, Staged} from '../../studio/types';
import {buttonChipBox, cardStatic, planRunAt, planShow, type ShowPlan} from '../../perf/plan';
import {FurnitureLayer} from '../../furniture/Layer';
import {ChannelBug} from '../../furniture/ChannelBug';
import {channelMarkUp, opensSegmentAt, placementAt} from '../../furniture/rules';
import {captionPages, ShowCaptions} from '../../captions/ShowCaptions';
import {ReviewBadges} from '../../graphics/parts';
import {REVIEW_NEWS, REVIEW_POS} from '../../layout/boxes';
import {FRAME} from '../../layout/shots';
import {str} from '../../segments';
import {fontFor, loadLangFonts} from '../../../episode/i18n/fonts';
import {measureFor} from '../../../episode/text/measure';
import {DeskPlate} from '../../studios/newsroom/set';
import {DESK_PLATE} from '../../studios/newsroom/studio';
import {spanAt} from '../../timing';
import {EASE} from '../../../episode/motion';
import type {TransitionKind} from '../../timing';
import type {OverlayProps} from './types';

/** Same visual entry as Show.tsx TransitionIn (not exported there), so a chip enters with its scene. */
const TransitionIn: React.FC<{kind: TransitionKind; frames: number; children: React.ReactNode}> = ({kind, frames, children}) => {
	const f = useCurrentFrame();
	const {fps, width} = useVideoConfig();
	if (kind === 'cut' || frames <= 0 || f >= frames) return <AbsoluteFill>{children}</AbsoluteFill>;
	if (kind === 'fade') return <AbsoluteFill style={{opacity: EASE.sinInOut(f / frames)}}>{children}</AbsoluteFill>;
	const p = spring({frame: f, fps, config: {damping: 200}, durationInFrames: frames});
	if (kind === 'slide') return <AbsoluteFill style={{transform: `translateX(${(1 - p) * width}px)`}}>{children}</AbsoluteFill>;
	return <AbsoluteFill style={{clipPath: `inset(0 0 0 ${(1 - p) * 100}%)`}}>{children}</AbsoluteFill>;
};

type BugCtx = {r: ResolvedShow; staged: Staged; plan: ShowPlan; k: number; channelName: string | null; format: Format};

/** Mirror of scenes/common.tsx signBlockers with drawnOnly = true (the channel-mark case). */
const markBlockers = (c: BugCtx, cam: CameraSpec, cardShown: boolean) => {
	const span = c.staged.spans[c.k];
	const seg = span.segment;
	const sc = c.r.storyboard.scenes[span.index];
	const sp = c.plan.scenes[c.k];
	const chip = seg === 'coldOpen' || (seg === 'desk' && !sp.hasCard && !!str(sc, 'button'));
	const spec = STUDIO_SPECS[cam.studio];
	const kicker = seg === 'coldOpen' ? spec.boxes(c.format, 'coldOpen', cam).card : chip ? buttonChipBox(c.format, cam) : null;
	const b = sp.hasCard && cardShown ? spec.boxes(c.format, seg, cam) : null;
	return [b?.card, b?.source, kicker].filter((x): x is NonNullable<typeof x> => !!x);
};

/** The channel mark of one scene, at scene-local frames, exactly as SceneStage decides it. */
const SceneBug: React.FC<{c: BugCtx}> = ({c}) => {
	const local = useCurrentFrame();
	const {r, staged, plan, k, channelName, format} = c;
	const span = staged.spans[k];
	const sp = plan.scenes[k];
	const news = staged.news;
	const run = news ? planRunAt(plan, k, local) : null;
	const shotCam = run ? run.cam : sp.cam;
	const cardShown = run ? run.card : true;
	const segmentStart = opensSegmentAt(staged, k);
	const bug = news ? (STUDIO_SPECS[shotCam.studio].channelBug?.(format, shotCam) ?? null) : null;
	const lane = r.captions ? STUDIO_SPECS[shotCam.studio].captionBand(format, shotCam) : null;
	const up = channelMarkUp({
		news,
		placement: news ? placementAt(r.storyboard, staged, plan.scenes, span.from, r.captions) : null,
		bug,
		channelName,
		lane,
		format,
		card: {cardShown, isStatic: cardStatic(plan, k, segmentStart), enterAt: sp.reveals.card, local},
		blockers: (cardIn) => [...markBlockers(c, shotCam, cardIn), ...markBlockers(c, sp.cam, cardIn)],
	});
	return up && bug && channelName ? <ChannelBug box={bug} name={channelName} lang={r.storyboard.lang} /> : null;
};

/** The newsroom's landscape desk plate (channel name), under the same condition as studios/newsroom/layers.tsx Front. */
const DeskMark: React.FC<{staged: Staged; plan: ShowPlan; channelName: string | null; lang: ResolvedShow['storyboard']['lang']}> = ({staged, plan, channelName, lang}) => {
	const frame = useCurrentFrame();
	const span = spanAt(staged.spans, frame);
	if (!span || !channelName) return null;
	const k = staged.spans.indexOf(span);
	const sp = plan.scenes[k];
	const cam = staged.news ? planRunAt(plan, k, frame - span.from).cam : sp.cam;
	if (cam.studio !== 'newsroom' || cam.format !== 'landscape' || cam.full) return null;
	const font = fontFor(lang, 'heading', 900);
	return (
		<svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
			<DeskPlate box={DESK_PLATE} name={channelName} font={font} measure={measureFor(font)} />
		</svg>
	);
};

/** Everything the show draws over its scenes, at GLOBAL show frames (the caller shifts it to the range). */
const ShowFurniture: React.FC<{r: ResolvedShow; channelName: string | null}> = ({r, channelName}) => {
	const {fps} = useVideoConfig();
	const sb = r.storyboard;
	const format = r.format;
	// identical to Show.tsx ShowBody: same staging, same plan, same seed
	const staged = useMemo(() => stageShow(sb, r.timeline, format, null, fps), [r, sb, format, fps]);
	const spans = staged.spans;
	const plan = useMemo(
		() => planShow({sb, tl: r.timeline, spans, format, fps, frames: r.durationInFrames, seed: `${sb.slug}:${sb.lang}:${format}:${r.shortId ?? 'episode'}`, staged}),
		[sb, r, spans, format, fps, staged],
	);
	const pages = useMemo(() => (r.captions ? captionPages(spans, r.timeline, sb.lang, fps) : []), [r, spans, sb.lang, fps]);
	const lanes = useMemo(() => (staged.news ? plan.scenes.map((p) => STUDIO_SPECS[p.cam.studio].captionBand(format, p.cam)) : undefined), [staged, plan, format]);
	const machine = sb.lang !== sb.sourceLang && sb.translation?.status !== 'native-reviewed';
	const review = [...(r.timeline.mock ? ['SILENT PREVIEW · mock timeline, not lip-synced'] : []), ...(r.dev ? ['DEV FIXTURE · not real news'] : []), ...(machine ? ['MACHINE TRANSLATION · needs native review'] : [])];
	const {width} = FRAME[format];
	return (
		<AbsoluteFill>
			{spans.map((s, k) => (
				// the scene's own window (no tail): once the next scene has cut in, its opaque picture hid this chip in the show
				<Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames} name={`mark ${s.id}`} layout="none">
					<TransitionIn kind={s.transition} frames={s.transitionFrames}>
						<SceneBug c={{r, staged, plan, k, channelName, format}} />
					</TransitionIn>
				</Sequence>
			))}
			<DeskMark staged={staged} plan={plan} channelName={channelName} lang={sb.lang} />
			{staged.news ? <FurnitureLayer sb={sb} staged={staged} planned={plan.scenes} captions={r.captions} /> : null}
			{r.captions ? <ShowCaptions pages={pages} format={format} lang={sb.lang} spans={lanes ? spans : undefined} lanes={lanes} /> : null}
			{staged.news ? (
				<ReviewBadges items={review} right={REVIEW_NEWS[format].right} bottom={REVIEW_NEWS[format].bottom} frameWidth={width} row={REVIEW_NEWS[format].row} />
			) : (
				<ReviewBadges items={review} right={REVIEW_POS[format].right} bottom={REVIEW_POS[format].bottom} frameWidth={width} />
			)}
		</AbsoluteFill>
	);
};

/** One background clip: plays from its start; if its window is longer than the clip, the last frame holds. */
const Background: React.FC<{src: string; frames: number; window: number}> = ({src, frames, window}) => {
	const play = Math.min(frames, window);
	const style: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover'};
	return (
		<>
			<Sequence durationInFrames={play} name={`bg ${src}`}>
				<OffthreadVideo src={staticFile(src)} muted style={style} />
			</Sequence>
			{window > play ? (
				<Sequence from={play} durationInFrames={window - play} name={`bg hold ${src}`}>
					<Freeze frame={frames - 1}>
						<OffthreadVideo src={staticFile(src)} muted style={style} />
					</Freeze>
				</Sequence>
			) : null}
		</>
	);
};

export const ShowOverlay: React.FC<OverlayProps> = (props) => {
	const r = props.resolved;
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [handle] = useState(() => delayRender('overlay fonts'));
	const [ready, setReady] = useState(false);
	const lang = r?.storyboard.lang ?? props.lang;
	useEffect(() => {
		loadLangFonts(lang)
			.then(() => setReady(true))
			.catch((err) => cancelRender(err));
	}, [lang, cancelRender]);
	useEffect(() => {
		if (ready) continueRender(handle);
	}, [ready, handle, continueRender]);
	const {fps, durationInFrames} = useVideoConfig();
	if (!r) throw new Error('ShowOverlay: props.resolved is missing (calculateMetadata did not run)');
	const from = Math.round(props.fromSec * fps);
	const bgs = props.backgrounds.map((b) => ({...b, start: Math.round(b.atSec * fps) - from, frames: Math.max(1, Math.round(b.durationSec * fps))}));
	return (
		<AbsoluteFill style={{backgroundColor: '#000'}}>
			{bgs.map((b, i) => {
				const end = i + 1 < bgs.length ? bgs[i + 1].start : durationInFrames;
				return (
					<Sequence key={b.src} from={b.start} durationInFrames={Math.max(1, end - b.start)} name={`background ${i + 1}`}>
						<Background src={b.src} frames={b.frames} window={end - b.start} />
					</Sequence>
				);
			})}
			{ready ? (
				<Sequence from={-from} name="show furniture (global frames)">
					<ShowFurniture r={r} channelName={resolveChannelName(props)} />
				</Sequence>
			) : null}
			{r.narration ? <Html5Audio src={staticFile(r.narration)} trimBefore={from || undefined} name="narration" /> : null}
		</AbsoluteFill>
	);
};
