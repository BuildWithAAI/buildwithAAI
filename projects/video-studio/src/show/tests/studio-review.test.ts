/**
 * The review badges (DEV FIXTURE, SILENT PREVIEW, MACHINE TRANSLATION) never cover rule-bearing text in a news studio:
 * every news camera's furniture rows, cards and source lines, for every segment that can reach it, stay out of the
 * reserved band (layout/boxes.ts REVIEW_NEWS). Repair round 1: the podcast position covered DEVELOPING's "as of" on
 * the ops desk and a card's source line in the newsroom.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SHOW_SEGMENTS, type Format} from '../types.ts';
import type {Box} from '../diagram/layout.ts';
import {REVIEW_NEWS} from '../layout/boxes.ts';
import {shotNames} from '../layout/shots.ts';
import {checkReviewBand, slotItems, type Labeled} from '../studio/checks.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {NEWS_STUDIO_IDS, TOPIC_IDS} from '../studio/types.ts';

/** Every news camera reachable from any intent, with every segment's boxes and every furniture mode. */
const clashes = (band: Record<Format, Box>): string[] => {
	const out = new Set<string>();
	for (const id of NEWS_STUDIO_IDS)
		for (const f of ['landscape', 'vertical'] as const)
			for (const intent of shotNames(f))
				for (const seg of SHOW_SEGMENTS)
					for (const topic of TOPIC_IDS) {
						const spec = STUDIO_SPECS[id];
						const cam = spec.camera(f, intent, {seg, topic, hasCard: true});
						const slots = spec.slots(f, cam);
						const items: Labeled[] = [];
						const b = spec.boxes(f, seg, cam);
						if (b.card) items.push({what: `${seg} card`, box: b.card});
						if (b.source) items.push({what: `${seg} source line`, box: b.source});
						if (slots) for (const mode of ['lowerThird', 'tagRow', 'captioned'] as const) items.push(...slotItems(f, slots, mode, true));
						for (const m of checkReviewBand(cam, items, band[f])) out.add(m);
					}
	return [...out].sort();
};

test('news: no furniture row, card or source line of any camera enters the review badges\' band', () => {
	assert.deepEqual(clashes({landscape: REVIEW_NEWS.landscape.band, vertical: REVIEW_NEWS.vertical.band}), []);
});

test('news: the review band lies outside every studio\'s safe area (landscape) and holds the stacked badges (vertical)', () => {
	assert.deepEqual(REVIEW_NEWS.landscape.band, {x: 96, y: 1031, w: 1728, h: 44});
	assert.equal(REVIEW_NEWS.landscape.bottom - 44, REVIEW_NEWS.landscape.band.y);
	assert.equal(REVIEW_NEWS.vertical.bottom - REVIEW_NEWS.vertical.band.y, 3 * 44 + 2 * 8);
});

test('planted: the podcast badge position collides on the ops desk and the newsroom, with exact messages', () => {
	// "DEV FIXTURE · not real news" at the podcast position: right edge 1824, bottom 1026, about 368 px wide
	const old = clashes({landscape: {x: 1456, y: 982, w: 368, h: 44}, vertical: REVIEW_NEWS.vertical.band});
	for (const m of [
		// round 3 (L4): the anchor's tag row (784-868) clears it; its lower third's source tier on the right does not
		'opsroom/landscape/anchor: lower-third source overlaps the review badges',
		// round D (owner decision 2026-11-29): Zoo's newsroom single has its cards on the left now, so the planted
		// position meets the two-shot's cold-open kicker instead (were the zoo camera's desk and correction source lines)
		'newsroom/landscape/two: coldOpen card overlaps the review badges',
	])
		assert.ok(old.includes(m), `missing: ${m}\n${old.join('\n')}`);
});
