/**
 * The lower third of a news headline scene (D9, D19, F3, F6, F7): the tag tier (landscape only: topic tag and the
 * DEVELOPING tab, sitting on the plate), the headline plate and its source tier, stacked from the slot's edge.
 *  - The plate tries one line (landscape 46 -> 40 px, vertical 54 px, F6) and otherwise takes two lines (38 -> 36 px,
 *    vertical 54 -> 42 px). The two-line fit goes through useFit, so a title that cannot fit throws (headline.long).
 *  - The plate and the source glide in together at `enterAt` (local frame): a headline never shows without its source.
 *    The tag tier is static, so the tag and DEVELOPING are on every frame.
 *  - onLight: slate plate, off-white text. onDark: off-white plate, ink text.
 */
import React from 'react';
import type {Format, Lang} from '../types';
import type {DevelopingText, FurnitureTone, LowerThirdSlot} from '../studio/types';
import {G, OUTLINE, R} from '../graphics/theme';
import {useFit} from '../graphics/text';
import {enter} from '../graphics/parts';
import {REVEAL_RISE} from '../graphics/reveal';
import {fontFor} from '../../episode/i18n/fonts';
import {DevelopingTabAt, useDevelopingFit} from './DevelopingTab';
import {ROW_GAP, TopicTagAt, useTagFit} from './TagRow';
import {SourceTier, sourceText} from './SourceTier';
import {FURNITURE_ROWS, lowerThirdLayout, PLATE_WIPE, tagRowLayout, tagTierH} from './rules';
import {useFits} from './trialFit';
import {PLATE, PLATE_PAD} from './headlineFit';

// the plate's inset and text specs are shared with validation (headlineFit.ts: headline.overflow)
const PAD = PLATE_PAD;

export const plateColors = (tone: FurnitureTone): {fill: string; text: string} => (tone === 'onLight' ? {fill: G.slate, text: G.onDark} : {fill: G.card, text: G.ink});

export const LowerThird: React.FC<{
	slot: LowerThirdSlot;
	tag: string | null; // drawn in the tag tier (landscape)
	developing: DevelopingText | null; // drawn in the tag tier (landscape)
	headline: {text: string; publishers: string[]};
	sourceLabel: string;
	tone: FurnitureTone;
	format: Format;
	lang: Lang;
	local: number; // frames since the scene started
	enterAt: number | null; // null: static
}> = ({slot, tag, developing, headline, sourceLabel, tone, format, lang, local, enterAt}) => {
	const H = FURNITURE_ROWS[format];
	const textW = slot.maxW - 2 * PAD;
	const one = useFits(headline.text, PLATE[format].one, lang, textW, H.plate1 - 2 * OUTLINE);
	const oneFit = useFit(one ? headline.text : '', PLATE[format].one, lang, textW, H.plate1 - 2 * OUTLINE, 'lower-third headline');
	const twoFit = useFit(one ? '' : headline.text, PLATE[format].two, lang, textW, H.plate2 - 2 * OUTLINE, 'lower-third headline');
	const fit = one ? oneFit : twoFit;
	const dev = useDevelopingFit(format === 'landscape' ? developing : null, lang, slot.maxW);
	const tagFit = useTagFit(format === 'landscape' ? tag : null, format, lang, slot.maxW - (dev ? dev.w + ROW_GAP : 0));
	const rows = lowerThirdLayout(slot, one ? 1 : 2, tagTierH(format, !!tagFit, !!dev), format);
	const font = fontFor(lang, 'heading', 800);
	const c = plateColors(tone);
	const p = enterAt === null ? 1 : enter(local, enterAt, PLATE_WIPE);
	// the plate and its source glide REVEAL_RISE px sideways into place together, whole and with their text, toward the
	// edge they hug (C3: a wipe cut glyphs mid-line; a rise from below met the review badge row under the ops desk's)
	const right = slot.align === 'right';
	const clip: React.CSSProperties = p >= 1 ? {} : {transform: `translateX(${Math.round((1 - p) * REVEAL_RISE * (right ? -1 : 1))}px)`};
	const lh = fit.fontSize * fit.lineHeight;
	const plateW = Math.ceil(fit.width) + 2 * PAD;
	const tier = rows.tier;
	// the tier is laid out as a tag row from the aligned edge (tag, then DEVELOPING), never stacked
	const at = tier ? tagRowLayout({x: right ? tier.x + tier.w : tier.x, y: tier.y, maxW: tier.w, align: right ? 'right' : 'left'}, format, tagFit ? tagFit.w : null, dev, false) : null;
	const plateX = right ? rows.plate.x + rows.plate.w - plateW : rows.plate.x;
	return (
		<>
			{tier && tagFit && at?.tag ? <TopicTagAt fit={tagFit} x={at.tag.x} y={dev ? tier.y : tier.y + tier.h - tagFit.h} tone={tone} lang={lang} /> : null}
			{tier && dev && at?.dev ? <DevelopingTabAt fit={dev} x={at.dev.x} y={tier.y + tier.h - dev.h} lang={lang} /> : null}
			{p > 0 ? (
				<>
					<div data-news="headline" style={{position: 'absolute', left: plateX, top: rows.plate.y, width: plateW, height: rows.plate.h, ...clip}}>
						<div style={{position: 'absolute', inset: 0, backgroundColor: c.fill, border: `${OUTLINE}px solid ${G.ink}`, borderRadius: R.m, boxSizing: 'border-box'}} />
						{fit.lines.map((line, i) => (
							<div
								key={i}
								style={{
									position: 'absolute',
									left: PAD,
									top: (rows.plate.h - fit.lines.length * lh) / 2 + i * lh,
									height: lh,
									lineHeight: `${lh}px`,
									fontFamily: font.fontFamily,
									fontWeight: font.fontWeight,
									fontSize: fit.fontSize,
									color: c.text,
									whiteSpace: 'pre',
								}}
							>
								{line}
							</div>
						))}
					</div>
					<SourceTier text={sourceText(sourceLabel, headline.publishers)} box={rows.source} align={slot.sourceAlign} tone={tone} format={format} lang={lang} style={clip} />
				</>
			) : null}
		</>
	);
};
