/**
 * The style frames of the "virtual set" look: one component, one frame per `still`.
 *
 *   wide     the opening two-shot on the NEUTRAL backdrop: channel name on the desk, ON AIR, the date strap
 *   two      the two-shot while a story is on air: the pair moves left, the story object stands right
 *   anchor   Zoo's anchor shot on the HACK backdrop, talking: lower third, DEVELOPING with "as of", source line
 *   story    the same anchor framing on any backdrop (the four topics, or NEUTRAL for a topic without a picture),
 *            with that story's fixture headline; `captions` shows the lower third collapsed around a caption
 *   graphic  the open part of the wall becomes the story graphic ("how it worked"), Zoo still on camera
 *   badger   Badger's reaction shot (any backdrop)
 *   short    the vertical Short (any backdrop): story picture on top, lower third, both anchors, a free caption
 *            zone over the desk; `captions` shows a caption in it
 *
 * Every camera takes every backdrop: where things go comes from walls.ts and graphics/lanes.ts, and
 * tests/layout.test.ts checks all of them. Style frames only (no animation, no engine wiring). All copy is fixture
 * copy (fixtures.ts).
 */
import React, {useEffect, useState} from 'react';
import {useDelayRender} from 'remotion';
import {loadBrandFonts} from '../../../../brand/fonts';
import {CAMS, deskFrontY} from '../../../studios/virtualset/cameras';
import {Studio} from './Studio';
import type {TopicId} from '../../../studios/virtualset/backdrops';
import {WALLS} from '../../../studios/virtualset/walls';
import {AS_OF, CAPTION_FIXTURE, DATE_STRAP, DEV_BADGE, HOW_IT_WORKED, STORIES, type Story} from './fixtures';
import {Bug, CaptionPlate, DateStrap, DevBadge, DevelopingBadge, KickerTab, Lockup, NameSuper, OnAir, Row} from './graphics/parts';
import {BUG, CAPTION_LANE, REVIEW_BADGE, SHORT_HEAD, THIRD, thirdRows} from '../../../studios/virtualset/graphics/lanes';
import {LowerThird} from './graphics/LowerThird';
import {StoryWall} from './graphics/StoryWall';

export type StillId = 'wide' | 'two' | 'anchor' | 'story' | 'graphic' | 'badger' | 'short';
export type StillProps = {still: StillId; topic?: TopicId; captions?: boolean};

const ZOO_TALK: Record<TopicId, {mouth: 'closed' | 'oh' | 'slightlyOpen' | 'ah'; browLift: number}> = {
	neutral: {mouth: 'slightlyOpen', browLift: 0.2},
	hack: {mouth: 'closed', browLift: 0.3},
	courts: {mouth: 'slightlyOpen', browLift: 0},
	launch: {mouth: 'oh', browLift: 0.2},
	opsec: {mouth: 'ah', browLift: 0.5},
};

/** The landscape lower third on the desk front: topic row, headline, source; the channel bug and the review badge on the right. */
const StoryThird: React.FC<{story: Story; captions?: boolean}> = ({story, captions = false}) => {
	const spec = THIRD.landscape;
	const rows = thirdRows(spec);
	return (
		<>
			<LowerThird spec={spec} kicker={story.kicker} asOf={story.developing ? AS_OF : null} lines={story.headline} source={story.source} captions={captions} />
			{captions ? <CaptionPlate lane={CAPTION_LANE.landscape} lines={[...CAPTION_FIXTURE.lines]} spoken={CAPTION_FIXTURE.spoken} size={50} /> : null}
			<Row right={BUG.right} y={rows.plate.y} frameW={1920}>
				<Bug h={rows.plate.h} size={BUG.size} plate={false} />
			</Row>
			<Row right={REVIEW_BADGE.landscape.x + REVIEW_BADGE.landscape.w} y={REVIEW_BADGE.landscape.y} frameW={1920}>
				<DevBadge text={DEV_BADGE} />
			</Row>
		</>
	);
};

/** The two-shot while a story is on air: the pair moves left so the wall opens on the story side. */
const TwoStory: React.FC<{topic: TopicId}> = ({topic}) => (
	<Studio cam={CAMS.two} topic={topic} wall={WALLS.two} zoo={ZOO_TALK[topic]}>
		<StoryThird story={STORIES[topic]} />
	</Studio>
);

