/**
 * Round D (owner decision 2026-11-29: "I want color, I want a newscaster room like how News stations have. I want a
 * desk with a broadcasting background. I want badger sitting right next to me."), and round C's open items. Each test
 * pins one rule and plants the defect it guards against (made-up names only):
 *  - the newsroom seats Badger right next to Zoo at one desk in every camera that shows both, both formats;
 *  - a single never shows a sliver of the other host;
 *  - no card or source line covers a face, on any newsroom camera and segment;
 *  - contrast floors for the lower third, the tag and the source tier on the coloured set (WCAG ratios);
 *  - the vertical desk line, the caption lane under it and the host's shoulder clear of the frame edge;
 *  - a host with a card up never holds one shot longer than about 8 s (pacing.cardHold);
 *  - a card never pops in a few frames after a cut onto a new camera;
 *  - the channel chip stays up until a card actually enters.
 */
import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {shotNames} from '../layout/shots.ts';
import {SHOW_SEGMENTS} from '../types.ts';
import type {Format} from '../types.ts';
import {overlap} from '../layout/checks.ts';
import {camFaces, lowerThirdEnvelope, tagRowEnvelope, tokenLightness} from '../studio/checks.ts';
import {HOME_STUDIO, onAirStudio, TOPIC_IDS, type CameraSpec} from '../studio/types.ts';
import {CATEGORY_DEFAULTS} from '../studio/categories.ts';
import {CUT_GAP} from '../studio/opening.ts';
import {SHORT_MARK, V_DESK_LINE} from '../studio/vertical.ts';
import {cardHoldIssues, HOLD_MAX, HOLD_WARN, landRuns, type LandRunInput} from '../studio/pacing.ts';
import {STUDIO_SPECS} from '../studio/registry.ts';
import {cardScreens, newsroomSpec as NR, shortMarkY} from '../studios/newsroom/spec.ts';
import {problems, screensBehind} from '../studios/newsroom/checks.ts';
import {BADGER_EYES_Y, BADGER_HEAD, BADGER_X, BADGER_Y, DESK_LIP, DESK_PLATE, DESK_TOP, lipY, STRIP, TOP_SHINE, ZOO_EYES_Y, ZOO_HEAD} from '../studios/newsroom/studio.ts';
import {SKY_BANDS, SKYLINE, windowsOf} from '../studios/newsroom/skyline.ts';
import {D} from '../studios/newsroom/tokens.ts';
import {ZOO_BODY} from '../../branding/characterFrames.ts';
import {G, sourceChipFrame} from '../graphics/theme.ts';
import {cardBlocksChipAt, channelMarkUp, placementAt} from '../furniture/rules.ts';
import {stageShow} from '../studio/resolve.ts';
import {planShow, planRuns, cardStatic, endsOnCard, opensSegmentIn, deskCardLayout, deskCardRows, DESK_ROW_H, DESK_TITLE_H} from '../perf/plan.ts';
import {spansFrames} from '../timing.ts';
import {validateShowStoryboard} from '../validate.ts';
import {fixture, mock, roundC} from './helpers.ts';
import {planNews, weeklyLike} from './fixtures/newsBoards.ts';

const FORMATS: Format[] = ['landscape', 'vertical'];
/** Every newsroom camera a scene can reach: every intent x segment x card or not (both formats). */
const allCams = (): CameraSpec[] => {
	const out = new Map<string, CameraSpec>();
	for (const f of FORMATS)
		for (const intent of shotNames(f))
			for (const seg of SHOW_SEGMENTS)
				for (const hasCard of [false, true]) {
					const c = NR.camera(f, intent, {seg, topic: 'hack', hasCard});
					out.set(`${f}/${c.id}`, c);
				}
	return [...out.values()];
};

// --- seating ------------------------------------------------------------------------------------------------------

test('round D: Badger sits right next to Zoo at one desk in every newsroom camera that shows both, both formats', () => {
	const twos = allCams().filter((c) => c.cast.length === 2);
	assert.deepEqual(twos.map((c) => `${c.format}/${c.id}`).sort(), ['landscape/two', 'vertical/short'], 'a two-shot in each format');
	for (const c of twos) {
		const gx = c.badgerGround.x;
		// right next to him: his ground point 250-400 units right of Zoo's (the old newsroom had 1225, a story panel between)
		assert.ok(gx >= 250 && gx <= 400, `${c.format}/${c.id}: Badger at x ${gx}`);
		// the same desk: his ground point puts the desk top at his chest, as in the show's stage
		assert.equal(c.badgerGround.y, BADGER_Y);
		// his eyes a little lower than Zoo's (a seated dog beside a seated man), within one Badger head height
		const dy = BADGER_Y + BADGER_EYES_Y - ZOO_EYES_Y;
		assert.ok(dy >= 0 && dy <= BADGER_HEAD.h, `eye line ${dy}`);
		// the two heads side by side: a gap under one and a half Zoo head widths (round D's judges: 237 units), never overlapping
		const [z, b] = camFaces(c);
		const gap = b.box.x - (z.box.x + z.box.w);
		assert.ok(gap > 0 && gap < 1.5 * ZOO_HEAD.w * c.S, `${c.format}/${c.id}: head gap ${gap.toFixed(0)} px`);
	}
	assert.deepEqual(NR.badgerGround, {landscape: {x: BADGER_X, y: BADGER_Y}, vertical: {x: BADGER_X, y: BADGER_Y}});
});

