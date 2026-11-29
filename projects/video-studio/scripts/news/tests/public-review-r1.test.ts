/**
 * Public-copy review, round 1 (news gate half): R4b is default-deny for ids and codes too. An incident id must be one of
 * the brief's AND in public form, the slug the folder's, and every code path takes one value of its closed set. Every
 * name here is made up (Zentrix, Quorrin Vexley).
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {allowlistIdOk, publicIdOk} from '../../daily/lib/public-brief.ts';
import {storyboardFieldCheck} from '../lib/storyboard-fields.ts';

const GOOD = join(import.meta.dirname, '..', 'fixtures', 'zoora-security', 'good-fixtureswap-drain', 'storyboard.json');
const base = () => JSON.parse(readFileSync(GOOD, 'utf8')) as {slug: string; news: {incidentIds: string[]}; scenes: Array<Record<string, any>>};
const ctx = (sb: {slug: string; news: {incidentIds: string[]}}) => ({incidentIds: sb.news.incidentIds, idOk: (id: string) => publicIdOk(id, null) || allowlistIdOk(id) || publicIdOk(id, 'FixtureSwap'), slug: sb.slug});
const rules = (sb: unknown, c = ctx(sb as never)) => storyboardFieldCheck(sb, c).problems.map((p) => `${p.rule}:${p.path}`);

describe('R4b ids and codes (review round 1)', () => {
	it('the good fixture passes with its context', () => {
		assert.deepEqual(rules(base()), []);
	});

	it('a name slug in an incident id fails, even when the brief lists it', () => {
		const sb = base();
		sb.news.incidentIds = ['2026-11-24-quorrin-vexley'];
		assert.deepEqual(rules(sb), ['id:news.incidentIds[0]'], 'not in public form');
		const listed = base();
		listed.news.incidentIds = ['2026-11-24-quorrin-vexley'];
		assert.deepEqual(rules(listed, {...ctx(listed), incidentIds: ['2026-11-24-quorrin-vexley']}), ['id:news.incidentIds[0]']);
		const other = base();
		other.news.incidentIds = ['2026-11-24-w20261124-1'];
		assert.deepEqual(rules(other, {...ctx(other), incidentIds: ['2026-11-23-fixtureswap']}), ['id:news.incidentIds[0]'], 'not an incident of the brief');
	});

	it('the slug is the folder\'s', () => {
		const sb = base();
		const c = ctx(sb);
		sb.slug = '2026-11-24-quorrin-vexley';
		assert.deepEqual(rules(sb, c), ['id:slug']);
	});

	it('a code outside its closed set fails, a lower-cased name above all', () => {
		const sb = base();
		sb.scenes[0].badger = {present: true, reaction: 'quorrinvexley'};
		sb.scenes[0].segment = 'quorrinvexley';
		assert.deepEqual(rules(sb).sort(), ['vocab:scenes[0].badger.reaction', 'vocab:scenes[0].segment']);
	});

	it('a beat cue word must be a word of the scene\'s own narration', () => {
		const sb = base();
		const word = String(sb.scenes[0].narration).toLowerCase().match(/[a-z]{4,}/)![0];
		sb.scenes[0].badgerBeats = [{reaction: 'judge', after: word}];
		assert.deepEqual(rules(sb), []);
		sb.scenes[0].badgerBeats = [{reaction: 'judge', after: 'vexley'}];
		assert.deepEqual(rules(sb), ['vocab:scenes[0].badgerBeats[0].after']);
	});
});
