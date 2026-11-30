/**
 * <SetLab/>: one design through one camera, with the production rigs (studio/Cast.tsx, the same component every news
 * studio uses) in the neutral seated pose, and the engine's real furniture: the lower third (furniture/LowerThird), the
 * tag row (furniture/TagRow, DEVELOPING tab), the channel-mark chip (furniture/ChannelBug), the ON AIR sign
 * (set/props OnAirSign) and a full-height card (graphics/parts Card). Every frame carries the DEV FIXTURE badge; all
 * copy is made up.
 */
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useDelayRender} from 'remotion';
import {loadLangFonts} from '../../../episode/i18n/fonts';
import {BADGER_NEUTRAL, ZOO_NEUTRAL} from '../../perf/state';
import {Cast} from '../../studio/Cast';
import type {CameraSpec, DevelopingText} from '../../studio/types';
import {OnAirSign} from '../../set/props';
import {LowerThird} from '../../furniture/LowerThird';
import {TagRow} from '../../furniture/TagRow';
import {DevelopingTab} from '../../furniture/DevelopingTab';
import {ChannelBug} from '../../furniture/ChannelBug';
import {Card, CardHeader, ReviewBadges} from '../../graphics/parts';
import {REVIEW_NEWS} from '../../layout/boxes';
import {DESIGNS} from './designs';
import {CLIP_FRAMES, DEFAULT_SLOTS, DEVELOPING_RIGHT_V, FPS, FRAME_SIZE, PUSH_TO, resolveCam} from './resolve';
import {StoryPicture} from './StoryPicture';
import type {LabFrame, SetLabProps} from './types';

/** Fixture copy: every name and outlet is made up. */
export const LAB_COPY = {
	tag: 'Hack',
	headline: 'Example exchange pauses withdrawals after a test breach',
	publishers: ['Example Wire'],
	sourceLabel: 'Source',
	developing: {label: 'DEVELOPING', asOf: 'as of Nov 29'} as DevelopingText,
	card: 'How it worked',
	channelName: 'Zoodger News',
	badge: 'DEV FIXTURE · not real news',
} as const;

const FontGate: React.FC<{children: React.ReactNode}> = ({children}) => {
	const {delayRender, continueRender} = useDelayRender();
	const [h] = useState(() => delayRender('setlab fonts'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		loadLangFonts('en').then(() => {
			setReady(true);
			continueRender(h);
		});
	}, [h, continueRender]);
	return ready ? <>{children}</> : null;
};

export const SetLab: React.FC<SetLabProps> = (props) => (
	<FontGate>
		<LabBody {...props} />
	</FontGate>
);

const LabBody: React.FC<SetLabProps> = ({design: key, camera, story = true, lowerThird = true, tags = true, channelMark = true, onAir = true, card, cast = true, furniture = true, badge = true, clip = false, pushTo = PUSH_TO}) => {
	const frame = useCurrentFrame();
	const d = DESIGNS[key];
	const def = d.cameras[camera];
	const cam = resolveCam(d, camera);
	const slots = DEFAULT_SLOTS[camera];
	const cardBox = camera === 'cardWide' ? (def.card ?? slots.card ?? null) : null;
	const cardOn = (card ?? camera === 'cardWide') && cardBox !== null;
	const ltSlot = def.lowerThird === undefined ? slots.lowerThird : def.lowerThird;
	const ltOn = furniture && lowerThird && ltSlot !== null && !cardOn;
	const tagSlot = def.tagRow ?? slots.tagRow;
	const markBox = def.channelMark;
	const push = clip ? interpolate(frame, [0, CLIP_FRAMES - 1], [1, pushTo], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin)}) : 1;
	const f: LabFrame = {
		cam,
		frame,
		fps: FPS,
		push,
		story: story && cam.storyBox ? <StoryPicture box={cam.storyBox} /> : null,
		cardUp: cardOn,
		lowerThirdUp: ltOn,
		channelName: LAB_COPY.channelName,
	};
	// the production Cast reads a CameraSpec: only tx, ty, S, cast and badgerGround matter to it
	const castCam = {tx: cam.tx, ty: cam.ty, S: cam.S, cast: cast ? cam.cast : [], badgerGround: cam.badgerSeat} as unknown as CameraSpec;
	const {width, height} = FRAME_SIZE[cam.format];
	const pa = cam.pushAnchor;
	const outer = `translate(${pa.x} ${pa.y}) scale(${push}) translate(${-pa.x} ${-pa.y})`;
	const inner = `translate(${cam.tx} ${cam.ty}) scale(${cam.S})`;
	const tone = d.furnitureTone;
	const vertical = cam.format === 'vertical';
	return (
		<AbsoluteFill style={{backgroundColor: d.tokens.ground}}>
			<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
				<g transform={outer}>
					<g transform={inner}>
						<d.Back {...f} />
						{onAir && def.onAir ? <OnAirSign x={def.onAir.x} y={def.onAir.y} h={def.onAir.h} on /> : null}
					</g>
					<Cast cam={castCam} zoo={ZOO_NEUTRAL} badger={BADGER_NEUTRAL} breathFrame={frame} />
					<g transform={inner}>
						<d.Front {...f} />
					</g>
				</g>
			</svg>
			{furniture ? (
				<>
					{cardOn && cardBox ? (
						<Card box={cardBox}>
							<CardHeader text={LAB_COPY.card} box={{x: 0, y: 0, w: cardBox.w - 8, h: 80}} lang="en" />
						</Card>
					) : null}
					{ltOn && ltSlot ? (
						<LowerThird
							slot={ltSlot}
							tag={tags ? LAB_COPY.tag : null}
							developing={tags && !vertical ? LAB_COPY.developing : null}
							headline={{text: LAB_COPY.headline, publishers: [...LAB_COPY.publishers]}}
							sourceLabel={LAB_COPY.sourceLabel}
							tone={tone}
							format={cam.format}
							lang="en"
							local={0}
							enterAt={null}
						/>
					) : null}
					{!ltOn && tags ? <TagRow slot={tagSlot} tag={LAB_COPY.tag} developing={vertical ? null : LAB_COPY.developing} tone={tone} format={cam.format} lang="en" /> : null}
					{vertical && tags ? <DevelopingTab dev={LAB_COPY.developing} right={DEVELOPING_RIGHT_V.right} y={DEVELOPING_RIGHT_V.y} maxW={DEVELOPING_RIGHT_V.maxW} lang="en" /> : null}
					{channelMark && markBox ? <ChannelBug box={markBox} name={LAB_COPY.channelName} lang="en" /> : null}
				</>
			) : null}
			{badge ? <ReviewBadges items={[LAB_COPY.badge]} right={REVIEW_NEWS[cam.format].right} bottom={REVIEW_NEWS[cam.format].bottom} frameWidth={width} row={REVIEW_NEWS[cam.format].row} /> : null}
		</AbsoluteFill>
	);
};
