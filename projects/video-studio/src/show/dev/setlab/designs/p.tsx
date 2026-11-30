/**
 * Design P: THE OWNER'S PAINTED STUDIO (round E). Owner of this file: the round E compositor.
 *
 * The owner picked studio concept 5 on 2026-11-29 ("I personally liked number 5"): a painted news studio with a curved
 * video wall showing an invented skyline at dusk, a lighting rig, a wide glossy anchor desk and two empty chairs. For
 * the NEWS STUDIO BACKDROP only, a painted raster picture is allowed; everything drawn here in code stays flat vector
 * (house rules). Every softening or grading of the picture is done offline on the image file
 * (src/show/dev/setlab/plate-tools, public/show/plates/README.md); nothing here filters, blurs or blends.
 *
 * Construction (stage units; Zoo's ground point is (0, 0), y down):
 *  - BACK: the plate (public/show/plates), placed so that one stage unit is K = 1.2 plate px and Zoo's ground point
 *    is plate px (1146, 1609). The plate's own chairs were painted out offline and the two painted chair backs were
 *    moved in, scaled 1.45x, to where the hosts sit (the painted chairs stand 878 plate px apart, which is 732 stage
 *    units: far more than "right next to me" allows; see the notes). Then the story picture in the two right panels of
 *    the video wall, the wall's tile seam drawn back over it, and (T2, T3) the hosts' flat shadows on their chairs.
 *  - FRONT: the same picture again, clipped to everything below the desk's far edge (traced from the painting), so the
 *    hosts sit behind the desk. The trace is the measured row of the desk's bright rim, fitted by a parabola.
 *  - Treatments: T1 the plate as it is; T2 a softened, darker back (second PNG) plus flat contact shadows (on the
 *    chairs, and a thin band on the desk top at the far edge); T3 T2's back and chair shadows, with the hosts' and
 *    chairs' soft reflection baked offline into the desk top of the front PNG instead of the flat band.
 */
import React, {useState} from 'react';
import {staticFile, useDelayRender} from 'remotion';
import {BRAND} from '../../../../characters/palette';
import {useUid} from '../../../set/shapes';
import type {LabCameraDef, LabFrame, Rect, SetDesign} from '../types';

/** Plate geometry (plate px). */
export const PLATE = {w: 2688, h: 1520, K: 1.2, x0: 1146, y0: 1609} as const;
/** The desk's bright rim row by plate x (measured on the master, residual under 2 px over x 300-2400). */
const RIM = (px: number) => 1.96448183e-5 * px * px - 5.31408177e-2 * px + 991.168234;
/** The clip starts this many plate px above the rim, so the painted outline over the rim stays on top of the hosts. */
const RIM_LIFT = 2.5;

const toStage = (r: Rect): Rect => ({x: (r.x - PLATE.x0) / PLATE.K, y: (r.y - PLATE.y0) / PLATE.K, w: r.w / PLATE.K, h: r.h / PLATE.K});
const stageX = (px: number) => (px - PLATE.x0) / PLATE.K;
const stageY = (py: number) => (py - PLATE.y0) / PLATE.K;

type Treatment = 't1' | 't2' | 't3';
const FILES: Record<Treatment, {back: string; front: string}> = {
	t1: {back: 'newsroom-dusk-t1.png', front: 'newsroom-dusk-t1.png'},
	t2: {back: 'newsroom-dusk-t2-back.png', front: 'newsroom-dusk-t1.png'},
	t3: {back: 'newsroom-dusk-t2-back.png', front: 'newsroom-dusk-t3-front.png'},
};

/** Colours of the few flat shapes drawn over the plate (sampled from the painting, then one step darker). */
const T = {
	ground: '#0E1640', // the studio's darkest navy: frame ground, never seen when the plate covers the frame
	chairShade: '#4E5876', // the pale chair (T2 back: about #64718F), one step down: the hosts' shadow on their chairs
	deskShade: '#2A3A86', // the glossy desk top's blue, one step down: the hosts' contact band on the desk
	ink: BRAND.nearBlack,
} as const;

/**
 * The plate as an SVG image in stage units. Remotion waits for it (delayRender until the image has loaded), as its
 * <Img> does for an HTML image.
 */
