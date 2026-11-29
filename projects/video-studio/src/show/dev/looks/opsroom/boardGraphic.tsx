/**
 * A story graphic drawn ON the main board (stage units), in place of the story picture: "How it worked" as an
 * incident trace. The board is the card: the nodes run down one rail with the show's own diagram icons
 * (src/show/diagram/icons.tsx), each link is labelled, the footnote says "Simplified concept", and the source strip
 * sits on the board's ground line directly under the facts (owner rule: a fact card never appears without its source).
 * It is the only fact block and the only source strip on screen: the shot carries the compact story tag, not the
 * full lower third. A concept picture only: no code, addresses or steps anyone could follow.
 *
 * Sizes are stage units; `k` scales the whole trace (the full-frame board uses a larger k). In the anchor shot
 * (S 1.34) a node label is 39 px and a link label 29 px on screen. Labels are measured: one that is wider than
 * `box.w` goes to two balanced lines, and the source strip is as wide as its text.
 */
import React from 'react';
import {fontFor} from '../../../../episode/i18n/fonts';
import {measureFor} from '../../../../episode/text/measure';
import {DiagramIcon} from '../../../diagram/icons';
import {C, DW, RS, SW} from '../../../studios/opsroom/tokens';
import {F} from '../../../studios/opsroom/fonts';
import {Ln, P, rr, StrokeScaleProvider} from '../../../studios/opsroom/kit';
import {HOW_IT_WORKED} from './fixtures';

/** Top-left corner, the widest the trace may be, and the y of the ground line the source strip stands under. */
export type TraceBox = {x: number; y: number; w: number; ground: number};

const ICON = 72;
const PITCH = 100;
const ROWS0 = 62;
const LABEL = 29;
const SMALL = 22;
const GAP = 24;

/** One or two lines: the label as it is if it fits `w`, else broken at the space that balances the two lines best. */
const breakLabel = (label: string, w: number, measure: (s: string) => number): string[] => {
	if (measure(label) <= w) return [label];
	const words = label.split(' ');
	let best: string[] = [label];
	let bestW = Infinity;
	for (let i = 1; i < words.length; i++) {
		const a = words.slice(0, i).join(' ');
		const b = words.slice(i).join(' ');
		const m = Math.max(measure(a), measure(b));
		if (m < bestW) {
			bestW = m;
			best = [a, b];
		}
	}
	return best;
};

export const HowItWorkedBoard: React.FC<{box: TraceBox; k?: number}> = ({box, k = 1}) => {
	const g = HOW_IT_WORKED;
	const heading = measureFor(fontFor('en', 'heading', 800));
	const title = measureFor(fontFor('en', 'heading', 900));
	const body = measureFor(fontFor('en', 'body', 700));
	const src = `Source: ${g.sources.join(' · ')}`;
	const labelW = box.w / k - ICON - GAP;
	const titleW = 46 + title(g.title, 26) + 22;
	const srcW = body(src, SMALL) + 2 * 16;
	return (
		// outlines keep the set's weight at any k (the icons draw a 4-unit outline at any size, so they are drawn k times
		// larger and scaled back)
		<StrokeScaleProvider value={1 / k}>
			<g data-part="howItWorked">
				<g transform={`translate(${box.x} ${box.y}) scale(${k})`}>
					{/* title tab and footnote */}
					<P d={rr(0, 0, titleW, 48, RS.m)} fill={C.slate} />
					<circle cx={26} cy={24} r={8} fill={C.teal} stroke={C.ink} strokeWidth={DW / k} />
					<text x={46} y={25} dominantBaseline="central" fontFamily={F.heading} fontWeight={900} fontSize={26} fill={C.offWhite}>
						{g.title}
					</text>
					<text x={titleW + 20} y={25} dominantBaseline="central" fontFamily={F.body} fontWeight={600} fontSize={SMALL} fill={C.inkMuted}>
						{g.note}
					</text>
					{g.nodes.map((n, i) => {
						const y = ROWS0 + i * PITCH;
						const lines = breakLabel(n.label, labelW, (s) => heading(s, LABEL));
						const lh = LABEL * 1.1;
						return (
							<g key={n.label}>
								<g transform={`translate(0 ${y}) scale(${1 / k})`}>
									<DiagramIcon kind={n.icon} x={0} y={0} size={ICON * k} />
								</g>
								{lines.map((l, j) => (
									<text key={l} x={ICON + GAP} y={y + ICON / 2 + 1 + (j - (lines.length - 1) / 2) * lh} dominantBaseline="central" fontFamily={F.heading} fontWeight={800} fontSize={LABEL} fill={C.ink}>
										{l}
									</text>
								))}
								{n.link ? (
									<>
										<Ln d={`M ${ICON / 2} ${y + ICON + 3} V ${y + ICON + 12}`} w={5} />
										<path d={`M ${ICON / 2 - 8} ${y + ICON + 11} H ${ICON / 2 + 8} L ${ICON / 2} ${y + ICON + 23} Z`} fill={C.ink} stroke={C.ink} strokeWidth={DW} strokeLinejoin="round" />
										<text x={ICON + GAP} y={y + ICON + 14.5} dominantBaseline="central" fontFamily={F.body} fontWeight={600} fontSize={SMALL} fill={C.inkMuted}>
											{n.link}
										</text>
									</>
								) : null}
							</g>
						);
					})}
				</g>
				{/* the source strip stands on the ground line under the trace */}
				<g transform={`translate(${box.x} ${box.ground + 11 * k}) scale(${k})`}>
					<P d={rr(0, 0, srcW, 38, RS.m)} fill={C.slate} sw={SW} />
					<text x={16} y={20} dominantBaseline="central" fontFamily={F.body} fontWeight={700} fontSize={SMALL} fill={C.offWhite}>
						{src}
					</text>
				</g>
			</g>
		</StrokeScaleProvider>
	);
};

/** The trace's height above its ground line, in the trace's own units (title tab to the last icon). */
export const TRACE_HEIGHT = ROWS0 + 3 * PITCH + ICON;
