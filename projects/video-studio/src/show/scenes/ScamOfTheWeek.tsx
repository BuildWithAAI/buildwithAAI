/**
 * ScamOfTheWeek: the week's scam pattern as a "case file": its name, then up to three rows (how it works, the tell,
 * the fix), each landing on the words that say it. Landscape podcast: a full-frame card; news: hosted beside Zoo (C3).
 * Vertical: the card over the two-shot (a news Short: the full card on the board).
 * The rows hold concepts and defences, never the attacker's steps (claim gate R5; validate.ts concept guard).
 */
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {boxesOf, CardIn, cardFrom, SceneSource, SceneStage, type SceneCtx} from './common';
import {HeaderRow, headerSpace, PanelCard, Pill} from './cards';
import {str} from '../segments';
import {FitText, t, useFit} from '../graphics/text';
import {enter, enterShown, revealStyle, SegmentTag} from '../graphics/parts';
import {planRunAt} from '../perf/plan';
import {G} from '../graphics/theme';
import {showLabel, type ShowUiKey} from '../ui';
import {AlertGlyph, MessageGlyph, ShieldCheck} from '../graphics/glyphs';

const ROWS: Array<{key: 'how' | 'tell' | 'fix'; label: ShowUiKey}> = [
	{key: 'how', label: 'howItWorks'},
	{key: 'tell', label: 'tell'},
	{key: 'fix', label: 'fix'},
];

export const ScamOfTheWeek: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	// C3: news, landscape: a hosted beat (the card over the studio beside Zoo), not a full-frame slide
	if (ctx.staged.news && ctx.format === 'landscape' && !ctx.cam.full) return <HostedScam ctx={ctx} />;
	return <ScamCard ctx={ctx} />;
};

const GLYPHS = {how: MessageGlyph, tell: AlertGlyph, fix: ShieldCheck} as const;

/**
 * The hosted Scam of the Week (news, landscape): the segment's name is the card's own header strip (so it is not a
 * second label beside the SCAM WATCH tag in the tag row), then the scam's name, then its three parts stacked, each with
 * a flat glyph and its label, rising in as Zoo reads it.
 */
const HostedScam: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const {sc, sb, lang, format} = ctx;
	const frame = useCurrentFrame();
	const card = boxesOf(ctx).card!;
	const r = ctx.plan.scenes[ctx.k].reveals;
	const head = headerSpace(showLabel(sb, 'scamOfTheWeek'), format);
	const pad = 28;
	const glyph = 76;
	const gap = 22;
	const rows = ROWS.map((row) => ({...row, text: str(sc, row.key)})).filter((x): x is typeof x & {text: string} => !!x.text);
	const titleSpec = t('heading', 900, 50, 34, 2, 1.06, {balance: true});
	const title = useFit(str(sc, 'title') ?? '', titleSpec, lang, card.w - 2 * pad, 112, `${sc.id} scam title`);
	const titleH = Math.ceil(title.height);
	const top = card.y + head + pad;
	const rowsTop = top + titleH + 22;
	const rowH = (card.y + card.h - pad - rowsTop) / Math.max(1, rows.length);
	const textX = card.x + pad + glyph + gap;
	const textW = card.x + card.w - pad - textX;
	const bodySpec = t('body', 600, 32, 24, 2, 1.12);
	return (
		<>
			<SceneStage ctx={ctx} />
			{/* C4: the segment's name is the kicker from the first line, where the card's header strip lands (the card
			    waits for its first row, and 5 s showed only the wall); it gives way to the card on its first frame */}
			{ctx.segmentStart && frame < r.card && planRunAt(ctx.plan, ctx.k, frame).card ? (
				<SegmentTag label={showLabel(sb, 'scamOfTheWeek')} x={card.x} y={card.y} lang={lang} at={2} maxW={card.w} news from={cardFrom(ctx)} />
			) : null}
			<CardIn ctx={ctx} box={card} at={r.card}>
				<PanelCard box={card} title={showLabel(sb, 'scamOfTheWeek')} lang={lang} format={format}>
					<FitText text={str(sc, 'title') ?? ''} spec={titleSpec} lang={lang} box={{x: card.x + pad, y: top, w: card.w - 2 * pad, h: titleH}} color={G.ink} what={`${sc.id} scam title`} />
					{rows.map((row, i) => {
						const p = enter(frame, r.items[i] ?? r.card + 20 + i * 18, 8);
						if (!enterShown(frame, r.items[i] ?? r.card + 20 + i * 18, p, ctx.staged.news)) return null;
						const y = rowsTop + i * rowH;
						const Glyph = GLYPHS[row.key];
						return (
							<div key={row.key} style={{position: 'absolute', inset: 0, ...revealStyle(p, true)}}>
								<Glyph x={card.x + pad} y={y + (rowH - glyph) / 2} size={glyph} />
								<Pill text={showLabel(sb, row.label)} x={textX} y={y + 6} lang={lang} h={40} maxW={textW} tone="slate" />
								<FitText text={row.text} spec={bodySpec} lang={lang} box={{x: textX, y: y + 52, w: textW, h: rowH - 58}} color={G.ink} what={`${sc.id} scam ${row.key}`} />
							</div>
						);
					})}
				</PanelCard>
			</CardIn>
			<SceneSource ctx={ctx} />
		</>
	);
};

