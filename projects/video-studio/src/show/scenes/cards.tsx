/**
 * Card building blocks for the segment scenes: a card (with a slate header strip only when the scene has its own
 * title: the segment's name is already in the header row's tag), a label pill, and the header row (segment tag +
 * the persistent DEVELOPING badge, placed away from the on-camera face). In news mode the header row draws only the
 * segment tag, at the camera's slot (or not at all where the furniture rules give that place to the topic tag): the
 * topic tag and the one DEVELOPING are the furniture layer's, drawn once per frame outside the transitions (F0, F2).
 */
import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {Lang} from '../types';
import {Card, CardHeader, DevelopingBadge, SegmentTag, type Box} from '../graphics/parts';
import {FitText, t, useFit} from '../graphics/text';
import {G, OUTLINE, R} from '../graphics/theme';
import {fontFor} from '../../episode/i18n/fonts';
import {headerSlots} from '../layout/boxes';
import {segmentTag} from '../segments';
import {showLabel} from '../ui';
import {developingOf} from '../validate';
import {formatAsOf} from '../sources';
import {cardFrom, scenePlacement, type SceneCtx} from './common';
import {cardStatic, planRunAt} from '../perf/plan';
import {placementAt} from '../furniture/rules';

export const headerH = (format: 'landscape' | 'vertical') => (format === 'landscape' ? 84 : 72);

/** A card; with `title`, a slate header strip on top. Children are positioned in frame px. */
export const PanelCard: React.FC<{box: Box; title?: string | null; lang: Lang; format: 'landscape' | 'vertical'; children?: React.ReactNode}> = ({box, title, lang, format, children}) => (
	<>
		<Card box={box} />
		{title ? (
			<>
				<CardHeader text={title} box={{x: box.x + OUTLINE, y: box.y + OUTLINE, w: box.w - 2 * OUTLINE, h: headerH(format) - OUTLINE}} lang={lang} />
				<div style={{position: 'absolute', left: box.x, top: box.y + headerH(format) - 1, width: box.w, height: OUTLINE, backgroundColor: G.ink}} />
			</>
		) : null}
		{children}
	</>
);

/** Space the header strip takes inside a PanelCard (0 without a title). */
export const headerSpace = (title: string | null | undefined, format: 'landscape' | 'vertical') => (title ? headerH(format) : 0);

/** A small pill: near-black fill with off-white text (labels such as "We said", or the per-story DEVELOPING). */
export const Pill: React.FC<{text: string; x: number; y: number; lang: Lang; h?: number; maxW?: number; tone?: 'ink' | 'slate' | 'light'; letterSpacing?: number}> = ({
	text,
	x,
	y,
	lang,
	h = 48,
	maxW = 600,
	tone = 'ink',
	letterSpacing = 0.04,
}) => {
	const fit = useFit(text, {role: 'heading', weight: 900, maxSize: Math.round(h * 0.54), minSize: 24, maxLines: 1, lineHeight: 1, letterSpacing}, lang, maxW - 36, h, 'label pill');
	const font = fontFor(lang, 'heading', 900);
	const w = Math.ceil(fit.width + fit.fontSize * letterSpacing * Array.from(fit.text).length) + 36;
	const bg = tone === 'ink' ? G.ink : tone === 'slate' ? G.slate : G.card;
	const fg = tone === 'light' ? G.ink : G.onDark;
	const inner = h - (tone === 'light' ? 2 * OUTLINE : 0);
	return (
		<div style={{position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: R.m, backgroundColor: bg, boxSizing: 'border-box', border: tone === 'light' ? `${OUTLINE}px solid ${G.ink}` : undefined}}>
			<div style={{position: 'absolute', left: tone === 'light' ? 18 - OUTLINE : 18, top: 0, height: inner, lineHeight: `${inner}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: fit.fontSize, letterSpacing: `${letterSpacing}em`, color: fg, whiteSpace: 'pre'}}>
				{fit.lines[0]}
			</div>
		</div>
	);
};

/** News sign-off: the button chip (a slate plate with a teal mark and the button's text, one line, BUTTON_MAX_CHARS). */
export const ButtonChip: React.FC<{text: string; box: Box; lang: Lang}> = ({text, box, lang}) => {
	// C5: the plate is sized to its text (it was the box's full width with the word only at its left); the box stays its bound
	const fit = useFit(text, t('heading', 800, 40, 26, 1, 1.0), lang, box.w - 86, box.h, 'sign-off button');
	const w = Math.min(box.w, Math.ceil(fit.width) + 86);
	return (
		<>
			<div data-news="button" style={{position: 'absolute', left: box.x, top: box.y, width: w, height: box.h, backgroundColor: G.slate, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
			<div style={{position: 'absolute', left: box.x + 26, top: box.y + box.h / 2 - 8, width: 16, height: 16, backgroundColor: G.teal, borderRadius: 3}} />
			<FitText text={text} spec={t('heading', 800, 40, 26, 1, 1.0)} lang={lang} box={{x: box.x + 58, y: box.y, w: w - 86, h: box.h}} color={G.onDark} valign="center" what="sign-off button" />
		</>
	);
};

/** The header row: the segment's recurring name (entering when the segment starts) and the DEVELOPING badge. */
export const HeaderRow: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	if (ctx.staged.news) return <NewsSegmentTag ctx={ctx} />;
	const shot = ctx.plan.scenes[ctx.k].shot;
	const slots = headerSlots(ctx.format, shot);
	const key = segmentTag(ctx.seg, ctx.sc);
	const dev = developingOf(ctx.sb);
	return (
		<>
			{key ? <SegmentTag label={showLabel(ctx.sb, key)} x={slots.tag.x} y={slots.tag.y} lang={ctx.lang} at={ctx.segmentStart ? 2 : -100} maxW={slots.tag.maxW} /> : null}
			{dev ? (
				<DevelopingBadge
					label={dev.label ?? showLabel(ctx.sb, 'developing')}
					asOf={dev.asOf ? `${showLabel(ctx.sb, 'asOf')} ${formatAsOf(dev.asOf, ctx.lang)}` : null}
					right={slots.badge.right}
					y={slots.badge.y}
					lang={ctx.lang}
				/>
			) : null}
		</>
	);
};

/** News mode: the segment's recurring name at the camera's slot (furniture rules decide whether it shows). */
const NewsSegmentTag: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const local = useCurrentFrame();
	// the placement at this frame: a scene that opens on another camera (an establishing or picture-change opening) has
	// that camera's slots until its own run starts (C4: the One Fix lost its name for the whole scene)
	const p = ctx.staged.news ? placementAt(ctx.sb, ctx.staged, ctx.plan.scenes, ctx.span.from + local, ctx.captions) : scenePlacement(ctx);
	// the segment's name belongs to its card: it is off while another camera's run hides the card (a cutaway)
	if (!p?.segmentTag || !p.segmentTagSlot || !planRunAt(ctx.plan, ctx.k, local).card) return null;
	const slot = p.segmentTagSlot;
	const sp = ctx.plan.scenes[ctx.k];
	// it enters with the scene's card (never over an empty wall before it); a static card's tag is simply there
	const at = cardStatic(ctx.plan, ctx.k, ctx.segmentStart) ? -100 : sp.hasCard ? Math.max(2, sp.reveals.card) : ctx.segmentStart ? 2 : -100;
	return (
		<div data-news="segment">
			<SegmentTag label={p.segmentTag} x={slot.x} y={slot.y} lang={ctx.lang} at={at} maxW={slot.maxW} news from={cardFrom(ctx)} />
		</div>
	);
};