test('round D: every studio default staging can reach seats Badger right next to Zoo (planted: the ops desk is reachable)', () => {
	// the studios a storyboard without news.staging can land in: each category's, the explainer's, home (R5's end
	// screen is a known exception, warned as staging.notRestyled)
	const reachable = (): string[] => [...new Set([...Object.values(CATEGORY_DEFAULTS).map((d) => onAirStudio(d.studio)), onAirStudio('virtualset'), HOME_STUDIO])].sort();
	const gaps = (ids: string[]): string[] => {
		const out: string[] = [];
		for (const id of ids) {
			const spec = STUDIO_SPECS[id as keyof typeof STUDIO_SPECS];
			for (const f of FORMATS)
				for (const intent of shotNames(f))
					for (const seg of SHOW_SEGMENTS) {
						const c = spec.camera(f, intent, {seg, topic: 'hack', hasCard: false});
						if (c.cast.length !== 2) continue;
						const [z, b] = camFaces(c);
						const gap = b.box.x - (z.box.x + z.box.w);
						if (!(gap > 0 && gap < 1.5 * ZOO_HEAD.w * c.S)) out.push(`${id}/${f}/${c.id}: head gap ${gap.toFixed(0)} px`);
					}
		}
		return [...new Set(out)];
	};
	assert.deepEqual(reachable(), ['newsroom']);
	assert.deepEqual(gaps(reachable()), []);
	// planted: round C's routing reaches the ops desk and the virtual set, whose landscape two-shots seat Badger apart
	const planted = roundC(() => {
		const ids = reachable();
		return [ids, gaps(ids).filter((g) => g.includes('/landscape/'))] as const;
	});
	assert.deepEqual(planted[0], ['newsroom', 'opsroom', 'virtualset']);
	assert.ok(planted[1].some((g) => g.startsWith('opsroom/landscape/')) && planted[1].some((g) => g.startsWith('virtualset/landscape/')), planted[1].join('; '));
});

test('round D: a newsroom single never shows a sliver of the other host (planted: the Zoo single slid left)', () => {
	for (const c of allCams()) for (const topic of TOPIC_IDS) assert.deepEqual(problems(c.format, c, topic).filter((m) => m.includes('shows in this single')), [], `${c.format}/${c.id}`);
	const zoo = NR.camera('landscape', 'zooR', {seg: 'desk', topic: 'hack', hasCard: false});
	assert.deepEqual(problems('landscape', {...zoo, tx: zoo.tx - 200}, 'hack').filter((m) => m.includes('shows in this single')), ["newsroom/landscape/zoo: Badger's seat shows in this single (x 1721-2057)", "newsroom/landscape/zoo: Badger's body shows in this single (x 1752-2015)"]);
	const badger = NR.camera('landscape', 'badgerC', {seg: 'beat', topic: 'hack', hasCard: false});
	assert.deepEqual(problems('landscape', {...badger, tx: badger.tx + 100}, 'hack').filter((m) => m.includes('shows in this single')), ["newsroom/landscape/badger: Zoo's chair shows in this single (x -376-100)", "newsroom/landscape/badger: Zoo's body shows in this single (x -344-66)"]);
});

// --- faces ----------------------------------------------------------------------------------------------------------

/** Plans of the demo (episode and Shorts) and of a weekly board whose stories all go to the newsroom. */
const demoPlans = () => {
	const out: Array<{sb: ReturnType<typeof fixture>; staged: ReturnType<typeof stageShow>; plan: ReturnType<typeof planShow>}> = [];
	const boards = [fixture('news-studios-demo'), weeklyLike([{id: 'g-a', category: 'regulation', stage: 'proposed'}, {id: 'g-b', category: 'enforcement', stage: 'decided', rekt: true}, {id: 'g-c', category: 'company'}], {shorts: true})];
	for (const sb of boards)
		for (const [format, id] of [['landscape', null], ...(sb.shorts ?? []).map((x) => ['vertical', x.id])] as Array<[Format, string | null]>) {
			const tl = mock(sb);
			const staged = stageShow(sb, tl, format, id, 30);
			out.push({sb, staged, plan: planShow({sb, tl, spans: staged.spans, format, fps: 30, frames: spansFrames(staged.spans), seed: 'd', staged})});
		}
	return out;
};

