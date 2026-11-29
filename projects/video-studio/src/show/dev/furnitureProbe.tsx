/**
 * T5b furniture width probe (dev only; SPEC §9, risk K1): one frame per case, each drawing the kit's TagRow,
 * DevelopingTab or LowerThird at one studio camera slot with the longest strings, in the case's language. useFit
 * throws when a text cannot fit at its 24 px floor, which fails that frame's render. After the fonts load, the frame
 * measures its data-news elements in the browser and logs one "FURNITURE_PROBE {json}" line for the runner
 * (furnitureProbe.ts). Its own Remotion entry (furnitureProbeIndex.ts), so ProbeRoot.tsx is not touched.
 */
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {AbsoluteFill, Composition, useCurrentFrame, useDelayRender} from 'remotion';
import type {Format, Lang} from '../types';
import type {DevelopingText, FurnitureTone, LowerThirdSlot, TagRowSlot} from '../studio/types';
import {G} from '../graphics/theme';
import {fontFor, loadLangFonts} from '../../episode/i18n/fonts';
import {measureFor} from '../../episode/text/measure';
import {PLATE_GLYPHS} from '../furniture/plateGlyphs';
import {TagRow} from '../furniture/TagRow';
import {DevelopingTab} from '../furniture/DevelopingTab';
import {LowerThird} from '../furniture/LowerThird';
import {SegmentTag, type Box} from '../graphics/parts';
import {ButtonChip} from '../scenes/cards';
import {RUNDOWN_MARK_MAXW, RundownMark, useMarkFit} from '../furniture/RundownMark';

const MarkCase: React.FC<{text: string; right: number; cy: number; lang: Lang}> = ({text, right, cy, lang}) => {
	const fit = useMarkFit(text, lang);
	return fit ? <RundownMark fit={fit} right={right} cy={cy} lang={lang} /> : null;
};

export type ProbeCase = {
	id: string; // studio/format/camera/slot
	format: Format;
	lang: Lang;
	tone: FurnitureTone;
	tag: string | null;
	developing: DevelopingText | null;
	sourceLabel: string;
	headline: {text: string; publishers: string[]} | null;
	tagRow?: TagRowSlot;
	lowerThird?: LowerThirdSlot;
	developingRight?: {right: number; y: number; maxW: number};
	segment?: {label: string; slot: {x: number; y: number; maxW: number}};
	/** The news sign-off button chip at its box (scenes/Desk.tsx), with a BUTTON_MAX_CHARS text. */
	chip?: {text: string; box: Box};
	/** The rundown card's developing marker (furniture/RundownMark.tsx), right edge at `right`. */
	mark?: {text: string; right: number; cy: number};
};

export type ProbeProps = {format: Format; cases: ProbeCase[]};

/** Bounding width (px) of the elements of one data-news kind, or of several kinds together. */
const widthOf = (root: HTMLElement, kinds: string[]): number | null => {
	const els = kinds.flatMap((k) => Array.from(root.querySelectorAll<HTMLElement>(`[data-news="${k}"]`)));
	if (!els.length) return null;
	const rs = els.map((e) => e.getBoundingClientRect());
	return Math.round(Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left)));
};

const segBox = (root: HTMLElement): DOMRect | null => {
	const el = root.querySelector<HTMLElement>('[data-news="segment"] > div');
	return el ? el.getBoundingClientRect() : null;
};

const rows = (root: HTMLElement, kinds: string[]): DOMRect[] => kinds.flatMap((k) => Array.from(root.querySelectorAll<HTMLElement>(`[data-news="${k}"]`)).map((e) => e.getBoundingClientRect()));

