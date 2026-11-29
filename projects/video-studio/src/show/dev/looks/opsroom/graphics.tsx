/**
 * The graphics package of the operations desk (screen-space HTML, px on the output canvas).
 *
 * Its language: every graphic is a READOUT PLATE of the console. Flat plates with the house 4 px outline and the
 * 4 / 8 px corners; tabs sit on the plate they label; a small lamp marks what is live. Slate plates carry labels,
 * off-white plates carry facts.
 *
 *   LowerThird   topic tab + DEVELOPING tab ("as of" time) on a headline plate with an icon bay, and the source strip
 *                under it. The channel's rules are part of the shape: a fact plate never appears without its source.
 *                The headline is FITTED (the show's fitter, src/show/graphics/text): one line, else two, else smaller,
 *                always inside the width it is given. Nothing is clipped.
 *   TagRow       the compact story tag (topic + DEVELOPING) for shots where the board or the dog is the subject.
 *   StatusStrip  replaces the ticker: the channel, where we are in the running order, and the next headline with its
 *                source. No prices, nothing that is not this broadcast's own sourced headline. If the row is too
 *                narrow the HEADLINE is shortened with an ellipsis; the source is never cut.
 *   DateStrap    the open's date line.         Masthead  the channel name over the date (the Short).
 *   FixtureBadge the review badge on every dev still.
 *
 * No opacity, glow, blur or gradient (ART_GUIDE P1). Names keep their case: "Zoo" is never upper-cased.
 */
import React from 'react';
import {fontFor} from '../../../../episode/i18n/fonts';
import {measureFor} from '../../../../episode/text/measure';
import {t, useFit} from '../../../graphics/text';
import {C, OUTLINE, R} from '../../../studios/opsroom/tokens';
import {F} from '../../../studios/opsroom/fonts';
import {OpsIcon} from '../../../studios/opsroom/icons';
import {AS_OF, CHANNEL, DEV_BADGE, RUNDOWN, STORIES, type Story} from './fixtures';

const border = `${OUTLINE}px solid ${C.ink}`;

/** The lamp: a small round light with the house outline. Teal = live (decoration-size accent, CV5). */
export const Lamp: React.FC<{d: number; color?: string}> = ({d, color = C.teal}) => (
	<div style={{width: d, height: d, borderRadius: d / 2, backgroundColor: color, border: `${Math.max(2, Math.round(d * 0.14))}px solid ${C.ink}`, boxSizing: 'border-box', flex: 'none'}} />
);

/**
 * The channel lockup: lamp + the channel's name (CHANNEL_IDENTITY) in the branding kit's one wordmark style
 * (src/branding/marks/Lockups.tsx ShowChannelName: Montserrat 800, 0.08em tracking, never upper-cased).
 */
export const Lockup: React.FC<{size: number; color?: string}> = ({size, color = C.offWhite}) => (
	<div style={{display: 'flex', alignItems: 'center', gap: size * 0.38, flex: 'none'}}>
		<Lamp d={Math.round(size * 0.62)} />
		<div style={{fontFamily: F.heading, fontWeight: 800, fontSize: size, lineHeight: 1, letterSpacing: '0.08em', marginRight: '-0.08em', color, whiteSpace: 'nowrap'}}>{CHANNEL}</div>
	</div>
);

export const FixtureBadge: React.FC<{right?: number; left?: number; top: number; frameWidth: number; size?: number}> = ({right, left, top, frameWidth, size = 24}) => (
	<div
		data-badge="review"
		style={{
			position: 'absolute',
			right: right === undefined ? undefined : frameWidth - right,
			left,
			top,
			height: Math.round(size * 1.84),
			lineHeight: `${Math.round(size * 1.84)}px`,
			padding: `0 ${Math.round(size * 0.66)}px`,
			backgroundColor: C.ink,
			color: C.offWhite,
			borderRadius: R.m,
			fontFamily: F.body,
			fontWeight: 800,
			fontSize: size,
			whiteSpace: 'nowrap',
		}}
	>
		{DEV_BADGE}
	</div>
);

export type LowerThirdSize = {tabH: number; tab: number; asOf: number; plateH: number; one: number; two: number; min: number; bay: number; sourceH: number; source: number};

