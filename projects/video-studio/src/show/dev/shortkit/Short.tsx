/**
 * <KitShort/> (dev tool): outside-made shot clips cut together into one vertical Short, with the engine's OWN news
 * furniture drawn over them (nothing here draws text of its own except the sources card's rows, which use the
 * engine's card and fitted text):
 *  - furniture/TagRow: topic tag + DEVELOPING (with its as-of line) at the vertical header row (V_TAG_ROW)
 *  - furniture/LowerThird: headline plate + source line at V_LOWER_THIRD (on the first frame of every shot)
 *  - the detail tier (onScreen.detail, optional): a second slate tier under the source tier, in the source tier's own
 *    colours and padding, up to two lines, gliding in with the plate (layout.ts DETAIL)
 *  - furniture/ChannelBug: the channel mark, right edge at x 950, on the desk front
 *  - captions/ShowCaptions: word-timed captions in the news Short caption lane (V_LANE_D)
 *  - scenes/cards PanelCard + graphics/text FitText: the sources card at the end
 *  - graphics/parts ReviewBadges: e.g. "STAND-IN · not real news" on a test render
 * Sound: each shot's narration file at the shot's first frame, and the plan (audioPlan.ts) through the Episode's own
 * player (EpisodeAudio).
 */
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Freeze, Html5Audio, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useDelayRender} from 'remotion';
import type {KitProps, KitShot} from './types';
import {TagRow} from '../../furniture/TagRow';
import {LowerThird} from '../../furniture/LowerThird';
import {ChannelBug, bugWidth} from '../../furniture/ChannelBug';
import {FURNITURE_ROWS, PLATE_WIPE} from '../../furniture/rules';
import {PLATE, PLATE_PAD} from '../../furniture/headlineFit';
import {useFits} from '../../furniture/trialFit';
import {sourceColors} from '../../furniture/SourceTier';
import {REVEAL_RISE} from '../../graphics/reveal';
import {ShowCaptions} from '../../captions/ShowCaptions';
import {PanelCard} from '../../scenes/cards';
import {FitText, t, useFit} from '../../graphics/text';
import {G, OUTLINE, R as RADII} from '../../graphics/theme';
import {enter, ReviewBadges} from '../../graphics/parts';
import {REVIEW_NEWS} from '../../layout/boxes';
import {V_LANE_D, V_LOWER_THIRD, V_TAG_ROW} from '../../studio/vertical';
import type {ShowSpan} from '../../timing';
import {EN_SHOW_UI} from '../../ui';
import {fontFor, loadLangFonts} from '../../../episode/i18n/fonts';
import {EpisodeAudio} from '../../../episode/audio/EpisodeAudio';
import {cardBox, DETAIL, detailH, detailY, MARK, W} from './layout';

const TONE = 'onDark' as const; // the newsroom's off-white kit: off-white plates with ink text, readable on any picture

/** One clip in its window: plays from its first frame; a clip shorter than the window holds its last frame. */
const Clip: React.FC<{src: string; frames: number; window: number}> = ({src, frames, window}) => {
	const play = Math.min(frames, window);
	const style: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover'};
	return (
		<>
			<Sequence durationInFrames={play} name={`clip ${src}`}>
				<OffthreadVideo src={staticFile(src)} muted style={style} />
			</Sequence>
			{window > play ? (
				<Sequence from={play} durationInFrames={window - play} name={`hold ${src}`}>
					<Freeze frame={frames - 1}>
						<OffthreadVideo src={staticFile(src)} muted style={style} />
					</Freeze>
				</Sequence>
			) : null}
		</>
	);
};

/**
 * The detail tier: under the source tier of THIS shot's plate (one or two lines, decided exactly as LowerThird decides
 * it), the source tier's colours, outline and padding, up to two lines; it shows with the plate.
 */