const PlateImage: React.FC<{file: string; clipPath?: string}> = ({file, clipPath}) => {
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [handle] = useState(() => delayRender(`plate ${file}`));
	return (
		<image
			href={staticFile(`show/plates/${file}`)}
			x={-PLATE.x0 / PLATE.K}
			y={-PLATE.y0 / PLATE.K}
			width={PLATE.w / PLATE.K}
			height={PLATE.h / PLATE.K}
			preserveAspectRatio="none"
			clipPath={clipPath}
			onLoad={() => continueRender(handle)}
			onError={() => cancelRender(new Error(`plate ${file} did not load`))}
		/>
	);
};

/** The clip of the FRONT: from the desk's far edge (traced) down to the bottom of the plate, across its whole width. */
const deskClip = (): string => {
	const pts: string[] = [];
	for (let px = 0; px <= PLATE.w; px += 32) pts.push(`${stageX(px).toFixed(2)} ${stageY(RIM(px) - RIM_LIFT).toFixed(2)}`);
	return `M ${pts.join(' L ')} L ${stageX(PLATE.w)} ${stageY(PLATE.h + 40)} L ${stageX(0)} ${stageY(PLATE.h + 40)} Z`;
};

/** The video wall's tile seams (plate x) that a story picture may cross; drawn back over the picture. */
const WALL_SEAMS = [1723, 2005];

/** The story picture on the video wall: no bezel of its own (a wall shows its picture edge to edge), a thin ink edge, the tile seams over it. */
const WallStory: React.FC<{box: Rect; story: React.ReactNode}> = ({box, story}) => (
	<g data-part="wallStory">
		{story}
		{WALL_SEAMS.map(stageX)
			.filter((x) => x > box.x + 2 && x < box.x + box.w - 2)
			.map((x) => (
				<rect key={x} x={x - 1.4} y={box.y} width={2.8} height={box.h} fill={T.ink} />
			))}
		<rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke={T.ink} strokeWidth={2.5} />
	</g>
);

/**
 * The hosts' flat shadows on their chairs (T2, T3): the key light comes from screen left above (ART_GUIDE LS1), so each
 * host's shape falls a little to the right on the chair behind him. Drawn behind the rigs, so only the sliver beside
 * each host shows. The shapes follow the neutral seated silhouettes (measured from a cast-only lab frame), clipped to
 * the chair backs.
 */
/**
 * The neutral seated silhouettes above the desk (stage units), measured from a cast-only lab frame (zoo camera,
 * S 1.4): Zoo's around his ground point (0, 0), Badger's around his seat. Used only for the shadows below.
 */
const ZOO_SIL = '0,-901 -18,-894 -51,-887 -53,-880 -53,-873 -74,-866 -73,-859 -72,-851 -85,-844 -81,-837 -72,-830 -69,-823 -68,-816 -60,-809 -57,-801 -57,-794 -55,-787 -48,-780 -38,-773 -36,-766 -33,-759 -32,-751 -30,-744 -33,-737 -45,-730 -55,-723 -63,-716 -73,-709 -88,-701 -104,-694 -113,-687 -115,-680 -118,-673 -119,-666 -120,-659 -121,-651 -123,-644 -124,-637 -125,-630 -126,-623 -125,-616 -128,-609 -129,-601 -130,-594 -129,-587 -128,-580 -133,-573 -133,-566 -135,-559 -135,-551 135,-548 135,-555 134,-562 132,-569 132,-576 131,-584 130,-591 129,-598 128,-605 127,-612 126,-619 125,-626 124,-634 122,-641 121,-648 120,-655 119,-662 117,-669 116,-676 114,-684 109,-691 96,-698 80,-705 67,-712 60,-719 50,-726 38,-734 29,-741 30,-748 32,-755 34,-762 37,-769 38,-776 52,-784 55,-791 56,-798 56,-805 57,-812 58,-819 58,-826 62,-834 70,-841 65,-848 64,-855 62,-862 58,-869 43,-876 39,-884 30,-891 22,-898';
const BADGER_SIL = '-45,-439 -58,-432 -69,-425 -80,-418 -87,-411 -86,-404 -82,-396 -74,-389 -48,-382 -48,-375 -45,-368 -42,-361 -39,-354 -39,-346 -39,-339 -39,-332 -40,-325 -41,-318 -44,-311 -47,-304 -50,-296 -52,-289 -56,-282 -60,-275 -62,-268 -63,-261 -65,-254 -65,-246 -63,-239 -66,-232 -65,-225 -65,-218 -64,-211 -63,-204 -2,-196 63,-200 65,-207 65,-214 67,-221 68,-229 68,-236 67,-243 65,-250 64,-257 60,-264 60,-271 57,-279 54,-286 50,-293 48,-300 45,-307 42,-314 40,-321 39,-329 38,-336 38,-343 38,-350 39,-357 42,-364 44,-371 45,-379 45,-386 50,-393 80,-400 81,-407 80,-414 74,-421 65,-429 54,-436';
const poly = (pts: string, dx: number, dy: number) =>
	`M ${pts
		.split(' ')
		.map((p) => {
			const [x, y] = p.split(',').map(Number);
			return `${x + dx} ${y + dy}`;
		})
		.join(' L ')} Z`;