/** Landscape sizes (px). Every text is 24 px or more (SL10); the headline is 53 px on one line, 44 px on two. */
export const LT_LANDSCAPE: LowerThirdSize = {tabH: 52, tab: 28, asOf: 25, plateH: 122, one: 53, two: 44, min: 36, bay: 122, sourceH: 44, source: 25};
/** Vertical sizes: everything is larger, so it still reads on a phone held at arm's length (48 px = 16 px at 360). */
export const LT_VERTICAL: LowerThirdSize = {tabH: 58, tab: 34, asOf: 30, plateH: 130, one: 58, two: 48, min: 40, bay: 120, sourceH: 50, source: 32};

export const lowerThirdHeight = (s: LowerThirdSize): number => s.tabH + s.plateH + s.sourceH - 2 * OUTLINE;

const LINE = 1.14;

const Tab: React.FC<{h: number; fill: string; children: React.ReactNode; first?: boolean}> = ({h, fill, children, first}) => (
	<div
		style={{
			display: 'flex',
			alignItems: 'center',
			gap: Math.round(h * 0.22),
			height: h,
			padding: `0 ${Math.round(h * 0.4)}px`,
			marginLeft: first ? 0 : -OUTLINE,
			backgroundColor: fill,
			border,
			borderRadius: `${R.m}px ${R.m}px 0 0`,
			boxSizing: 'border-box',
			flex: 'none',
		}}
	>
		{children}
	</div>
);

/** The DEVELOPING badge's content: the label and the time the facts were last checked ("as of"), on one line. */
const Developing: React.FC<{s: LowerThirdSize}> = ({s}) => (
	<>
		<div style={{width: Math.round(s.tab * 0.5), height: Math.round(s.tab * 0.5), borderRadius: s.tab, backgroundColor: C.ink, flex: 'none'}} />
		<div style={{fontFamily: F.heading, fontWeight: 900, fontSize: s.tab, letterSpacing: '0.06em', color: C.ink, whiteSpace: 'nowrap', lineHeight: 1}}>DEVELOPING</div>
		<div style={{width: 3, height: Math.round(s.tabH * 0.46), backgroundColor: C.ink, flex: 'none'}} />
		<div style={{fontFamily: F.body, fontWeight: 600, fontSize: s.asOf, color: C.inkMuted, whiteSpace: 'nowrap', lineHeight: 1}}>{AS_OF}</div>
	</>
);

/** The DEVELOPING tab of a lower third. `grow` stretches it to the plate's right end (the Short's rail). */
export const DevelopingTab: React.FC<{s: LowerThirdSize; grow?: boolean}> = ({s, grow}) => (
	<div
		data-badge="developing"
		style={{
			display: 'flex',
			alignItems: 'center',
			gap: Math.round(s.tabH * 0.22),
			height: s.tabH,
			padding: `0 ${Math.round(s.tabH * 0.4)}px`,
			marginLeft: -OUTLINE,
			backgroundColor: C.offWhite,
			border,
			borderRadius: `${R.m}px ${R.m}px 0 0`,
			boxSizing: 'border-box',
			flex: grow ? '1 1 auto' : 'none',
		}}
	>
		<Developing s={s} />
	</div>
);

/** "Source: ..." on a slate strip. `attached` hangs it under a plate (square top corners). */
export const SourceStrip: React.FC<{names: string[]; h: number; size: number; attached?: boolean}> = ({names, h, size, attached}) => (
	<div
		data-part="sourceLine"
		style={{
			display: 'flex',
			alignItems: 'center',
			gap: Math.round(size * 0.36),
			height: h,
			padding: `0 ${Math.round(h * 0.42)}px`,
			marginTop: attached ? -OUTLINE : 0,
			backgroundColor: C.slate,
			border,
			borderRadius: attached ? `0 0 ${R.m}px ${R.m}px` : R.m,
			boxSizing: 'border-box',
			fontFamily: F.body,
			fontSize: size,
			lineHeight: 1,
			whiteSpace: 'nowrap',
			flex: 'none',
		}}
	>
		<span style={{fontWeight: 600, color: C.silver}}>Source:</span>
		<span style={{fontWeight: 700, color: C.offWhite}}>{names.join(' · ')}</span>
	</div>
);

type Fitted = {fontSize: number; lines: string[]};

/** An editor's own line breaks: never re-broken, only shrunk until the widest line and the stack fit. */
const fitLines = (lines: string[], maxSize: number, minSize: number, w: number, h: number): Fitted => {
	const measure = measureFor(fontFor('en', 'heading', 900));
	let size = maxSize;
	while (size > minSize && (Math.max(...lines.map((l) => measure(l, size))) > w || lines.length * size * LINE > h)) size--;
	return {fontSize: size, lines};
};

