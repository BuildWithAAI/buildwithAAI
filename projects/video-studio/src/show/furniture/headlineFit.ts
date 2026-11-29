/**
 * Headline fit (pure; engineering finding r3): validation refuses a news headline that cannot fit the lower-third plate
 * in two lines at its floor size in the narrowest lower-third slot of either format, so a storyboard that validates
 * can never throw in useFit at render time ("lower-third headline").
 *  - The plate's text specs live here (LowerThird.tsx draws with them).
 *  - Widths come from PLATE_GLYPHS: the advance width of every glyph of the plate face, measured in the browser by the
 *    T5b probe (dev/furnitureProbe.ts checks the committed table against the face, en and es, and fails on drift).
 *    A headline's width is the sum of its glyphs plus GLYPH_MARGIN; a glyph not in the table counts as the widest
 *    one, so the estimate is never narrower than the browser's. Kerning only narrows a line.
 *  - The fit is the engine's own fitter (episode/text/fit.ts), the one useFit runs, with that measure.
 *  - Scripts the plate face does not draw (hi, zh, ja) are not estimated: their headline stays a warning
 *    (headline.long), as before.
 */
import type {Format, Lang} from '../types.ts';
import {fitText, prepText} from '../../episode/text/fit.ts';
import {t, type TextSpec} from '../graphics/textSpec.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {NEWS_STUDIO_IDS} from '../studio/types.ts';
import {FURNITURE_ROWS} from './rules.ts';
import {PLATE_GLYPHS} from './plateGlyphs.ts';

/** The plate's side inset (each side) and its text specs: one line, then two (useFit throws past two at the floor). */
export const PLATE_PAD = 28;
export const PLATE_OUTLINE = 4;
export const PLATE: Record<Format, {one: TextSpec; two: TextSpec}> = {
	landscape: {one: t('heading', 800, 46, 40, 1, 1.1), two: t('heading', 800, 38, 36, 2, 1.1, {balance: true})},
	vertical: {one: t('heading', 800, 54, 54, 1, 1.1), two: t('heading', 800, 54, 42, 2, 1.1, {balance: true})},
};

/** Languages whose plate face is the Latin heading face the table measures. */
export const PLATE_GLYPH_LANGS: readonly Lang[] = ['en', 'es', 'pt-br', 'it'];
/** Safety margin on every estimated width (the browser's sum of advances is never wider than the table's plus this). */
export const GLYPH_MARGIN = 1.02;

const widest = Math.max(...Object.values(PLATE_GLYPHS.widths));
/** Estimated width (px) of `text` at `size` px in the plate face. */
export const plateWidth = (text: string, size: number): number => {
	let units = 0;
	for (const ch of Array.from(text)) units += PLATE_GLYPHS.widths[ch] ?? widest;
	return (units * size * GLYPH_MARGIN) / PLATE_GLYPHS.size;
};

/** The narrowest lower-third plate text width (px) a format offers, over every news studio camera. */
export const narrowestPlate = (format: Format): number => {
	let w = Infinity;
	for (const id of NEWS_STUDIO_IDS) {
		const spec = STUDIO_SPECS[id];
		for (const cam of spec.cameras(format)) {
			const lt = spec.slots(format, cam)?.lowerThird;
			if (lt) w = Math.min(w, lt.maxW - 2 * PLATE_PAD);
		}
	}
	return w;
};

/** True when the headline fits the plate in at most two lines at the floor in a text box `width` px wide. */
export const headlineFits = (text: string, format: Format, width: number, lang: Lang = 'en'): boolean => {
	const spec = PLATE[format].two;
	const s = prepText(text, spec, lang);
	const r = fitText(s, {maxWidth: width, maxHeight: FURNITURE_ROWS[format].plate2 - 2 * PLATE_OUTLINE, maxSize: spec.maxSize, minSize: spec.minSize, maxLines: spec.maxLines, lineHeight: spec.lineHeight, balance: spec.balance, lang}, plateWidth);
	return !r.overflow && !r.brokeWord;
};

/** The formats whose narrowest plate cannot hold the headline (empty: it fits everywhere; null: not estimated). */
export const headlineMisfits = (text: string, lang: Lang): Format[] | null => {
	if (!PLATE_GLYPH_LANGS.includes(lang)) return null;
	return (['landscape', 'vertical'] as Format[]).filter((f) => !headlineFits(text, f, narrowestPlate(f), lang));
};
