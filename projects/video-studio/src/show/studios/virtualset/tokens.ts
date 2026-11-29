/**
 * Colour roles of the "virtual set" look. Every value is an existing palette token (ART_GUIDE CV1): BRAND and
 * PROP_COLORS from src/characters/palette.ts, plus the chart token the show's theme already uses for secondary text.
 * No additions, no opacity tints, no gradients. L* values (measured) are noted because the look is planned in values
 * first (CV4): light behind Zoo, dark shapes away from him.
 */
import {BRAND, PROP_COLORS} from '../../../characters/palette.ts';
import {G} from '../../graphics/theme.ts';

export const T = {
	ink: BRAND.nearBlack, // L* 3.3   outlines, posts
	slate: BRAND.slate, // L* 9.2   desk front, label plates, near shapes
	dark: PROP_COLORS.chairBase, // L* 22.7  dark masses of a story scene
	mid: PROP_COLORS.chair, // L* 40.9  mid masses (also Badger's seat)
	midShadow: PROP_COLORS.chairShadow, // L* 31.1  the one shadow tone of `mid`
	dusk: PROP_COLORS.deskShadow, // L* 70.9  outer sky, contact shadows on the ground and the desk top
	silver: BRAND.silver, // L* 82.6  desk top, light objects' shadow tone
	ground: BRAND.backgroundShadow, // L* 84.4  ground plane and the far city (one tone, one silhouette)
	sky: BRAND.background, // L* 91.9  the light zone behind the anchors
	light: BRAND.offWhite, // L* 96.8  sun, lit windows, cards
	teal: BRAND.teal, // decoration only: the desk inlay, the beacon, small marks
	inkMuted: G.inkMuted, // secondary text on off-white (the show theme's token)
} as const;

/** House line and corner scale at 1080p (ART_GUIDE SL4, SL5, SL12). */
export const OUTLINE = 4;
export const DETAIL = 2.5;
export const R = {s: 4, m: 8, l: 16} as const;
