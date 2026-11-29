/**
 * The news studios' colour palette (owner decision 2026-11-29: "I want color, I want a newscaster room like how News
 * stations have. I want a desk with a broadcasting background."). It applies to the news studios only
 * (src/show/studios/newsroom first); the podcast set keeps the plain light-grey ground and the brand tokens.
 *
 * Recorded like ART_GUIDE CV2's additions: flat, opaque colours only. No gradients, no opacity tints, no glow. Each
 * colour has at most one shadow or lift tone, named after it. L* (CIE, D65) in brackets, measured with
 * studio/checks.ts tokenLightness.
 *
 * Roles (round D, design A "classic anchor desk", judged the winner 3 of 3):
 *   navy    the room: back wall, floor, the ground behind everything
 *   indigo  the top sky band of the video wall, the near skyline, the desk top
 *   violet  a sky band and the far skyline
 *   lilac   the last sky band above the heads, the backlit strip's outer step
 *   peach   the dusk glow low on the video wall, behind the two heads
 *   cobalt  the desk front, the chair shells, the lighting truss
 *   ice     backlit strips, the host's chair cushion (a light ground behind his dark jacket), the story screens' sky
 *   amber   the warm accent: the desk lip, lamp lenses, lit windows, the story screens' tab
 *   plum    the second hue: the dog's seat cushion (a dark ground behind his white head) and the desk's kick band
 */
export const NEWS_PALETTE = {
	navy: '#13234A', // (14.6)
	/** The navy's one lift tone: the lit band that slides up the wall's side pillars. */
	navyLift: '#22356E', // (23.7)
	indigo: '#2A3577', // (24.9)
	violet: '#5B57A6', // (40.9)
	lilac: '#9C8CCB', // (61.8)
	peach: '#FADCC0', // (89.5)
	cobalt: '#1F4E9A', // (34.1)
	/** The cobalt's one shadow tone (the side of a chair shell away from the key light). */
	cobaltShade: '#173C78', // (26.1)
	ice: '#8EC5EE', // (77.2)
	amber: '#F4A53C', // (73.8)
	plum: '#6A2C7E', // (30.3)
} as const;