const DetailTier: React.FC<{text: string; headline: string; enterAt: number | null; local: number; lang: KitProps['lang']}> = ({text, headline, enterAt, local, lang}) => {
	const rows = FURNITURE_ROWS.vertical;
	const one = useFits(headline, PLATE.vertical.one, lang, V_LOWER_THIRD.maxW - 2 * PLATE_PAD, rows.plate1 - 2 * OUTLINE);
	const fit = useFit(text, DETAIL.spec, lang, DETAIL.textW, DETAIL.textH, 'shortkit detail tier');
	const font = fontFor(lang, 'body', 700);
	const c = sourceColors(TONE);
	const lh = fit.fontSize * fit.lineHeight;
	const w = Math.ceil(fit.width) + 40;
	const h = detailH(fit.lines.length * lh);
	const p = enterAt === null ? 1 : enter(local, enterAt, PLATE_WIPE);
	if (p <= 0) return null;
	const style: React.CSSProperties = p >= 1 ? {} : {transform: `translateX(${Math.round((1 - p) * REVEAL_RISE)}px)`};
	return (
		<div data-news="detail" style={{position: 'absolute', left: V_LOWER_THIRD.x, top: detailY(one ? 1 : 2), width: w, height: h, ...style}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: c.fill, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: RADII.m, boxSizing: 'border-box'}} />
			{fit.lines.map((line, i) => (
				<div key={i} style={{position: 'absolute', left: 20, top: OUTLINE + DETAIL.padY + i * lh, height: lh, lineHeight: `${lh}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: fit.fontSize, color: c.text, whiteSpace: 'pre'}}>
					{line}
				</div>
			))}
		</div>
	);
};

/** The furniture of one shot, at shot-local frames. */
const ShotFurniture: React.FC<{shot: KitShot; enterAt: number | null; lang: KitProps['lang']}> = ({shot, enterAt, lang}) => {
	const local = useCurrentFrame();
	return (
		<AbsoluteFill style={{pointerEvents: 'none'}}>
			<TagRow slot={V_TAG_ROW} tag={shot.tag} developing={shot.developing} tone={TONE} format="vertical" lang={lang} />
			<LowerThird
				slot={V_LOWER_THIRD}
				tag={null}
				developing={null}
				headline={{text: shot.headline, publishers: [shot.source.text]}}
				sourceLabel={shot.source.label}
				tone={TONE}
				format="vertical"
				lang={lang}
				local={local}
				enterAt={enterAt}
			/>
			{shot.detail ? <DetailTier text={shot.detail} headline={shot.headline} enterAt={enterAt} local={local} lang={lang} /> : null}
		</AbsoluteFill>
	);
};

/** The card's footer. The description lists each outlet with its site, not an article link, so it says "Sources". */
const CARD_FOOTER = 'Sources in the description';
/** The flat layer between the held picture and the sources card. */
const CARD_DIM = 'rgba(11, 12, 15, 0.78)';

const SourcesCard: React.FC<{rows: KitProps['card']['rows']; lang: KitProps['lang']}> = ({rows, lang}) => {
	const box = cardBox(rows.length);
	const pad = 26;
	const head = 72;
	const foot = 48;
	const avail = box.h - head - 2 * pad - foot;
	const rowH = Math.min(96, avail / Math.max(rows.length, 1));
	const top = box.y + head + pad;
	return (
		<PanelCard box={box} title={EN_SHOW_UI.sources} lang={lang} format="vertical">
			{rows.map((r, i) => {
				const y = top + i * rowH;
				return (
					<React.Fragment key={`${r}-${i}`}>
						{i > 0 ? <div style={{position: 'absolute', left: box.x + pad, top: y - 2, width: box.w - 2 * pad, height: 3, backgroundColor: G.silver}} /> : null}
						<FitText text={r} spec={t('heading', 900, 36, 24, 1, 1.0)} lang={lang} box={{x: box.x + pad, y, w: box.w - 2 * pad, h: rowH}} color={G.ink} valign="center" what="source row" />
					</React.Fragment>
				);
			})}
			<FitText text={CARD_FOOTER} spec={t('body', 700, 30, 24, 1, 1.0)} lang={lang} box={{x: box.x + pad, y: box.y + box.h - pad - foot + 8, w: box.w - 2 * pad, h: foot - 8}} color={G.inkMuted} align="right" valign="center" what="sources footer" />
		</PanelCard>
	);
};

const Mark: React.FC<{name: string; lang: KitProps['lang']}> = ({name, lang}) => {
	const w = bugWidth(name, lang, {x: 0, y: 0, w: MARK.maxW, h: MARK.h});
	return <ChannelBug box={{x: MARK.right - w, y: MARK.y, w, h: MARK.h}} name={name} lang={lang} />;
};

export const KitShort: React.FC<KitProps> = (p) => {
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [handle] = useState(() => delayRender('shortkit fonts'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadLangFonts(p.lang)
			.then(() => setReady(true))
			.catch((err) => cancelRender(err));
	}, [p.lang, cancelRender]);
	useEffect(() => {
		if (ready) continueRender(handle);
	}, [ready, handle, continueRender]);

	const voice = !p.stems || p.stems.includes('voice');
	const soundOnly = !!p.stems && p.stems.length > 0;
	const last = p.shots[p.shots.length - 1];
	// captions sit in the news Short lane on every shot (ShowCaptions takes one lane per span)
	const spans = [...p.shots.map((s) => ({from: s.from, durationInFrames: s.durationInFrames})), {from: p.card.from, durationInFrames: p.card.durationInFrames}] as unknown as ShowSpan[];
	const lanes = spans.map(() => V_LANE_D);
	return (
		<AbsoluteFill style={{backgroundColor: '#000'}}>
			{soundOnly ? null : (
				<>
					{p.shots.map((s) => (
						<Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames} name={`shot ${s.id}`}>
							<Clip src={s.clip} frames={s.clipFrames} window={s.durationInFrames} />
						</Sequence>
					))}
					<Sequence from={p.card.from} durationInFrames={p.card.durationInFrames} name="sources card (last picture held)">
						<Freeze frame={Math.min(last.clipFrames, last.durationInFrames) - 1}>
							<OffthreadVideo src={staticFile(last.clip)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
						</Freeze>
						{/* one flat dark layer, so no piece of the hosts shows around the card */}
						<AbsoluteFill style={{backgroundColor: CARD_DIM}} />
					</Sequence>
					{ready ? (
						<>
							{p.shots.map((s) => {
								// The plate is on the first frame of every shot. With hard cuts between shots, a plate that entered
								// PLATE_IN frames late read as the headline blinking off and on at each cut (final review, 2026-11-30).
								const enterAt: number | null = null;
								return (
									<Sequence key={`f-${s.id}`} from={s.from} durationInFrames={s.durationInFrames} name={`furniture ${s.id}`}>
										<ShotFurniture shot={s} enterAt={enterAt} lang={p.lang} />
									</Sequence>
								);
							})}
							<Sequence from={p.card.from} durationInFrames={p.card.durationInFrames} name="sources card">
								<SourcesCard rows={p.card.rows} lang={p.lang} />
							</Sequence>
							<Mark name={p.channelName} lang={p.lang} />
							<ShowCaptions pages={p.captions} format="vertical" lang={p.lang} spans={spans} lanes={lanes} />
							<ReviewBadges items={p.badges} right={REVIEW_NEWS.vertical.right} bottom={REVIEW_NEWS.vertical.bottom} frameWidth={W} />
						</>
					) : null}
				</>
			)}
			{voice
				? p.shots.map((s) => (
						<Sequence key={`n-${s.id}`} from={s.from} durationInFrames={s.narrationFrames} name={`narration ${s.id}`} layout="none">
							<Html5Audio src={staticFile(s.narration)} />
						</Sequence>
					))
				: null}
			{p.audio ? <EpisodeAudio plan={p.audio} stems={p.stems ? (p.stems.filter((x) => x !== 'voice') as Array<'music' | 'sfx'>) : null} /> : null}
		</AbsoluteFill>
	);
};
