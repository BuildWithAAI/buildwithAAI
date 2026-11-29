/**
 * The style frames of the "security operations desk" look. One component, one still per `still`:
 *
 *   wide     the opening two-shot on the NEUTRAL backdrop: channel name, ON AIR, the date strap
 *   anchor   Zoo's anchor shot on the HACK backdrop: lower third, DEVELOPING with "as of", source strip
 *   story    the same anchor framing on any topic backdrop with that topic's fixture headline
 *   graphic  the main board switches from the story picture to the story graphic ("How it worked"), Zoo on camera;
 *            the board is the only fact block, so the shot carries the compact story tag, not the lower third
 *   badger   Badger's reaction shot
 *   short    the vertical Short: picture on top, the lower third on the headline rail above the heads, and the desk
 *            under the show's caption band (`captions` draws the show's own caption plate there as a proof)
 *
 * Test frames (not deliverables):
 *   shortBoard  the Short's full-board graphic (no hosts): "How it worked" at phone size, bug, story tag, source strip
 *   two      the two-shot while a story is on air: the topic's picture beside the pair, the compact story tag
 *   stress   the anchor shot with a headline and a tease that are too long: the lower third wraps and shrinks inside
 *            its width, the status strip shortens the headline and keeps the source
 *
 * `front: "steel"` renders any frame with the darker console front (the alternative the owner is asked about).
 * Style frames only: no animation and no engine wiring. All copy is fixture copy (fixtures.ts) and every still
 * carries the DEV FIXTURE badge.
 */
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, useDelayRender} from 'remotion';
import {loadBrandFonts} from '../../../../brand/fonts';
import {ShowCaptions} from '../../../captions/ShowCaptions';
import {SAFE} from '../../../layout/shots';
import type {BadgerState, ZooState} from '../../../perf/state';
import {Studio} from './Studio';
import {CAMS, DESK_TOP} from '../../../studios/opsroom/studio';
import {CAPTION_SAMPLE, DATE_SHORT, DATE_STRAP, HACK_SHORT_LINES, STORIES, STRESS, type Story} from './fixtures';
import {Bug, DateStrap, FixtureBadge, LowerThird, LT_VERTICAL, Masthead, mastheadHeight, StatusStrip, TagRow} from './graphics';
import {HowItWorkedBoard} from './boardGraphic';
import type {Front} from '../../../studios/opsroom/set';
import type {Topic} from '../../../studios/opsroom/tokens';

export type StillId = 'wide' | 'two' | 'anchor' | 'story' | 'graphic' | 'badger' | 'short' | 'shortBoard' | 'stress';
export type StillProps = {still: StillId; topic?: Topic; front?: Front; captions?: boolean};

const L = SAFE.landscape;
const V = SAFE.vertical;

/** Landscape rows over the console (px): the status strip, and the line the lower third stands on above it. */
const STRIP_Y = 970;
const LT_BOTTOM = 958;
/** The widest a lower third may be in the anchor shot: it ends left of the console's right bay. */
const LT_MAX = 1150;
/** The fixture badge in a single: on the console's worktop at the right. */
const BADGE_Y = CAMS.anchor.ty + DESK_TOP * CAMS.anchor.S + 11;

/** Zoo mid-sentence, per topic (a still needs a mouth; no lip-sync is claimed). */
const TALK: Record<Story['topic'], Partial<ZooState>> = {
	hack: {mouth: 'ah', browLift: 0.7},
	courts: {mouth: 'ee', browLift: 0.3},
	launch: {mouth: 'slightlyOpen', browLift: 0.5},
	opsec: {mouth: 'oh', browLift: 0.6},
};

type FrameProps = {front?: Front};

const Strip: React.FC<{current: Story['topic'] | null; next?: Story | null}> = ({current, next}) => <StatusStrip top={STRIP_Y} width={1920} frameHeight={1080} safe={L} current={current} next={next} />;

const Wide: React.FC<FrameProps> = ({front}) => (
	<>
		<Studio cam={CAMS.wide} topic="neutral" front={front} />
		<DateStrap left={L.left} top={856} text={DATE_STRAP} />
		<FixtureBadge right={L.right} top={908} frameWidth={1920} />
		<Strip current={null} />
	</>
);

const Two: React.FC<FrameProps & {topic: Story['topic']}> = ({topic, front}) => (
	<>
		<Studio cam={CAMS.wide} topic={topic} zoo={TALK[topic]} badger={{lookX: -0.4}} front={front} />
		<TagRow right={L.right} frameWidth={1920} bottom={LT_BOTTOM} story={STORIES[topic]} />
		<FixtureBadge left={L.left} top={LT_BOTTOM - 48} frameWidth={1920} />
		<Strip current={topic} />
	</>
);

const Anchor: React.FC<FrameProps & {topic: Story['topic']; story?: Story; next?: Story}> = ({topic, story, next, front}) => (
	<>
		{/* the lower third names the story: Zoo's console name plate is off while it is up */}
		<Studio cam={CAMS.anchor} topic={topic} zoo={TALK[topic]} front={front} plates={false} />
		<LowerThird story={story ?? STORIES[topic]} left={L.left} bottom={LT_BOTTOM} maxWidth={LT_MAX} />
		<FixtureBadge right={L.right} top={BADGE_Y} frameWidth={1920} />
		<Strip current={topic} next={next} />
	</>
);

/** The trace's box on the board: 20 units inside the lit edge, ending 12 units left of Zoo's clear zone (x -246). */
const TRACE = {x: -779, y: -1064, w: 521};

