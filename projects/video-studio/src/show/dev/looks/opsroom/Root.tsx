/**
 * Style-frame compositions of the "security operations desk" look (dev only; not part of the show's entry point).
 *   OpsRoom       1920x1080   --props='{"still":"wide|anchor|story|graphic|badger|two|stress","topic":"hack|courts|launch|opsec"}'
 *   OpsRoomShort  1080x1920   --props='{"still":"short|shortBoard","topic":"hack|courts|launch|opsec","captions":true}'
 * Any still also takes "front":"steel" (the darker console front, the alternative to the look's light one).
 */
import React from 'react';
import {Composition} from 'remotion';
import {OpsStill, type StillProps} from './Frames';

const wide: StillProps = {still: 'wide'};
const short: StillProps = {still: 'short', topic: 'hack'};

export const OpsRoot: React.FC = () => (
	<>
		<Composition id="OpsRoom" component={OpsStill} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={wide} />
		<Composition id="OpsRoomShort" component={OpsStill} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={short} />
	</>
);
