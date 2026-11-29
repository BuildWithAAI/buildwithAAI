/**
 * A trial fit that never throws (furniture layout decisions only): true when `text` fits w x h with `spec`, measured
 * exactly as useFit (graphics/text.tsx) measures it, letter spacing included. The drawn text always comes from
 * useFit, so text that cannot fit where it is finally placed still throws.
 */
import {useMemo} from 'react';
import type {Lang} from '../types';
import type {TextSpec} from '../graphics/text';
import {fitText, prepText} from '../../episode/text/fit';
import {measureFor} from '../../episode/text/measure';
import {fontFor, lineFactor} from '../../episode/i18n/fonts';
import {UNSPACED} from '../../episode/markup';

export const useFits = (text: string, spec: TextSpec, lang: Lang, w: number, h: number): boolean => {
	const font = fontFor(lang, spec.role, spec.weight);
	return useMemo(() => {
		if (!text) return true;
		const ls = spec.letterSpacing ?? 0;
		const measure = measureFor(font);
		const m = ls ? (x: string, size: number) => measure(x, size) + Array.from(x).length * ls * size : measure;
		const r = fitText(
			prepText(text, spec, lang),
			{maxWidth: w, maxHeight: h, maxSize: spec.maxSize, minSize: spec.minSize, maxLines: spec.maxLines, lineHeight: spec.lineHeight * lineFactor(lang), unspaced: UNSPACED.has(lang), lang, balance: spec.balance, ellipsis: spec.ellipsis},
			m,
		);
		return !r.overflow && r.lines.length <= spec.maxLines;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [text, lang, w, h, spec.maxSize, spec.minSize, spec.maxLines, spec.lineHeight, spec.uppercase, spec.balance, spec.ellipsis, spec.letterSpacing, font.fontFamily, font.fontWeight]);
};