const Graphic: React.FC<FrameProps> = ({front}) => {
	const cam = CAMS.anchor;
	return (
		<>
			<Studio cam={cam} topic="hack" zoo={{mouth: 'slightlyOpen', lookX: -0.7, browLift: 0.4}} front={front} graphic={<HowItWorkedBoard box={{...TRACE, ground: cam.layout.horizon}} />} />
			<TagRow left={L.left} frameWidth={1920} bottom={LT_BOTTOM} story={STORIES.hack} />
			<FixtureBadge right={L.right} top={BADGE_Y} frameWidth={1920} />
			<Strip current="hack" />
		</>
	);
};

const BADGER_JUDGING: Partial<BadgerState> = {judge: 1, lookX: -0.35, headTilt: 3};

const BadgerShot: React.FC<FrameProps> = ({front}) => (
	<>
		<Studio cam={CAMS.badger} topic="hack" badger={BADGER_JUDGING} front={front} />
		<TagRow right={L.right} frameWidth={1920} bottom={LT_BOTTOM} story={STORIES.hack} />
		<FixtureBadge left={L.left} top={LT_BOTTOM - 48} frameWidth={1920} />
		<Strip current="hack" />
	</>
);

/** The show's own caption plate with one sample page, in the show's own band (src/show/captions, read-only). */
const Captions: React.FC = () => (
	<ShowCaptions
		format="vertical"
		lang="en"
		pages={[
			{
				startMs: -1000,
				endMs: 5000,
				text: CAPTION_SAMPLE,
				words: CAPTION_SAMPLE.split(' ').map((text, i) => ({text, startMs: -800 + i * 600, endMs: -300 + i * 600})),
			},
		]}
	/>
);

/** The Short's headline rail on screen (px): the lower third sits on it with 10 px of rail above and below. */
const RAIL = (() => {
	const cam = CAMS.short;
	const r = cam.layout.rail ?? {y: 0, h: 0};
	return {top: cam.ty + r.y * cam.S, bottom: cam.ty + (r.y + r.h) * cam.S};
})();

const Short: React.FC<FrameProps & {topic: Story['topic']; captions?: boolean}> = ({topic, captions, front}) => {
	const story = STORIES[topic];
	const left = V.left + 12;
	return (
		<>
			<Studio cam={CAMS.short} topic={topic} zoo={{mouth: 'ah', browLift: 0.6}} badger={{lookX: -0.3}} front={front} />
			<Masthead left={left} top={V.top + 6} size={34} date={DATE_SHORT} />
			<FixtureBadge left={left} top={V.top + 6 + mastheadHeight(34) + 12} frameWidth={1080} />
			<LowerThird story={story} left={left} bottom={Math.round(RAIL.bottom) - 10} s={LT_VERTICAL} width={V.right - 12 - left} lines={topic === 'hack' ? HACK_SHORT_LINES : undefined} />
			{captions ? <Captions /> : null}
		</>
	);
};

/**
 * The Short's full-board graphic. Top to bottom inside SAFE.vertical: the channel bug, the story tag, the trace (a
 * node label is 47 px, a link label 36 px), the source strip on the ground line, then the desk under the caption band.
 * The trace's longest line ends at x 910: left of the Shorts buttons (x 950).
 */
const ShortBoard: React.FC<FrameProps & {captions?: boolean}> = ({captions, front}) => {
	const cam = CAMS.shortBoard;
	const left = V.left + 12;
	const k = 1.5;
	const x = (left + 14 - cam.tx) / cam.S;
	const y = (404 - cam.ty) / cam.S;
	return (
		<>
			<Studio cam={cam} topic="hack" front={front} graphic={<HowItWorkedBoard k={k} box={{x, y, w: (V.right - 12 - left - 14) / cam.S, ground: cam.layout.horizon}} />} />
			<Bug left={left} top={V.top + 6} size={34} />
			<FixtureBadge right={V.right - 12} top={V.top + 11} frameWidth={1080} />
			<TagRow left={left} frameWidth={1080} bottom={V.top + 6 + 54 + 16 + LT_VERTICAL.tabH} story={STORIES.hack} s={LT_VERTICAL} />
			{captions ? <Captions /> : null}
		</>
	);
};

export const OpsStill: React.FC<StillProps> = ({still, topic, front, captions}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [h] = useState(() => delayRender('fonts'));
	// text is measured (the lower third's fit, the board graphic): nothing is drawn before the brand fonts are loaded
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadBrandFonts().then(() => setReady(true));
	}, []);
	useEffect(() => {
		if (ready) continueRender(h);
	}, [ready, h, continueRender]);
	if (!ready) return null;
	const story: Story['topic'] = topic && topic !== 'neutral' ? topic : 'hack';
	return (
		<AbsoluteFill>
			{still === 'wide' ? <Wide front={front} /> : null}
			{still === 'two' ? <Two topic={story} front={front} /> : null}
			{still === 'anchor' ? <Anchor topic="hack" front={front} /> : null}
			{still === 'story' ? <Anchor topic={story} front={front} /> : null}
			{still === 'stress' ? <Anchor topic="courts" story={STRESS} next={STRESS} front={front} /> : null}
			{still === 'graphic' ? <Graphic front={front} /> : null}
			{still === 'badger' ? <BadgerShot front={front} /> : null}
			{still === 'short' ? <Short topic={story} captions={captions} front={front} /> : null}
			{still === 'shortBoard' ? <ShortBoard captions={captions} front={front} /> : null}
		</AbsoluteFill>
	);
};
