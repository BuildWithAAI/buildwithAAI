/**
 * The story objects' drawing box and their real extents (pure data), and the ONE rule that places them.
 *
 * Every story object ("hero") is drawn in a 1000 x 600 box with its ground line at y = 600. The box is only a
 * drawing grid: what must fit the wall is the ART, so each topic records the extent of what it really draws
 * (measured on a render of the hero alone at scale 1, outline and ground shadow included: the HeroProbe composition,
 * Root.tsx). A hero is then fitted into the camera's open bay by its art, never by the box:
 *
 *   - art that ends inside the frame is centred in the bay and stays at least EDGE px inside the frame;
 *   - art that is drawn to bleed (the vault's wall) keeps its `x1` inside the bay and must run past the frame edge.
 *
 * So no camera can cut a story object by accident (review 2026-11-29: a tree, a node and a key cut by the frame in
 * the Short, the two-shot and Badger's shot). src/show/tests/studio-virtualset.test.ts checks every topic in every
 * camera.
 */
export type StoryTopic = 'hack' | 'courts' | 'launch' | 'opsec';
export const STORY_TOPICS: readonly StoryTopic[] = ['hack', 'courts', 'launch', 'opsec'];

export const HERO = {w: 1000, h: 600} as const;

/**
 * Non-bleeding art ends at least this far inside the frame (px): 24 px of air plus 2 px for the outline, which is
 * 4 px on screen at every scale while the measured extents hold it at scale 1.
 */
export const EDGE = 26;
/** Bleeding art runs at least this far past the frame edge (px). */
export const BLEED_PAST = 8;

export type HeroArt = {
	/** Left and right ends of the art that must stay in the picture, and its top (hero units). The bottom is y 600. */
	x0: number;
	x1: number;
	y0: number;
	/** Set when the art is drawn to run off the open side: the x where its slab really ends (hero units). */
	bleed?: number;
};

/** Measured 2026-11-29 with the HeroProbe composition (pixel bounding box at scale 1, outline and ground shadow included). */
export const HERO_ART: Record<StoryTopic, HeroArt> = {
	// the vault wall (to x 1116, its cornice to 1142) runs off the open side; the door, its rim and 80 units of wall beyond it stay in the picture
	hack: {x0: 170, x1: 1040, y0: 24, bleed: 1116},
	courts: {x0: 24, x1: 1033, y0: 28},
	launch: {x0: 18, x1: 988, y0: 20},
	opsec: {x0: 128, x1: 968, y0: 20},
};
/** The flat ground shadow under a story object reaches this far below its ground line (hero units). */
export const SHADOW_DROP = 16;

/** The open part of the wall a hero may use (screen px), and the largest scale it may take there. */
export type Bay = {x0: number; x1: number; top: number; base: number; kMax: number};

export type HeroPlacement = {
	/** Hero units to screen px: translate(x, y) scale(k). */
	k: number;
	x: number;
	y: number;
	/** What the art covers on screen (clipped to the frame for bleeding art). */
	rect: {x0: number; x1: number; y0: number; y1: number};
	/** Where the art's slab really ends on screen (bleeding art only). */
	bleedEnd: number | null;
};

/** C4, landscape: art that does not bleed off the frame keeps at least this far from its edge (a node stood 25 px off it). */
export const HERO_MARGIN = 64;
export const placeHero = (bay0: Bay, art: HeroArt, frameW: number): HeroPlacement => {
	const bay = frameW === 1920 && art.bleed === undefined && bay0.x1 > frameW - HERO_MARGIN ? {...bay0, x1: frameW - HERO_MARGIN} : bay0;
	const k = Math.min((bay.x1 - bay.x0) / (art.x1 - art.x0), (bay.base - bay.top) / (HERO.h - art.y0), bay.kMax);
	const y = bay.base - HERO.h * k;
	// bleeding art: its kept part ends on the bay's edge and the slab runs on past the frame; other art is centred
	const x = art.bleed === undefined ? bay.x0 + (bay.x1 - bay.x0 - (art.x1 - art.x0) * k) / 2 - art.x0 * k : bay.x1 - art.x1 * k;
	const bleedEnd = art.bleed === undefined ? null : x + art.bleed * k;
	return {k, x, y, rect: {x0: x + art.x0 * k, x1: bleedEnd === null ? x + art.x1 * k : Math.min(frameW, bleedEnd), y0: y + art.y0 * k, y1: bay.base + SHADOW_DROP * k}, bleedEnd};
};
