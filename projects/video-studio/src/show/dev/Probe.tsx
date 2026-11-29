/**
 * Dev probes (tuning aids; not part of the show), neutral characters, no furniture:
 *  - Probe: the podcast set through every shot (ShowProbe / ShowProbeV).
 *  - StudioProbe: any studio through the camera its spec picks for an intent and a backdrop, through the engine's
 *    stage renderer (ShowStudioProbe / ShowStudioProbeV). A wipe frame: `from` plus `local` (frames since the cut).
 *      npx remotion still src/show/dev/probeIndex.ts ShowStudioProbe out.png \
 *        --props='{"format":"landscape","studio":"virtualset","intent":"wideL","topic":"neutral"}'
 */
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, useDelayRender} from 'remotion';
import {BRAND} from '../../characters/palette';
import {loadBrandFonts} from '../../brand/fonts';
import {StageLayer} from '../set/Stage';
import {shotFor, type ShotName} from '../layout/shots';
import {BADGER_NEUTRAL, ZOO_NEUTRAL, type BadgerState} from '../perf/state';
import type {Format, ShowSegment} from '../types';
import type {StudioId, TopicId} from '../studio/types';
import {STUDIO_SPECS} from '../studio/registry';
import {STUDIO_LAYERS} from '../studio/layers';
import {StudioStage} from '../studio/StudioStage';
import {loadLangFonts} from '../../episode/i18n/fonts';
import type {BadgerHead, Expression} from '../../characters/types';

export const Probe: React.FC<{format: Format; shot: ShotName; channelName?: string | null; point?: number; head?: BadgerHead; judge?: number; bexpr?: Expression; earsBack?: number}> = ({format, shot, channelName, point, head, judge, bexpr, earsBack}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [h] = useState(() => delayRender('fonts'));
	useEffect(() => {
		loadBrandFonts().then(() => continueRender(h));
	}, [h, continueRender]);
	const zoo = point !== undefined ? {...ZOO_NEUTRAL, pose: 'point' as const, poseAmount: point, lookX: 0.75} : ZOO_NEUTRAL;
	const badger: BadgerState = {...BADGER_NEUTRAL, head: head ?? 'front', judge: judge ?? 0, expression: bexpr ?? 'neutral', earsBack: earsBack ?? 0, lookY: head === 'threeQuarterLeftScreen' ? -0.45 : 0, lookX: head === 'threeQuarterLeftScreen' ? -0.25 : 0};
	return (
		<AbsoluteFill style={{backgroundColor: BRAND.background}}>
			<StageLayer format={format} shot={shotFor(format, shot)} zoo={zoo} badger={badger} push={1} onAir breathFrame={0} channelName={channelName ?? null} />
		</AbsoluteFill>
	);
};

export type StudioProbeProps = {
	format: Format;
	studio: StudioId;
	intent: ShotName;
	topic: TopicId;
	seg?: ShowSegment; // what the camera is asked for (default: the outro for wideL, else desk)
	from?: TopicId | null;
	local?: number;
	heroHidden?: boolean;
	deskSigns?: boolean;
	channelName?: string | null;
};

export const StudioProbe: React.FC<StudioProbeProps> = ({format, studio, intent, topic, seg, from = null, local = 0, heroHidden = false, deskSigns = false, channelName = null}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [h] = useState(() => delayRender('fonts'));
	useEffect(() => {
		loadLangFonts('en').then(() => continueRender(h));
	}, [h, continueRender]);
	const cam = STUDIO_SPECS[studio].camera(format, intent, {seg: seg ?? (intent === 'wideL' ? 'outroEndScreen' : 'desk'), topic, hasCard: false});
	return (
		<AbsoluteFill style={{backgroundColor: BRAND.background}}>
			<StudioStage
				layers={STUDIO_LAYERS[studio]}
				set={{cam, backdrop: {to: topic, from, local}, heroHidden, onAir: true, deskSigns, frame: 0, channelName, lang: 'en'}}
				zoo={!cam.full && cam.cast.includes('zoo') ? ZOO_NEUTRAL : null}
				badger={!cam.full && cam.cast.includes('badger') ? BADGER_NEUTRAL : null}
				push={1}
			/>
		</AbsoluteFill>
	);
};