const Wide: React.FC = () => {
	const cam = CAMS.wide;
	const front = deskFrontY(cam);
	return (
		<Studio cam={cam} topic="neutral" wall={WALLS.wide} zoo={{browLift: 0.5}}>
			{/* in the centre bay, above Zoo's clear zone: the side bays are full of towers */}
			<Row x={372} y={54} frameW={cam.W}>
				<OnAir h={50} />
			</Row>
			<div style={{position: 'absolute', left: 0, top: front + 30, width: cam.W, display: 'flex', justifyContent: 'center'}}>
				<Lockup size={96} />
			</div>
			<div style={{position: 'absolute', left: 0, top: front + 162, width: cam.W, display: 'flex', justifyContent: 'center'}}>
				<DateStrap text={DATE_STRAP} h={54} />
			</div>
			<Row right={REVIEW_BADGE.landscape.x + REVIEW_BADGE.landscape.w} y={REVIEW_BADGE.landscape.y} frameW={cam.W}>
				<DevBadge text={DEV_BADGE} />
			</Row>
		</Studio>
	);
};

const StoryStill: React.FC<{topic: TopicId; talking?: boolean; captions?: boolean}> = ({topic, talking = false, captions = false}) => (
	<Studio cam={CAMS.anchor} topic={topic} wall={WALLS.anchor} zoo={talking ? {mouth: 'ah', browLift: 0.6, headTilt: -2} : ZOO_TALK[topic]}>
		<StoryThird story={STORIES[topic]} captions={captions} />
	</Studio>
);

const Graphic: React.FC = () => (
	<Studio cam={CAMS.anchor} topic="hack" wall={WALLS.anchor} hero={false} zoo={{mouth: 'slightlyOpen', lookX: 0.7, headTilt: 3}}>
		<StoryWall box={{x: 830, y: 96, w: 994, h: 436}} title={HOW_IT_WORKED.title} note={HOW_IT_WORKED.note} kinds={HOW_IT_WORKED.kinds} nodes={HOW_IT_WORKED.nodes} links={HOW_IT_WORKED.links} source={HOW_IT_WORKED.source} />
		<StoryThird story={STORIES.hack} />
	</Studio>
);

/**
 * Badger's reaction shot. His name super stands alone; the story's own label (topic tab, and DEVELOPING when it
 * applies) is a separate group to its right, so DEVELOPING reads as the story's status, never as Badger's.
 */
const BadgerShot: React.FC<{topic: TopicId}> = ({topic}) => {
	const cam = CAMS.badger;
	const story = STORIES[topic];
	const y = Math.round(deskFrontY(cam)) + 24;
	return (
		<Studio cam={cam} topic={topic} wall={WALLS.badger} badger={{judge: 1, headTilt: 5}}>
			<Row x={96} y={y} gap={40} frameW={cam.W}>
				<NameSuper name="Badger" role="Co-host" h={64} />
				<div style={{marginTop: 5, display: 'flex', gap: 10}}>
					<KickerTab label={story.kicker} h={54} />
					{story.developing ? <DevelopingBadge asOf={AS_OF} h={54} /> : null}
				</div>
			</Row>
			<Row right={1824} y={y + 10} frameW={cam.W}>
				<DevBadge text={DEV_BADGE} />
			</Row>
		</Studio>
	);
};

const Short: React.FC<{topic: TopicId; captions?: boolean}> = ({topic, captions = false}) => {
	const cam = CAMS.short;
	const story = STORIES[topic];
	return (
		<Studio cam={cam} topic={topic} wall={WALLS.short} zoo={{mouth: 'ah', browLift: 0.4}} badger={{lookX: -0.5}} papers={false}>
			<Row x={SHORT_HEAD.x} y={SHORT_HEAD.y} frameW={cam.W}>
				<Bug h={62} size={32} />
			</Row>
			<Row x={SHORT_HEAD.x} y={SHORT_HEAD.y + 74} frameW={cam.W}>
				<DevBadge text={DEV_BADGE} />
			</Row>
			<LowerThird spec={THIRD.vertical} kicker={story.kicker} asOf={story.developing ? AS_OF : null} lines={story.headlineShort} source={story.source} />
			{captions ? <CaptionPlate lane={CAPTION_LANE.vertical} lines={[...CAPTION_FIXTURE.lines]} spoken={CAPTION_FIXTURE.spoken} size={62} /> : null}
		</Studio>
	);
};

export const VirtualSetStill: React.FC<StillProps> = ({still, topic = 'hack', captions = false}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [handle] = useState(() => delayRender('virtual set: brand fonts'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadBrandFonts().then(() => setReady(true));
	}, []);
	useEffect(() => {
		if (ready) continueRender(handle);
	}, [ready, handle, continueRender]);
	// text is measured to fit its plates, so nothing is drawn before the fonts are there
	if (!ready) return null;
	if (still === 'wide') return <Wide />;
	if (still === 'two') return <TwoStory topic={topic} />;
	if (still === 'anchor') return <StoryStill topic="hack" talking />;
	if (still === 'graphic') return <Graphic />;
	if (still === 'badger') return <BadgerShot topic={topic} />;
	if (still === 'short') return <Short topic={topic} captions={captions} />;
	return <StoryStill topic={topic} captions={captions} />;
};
