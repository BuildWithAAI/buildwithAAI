/** Text specs for fitted show text (pure: validation reads them without the browser; text.tsx fits them). */
import type {FontRole} from '../../episode/i18n/fonts';

export type TextSpec = {
	role: FontRole;
	weight: number;
	maxSize: number;
	minSize: number; // never below 24 px (ART_GUIDE SL10)
	maxLines: number;
	lineHeight: number;
	uppercase?: boolean;
	balance?: boolean;
	ellipsis?: boolean; // shorten with "…" instead of failing (source titles only)
	letterSpacing?: number; // em
};

export const t = (role: FontRole, weight: number, maxSize: number, minSize: number, maxLines: number, lineHeight = 1.12, extra: Partial<TextSpec> = {}): TextSpec => ({
	role,
	weight,
	maxSize,
	minSize,
	maxLines,
	lineHeight,
	...extra,
});
