/**
 * The one DEVELOPING tab of the news furniture (F2, F7): an off-white plate with the house outline, an ink dot, the
 * label in ink and the "as of" time on its own line in inkMuted, as the podcast DevelopingBadge draws it. Both tones
 * use the same tab. Text is fitted with useFit (it throws rather than clip). It carries data-news="developing" and
 * data-badge="developing", so the DOM checks count exactly one per frame.
 */
import React from 'react';
import type {Lang} from '../types';
import type {DevelopingText} from '../studio/types';
import {G, OUTLINE, R} from '../graphics/theme';
import {t, useFit} from '../graphics/text';
import {fontFor} from '../../episode/i18n/fonts';
import {FURNITURE_ROWS} from './rules';

const PAD = 64; // dot + left inset + right inset
const LABEL = t('heading', 900, 30, 24, 1, 1.0, {letterSpacing: 0.06});
const AS_OF = t('body', 600, 24, 24, 1, 1.0);

export type DevelopingFit = {label: string; labelSize: number; asOf: string; asOfSize: number; w: number; h: number};

/** Fits the tab's two lines within maxW (throws when they cannot fit); w and h are the tab's drawn size. */
export const useDevelopingFit = (dev: DevelopingText | null, lang: Lang, maxW: number): DevelopingFit | null => {
	const main = useFit(dev?.label ?? '', LABEL, lang, maxW - PAD, 34, 'DEVELOPING label');
	const sub = useFit(dev?.asOf ?? '', AS_OF, lang, maxW - PAD, 28, 'DEVELOPING as-of');
	if (!dev) return null;
	const w = Math.ceil(Math.max(main.width, dev.asOf ? sub.width : 0)) + PAD;
	return {label: main.lines[0] ?? '', labelSize: main.fontSize, asOf: dev.asOf ? (sub.lines[0] ?? '') : '', asOfSize: sub.fontSize, w, h: dev.asOf ? FURNITURE_ROWS.landscape.developing : FURNITURE_ROWS.landscape.developingBare};
};

/** Draws a fitted tab with its left edge at x, top at y. */
export const DevelopingTabAt: React.FC<{fit: DevelopingFit; x: number; y: number; lang: Lang}> = ({fit, x, y, lang}) => {
	const fm = fontFor(lang, 'heading', 900);
	const fs = fontFor(lang, 'body', 600);
	return (
		<div data-news="developing" data-badge="developing" style={{position: 'absolute', left: x, top: y, width: fit.w, height: fit.h}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: G.card, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
			<div style={{position: 'absolute', left: 20, top: 21, width: 14, height: 14, backgroundColor: G.ink, borderRadius: 7}} />
			<div style={{position: 'absolute', left: 44, top: 10, height: 36, lineHeight: '36px', fontFamily: fm.fontFamily, fontWeight: fm.fontWeight, fontSize: fit.labelSize, letterSpacing: '0.06em', color: G.ink, whiteSpace: 'pre'}}>
				{fit.label}
			</div>
			{fit.asOf ? (
				<div style={{position: 'absolute', left: 44, top: 46, height: 28, lineHeight: '28px', fontFamily: fs.fontFamily, fontWeight: fs.fontWeight, fontSize: fit.asOfSize, color: G.inkMuted, whiteSpace: 'pre'}}>
					{fit.asOf}
				</div>
			) : null}
		</div>
	);
};

/** Vertical: DEVELOPING alone at the header row's right (its developingRight slot). */
export const DevelopingTab: React.FC<{dev: DevelopingText; right: number; y: number; maxW: number; lang: Lang}> = ({dev, right, y, maxW, lang}) => {
	const fit = useDevelopingFit(dev, lang, maxW);
	if (!fit) return null;
	return <DevelopingTabAt fit={fit} x={right - fit.w} y={y} lang={lang} />;
};