const ChairShadows: React.FC<{badger: {x: number; y: number}; cast: string[]}> = ({badger, cast}) => {
	const id = useUid('pchairs');
	// the two chair backs as baked into the plate (plate px: host 944-1347, dog 1329-1755, top 680, to the desk)
	const chairs = [
		{x: stageX(948), y: stageY(684), w: (1343 - 948) / PLATE.K, h: (960 - 684) / PLATE.K},
		{x: stageX(1333), y: stageY(684), w: (1751 - 1333) / PLATE.K, h: (960 - 684) / PLATE.K},
	];
	const dx = 14;
	const dy = 10;
	return (
		<g data-part="chairShadows">
			<clipPath id={id}>
				{chairs.map((c, i) => (
					<rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} />
				))}
			</clipPath>
			<g clipPath={`url(#${id})`}>
				{cast.includes('zoo') ? <path d={poly(ZOO_SIL, dx, dy)} fill={T.chairShade} /> : null}
				{cast.includes('badger') ? <path d={poly(BADGER_SIL, badger.x + dx, badger.y + dy)} fill={T.chairShade} /> : null}
			</g>
		</g>
	);
};

/**
 * T2: the hosts' thin flat contact band on the desk top just in front of the far edge. One flat opaque fill each,
 * following the rim's curve. (A taller flat band for their reflection was tried and read as a pasted sticker; T3
 * bakes a soft reflection into its front PNG instead.)
 */
const DeskBands: React.FC<{badger: {x: number}; cast: string[]}> = ({badger, cast}) => {
	const depth = 9;
	const fill = T.deskShade;
	const band = (x0: number, x1: number) => {
		const top: string[] = [];
		const bottom: string[] = [];
		for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 12) {
			const y = stageY(RIM(PLATE.x0 + x * PLATE.K) + 2.5);
			top.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
			bottom.unshift(`${x.toFixed(1)} ${(y + depth).toFixed(1)}`);
		}
		return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
	};
	return (
		<g data-part="deskBands">
			{cast.includes('zoo') ? <path d={band(-136, 140)} fill={fill} /> : null}
			{cast.includes('badger') ? <path d={band(badger.x - 66, badger.x + 72)} fill={fill} /> : null}
		</g>
	);
};

// ------------------------------------------------------------------------------------------------- cameras

/**
 * A camera given as a crop of the plate: scale S (stage -> screen) and the plate px (L, T) at the frame's top-left
 * corner. Magnification of the master = S / K screen px per plate px.
 */
const crop = (S: number, L: number, Tp: number, rest: Omit<LabCameraDef, 'S' | 'look' | 'at'>): LabCameraDef => ({
	S,
	look: {x: 0, y: 0},
	at: {x: ((PLATE.x0 - L) * S) / PLATE.K, y: ((PLATE.y0 - Tp) * S) / PLATE.K},
	...rest,
});

const BADGER = {x: 330, y: -350};
/** Landscape story picture: the two right panels of the video wall (plate px), the tile seam at 2005 drawn over it. */
const STORY_L = toStage({x: 1735, y: 405, w: 487, h: 340});
/** Vertical story picture: the wall above the dog's head (plate px). */
const STORY_V = toStage({x: 1380, y: 395, w: 360, h: 225});
/** vBadger: the right panels, beside the dog. */
const STORY_VB = toStage({x: 1745, y: 405, w: 330, h: 300});
/** The ON AIR sign hangs in the dark band between the centre lamps and the wall's top strip (plate x 1344, y 234). */
const ON_AIR = {x: stageX(1344), y: stageY(234), h: 60};
const MARK_L = {x: 1524, y: 980, w: 300, h: 44};
const MARK_V = {x: 54, y: 140, w: 300, h: 44};
/** Screen point of the pair's eyes in a camera (the push-in anchor). */
const eyes = (c: LabCameraDef, x: number) => ({x: c.at.x + x * c.S, y: c.at.y - 790 * c.S});

