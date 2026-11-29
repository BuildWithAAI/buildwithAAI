/**
 * C5 (L5): the channel mark ("Zoodger News", the render's channelName) as a small slate chip in the landscape bottom
 * strap of a studio whose own mark is part of the set (spec.channelBug), as on boards A and C: a teal square, then the
 * name in off-white. Anchored at the box's frame-side edge (right at x 1824, else left). Flat, palette tokens only.
 */
import React from 'react';
import type {Lang} from '../types';
import type {Box} from '../diagram/layout';
import {fontFor} from '../../episode/i18n/fonts';
import {measureFor} from '../../episode/text/measure';
import {G, OUTLINE, R} from '../graphics/theme';

/** Text size, the teal square, the gap after it and the chip's side padding (px). */
export const BUG_TEXT = {size: 24, sq: 12, gap: 10, pad: 16} as const;

/** The chip's drawn width for a name (never wider than the box). */
export const bugWidth = (name: string, lang: Lang, box: Box): number => {
	const font = fontFor(lang, 'heading', 900);
	return Math.min(box.w, Math.ceil(measureFor(font)(name, BUG_TEXT.size)) + BUG_TEXT.sq + BUG_TEXT.gap + 2 * BUG_TEXT.pad);
};

export const ChannelBug: React.FC<{box: Box; name: string; lang: Lang}> = ({box, name, lang}) => {
	const font = fontFor(lang, 'heading', 900);
	const w = bugWidth(name, lang, box);
	const right = box.x + box.w >= 1824;
	const x = right ? box.x + box.w - w : box.x;
	return (
		<div data-part="channelBug" style={{position: 'absolute', left: x, top: box.y, width: w, height: box.h, boxSizing: 'border-box', backgroundColor: G.slate, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m}}>
			<div style={{position: 'absolute', left: BUG_TEXT.pad, top: (box.h - BUG_TEXT.sq) / 2 - OUTLINE, width: BUG_TEXT.sq, height: BUG_TEXT.sq, backgroundColor: G.teal, borderRadius: 2}} />
			<div style={{position: 'absolute', left: BUG_TEXT.pad + BUG_TEXT.sq + BUG_TEXT.gap, top: 0, height: box.h - 2 * OUTLINE, lineHeight: `${box.h - 2 * OUTLINE}px`, fontFamily: font.fontFamily, fontWeight: font.fontWeight, fontSize: BUG_TEXT.size, color: G.onDark, whiteSpace: 'pre'}}>
				{name}
			</div>
		</div>
	);
};
