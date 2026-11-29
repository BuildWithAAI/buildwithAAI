/**
 * The lower third's source tier (F3, F6, F7): "Source: Outlet A · Outlet B" for THIS headline scene. Attribution is
 * rule-bearing, so it is never shortened: no ellipsis, and useFit throws when the line cannot fit at 24 px.
 *  - Landscape 48 px tall with 34 px text; vertical 44 px with 30 px text.
 *  - onLight: off-white tier, ink text. onDark: slate tier, off-white text. 4 px outline in both.
 */
import React from 'react';
import type {Format, Lang} from '../types';
import type {Box} from '../diagram/layout';
import type {FurnitureTone} from '../studio/types';
import {G, OUTLINE, R} from '../graphics/theme';
import {t, useFit} from '../graphics/text';
import {fontFor} from '../../episode/i18n/fonts';

const PAD = 40;
const SPEC: Record<Format, ReturnType<typeof t>> = {
	landscape: t('body', 700, 34, 24, 1, 1.0),
	vertical: t('body', 700, 30, 24, 1, 1.0),
};

export const sourceText = (label: string, publishers: string[]): string => `${label}: ${publishers.join(' · ')}`;

export const sourceColors = (tone: FurnitureTone): {fill: string; text: string} => (tone === 'onLight' ? {fill: G.card, text: G.ink} : {fill: G.slate, text: G.onDark});

/** `box` is the tier's worst-case box (sourceMaxW wide); the tier hugs its text from the aligned edge. */
export const SourceTier: React.FC<{text: string; box: Box; align: 'left' | 'right'; tone: FurnitureTone; format: Format; lang: Lang; style?: React.CSSProperties}> = ({text, box, align, tone, format, lang, style}) => {
	const fit = useFit(text, SPEC[format], lang, box.w - PAD, box.h - 2 * OUTLINE, 'source tier');
	const font = fontFor(lang, 'body', 700);
	const c = sourceColors(tone);
	const w = Math.ceil(fit.width) + PAD;
	return (
		<div data-news="source" style={{position: 'absolute', left: align === 'left' ? box.x : box.x + box.w - w, top: box.y, width: w, height: box.h, ...style}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: c.fill, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
			<div style={{position: 'absolute', left: PAD / 2, top: 0, height: box.h, lineHeight: `${box.h}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: fit.fontSize, color: c.text, whiteSpace: 'pre'}}>
				{fit.lines[0]}
			</div>
		</div>
	);
};