export type LowerThirdProps = {
	story: Story;
	left: number;
	bottom: number;
	s?: LowerThirdSize;
	/** The plate hugs its headline up to this width (landscape). */
	maxWidth?: number;
	/** A fixed width: the plate and the tab row span it (the Short's rail). */
	width?: number;
	/** Line breaks that replace the story's own (the Short's narrower plate). */
	lines?: string[];
};

/**
 * The lower third. `left` and `bottom` place its bottom-left corner; it grows upward, so a one-line and a two-line
 * headline end on the same line above the status strip. Its width never exceeds `maxWidth` (or `width`): the headline
 * goes to two lines, then shrinks to `s.min`; a headline that still does not fit fails the render (the show's rule).
 */
export const LowerThird: React.FC<LowerThirdProps> = ({story, left, bottom, s = LT_LANDSCAPE, maxWidth = 1150, width, lines}) => {
	const padL = Math.round(s.plateH * 0.22);
	const padR = Math.round(s.plateH * 0.26);
	const textW = (width ?? maxWidth) - 2 * OUTLINE - s.bay - padL - padR;
	const textH = s.plateH - 2 * OUTLINE - 12;
	const auto = useFit(story.headline, t('heading', 900, s.one, s.min, 2, LINE, {balance: true}), 'en', textW, textH, 'lower third headline');
	const own = lines ?? (auto.lines.length > 1 ? story.lines : undefined);
	const fit: Fitted = own ? fitLines(own, own.length > 1 ? s.two : s.one, s.min, textW, textH) : auto;
	const icon = Math.round(s.bay * 0.62);
	const spans = width !== undefined && story.developing;
	return (
		<div data-part="lowerThird" style={{position: 'absolute', left, top: bottom - lowerThirdHeight(s), width, display: 'flex', flexDirection: 'column', alignItems: 'flex-start'}}>
			{/* in the hugging setting the plate always runs 24 px past its tabs, so its rounded corner stays clean */}
			<div style={{display: 'flex', alignItems: 'flex-end', alignSelf: spans ? 'stretch' : undefined, marginRight: width === undefined ? 24 : 0}}>
				<Tab h={s.tabH} fill={C.slate} first>
					<Lamp d={Math.round(s.tab * 0.6)} />
					<div style={{fontFamily: F.heading, fontWeight: 900, fontSize: s.tab, letterSpacing: '0.08em', color: C.offWhite, whiteSpace: 'nowrap', lineHeight: 1}}>{story.tab}</div>
				</Tab>
				{story.developing ? <DevelopingTab s={s} grow={spans} /> : null}
			</div>
			<div style={{display: 'flex', alignSelf: 'stretch', height: s.plateH, marginTop: -OUTLINE, backgroundColor: C.offWhite, border, borderRadius: spans ? `0 0 ${R.m}px 0` : `0 ${R.m}px ${R.m}px 0`, boxSizing: 'border-box'}}>
				<div style={{width: s.bay - OUTLINE, height: '100%', backgroundColor: C.silver, borderRight: border, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxSizing: 'content-box'}}>
					<svg width={icon} height={icon} viewBox={`0 0 ${icon} ${icon}`} style={{overflow: 'visible'}}>
						<OpsIcon name={story.icon} x={0} y={0} size={icon} stroke={OUTLINE} />
					</svg>
				</div>
				<div data-part="headline" style={{display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: `0 ${padR}px 0 ${padL}px`}}>
					{fit.lines.map((l) => (
						<div key={l} style={{fontFamily: F.heading, fontWeight: 900, fontSize: fit.fontSize, lineHeight: fit.lines.length > 1 ? LINE : 1, color: C.ink, whiteSpace: 'nowrap'}}>
							{l}
						</div>
					))}
				</div>
			</div>
			<SourceStrip names={[story.source]} h={s.sourceH} size={s.source} attached />
		</div>
	);
};

const Sep: React.FC = () => <div style={{width: 3, height: 26, backgroundColor: C.grey, flex: 'none'}} />;