/** Every newsroom card or source line that overlaps a face on a camera run that draws it. */
const coveredFaces = (plans: ReturnType<typeof demoPlans>, spec = NR): string[] => {
	const out: string[] = [];
	for (const {staged, plan} of plans)
		plan.scenes.forEach((p, k) => {
			if (p.cam.studio !== 'newsroom' || !p.hasCard) return;
			const b = spec.boxes(p.cam.format, staged.spans[k].segment, p.cam);
			for (const r of planRuns(plan, k))
				if (r.card)
					for (const [what, box] of [['card', b.card], ['source', b.source]] as const)
						if (box) for (const f of camFaces(r.cam)) if (overlap(box, f.box)) out.push(`${p.cam.format}/${r.cam.id}/${staged.spans[k].id}: ${what} covers ${f.who}'s face`);
		});
	return out;
};

test('round D: no newsroom card or source line covers a face on any camera run that draws it (planted: a card on Zoo\'s side)', () => {
	const plans = demoPlans();
	assert.ok(plans.some(({plan}) => plan.scenes.some((p) => p.cam.studio === 'newsroom' && p.hasCard && p.cam.id === 'zoo')), 'cards on Zoo\'s single are checked');
	assert.deepEqual(coveredFaces(plans), []);
	// the full matrix (studio-newsroom.test.ts) keeps every box out of the faces' clear zones; here a planted card on Zoo's
	// right, where the old newsroom put it, lands on his face now that he sits on the right
	const planted = {...NR, boxes: () => ({card: {x: 1000, y: 138, w: 824, h: 578}, source: null, from: 'right' as const})};
	assert.ok(coveredFaces(plans, planted).some((m) => m.includes("covers zoo's face")));
});

// --- contrast floors ------------------------------------------------------------------------------------------------

/** WCAG 2 contrast ratio of two #RRGGBB tokens. */
const lum = (hex: string): number => {
	const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string): number => {
	const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
	return (x + 0.05) / (y + 0.05);
};

/** The set tokens under a screen box on a newsroom camera (the desk front, its strip, the lip and top, the sky bands). */
const groundUnder = (c: CameraSpec, box: {x: number; y: number; w: number; h: number}): string[] => {
	const sx = (x: number) => (x - c.tx) / c.S;
	const sy = (y: number) => (y - c.ty) / c.S;
	const xs = [box.x, box.x + box.w / 2, box.x + box.w].map(sx);
	const lip = Math.max(...xs.map(lipY));
	const lipTop = Math.min(...xs.map(lipY));
	const [y0, y1] = [sy(box.y), sy(box.y + box.h)];
	const out: string[] = [];
	if (y1 > lipTop - 40 && y0 < lip) out.push('deskTop');
	if (y1 > lipTop + STRIP.dy && y0 < lip + STRIP.dy + STRIP.h) out.push('strip');
	if (y1 > lip) out.push('deskFront');
	SKY_BANDS.forEach((b, i) => {
		const bottom = SKY_BANDS[i + 1]?.top ?? lipTop;
		if (y1 > b.top && y0 < bottom && y0 < lipTop - 40) out.push(b.token);
	});
	return out;
};
const TOKEN = (k: string): string => (D as Record<string, string>)[k];

/** Contrast faults of the furniture over the newsroom's set (onDark tone), one message each. */
const contrastFaults = (cams: CameraSpec[], tokens: (c: CameraSpec, box: {x: number; y: number; w: number; h: number}) => string[]): string[] => {
	const out: string[] = [];
	const plate = {fill: G.card, text: G.ink}; // LowerThird plateColors('onDark')
	const tag = {fill: G.card, text: G.ink}; // TagRow tagColors('onDark')
	const src = {fill: G.slate, text: G.onDark, rule: sourceChipFrame(true).rule!.color}; // SourceTier sourceColors('onDark')
	for (const [what, p] of [['plate', plate], ['tag', tag], ['source', src]] as const) if (ratio(p.fill, p.text) < 4.5) out.push(`${what} text ${ratio(p.fill, p.text).toFixed(2)}:1`);
	for (const c of cams) {
		const s = NR.slots(c.format, c);
		if (!s) continue;
		const boxes: Array<[string, {x: number; y: number; w: number; h: number}, string[]]> = [['tag row', tagRowEnvelope(c.format, s.tagRow), [tag.fill]]];
		if (s.lowerThird) {
			const [lt, srcBox] = lowerThirdEnvelope(c.format, s.lowerThird);
			boxes.push(['lower third', lt.box, [plate.fill]], ['source tier', srcBox.box, [src.fill, src.rule]]);
		}
		for (const [what, box, fills] of boxes)
			for (const t of tokens(c, box)) {
				const best = Math.max(...fills.map((f) => ratio(f, TOKEN(t))));
				if (best < 3) out.push(`${c.format}/${c.id}: the ${what} on ${t} is ${best.toFixed(2)}:1 (3:1 at least)`);
			}
	}
	return out;
};

