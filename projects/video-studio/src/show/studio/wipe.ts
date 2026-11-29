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
