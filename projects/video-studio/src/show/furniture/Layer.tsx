/**
 * The news furniture layer (F0): rendered ONCE in ShowBody, after the scene Sequences and before captions and review
 * badges, outside every TransitionIn, so nothing slides or fades with a scene and no frame shows two tag rows or two
 * DEVELOPING tabs. It reads the global frame and draws what placementAt (rules.ts) decides; podcast mode draws nothing.
 * Every element carries data-news="tag|developing|headline|source" for the DOM checks (F8); the segment tag is the
 * scene's own (cards.tsx HeaderRow, data-news="segment"), so it enters with its card.
 */
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import type {ShowStoryboard} from '../types';
import type {PlannedScene, Staged} from '../studio/types';
import {spanAt} from '../timing';
import {showLabel} from '../ui';
import {developingSite, placementAt, tagSite} from './rules';
import {TagRow} from './TagRow';
import {LowerThird} from './LowerThird';
import {DevelopingTab} from './DevelopingTab';

export const FurnitureLayer: React.FC<{
	sb: ShowStoryboard;
	staged: Staged;
	planned: PlannedScene[]; // parallel to staged.spans (ScenePlan satisfies PlannedScene)
	captions: boolean; // burned-in captions are on (landscape: the lower third collapses, F4)
}> = ({sb, staged, planned, captions}) => {
	const frame = useCurrentFrame();
	const p = placementAt(sb, staged, planned, frame, captions);
	if (!p) return null;
	const span = spanAt(staged.spans, frame);
	if (!span) return null;
	const k = staged.spans.indexOf(span);
	const format = planned[k].cam.format;
	const lang = sb.lang;
	const dev = developingSite(p);
	const tag = tagSite(p);
	return (
		<AbsoluteFill style={{pointerEvents: 'none'}}>
			{p.mode === 'lowerThird' && p.lowerThird && p.headline ? (
				<LowerThird
					slot={p.lowerThird}
					tag={tag === 'tagTier' ? p.tag : null}
					developing={dev === 'tagTier' ? p.developing : null}
					headline={p.headline}
					sourceLabel={showLabel(sb, 'source')}
					tone={p.tone}
					format={format}
					lang={lang}
					local={frame - span.from}
					enterAt={p.plateEnterAt}
				/>
			) : null}
			{p.tagRow ? <TagRow slot={p.tagRow} tag={tag === 'tagRow' ? p.tag : null} developing={dev === 'tagRow' ? p.developing : null} tone={p.tone} format={format} lang={lang} /> : null}
			{dev === 'right' && p.developing && p.developingRight ? <DevelopingTab dev={p.developing} right={p.developingRight.right} y={p.developingRight.y} maxW={p.developingRight.maxW} lang={lang} /> : null}
		</AbsoluteFill>
	);
};
