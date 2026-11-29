/**
 * The network desk's backdrop wipe (pure; SPEC §8.2, D13). The wall is cut into panels at the mullion centres, so the
 * mullions drawn over the picture hide where each panel's sweep starts and ends. Landscape: the story panel first,
 * then everything on Zoo's side, then everything on Badger's (panelProgress i = 0, 1, 2), each panel left to right.
 * Vertical (never staged with a wipe today) is one panel. The edge lands on a whole screen pixel: no soft edge.
 */
import type {Format} from '../../types.ts';
import {panelProgress, wipeProgress} from '../../studio/wipe.ts';
import {STUDIO, type Camera, type Rect} from './studio.ts';

/** One panel of the wall (stage units, mullion centre to mullion centre) and its place in the wipe order. */
export type WipePanel = {x0: number; x1: number; order: 0 | 1 | 2};

export const wipePanels = (format: Format): WipePanel[] => {
	const {wall, mullions, story} = STUDIO[format];
	const edges = [wall.x, ...mullions, wall.x + wall.w];
	return edges.slice(1).map((x1, j) => {
		const x0 = edges[j];
		const order = !story ? 0 : x1 <= story.x0 ? 1 : x0 >= story.x1 ? 2 : 0;
		return {x0, x1, order};
	});
};

const progress = (format: Format, p: WipePanel, local: number): number => (format === 'landscape' ? panelProgress(local, p.order) : wipeProgress(local));

/** The part of each panel already showing the new picture at local frame `local` (stage units). */
export const wipeRects = (format: Format, cam: Camera, local: number): Rect[] => {
	const {wall} = STUDIO[format];
	return wipePanels(format).map((p) => {
		const t = progress(format, p, local);
		const screen = Math.round(cam.tx + (p.x0 + t * (p.x1 - p.x0)) * cam.S);
		// a panel that has not started reveals nothing (rounding must not open a sliver at its start)
		return {x: p.x0, y: wall.y - 1, w: t <= 0 ? 0 : Math.max(0, (screen - cam.tx) / cam.S - p.x0), h: wall.h + 2};
	});
};

/** The wipe has finished: every panel shows the new picture. */
export const wipeDone = (format: Format, local: number): boolean => wipePanels(format).every((p) => progress(format, p, local) >= 1);
