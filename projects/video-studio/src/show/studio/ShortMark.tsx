/**
 * L5 in a Short (C2 repair 2): the channel mark ("Zoodger News", the render's channelName) on the dark band of the desk
 * in every Short camera of the newsroom (the desk slab) and the ops desk (the console's slate lip), as the virtual set
 * carries it on its band: a teal square, then the name in off-white, right-aligned at x 950 (out of the Shorts
 * buttons column), 26 px text centred on the band. Fills are the studio's own palette tokens.
 */
import React from 'react';
import {fontFor} from '../../episode/i18n/fonts';
import {measureFor} from '../../episode/text/measure';
import type {Lang} from '../types';

/** Right edge (px) and text size of the mark; the square and gap follow the virtual set's Short mark. */
export const SHORT_MARK = {right: 950, size: 26, sq: 12, gap: 10, maxW: 420} as const;

export const ShortMark: React.FC<{cy: number; name: string; lang: Lang; text: string; square: string}> = ({cy, name, lang, text, square}) => {
	// measured with the browser's own metrics (the show renders only after loadLangFonts(lang) has resolved)
	const font = fontFor(lang, 'heading', 900);
	const w = Math.min(measureFor(font)(name, SHORT_MARK.size), SHORT_MARK.maxW - SHORT_MARK.sq - SHORT_MARK.gap);
	return (
		<g data-part="shortMark">
			<rect x={SHORT_MARK.right - w - SHORT_MARK.gap - SHORT_MARK.sq} y={cy - SHORT_MARK.sq / 2} width={SHORT_MARK.sq} height={SHORT_MARK.sq} fill={square} />
			<text x={SHORT_MARK.right} y={cy} textAnchor="end" dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={font.fontWeight} fontSize={SHORT_MARK.size} fill={text}>
				{name}
			</text>
		</g>
	);
};
