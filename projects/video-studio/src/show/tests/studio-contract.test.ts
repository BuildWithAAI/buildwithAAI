/**
 * The studio contract across the registry (SPEC §5, §6.2, D11; T6): every studio answers every shot intent of every
 * segment, shares the stage constants, and the plan never lands on a camera a studio only lends.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type {Format, ShowSegment, ShowStoryboard} from '../types.ts';
import {shotNames} from '../layout/shots.ts';
import {BADGER_HEAD, STAGE, ZOO_HEAD} from '../layout/stage.ts';
import {SEGMENT_SPECS} from '../segments.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {OUTRO_STUDIO, STUDIO_IDS, TOPIC_IDS, ZOO_SINGLE_SIDE, type CameraCtx} from '../studio/types.ts';
import {isZooSingle} from '../perf/plan.ts';
import * as newsroomStudio from '../studios/newsroom/studio.ts';
import * as opsroomStudio from '../studios/opsroom/studio.ts';
import {board, planNews, scene, weeklyLike} from './fixtures/newsBoards.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
const SEGMENTS = Object.keys(SEGMENT_SPECS) as ShowSegment[];
const ctx = (seg: ShowSegment, topic: CameraCtx['topic'] = 'neutral'): CameraCtx => ({seg, topic, hasCard: true});

test('the registry holds every studio under its own id, and each news studio draws every topic', () => {
	assert.deepEqual(Object.keys(STUDIO_SPECS).sort(), [...STUDIO_IDS].sort());
	for (const id of STUDIO_IDS) assert.equal(STUDIO_SPECS[id].id, id);
	assert.deepEqual([...TOPIC_IDS], ['neutral', 'hack', 'courts', 'launch', 'opsec']);
	for (const id of ['newsroom', 'virtualset', 'opsroom'] as const) assert.deepEqual([...STUDIO_SPECS[id].topics].sort(), [...TOPIC_IDS].sort(), id);
});

test('camera() answers every intent of every format and segment; full only for none (C2: a news Short\'s none is the board); no graphic side in vertical', () => {
	let n = 0;
	for (const id of STUDIO_IDS)
		for (const f of FORMATS)
			for (const intent of shotNames(f))
				for (const seg of SEGMENTS)
					for (const topic of id === 'podcast' ? (['neutral'] as const) : TOPIC_IDS) {
						const cam = STUDIO_SPECS[id].camera(f, intent, ctx(seg, topic));
						n++;
						const where = `${id}/${f}/${intent}/${seg}/${topic}`;
						assert.equal(cam.studio, id, where);
						assert.equal(cam.format, f, where);
						assert.equal(cam.intent, intent, where);
						// C2: a news Short has no full frame: the full-frame intent (and every card) goes to the board, which has no hosts
						const board = f === 'vertical' && id !== 'podcast' && intent === 'none';
						assert.equal(cam.full, intent === 'none' && !board, where);
						if (board) assert.deepEqual([cam.id, cam.cast], ['board', []], where);
						if (f === 'vertical') assert.equal(cam.graphic, null, where);
					}
	assert.ok(n > 1000);
	for (const id of STUDIO_IDS)
		for (const f of FORMATS)
			for (const cam of STUDIO_SPECS[id].cameras(f)) {
				assert.equal(cam.format, f, `${id}/${f}/${cam.id}`);
				if (f === 'vertical') assert.equal(cam.graphic, null, `${id}/${f}/${cam.id}`);
			}
});

test('every studio stands its hosts on the shared stage: desk top -545, Badger y -340, one set of head boxes', () => {
	for (const f of FORMATS) assert.equal(STAGE[f].deskTop, -545, f);
	for (const id of STUDIO_IDS)
		for (const f of FORMATS) {
			assert.equal(STUDIO_SPECS[id].badgerGround[f].y, -340, `${id}/${f}`);
			for (const cam of STUDIO_SPECS[id].cameras(f)) if (!cam.full) assert.equal(cam.badgerGround.y, -340, `${id}/${f}/${cam.id}`);
		}
	assert.equal(newsroomStudio.ZOO_HEAD, ZOO_HEAD);
	assert.equal(newsroomStudio.BADGER_HEAD, BADGER_HEAD);
	assert.equal(opsroomStudio.ZOO_HEAD, ZOO_HEAD);
	assert.equal(opsroomStudio.BADGER_HEAD, BADGER_HEAD);
});

test('OUTRO_STUDIO has a real wideL; the newsroom and the ops desk only lend one', () => {
	assert.equal(OUTRO_STUDIO, 'virtualset');
	const w = STUDIO_SPECS[OUTRO_STUDIO].camera('landscape', 'wideL', ctx('outroEndScreen'));
	assert.equal(w.id, 'wideL');
	assert.equal(w.substitute, false);
	assert.deepEqual(w.cast, ['zoo', 'badger']);
	for (const id of ['newsroom', 'opsroom'] as const) assert.equal(STUDIO_SPECS[id].camera('landscape', 'wideL', ctx('outroEndScreen')).substitute, true, id);
});

test("ZOO_SINGLE_SIDE matches each studio's Zoo singles (left of x 960 is 'left')", () => {
	let n = 0;
	for (const id of STUDIO_IDS)
		for (const [intent, side] of Object.entries(ZOO_SINGLE_SIDE[id])) {
			const cam = STUDIO_SPECS[id].camera('landscape', intent as 'zooR' | 'zooL', ctx(intent === 'zooL' ? 'howItWorked' : 'headline'));
			assert.ok(isZooSingle(cam), `${id}/${intent}: a Zoo single`);
			assert.equal(cam.tx < 960 ? 'left' : 'right', side, `${id}/${intent}: Zoo at x ${cam.tx}`);
			n++;
		}
	assert.equal(n, 8);
});

test('planShow never lands a news scene on the newsroom or ops desk wideL substitute', () => {
	const outro = (news: ShowStoryboard['news']) =>
		board([scene('s01', 'coldOpen'), scene('h', 'headline'), scene('d', 'desk'), scene('out', 'outroEndScreen')], news, {
			shorts: [{id: 'short1', title: 'S', sceneIds: ['h', 'out']}],
		} as Partial<ShowStoryboard>);
	const boards: ShowStoryboard[] = [
		// listed outro in a newsroom story; an ops desk story with an outro; an override to the ops desk; explainer; no stories
		outro({format: 'weekly-roundup', incidentIds: ['g-a'], stories: [{incidentId: 'g-a', sceneIds: ['h', 'd', 'out']}], categories: {'g-a': 'regulation'}}),
		outro({format: 'weekly-roundup', incidentIds: ['inc-a'], stories: [{incidentId: 'inc-a', sceneIds: ['h', 'd', 'out']}], categories: {'inc-a': 'hack'}}),
		outro({format: 'what-we-know', incidentIds: ['g-a'], categories: {'g-a': 'company'}, staging: {'g-a': {studio: 'opsroom'}}}),
		outro({format: 'explainer', incidentIds: ['inc-a'], categories: {'inc-a': 'hack'}}),
		outro({format: 'daily-short', incidentIds: ['inc-a'], categories: {}}),
		weeklyLike([{id: 'inc-a', category: 'hack'}, {id: 'g-b', category: 'regulation'}], {shorts: true}),
	];
	let outros = 0;
	for (const sb of boards)
		for (const [format, shortId] of [['landscape', null], ['vertical', 'short1']] as const) {
			const p = planNews(sb, {format, shortId, def: 120});
			p.scenes.forEach((s, k) => {
				assert.ok(!(s.cam.id === 'wideL' && (s.cam.studio === 'newsroom' || s.cam.studio === 'opsroom')), `${p.spans[k].id}: ${s.cam.studio} ${s.cam.id}`);
				assert.ok(!(s.shot === 'wideL' && s.cam.substitute), `${p.spans[k].id}: wideL substitute in ${s.cam.studio}`);
				if (format === 'landscape' && p.spans[k].segment === 'outroEndScreen') {
					outros++;
					assert.equal(s.cam.studio, 'virtualset');
					assert.equal(s.cam.id, 'wideL');
				}
			});
		}
	assert.equal(outros, 5);
});