test('round D: lower third, tag and source tier keep their contrast floors on the coloured newsroom (planted: a lilac ground)', () => {
	const cams = allCams().filter((c) => !c.full);
	// the tag row and lower thirds never sit on the light backlit strip or the lilac and peach bands
	assert.deepEqual(contrastFaults(cams, groundUnder), []);
	for (const c of cams.filter((x) => x.format === 'landscape')) assert.ok(!groundUnder(c, tagRowEnvelope('landscape', NR.slots('landscape', c)!.tagRow)).includes('strip'), `${c.id}: tag row clear of the strip`);
	// planted: the same plates over the lilac band (or the ice strip) fall under 3:1
	assert.deepEqual(contrastFaults([NR.camera('vertical', 'two', {seg: 'headline', topic: 'hack', hasCard: false})], () => ['sky3']).filter((m) => m.includes('lower third')), ['vertical/shortZoo: the lower third on sky3 is 2.76:1 (3:1 at least)']);
	assert.ok(contrastFaults(cams.filter((c) => c.id === 'two'), () => ['strip']).some((m) => m.includes('tag row on strip')));
});

// --- the vertical frame -----------------------------------------------------------------------------------------------

test('round D: every Short camera ends the desk top by V_DESK_LINE, the lane under it, the desk filling the lower quarter', () => {
	assert.equal(V_DESK_LINE, 1381);
	for (const c of allCams().filter((x) => x.format === 'vertical')) {
		const lip = c.ty + DESK_LIP * c.S;
		const lane = NR.captionBand('vertical', c);
		assert.ok(lip <= V_DESK_LINE + 0.5, `${c.id}: desk top ends at ${lip}`);
		assert.ok(lane.y >= lip + 15.5 && lane.y + lane.h <= 1536, `${c.id}: lane ${JSON.stringify(lane)}`);
		// the desk front runs from the lip to the frame's foot: the lower quarter (from y 1440) is the desk, not the wall
		assert.ok(lip < 1440, `${c.id}`);
		// the host's shoulder stays off the frame edge (48 px at least)
		if (c.cast.includes('zoo')) assert.ok(c.tx + ZOO_BODY.x * c.S >= 48 && c.tx + (ZOO_BODY.x + ZOO_BODY.w) * c.S <= 1080 - 48, `${c.id}: shoulders`);
	}
	const short = NR.camera('vertical', 'two', {seg: 'desk', topic: 'hack', hasCard: false});
	assert.deepEqual(problems('vertical', {...short, ty: short.ty + 60}, 'hack').filter((m) => m.includes('desk line')), ['newsroom/vertical/short: the desk top ends at y 1440, below the vertical desk line (1381)']);
});

test('round D repair: the desk wordmark keeps its contrast and 4 px of indigo above its cap line; the desk plate reads (planted: the old shine)', () => {
	// review:standards r1: in a Short the cap line of "Zoodger News" merged into the light shine on the desk top (1.71:1)
	assert.ok(ratio(D.deskTop, D.offWhite) >= 7, `the wordmark on indigo ${ratio(D.deskTop, D.offWhite).toFixed(2)}:1`);
	const capTop = (cy: number) => cy - (0.72 * SHORT_MARK.size) / 2;
	const gapOf = (c: CameraSpec, shine: {dy: number; h: number}) => capTop(shortMarkY(c)) - (c.ty + (DESK_TOP + shine.dy + shine.h) * c.S);
	for (const c of allCams().filter((x) => x.format === 'vertical')) assert.ok(gapOf(c, TOP_SHINE.vertical) >= 4, `${c.id}: ${gapOf(c, TOP_SHINE.vertical).toFixed(1)} px of indigo above the cap line`);
	// planted: the landscape shine (round D as built) in a Short leaves under 4 px
	const short = allCams().find((x) => x.format === 'vertical' && x.id === 'short')!;
	assert.ok(gapOf(short, TOP_SHINE.landscape) < 4);
	// the landscape desk plate: off-white on indigo, the same floor as the lower third
	assert.ok(ratio(D.deskTop, D.offWhite) >= 4.5);
});

// --- pacing: a host with a card --------------------------------------------------------------------------------------

const zooCam = () => NR.camera('landscape', 'zooR', {seg: 'desk', topic: 'hack', hasCard: true});
const sentencesEvery = (n: number, dur: number) => Array.from({length: Math.floor(dur / n)}, (_, i) => ({from: i * n + 4, to: i * n + n - 8, text: 'Example Wire reports a step.'}));
const input = (o: Partial<LandRunInput>): LandRunInput => ({dur: 600, seg: 'desk', topic: 'hack', own: zooCam(), spec: NR, events: [0, 10, 70, 130, 190, 250, 310, 370, 430], entrances: [10], card: 10, sentences: sentencesEvery(90, 600), beats: [], opening: null, establish: false, ...o});
const cardShots = (runs: ReturnType<typeof landRuns>, dur: number, card: number, carry = 0): number[] =>
	runs.map((r, n) => (r.card && r.cam.cast.length ? (n + 1 < runs.length ? runs[n + 1].from : dur) - Math.max(r.from, card) + (r.from === 0 ? carry : 0) : 0));