const Chip: React.FC<{label: string; active: boolean}> = ({label, active}) => (
	<div
		style={{
			display: 'flex',
			alignItems: 'center',
			gap: 8,
			height: 36,
			padding: '0 10px',
			borderRadius: R.m,
			boxSizing: 'border-box',
			backgroundColor: active ? C.offWhite : C.slate,
			border: `3px solid ${active ? C.offWhite : C.grey}`,
			fontFamily: F.body,
			fontWeight: 800,
			fontSize: 24,
			letterSpacing: '0.02em',
			lineHeight: 1,
			color: active ? C.ink : C.silver,
			whiteSpace: 'nowrap',
			flex: 'none',
		}}
	>
		{/* the state is never colour alone (CV7): the live chip also carries a marker */}
		{active ? (
			<svg width={11} height={16} viewBox="0 0 11 16" style={{flex: 'none'}}>
				<path d="M 0 0 L 11 8 L 0 16 Z" fill={C.ink} />
			</svg>
		) : null}
		{label}
	</div>
);

/** The strip's DEVELOPING mark for a teased story: an outlined chip with a dot (the "as of" time shows with the story). */
const DevelopingChip: React.FC = () => (
	<div
		data-badge="developing"
		style={{display: 'flex', alignItems: 'center', gap: 7, height: 36, padding: '0 9px', borderRadius: R.m, boxSizing: 'border-box', border: `3px solid ${C.offWhite}`, fontFamily: F.body, fontWeight: 800, fontSize: 24, lineHeight: 1, color: C.offWhite, whiteSpace: 'nowrap', flex: 'none'}}
	>
		<div style={{width: 12, height: 12, borderRadius: 6, backgroundColor: C.offWhite, flex: 'none'}} />
		DEVELOPING
	</div>
);

/** The strip's content row (px), closed by a rule; the slate runs on to the frame's bottom edge under it. */
export const STRIP_ROW = 58;

export type StatusStripProps = {
	top: number;
	width: number;
	/** The frame's height: the strip's slate fills everything from `top` down to it. */
	frameHeight: number;
	safe: {left: number; right: number};
	current: Story['topic'] | null;
	/** Replaces the next story of the running order (a test frame's long headline). */
	next?: Story | null;
};

/**
 * The status strip (it replaces the ticker). Left to right: the channel, the running order with the story on air
 * marked, then the next headline with its source. It carries only this broadcast's own sourced headlines.
 */
