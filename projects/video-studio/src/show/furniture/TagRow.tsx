/**
 * The topic tag and the tag row (F1, F7). The tag names the kind of story (INCIDENT, REGULATION...), never a verdict.
 *  - onLight (newsroom): slate tag, off-white text. onDark (virtualset, opsroom): off-white tag, ink text. Both: a
 *    small teal square (decoration only) and the 4 px house outline.
 *  - The row is the tag, then the DEVELOPING tab, laid out from the slot's aligned edge and fitted within its maxW:
 *    the tab is fitted first and the tag gets what is left. When the tag cannot fit beside the tab even at its 24 px
 *    floor (measured), a row with `stack` puts the tab on its own line (tagRowLayout) and the tag gets the whole
 *    width; a row without `stack` keeps them side by side and useFit throws. Still exactly one DEVELOPING.
 */
import React from 'react';
import type {Format, Lang} from '../types';
import type {DevelopingText, FurnitureTone, TagRowSlot} from '../studio/types';
import {G, OUTLINE, R} from '../graphics/theme';
import {t, useFit} from '../graphics/text';
import {fontFor} from '../../episode/i18n/fonts';
import {DevelopingTabAt, useDevelopingFit} from './DevelopingTab';
import {FURNITURE_ROWS, tagRowLayout} from './rules';
import {useFits} from './trialFit';

const PAD = 62; // teal square + insets
const SPEC: Record<Format, ReturnType<typeof t>> = {
	landscape: t('heading', 900, 30, 24, 1, 1.0, {letterSpacing: 0.06}),
	vertical: t('heading', 900, 32, 24, 1, 1.0, {letterSpacing: 0.06}),
};

export type TagFit = {text: string; size: number; w: number; h: number};

/** Fits the tag within maxW (throws when it cannot fit); null when there is no tag. */
export const useTagFit = (tag: string | null, format: Format, lang: Lang, maxW: number): TagFit | null => {
	const h = FURNITURE_ROWS[format].tag;
	const fit = useFit(tag ?? '', SPEC[format], lang, Math.max(1, maxW - PAD), h - 2 * OUTLINE, 'topic tag');
	if (!tag) return null;
	return {text: fit.lines[0] ?? '', size: fit.fontSize, w: Math.ceil(fit.width) + PAD, h};
};

export const tagColors = (tone: FurnitureTone): {fill: string; text: string} => (tone === 'onLight' ? {fill: G.slate, text: G.onDark} : {fill: G.card, text: G.ink});

/** Draws a fitted tag with its left edge at x, top at y. */
export const TopicTagAt: React.FC<{fit: TagFit; x: number; y: number; tone: FurnitureTone; lang: Lang}> = ({fit, x, y, tone, lang}) => {
	const font = fontFor(lang, 'heading', 900);
	const c = tagColors(tone);
	return (
		<div data-news="tag" style={{position: 'absolute', left: x, top: y, width: fit.w, height: fit.h}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: c.fill, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
			<div style={{position: 'absolute', left: 18, top: (fit.h - 14) / 2, width: 14, height: 14, backgroundColor: G.teal, borderRadius: 3}} />
			<div style={{position: 'absolute', left: 44, top: 0, height: fit.h, lineHeight: `${fit.h}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: fit.size, letterSpacing: '0.06em', color: c.text, whiteSpace: 'pre'}}>
				{fit.text}
			</div>
		</div>
	);
};

/** Gap between the tag and the DEVELOPING tab (px). */
export const ROW_GAP = FURNITURE_ROWS.landscape.gap;

/** True when the tag fits within maxW at its 24 px floor (a trial: never throws). */
export const useTagFits = (tag: string | null, format: Format, lang: Lang, maxW: number): boolean => useFits(tag ?? '', SPEC[format], lang, Math.max(1, maxW - PAD), FURNITURE_ROWS[format].tag - 2 * OUTLINE);

/** The tag row at its slot: the tag (if any) and DEVELOPING (if any), side by side or, when they do not fit, stacked. */
export const TagRow: React.FC<{slot: TagRowSlot; tag: string | null; developing: DevelopingText | null; tone: FurnitureTone; format: Format; lang: Lang}> = ({slot, tag, developing, tone, format, lang}) => {
	const dev = useDevelopingFit(developing, lang, slot.maxW);
	const beside = slot.maxW - (dev ? dev.w + ROW_GAP : 0);
	const fitsBeside = useTagFits(tag, format, lang, beside);
	const stacked = !!(slot.stack && tag && dev && !fitsBeside);
	const tagFit = useTagFit(tag, format, lang, stacked ? slot.maxW : beside);
	if (!dev && !tagFit) return null;
	const at = tagRowLayout(slot, format, tagFit ? tagFit.w : null, dev, stacked);
	return (
		<>
			{tagFit && at.tag ? <TopicTagAt fit={tagFit} x={at.tag.x} y={at.tag.y} tone={tone} lang={lang} /> : null}
			{dev && at.dev ? <DevelopingTabAt fit={dev} x={at.dev.x} y={at.dev.y} lang={lang} /> : null}
		</>
	);
};