test('round C open item: a host with the card up never holds one shot over about 8 s, even while bullets keep arriving', () => {
	// bullets every 2 s: no static stretch over HOLD_MAX, but one 20 s shot of Zoo and his card without the cap
	const runs = landRuns(input({}));
	assert.ok(runs.some((r) => r.kind === 'cutaway' && !r.card), 'a cutaway hides the card');
	for (const h of cardShots(runs, 600, 10)) assert.ok(h <= HOLD_MAX, `a host + card shot of ${h} frames`);
	assert.deepEqual(cardHoldIssues('s', 600, runs, 10, 30), []);
	// a shot carried over the scene cut (the same camera, the card already up 200 frames) cuts away on the first frame
	const carried = landRuns(input({dur: 270, card: 0, events: [0], entrances: [0], sentences: sentencesEvery(90, 270), carry: 200}));
	assert.deepEqual([carried[0].kind, carried[0].card, carried[0].from], ['cutaway', false, 0]);
	for (const h of cardShots(carried, 270, 0, 200)) assert.ok(h <= HOLD_MAX, `${h}`);
	// planted: one long sentence leaves no boundary to cut at; the warning names the shot
	const one = landRuns(input({sentences: [{from: 4, to: 590, text: 'One very long sentence.'}]}));
	assert.deepEqual(cardHoldIssues('s9', 600, one, 10, 30).map((i) => `${i.code} ${i.where}: ${i.msg}`), ['pacing.cardHold s9: the zoo camera shows a host and the card for 19.7 s in one shot (about 8 s at most): give the line a sentence break or split the card']);
});

/**
 * Every continuous landscape shot of a host with the card up, walked across scene cuts (the same camera, the card on
 * from the cut): [scene where it ends, frames]. A shot continues over a cut when the camera stays and the next card is
 * up within CUT_GAP frames.
 */
const hostCardShots = (plan: ReturnType<typeof planShow>): Array<[string, number]> => {
	const out: Array<[string, number]> = [];
	let key = '';
	let len = 0;
	let where = '';
	const close = () => {
		if (len > 0) out.push([where, len]);
		key = '';
		len = 0;
	};
	plan.scenes.forEach((p, k) => {
		const runs = planRuns(plan, k);
		const dur = plan.spans[k].durationInFrames;
		runs.forEach((r, n) => {
			const end = n + 1 < runs.length ? runs[n + 1].from : dur;
			const shows = p.staging.studio !== 'podcast' && p.hasCard && r.card && !r.cam.full && r.cam.cast.length > 0;
			const k2 = `${r.cam.studio}/${r.cam.id}`;
			if (!shows) return close();
			const on = Math.max(r.from, cardStatic(plan, k, opensSegmentIn(plan.spans, k)) ? r.from : p.reveals.card);
			if (key === k2 && r.from === 0 && p.reveals.card <= CUT_GAP) len += end - r.from;
			else {
				close();
				key = k2;
				len = Math.max(0, end - on);
			}
			where = plan.spans[k].id;
			if (end < dur) close();
		});
	});
	close();
	return out;
};

test('round D repair: no host and card shot runs on over a scene cut past HOLD_WARN unless pacing.cardHold names it (M09, M13)', () => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'd', staged});
	const named = new Set(plan.issues.filter((i) => i.code === 'pacing.cardHold').map((i) => i.where));
	// the mock timeline gives the rundown (s02) and s12 one long sentence each: pacing cannot cut there and says so
	assert.deepEqual([...named].sort(), ['s02', 's12']);
	// (the warning's own margin: HOLD_WARN, 0.5 s over HOLD_MAX; the cap counts from the end of the card's glide)
	const long = hostCardShots(plan).filter(([, n]) => n > HOLD_WARN);
	assert.ok(long.length > 0, 'the warned shots are long');
	for (const [id, n] of long) assert.ok(named.has(id), `${id}: a ${n}-frame host + card shot with no pacing.cardHold`);
	// round C's open finding: s17's Zoo single and its card ran on into s18 (22.3 s at cf1092f); the carry ends it
	const k18 = staged.spans.findIndex((x) => x.id === 's18');
	assert.equal(planRuns(plan, k18)[0].card, false, 's18 opens on a cutaway');
	// planted: a carried hold the runs did not cut warns (cardHoldIssues counts the carry)
	const zoo = zooCam();
	const runs = [{from: 0, cam: zoo, slots: null, card: true, kind: 'scene' as const}];
	assert.deepEqual(cardHoldIssues('s', 120, runs, 0, 30), []);
	assert.deepEqual(cardHoldIssues('s', 120, runs, 0, 30, 200).map((i) => i.code), ['pacing.cardHold']);
});

// --- no card pop after a cut ------------------------------------------------------------------------------------------

