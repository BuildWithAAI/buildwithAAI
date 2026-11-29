/**
 * The story graphic of the virtual set: the open part of the wall becomes the graphic. One off-white wall panel with
 * the house outline and a slate title strip, a "how it worked" chain of three or four concept nodes read left to
 * right (the show's own diagram icons and arrows, src/show/diagram/icons.tsx, read-only), and the source line directly
 * under the panel. While it is up, the story object steps back (<StoryBackdrop hero={false}/>), so the picture never
 * fights the card. Concept-level only: no code, addresses or step-by-step instructions (owner rule).
 *
 * Each link label sits in the gap between two icons, right on top of the arrow it describes (one or two short
 * lines, bottom-aligned to the arrow), so it reads as the arrow's label and never as a caption of an icon.
 */
import React from 'react';
import type {DiagramKind} from '../../../../types';
import {Arrow, DiagramIcon} from '../../../../diagram/icons';
import {FONTS} from '../../../../../brand/fonts';
import {OUTLINE, R, T} from '../../../../studios/virtualset/tokens';
import {fitSize, SourceLine} from './parts';

export type StoryWallProps = {
	box: {x: number; y: number; w: number; h: number};
	title: string;
	note: string;
	kinds: DiagramKind[];
	nodes: string[][];
	/** One label per arrow, as one or two short lines. */
	links: string[][];
	source: string;
};

const HEAD = 76;
const ICON_MAX = 116;
const ARROW_PAD = 14;
const LINK_LH = 1.12;
const NODE_LH = 1.14;

export const StoryWall: React.FC<StoryWallProps> = ({box, title, note, kinds, nodes, links, source}) => {
	const n = kinds.length;
	const inner = {x: box.x + OUTLINE + 20, w: box.w - 2 * OUTLINE - 40};
	const pitch = inner.w / n;
	const icon = Math.min(ICON_MAX, pitch * 0.5);
	const gap = pitch - icon;
	const cx = (i: number) => inner.x + pitch * (i + 0.5);
	const labelSize = Math.min(...nodes.map((lines) => fitSize(lines, FONTS.heading, 800, 36, pitch - 20)));
	const linkSize = Math.min(...links.map((lines) => fitSize(lines, FONTS.body, 700, 28, gap - 10)));
	// the group (link labels over the arrows, icons, node labels) is centred in the panel under the title strip
	const linkRise = Math.max(0, Math.max(...links.map((l) => l.length)) * linkSize * LINK_LH + ARROW_PAD - icon / 2);
	const nodeH = Math.max(...nodes.map((l) => l.length)) * labelSize * NODE_LH;
	const groupH = linkRise + icon + 18 + nodeH;
	const top = box.y + HEAD + (box.h - HEAD - OUTLINE - groupH) / 2 + linkRise;
	const arrowY = top + icon / 2;
	return (
		<div data-part="storyWall">
			<div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, boxSizing: 'border-box', backgroundColor: T.light, border: `${OUTLINE}px solid ${T.ink}`, borderRadius: R.l, overflow: 'hidden'}}>
				<div style={{position: 'absolute', left: 0, top: 0, width: '100%', height: HEAD - OUTLINE, backgroundColor: T.slate, borderBottom: `${OUTLINE}px solid ${T.ink}`, display: 'flex', alignItems: 'center', padding: '0 26px', boxSizing: 'content-box'}}>
					<div style={{width: 16, height: 16, backgroundColor: T.teal, borderRadius: R.s, flex: 'none', marginRight: 18}} />
					<div style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: 38, color: T.light, lineHeight: 1, whiteSpace: 'nowrap'}}>{title}</div>
					<div style={{marginLeft: 'auto', paddingRight: 52, fontFamily: FONTS.body, fontWeight: 600, fontSize: 24, color: T.silver, lineHeight: 1, whiteSpace: 'nowrap'}}>{note}</div>
				</div>
			</div>
			<svg width="100%" height="100%" style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
				{kinds.slice(0, -1).map((_, i) => (
					<Arrow key={`a${i}`} x1={cx(i) + icon / 2 + 12} y1={arrowY} x2={cx(i + 1) - icon / 2 - 12} y2={arrowY} />
				))}
				{kinds.map((kind, i) => (
					<DiagramIcon key={`i${i}`} kind={kind} x={cx(i) - icon / 2} y={top} size={icon} />
				))}
			</svg>
			{links.map((lines, i) => (
				<div key={`l${i}`} style={{position: 'absolute', left: cx(i) + icon / 2, bottom: `calc(100% - ${arrowY - ARROW_PAD}px)`, width: gap, textAlign: 'center', fontFamily: FONTS.body, fontWeight: 700, fontSize: linkSize, lineHeight: LINK_LH, color: T.inkMuted, whiteSpace: 'nowrap'}}>
					{lines.map((l) => (
						<div key={l}>{l}</div>
					))}
				</div>
			))}
			{nodes.map((lines, i) => (
				<div key={`n${i}`} style={{position: 'absolute', left: cx(i) - pitch / 2, top: top + icon + 18, width: pitch, textAlign: 'center', fontFamily: FONTS.heading, fontWeight: 800, fontSize: labelSize, lineHeight: NODE_LH, color: T.ink, whiteSpace: 'nowrap'}}>
					{lines.map((l) => (
						<div key={l}>{l}</div>
					))}
				</div>
			))}
			<div style={{position: 'absolute', left: box.x, top: box.y + box.h + 10, display: 'flex'}}>
				<SourceLine text={source} />
			</div>
		</div>
	);
};
