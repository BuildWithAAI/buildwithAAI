/**
 * Backdrop wipe and story-picture hold constants (pure; SPEC §8.2, §7.3, D13, D20).
 *  - A backdrop change inside one studio is a hard-edged wipe of the backdrop only, drawn by the incoming scene over
 *    WIPE_FRAMES; the edge x is rounded to whole px by the drawing code. WIPE_FRAMES = 0 is the one-constant fallback
 *    to a hard switch on the cut (risk K6).
 *  - Held scenes keep the story picture up for HERO_HOLD frames (plus the wipe) before the card enters, and leave the
 *    card up for at least CARD_MIN_UP frames; a story's picture must read for HERO_MIN_RUN frames in a row.
 */
import {EASE} from '../../episode/motion.ts';

export const WIPE_FRAMES = 12;
/**
 * The drawn wipe (repair round 2): a flat bar crosses the frame behind the hosts over WIPE_BAR_FRAMES, and the whole
 * picture swaps on one frame, WIPE_SWAP, as the bar passes the middle. No frame shows half of two pictures; the tag
 * changes on the same frame (furniture/rules.ts). WIPE_FRAMES stays the hold allowance (the bar is done by then).
 */
export const WIPE_BAR_FRAMES = 8;
export const WIPE_SWAP = 4;
/** Width of the wipe bar (screen px). */
export const WIPE_BAR_W = 160;
/** Left edge of the wipe bar at scene-local frame `local` (screen px, whole), or null when no bar is drawn. */
export const wipeBarX = (local: number, frameW: number): number | null =>
	local < 0 || local >= WIPE_BAR_FRAMES ? null : Math.round(-WIPE_BAR_W + ((local + 0.5) / WIPE_BAR_FRAMES) * (frameW + WIPE_BAR_W));
/** The picture a backdrop wipe shows at `local`: the outgoing one before WIPE_SWAP, then the new one, whole. */
export const wipeTopic = <T>(local: number, from: T | null, to: T): T => (from !== null && local < WIPE_SWAP ? from : to);
/** No wipe on a scene shorter than this (frames): the switch happens on the cut. */
export const WIPE_MIN_SCENE = 24;
export const HERO_HOLD = 36;
export const CARD_MIN_UP = 45;
export const HERO_MIN_RUN = 30;

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** 0 -> 1 over WIPE_FRAMES from the scene's first frame (1 at once when WIPE_FRAMES is 0). */
export const wipeProgress = (local: number): number => (WIPE_FRAMES <= 0 ? 1 : EASE.sinInOut(clamp01(local / WIPE_FRAMES)));
/** Newsroom panels: panel i of n starts 2 frames after panel i-1 and takes 8 frames; last panel ends by frame 12 for n <= 3. */
export const panelProgress = (local: number, i: number): number => (WIPE_FRAMES <= 0 ? 1 : EASE.sinInOut(clamp01((local - 2 * i) / 8)));
/** Opsroom monitors: monitor i of n switches motif at this local frame. */
export const monitorSwitchFrame = (i: number, n: number): number => Math.round((i * WIPE_FRAMES) / Math.max(1, n));
