/**
 * The graphics package of "The network desk" (screen graphics, frame px). One language for everything on screen:
 * flat plates with the house 4 px near-black outline and the 4 / 8 / 16 px radii, slate bars with off-white type,
 * off-white tiers with near-black type, teal only as small tags and marks (CV5). No opacity, glow, blur or gradient.
 * No text is smaller than 24 px, and the rule-bearing text (the "as of" time, sources, the strip) is 28-30 px.
 *
 *   <LowerThird/>     the classic headline strap, three tiers: tabs (topic tag + the DEVELOPING flag with its "as of"
 *                     time), the slate headline bar, the source line. A fact never appears without its source tier.
 *                     The headline is fitted: it steps down in size, then wraps to two balanced lines (fitHeadline).
 *   <HeadlineStrip/>  the slim strip along the bottom: the channel bug, ONE of this broadcast's own sourced headlines
 *                     at a time (with its DEVELOPING flag and time when the story is developing), and the rundown marks.
 *                     Not a ticker: no prices, no crawl. The source can never be clipped; a long headline is cut first.
 *   <FactBoard/>      a story graphic on a slate board (the house chart surface) with its source line under it.
 *   <HowBoard/>       a full-frame "how it worked" diagram of 3 to 4 nodes, each step attributed, sources under it.
 *   <DateStrap/>, <ChannelBug/>, <FixtureBadge/>
 */
import React from 'react';
import {FONTS} from '../../../../brand/fonts';
import {measureFor} from '../../../../episode/text/measure';
import {meterReading, meterTicks, tickLabel} from '../../../money';
import {CHANNEL, FIXTURE_BADGE, type HowStep, type Story} from './fixtures';
import {BADGE, BOARD_FOOT, FRAME, OUTLINE, R, STRAP, STRIP, barPadX, barPadY, lineHeight, sourceHeight, tabHeight, type Fmt} from './layout';
import type {Rect} from '../../../studios/newsroom/studio';
import {N} from '../../../studios/newsroom/tokens';

const border = `${OUTLINE}px solid ${N.ink}`;
const heading = (size: number, weight: 700 | 800 | 900 = 900): React.CSSProperties => ({fontFamily: FONTS.heading, fontWeight: weight, fontSize: size, lineHeight: 1, whiteSpace: 'nowrap'});
const body = (size: number, weight: 600 | 700 | 800 = 600): React.CSSProperties => ({fontFamily: FONTS.body, fontWeight: weight, fontSize: size, lineHeight: 1, whiteSpace: 'nowrap'});

/**
 * The channel name set in the brand fonts: a small teal square (plain corners at every size, so the mark is the same
 * shape in the strip, the bug and on the desk), then "Zoodger News" in Montserrat 900 (title case).
 */
export const Wordmark: React.FC<{size: number; color: string}> = ({size, color}) => (
	<div style={{display: 'flex', alignItems: 'center', gap: size * 0.3}}>
		<div style={{width: size * 0.44, height: size * 0.44, backgroundColor: N.teal, flex: 'none'}} />
		<div style={{...heading(size), letterSpacing: '0.01em', color}}>{CHANNEL}</div>
	</div>
);

export const ChannelBug: React.FC<{left: number; top: number; size?: number}> = ({left, top, size = 30}) => (
	<div data-part="bug" style={{position: 'absolute', left, top, height: size * 1.9, padding: `0 ${size * 0.6}px`, display: 'flex', alignItems: 'center', boxSizing: 'border-box', backgroundColor: N.slate, border, borderRadius: R.m}}>
		<Wordmark size={size} color={N.offWhite} />
	</div>
);

/** Review badge: never part of a published video. */
export const FixtureBadge: React.FC<{format: Fmt; at?: {left: number; top: number}}> = ({format, at}) => {
	const b = BADGE[format];
	return (
		<div
			data-badge="review"
			style={{position: 'absolute', ...(at ? {left: at.left, top: at.top} : {right: FRAME[format].w - b.right, top: b.bottom - b.h}), height: b.h, padding: `0 ${Math.round(b.size * 0.66)}px`, display: 'flex', alignItems: 'center', backgroundColor: N.ink, color: N.offWhite, borderRadius: R.m, ...body(b.size, 800)}}
		>
			{FIXTURE_BADGE}
		</div>
	);
};

