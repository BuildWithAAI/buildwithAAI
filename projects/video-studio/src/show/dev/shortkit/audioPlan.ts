/**
 * Shortkit: the Short's sound plan (pure), written in the Episode's plan format (src/episode/audio/plan.ts
 * EpisodeAudioPlan) so the render plays it with the Episode's own player (EpisodeAudio: MusicBed with the band-split
 * duck, SfxPlay) and the Episode's audio gate (src/episode/tools/audio_check.py) measures the render against it,
 * null test included. Rules taken from the Episode's sound design (constants.ts):
 *  - one show bed (its underscore, made for speech) under the whole Short, on the loop clock from 0, ducked 2/12/4 dB
 *    by the speech MEASURED in the narration files (the duck holds through pauses under 2 s);
 *  - the bed fades in over the first sentence (1-4 s) and out over the last 12 frames (a Short's end fade);
 *  - hard cuts stay dry (ART_GUIDE MO16): no whoosh on a cut;
 *  - one soft pop when the sources card lands (a voice-free moment), at the item level (-30 LUFS, 200 ms);
 *  - the voice must be silent under the sources card (a voice-free window the gate checks).
 */
import type {Lang} from '../../types.ts';
import type {EpisodeAudioPlan, PlanSfx} from '../../../episode/audio/plan.ts';
import type {Mood} from '../../../episode/audio/moods.ts';
import {DUCK, END_FADE_FRAMES, FPS, GATE, OPENING_FADE, SAMPLE_RATE, SAMPLES_PER_FRAME, SFX_LEVELS, SFX_SOUNDS, WORD_PAD_END_SEC} from '../../../episode/audio/constants.ts';
import {planHash} from '../../../episode/audio/hash.ts';
import {cue as sfxCue, type SfxManifest} from '../../../audio/core/sfx.ts';
import {resolveCue, type MusicManifest} from '../../../audio/core/music.ts';
import {mergeSpans, type Span} from '../../../audio/core/envelope.ts';
import {planBed} from '../../../audio/core/bed.ts';

export type ShowMood = 'neutral' | 'tension' | 'light';

