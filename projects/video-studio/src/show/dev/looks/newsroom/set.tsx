/**
 * Set pieces of "The network desk", in stage units, in the character style: flat fills, one flat shadow tone per
 * colour on the side away from the key light (upper left, LS1), the near-black outline last. Colours: tokens only.
 * Corner radii: 8 or 16 stage units, or fully round (SL12); the two chairs are the show's own props and keep the
 * show's radii.
 *   <StoryWall/>  the framed video wall: the story picture, then the slate mullions and frame over it
 *   <NewsDesk/>   the wide anchor desk: slate top, silver front with panel joints; in the opening two-shot its front
 *                 carries the channel-name plaque and the two name supers
 *   <LightRail/>  the studio lights above the wall (two-shot)
 */
import React from 'react';
import {FONTS} from '../../../../brand/fonts';
import {Outlined, rr, useUid} from '../../../set/shapes';
import type {Format} from '../../../types';
import {Backdrop} from './backdrops/Backdrop';
import {RAD, WallWordmark, type Topic} from './backdrops/kit';
import {DESK_SLAB, DESK_TOP, MULLION, type Cell, type StudioSpec} from './studio';
import {N, W} from './tokens';

export type StoryWallProps = {
	format: Format;
	spec: StudioSpec;
	topic: Topic;
	hero: Cell;
	showHero?: boolean;
	wallName?: boolean;
};

export const StoryWall: React.FC<StoryWallProps> = ({format, spec, topic, hero, showHero, wallName}) => {
	const id = useUid('wall');
	const {wall, frame} = spec;
	const outer = rr(wall.x - frame, wall.y - frame, wall.w + 2 * frame, wall.h + 2 * frame, RAD.l);
	return (
		<g data-part="storyWall">
			<Outlined id={id} d={outer} fill={N.slate} />
			<Backdrop topic={topic} format={format} spec={spec} hero={hero} showHero={showHero} wallName={wallName} />
			{spec.mullions.map((m) => (
				<rect key={m} x={m - MULLION} y={wall.y - 1} width={2 * MULLION} height={wall.h + 2} fill={N.slate} />
			))}
		</g>
	);
};

/** A name super on the desk front: slate plate, off-white name (the hosts' names are never translated or upper-cased). */
const NameSuper: React.FC<{cx: number; y: number; h: number; name: string}> = ({cx, y, h, name}) => {
	const id = useUid('name');
	const w = h * (1.5 + name.length * 0.42);
	return (
		<g data-part="nameSuper">
			<Outlined id={id} d={rr(cx - w / 2, y, w, h, RAD.m)} fill={N.slate} />
			<text x={cx} y={y + h / 2 + 1} textAnchor="middle" dominantBaseline="central" fontFamily={FONTS.heading} fontWeight={900} fontSize={h * 0.56} letterSpacing={h * 0.02} fill={N.offWhite}>
				{name}
			</text>
		</g>
	);
};

/** `signs`: the plaque and the name supers (the opening two-shot; off whenever a lower third is up). */
export const NewsDesk: React.FC<{spec: StudioSpec; signs: boolean}> = ({spec, signs}) => {
	const id = useUid('desk');
	const {x0, x1, joints} = spec.desk;
	const top = DESK_TOP;
	const faceTop = top + DESK_SLAB - 4;
	const bottom = 420;
	const plinth = -70;
	const face = `M ${x0 + 30} ${faceTop} H ${x1 - 30} V ${bottom} H ${x0 + 30} Z`;
	// the slab's cast shadow on the front: one flat band of the silver's shadow tone
	const cast = `M ${x0} ${faceTop} H ${x1} V ${faceTop + 18} H ${x0} Z`;
	const slab = rr(x0, top, x1 - x0, DESK_SLAB, DESK_SLAB / 2);
	const s = spec.signs;
	return (
		<g data-part="desk">
			<Outlined id={`${id}f`} d={face} fill={N.silver} shadow={{d: cast, fill: N.silverShade}} />
			{joints.map((x) => (
				<path key={x} d={`M ${x} ${faceTop + 26} V ${plinth}`} stroke={N.silverShade} strokeWidth={W.wall} />
			))}
			{/* the plinth: one flat band of the shadow tone at the foot (only the Short sees it), its top line drawn last */}
			<rect x={x0 + 30} y={plinth} width={x1 - x0 - 60} height={bottom - plinth} fill={N.silverShade} />
			<path d={`M ${x0 + 30} ${plinth} H ${x1 - 30}`} stroke={N.ink} strokeWidth={W.outline} />
			<Outlined id={`${id}t`} d={slab} fill={N.slate} />
			{signs && s ? (
				<g data-part="deskSigns">
					<NameSuper cx={s.names.zoo} y={s.y + (s.plaque.h - s.names.h) / 2} h={s.names.h} name="Zoo" />
					<g data-part="plaque">
						<Outlined id={`${id}p`} d={rr(s.plaque.x - s.plaque.h * 3.3, s.y, s.plaque.h * 6.6, s.plaque.h, RAD.m)} fill={N.slate} />
						<WallWordmark cx={s.plaque.x} y={s.y + s.plaque.h / 2} size={s.plaque.h * 0.56} color={N.offWhite} />
					</g>
					<NameSuper cx={s.names.badger} y={s.y + (s.plaque.h - s.names.h) / 2} h={s.names.h} name="Badger" />
				</g>
			) : null}
		</g>
	);
};

/**
 * The lighting rail above the wall: a slate bar with flat lamp heads (two-shot dressing). The bar runs up past the
 * top of the frame, so no strip of wall shows above it.
 */
export const LightRail: React.FC<{y: number; xs: number[]}> = ({y, xs}) => {
	const id = useUid('rail');
	return (
		<g data-part="lightRail">
			{xs.map((x) => (
				<g key={x}>
					<path d={`M ${x} ${y} V ${y + 24}`} stroke={N.ink} strokeWidth={W.outline + 4} strokeLinecap="round" />
					<Outlined id={`${id}${x}`} d={`M ${x - 17} ${y + 22} H ${x + 17} L ${x + 27} ${y + 60} H ${x - 27} Z`} fill={N.slate} shadow={{d: `M ${x - 40} ${y + 50} H ${x + 40} V ${y + 70} H ${x - 40} Z`, fill: N.offWhite}} />
				</g>
			))}
			<Outlined id={`${id}r`} d={`M -3000 ${y - 200} H 4200 V ${y + 6} H -3000 Z`} fill={N.slate} />
		</g>
	);
};
