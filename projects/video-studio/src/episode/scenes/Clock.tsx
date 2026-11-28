/**
 * The corner clock overlay (added 2026-11-28): StoryboardScene.clock drawn above the scenes, for the scene whose audio
 * is playing. It sits outside the scene transitions, so it does not fade or wipe with a scene: it changes on the frame
 * a scene starts, and a clock that continues from the scene before simply carries on. Every reading comes from the
 * frame (clock.ts); nothing here keeps time.
 *  - A slate tile with off-white text (theme tokens only): the day label, and under it m:ss in fixed digit cells, so the
 *    tile never changes width while the digits run. `paused` draws two bars beside the digits.
 *  - Where it sits: layout/specs.ts CLOCK_SLOT (per template in landscape, one slot in vertical).
 *  - The fiction card wins: while its plate is up and would touch the tile, the clock is not drawn; it wipes in when
 *    the card has left (and at the start of a scene that follows one without a clock).
 */
import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {Storyboard} from '../types';
import {C, R} from '../theme';
import {CLOCK, CLOCK_SLOT, clockDigits, clockTileHeight, FICTION_CARD, type Box, type Format} from '../layout/specs';
import {Lines, useFit} from '../text/FitText';
import {fontFor} from '../i18n/fonts';
import {uiLabel} from '../i18n/ui';
import {clockView, spanAt} from '../clock';
import type {SceneSpan} from '../timing';
import {entry} from './parts';
import {FICTION_SHOW, fictionPlate} from './Overlays';

/** Frames of the tile's wipe-in. */
const CLOCK_IN = 8;
/** Clear space kept between the tile and the fiction card's plate (px). */
const FICTION_GAP = 12;

const touches = (a: Box, b: Box, m: number) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

export const CornerClock: React.FC<{format: Format; sb: Storyboard; spans: SceneSpan[]}> = ({format, sb, spans}) => {
	const frame = useCurrentFrame();
	const S = CLOCK[format];
	const at = spanAt(spans, frame);
	const sc = at ? sb.scenes[at.span.index] : null;
	const view = at && sc ? clockView(sb, sc, frame - at.span.from, at.span.durationInFrames) : null;
	const slot = sc ? CLOCK_SLOT[format][sc.type] : null;
	const hasTime = !!view?.time;
	// hooks run on every frame, clock or not
	const daySpec = hasTime ? S.label : S.solo;
	const dayFit = useFit(view?.day || ' ', daySpec, sb.lang);
	const fictionSpec = FICTION_CARD[format];
	const fictionText = sb.fiction ? (uiLabel(sb, 'fictionDisclaimer') ?? '') : '';
	const fictionFit = useFit(fictionText || ' ', fictionSpec, sb.lang);
	if (!at || !sc || !view || !slot) return null;
	if (!view.day && !view.time) return null;

	const h = clockTileHeight(format, {day: !!view.day, time: hasTime});
	const box: Box = {x: slot.right - S.w, y: slot.top, w: S.w, h};
	// the fiction card's plate (first seconds of the episode or Short) keeps its place; the clock waits
	const blocked = !!fictionText && touches(box, fictionPlate(fictionSpec, fictionFit), FICTION_GAP);
	if (blocked && frame < FICTION_SHOW.to) return null;
	// wipe in after the fiction card, and at the start of a scene that follows one without a clock
	const prev = at.k > 0 ? sb.scenes[spans[at.k - 1].index] : null;
	const continues = !!prev?.clock && !!CLOCK_SLOT[format][prev.type];
	const shownFrom = Math.max(continues ? -Infinity : at.span.from, blocked ? FICTION_SHOW.to : -Infinity);
	const p = shownFrom === -Infinity ? 1 : entry(frame, shownFrom, CLOCK_IN);
	if (p <= 0) return null;

	const digits = view.time ? clockDigits(format, view.time) : null;
	if (view.time && !digits) throw new Error(`scene ${sc.id}: the countdown "${view.time}" does not fit the corner clock at ${S.digits.minSize} px`);
	const f = fontFor(sb.lang, 'heading', S.digits.weight);
	const dayH = view.day ? daySpec.box.h : 0;
	const timeTop = S.padY + dayH + (view.day && hasTime ? S.rowGap : 0);
	const barH = digits ? Math.round(digits.size * 0.62) : 0;
	return (
		<div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, clipPath: `inset(0 0 ${(1 - p) * 100}% 0)`}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: C.slate, borderRadius: R.m}} />
			{view.day ? <Lines fit={dayFit} spec={daySpec} lang={sb.lang} color={hasTime ? C.onDarkMuted : C.onDark} box={{x: S.padX, y: S.padY, w: daySpec.box.w, h: daySpec.box.h}} /> : null}
			{digits
				? digits.cells.map((cell, i) => (
						<div
							key={i}
							style={{
								position: 'absolute',
								left: S.padX + cell.x,
								top: timeTop,
								width: cell.w,
								height: S.digits.row,
								lineHeight: `${S.digits.row}px`,
								textAlign: 'center',
								fontFamily: f.fontFamily,
								fontWeight: f.fontWeight,
								fontSize: digits.size,
								color: C.onDark,
								whiteSpace: 'pre',
							}}
						>
							{cell.ch}
						</div>
					))
				: null}
			{digits && view.paused
				? [0, 1].map((k) => (
						<div
							key={`p${k}`}
							style={{
								position: 'absolute',
								left: S.padX + digits.pauseX + k * (S.pause.bar + S.pause.gap),
								top: timeTop + Math.round((S.digits.row - barH) / 2),
								width: S.pause.bar,
								height: barH,
								backgroundColor: C.onDark,
								borderRadius: 1,
							}}
						/>
					))
				: null}
		</div>
	);
};
