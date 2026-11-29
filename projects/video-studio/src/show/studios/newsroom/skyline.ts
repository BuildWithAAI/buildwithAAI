/**
 * The video wall's invented city (pure data, stage units; round D, owner decision 2026-11-29). Generic flat blocks
 * with an optional stepped crown: no landmark, no real building, no logo, no letters. Two rows: a paler far row (no
 * windows) and a darker near row with windows. Both fall to a low "valley" behind the pair: inside VALLEY no building
 * rises above VALLEY_TOP, so no outlined edge stands near a face (checks.ts measures every building against both head
 * boxes). The heights come from a fixed hash: every frame and every render is the same (no random source).
 */

export type Building = {row: 'far' | 'near'; x: number; w: number; top: number; crown: number | null};

/** The valley behind the pair (stage x) and the highest a building may stand inside it (below every head zone). */
export const VALLEY = {x0: -260, x1: 640} as const;
export const VALLEY_TOP = -578;
/** The city's span (wider than any camera sees) and the ground line it stands on. */
const SPAN = {x0: -1340, x1: 1680} as const;
export const CITY_BASE = -510;

/**
 * The dusk sky of the video wall in flat bands (stage y of each band's top and its tokens.ts D role), darkest at the
 * top; the glow sits behind the heads. Round D: the lilac band is kept thin (from y -1035), so in the vertical Zoo
 * single the headline plate (y 300-494) lies on violet and indigo only (plate contrast >= 3:1, studio-d.test.ts).
 */
export const SKY_BANDS: ReadonlyArray<{top: number; token: 'skyTop' | 'sky2' | 'sky3' | 'glow'}> = [
	{top: -4000, token: 'skyTop'},
	{top: -1230, token: 'sky2'},
	{top: -1035, token: 'sky3'},
	{top: -980, token: 'glow'},
];

/** Deterministic hash in [0, 1). */
export const hash = (n: number): number => {
	const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return s - Math.floor(s);
};

const rowOf = (row: Building['row']): Building[] => {
	const out: Building[] = [];
	const far = row === 'far';
	const seed = far ? 11 : 47;
	const reach = far ? 520 : 440;
	let x = SPAN.x0;
	let i = 0;
	while (x < SPAN.x1) {
		const w = (far ? 74 : 58) + Math.round(hash(seed + i) * (far ? 60 : 48));
		const mid = x + w / 2;
		// 0 inside the valley, rising to 1 at `reach` from its edge
		const d = mid < VALLEY.x0 ? Math.min(1, (VALLEY.x0 - mid) / reach) : mid > VALLEY.x1 ? Math.min(1, (mid - VALLEY.x1) / reach) : 0;
		const touchesValley = x < VALLEY.x1 && x + w > VALLEY.x0;
		const base = far ? -700 : -640;
		const rise = far ? 420 : 330;
		const jitter = (hash(seed * 3 + i) - 0.5) * (far ? 90 : 70);
		const top = touchesValley ? VALLEY_TOP + (far ? 0 : 14) : Math.round(base - rise * d - jitter * d);
		const crown = !touchesValley && d > 0.35 && hash(seed * 7 + i) > 0.55 ? Math.round(w * (0.2 + hash(i + 5) * 0.12)) : null;
		out.push({row, x, w, top, crown});
		x += w - (far ? 6 : 4);
		i++;
	}
	return out;
};

export const SKYLINE: {far: Building[]; near: Building[]} = {far: rowOf('far'), near: rowOf('near')};

/** A building's outline as a closed path (stage units), from its top down to the city's base. */
export const buildingPath = (b: Building): string => {
	if (b.crown === null) return `M ${b.x} ${CITY_BASE} V ${b.top} H ${b.x + b.w} V ${CITY_BASE} Z`;
	const c = 36;
	return `M ${b.x} ${CITY_BASE} V ${b.top + c} H ${b.x + b.crown} V ${b.top} H ${b.x + b.w - b.crown} V ${b.top + c} H ${b.x + b.w} V ${CITY_BASE} Z`;
};

/** The window grid of a near-row building: cells of 9 x 13 every 22 x 30 units, and whether each is lit at frame f. */
export const windowsOf = (b: Building, idx: number, frame: number, fps: number): Array<{x: number; y: number; lit: boolean}> => {
	const out: Array<{x: number; y: number; lit: boolean}> = [];
	if (b.row !== 'near' || b.top > -700) return out;
	const gx = 22;
	const gy = 30;
	const cw = 9;
	const top = b.top + (b.crown !== null ? 60 : 24);
	const cols = Math.floor((b.w - 16) / gx);
	if (cols < 1) return out;
	const left = b.x + (b.w - (cols * gx - (gx - cw))) / 2;
	for (let r = 0; top + r * gy < -600; r++)
		for (let c = 0; c < cols; c++) {
			const k = idx * 97 + r * 13 + c;
			let lit = hash(k) > 0.62;
			// a few windows switch every 3-5 s on the episode's own frame (never a flicker, the same across cuts)
			if (hash(k + 0.5) > 0.965) {
				const period = fps * (3 + Math.floor(hash(k + 0.7) * 3));
				lit = Math.floor((frame + hash(k + 0.9) * period) / period) % 2 === 0;
			}
			out.push({x: left + c * gx, y: top + r * gy, lit});
		}
	return out;
};
