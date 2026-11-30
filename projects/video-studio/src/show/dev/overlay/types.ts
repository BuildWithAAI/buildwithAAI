import type {ShowProps} from '../../load';

/** One background clip: a file under the render's public folder, the show second it starts at, and its length. */
export type OverlayBackground = {
	/** public/-relative path (render.ts copies each clip to overlay/bg-<n>.<ext> in a temporary public folder). */
	src: string;
	/** The show time (seconds, from the start of the episode) at which this clip's first frame plays. */
	atSec: number;
	/** The clip's length in seconds (ffprobe); a clip shorter than its window holds its last frame. */
	durationSec: number;
};

/** ShowEpisode's props plus the range and the backgrounds. `captions` keeps the episode default (off) unless set. */
export type OverlayProps = ShowProps & {
	fromSec: number;
	toSec: number;
	backgrounds: OverlayBackground[];
};
