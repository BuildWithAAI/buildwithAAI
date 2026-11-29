/**
 * The rundown card's "developing" marker (L1): DEVELOPING is a label on a story, so the rundown marks each developing
 * story's own line instead of putting the tab on the head scene. A small off-white pill with the house outline, an ink
 * dot and the label (showUi developingMark) in ink, fitted within RUNDOWN_MARK_MAXW (it throws rather than clip; the
 * T5b probe measures it in en and es). It carries data-news="mark" for the DOM checks.
 */
import React from 'react';
import type {Lang} from '../types';
import {G, OUTLINE, R} from '../graphics/theme';
import {t, useFit} from '../graphics/text';
import {fontFor} from '../../episode/i18n/fonts';

import {RUNDOWN_MARK_H, RUNDOWN_MARK_MAXW} from './rules';
export {RUNDOWN_MARK_H, RUNDOWN_MARK_MAXW};
const PAD = 52; // dot + insets
const SPEC = t('body', 700, 26, 24, 1, 1.0);

export type MarkFit = {text: string; size: number; w: number};

/** Fits the marker label (throws when it cannot fit RUNDOWN_MARK_MAXW at 24 px); null without a label. */
export const useMarkFit = (label: string | null, lang: Lang): MarkFit | null => {
	const fit = useFit(label ?? '', SPEC, lang, RUNDOWN_MARK_MAXW - PAD, RUNDOWN_MARK_H - 2 * OUTLINE, 'rundown developing marker');
	if (!label) return null;
	return {text: fit.lines[0] ?? '', size: fit.fontSize, w: Math.ceil(fit.width) + PAD};
};

/** Draws a fitted marker with its right edge at `right`, vertically centred on `cy`. */
export const RundownMark: React.FC<{fit: MarkFit; right: number; cy: number; lang: Lang}> = ({fit, right, cy, lang}) => {
	const font = fontFor(lang, 'body', 700);
	return (
		<div data-news="mark" style={{position: 'absolute', left: right - fit.w, top: cy - RUNDOWN_MARK_H / 2, width: fit.w, height: RUNDOWN_MARK_H}}>
			<div style={{position: 'absolute', inset: 0, backgroundColor: G.card, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
			<div style={{position: 'absolute', left: 16, top: (RUNDOWN_MARK_H - 12) / 2, width: 12, height: 12, backgroundColor: G.ink, borderRadius: 6}} />
			<div style={{position: 'absolute', left: 36, top: 0, height: RUNDOWN_MARK_H, lineHeight: `${RUNDOWN_MARK_H}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: fit.size, color: G.ink, whiteSpace: 'pre'}}>
				{fit.text}
			</div>
		</div>
	);
};
