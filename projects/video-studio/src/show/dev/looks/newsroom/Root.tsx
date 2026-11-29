import React from 'react';
import {Composition} from 'remotion';
import {NewsroomFrame, NewsroomShort} from './Frames';

/** Compositions of the "network desk" look (style frames only). */
export const NewsroomRoot: React.FC = () => (
	<>
		<Composition id="NewsroomFrame" component={NewsroomFrame} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={{frame: 'two' as const, topic: 'neutral' as const, grey: false, stress: false}} />
		<Composition id="NewsroomShort" component={NewsroomShort} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={{topic: 'hack' as const, shot: 'short' as const, grey: false}} />
	</>
);