/** Every landscape news card that enters within CUT_GAP frames after a cut onto a new camera (scene cut or run cut). */
const popsAfterCut = (plan: ReturnType<typeof planShow>, spans: ReturnType<typeof stageShow>['spans']): string[] => {
	const out: string[] = [];
	let prevCam: string | null = null;
	plan.scenes.forEach((p, k) => {
		const runs = planRuns(plan, k);
		const cuts: number[] = [];
		// a cut onto a run that draws the card (a cutaway hides it: the card is simply there when the shot returns); round D
		// repair: a scene cut on the same camera while the scene before still shows its card (a card swap) counts too
		if ((prevCam !== `${runs[0].cam.studio}/${runs[0].cam.id}` || (k > 0 && endsOnCard(plan.scenes, k - 1))) && runs[0].card) cuts.push(0);
		runs.slice(1).forEach((r, i) => r.cam.id !== runs[i].cam.id && r.card && cuts.push(r.from));
		prevCam = `${runs[runs.length - 1].cam.studio}/${runs[runs.length - 1].cam.id}`;
		if (p.staging.studio === 'podcast' || !p.hasCard || cardStatic(plan, k, opensSegmentIn(spans, k))) return;
		const e = p.reveals.card;
		for (const t of cuts) if (e > t && e - t < CUT_GAP) out.push(`${spans[k].id}: the card enters ${e - t} frames after a cut`);
	});
	return out;
};

test('round C open item: a card never pops in a few frames after a cut (demo episode; planted: the rundown card at frame 4)', () => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'd', staged});
	assert.deepEqual(popsAfterCut(plan, staged.spans), []);
	const k = staged.spans.findIndex((s) => s.id === 's02');
	assert.equal(plan.scenes[k].reveals.card, 0, 'the rundown card is there on the cut frame');
	const planted = {...plan, scenes: plan.scenes.map((p, j) => (j === k ? {...p, reveals: {...p.reveals, card: 4}} : p))};
	assert.deepEqual(popsAfterCut(planted, staged.spans), ['s02: the card enters 4 frames after a cut']);
	// round D repair (review:standards r1): s18 ends on the Zoo single with its card up and s19 (the correction) opens on
	// the same camera; its card was due at frame 4, so the bare story screen showed for 4 frames between the two cards
	const k19 = staged.spans.findIndex((s) => s.id === 's19');
	assert.equal(plan.scenes[k19 - 1].cam.id, plan.scenes[k19].cam.id, 's18 and s19 share the Zoo single');
	assert.ok(endsOnCard(plan.scenes, k19 - 1), 's18 ends with its card up');
	assert.equal(plan.scenes[k19].reveals.card, 0, 'the correction card is there from the cut');
});

test('round D repair: a card that follows a card on the same camera is there from the scene cut (planted pair)', () => {
	// the One Fix ends on Zoo's single with its card up; the correction opens on the same camera with its card due at
	// frame 4 (a short lead-in): without the swap rule the bare story screen shows for 4 frames between the two cards
	const plan = planNews(weeklyLike([{id: 'inc-a', category: 'regulation'}, {id: 'inc-b', category: 'company'}]), {def: 150});
	const k = plan.spans.findIndex((x) => x.id === 'cor');
	assert.equal(plan.scenes[k - 1].cam.id, plan.scenes[k].cam.id);
	assert.ok(endsOnCard(plan.scenes, k - 1) && planRuns(plan, k)[0].card);
	assert.equal(plan.scenes[k].reveals.card, 0, 'the correction card is there from the cut');
	assert.deepEqual(popsAfterCut(plan, plan.spans), []);
	// planted: the card at frame 4 is caught as a pop after the card swap
	const planted = {...plan, scenes: plan.scenes.map((p, j) => (j === k ? {...p, reveals: {...p.reveals, card: 4}} : p))};
	assert.deepEqual(popsAfterCut(planted, plan.spans), ['cor: the card enters 4 frames after a cut']);
	// a scene whose card follows a headline (no card up before it) keeps its own lead-in: not a swap
	const k1 = plan.spans.findIndex((x) => x.id === 'st1a');
	assert.deepEqual([endsOnCard(plan.scenes, k1 - 1), plan.scenes[k1].reveals.card], [false, 4]);
});

// --- the channel chip -------------------------------------------------------------------------------------------------