export type AudioInput = {
	lang: Lang;
	slug: string;
	durationInFrames: number;
	/** each shot: its frames and the speech measured in its narration, in composition seconds */
	shots: Array<{id: string; from: number; frames: number; speech: Span[]}>;
	card: {from: number; frames: number};
	mood: ShowMood;
	music: MusicManifest;
	sfx: SfxManifest;
};

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export const planShortAudio = (a: AudioInput): EpisodeAudioPlan => {
	const warnings: string[] = [];
	const speechRaw = a.shots.flatMap((s) => s.speech.map((x) => ({start: x.start, end: x.end + WORD_PAD_END_SEC})));
	const speech = mergeSpans(speechRaw, 0).map((x) => ({start: r3(x.start), end: r3(x.end)}));
	if (!speech.length) throw new Error('no speech measured in any narration file');
	const bedCue = resolveCue(a.music, `bed-show-${a.mood}-underscore`);
	// opening fade: over the first sentence (the first speech run), never under 1 s or over 4 s
	const firstEnd = speech[0].end;
	const fadeInFrames = Math.round((Math.min(OPENING_FADE.maxMs, Math.max(OPENING_FADE.minMs, firstEnd * 1000)) / 1000) * FPS);
	const fadeOutFrames = END_FADE_FRAMES.short;
	const bed = {
		key: 'bed-1',
		cue: bedCue.id,
		file: bedCue.file,
		mood: a.mood as unknown as Mood,
		from: 0,
		durationInFrames: a.durationInFrames,
		startAtSample: 0,
		startAtSec: 0,
		levelDb: 0,
		fadeInFrames,
		fadeInCurve: 'raisedCosine' as const,
		fadeOutFrames,
		fadeOutCurve: 'raisedCosine' as const,
		rests: [],
		why: `show bed (${a.mood}), underscore version, under the whole Short`,
	};
	// the sources card's pop, on its first frame, at the item level
	const at = a.card.from;
	const probe = sfxCue(a.sfx, SFX_SOUNDS.item, at, {scene: 'sources', index: 0});
	const entry = a.sfx.sounds.find((x) => x.id === probe.id);
	if (!entry) throw new Error(`no SFX ${probe.id}`);
	const placed = entry.loudness.lufs200Max + entry.suggestedGainDb;
	const extra = Math.min(0, SFX_LEVELS.itemLufs - placed);
	const c = sfxCue(a.sfx, SFX_SOUNDS.item, at, {scene: 'sources', index: 0, gainDb: extra, label: 'sources card'});
	const sfx: PlanSfx[] = [{...c, gainDb: r3(c.gainDb), scene: 'sources', event: 'card', eventFrame: at, targetLufs: r3(Math.min(placed, SFX_LEVELS.itemLufs)), overVoice: false}];
	const sec = (f: number) => f / FPS;
	const plan: EpisodeAudioPlan = {
		version: 1,
		format: 'vertical',
		fps: FPS,
		sampleRate: SAMPLE_RATE,
		channel: 'zoora-security',
		slug: a.slug,
		lang: a.lang,
		shortId: 'shortkit',
		durationInFrames: a.durationInFrames,
		silent: false,
		master: {lang: a.lang, mode: 'self'},
		variant: null,
		regionMap: Object.fromEntries(a.shots.map((s) => [s.id, a.mood as unknown as Mood])),
		regions: [{mood: a.mood as unknown as Mood, cue: bedCue.id, from: 0, to: a.durationInFrames, scenes: [...a.shots.map((s) => s.id), 'sources'], loops: Math.ceil(a.durationInFrames / (64 * FPS))}],
		clock: {offsetPhrase: 0, offsetSec: 0, offsetSamples: 0, source: 'fallback', candidates: []},
		duck: {split: DUCK.split, crossoversHz: [700, 5000], depthsDb: [...DUCK.depthsDb], attackMs: DUCK.attackMs, releaseMs: DUCK.releaseMs, lookaheadMs: DUCK.attackMs, minGapMs: DUCK.minGapMs},
		// measured speech (not word guesses): the duck's input and the gate's speech mask
		words: speech,
		virtual: [],
		speech,
		beds: [bed],
		stingers: [],
		sfx,
		droppedSfx: [],
		changes: [
			{kind: 'opening-fade', from: 0, to: fadeInFrames, fromCue: null, toCue: bedCue.id, window: null, note: 'the bed fades in over the first sentence'},
			{kind: 'end-fade', from: a.durationInFrames - fadeOutFrames, to: a.durationInFrames, fromCue: bedCue.id, toCue: null, window: null, note: "a Short's end fade"},
		],
		voiceFree: [{from: a.card.from, to: a.card.from + a.card.frames, why: 'sources card (no narration)'}],
		protect: [{start: speech[0].start, end: r3(Math.min(speech[0].start + 1, sec(a.durationInFrames))), why: 'hook'}],
		scenes: [
			...a.shots.map((s) => ({
				id: s.id,
				type: 'talk' as const,
				from: s.from,
				frames: s.frames,
				firstVoiced: s.speech.length ? Math.floor(s.speech[0].start * FPS) : s.from,
				soundEnd: s.speech.length ? Math.ceil(s.speech[s.speech.length - 1].end * FPS) : s.from,
				transition: 'cut',
				transitionFrames: 0,
				preroll: 0,
				reactionAt: -1,
			})),
			{id: 'sources', type: 'endscreen' as const, from: a.card.from, frames: a.card.frames, firstVoiced: a.card.from + a.card.frames, soundEnd: a.card.from, transition: 'cut', transitionFrames: 0, preroll: 0, reactionAt: -1},
		],
		picture: {forceCut: [], sting: null},
		gate: {...GATE, phone: true},
		warnings,
		hash: '',
	};
	if ((bed.startAtSample + bed.from * SAMPLES_PER_FRAME) % (64 * SAMPLE_RATE) !== bed.startAtSample) throw new Error('bed off the clock');
	return {...plan, hash: planHash(plan as unknown as Record<string, unknown>)};
};

/** Each bed's per-band gain at probe times, as <MusicBed> computes it (the gate checks its own port against this). */
export const gainProbe = (plan: EpisodeAudioPlan): Array<{bed: string; t: number[]; gains: number[][]}> =>
	plan.beds.map((b) => {
		const start = b.from / plan.fps;
		const end = (b.from + b.durationInFrames) / plan.fps;
		const bp = planBed({
			start,
			end,
			duck: {speech: plan.speech, split: plan.duck.split, depthsDb: plan.duck.depthsDb as [number, number, number], attackMs: plan.duck.attackMs, releaseMs: plan.duck.releaseMs, minGapMs: plan.duck.minGapMs},
			rests: b.rests,
			fadeInMs: (b.fadeInFrames * 1000) / plan.fps,
			fadeOutMs: (b.fadeOutFrames * 1000) / plan.fps,
			fadeCurve: b.fadeInCurve,
			fadeOutCurve: b.fadeOutCurve,
		});
		const ts = new Set<number>();
		for (let i = 0; i < 240; i++) ts.add(start + ((end - start) * (i + 0.5)) / 240);
		const edges = [start, end, start + (b.fadeInFrames * 0.5) / plan.fps, end - (b.fadeOutFrames * 0.5) / plan.fps];
		for (const s of plan.speech) if (s.end > start && s.start < end) edges.push(s.start - 0.06, s.start, s.end + 0.3, s.end + 0.9);
		for (const e of edges) if (e >= start && e < end) ts.add(e);
		const t = [...ts].sort((x, y) => x - y).map((x) => Math.round(x * 48000) / 48000);
		return {bed: b.key, t, gains: t.map((x) => Array.from({length: bp.gain.bands}, (_, k) => bp.gain.gain(x, k) * 10 ** (b.levelDb / 20)))};
	});
