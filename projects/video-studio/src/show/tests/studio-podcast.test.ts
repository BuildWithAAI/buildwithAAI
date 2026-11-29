/**
 * The podcast studio is today's set (SPEC §9 T3): every camera equals its shot field for field, the plan flags give
 * today's plan (§7.3), and boxes and the caption band are the layout objects themselves (K9: a copy would make
 * layout.test.ts's in-place mutations test nothing).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {shotFor, shotNames} from '../layout/shots.ts';
import {CAPTION_BAND, SEGMENT_BOXES} from '../layout/boxes.ts';
import {STAGE} from '../layout/stage.ts';
import {checkShot} from '../layout/checks.ts';
import {SHOW_SEGMENTS, type Format} from '../types.ts';
import {podcastSpec as P} from '../studios/podcast/spec.ts';
import type {CameraCtx} from '../studio/types.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
const ctx = (seg: CameraCtx['seg']): CameraCtx => ({seg, topic: 'neutral', hasCard: false});

test('podcast cameras equal shotFor field for field, for every shot of each format', () => {
	for (const f of FORMATS) {
		for (const s of shotNames(f)) {
			const shot = shotFor(f, s);
			for (const seg of SHOW_SEGMENTS) {
				const cam = P.camera(f, s, ctx(seg));
				const at = `${f}/${s}/${seg}`;
				assert.equal(cam.studio, 'podcast', at);
				assert.equal(cam.format, f, at);
				assert.equal(cam.intent, s, at);
				assert.equal(cam.id, s, at);
				assert.equal(cam.S, shot.S, at);
				assert.equal(cam.tx, shot.tx, at);
				assert.equal(cam.ty, shot.ty, at);
				assert.deepEqual(cam.cast, shot.cast, at);
				assert.equal(cam.push, shot.push, at);
				assert.deepEqual(cam.pushAnchor, shot.pushAnchor, at);
				assert.deepEqual(cam.dressing, shot.dressing, at);
				assert.deepEqual(cam.badgerGround, STAGE[f].badger, at);
				assert.equal(cam.point, s === 'zooL', at);
				assert.equal(cam.full, s === 'none', at);
				assert.equal(cam.framesHero, false, at);
				assert.equal(cam.substitute, false, at);
				const graphic = f === 'vertical' ? null : s === 'zooR' || s === 'badgerR' ? 'left' : s === 'zooL' ? 'right' : null;
				assert.equal(cam.graphic, graphic, at);
			}
		}
		assert.deepEqual(
			P.cameras(f).map((c) => c.id),
			shotNames(f),
		);
	}
});

test('podcast boxes and caption band are the layout objects themselves (===), never copies', () => {
	for (const f of FORMATS) {
		for (const s of shotNames(f)) {
			const cam = P.camera(f, s, ctx('desk'));
			assert.equal(P.captionBand(f, cam), CAPTION_BAND[f], `${f}/${s}`);
			assert.equal(P.slots(f, cam), null);
			for (const seg of SHOW_SEGMENTS) assert.equal(P.boxes(f, seg, cam), SEGMENT_BOXES[f][seg], `${f}/${s}/${seg}`);
		}
	}
	// a mutation of the layout object reaches the spec (what layout.test.ts relies on)
	const band = CAPTION_BAND.landscape;
	const y = band.y;
	try {
		band.y = 1;
		assert.equal(P.captionBand('landscape', P.camera('landscape', 'wide', ctx('desk'))).y, 1);
	} finally {
		band.y = y;
	}
});

test('podcast spec: Badger ground and problems are today\'s', () => {
	for (const f of FORMATS) {
		assert.equal(P.badgerGround[f], STAGE[f].badger);
		// problems() is the podcast shot check, and every podcast shot is clean
		for (const s of shotNames(f)) {
			assert.deepEqual(P.problems(f, P.camera(f, s, ctx('desk')), 'neutral'), checkShot(f, s), `${f}/${s}`);
			assert.deepEqual(P.problems(f, P.camera(f, s, ctx('desk')), 'neutral'), [], `${f}/${s}`);
		}
	}
	// §6.2: the podcast Badger ground, written out
	assert.deepEqual(P.badgerGround, {landscape: {x: 483, y: -340}, vertical: {x: 380, y: -340}});
	assert.throws(() => P.camera('vertical', 'wide', ctx('desk')), {message: 'no vertical shot "wide" (have: two, zoo, badger, none)'});
});
