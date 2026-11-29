/**
 * StudioProbe (dev only): one frame of the virtual set through the engine's stage renderer (studio/StudioStage), with
 * neutral poses and no furniture, for looking at a camera, a backdrop or a wipe frame. Its own entry (probeIndex.ts):
 *
 *   npx remotion still src/show/studios/virtualset/dev/probeIndex.ts VirtualSetStudioProbe out.png \
 *     --props='{"format":"landscape","intent":"wideL","topic":"neutral"}'
 *   (vertical: VirtualSetStudioProbeV; a wipe frame: add "from":"launch","local":6)
 */
import React from 'react';
import {Composition} from 'remotion';
import {StudioStage} from '../../../studio/StudioStage';
import {BADGER_NEUTRAL, ZOO_NEUTRAL} from '../../../perf/state';
import type {Format} from '../../../types';
import type {ShotName} from '../../../layout/shots';
import type {TopicId} from '../../../studio/types';
import {virtualsetSpec} from '../spec';
import {virtualsetLayers} from '../layers';

export type StudioProbeProps = {format: Format; intent: ShotName; topic: TopicId; from?: TopicId | null; local?: number; heroHidden?: boolean; push?: number};

export const StudioProbe: React.FC<StudioProbeProps> = ({format, intent, topic, from = null, local = 0, heroHidden = false, push = 1}) => {
	const cam = virtualsetSpec.camera(format, intent, {seg: 'desk', topic, hasCard: false});
	return (
		<StudioStage
			layers={virtualsetLayers}
			set={{cam, backdrop: {to: topic, from, local}, heroHidden, onAir: false, deskSigns: false, frame: 0, channelName: null, lang: 'en'}}
			zoo={ZOO_NEUTRAL}
			badger={BADGER_NEUTRAL}
			push={push}
		/>
	);
};

const land: StudioProbeProps = {format: 'landscape', intent: 'wideL', topic: 'neutral'};
const vert: StudioProbeProps = {format: 'vertical', intent: 'two', topic: 'opsec'};

export const StudioProbeRoot: React.FC = () => (
	<>
		<Composition id="VirtualSetStudioProbe" component={StudioProbe} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={land} />
		<Composition id="VirtualSetStudioProbeV" component={StudioProbe} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={vert} />
	</>
);
