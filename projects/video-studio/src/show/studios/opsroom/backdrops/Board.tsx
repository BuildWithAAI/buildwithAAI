/**
 * The story backdrop's ONE construction. Every topic is drawn on the same lit screen with the same parts in the same
 * places, so a story change reads as "the picture on the board changed", never as another studio:
 *
 *   frame      slate bezel, house outline
 *   sky        off-white (the lit screen: the brightest value in the room)
 *   ground     background grey below ONE horizon line, behind the anchors' chests (L* 92: light behind Zoo, CV4b)
 *   disc       a flat pale disc and one thin ring rising from the horizon behind the hero (the same in every topic)
 *   hero       the topic's one object in the hero slot, with a flat contact shadow
 *   echo       pale one-tone silhouettes of the topic on the horizon of the calm part, beside the chairs
 *
 * Only the hero, the echo (and the small monitors' icons) change with the story. The rest of the screen stays flat,
 * so the part behind the anchors is calm by construction (CV4c): the echo is the ground's tone on the sky (delta L* 5),
 * with no outline.
 *
 * A topic change inside the studio (SPEC §8.2) wipes the picture and its echoes left to right with a hard edge over
 * WIPE_FRAMES: the old topic right of the edge, the new one left of it, each in its own clip (no fade, no opacity). The
 * disc goes in and out with the picture; the sky, ground, horizon and bezel do not move. `heroHidden` (a card is up)
 * drops the picture and its disc in both topics; the echoes still wipe.
 *
 *   <Board/>       landscape: one frame, one screen
 *   <SplitBoard/>  vertical: one frame, the picture screen above the headline rail and the calm screen below it. The
 *                  rail is part of the frame (no joint, no second outline); the lower third sits on it.
 */
import React from 'react';
import {wipeProgress} from '../../../studio/wipe';
import type {BackdropState, TopicId} from '../../../studio/types';
import {C, RS} from '../tokens';
import {P, rr, StrokeScaleProvider, useUid, type Rect} from '../kit';
import {BEZEL, HERO, HERO_DISC, HERO_GROUND, type Slot} from '../studio';
import {Echo, Hero, type ChannelSign} from './heroes';

export type ScreenProps = {
	/** The lit area (stage units). */
	rect: Rect;
	horizon: number;
	/** Where the hero box goes (stage units, scale k); null = a calm screen with no picture. */
	slot: Slot | null;
	/** The topic on air, and the one it wipes from (§8.2). */
	backdrop: BackdropState;
	/** A card is up: no picture and no disc (the echoes stay). */
	heroHidden?: boolean;
	/** The neutral sign's channel name and language. */
	sign: ChannelSign;
	/** Stage x -> the stage x of the nearest whole screen px (the wipe's edge is rounded to whole px). */
	snap?: (x: number) => number;
	/** Centres (x) of the topic's pale echoes on the horizon. */
	echo?: number[];
	/** Replaces the hero (a story graphic drawn on the board). */
	children?: React.ReactNode;
	/** Draw the pale disc (off for a story graphic); the channel's sign never has one (it would hide it). */
	disc?: boolean;
};