const Tab: React.FC<{tone: 'teal' | 'light'; h: number; closed?: boolean; children: React.ReactNode}> = ({tone, h, closed = false, children}) => (
	<div
		style={{
			height: h,
			padding: `0 ${Math.round(h * 0.38)}px`,
			display: 'flex',
			alignItems: 'center',
			gap: Math.round(h * 0.24),
			boxSizing: 'border-box',
			backgroundColor: tone === 'teal' ? N.teal : N.offWhite,
			color: N.ink,
			border,
			borderRadius: closed ? R.m : `${R.m}px ${R.m}px 0 0`,
		}}
	>
		{children}
	</div>
);

/** A round dot (fully round, SL12). */
const Dot: React.FC<{d: number; color: string}> = ({d, color}) => <div style={{width: d, height: d, borderRadius: d / 2, backgroundColor: color, flex: 'none'}} />;

/** The DEVELOPING flag: the label, then its "as of" time (owner rule: developing stories are labelled, with the time). */
const DevelopingTab: React.FC<{dev: NonNullable<Story['developing']>; h: number; size: number; closed?: boolean}> = ({dev, h, size, closed}) => (
	<Tab tone="light" h={h} closed={closed}>
		<Dot d={Math.round(size * 0.5)} color={N.ink} />
		<div style={{...heading(size), letterSpacing: '0.06em'}}>{dev.label}</div>
		<div style={{...body(size), color: N.inkMuted}}>{dev.asOf}</div>
	</Tab>
);

const measureHeadline = measureFor({fontFamily: FONTS.heading, fontWeight: 900});

/** The most even two-line split of a headline at a size: the lines and the wider line's width. */
const splitBalanced = (text: string, size: number): {lines: [string, string]; width: number} => {
	const words = text.split(' ');
	let best: {lines: [string, string]; width: number} = {lines: [text, ''], width: measureHeadline(text, size)};
	for (let i = 1; i < words.length; i++) {
		const a = words.slice(0, i).join(' ');
		const b = words.slice(i).join(' ');
		const width = Math.max(measureHeadline(a, size), measureHeadline(b, size));
		if (width < best.width) best = {lines: [a, b], width};
	}
	return best;
};

/**
 * Text fitting for the headline bar (browser metrics; call only after the brand fonts have loaded). One line at the
 * first of `sizes` that fits `maxInner`; otherwise two balanced lines at the first of `wrapSizes` that fits (the
 * last one if none does: the bar is then clipped by its max width, which the layout checks allow for).
 */
export const fitHeadline = (text: string, maxInner: (size: number) => number, sizes: readonly number[], wrapSizes: readonly number[]): {size: number; lines: string[]} => {
	for (const size of sizes) if (measureHeadline(text, size) <= maxInner(size)) return {size, lines: [text]};
	for (const size of wrapSizes) {
		const s = splitBalanced(text, size);
		if (s.width <= maxInner(size)) return {size, lines: s.lines};
	}
	const size = wrapSizes[wrapSizes.length - 1];
	return {size, lines: splitBalanced(text, size).lines};
};

export type LowerThirdProps = {
	story: Story;
	format: Fmt;
	/** 'tags': the tab row only (the Shorts' singles, where the headline is not on screen). */
	variant?: 'full' | 'tags';
	/** Overrides the format's bottom edge. */
	bottom?: number;
};

export const LowerThird: React.FC<LowerThirdProps> = ({story, format, variant = 'full', bottom}) => {
	const s = STRAP[format];
	const tabH = tabHeight(s.tab);
	const y1 = bottom ?? s.bottom;
	const tabs = (closed: boolean) => (
		<div style={{display: 'flex', gap: 8, marginBottom: closed ? 0 : -OUTLINE}}>
			<Tab tone="teal" h={tabH} closed={closed}>
				<div style={{...heading(s.tab), letterSpacing: '0.06em'}}>{story.tag}</div>
			</Tab>
			{story.developing ? <DevelopingTab dev={story.developing} h={tabH} size={s.tab} closed={closed} /> : null}
		</div>
	);
	if (variant === 'tags') {
		return (
			<div data-part="lowerThird" style={{position: 'absolute', left: s.left, bottom: FRAME[format].h - y1}}>
				{tabs(true)}
			</div>
		);
	}
	const fit = fitHeadline(story.headline, (size) => s.maxW - 2 * barPadX(size) - 2 * OUTLINE, s.sizes, s.wrapSizes);
	const lh = lineHeight(fit.size);
	return (
		<div data-part="lowerThird" style={{position: 'absolute', left: s.left, bottom: FRAME[format].h - y1, display: 'flex', flexDirection: 'column', alignItems: 'flex-start'}}>
			{tabs(false)}
			<div
				style={{
					minWidth: s.minW,
					maxWidth: s.maxW,
					overflow: 'hidden',
					boxSizing: 'border-box',
					padding: `${barPadY(fit.size)}px ${barPadX(fit.size)}px`,
					backgroundColor: N.slate,
					border,
					borderRadius: `0 ${R.m}px ${R.m}px 0`,
					color: N.offWhite,
					fontFamily: FONTS.heading,
					fontWeight: 900,
					fontSize: fit.size,
					lineHeight: `${lh}px`,
					whiteSpace: 'nowrap',
				}}
			>
				{fit.lines.map((line) => (
					<div key={line}>{line}</div>
				))}
			</div>
			<SourceTier label="Source" publishers={[story.source]} size={s.source} h={sourceHeight(s.source)} attached />
		</div>
	);
};

