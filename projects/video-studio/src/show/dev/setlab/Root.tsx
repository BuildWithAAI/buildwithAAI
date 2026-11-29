import React from 'react';
import {Composition} from 'remotion';
import {SetLab} from './SetLab';
import {CAMERA_ROLE, type SetLabProps} from './types';
import {castBoxes, CLIP_FRAMES, designProblems, FPS, FRAME_SIZE, resolveCam, toScreen} from './resolve';
import {DESIGNS} from './designs';
import {LINE} from '../../../characters/palette';

const defaults: SetLabProps = {design: 'a', camera: 'wide', clip: false};

/** One composition: its size follows the camera's format, its length the clip switch (1 frame or 4 seconds). */
export const SetLabRoot: React.FC = () => (
	<Composition
		id="SetLab"
		component={SetLab}
		fps={FPS}
		width={1920}
		height={1080}
		durationInFrames={1}
		defaultProps={defaults}
		calculateMetadata={({props}) => {
			const size = FRAME_SIZE[CAMERA_ROLE[props.camera].format];
			// `info` is read back by render.ts (selectComposition): the design's problems and the measure boxes (screen px)
			const d = DESIGNS[props.design];
			const cam = resolveCam(d, props.camera);
			const info = {
				design: d.name,
				label: CAMERA_ROLE[props.camera].label,
				problems: designProblems(d),
				outlinePx: cam.S * LINE.width,
				cast: castBoxes(cam),
				storyBox: cam.storyBox ? toScreen(cam, cam.storyBox) : null,
			};
			return {width: size.width, height: size.height, durationInFrames: props.clip ? CLIP_FRAMES : 1, props: {...props, info}};
		}}
	/>
);
