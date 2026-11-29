/**
 * The studio registry (pure; SPEC §5, §10 U7): every StudioId's spec. The plan, the scenes and the tests read studios
 * only through this map, so a studio joins the show once its unit lands, with no other engine change. The React layers
 * are in studio/layers.tsx (Node tests cannot load JSX).
 */
import type {StudioId, StudioSpec} from './types.ts';
import {podcastSpec} from '../studios/podcast/spec.ts';
import {newsroomSpec} from '../studios/newsroom/spec.ts';
import {virtualsetSpec} from '../studios/virtualset/spec.ts';
import {opsroomSpec} from '../studios/opsroom/spec.ts';

export const STUDIO_SPECS: Record<StudioId, StudioSpec> = {
	podcast: podcastSpec,
	newsroom: newsroomSpec,
	virtualset: virtualsetSpec,
	opsroom: opsroomSpec,
};

export const studioSpec = (id: StudioId): StudioSpec => STUDIO_SPECS[id];
