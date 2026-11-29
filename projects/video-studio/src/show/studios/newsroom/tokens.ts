/**
 * "The network desk" look: colour roles. Every value is an existing palette token (ART_GUIDE CV1): the brand tokens,
 * the prop greys with their one shadow tone each, Badger's teal tag shadow and two chart tokens for text on slate.
 * This look adds NO colours (paletteAdditions is empty).
 */
import {BADGER_COLORS, BRAND, LINE, PROP_COLORS} from '../../../characters/palette.ts';
import {G} from '../../graphics/theme.ts';
// no show-theme token has these values: the palette tokens under a local alias (spec.ts PALETTE_ALIASES)
import {CHART_DARK as ON_SLATE} from '../../../charts/tokens.ts';

export const N = {
	ink: BRAND.nearBlack,
	slate: BRAND.slate,
	/** A dark grey one step above slate (keyboard token): interiors of dark objects. */
	dark: PROP_COLORS.keyboard,
	mid: PROP_COLORS.chair,
	midShade: PROP_COLORS.chairShadow,
	silver: BRAND.silver,
	silverShade: PROP_COLORS.deskShadow,
	offWhite: BRAND.offWhite,
	/** The off-white's one shadow tone (the sneaker / coat shadow token). */
	offWhiteShade: BADGER_COLORS.coatShadow,
	bg: BRAND.background,
	bgShade: BRAND.backgroundShadow,
	teal: BRAND.teal,
	tealShade: BADGER_COLORS.tagShadow,
	/** Secondary text on off-white (the show theme's) and on slate (the axis-text token of the dark palette). */
	inkMuted: G.inkMuted,
	onSlateMuted: ON_SLATE.axisText,
	/** Rules and tracks on a slate board (the dark palette's grid token). */
	slateRule: ON_SLATE.grid,
} as const;

/** Stroke widths in stage units (the camera scales them: 3.5 x S px, kept within 3-6 px, ART_GUIDE SL5). */
export const W = {outline: LINE.width, detail: LINE.detailWidth, wall: 2.5} as const;