const ScamCard: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const {sc, sb, lang, format} = ctx;
	const frame = useCurrentFrame();
	const card = boxesOf(ctx).card!;
	const r = ctx.plan.scenes[ctx.k].reveals;
	const land = format === 'landscape';
	const pad = land ? 56 : 30;
	const rows = ROWS.map((row) => ({...row, text: str(sc, row.key)})).filter((x): x is typeof x & {text: string} => !!x.text);
	const titleSpec = land ? t('heading', 900, 88, 48, 2, 1.06, {balance: true}) : t('heading', 900, 50, 32, 2, 1.06, {balance: true});
	const title = useFit(str(sc, 'title') ?? '', titleSpec, lang, card.w - 2 * pad, land ? 210 : 116, `${sc.id} scam title`);
	const titleH = Math.ceil(title.height);
	// news, landscape: body text at 40 px (36 at least when it fits), the columns as tall as their longest text, and
	// the whole block centred in the full-screen card (one fit per row key, so the hook count never changes)
	const newsLand = ctx.staged.news && land;
	const colW = (card.w - 2 * pad - 2 * 48) / 3;
	const bodySpec = newsLand ? t('body', 600, 40, 28, 6, 1.2) : t('body', 600, 44, 28, 5, 1.2);
	const bodyMaxH = card.h - 2 * pad - titleH - 48 - 80;
	const fits = ROWS.map((row) => useFit(newsLand ? (str(sc, row.key) ?? '') : '', bodySpec, lang, colW, bodyMaxH, `${sc.id} scam ${row.key}`));
	const textH = Math.ceil(Math.max(0, ...fits.map((f, i) => (str(sc, ROWS[i].key) ? f.height : 0))));
	const rowsH = newsLand ? 80 + textH + 8 : land ? Math.min(360, card.h - 2 * pad - titleH - 40) : card.h - 2 * pad - titleH - 14;
	const blockH = titleH + (rows.length ? (land ? 48 : 14) + rowsH : 0);
	const top = card.y + pad + Math.max(0, (card.h - 2 * pad - blockH) / 2);
	const rowsTop = top + titleH + (land ? 48 : 14);
	return (
		<>
			<SceneStage ctx={ctx} />
			<CardIn ctx={ctx} box={card} at={r.card}>
				<PanelCard box={card} lang={lang} format={format}>
					<FitText text={str(sc, 'title') ?? ''} spec={titleSpec} lang={lang} box={{x: card.x + pad, y: top, w: card.w - 2 * pad, h: titleH}} color={G.ink} what={`${sc.id} scam title`} />
					{rows.map((row, i) => {
						const p = enter(frame, r.items[i] ?? r.card + 20 + i * 18, 8);
						if (!enterShown(frame, r.items[i] ?? r.card + 20 + i * 18, p, ctx.staged.news)) return null;
						const reveal = revealStyle(p, ctx.staged.news);
						if (land) {
							const x = card.x + pad + i * (colW + 48);
							return (
								<div key={row.key} style={{position: 'absolute', inset: 0, ...reveal}}>
									<Pill text={showLabel(sb, row.label)} x={x} y={rowsTop} lang={lang} h={56} maxW={colW} tone="slate" />
									<FitText text={row.text} spec={bodySpec} lang={lang} box={{x, y: rowsTop + 80, w: colW, h: rowsH - 80}} color={G.ink} what={`${sc.id} scam ${row.key}`} />
								</div>
							);
						}
						const rowH = rowsH / Math.max(1, rows.length);
						const y = rowsTop + i * rowH;
						return (
							<div key={row.key} style={{position: 'absolute', inset: 0, ...reveal}}>
								<Pill text={showLabel(sb, row.label)} x={card.x + pad} y={y + (rowH - 44) / 2} lang={lang} h={44} maxW={260} tone="slate" />
								<FitText text={row.text} spec={t('body', 700, 32, 24, 2, 1.1)} lang={lang} box={{x: card.x + pad + 276, y, w: card.w - 2 * pad - 276, h: rowH - 6}} color={G.ink} valign="center" what={`${sc.id} scam ${row.key}`} />
							</div>
						);
					})}
				</PanelCard>
			</CardIn>
			<SceneSource ctx={ctx} />
			<HeaderRow ctx={ctx} />
		</>
	);
};
