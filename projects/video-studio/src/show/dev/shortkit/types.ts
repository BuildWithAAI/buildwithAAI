/**
 * Shortkit (dev tool) contracts: the script file the writer hands over, and the props the Remotion composition gets.
 * Pure types only. See README.md here.
 */
import type {Lang} from '../../types';
import type {CaptionPage} from '../../captions/pages';
import type {EpisodeAudioPlan} from '../../../episode/audio/plan';

/** The on-screen furniture of one shot (written by the writer, checked by the fact gate before it gets here). */
export type ShotOnScreen = {
	tag: string;
	developing: boolean;
	/** ISO date-time (drawn as "as of 29 Nov, 15:00 UTC") or ready text; required when developing */
	asOf: string | null;
	headline: string;
	/** "Source: Outlet A · Outlet B" */
	source: string;
	/** optional: a short line drawn under the source tier, up to two lines (e.g. "Outlet adds: <its caveat>") */
	detail?: string | null;
};

export type ScriptShot = {
	id: string;
	framing: 'two-shot' | 'host';
	/** written form, as on the captions */
	text: string;
	/** spoken form: numbers and symbols written out as words */
	spoken: string;
	words: number;
	estSeconds: number;
	onScreen: ShotOnScreen;
	facts: string[];
};

export type ScriptSource = {id: string; label: string; publishedAt: string};

export type ShortScript = {title: string; totalEstSeconds: number; shots: ScriptShot[]; sources: ScriptSource[]};

/** A shot as the composition plays it (frames are composition frames at 30 fps). */
export type KitShot = {
	id: string;
	from: number;
	durationInFrames: number;
	/** public/-relative paths in the render's temporary public folder */
	clip: string;
	clipFrames: number;
	narration: string;
	narrationFrames: number;
	tag: string;
	developing: {label: string; asOf: string | null} | null;
	headline: string;
	/** the source line, split at its first colon: drawn verbatim as "<label>: <text>" */
	source: {label: string; text: string};
	/** onScreen.detail, drawn verbatim in the detail tier under the source tier; null: none */
	detail: string | null;
};

export type KitProps = {
	lang: Lang;
	channelName: string;
	shots: KitShot[];
	/** the sources card: its first frame and length, and its rows */
	card: {from: number; durationInFrames: number; rows: string[]};
	captions: CaptionPage[];
	/** review badges, e.g. "STAND-IN · not real news" on a test render; none on a real one */
	badges: string[];
	/** null: no music and no effects (narration only) */
	audio: EpisodeAudioPlan | null;
	/** measurement renders only: play just these parts of the sound */
	stems?: Array<'voice' | 'music' | 'sfx'> | null;
	durationInFrames: number;
};