test('round C open item: the channel chip gives way to a card only from the frame the card starts to enter', () => {
	assert.equal(cardBlocksChipAt({cardShown: true, isStatic: false, enterAt: 84, local: 0}), false, 'before the card: the chip stays');
	assert.equal(cardBlocksChipAt({cardShown: true, isStatic: false, enterAt: 84, local: 83}), false);
	assert.equal(cardBlocksChipAt({cardShown: true, isStatic: false, enterAt: 84, local: 84}), true, 'from its entrance');
	assert.equal(cardBlocksChipAt({cardShown: true, isStatic: true, enterAt: 84, local: 0}), true, 'a static card is up from frame 0');
	assert.equal(cardBlocksChipAt({cardShown: false, isStatic: true, enterAt: 0, local: 50}), false, 'a cutaway that hides the card');
	// the newsroom's channel name on its desk cameras (round D repair: the desk plate, where the chip stood above the
	// strap) never meets a card or source line its scenes draw: it has nothing to give way to
	assert.equal(STUDIO_SPECS.newsroom.channelBug!('landscape', zooCam()), null);
	const chip = DESK_PLATE;
	for (const {staged, plan} of demoPlans())
		plan.scenes.forEach((p, k) => {
			if (p.cam.studio !== 'newsroom' || p.cam.format !== 'landscape' || p.cam.full || !p.hasCard || staged.spans[k].segment === 'coldOpen') return;
			const b = NR.boxes('landscape', staged.spans[k].segment, p.cam);
			for (const box of [b.card, b.source]) if (box) assert.ok(!overlap(box, chip), `${staged.spans[k].id}`);
		});
	assert.ok(tokenLightness(D.room) < 20, 'the room is dark');
});

// --- desk cards fit their box -------------------------------------------------------------------------------------

test('round D: a sized news desk card keeps every bullet row inside the card, in every newsroom landscape box', () => {
	// round D (owner decision 2026-11-29): the Zoo-single box ends on the desk top (578 px), so six rows at 100 px no
	// longer fit; the demo's rundown drew its last two lines on the desk front. deskCardLayout shares the height instead.
	const zoo = NR.camera('landscape', 'zooR', {seg: 'desk', topic: 'hack', hasCard: true});
	const boxes = SHOW_SEGMENTS.map((seg) => NR.boxes('landscape', seg, zoo).card).filter((b) => b !== null && b.h > 200);
	assert.ok(boxes.length > 0);
	for (const box of boxes)
		for (const hasTitle of [true, false])
			for (let rows = 1; rows <= 8; rows++) {
				const {card, rowsTop, rowH} = deskCardLayout(box!, 40, hasTitle, rows);
				const label = `box ${JSON.stringify(box)} rows ${rows} title ${hasTitle}`;
				assert.ok(card.y >= box!.y && card.y + card.h <= box!.y + box!.h, `${label}: card leaves its box`);
				assert.ok(rowsTop + rows * rowH <= card.y + card.h - 40 + 0.001, `${label}: the last row runs out of the card`);
				assert.ok(rowH <= DESK_ROW_H && (rows > 6 || rowH >= 40), `${label}: row height ${rowH}`);
				// a card stands on the box's bottom (the desk line)
				assert.equal(card.y + card.h, box!.y + box!.h, `${label}: the card stands on the desk line`);
				// round D repair (review:art r1): sized to its lines where they fit (one line: no 575 px block of white)
				const fitH = 2 * 40 + (hasTitle ? DESK_TITLE_H + 16 : 0) + rows * DESK_ROW_H;
				if (fitH <= box!.h) assert.equal(card.h, fitH, `${label}: the card is sized to its lines`);
			}
	// round D repair: while a single's card is up, the story screen behind it shows the standby slate, never half a
	// picture above a short card; the two-shot's cards blank nothing (planted: no screen behind the Zoo card)
	assert.deepEqual([cardScreens(zoo), cardScreens(NR.camera('landscape', 'badgerC', {seg: 'badgerRedFlag', topic: 'hack', hasCard: true})), cardScreens(NR.camera('landscape', 'wide', {seg: 'desk', topic: 'hack', hasCard: true}))], [[0], [1], []]);
	const deskBox = NR.boxes('landscape', 'desk', zoo).card!;
	assert.deepEqual(screensBehind('landscape', zoo, deskBox), [0], 'the left story screen stands behind the card box');
	assert.deepEqual(screensBehind('landscape', zoo, {x: 96, y: 900, w: 100, h: 40}), []);
	const one = deskCardLayout(deskBox, 40, true, 1);
	assert.ok(one.card.h <= 2 * 40 + DESK_TITLE_H + 16 + DESK_ROW_H, `a one-line card is ${one.card.h} px tall`);
	// the demo's rundown: six rows under a title in Zoo's single box
	const six = deskCardLayout(NR.boxes('landscape', 'desk', zoo).card!, 40, true, 6);
	assert.ok(six.rowsTop + 6 * six.rowH <= six.card.y + six.card.h - 40);
	// planted: the round C rule (always DESK_ROW_H) puts the last row 250 px below the card's bottom in that box
	assert.ok(six.rowsTop + 6 * DESK_ROW_H > six.card.y + six.card.h, 'the planted overflow would be caught');
	assert.ok(six.rowsTop + 6 * DESK_ROW_H - (six.card.y + six.card.h) > 200);
	// every desk scene of the demo and a weekly-like plan fits
	let checked = 0;
	for (const {sb, staged, plan} of demoPlans()) {
		if (plan.format !== 'landscape') continue;
		plan.scenes.forEach((p, k) => {
			if (p.cam.studio !== 'newsroom' || p.cam.id !== 'zoo' || staged.spans[k].segment !== 'desk' || !p.hasCard) return;
			const rows = deskCardRows(sb, staged.spans, k, 'landscape');
			const db = NR.boxes('landscape', 'desk', p.cam).card!;
			const f = deskCardLayout(db, 40, true, rows);
			assert.ok(f.rowsTop + rows * f.rowH <= f.card.y + f.card.h - 40 + 0.001, `${staged.spans[k].id}: ${rows} rows run out of the card`);
			checked++;
		});
	}
	assert.ok(checked > 0, 'some newsroom desk cards were checked');
});