export const StatusStrip: React.FC<StatusStripProps> = ({top, width, frameHeight, safe, current, next}) => {
	const i = current ? RUNDOWN.indexOf(current) : -1;
	const tease = next !== undefined ? next : RUNDOWN[i + 1] ? STORIES[RUNDOWN[i + 1]] : null;
	return (
		<div data-part="statusStrip" style={{position: 'absolute', left: 0, top, width, height: frameHeight - top, backgroundColor: C.slate, borderTop: border, boxSizing: 'border-box'}}>
			<div style={{position: 'absolute', left: 0, width, top: STRIP_ROW - 2 * OUTLINE, height: OUTLINE, backgroundColor: C.ink}} />
			<div style={{position: 'absolute', left: safe.left, width: safe.right - safe.left, top: 0, height: STRIP_ROW - 2 * OUTLINE, display: 'flex', alignItems: 'center', gap: 14}}>
				<Lockup size={25} />
				<Sep />
				<div style={{display: 'flex', alignItems: 'center', gap: 8, flex: 'none'}}>
					{RUNDOWN.map((topic) => (
						<Chip key={topic} label={STORIES[topic].chip} active={topic === current} />
					))}
				</div>
				<Sep />
				{tease ? (
					<div data-part="tease" style={{display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 auto', fontFamily: F.body, fontSize: 24, lineHeight: 1.3, whiteSpace: 'nowrap'}}>
						<span style={{fontFamily: F.heading, fontWeight: 900, letterSpacing: '0.08em', color: C.silver, flex: 'none'}}>{i < 0 ? 'FIRST' : 'NEXT'}</span>
						{tease.developing ? <DevelopingChip /> : null}
						<span style={{fontWeight: 700, color: C.offWhite, minWidth: 0, flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis'}}>{tease.headline}</span>
						<span style={{fontWeight: 600, color: C.silver, flex: 'none'}}>· {tease.source}</span>
					</div>
				) : (
					<div style={{fontFamily: F.heading, fontWeight: 900, fontSize: 24, letterSpacing: '0.08em', color: C.silver, whiteSpace: 'nowrap'}}>LAST STORY</div>
				)}
			</div>
		</div>
	);
};

/** The open's date line: an off-white fact plate. */
export const DateStrap: React.FC<{left: number; top: number; text: string}> = ({left, top, text}) => (
	<div
		data-part="dateStrap"
		style={{position: 'absolute', left, top, height: 58, display: 'flex', alignItems: 'center', gap: 14, padding: '0 22px', backgroundColor: C.offWhite, border, borderRadius: R.m, boxSizing: 'border-box', fontFamily: F.heading, fontWeight: 800, fontSize: 30, lineHeight: 1, color: C.ink, whiteSpace: 'nowrap'}}
	>
		{text}
	</div>
);

/**
 * The Short's masthead: the channel name on a slate plate with the date on an off-white plate under it (the look's
 * label-on-fact stack). It stands in the story picture's left column, below the Shorts header.
 */
export const Masthead: React.FC<{left: number; top: number; size: number; date: string}> = ({left, top, size, date}) => {
	const pad = `0 ${Math.round(size * 0.5)}px`;
	return (
		<div data-part="masthead" style={{position: 'absolute', left, top, display: 'flex', flexDirection: 'column', alignItems: 'stretch'}}>
			<div style={{height: Math.round(size * 1.6), display: 'flex', alignItems: 'center', padding: pad, backgroundColor: C.slate, border, borderRadius: `${R.m}px ${R.m}px 0 0`, boxSizing: 'border-box'}}>
				<Lockup size={size} />
			</div>
			<div style={{height: Math.round(size * 1.5), marginTop: -OUTLINE, display: 'flex', alignItems: 'center', padding: pad, backgroundColor: C.offWhite, border, borderRadius: `0 0 ${R.m}px ${R.m}px`, boxSizing: 'border-box', fontFamily: F.heading, fontWeight: 800, fontSize: Math.round(size * 0.88), lineHeight: 1, color: C.ink, whiteSpace: 'nowrap'}}>
				{date}
			</div>
		</div>
	);
};

/** The height of <Masthead/> (px). */
export const mastheadHeight = (size: number): number => Math.round(size * 1.6) + Math.round(size * 1.5) - OUTLINE;

/** The channel name on a slate plate (a bug for frames without the masthead). */
export const Bug: React.FC<{left: number; top: number; size: number}> = ({left, top, size}) => (
	<div data-part="bug" style={{position: 'absolute', left, top, height: Math.round(size * 1.6), display: 'flex', alignItems: 'center', padding: `0 ${Math.round(size * 0.5)}px`, backgroundColor: C.slate, border, borderRadius: R.m, boxSizing: 'border-box'}}>
		<Lockup size={size} />
	</div>
);

/**
 * The compact story tag: the topic plate and, for a developing story, the DEVELOPING plate with its "as of" time.
 * Placed by its bottom-right corner (`right`) or its bottom-left corner (`left`).
 */
export const TagRow: React.FC<{right?: number; left?: number; frameWidth: number; bottom: number; story: Story; s?: LowerThirdSize}> = ({right, left, frameWidth, bottom, story, s = LT_LANDSCAPE}) => (
	<div data-part="tagRow" style={{position: 'absolute', right: right === undefined ? undefined : frameWidth - right, left, top: bottom - s.tabH, display: 'flex', alignItems: 'center'}}>
		<div style={{display: 'flex', alignItems: 'center', gap: Math.round(s.tabH * 0.22), height: s.tabH, padding: `0 ${Math.round(s.tabH * 0.4)}px`, backgroundColor: C.slate, border, borderRadius: story.developing ? `${R.m}px 0 0 ${R.m}px` : R.m, boxSizing: 'border-box'}}>
			<Lamp d={Math.round(s.tab * 0.6)} />
			<div style={{fontFamily: F.heading, fontWeight: 900, fontSize: s.tab, letterSpacing: '0.08em', color: C.offWhite, whiteSpace: 'nowrap', lineHeight: 1}}>{story.tab}</div>
		</div>
		{story.developing ? (
			<div data-badge="developing" style={{display: 'flex', alignItems: 'center', gap: Math.round(s.tabH * 0.22), height: s.tabH, padding: `0 ${Math.round(s.tabH * 0.4)}px`, marginLeft: -OUTLINE, backgroundColor: C.offWhite, border, borderRadius: `0 ${R.m}px ${R.m}px 0`, boxSizing: 'border-box'}}>
				<Developing s={s} />
			</div>
		) : null}
	</div>
);
