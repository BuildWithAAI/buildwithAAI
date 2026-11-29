/**
 * The network desk's backdrop wipe (pure; SPEC §8.2, D13). Round D: the story picture lives on the story screens, so
 * the wipe sweeps each screen left to right at once (landscape panelProgress order 0; vertical wipeProgress), inside
 * its bezel. The edge lands on a whole screen pixel: no soft edge. Since C4 a picture change inside one studio lands on
 * a camera cut wherever it can, so the wipe is drawn only on a held shot.
 */
import type {Format} from '../../types.ts';
import {panelProgress, wipeProgress} from '../../studio/wipe.ts';
import type {Camera, Rect} from './studio.ts';

const progress = (format: Format, local: number): number => (format === 'landscape' ? panelProgress(local, 0) : wipeProgress(local));

/** The part of each screen already showing the new picture at local frame `local` (stage units). */
export const wipeRects = (format: Format, monitors: Rect[], cam: Camera, local: number): Rect[] => {
	const t = progress(format, local);
	return monitors.map((m) => {
		const screen = Math.round(cam.tx + (m.x + t * m.w) * cam.S);
		// a screen that has not started reveals nothing (rounding must not open a sliver at its start)
		return {x: m.x, y: m.y - 1, w: t <= 0 ? 0 : Math.min(m.w, Math.max(0, (screen - cam.tx) / cam.S - m.x)), h: m.h + 2};
	});
};

/** The wipe has finished: every screen shows the new picture. */
export const wipeDone = (format: Format, local: number): boolean => progress(format, local) >= 1;
