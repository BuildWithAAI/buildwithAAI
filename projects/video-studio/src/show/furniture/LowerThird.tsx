/**
 * The lower third of a news headline scene (D9, D19, F3, F6, F7): the tag tier (landscape only: topic tag and the
 * DEVELOPING tab, sitting on the plate), the headline plate and its source tier, stacked from the slot's edge.
 *  - The plate tries one line (landscape 46 -> 40 px, vertical 54 -> 48 px) and otherwise takes two lines (38 -> 36 px,
 *    vertical 54 -> 42 px). The two-line fit goes through useFit, so a title that cannot fit throws (headline.long).
 *  - The plate and the source wipe in together at `enterAt` (local frame): a headline never shows without its source.
 *    The tag tier is static, so the tag and DEVELOPING are on every frame.
 *  - onLight: slate plate, off-white text. onDark: off-white plate, ink text.
 */
import React, {useMemo} from 'react';
import type {Format, Lang} from '../types';
import type {DevelopingText, FurnitureTone, LowerThirdSlot} from '../studio/types';
import {G, OUTLINE, R} from '../graphics/theme';
import {t, useFit, type TextSpec} from '../graphics/text';
import {enter} from '../graphics/parts';
import {fitText, prepText} from '../../episode/text/fit';
import {measureFor} from '../../episode/text/measure';
import {fontFor, lineFactor} from '../../episode/i18n/fonts';
import {UNSPACED} from '../../episode/markup';
import {DevelopingTabAt, useDevelopingFit} from './DevelopingTab';
import {ROW_GAP, TopicTagAt, useTagFit} from './TagRow';
import {SourceTier, sourceText} from './SourceTier';
import {FURNITURE_ROWS, lowerThirdLayout, PLATE_WIPE, tagTierH} from './rules';

const PAD = 28; // plate side inset
const PLATE: Record<Format, {one: TextSpec; two: TextSpec}> = {
	landscape: {one: t('heading', 800, 46, 40, 1, 1.1), two: t('heading', 800, 38, 36, 2, 1.1, {balance: true})},
	vertical: {one: t('heading', 800, 54, 48, 1, 1.1), two: t('heading', 800, 54, 42, 2, 1.1, {balance: true})},
};

/** True when the title fits the plate on one line (a trial fit that never throws; the drawn fit is useFit's). */
const useFitsOneLine = (text: string, spec: TextSpec, lang: Lang, w: number, h: number): boolean => {
	const font = fontFor(lang, spec.role, spec.weight);
	return useMemo(() => {
		const r = fitText(
			prepText(text, spec, lang),
			{maxWidth: w, maxHeight: h, maxSize: spec.maxSize, minSize: spec.minSize, maxLines: 1, lineHeight: spec.lineHeight * lineFactor(lang), unspaced: UNSPACED.has(lang), lang},
			measureFor(font),
		);
		return !r.overflow && r.lines.length <= 1;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [text, lang, w, h, spec.maxSize, spec.minSize, spec.lineHeight, font.fontFamily, font.fontWeight]);
};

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
	const one = useFitsOneLine(headline.text, PLATE[format].one, lang, textW, H.plate1 - 2 * OUTLINE);
	const oneFit = useFit(one ? headline.text : '', PLATE[format].one, lang, textW, H.plate1 - 2 * OUTLINE, 'lower-third headline');
	const twoFit = useFit(one ? '' : headline.text, PLATE[format].two, lang, textW, H.plate2 - 2 * OUTLINE, 'lower-third headline');
	const fit = one ? oneFit : twoFit;
	const dev = useDevelopingFit(format === 'landscape' ? developing : null, lang, slot.maxW);
	const tagFit = useTagFit(format === 'landscape' ? tag : null, format, lang, slot.maxW - (dev ? dev.w + ROW_GAP : 0));
	const rows = lowerThirdLayout(slot, one ? 1 : 2, tagTierH(format, !!tagFit, !!dev), format);
	const font = fontFor(lang, 'heading', 800);
	const c = plateColors(tone);
	const p = enterAt === null ? 1 : enter(local, enterAt, PLATE_WIPE);
	const clip: React.CSSProperties = p >= 1 ? {} : {clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`};
	const lh = fit.fontSize * fit.lineHeight;
	const plateW = Math.ceil(fit.width) + 2 * PAD;
	const tier = rows.tier;
	return (
		<>
			{tier && tagFit ? <TopicTagAt fit={tagFit} x={tier.x} y={tier.y + tier.h - tagFit.h} tone={tone} lang={lang} /> : null}
			{tier && dev ? <DevelopingTabAt fit={dev} x={tier.x + (tagFit ? tagFit.w + ROW_GAP : 0)} y={tier.y + tier.h - dev.h} lang={lang} /> : null}
			{p > 0 ? (
				<>
					<div data-news="headline" style={{position: 'absolute', left: rows.plate.x, top: rows.plate.y, width: plateW, height: rows.plate.h, ...clip}}>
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