/** "Source: Example Wire": who reported what is on screen (owner rule: attribute every fact). */
export const SourceTier: React.FC<{label: string; publishers: readonly string[]; size?: number; h?: number; attached?: boolean}> = ({label, publishers, size = 30, h = 53, attached = false}) => (
	<div
		data-part="sourceLine"
		style={{
			height: h,
			marginTop: attached ? -OUTLINE : 0,
			padding: `0 ${Math.round(size * 0.75)}px`,
			display: 'flex',
			alignItems: 'center',
			gap: size * 0.3,
			boxSizing: 'border-box',
			backgroundColor: N.offWhite,
			border,
			borderRadius: attached ? `0 0 ${R.m}px ${R.m}px` : R.m,
		}}
	>
		<div style={{...body(size, 600), color: N.inkMuted}}>{label}:</div>
		<div style={{...body(size, 700), color: N.ink}}>{publishers.join(' · ')}</div>
	</div>
);

/** The opening's date strap: the headline bar on its own. */
export const DateStrap: React.FC<{text: string; format: Fmt}> = ({text, format}) => (
	<div data-part="dateStrap" style={{position: 'absolute', left: STRAP[format].left, bottom: FRAME[format].h - STRAP[format].bottom, height: 76, padding: '0 28px', display: 'flex', alignItems: 'center', boxSizing: 'border-box', backgroundColor: N.slate, border, borderRadius: R.m, color: N.offWhite, ...heading(36, 800)}}>
		{text}
	</div>
);

export type StripProps = {
	label: string;
	headline: string;
	source: string;
	/** Set when the strip's story is developing: the same flag as its lower third, with the time of its "as of". */
	developing?: {label: string; asOfShort: string};
	/** Rundown marks: number of stories and the one on air (0-based; -1 before the first). */
	count: number;
	current: number;
};

/**
 * The slim headline strip along the bottom of the landscape frame (inside title-safe). Only the headline may shrink
 * (it ends in an ellipsis): the DEVELOPING flag, the "as of" time and the source keep their full width.
 */
export const HeadlineStrip: React.FC<StripProps> = ({label, headline, source, developing, count, current}) => (
	<div data-part="headlineStrip" style={{position: 'absolute', left: STRIP.x, top: STRIP.y, width: STRIP.w, height: STRIP.h, display: 'flex', alignItems: 'stretch', boxSizing: 'border-box', backgroundColor: N.slate, border, borderRadius: R.m, overflow: 'hidden'}}>
		<div style={{flex: 'none', padding: '0 16px', display: 'flex', alignItems: 'center', backgroundColor: N.offWhite, borderRight: border}}>
			<Wordmark size={24} color={N.ink} />
		</div>
		<div style={{flex: 'none', padding: '0 14px 0 18px', display: 'flex', alignItems: 'center', color: N.silver, ...heading(24), letterSpacing: '0.06em'}}>{label}</div>
		{developing ? (
			<div data-part="stripDeveloping" style={{flex: 'none', alignSelf: 'center', height: 36, marginRight: 14, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 8, backgroundColor: N.offWhite, color: N.ink, borderRadius: R.s}}>
				<Dot d={12} color={N.ink} />
				<div style={{...heading(24), letterSpacing: '0.06em'}}>{developing.label}</div>
			</div>
		) : null}
		<div style={{flex: '0 1 auto', minWidth: 0, alignSelf: 'center', overflow: 'hidden', textOverflow: 'ellipsis', ...body(28, 700), lineHeight: '36px', color: N.offWhite}}>{headline}</div>
		<div style={{flex: 'none', display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 12}}>
			<div style={{width: 8, height: 8, backgroundColor: N.teal, flex: 'none'}} />
			<div style={{...body(28, 600), color: N.onSlateMuted}}>{source}</div>
			{developing ? <div style={{...body(24, 600), color: N.onSlateMuted, paddingLeft: 4}}>{developing.asOfShort}</div> : null}
		</div>
		<div style={{flex: '1 0 12px'}} />
		<div style={{flex: 'none', padding: '0 18px 0 6px', display: 'flex', alignItems: 'center', gap: 8}}>
			{Array.from({length: count}, (_, i) => (
				<div key={i} style={{width: 16, height: 16, boxSizing: 'border-box', borderRadius: R.s, backgroundColor: i === current ? N.teal : i < current ? N.silver : N.slate, border: i > current ? `3px solid ${N.onSlateMuted}` : undefined}} />
			))}
		</div>
	</div>
);

