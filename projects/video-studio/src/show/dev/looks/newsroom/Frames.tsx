/**
 * Style frames of "The network desk" (stills only: one frame each, no animation, not the engine integration).
 *   NewsroomFrame  1920x1080  props {frame: 'two' | 'anchor' | 'graphic' | 'badger' | 'full', topic, stress?}
 *   NewsroomShort  1080x1920  props {topic, shot?: 'short' | 'shortZoo' | 'shortBadger'}
 * Every still carries the DEV FIXTURE badge; all copy is fixture text (fixtures.ts).
 */
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, useDelayRender} from 'remotion';
import {loadBrandFonts} from '../../../../brand/fonts';
import {BADGER_NEUTRAL, ZOO_NEUTRAL, type BadgerState, type ZooState} from '../../../perf/state';
import type {Topic} from '../../../studios/newsroom/backdrops/kit';
import {DATE_STRAP, HOW, LONG_STORY, LOSS, STORIES, STORY_ORDER, type Story} from './fixtures';
import {ChannelBug, DateStrap, FactBoard, FixtureBadge, HeadlineStrip, HowBoard, LowerThird, type StripProps} from './graphics';
import {BADGE_UNDER_BUG, BOARD, BOARD_PAD_TOP, BUG, SAFE, STRAP, tabHeight} from './layout';
import {Studio} from './Studio';
import {SHOTS, type ShotName} from '../../../studios/newsroom/studio';
import {N} from '../../../studios/newsroom/tokens';

/** Renders children only once the brand fonts are loaded (text is measured with the browser's metrics). */
const FontGate: React.FC<{children: React.ReactNode}> = ({children}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [handle] = useState(() => delayRender('brand fonts'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadBrandFonts().then(() => {
			setReady(true);
			continueRender(handle);
		});
	}, [handle, continueRender]);
	return ready ? <>{children}</> : null;
};

export type FrameName = 'two' | 'anchor' | 'graphic' | 'badger' | 'full';
export type FrameProps = {frame: FrameName; topic: Topic; grey?: boolean; stress?: boolean};

const storyOf = (topic: Topic): Story | null => (topic === 'neutral' ? null : STORIES[topic]);

/** The strip under a story: the NEXT sourced headline of this broadcast (with its DEVELOPING flag), and the rundown. */
const stripFor = (topic: Topic): StripProps => {
	const n = STORY_ORDER.length;
	const i = topic === 'neutral' ? -1 : STORY_ORDER.indexOf(topic);
	const wraps = i + 1 >= n;
	const next = STORIES[STORY_ORDER[wraps ? 0 : i + 1]];
	return {label: i < 0 ? 'UP FIRST' : wraps ? 'EARLIER' : 'NEXT', headline: next.headline, source: next.source, developing: next.developing, count: n, current: i};
};

const TALK: ZooState = {...ZOO_NEUTRAL, mouth: 'slightlyOpen', browLift: 0.5};
const POINT: ZooState = {...ZOO_NEUTRAL, pose: 'point', poseAmount: 1, lookX: 0.75, mouth: 'slightlyOpen', browLift: 0.4};
const JUDGE: BadgerState = {...BADGER_NEUTRAL, judge: 1};

const SHOT_OF: Record<Exclude<FrameName, 'full'>, ShotName> = {two: 'two', anchor: 'zoo', graphic: 'point', badger: 'badger'};

export const NewsroomFrame: React.FC<FrameProps> = ({frame, topic, grey = false, stress = false}) => {
	const story = stress ? LONG_STORY : storyOf(topic);
	const fixture = STORIES.hack;
	return (
		<FontGate>
			<AbsoluteFill style={grey ? {filter: 'grayscale(1)'} : undefined}>
				{frame === 'full' ? (
					// a full-frame graphic: no set (the show's shot `none`), the same boards, strip and badge
					<AbsoluteFill style={{backgroundColor: N.bg}}>
						<HowBoard box={{x: SAFE.landscape.x0, y: SAFE.landscape.y0, w: SAFE.landscape.x1 - SAFE.landscape.x0, h: 770}} kicker={HOW.kicker} title={fixture.headline} developing={fixture.developing} steps={HOW.steps} sources={HOW.sources} />
					</AbsoluteFill>
				) : (
					<>
						<Studio shot={SHOT_OF[frame]} topic={topic} zoo={frame === 'graphic' ? POINT : story ? TALK : ZOO_NEUTRAL} badger={frame === 'badger' ? JUDGE : BADGER_NEUTRAL} signs={!story} showHero={frame !== 'graphic'} />
						{frame === 'graphic' ? <FactBoard box={BOARD} padTop={BOARD_PAD_TOP} kicker="REPORTED LOSS" main={LOSS.main} alt={LOSS.alt} sources={LOSS.sources} /> : null}
						{story ? <LowerThird story={story} format="landscape" /> : frame === 'two' ? <DateStrap text={DATE_STRAP} format="landscape" /> : null}
					</>
				)}
				{/* stress: the strip's worst case, a long headline with the DEVELOPING flag (only the headline may be cut) */}
				<HeadlineStrip {...(stress ? {...stripFor(topic), headline: `${LONG_STORY.headline}, según Example Wire`, source: 'Example Security Lab', developing: fixture.developing} : stripFor(topic))} />
				<FixtureBadge format="landscape" />
			</AbsoluteFill>
		</FontGate>
	);
};

export type ShortProps = {topic: Topic; shot?: 'short' | 'shortZoo' | 'shortBadger'; grey?: boolean};

export const NewsroomShort: React.FC<ShortProps> = ({topic, shot = 'short', grey = false}) => {
	const story = storyOf(topic);
	const def = SHOTS[shot];
	// a single shows the tab row only, one ground band under its hero
	const tagsBottom = def.hero ? def.hero.y + 44 + tabHeight(STRAP.vertical.tab) : STRAP.vertical.bottom;
	return (
		<FontGate>
			<AbsoluteFill style={grey ? {filter: 'grayscale(1)'} : undefined}>
				<Studio shot={shot} topic={topic} zoo={TALK} badger={shot === 'shortBadger' ? JUDGE : BADGER_NEUTRAL} />
				<ChannelBug left={BUG.left} top={BUG.top} size={BUG.size} />
				{story && def.strap === 'full' ? <LowerThird story={story} format="vertical" /> : null}
				{story && def.strap === 'tags' ? <LowerThird story={story} format="vertical" variant="tags" bottom={tagsBottom} /> : null}
				<FixtureBadge format="vertical" at={def.strap === 'tags' ? BADGE_UNDER_BUG : undefined} />
			</AbsoluteFill>
		</FontGate>
	);
};
