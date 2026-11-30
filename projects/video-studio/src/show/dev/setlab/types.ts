/**
 * SET LAB contract (dev tool, round D). A DESIGN is one newsroom drawn in code. The lab puts the production rigs,
 * the engine's real lower third, tag row and channel mark, and a sample story picture into it, through a fixed list of
 * cameras, so a designer sees the set with the real characters before anything moves into src/show/studios.
 *
 * Units, as in the production studios (src/show/studios/newsroom/studio.ts):
 *  - STAGE UNITS are the characters' world units. Zoo's ground point is the stage origin (0, 0); y grows downward;
 *    Zoo is 900 units tall. Badger's seat is his ground point, in stage units.
 *  - A camera maps the whole stage to the screen with ONE scale S: screen = (tx + x*S, ty + y*S). Zoo and Badger share
 *    that scale, so their relative size stays the approved size panel's. Outlines are 3.5 x S px, so S must stay in
 *    0.86-1.71 (3-6 px, ART_GUIDE SL5); the lab refuses a camera outside it.
 *  - SCREEN PX: 1920x1080 (landscape) or 1080x1920 (vertical). Furniture slots, the card and the channel mark are in
 *    screen px and are never pushed in.
 *
 * Draw order (one svg, one push-in group, as in studio/StudioStage.tsx):
 *   ground colour > Back > ON AIR sign (lab, at `onAir`) > the rigs > Front > [HTML] card, lower third, tag row,
 *   channel mark, DEV FIXTURE badge.
 * The story picture is NOT drawn by the lab on its own: Back receives it as `f.story` (a ready <g>, clipped to the
 * camera's storyBox) and places it where it belongs in its own layering (behind a screen bezel, for example).
 *
 * House rules still bind (docs/ART_GUIDE.md, docs/PROJECT_INSTRUCTIONS.md, owner 2026-11-29): flat opaque fills,
 * near-black outlines, hard edges; no gradients, patterns, blur, glow, filters, opacity tints, texture or 3D. Light is
 * flat hard-edged bands. Colour is allowed in the news studios now (owner, 2026-11-29). No real logos, flags, seals,
 * buildings or people; nothing that reads as a price chart, candles, a ticker or a rocket.
 */
import type React from 'react';
import type {Format} from '../../types.ts';
import type {FurnitureTone, LowerThirdSlot, TagRowSlot} from '../../studio/types.ts';

export type Point = {x: number; y: number};
export type Rect = {x: number; y: number; w: number; h: number};
export type CastMember = 'zoo' | 'badger';

/** The cameras every design must frame. */
export const LAB_CAMERAS = ['wide', 'zoo', 'badger', 'cardWide', 'vTwo', 'vZoo', 'vBadger'] as const;
export type LabCameraId = (typeof LAB_CAMERAS)[number];

/** What each camera is for: its format, who it is about, and a label for contact sheets. */
export const CAMERA_ROLE: Record<LabCameraId, {format: Format; cast: CastMember[]; label: string}> = {
	wide: {format: 'landscape', cast: ['zoo', 'badger'], label: 'landscape wide two-shot'},
	zoo: {format: 'landscape', cast: ['zoo'], label: 'landscape host single'},
	badger: {format: 'landscape', cast: ['badger'], label: 'landscape dog single'},
	cardWide: {format: 'landscape', cast: ['zoo', 'badger'], label: 'landscape two-shot + full-height card'},
	vTwo: {format: 'vertical', cast: ['zoo', 'badger'], label: 'vertical two-shot'},
	vZoo: {format: 'vertical', cast: ['zoo'], label: 'vertical host single'},
	vBadger: {format: 'vertical', cast: ['badger'], label: 'vertical dog single'},
};

