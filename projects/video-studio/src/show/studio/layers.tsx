/**
 * The studios' React layers (SPEC §6.1), keyed like the pure registry (studio/registry.ts). Together they make the
 * contract's Studio = {spec, layers}.
 */
import type {StudioId, StudioLayers} from './types';
import {podcastLayers} from '../studios/podcast/layers';
import {newsroomLayers} from '../studios/newsroom/layers';
import {virtualsetLayers} from '../studios/virtualset/layers';
import {opsroomLayers} from '../studios/opsroom/layers';

export const STUDIO_LAYERS: Record<StudioId, StudioLayers> = {
	podcast: podcastLayers,
	newsroom: newsroomLayers,
	virtualset: virtualsetLayers,
	opsroom: opsroomLayers,
};
