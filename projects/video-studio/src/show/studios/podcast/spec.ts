/**
 * The podcast set as a studio (pure; SPEC §6.1, §6.2, §7.3). Today's set, unchanged, behind the studio contract: used
 * only outside news mode and never chosen by an override (D4).
 *  - Cameras are today's shots (layout/shots.ts shotFor) field for field; the plan flags give today's plan: `point`
 *    only on zooL, graphic 'left' on zooR and badgerR, 'right' on zooL, null elsewhere (vertical included).
 *  - Boxes and the caption band are the layout objects themselves, BY REFERENCE, never copies: layout.test.ts mutates
 *    them in place, so a copy would make those tests check nothing (K9; tests/studio-podcast.test.ts guards it).
 *  - No furniture slots: podcast scenes keep HeaderRow (slots null).
 */
import type {Format} from '../../types.ts';
import {shotFor, shotNames, type Shot, type ShotName} from '../../layout/shots.ts';
import {CAPTION_BAND, SEGMENT_BOXES} from '../../layout/boxes.ts';
import {STAGE} from '../../layout/stage.ts';
import {checkShot} from '../../layout/checks.ts';
import type {CameraSpec, GraphicSide, StudioSpec} from '../../studio/types.ts';

const GRAPHIC: Partial<Record<ShotName, GraphicSide>> = {zooR: 'left', badgerR: 'left', zooL: 'right'};

/** A podcast shot as a camera. The shot may carry other dressing than shotFor's (SceneStage's vertical card drop). */
export const podcastCamera = (format: Format, shot: Shot): CameraSpec => ({
	studio: 'podcast',
	format,
	intent: shot.name,
	id: shot.name,
	S: shot.S,
	tx: shot.tx,
	ty: shot.ty,
	cast: shot.cast,
	badgerGround: STAGE[format].badger,
	push: shot.push,
	pushAnchor: shot.pushAnchor,
	graphic: format === 'vertical' ? null : (GRAPHIC[shot.name] ?? null),
	point: shot.name === 'zooL',
	full: shot.name === 'none',
	framesHero: false,
	dressing: shot.dressing,
	substitute: false,
});

export const podcastSpec: StudioSpec = {
	id: 'podcast',
	topics: ['neutral'],
	badgerGround: {landscape: STAGE.landscape.badger, vertical: STAGE.vertical.badger},
	furnitureTone: 'onLight',
	cameras: (format) => shotNames(format).map((s) => podcastCamera(format, shotFor(format, s))),
	// throws for a shot the format lacks, as shotFor does today (planShow never asks for one)
	camera: (format, intent) => podcastCamera(format, shotFor(format, intent)),
	boxes: (format, seg) => SEGMENT_BOXES[format][seg],
	slots: () => null,
	captionBand: (format) => CAPTION_BAND[format],
	problems: (format, cam) => checkShot(format, cam.intent),
};