/** The source footer of a board: an off-white tier attached under it, as wide as the board. */
const BoardFoot: React.FC<{box: Rect; sources: readonly string[]}> = ({box, sources}) => (
	<div data-part="sourceLine" style={{position: 'absolute', left: box.x, top: box.y + box.h - OUTLINE, width: box.w, height: BOARD_FOOT, padding: '0 40px', display: 'flex', alignItems: 'center', gap: 9, boxSizing: 'border-box', backgroundColor: N.offWhite, border, borderRadius: `0 0 ${R.l}px ${R.l}px`}}>
		<div style={{...body(30, 600), color: N.inkMuted}}>Source:</div>
		<div style={{...body(30, 700), color: N.ink}}>{sources.join(' · ')}</div>
	</div>
);

const Kicker: React.FC<{children: React.ReactNode}> = ({children}) => <div style={{height: 50, padding: '0 16px', display: 'flex', alignItems: 'center', backgroundColor: N.teal, color: N.ink, borderRadius: R.m, ...heading(28), letterSpacing: '0.06em'}}>{children}</div>;

export type FactBoardProps = {
	box: Rect;
	/** Distance from the board's top edge to its first row (a board that hangs from above the frame needs more). */
	padTop?: number;
	kicker: string;
	main: {usd: number; display: string; publisher: string};
	alt?: {usd: number; display: string; publisher: string};
	sources: readonly string[];
};

/**
 * The loss figure as one outlet reported it, on a slate board (the headline and the DEVELOPING flag stay on the lower
 * third beside it): the figure, "reported by", a second outlet's different figure beside it (never averaged), and
 * where it sits on the show's log scale ($100K to $10B, one step per x10). The marker position is computed from the
 * figure (src/show/money.ts), never placed by hand (ART_GUIDE P4).
 */
export const FactBoard: React.FC<FactBoardProps> = ({box, padTop = 32, kicker, main, alt, sources}) => {
	const pad = 48;
	const inner = box.w - 2 * pad - 2 * OUTLINE;
	const ticks = meterTicks();
	const f = meterReading(main.usd).fraction;
	const track = 20;
	return (
		<>
			<div data-part="factBoard" style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, boxSizing: 'border-box', backgroundColor: N.slate, border, borderRadius: `${R.l}px ${R.l}px 0 0`, padding: `${padTop}px ${pad}px 0`, color: N.offWhite}}>
				<div style={{display: 'flex'}}>
					<Kicker>{kicker}</Kicker>
				</div>
				<div style={{marginTop: 8, fontFamily: FONTS.display, fontSize: 218, lineHeight: '212px', letterSpacing: '0.01em', whiteSpace: 'nowrap'}}>{main.display}</div>
				<div style={{marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 14}}>
					<div style={{...body(32), color: N.onSlateMuted}}>reported by</div>
					<div style={{...heading(40)}}>{main.publisher}</div>
				</div>
				<div style={{marginTop: 22, height: OUTLINE, backgroundColor: N.slateRule}} />
				{alt ? (
					<div style={{marginTop: 22, display: 'flex', alignItems: 'baseline', gap: 14}}>
						<div style={{...body(32), color: N.onSlateMuted}}>also reported</div>
						<div style={{...heading(40)}}>{alt.display}</div>
						<div style={{...body(32, 700)}}>{alt.publisher}</div>
					</div>
				) : null}
				{/* the scale */}
				<div style={{position: 'absolute', left: pad, bottom: 26, width: inner, height: 132}}>
					<div style={{position: 'absolute', left: 0, top: 0, ...body(28), color: N.onSlateMuted}}>Where that sits · each step = ×10</div>
					<div style={{position: 'absolute', left: 0, top: 54, width: inner, height: track, borderRadius: track / 2, backgroundColor: N.slateRule}} />
					<div style={{position: 'absolute', left: 0, top: 54, width: Math.round(inner * f), height: track, borderRadius: track / 2, backgroundColor: N.silver}} />
					<div style={{position: 'absolute', left: Math.round(inner * f) - 5, top: 42, width: 10, height: 44, borderRadius: 10 / 2, backgroundColor: N.offWhite}} />
					{ticks.map((t, i) => (
						<div key={t.exp} style={{position: 'absolute', left: inner * t.fraction, top: 100, transform: i === 0 ? undefined : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)', ...body(28, 700), color: N.onSlateMuted}}>
							{tickLabel(t.usd, 'en')}
						</div>
					))}
				</div>
			</div>
			<BoardFoot box={box} sources={sources} />
		</>
	);
};

