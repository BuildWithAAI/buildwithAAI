import React from 'react';
import {Composition} from 'remotion';
import {Probe, StudioProbe} from './Probe';
export const ProbeRoot: React.FC = () => (
	<>
		<Composition id="ShowProbe" component={Probe} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={{format: 'landscape' as const, shot: 'wide' as const}} />
		<Composition id="ShowProbeV" component={Probe} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={{format: 'vertical' as const, shot: 'two' as const}} />
		<Composition id="ShowStudioProbe" component={StudioProbe} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={{format: 'landscape' as const, studio: 'newsroom' as const, intent: 'wide' as const, topic: 'neutral' as const}} />
		<Composition id="ShowStudioProbeV" component={StudioProbe} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={{format: 'vertical' as const, studio: 'newsroom' as const, intent: 'two' as const, topic: 'neutral' as const}} />
	</>
);