// --- round D repair: guards for the surviving mutants (review:engineering d1, mutants.json) ----------------------------

test('round D repair (M03): the strap mark asks for its blockers with the card entrance, not with the card being drawn', () => {
	const sb = fixture('news-studios-demo');
	const tl = mock(sb);
	const staged = stageShow(sb, tl, 'landscape', null, 30);
	const plan = planShow({sb, tl, spans: staged.spans, format: 'landscape', fps: 30, frames: spansFrames(staged.spans), seed: 'd', staged});
	const k = staged.spans.findIndex((x) => x.id === 's08');
	const placement = placementAt(sb, staged, plan.scenes, staged.spans[k].from + 2, false);
	const bug = {x: 1524, y: 980, w: 300, h: 44};
	// the scene's card blocks the mark (a box over it) only when asked with cardIn = true
	const blockers = (cardIn: boolean) => (cardIn ? [{x: 1400, y: 900, w: 500, h: 200}] : []);
	const at = (local: number) => channelMarkUp({news: true, placement, bug, channelName: 'Example News', lane: null, format: 'landscape', card: {cardShown: true, isStatic: false, enterAt: 36, local}, blockers});
	assert.deepEqual([at(0), at(35), at(36), at(100)], [true, true, false, false], 'up before the card enters, down from its entrance');
	assert.equal(channelMarkUp({news: true, placement, bug, channelName: null, lane: null, format: 'landscape', card: {cardShown: true, isStatic: false, enterAt: 36, local: 0}, blockers}), false, 'no name, no mark');
});

test('round D repair (M21): a skyline building moved into the valley behind the heads fails the newsroom checks', () => {
	const two = NR.camera('landscape', 'wide', {seg: 'desk', topic: 'hack', hasCard: false});
	const clean = problems('landscape', two, 'hack').filter((m) => m.includes('skyline building'));
	assert.deepEqual(clean, []);
	SKYLINE.near.push({row: 'near', x: 60, w: 120, top: -1100, crown: null});
	try {
		assert.ok(problems('landscape', two, 'hack').some((m) => m.includes('a skyline building at x 60')), 'the planted tower is caught');
	} finally {
		SKYLINE.near.pop();
	}
});

test('round D repair (M26): the window lights are the same on every render of a frame (no random source)', () => {
	for (const [i, b] of SKYLINE.near.entries()) for (const f of [0, 77, 4000]) assert.deepEqual(windowsOf(b, i, f, 30), windowsOf(b, i, f, 30), `building ${i} frame ${f}`);
	// some window does change over time (the slow switching), so the check above is not vacuous
	assert.ok(SKYLINE.near.some((b, i) => JSON.stringify(windowsOf(b, i, 0, 30)) !== JSON.stringify(windowsOf(b, i, 150, 30))));
	const src = readFileSync(new URL('../studios/newsroom/skyline.ts', import.meta.url), 'utf8');
	assert.ok(!/Math\.random/.test(src), 'skyline.ts draws no random numbers');
});

test('round D repair: desk.rows warns when a desk card shares its box below the two-line floor (7 rows), not at 6', () => {
	const val = (sb: ReturnType<typeof weeklyLike>) => validateShowStoryboard(sb, {channel: '_dev', slug: 'studio-plan', lang: 'en', short: false}).filter((i) => i.code === 'desk.rows');
	const withRows = (n: number) => {
		const sb = weeklyLike([{id: 'inc-a', category: 'regulation'}]);
		const d = sb.scenes.find((x) => x.id === 'st1a')!;
		d.onScreen = {...d.onScreen, title: 'What happened', bullets: Array.from({length: n}, (_, i) => `Example line ${i + 1}`)};
		return sb;
	};
	assert.deepEqual(val(withRows(6)), []);
	assert.deepEqual(val(withRows(7)).map((i) => `${i.level} ${i.where}: ${i.msg}`), ['warning scenes[3] st1a: the desk card has 7 rows; each gets 50 px, under the 54 px a two-line bullet needs at its 24 px floor (a bullet that wraps fails at render time): split the card or keep every bullet to one line']);
	assert.deepEqual(val(fixture('news-studios-demo')), []);
});