/** One camera of a design. */
export type LabCameraDef = {
	/** Scale (stage -> screen). 0.86-1.71. */
	S: number;
	/** The camera puts stage point `look` at screen point `at`. */
	look: Point;
	at: Point;
	/**
	 * Who is drawn. Default: CAMERA_ROLE's cast. A single may add the other character when he is truly in frame (he
	 * sits right next to the host now), e.g. ['zoo', 'badger'] on the host single.
	 */
	cast?: CastMember[];
	/** Where the story picture sits on the set in this camera (stage units); null: not in shot. */
	storyBox: Rect | null;
	/** The ON AIR sign (stage units: centre x, top y, height); null: not in shot. Drawn by the lab when switched on. */
	onAir: {x: number; y: number; h: number} | null;
	/** The channel-mark chip (screen px, the engine's ChannelBug); null: the set carries the mark itself (say where in `notes`). */
	channelMark: Rect | null;
	/** Furniture slots (screen px). Default: the production newsroom's slots for the matching camera (see stub). */
	lowerThird?: LowerThirdSlot | null;
	tagRow?: TagRowSlot;
	/** cardWide only: the full-height card's box (screen px). */
	card?: Rect;
	/** Screen point the 4-second clip pushes in about. Default: `at`. */
	pushAnchor?: Point;
};

/** A camera as the lab resolved it (what Back and Front receive). */
export type LabCam = {
	id: LabCameraId;
	format: Format;
	S: number;
	tx: number;
	ty: number;
	cast: CastMember[];
	/** Badger's ground point in stage units (Zoo's is 0, 0). */
	badgerSeat: Point;
	pushAnchor: Point;
	storyBox: Rect | null;
};

/** What Back and Front receive at one frame. */
export type LabFrame = {
	cam: LabCam;
	/** Global frame (0 in a still; 0-119 in the 4-second clip) and fps, for slow motion (light sweeps, twinkle). */
	frame: number;
	fps: number;
	/** Push-in factor at this frame (1 = none). The whole group is already scaled by it; read it only for parallax. */
	push: number;
	/** The sample story picture, ready to place (already clipped to cam.storyBox), or null when off or not in shot. */
	story: React.ReactNode;
	/** A full-height card is up (dim or simplify what it covers, if the design wants). */
	cardUp: boolean;
	/** The lower third is up (desk signs that sit where it goes should give way). */
	lowerThirdUp: boolean;
	/** The channel's name, for a mark drawn in the set (desk front, wall); null: none. */
	channelName: string | null;
};

/** A design: one file in designs/, owned by one designer. */
export type SetDesign = {
	/** Short name for contact sheets, e.g. "a: skyline wall". */
	name: string;
	/** Colour tokens. `ground` fills the frame behind everything; add any roles the design needs. */
	tokens: {ground: string} & Record<string, string>;
	/** Furniture colours of the engine kit: onLight (slate plates) or onDark (off-white plates). */
	furnitureTone: FurnitureTone;
	/** Badger's seat per format: his ground point in stage units. His head must sit at a sensible height beside Zoo's. */
	seats: Record<Format, {badger: Point}>;
	cameras: Record<LabCameraId, LabCameraDef>;
	/** Everything behind the characters (place `f.story` in it). Drawn in stage units. */
	Back: React.FC<LabFrame>;
	/** The anchor desk and anything in front of the characters. Drawn in stage units. */
	Front: React.FC<LabFrame>;
	/** Free text for judges: where the channel mark lives, what moves in the clip, known weak spots. */
	notes?: string;
};

/** Lab composition props. */
export type SetLabProps = {
	/** a, b, c: round D's code designs; p (p1, p2, p3): round E's painted plate and its treatments. */
	design: 'a' | 'b' | 'c' | 'p' | 'p1' | 'p2' | 'p3';
	camera: LabCameraId;
	/** Switches (all default on except `card`, which defaults to on only for cardWide). */
	story?: boolean;
	lowerThird?: boolean;
	tags?: boolean;
	channelMark?: boolean;
	onAir?: boolean;
	card?: boolean;
	/** false: draw no characters (used by the measure step: what is behind them). */
	cast?: boolean;
	/** false: no HTML furniture at all (used by the measure step). */
	furniture?: boolean;
	/** false: hide the DEV FIXTURE badge (clean reference frames only; default true, so every lab frame keeps it). */
	badge?: boolean;
	/** true: a 4-second clip (120 frames) with a slow push-in from 1 to `pushTo`. */
	clip?: boolean;
	pushTo?: number;
	/** Filled by calculateMetadata (Root.tsx) for render.ts; never set it by hand. */
	info?: unknown;
};
