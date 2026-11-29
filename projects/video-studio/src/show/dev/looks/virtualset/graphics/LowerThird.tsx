/**
 * The lower third of the virtual set. Three rows, left-aligned on one edge (geometry: lanes.ts):
 *   1. the topic tab, and DEVELOPING with its "as of" time when the story is developing;
 *   2. the headline on an off-white plate;
 *   3. the source line (under every fact card).
 * It lies on the desk front in landscape and between the story picture and the anchors in a Short, so it never sits
 * on the story object and never inside a face's clear zone. Plain rectangles on one left edge: no chevrons, swooshes
 * or any shape borrowed from a real programme.
 *
 * Headlines keep one size range: a one-line headline is at most `maxSize`; a two-line one is set as large as the
 * plate allows (line height 1.0), which in landscape is 47 px against 52, so the size no longer jumps between stories.
 *
 * `captions` (landscape, when burned-in captions are on): the three rows collapse to ONE (topic tab, DEVELOPING,
 * source line) and the caption plate takes the rest of the lane (lanes.ts CAPTION_LANE).
 */
import React from 'react';
import {FONTS} from '../../../../../brand/fonts';
import {OUTLINE, R, T} from '../../../../studios/virtualset/tokens';
import {ROW_GAP, thirdRows, type ThirdSpec} from '../../../../studios/virtualset/graphics/lanes';
import {DevelopingBadge, fitSize, KickerTab, SourceLine, textWidth} from './parts';

export type LowerThirdProps = {
	spec: ThirdSpec;
	kicker: string;
	asOf: string | null;
	lines: string[];
	source: string;
	captions?: boolean;
};

const PAD_X = 28;
const MIN_W = 620;

export const LowerThird: React.FC<LowerThirdProps> = ({spec, kicker, asOf, lines, source, captions = false}) => {
	const rows = thirdRows(spec);
	const {x, w} = spec;
	const h = spec.plateH;
	const avail = w - 2 * OUTLINE - 2 * PAD_X;
	const tracking = -0.005;
	const two = lines.length > 1;
	const lh = two ? 1.0 : 1.1;
	const byHeight = Math.floor((h - 2 * OUTLINE - (two ? 10 : 14)) / (lines.length * lh));
	const size = Math.min(fitSize(lines, FONTS.heading, 900, spec.maxSize, avail, tracking), byHeight);
	const widest = Math.max(...lines.map((l) => textWidth(l, FONTS.heading, 900, size, tracking)));
	const plateW = spec.fill ? w : Math.min(w, Math.max(MIN_W, Math.ceil(widest) + 2 * PAD_X + 2 * OUTLINE));
	return (
		<div data-part="lowerThird">
			<div style={{position: 'absolute', left: x, top: rows.kicker.y, display: 'flex', alignItems: 'center', gap: 10}}>
				<KickerTab label={kicker} h={spec.kickerH} />
				{asOf ? <DevelopingBadge asOf={asOf} h={spec.kickerH} /> : null}
				{captions ? <SourceLine text={source} h={spec.sourceH} /> : null}
			</div>
			{captions ? null : (
				<>
					<div style={{position: 'absolute', left: x, top: rows.plate.y, width: plateW, height: h, boxSizing: 'border-box', backgroundColor: T.light, border: `${OUTLINE}px solid ${T.ink}`, borderRadius: R.m, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: `0 ${PAD_X}px ${two ? 4 : 0}px`}}>
						{lines.map((line) => (
							<div key={line} style={{fontFamily: FONTS.heading, fontWeight: 900, fontSize: size, lineHeight: lh, letterSpacing: `${tracking}em`, color: T.ink, whiteSpace: 'nowrap'}}>
								{line}
							</div>
						))}
					</div>
					<div style={{position: 'absolute', top: rows.plate.y + h + ROW_GAP, left: spec.sourceAlign === 'left' ? x : undefined, right: spec.sourceAlign === 'right' ? `calc(100% - ${x + plateW}px)` : undefined, display: 'flex'}}>
						<SourceLine text={source} h={spec.sourceH} maxW={spec.sourceMaxW} />
					</div>
				</>
			)}
		</div>
	);
};
