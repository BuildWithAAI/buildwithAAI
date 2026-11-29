/**
 * Headline: the incident title, a DEVELOPING label when the story is still developing, and the Rekt Meter: a flat
 * gauge of the reported loss with "reported by <outlet>" (never averaged; a second outlet's different figure is shown
 * beside it). Landscape: Zoo on the right, the card on the left. Vertical: both hosts at the desk, the card on top.
 * News mode (D9): the title and its source are in the furniture's lower third, so the scene draws no title card and no
 * DEVELOPING pill. With `rekt` the card is the Rekt Meter alone in landscape (under its segment tag) and today's full
 * card in vertical; without `rekt` there is no card at all (plan hasCard false).
 */
import React from 'react';
import {boxesOf, CardIn, SceneSource, SceneStage, scenePlacement, type SceneCtx} from './common';
import {meterSourceShown} from '../furniture/rules';
import {HeaderRow, Pill} from './cards';
import {str} from '../segments';
import {Card} from '../graphics/parts';
import {FitText, t, useFit} from '../graphics/text';
import {G} from '../graphics/theme';
import {RektMeter} from '../graphics/RektMeter';
import {publisherOf} from '../sources';
import {showLabel} from '../ui';
import {developingOf} from '../validate';

/** The Rekt Meter of a headline scene, in `box`. */
const Meter: React.FC<{ctx: SceneCtx; box: {x: number; y: number; w: number; h: number}; layout?: 'side' | 'tall'}> = ({ctx, box, layout = 'side'}) => {
	const {sc, sb, lang} = ctx;
	const rekt = sc.rekt;
	if (!rekt) return null;
	const r = ctx.plan.scenes[ctx.k].reveals;
	const bySource = new Map(sb.sources.map((s) => [s.id, s]));
	const pub = (id: string) => {
		const s = bySource.get(id);
		return s ? publisherOf(s) : id;
	};
	return (
		<RektMeter
			box={box}
			layout={layout}
			main={{usd: rekt.usd, display: str(sc, 'loss') ?? '', publisher: pub(rekt.source)}}
			alt={rekt.alt ? {usd: rekt.alt.usd, display: str(sc, 'lossAlt') ?? '', publisher: pub(rekt.alt.source)} : null}
			start={r.meter ?? r.card + 12}
			lang={lang}
			labels={{reportedBy: showLabel(sb, 'reportedBy'), alsoReported: showLabel(sb, 'alsoReported'), logScale: showLabel(sb, 'logScale')}}
		/>
	);
};

/** News mode, landscape: the Rekt Meter alone (with `rekt`), or no card. */
const NewsHeadline: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	if (!ctx.plan.scenes[ctx.k].hasCard)
		return (
			<>
				<SceneStage ctx={ctx} />
				<HeaderRow ctx={ctx} />
			</>
		);
	const card = boxesOf(ctx).card!;
	const r = ctx.plan.scenes[ctx.k].reveals;
	const pad = 40;
	return (
		<>
			<SceneStage ctx={ctx} />
			<CardIn ctx={ctx} box={card} at={r.card}>
				<Card box={card} />
				<Meter ctx={ctx} box={{x: card.x + pad, y: card.y + pad, w: card.w - 2 * pad, h: card.h - 2 * pad}} />
			</CardIn>
			{/* the lower third already carries this scene's source: no second, identical line under the meter */}
			{meterSourceShown(scenePlacement(ctx)) ? <SceneSource ctx={ctx} /> : null}
			<HeaderRow ctx={ctx} />
		</>
	);
};

export const Headline: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	// news: landscape always, and vertical without `rekt` (no card); a vertical news headline with `rekt` keeps the full card
	if (ctx.staged.news && (ctx.format === 'landscape' || !ctx.plan.scenes[ctx.k].hasCard)) return <NewsHeadline ctx={ctx} />;
	return <CardHeadline ctx={ctx} />;
};

/** The title card with the meter (podcast; news vertical with `rekt`, without the pill: DEVELOPING is the furniture's). */
const CardHeadline: React.FC<{ctx: SceneCtx}> = ({ctx}) => {
	const {sc, sb, lang, format} = ctx;
	const card = boxesOf(ctx).card!;
	const r = ctx.plan.scenes[ctx.k].reveals;
	const land = format === 'landscape';
	const pad = land ? 40 : 28;
	const dev = str(sc, 'developing');
	// in a Short the persistent DEVELOPING badge already sits right above the card
	const showDev = !!dev && !ctx.staged.news && !(format === 'vertical' && developingOf(sb));
	const rekt = sc.rekt;
	const titleSpec = land ? t('heading', 900, rekt ? 62 : 80, 40, 3, 1.08, {balance: true}) : t('heading', 900, 48, 32, 2, 1.08, {balance: true});
	let y = card.y + pad;
	const devY = y;
	if (showDev) y += (land ? 52 : 48) + (land ? 22 : 14);
	const maxTitleH = rekt ? (land ? 236 : 112) : card.y + card.h - pad - y;
	// the title takes only the lines it needs; the meter gets the rest of the card
	const fitted = useFit(str(sc, 'title') ?? '', titleSpec, lang, card.w - 2 * pad, maxTitleH, `${sc.id} headline title`);
	const titleH = rekt ? Math.ceil(fitted.height) : maxTitleH;
	const titleBox = {x: card.x + pad, y, w: card.w - 2 * pad, h: titleH};
	y += titleH + (land ? 28 : 12);
	const meterBox = {x: card.x + pad, y, w: card.w - 2 * pad, h: card.y + card.h - pad - y};
	return (
		<>
			<SceneStage ctx={ctx} />
			<CardIn ctx={ctx} box={card} at={r.card}>
				<Card box={card} />
				{showDev ? <Pill text={dev as string} x={card.x + pad} y={devY} lang={lang} h={land ? 52 : 48} letterSpacing={0.06} /> : null}
				<FitText
					text={str(sc, 'title') ?? ''}
					spec={titleSpec}
					lang={lang}
					box={titleBox}
					color={G.ink}
					valign={rekt ? 'top' : 'center'}
					what={`${sc.id} headline title`}
				/>
				{/* news Short: the dial on its own row, the figure under it (C2 repair) */}
				{rekt ? <Meter ctx={ctx} box={meterBox} layout={ctx.staged.news && format === 'vertical' ? 'tall' : 'side'} /> : null}
			</CardIn>
			<SceneSource ctx={ctx} />
			<HeaderRow ctx={ctx} />
		</>
	);
};