/** One lit screen: sky, disc, echoes, ground, horizon line, then the hero or a story graphic. */
export const Screen: React.FC<ScreenProps> = ({rect: s, horizon, slot, backdrop, heroHidden = false, sign, snap = (x) => x, echo = [], children, disc = true}) => {
	const id = useUid('screen');
	const near = useUid('opswipe');
	const far = useUid('opswipe');
	const cx = slot ? slot.x + (HERO.w * slot.k) / 2 : 0;
	const {to, from} = backdrop;
	const p = from === null || from === to ? 1 : wipeProgress(backdrop.local);
	const edge = snap(s.x + s.w * p);
	// what one topic draws: under the ground (disc, echoes) or over it (the picture)
	const sky = (topic: TopicId) => (
		<>
			{slot && disc && !children && !heroHidden && topic !== 'neutral' ? (
				<>
					<circle cx={cx} cy={horizon} r={(HERO_DISC + 40) * slot.k} fill="none" stroke={C.bgShadow} strokeWidth={3} />
					<circle cx={cx} cy={horizon} r={HERO_DISC * slot.k} fill={C.bg} />
				</>
			) : null}
			{children ? null : echo.map((x) => <Echo key={x} topic={topic} x={x} horizon={horizon} />)}
		</>
	);
	const hero = (topic: TopicId) =>
		!children && slot && !heroHidden ? (
			<g transform={`translate(${slot.x} ${slot.y}) scale(${slot.k})`}>
				<StrokeScaleProvider value={1 / slot.k}>
					<Hero topic={topic} sign={sign} />
				</StrokeScaleProvider>
			</g>
		) : null;
	const layer = (draw: (t: TopicId) => React.ReactNode) =>
		p >= 1 || from === null ? (
			draw(to)
		) : (
			<>
				<g clipPath={`url(#${far})`}>{draw(from)}</g>
				<g clipPath={`url(#${near})`}>{draw(to)}</g>
			</>
		);
	return (
		<g data-part="screen" data-backdrop={to}>
			<clipPath id={id}>
				<path d={rr(s.x, s.y, s.w, s.h, RS.s)} />
			</clipPath>
			{p < 1 && from !== null ? (
				<defs>
					<clipPath id={near}>
						<rect x={s.x - 10} y={s.y - 10} width={edge - s.x + 10} height={s.h + 20} />
					</clipPath>
					<clipPath id={far}>
						<rect x={edge} y={s.y - 10} width={s.x + s.w + 10 - edge} height={s.h + 20} />
					</clipPath>
				</defs>
			) : null}
			<g clipPath={`url(#${id})`}>
				<rect x={s.x} y={s.y} width={s.w} height={s.h} fill={C.offWhite} />
				{layer(sky)}
				<rect x={s.x} y={horizon} width={s.w} height={s.y + s.h - horizon} fill={C.bg} />
				<rect x={s.x} y={horizon - 1.5} width={s.w} height={3} fill={C.bgShadow} />
				{children ? children : layer(hero)}
			</g>
		</g>
	);
};

const inset = (r: Rect): Rect => ({x: r.x + BEZEL, y: r.y + BEZEL, w: r.w - 2 * BEZEL, h: r.h - 2 * BEZEL});

export type BoardProps = Omit<ScreenProps, 'rect'> & {
	/** The frame's outer edge (stage units). */
	rect: Rect;
};

export const Board: React.FC<BoardProps> = ({rect, ...screen}) => (
	<g data-part="board">
		<P d={rr(rect.x, rect.y, rect.w, rect.h, RS.l)} fill={C.slate} />
		<Screen rect={inset(rect)} {...screen} />
	</g>
);

export type SplitBoardProps = {
	rect: Rect;
	rail: {y: number; h: number; below?: boolean};
	/** The picture screen (above the rail; under it when `below`). */
	pictureHorizon: number;
	slot: Slot;
	/** The calm screen (below the rail). */
	horizon: number;
	backdrop: BackdropState;
	heroHidden?: boolean;
	sign: ChannelSign;
	snap?: (x: number) => number;
	echo?: number[];
	disc?: boolean;
	children?: React.ReactNode;
};

export const SplitBoard: React.FC<SplitBoardProps> = ({rect, rail, pictureHorizon, slot, horizon, backdrop, heroHidden, sign, snap, echo, disc, children}) => {
	const s = inset(rect);
	// C2: a rail along the board's top: the picture is the one screen under it
	if (rail.below)
		return (
			<g data-part="board">
				<P d={rr(rect.x, rect.y, rect.w, rect.h, RS.l)} fill={C.slate} />
				<Screen rect={{x: s.x, y: rail.y + rail.h, w: s.w, h: s.y + s.h - rail.y - rail.h}} horizon={pictureHorizon} slot={slot} backdrop={backdrop} heroHidden={heroHidden} sign={sign} snap={snap} disc={disc}>
					{children}
				</Screen>
			</g>
		);
	return (
		<g data-part="board">
			<P d={rr(rect.x, rect.y, rect.w, rect.h, RS.l)} fill={C.slate} />
			<Screen rect={{x: s.x, y: s.y, w: s.w, h: rail.y - s.y}} horizon={pictureHorizon} slot={slot} backdrop={backdrop} heroHidden={heroHidden} sign={sign} snap={snap} disc={disc}>
				{children}
			</Screen>
			<Screen rect={{x: s.x, y: rail.y + rail.h, w: s.w, h: s.y + s.h - rail.y - rail.h}} horizon={horizon} slot={null} backdrop={backdrop} sign={sign} snap={snap} echo={echo} />
		</g>
	);
};

/** The ground line of a slot's hero in stage units (for anything that must stand on the same floor). */
export const slotGround = (slot: Slot, horizon: number): number => horizon + HERO_GROUND * slot.k;