const withPush = (c: LabCameraDef, x: number): LabCameraDef => ({...c, pushAnchor: eyes(c, x)});

export const PLATE_CAMERAS = {
	// the whole plate (2679 x 1507 plate px), magnification 0.717
	wide: withPush(crop(0.86, 4.5, 6.5, {storyBox: STORY_L, onAir: ON_AIR, channelMark: MARK_L}), 165),
	// 1646 x 926 plate px from (632, 385), magnification 1.167
	zoo: withPush(crop(1.4, 632, 385, {cast: ['zoo', 'badger'], storyBox: STORY_L, onAir: null, channelMark: MARK_L}), 0),
	// 1355 x 762 plate px from (1238, 395), magnification 1.417
	badger: withPush(crop(1.7, 1238, 395, {cast: ['zoo', 'badger'], storyBox: STORY_L, onAir: null, channelMark: MARK_L}), 330),
	// 1814 x 1020 plate px from (862, 294), magnification 1.058
	cardWide: withPush(crop(1.27, 862, 294, {storyBox: null, onAir: null, channelMark: {x: 96, y: 980, w: 300, h: 44}}), 165),
	// 853 x 1516 plate px from (918, 2), magnification 1.267
	vTwo: withPush(crop(1.52, 918, 2, {storyBox: STORY_V, onAir: ON_AIR, channelMark: MARK_V}), 165),
	// 836 x 1486 plate px from (920, 17), magnification 1.292
	vZoo: withPush(crop(1.55, 920, 17, {cast: ['zoo', 'badger'], storyBox: STORY_V, onAir: null, channelMark: MARK_V}), 0),
	// 758 x 1347 plate px from (1352, 50), magnification 1.425
	vBadger: withPush(crop(1.71, 1352, 50, {cast: ['badger'], storyBox: STORY_VB, onAir: null, channelMark: MARK_V}), 330),
} satisfies SetDesign['cameras'];

// -------------------------------------------------------------------------------------------------- design

const makeDesign = (t: Treatment, name: string): SetDesign => {
	const files = FILES[t];
	const Back: React.FC<LabFrame> = (f) => (
		<g data-part="plateBack">
			<PlateImage file={files.back} />
			{f.cam.storyBox && f.story ? <WallStory box={f.cam.storyBox} story={f.story} /> : null}
			{t === 't1' ? null : <ChairShadows badger={f.cam.badgerSeat} cast={f.cam.cast} />}
		</g>
	);
	const Front: React.FC<LabFrame> = (f) => {
		const id = useUid('pdesk');
		return (
			<g data-part="plateFront">
				<clipPath id={id}>
					<path d={deskClip()} />
				</clipPath>
				<PlateImage file={files.front} clipPath={`url(#${id})`} />
				{t === 't2' ? <DeskBands badger={f.cam.badgerSeat} cast={f.cam.cast} /> : null}
			</g>
		);
	};
	return {
		name,
		tokens: T,
		furnitureTone: 'onDark',
		seats: {landscape: {badger: BADGER}, vertical: {badger: BADGER}},
		cameras: PLATE_CAMERAS,
		Back,
		Front,
		notes:
			'The owner\'s painted studio (concept 5). The painted chairs were 732 stage units apart at the scale where the hosts fit the room, so they were painted out and moved together offline. Channel mark: the lab chip. ON AIR: the lab sign in the dark band under the lamps. Story: the two right panels of the video wall. The push-in scales the whole picture (one plate: no parallax).',
	};
};

export const designP1 = makeDesign('t1', 'p1: painted studio, plate as it is');
export const designP2 = makeDesign('t2', 'p2: painted studio, soft dark back + contact shadows');
export const designP3 = makeDesign('t3', 'p3: painted studio, soft dark back + baked desk reflection');
/** The lab's design p: the treatment chosen in round E. */
export const design = designP3;
