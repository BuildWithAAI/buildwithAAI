/**
 * "The network desk" look: colour roles. Every value is an existing palette token (ART_GUIDE CV1): the brand tokens,
 * the prop greys with their one shadow tone each, Badger's teal tag shadow and two chart tokens for text on slate.
 * This look adds NO colours (paletteAdditions is empty).
 */
import {BADGER_COLORS, BRAND, LINE, PROP_COLORS} from '../../../../characters/palette';
import {CHART_DARK, CHART_LIGHT} from '../../../../charts/tokens';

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
	/** Secondary text on off-white and on slate (chart axis tokens, as the show theme uses them). */
	inkMuted: CHART_LIGHT.axisText,
	onSlateMuted: CHART_DARK.axisText,
	/** Rules and tracks on a slate board (chart grid token). */
	slateRule: CHART_DARK.grid,
} as const;

/** Stroke widths in stage units (the camera scales them: 3.5 x S px, kept within 3-6 px, ART_GUIDE SL5). */
export const W = {outline: LINE.width, detail: LINE.detailWidth, wall: 2.5} as const;
