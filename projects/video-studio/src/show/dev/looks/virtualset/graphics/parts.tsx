/**
 * The graphics package of the virtual set (HTML over the bundled OFL brand fonts, src/brand/fonts.ts). Flat plates
 * with the house outline; no opacity, glow or blur (ART_GUIDE P1). Two plate tones only: off-white plates carry
 * content (headline, DEVELOPING, date), slate plates carry labels (topic, source, channel). Teal is one small square.
 *
 * The channel's own rules are part of the package: <DevelopingBadge/> always shows its "as of" time, and
 * <SourceLine/> sits under every fact card. There is no price ticker and no scrolling strip.
 *
 * <Lockup/> sets the channel's name "Zoodger News" in the brand fonts: src/branding has no lockup with that name
 * (only the one-line <ShowChannelName/> under the show logo, which is slate type for light grounds and cannot sit on
 * the slate desk), so this one is local to the look and needs the owner's OK before it becomes a brand mark. The show
 * logo ("The Zoo & Badger Show") is not used in this look. The name keeps its exact spelling and is never upper-cased.
 *
 * Corner radii are the house scale only (ART_GUIDE SL12): 4, 8, 16 px or fully round.
 */
import React from 'react';
import {FONTS} from '../../../../../brand/fonts';
import {OUTLINE, R, T} from '../../../../studios/virtualset/tokens';

let ctx: CanvasRenderingContext2D | null = null;
/** Width of one line of text in px (browser metrics; call only after the brand fonts have loaded). */
export const textWidth = (text: string, family: string, weight: number, size: number, trackingEm = 0): number => {
	if (typeof document === 'undefined') return text.length * size * 0.62;
	ctx = ctx ?? document.createElement('canvas').getContext('2d');
	if (!ctx) return text.length * size * 0.62;
	ctx.font = `${weight} ${size}px ${family}`;
	return ctx.measureText(text).width + trackingEm * size * Array.from(text).length;
};

/** The largest size up to `max` at which every line fits `avail` px (never below 24 px, ART_GUIDE SL10). */
export const fitSize = (lines: string[], family: string, weight: number, max: number, avail: number, trackingEm = 0): number => {
	const widest = Math.max(...lines.map((l) => textWidth(l, family, weight, max, trackingEm)));
	return Math.max(24, Math.floor(Math.min(max, (max * avail) / Math.max(1, widest))));
};

const plateBase: React.CSSProperties = {boxSizing: 'border-box', border: `${OUTLINE}px solid ${T.ink}`, borderRadius: R.m, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', flex: 'none'};

/** The channel name. `size` is the cap size of the type in px. */
export const Lockup: React.FC<{size: number; onLight?: boolean}> = ({size, onLight = false}) => (
	<div data-lockup="zoodger-news" style={{display: 'flex', alignItems: 'center', gap: size * 0.3, whiteSpace: 'nowrap'}}>
		<div style={{width: size * 0.5, height: size * 0.5, backgroundColor: T.teal, borderRadius: R.s, flex: 'none'}} />
		<div style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: size, lineHeight: 1, letterSpacing: '0.005em', color: onLight ? T.ink : T.light}}>
			Zoodger <span style={{color: onLight ? T.mid : T.silver}}>News</span>
		</div>
	</div>
);

/** The channel bug: the lockup on a slate plate (over the picture), or bare when it already lies on the slate desk. */
export const Bug: React.FC<{h: number; size: number; plate?: boolean}> = ({h, size, plate = true}) => (
	<div data-part="bug" style={{...plateBase, height: h, padding: plate ? `0 ${Math.round(h * 0.36)}px` : 0, backgroundColor: plate ? T.slate : 'transparent', border: plate ? plateBase.border : 'none'}}>
		<Lockup size={size} />
	</div>
);

/** ON AIR: slate plate, a teal lamp and the words (never colour alone, ART_GUIDE CV7). Off: a grey lamp, silver type. */
export const OnAir: React.FC<{h: number; on?: boolean}> = ({h, on = true}) => (
	<div data-part="onAir" style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.4)}px`, gap: h * 0.3, backgroundColor: T.slate}}>
		<div style={{width: h * 0.4, height: h * 0.4, borderRadius: '50%', backgroundColor: on ? T.teal : T.mid, border: `2.5px solid ${T.ink}`, boxSizing: 'border-box', flex: 'none'}} />
		<div style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: h * 0.48, letterSpacing: '0.12em', marginRight: '-0.12em', color: on ? T.light : T.silver, lineHeight: 1}}>ON AIR</div>
	</div>
);

/** The topic of the story on air: a slate tab with the small teal square. */
export const KickerTab: React.FC<{label: string; h: number}> = ({label, h}) => (
	<div data-part="kicker" style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.4)}px`, gap: h * 0.26, backgroundColor: T.slate}}>
		<div style={{width: 14, height: 14, backgroundColor: T.teal, borderRadius: R.s, flex: 'none'}} />
		<div style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: Math.round(h * 0.52), letterSpacing: '0.04em', color: T.light, lineHeight: 1}}>{label}</div>
	</div>
);

/**
 * DEVELOPING with its "as of" time (owner rule: a developing story always says how old its facts are). The time is
 * part of the rule, so it is never the smallest type on screen: at least 28 px (the word itself at least 24 px).
 */
