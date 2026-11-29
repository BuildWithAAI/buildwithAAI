/**
 * "The network desk" look: colour roles. `N` holds the brand and prop tokens the story pictures (backdrops/) and the
 * furniture still use. `D` is the colour set of the round D desk and room (owner decision 2026-11-29: colour in the
 * news studios), every value from the news palette (graphics/newsPalette.ts), never a literal here.
 */
import {BADGER_COLORS, BRAND, LINE, PROP_COLORS} from '../../../characters/palette.ts';
import {G} from '../../graphics/theme.ts';
import {NEWS_PALETTE as P} from '../../graphics/newsPalette.ts';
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

/**
 * Round D (owner, 2026-11-29): the room and the desk. Values first (CV4): a dark room (navy 14.6) around a light dusk
 * band behind the two heads (peach 89.5, lilac 61.8); the host's light cushion (ice 77.2) behind his dark jacket
 * (CV4b); the dog's dark plum cushion (30.3) behind his white head (CV4a); one warm accent (amber).
 */
export const D = {
	room: P.navy,
	roomLift: P.navyLift,
	skyTop: P.indigo,
	sky2: P.violet,
	sky3: P.lilac,
	glow: P.peach,
	farCity: P.violet,
	nearCity: P.indigo,
	window: P.amber,
	truss: P.cobalt,
	lens: P.amber,
	deskTop: P.indigo,
	deskFront: P.cobalt,
	deskLip: P.amber,
	strip: P.ice,
	stripOuter: P.lilac,
	kick: P.plum,
	shell: P.cobalt,
	shellShade: P.cobaltShade,
	hostCushion: P.ice,
	dogCushion: P.plum,
	/** The story screens: the picture's sky and the ground band under its horizon. */
	screenSky: P.ice,
	screenGround: P.lilac,
	screenTab: P.amber,
	ink: BRAND.nearBlack,
	offWhite: BRAND.offWhite,
	teal: BRAND.teal,
} as const;

/** Stroke widths in stage units (the camera scales them: 3.5 x S px, kept within 3-6 px, ART_GUIDE SL5). */
export const W = {outline: LINE.width, detail: LINE.detailWidth, wall: 2.5} as const;
