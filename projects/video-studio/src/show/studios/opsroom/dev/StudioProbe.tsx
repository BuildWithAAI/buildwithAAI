/**
 * StudioProbe (dev only): one frame of the operations desk through the engine's stage renderer (studio/StudioStage),
 * with neutral poses and no furniture, for looking at a camera, a backdrop or a wipe frame. Its own entry
 * (probeIndex.ts):
 *
 *   npx remotion still src/show/studios/opsroom/dev/probeIndex.ts OpsroomStudioProbe out.png \
 *     --props='{"format":"landscape","intent":"wide","topic":"hack"}'
 *   (vertical: OpsroomStudioProbeV; a wipe frame: add "from":"courts","local":6)
 */
import React, {useEffect, useState} from 'react';
import {Composition, useDelayRender} from 'remotion';
import {loadLangFonts} from '../../../../episode/i18n/fonts';
import {StudioStage} from '../../../studio/StudioStage';
import {BADGER_NEUTRAL, ZOO_NEUTRAL} from '../../../perf/state';
import type {Format} from '../../../types';
import type {ShotName} from '../../../layout/shots';
import type {TopicId} from '../../../studio/types';
import {opsroomSpec} from '../spec';
import {opsroomLayers} from '../layers';

export type StudioProbeProps = {format: Format; intent: ShotName; topic: TopicId; from?: TopicId | null; local?: number; heroHidden?: boolean; push?: number; channelName?: string | null; onAir?: boolean; deskSigns?: boolean};

export const StudioProbe: React.FC<StudioProbeProps> = ({format, intent, topic, from = null, local = 0, heroHidden = false, push = 1, channelName = null, onAir = true, deskSigns = true}) => {
	const cam = opsroomSpec.camera(format, intent, {seg: 'desk', topic, hasCard: false});
	// the neutral sign is measured: draw only once the fonts are in (as ShowView)
	const {delayRender, continueRender} = useDelayRender();
	const [handle] = useState(() => delayRender('fonts'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadLangFonts('en').then(() => setReady(true));
	}, []);
	useEffect(() => {
		if (ready) continueRender(handle);
	}, [ready, handle, continueRender]);
	if (!ready) return null;
	return (
		<StudioStage
			layers={opsroomLayers}
			set={{cam, backdrop: {to: topic, from, local}, heroHidden, onAir, deskSigns, frame: 0, channelName, lang: 'en'}}
			zoo={ZOO_NEUTRAL}
			badger={BADGER_NEUTRAL}
			push={push}
		/>
	);
};

const land: StudioProbeProps = {format: 'landscape', intent: 'wide', topic: 'hack'};
const vert: StudioProbeProps = {format: 'vertical', intent: 'two', topic: 'opsec'};

export const StudioProbeRoot: React.FC = () => (
	<>
		<Composition id="OpsroomStudioProbe" component={StudioProbe} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={land} />
		<Composition id="OpsroomStudioProbeV" component={StudioProbe} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={vert} />
	</>
);
