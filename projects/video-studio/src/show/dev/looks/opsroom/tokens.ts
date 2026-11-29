/**
 * Colour and type tokens of the "security operations desk" look (dev style frames).
 * Every colour is an existing palette token (ART_GUIDE CV1): BRAND, PROP_COLORS, ZOO_COLORS and BADGER_COLORS from
 * src/characters/palette.ts and the light-surface chart text token. The look adds NO colour of its own.
 *
 * Value plan (CV4), lightest to darkest:
 *   lit screens  off-white 96.8 / background 91.9      the monitors are the brightest things in the room
 *   desk light   the console (worktop and front) and Zoo's chair 83, skin 81
 *   equipment    Badger's chair 41, the vault 44
 *   room         the wall between the monitors 31 (never behind Zoo: the lit main board is, CV4b)
 *   ink          slate 9 and near-black 3: bezels, plates, the headline rail, Zoo's clothes
 * Teal is only ever a small lamp (CV5).
 */
import {BADGER_COLORS, BRAND, PROP_COLORS, ZOO_COLORS} from '../../../../characters/palette';
import {CHART_LIGHT} from '../../../../charts/tokens';
import {FONTS} from '../../../../brand/fonts';

export const C = {
	ink: BRAND.nearBlack,
	slate: BRAND.slate,
	silver: BRAND.silver,
	offWhite: BRAND.offWhite,
	bg: BRAND.background,
	bgShadow: BRAND.backgroundShadow,
	teal: BRAND.teal,
	/** Silver's one shadow tone. */
	silverShadow: PROP_COLORS.deskShadow,
	/** The studio wall between the monitors: a dim grey (L* 31), so every lit screen reads brighter than the room. */
	wall: PROP_COLORS.chairShadow,
	/** Equipment grey: the console body, the vault. One shadow tone. */
	steel: PROP_COLORS.monitor,
	steelShadow: PROP_COLORS.monitorShadow,
	grey: PROP_COLORS.chair,
	greyShadow: PROP_COLORS.chairShadow,
	graphite: PROP_COLORS.keyboard,
	base: PROP_COLORS.chairBase,
	/** Off-white's one shadow tone (Badger's coat shadow, the sneaker shadow). */
	offWhiteShadow: BADGER_COLORS.coatShadow,
	midLine: ZOO_COLORS.sneakerLine,
	/** Secondary text on a light plate. */
	inkMuted: CHART_LIGHT.axisText,
} as const;

export const F = {heading: FONTS.heading, body: FONTS.body, display: FONTS.display} as const;

/** House outline for screen-space graphics (px) and the corner scale (ART_GUIDE SL4, SL12). */
export const OUTLINE = 4;
export const R = {s: 4, m: 8, l: 16} as const;
/**
 * The same corner scale for set pieces, in STAGE units (4 / 8 / 16, or fully round): like the outline, a set piece's
 * corner scales with the camera, so a monitor keeps one shape from the wide shot to the close-up.
 */
export const RS = {s: 4, m: 8, l: 16} as const;

/**
 * Stroke weights in STAGE units, the characters' own (LINE.width 3.5): the cameras (S 0.94-1.7) scale the outline to
 * 3.3-5.95 px and the detail line to 2.2-3.9 px on screen (SL5: 3-6 px and 2-4 px).
 */
export const SW = 3.5;
export const DW = 2.3;

export type Topic = 'neutral' | 'hack' | 'courts' | 'launch' | 'opsec';
export const TOPICS: readonly Topic[] = ['neutral', 'hack', 'courts', 'launch', 'opsec'];
