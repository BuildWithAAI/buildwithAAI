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
 * The drawn wipe (repair rounds 2 and 3): a flat bar crosses the frame behind the hosts over WIPE_BAR_FRAMES as the
 * reveal of the new picture, which is whole from the scene's first frame: no frame of the new scene shows
 * the outgoing story's picture, tag or source, and no frame shows half of two pictures. WIPE_FRAMES stays the hold
 * allowance (the bar is done by then).
 */
export const WIPE_BAR_FRAMES = 8;
/** Width of the wipe bar (screen px). */
export const WIPE_BAR_W = 160;
/** Left edge of the wipe bar at scene-local frame `local` (screen px, whole), or null when no bar is drawn. */
export const wipeBarX = (local: number, frameW: number): number | null =>
	local < 0 || local >= WIPE_BAR_FRAMES ? null : Math.round(-WIPE_BAR_W + ((local + 0.5) / WIPE_BAR_FRAMES) * (frameW + WIPE_BAR_W));
/**
 * What the stage draws at scene-local frame `local` (SceneStage): in news mode the new picture is whole from local 0 and the
 * bar crosses only on a scene with a backdrop wipe; in podcast mode the backdrop state is passed through as before and
 * no bar is ever drawn (its renders keep their pixels).
 */
export const stageBackdrop = <T>(news: boolean, wipeFrom: T | null, topic: T, local: number, frameW: number): {backdrop: {to: T; from: T | null; local: number}; barX: number | null} =>
	news ? {backdrop: {to: topic, from: null, local}, barX: wipeFrom !== null ? wipeBarX(local, frameW) : null} : {backdrop: {to: topic, from: wipeFrom, local}, barX: null};
/** No wipe on a scene shorter than this (frames): the switch happens on the cut. */
export const WIPE_MIN_SCENE = 24;
export const HERO_HOLD = 36;
/** C4, landscape: the tip's own picture (Zoo's One Fix) reads this long (2.8 s, the change of picture included) before its card. */
export const TIP_HERO_HOLD = 84;
/** C2 repair, a Short: the story picture is held large on the board this long before its card (2.2 s, so it registers). */
export const V_HERO_HOLD = 66;
/** C2 repair, a Short whose first scene has a card: it opens on the hosts (and the picture) this long before the card. */
export const V_OPEN_HOLD = 90;
export const CARD_MIN_UP = 45;
export const HERO_MIN_RUN = 30;

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** 0 -> 1 over WIPE_FRAMES from the scene's first frame (1 at once when WIPE_FRAMES is 0). */
export const wipeProgress = (local: number): number => (WIPE_FRAMES <= 0 ? 1 : EASE.sinInOut(clamp01(local / WIPE_FRAMES)));
/** Newsroom panels: panel i of n starts 2 frames after panel i-1 and takes 8 frames; last panel ends by frame 12 for n <= 3. */
export const panelProgress = (local: number, i: number): number => (WIPE_FRAMES <= 0 ? 1 : EASE.sinInOut(clamp01((local - 2 * i) / 8)));
/** Opsroom monitors: monitor i of n switches motif at this local frame. */
export const monitorSwitchFrame = (i: number, n: number): number => Math.round((i * WIPE_FRAMES) / Math.max(1, n));
