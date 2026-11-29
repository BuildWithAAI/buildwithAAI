/**
 * News entrances that never cut a glyph (pure; round C3, the QA tool's clipped-text findings): a card glides in a short
 * way from inside the frame, and a line, node or row rises whole into place instead of being wiped on by a clip.
 * Podcast mode keeps its slides from beyond the frame edge and its clip wipes (its renders keep their pixels).
 */
import type {CSSProperties} from 'react';
import {EASE} from '../../episode/motion.ts';
import {ENTER_FRAMES} from './theme.ts';

/** News: how far a card glides in (px), at most every card's text inset (desk 28, scam 30, fix 32), so no glyph leaves the safe area. */
export const NEWS_SLIDE = 28;
/** News: how far a revealed line rises into place (px) instead of being wiped on, so no glyph is ever clipped mid-line. */
export const REVEAL_RISE = 14;

/**
 * The style of a line, node or row that is being revealed (progress p). Podcast: wiped on left to right by a clip.
 * News: drawn whole and raised REVEAL_RISE px into place.
 */
export const revealStyle = (p: number, news: boolean): CSSProperties =>
	p >= 1 ? {} : news ? {transform: `translateY(${Math.round((1 - p) * REVEAL_RISE)}px)`} : {clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`};

/**
 * News (round C5): a card, tag or line is drawn from its entrance frame `at` itself (at its start offset), so the
 * frame on which the picture behind it goes (plan heroCoveredFrom) always shows it; podcast mode keeps p > 0.
 */
export const enterShown = (frame: number, at: number, p: number, news: boolean): boolean => (news ? frame >= at : p > 0);

/** News: a card's glide progress, decelerating over the whole ENTER_FRAMES so the slide reads (decel was done in 2-3 frames: a pop). */
export const newsGlide = (frame: number, at: number, len = ENTER_FRAMES): number => (frame < at ? 0 : frame >= at + len ? 1 : EASE.quadOut((frame - at) / len));
