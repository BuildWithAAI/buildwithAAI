/** Type tokens of the operations desk (apart from tokens.ts: the brand fonts load font files, which Node cannot). */
import {FONTS} from '../../../brand/fonts';

export const F = {heading: FONTS.heading, body: FONTS.body, display: FONTS.display} as const;