const Case: React.FC<{c: ProbeCase; format: Format; onDone: () => void}> = ({c, format, onDone}) => {
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const root = ref.current;
		if (!root) return;
		const plate = root.querySelector<HTMLElement>('[data-news="headline"]');
		const out = {
			id: c.id,
			lang: c.lang,
			// the segment tag's wrapper spans the frame; its drawn box is the tag inside it
			segment: c.segment ? {w: segBox(root)?.width ?? null, maxW: c.segment.slot.maxW} : null,
			row: c.tagRow && !c.segment ? {w: widthOf(root, c.developingRight ? ['tag'] : ['tag', 'developing']), maxW: c.tagRow.maxW} : null, // vertical: DEVELOPING is at the right, not in the row
			tier: c.lowerThird && format === 'landscape' ? {w: widthOf(root, ['tag', 'developing']), maxW: c.lowerThird.maxW} : null,
			plate: c.lowerThird ? {w: widthOf(root, ['headline']), maxW: c.lowerThird.maxW, h: plate ? Math.round(plate.getBoundingClientRect().height) : null} : null,
			source: c.lowerThird ? {w: widthOf(root, ['source']), maxW: c.lowerThird.sourceMaxW} : null,
			developingRight: c.developingRight ? {w: widthOf(root, ['developing']), maxW: c.developingRight.maxW} : null,
			chip: c.chip ? {w: widthOf(root, ['button']), maxW: c.chip.box.w} : null,
			mark: c.mark ? {w: widthOf(root, ['mark']), maxW: RUNDOWN_MARK_MAXW} : null,
			// a tag row is stacked when its tag and DEVELOPING tops differ (TagRowSlot.stack)
			stacked: !!c.tagRow && rows(root, ['tag']).length > 0 && rows(root, ['developing']).length > 0 && Math.round(rows(root, ['tag'])[0].top) !== Math.round(rows(root, ['developing'])[0].top),
			rects: Array.from(root.querySelectorAll<HTMLElement>('[data-news]')).map((e) => {
				const r = e.dataset.news === 'segment' ? (e.firstElementChild as HTMLElement).getBoundingClientRect() : e.getBoundingClientRect();
				return {kind: e.dataset.news ?? '', r: {x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height)}};
			}),
		};
		console.log(`FURNITURE_PROBE ${JSON.stringify(out)}`);
		onDone();
	}, [c, format, onDone]);
	return (
		<div ref={ref} style={{position: 'absolute', inset: 0}}>
			{c.segment ? (
				<div data-news="segment">
					<SegmentTag label={c.segment.label} x={c.segment.slot.x} y={c.segment.slot.y} maxW={c.segment.slot.maxW} lang={c.lang} at={-100} />
				</div>
			) : null}
			{c.chip ? <ButtonChip text={c.chip.text} box={c.chip.box} lang={c.lang} /> : null}
			{c.mark ? <MarkCase text={c.mark.text} right={c.mark.right} cy={c.mark.cy} lang={c.lang} /> : null}
			{c.tagRow && !c.segment && !c.chip && !c.mark ? <TagRow slot={c.tagRow} tag={c.tag} developing={c.developingRight ? null : c.developing} tone={c.tone} format={format} lang={c.lang} /> : null}
			{c.developingRight && c.developing ? <DevelopingTab dev={c.developing} right={c.developingRight.right} y={c.developingRight.y} maxW={c.developingRight.maxW} lang={c.lang} /> : null}
			{c.lowerThird && c.headline ? (
				<LowerThird
					slot={c.lowerThird}
					tag={c.tag}
					developing={c.developing}
					headline={c.headline}
					sourceLabel={c.sourceLabel}
					tone={c.tone}
					format={format}
					lang={c.lang}
					local={0}
					enterAt={null}
				/>
			) : null}
		</div>
	);
};

export const FurnitureProbe: React.FC<ProbeProps> = ({format, cases}) => {
	const frame = useCurrentFrame();
	const c = cases[frame];
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [fonts] = useState(() => delayRender('furniture probe fonts'));
	const [measured] = useState(() => delayRender('furniture probe measurement'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		if (!c) return;
		loadLangFonts(c.lang)
			.then(() => {
				setReady(true);
				continueRender(fonts);
			})
			.catch((err) => cancelRender(err));
	}, [c, fonts, continueRender, cancelRender]);
	if (!c) throw new Error(`furniture probe: no case at frame ${frame} (${cases.length} cases)`);
	const bg = c.tone === 'onLight' ? G.bg : G.ink;
	return <AbsoluteFill style={{backgroundColor: bg}}>{ready ? <Case c={c} format={format} onDone={() => continueRender(measured)} /> : null}</AbsoluteFill>;
};

/**
 * The plate face's glyph advances (furniture/headlineFit.ts): after the language's fonts load, every glyph of
 * PLATE_GLYPHS.chars measured at PLATE_GLYPHS.size with the browser's own metrics, logged as one GLYPH_PROBE line.
 */
export const GlyphProbe: React.FC<{lang: Lang}> = ({lang}) => {
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [handle] = useState(() => delayRender('glyph probe fonts'));
	useEffect(() => {
		loadLangFonts(lang)
			.then(() => {
				const m = measureFor(fontFor(lang, PLATE_GLYPHS.role, PLATE_GLYPHS.weight));
				const widths = Object.fromEntries(Array.from(PLATE_GLYPHS.chars).map((ch) => [ch, Math.round(m(ch, PLATE_GLYPHS.size) * 100) / 100]));
				console.log(`GLYPH_PROBE ${JSON.stringify({lang, family: fontFor(lang, PLATE_GLYPHS.role, PLATE_GLYPHS.weight).fontFamily, widths})}`);
				continueRender(handle);
			})
			.catch((err) => cancelRender(err));
	}, [lang, handle, continueRender, cancelRender]);
	return <AbsoluteFill style={{backgroundColor: G.bg}} />;
};

export const FurnitureProbeRoot: React.FC = () => (
	<>
		<Composition id="GlyphProbe" component={GlyphProbe} durationInFrames={1} fps={30} width={320} height={180} defaultProps={{lang: 'en' as Lang}} />
		<Composition
			id="FurnitureProbe"
			component={FurnitureProbe}
			durationInFrames={1}
			fps={30}
			width={1920}
			height={1080}
			defaultProps={{format: 'landscape' as Format, cases: [] as ProbeCase[]}}
			calculateMetadata={({props}) => ({durationInFrames: Math.max(1, props.cases.length)})}
		/>
		<Composition
			id="FurnitureProbeV"
			component={FurnitureProbe}
			durationInFrames={1}
			fps={30}
			width={1080}
			height={1920}
			defaultProps={{format: 'vertical' as Format, cases: [] as ProbeCase[]}}
			calculateMetadata={({props}) => ({durationInFrames: Math.max(1, props.cases.length)})}
		/>
	</>
);
