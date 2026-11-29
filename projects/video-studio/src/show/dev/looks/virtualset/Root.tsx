/**
 * Style-frame compositions of the "virtual set" look (dev only; not part of the show's entry point).
 *   VirtualSet           1920x1080   --props='{"still":"wide|two|anchor|story|graphic|badger","topic":"neutral|hack|courts|launch|opsec","captions":false}'
 *   VirtualSetShort      1080x1920   --props='{"still":"short","topic":"neutral|hack|courts|launch|opsec","captions":false}'
 *   VirtualSetHeroProbe  1500x760    --props='{"topic":"hack|courts|launch|opsec"}'  (measures a story object's extent, dev/HeroProbe.tsx)
 */
import React from 'react';
import {Composition} from 'remotion';
import {VirtualSetStill, type StillProps} from './stills';
import {HeroProbe, PROBE} from '../../../studios/virtualset/dev/HeroProbe';

const wide: StillProps = {still: 'wide'};
const short: StillProps = {still: 'short', topic: 'hack'};

export const VirtualSetRoot: React.FC = () => (
	<>
		<Composition id="VirtualSet" component={VirtualSetStill} durationInFrames={1} fps={30} width={1920} height={1080} defaultProps={wide} />
		<Composition id="VirtualSetShort" component={VirtualSetStill} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={short} />
		<Composition id="VirtualSetHeroProbe" component={HeroProbe} durationInFrames={1} fps={30} width={PROBE.w} height={PROBE.h} defaultProps={{topic: 'hack' as const}} />
	</>
);
