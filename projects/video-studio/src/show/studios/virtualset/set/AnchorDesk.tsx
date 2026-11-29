/**
 * The anchor desk of the virtual set, in STAGE UNITS (the show's units: desk top at y -545, Zoo at x 0). The only
 * furniture in front of the wall: a slim silver top seen slightly from above, a slate edge with one thin teal inlay
 * (decoration only, ART_GUIDE CV5) and a plain slate front that carries the lower third.
 *
 * Contact shadows (CV4a, LS4): where each anchor meets the desk, one flat ellipse in the desk's shadow tone lies on
 * the top, clipped to it. Badger's off-white chest would otherwise meet the light top by outline alone.
 * No podcast microphones: this is a news desk. A few sheets of paper lie in front of Zoo.
 */
import React from 'react';
import {LINE} from '../../../../characters/palette';
import {STAGE} from '../../../layout/stage';
import {useUid} from '../../../set/shapes';
import {DESK_GEOMETRY} from '../cameras';
import {T} from '../tokens';
import {poly, rect, Shape} from '../draw';

/** The desk in stage units: `top` is the back edge of the top (-545), `surface` its depth as the camera sees it, `edge` the slate edge under it. */
export const DESK = {top: STAGE.landscape.deskTop, ...DESK_GEOMETRY} as const;

/**
 * `frontH`: the slate front's height under its edge (stage units). A Short (C2 repair 2) ends it about 160 px under
 * the desk line and lets the studio floor (the ground tone) run on below, so no deep dark slab fills the frame's foot.
 */
export const AnchorDesk: React.FC<{x0: number; x1: number; zoo: boolean; badgerX: number | null; papers?: boolean; frontH?: number}> = ({x0, x1, zoo, badgerX, papers = true, frontH = 900}) => {
	const clip = useUid('vsdesk');
	const y = DESK.top;
	const w = x1 - x0;
	const sw = LINE.width;
	return (
		<g data-part="anchorDesk">
			{/* the front, the edge, then the top */}
			{frontH < 900 ? <Shape d={rect(x0, y + DESK.surface + DESK.edge - 4 + frontH, w, 900)} fill={T.ground} sw={sw} /> : null}
			<Shape d={rect(x0, y + DESK.surface + DESK.edge - 4, w, frontH)} fill={T.slate} sw={sw} />
			<Shape d={rect(x0, y + DESK.surface - 2, w, DESK.edge + 2)} fill={T.slate} sw={sw} />
			{/* low in the edge: more than one head width under Badger's chin, so no saturated colour enters his clear zone (CV4c) */}
			<rect x={x0} y={y + DESK.surface + DESK.edge - DESK.inlay - 5} width={w} height={DESK.inlay} fill={T.teal} />
			<path d={rect(x0, y, w, DESK.surface)} fill={T.silver} />
			<clipPath id={clip}>
				<path d={rect(x0, y, w, DESK.surface)} />
			</clipPath>
			<g clipPath={`url(#${clip})`}>
				{zoo ? <ellipse cx={0} cy={y + 4} rx={196} ry={22} fill={T.dusk} /> : null}
				{badgerX !== null ? <ellipse cx={badgerX} cy={y + 4} rx={132} ry={20} fill={T.dusk} /> : null}
			</g>
			{zoo && papers ? (
				<g data-part="papers">
					<Shape d={poly([[-58, y + 16], [50, y + 16], [62, y + 40], [-70, y + 40]])} fill={T.light} sw={LINE.detailWidth} />
					<Shape d={poly([[-44, y + 12], [64, y + 12], [78, y + 36], [-54, y + 36]])} fill={T.light} sw={LINE.detailWidth} />
				</g>
			) : null}
			<path d={rect(x0, y, w, DESK.surface)} fill="none" stroke={T.ink} strokeWidth={sw} strokeLinejoin="round" />
		</g>
	);
};