export type HowBoardProps = {
	box: Rect;
	kicker: string;
	title: string;
	developing?: {label: string; asOf: string};
	steps: readonly HowStep[];
	sources: readonly string[];
};

/**
 * A full-frame "how it worked" diagram: 3 to 4 numbered steps in a row, each on an off-white card with the outlet
 * that reported it at the foot, joined by plain links (a bar with a square end: no arrowhead that could read as a
 * direction of price). The title row carries the DEVELOPING flag; every source is named in the footer.
 */
export const HowBoard: React.FC<HowBoardProps> = ({box, kicker, title, developing, steps, sources}) => {
	const pad = 56;
	const inner = box.w - 2 * pad - 2 * OUTLINE;
	const link = 72;
	const cardW = (inner - (steps.length - 1) * link) / steps.length;
	const cardH = 430;
	return (
		<>
			<div data-part="howBoard" style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, boxSizing: 'border-box', backgroundColor: N.slate, border, borderRadius: `${R.l}px ${R.l}px 0 0`, padding: `40px ${pad}px 0`, color: N.offWhite}}>
				<div style={{display: 'flex', alignItems: 'center', gap: 14}}>
					<Kicker>{kicker}</Kicker>
					{developing ? (
						<div style={{height: 50, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 10, backgroundColor: N.offWhite, color: N.ink, borderRadius: R.m}}>
							<Dot d={14} color={N.ink} />
							<div style={{...heading(28), letterSpacing: '0.06em'}}>{developing.label}</div>
							<div style={{...body(28), color: N.inkMuted}}>{developing.asOf}</div>
						</div>
					) : null}
				</div>
				<div style={{marginTop: 30, ...heading(72)}}>{title}</div>
				<div style={{position: 'absolute', left: pad, bottom: 60, width: inner, height: cardH, display: 'flex', alignItems: 'stretch'}}>
					{steps.map((s, i) => (
						<React.Fragment key={s.label}>
							{i > 0 ? (
								<div style={{width: link, flex: 'none', position: 'relative'}}>
									<div style={{position: 'absolute', left: 0, top: cardH / 2 - 4, width: link - 16, height: 8, backgroundColor: N.silver}} />
									<div style={{position: 'absolute', right: 0, top: cardH / 2 - 12, width: 24, height: 24, borderRadius: R.s, backgroundColor: N.silver}} />
								</div>
							) : null}
							<div style={{width: cardW, flex: 'none', boxSizing: 'border-box', backgroundColor: N.offWhite, color: N.ink, border, borderRadius: R.l, padding: '28px 28px 0', position: 'relative'}}>
								<div style={{width: 72, height: 72, borderRadius: R.m, backgroundColor: i === 0 ? N.teal : N.slate, color: i === 0 ? N.ink : N.offWhite, display: 'flex', alignItems: 'center', justifyContent: 'center', ...heading(42)}}>{i + 1}</div>
								<div style={{marginTop: 26, fontFamily: FONTS.heading, fontWeight: 900, fontSize: 44, lineHeight: '50px'}}>{s.label}</div>
								<div style={{position: 'absolute', left: 28, right: 28, bottom: 26, fontFamily: FONTS.body, fontWeight: 600, fontSize: 28, lineHeight: '34px', color: N.inkMuted}}>{s.by}</div>
							</div>
						</React.Fragment>
					))}
				</div>
			</div>
			<BoardFoot box={box} sources={sources} />
		</>
	);
};
