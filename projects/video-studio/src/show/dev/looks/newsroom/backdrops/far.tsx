/**
 * <FarLayer/>: draws the far layer of a backdrop from its data (backdrops/farData.ts). Flat silhouettes in ONE tone,
 * the background's shadow grey, with cut-outs in the sky colour; no outline, no gradient, no opacity. This is the
 * recorded exception to SL4's "near-black outline on every prop": the far layer is the distant plane of a picture on
 * the wall, not a prop, and an outline there would put high-contrast edges behind the anchors (CV4c).
 */
import React from 'react';
import {useUid} from '../../../../set/shapes';
import type {Rect} from '../studio';
import {N} from '../tokens';
import type {FarShape} from './farData';
import {rr} from './kit';

const TONE = N.bgShade;
const SKY = N.offWhite;

const shieldPath = (cx: number, y: number, w: number, h: number): string =>
	`M ${cx} ${y} L ${cx + w / 2} ${y + h * 0.13} V ${y + h * 0.45} C ${cx + w / 2} ${y + h * 0.72} ${cx + w * 0.27} ${y + h * 0.9} ${cx} ${y + h} C ${cx - w * 0.27} ${y + h * 0.9} ${cx - w / 2} ${y + h * 0.72} ${cx - w / 2} ${y + h * 0.45} V ${y + h * 0.13} Z`;

const Shape: React.FC<{s: FarShape}> = ({s}) => {
	switch (s.t) {
		case 'rect': {
			const fill = s.sky ? SKY : TONE;
			const d = rr(s.x, s.y, s.w, s.h, s.r);
			return s.rot ? <path d={d} fill={fill} transform={`rotate(${s.rot} ${s.x + s.w / 2} ${s.y + s.h / 2})`} /> : <path d={d} fill={fill} />;
		}
		case 'disc':
			return <circle cx={s.x} cy={s.y} r={s.r} fill={s.sky ? SKY : TONE} />;
		case 'ring':
			return <circle cx={s.x} cy={s.y} r={s.r} fill="none" stroke={TONE} strokeWidth={s.w} />;
		case 'bar':
			return <path d={`M ${s.x1} ${s.y1} L ${s.x2} ${s.y2}`} fill="none" stroke={s.sky ? SKY : TONE} strokeWidth={s.w} strokeLinecap="round" />;
		case 'shield':
			return <path d={shieldPath(s.x, s.y, s.w, s.h)} fill={TONE} />;
		case 'arch': {
			const r = (s.w - s.th) / 2;
			return <path d={`M ${s.x - r} ${s.y} V ${s.y - s.h} A ${r} ${r} 0 0 1 ${s.x + r} ${s.y - s.h} V ${s.y}`} fill="none" stroke={TONE} strokeWidth={s.th} />;
		}
	}
};

export const FarLayer: React.FC<{shapes: FarShape[]; clips: Rect[]}> = ({shapes, clips}) => {
	const id = useUid('far');
	const body = shapes.map((s, i) => <Shape key={i} s={s} />);
	return (
		<g data-part="far">
			<clipPath id={id}>
				{clips.map((c, i) => (
					<rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} />
				))}
			</clipPath>
			<g clipPath={`url(#${id})`}>{body}</g>
		</g>
	);
};