export const DevelopingBadge: React.FC<{asOf: string; h: number}> = ({asOf, h}) => (
	<div data-badge="developing" style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.36)}px`, gap: h * 0.24, backgroundColor: T.light}}>
		<div style={{width: 14, height: 14, borderRadius: 7, backgroundColor: T.ink, flex: 'none'}} />
		<div style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: Math.max(24, Math.round(h * 0.5)), letterSpacing: '0.06em', color: T.ink, lineHeight: 1}}>DEVELOPING</div>
		<div style={{width: 3, height: h * 0.5, backgroundColor: T.silver, flex: 'none'}} />
		<div style={{fontFamily: FONTS.body, fontWeight: 600, fontSize: Math.max(28, Math.round(h * 0.52)), color: T.inkMuted, lineHeight: 1}}>{asOf}</div>
	</div>
);

/**
 * "Source: ..." under every fact card (owner rule: attribute every fact). With `maxW` the type shrinks until the line
 * fits (never under 24 px), so a long source name cannot grow into a face's clear zone.
 */
export const SourceLine: React.FC<{text: string; h?: number; maxW?: number}> = ({text, h = 44, maxW}) => {
	const pad = Math.round(h * 0.36);
	const max = Math.round(h * 0.6);
	const size = maxW === undefined ? max : fitSize([`Source: ${text}`], FONTS.body, 600, max, maxW - 2 * pad);
	return (
		<div data-part="sourceLine" style={{...plateBase, border: 'none', height: h, padding: `0 ${pad}px`, backgroundColor: T.slate}}>
			<div style={{fontFamily: FONTS.body, fontWeight: 600, fontSize: size, color: T.light, lineHeight: 1}}>
				<span style={{color: T.silver}}>Source:</span> {text}
			</div>
		</div>
	);
};

/**
 * A burned-in caption, in the show's own caption style (src/show/captions/ShowCaptions.tsx: off-white plate, house
 * outline, the spoken word on a slate chip), drawn here only to show the caption lanes of this look in use. Centred
 * in its lane; `size` is the show's caption size for the format (50 px landscape, 62 px in a Short).
 */
export const CaptionPlate: React.FC<{lane: {x: number; y: number; w: number; h: number}; lines: string[]; spoken: string; size: number}> = ({lane, lines, spoken, size}) => {
	const lh = Math.round(size * 1.12);
	const h = lines.length * lh + 24;
	return (
		<div data-part="caption" style={{position: 'absolute', left: lane.x, top: lane.y + (lane.h - h) / 2, width: lane.w, display: 'flex', justifyContent: 'center'}}>
			<div style={{boxSizing: 'border-box', height: h, padding: '0 28px', backgroundColor: T.light, border: `${OUTLINE}px solid ${T.ink}`, borderRadius: R.l, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
				{lines.map((line) => (
					<div key={line} style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: size, lineHeight: `${lh}px`, color: T.ink, textAlign: 'center', whiteSpace: 'pre'}}>
						{line.split(' ').map((word, i) => (
							<React.Fragment key={i}>
								{i > 0 ? ' ' : ''}
								<span style={word === spoken ? {backgroundColor: T.slate, color: T.light, borderRadius: R.s, padding: '0 6px', margin: '0 -6px'} : undefined}>{word}</span>
							</React.Fragment>
						))}
					</div>
				))}
			</div>
		</div>
	);
};

/** Review badge: never part of a published video. */
export const DevBadge: React.FC<{text: string}> = ({text}) => (
	<div data-badge="review" style={{...plateBase, border: 'none', height: 44, padding: '0 16px', backgroundColor: T.ink, fontFamily: FONTS.body, fontWeight: 800, fontSize: 24, color: T.light, lineHeight: 1}}>{text}</div>
);

/** The date strap of the open: day and date, then the edition. */
export const DateStrap: React.FC<{text: string; h: number}> = ({text, h}) => (
	<div data-part="dateStrap" style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.44)}px`, backgroundColor: T.light, fontFamily: FONTS.body, fontWeight: 800, fontSize: Math.round(h * 0.54), color: T.ink, lineHeight: 1}}>
		{text}
	</div>
);

/** A name super: the name on an off-white plate, the role on a slate one. */
export const NameSuper: React.FC<{name: string; role: string; h: number}> = ({name, role, h}) => (
	<div data-part="nameSuper" style={{display: 'flex', alignItems: 'stretch', flex: 'none'}}>
		<div style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.36)}px`, backgroundColor: T.light, borderRadius: `${R.m}px 0 0 ${R.m}px`, fontFamily: FONTS.heading, fontWeight: 900, fontSize: Math.round(h * 0.56), color: T.ink, lineHeight: 1}}>
			{name}
		</div>
		<div style={{...plateBase, height: h, padding: `0 ${Math.round(h * 0.32)}px`, marginLeft: -OUTLINE, backgroundColor: T.slate, borderRadius: `0 ${R.m}px ${R.m}px 0`, fontFamily: FONTS.body, fontWeight: 700, fontSize: Math.round(h * 0.4), color: T.light, lineHeight: 1}}>
			{role}
		</div>
	</div>
);

/** Absolute row: children laid out left to right from (x, y), or right to left from `right`. */
export const Row: React.FC<{x?: number; right?: number; y: number; gap?: number; frameW: number; children: React.ReactNode}> = ({x, right, y, gap = 10, frameW, children}) => (
	<div style={{position: 'absolute', top: y, left: x, right: right === undefined ? undefined : frameW - right, display: 'flex', alignItems: 'flex-start', gap}}>{children}</div>
);
