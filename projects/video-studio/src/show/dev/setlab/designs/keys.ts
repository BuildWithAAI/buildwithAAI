/** The design keys the lab knows (plain .ts so render.ts can read it under node without the .tsx designs). */
export const DESIGN_KEYS = ['a', 'b', 'c', 'p', 'p1', 'p2', 'p3'] as const;
export type DesignKey = (typeof DESIGN_KEYS)[number];
