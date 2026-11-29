/**
 * The virtual set's layers (SPEC §6.1): the look's Studio.tsx cut at the rig lines, nothing redrawn.
 *  - Back: the story backdrop (the wall-size screen, re-framed per camera by walls.ts, with the §8.2 wipe), then
 *    Badger's seat when he is in shot (its grey back is the darker shape his white head needs, CV4a).
 *  - Front: the anchor desk, running past both frame edges; papers in front of Zoo in landscape only (a Short keeps
 *    the desk top free for the captions).
 *  - No chair behind Zoo: the backdrop's light zone stands behind his dark clothes (CV4b).
 *  - Full frame: the flat studio ground (T.sky), nothing else (D17).
 */
import React from 'react';
import {STAGE} from '../../layout/stage';
import {BadgerChair} from '../../set/props';
import type {CameraSpec, SetFrame, StudioLayers} from '../../studio/types';
import {T} from './tokens';
import {StoryBackdrop} from './backdrops';
import {AnchorDesk} from './set/AnchorDesk';
import {BAND_END_V, bandMarkBox, wallFor} from './spec';
import {DESK_GEOMETRY} from './cameras';
import {FRAME} from '../../layout/shots';
import {fontFor} from '../../../episode/i18n/fonts';
import {measureFor} from '../../../episode/text/measure';
import type {Lang} from '../../types';

const inner = (cam: CameraSpec) => `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;

const Back: React.FC<SetFrame> = ({cam, backdrop, heroHidden}) => {
	const wall = wallFor(cam);
	if (!wall) return null;
	return (
		<>
			<StoryBackdrop backdrop={backdrop} wall={wall} heroHidden={heroHidden} />
			{cam.cast.includes('badger') ? (
				<g transform={inner(cam)}>
					<BadgerChair st={STAGE[cam.format]} />
				</g>
			) : null}
		</>
	);
};

/** L5: "Zoodger News" right-aligned in its band box (screen px): a teal square, then the name in off-white. */
const BandMark: React.FC<{box: {x: number; y: number; w: number; h: number}; name: string; lang: Lang}> = ({box, name, lang}) => {
	// measured with the browser's own metrics (the show renders only after loadLangFonts(lang) has resolved)
	const font = fontFor(lang, 'heading', 900);
	// the landscape row is 56 tall (34 px text); a Short's is 30 (26 px text)
	const size = box.h >= 56 ? 34 : 26;
	const sq = box.h >= 56 ? 14 : 12;
	const gap = box.h >= 56 ? 12 : 10;
	const textW = Math.min(measureFor(font)(name, size), box.w - sq - gap);
	const right = box.x + box.w;
	const cy = box.y + box.h / 2;
	return (
		<g data-part="bandMark">
			<rect x={right - textW - gap - sq} y={cy - sq / 2} width={sq} height={sq} fill={T.teal} />
			<text x={right} y={cy} textAnchor="end" dominantBaseline="central" fontFamily={font.fontFamily} fontWeight={font.fontWeight} fontSize={size} fill={T.light}>
				{name}
			</text>
		</g>
	);
};

const Front: React.FC<SetFrame> = ({cam, deskSigns, channelName, lang}) => {
	const W = FRAME[cam.format].width;
	const hasBadger = cam.cast.includes('badger');
	// the desk runs past both frame edges in every shot
	const x0 = (-200 - cam.tx) / cam.S;
	const x1 = (W + 200 - cam.tx) / cam.S;
	// landscape: a desk sign (gives way to a lower third or a card); a Short: always up, above the caption lane (L5)
	const mark = (deskSigns || cam.format === 'vertical') && channelName ? bandMarkBox(cam) : null;
	return (
		<>
			<g transform={inner(cam)}>
				<AnchorDesk x0={x0} x1={x1} zoo={cam.cast.includes('zoo')} badgerX={hasBadger ? cam.badgerGround.x : null} papers={cam.format === 'landscape'} frontH={cam.format === 'vertical' ? shortFrontH(cam) : undefined} />
			</g>
			{mark && channelName ? <BandMark box={mark} name={channelName} lang={lang as Lang} /> : null}
		</>
	);
};

/** C2 repair 2: a Short's slate front ends at BAND_END_V (the caption lane's foot), the floor below it (stage units). */
const shortFrontH = (cam: CameraSpec): number => (BAND_END_V - (cam.ty + (STAGE.vertical.deskTop + DESK_GEOMETRY.surface + DESK_GEOMETRY.edge - 4) * cam.S)) / cam.S;

const FullFrame: StudioLayers['FullFrame'] = () => null;

export const virtualsetLayers: StudioLayers = {ground: T.sky, Back, Front, FullFrame};
