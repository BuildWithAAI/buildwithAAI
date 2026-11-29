/**
 * Set lab measures (pure, plus a small CLI). Inputs are PNG frames from the lab (render.ts writes them).
 *
 *  colours(img)              share of the frame covered by its three most common colours (exact RGB), and the share of
 *                            pixels with visible colour (CIE L*a*b* chroma C* >= 15; greys, near-black and off-white
 *                            fall under it).
 *  castContrast(full, noCast, box)
 *                            one character's head or shoulders box. The character's pixels are those that differ
 *                            between the frame and the same frame without characters. Reports the mean L* of the
 *                            character's fill (outline pixels, L* < 20, left out), the mean L* of what is behind him
 *                            in a 14 px ring just outside his silhouette, their difference, the WCAG ratio of the two
 *                            means, and the ring's spread (p10-p90 L*: a busy backdrop behind a head shows as a wide
 *                            spread).
 *  textContrast(withText, without)
 *                            the furniture element that differs between the two frames (the lower third, or the tag
 *                            row when the camera has no lower third). Reports its three most common colours with their
 *                            pairwise WCAG ratios (plate vs text, chip vs ink), and the WCAG ratio of its most common
 *                            colour (the plate) against the set right behind it (a 10 px ring).
 *
 * CLI:
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/dev/setlab/measure.ts colours <png>
 *   node ... measure.ts cast <full.png> <nocast.png> <x,y,w,h>
 *   node ... measure.ts text <with.png> <without.png>
 */
import {readFileSync} from 'node:fs';
import {decodePng, type Image} from '../../../../scripts/qa/lib/png.ts';
import {contrastOfLum, lab, relLuminance, rgbToHex, type RGB} from '../../../../scripts/qa/lib/color.ts';
import type {Rect} from './types.ts';

export const loadPng = (file: string): Image => decodePng(new Uint8Array(readFileSync(file)));

const key = (d: Uint8Array, i: number) => (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
const rgbOf = (k: number): RGB => [(k >> 16) & 255, (k >> 8) & 255, k & 255];

const labCache = new Map<number, [number, number, number]>();
const labOf = (k: number) => {
	let v = labCache.get(k);
	if (!v) {
		const [r, g, b] = rgbOf(k);
		v = lab(r, g, b);
		labCache.set(k, v);
	}
	return v;
};
const lumOf = (k: number) => {
	const [r, g, b] = rgbOf(k);
	return relLuminance(r, g, b);
};

const round = (x: number, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

/** Visible colour: C*ab at or above this. */
export const CHROMA_MIN = 15;

export type ColourStats = {top3Share: number; top: Array<{hex: string; share: number}>; colourShare: number};

export const colours = (img: Image): ColourStats => {
	const counts = new Map<number, number>();
	const n = img.width * img.height;
	let coloured = 0;
	for (let i = 0; i < n * 4; i += 4) {
		const k = key(img.data, i);
		counts.set(k, (counts.get(k) ?? 0) + 1);
	}
	for (const [k, c] of counts) {
		const [, a, b] = labOf(k);
		if (Math.hypot(a, b) >= CHROMA_MIN) coloured += c;
	}
	const top = [...counts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3);
	return {top3Share: round(top.reduce((s, [, c]) => s + c, 0) / n), top: top.map(([k, c]) => ({hex: rgbToHex(rgbOf(k)), share: round(c / n)})), colourShare: round(coloured / n)};
};

/** Pixels that differ between two frames of the same size (sum of channel differences over `tol`). */
const diffMask = (a: Image, b: Image, tol = 24): Uint8Array => {
	if (a.width !== b.width || a.height !== b.height) throw new Error('frames differ in size');
	const m = new Uint8Array(a.width * a.height);
	for (let p = 0, i = 0; p < m.length; p++, i += 4) {
		if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > tol) m[p] = 1;
	}
	return m;
};

/** Square dilation by r px (separable). */
const dilate = (m: Uint8Array, w: number, h: number, r: number): Uint8Array => {
	const t = new Uint8Array(m.length);
	for (let y = 0; y < h; y++) {
		let last = -1e9;
		for (let x = 0; x < w; x++) if (m[y * w + x]) last = x; else if (x - last <= r) t[y * w + x] = 1;
		last = 1e9;
		for (let x = w - 1; x >= 0; x--) if (m[y * w + x]) last = x; else if (last - x <= r) t[y * w + x] = 1;
		for (let x = 0; x < w; x++) if (m[y * w + x]) t[y * w + x] = 1;
	}
	const o = new Uint8Array(m.length);
	for (let x = 0; x < w; x++) {
		let last = -1e9;
		for (let y = 0; y < h; y++) if (t[y * w + x]) last = y; else if (y - last <= r) o[y * w + x] = 1;
		last = 1e9;
		for (let y = h - 1; y >= 0; y--) if (t[y * w + x]) last = y; else if (last - y <= r) o[y * w + x] = 1;
		for (let y = 0; y < h; y++) if (t[y * w + x]) o[y * w + x] = 1;
	}
	return o;
};

const pct = (xs: number[], p: number) => {
	if (!xs.length) return NaN;
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
};

export type CastContrast = {charL: number; ringL: number; deltaL: number; wcag: number; ringSpreadL: [number, number]; pixels: number};

export const castContrast = (full: Image, noCast: Image, box: Rect, ringPx = 14): CastContrast | null => {
	const {width: w, height: h} = full;
	const all = diffMask(full, noCast);
	// keep the mask inside the box (the head, or the shoulders)
	const x0 = Math.max(0, Math.floor(box.x));
	const y0 = Math.max(0, Math.floor(box.y));
	const x1 = Math.min(w, Math.ceil(box.x + box.w));
	const y1 = Math.min(h, Math.ceil(box.y + box.h));
	const m = new Uint8Array(w * h);
	for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = all[y * w + x];
	const ring = dilate(m, w, h, ringPx);
	const charL: number[] = [];
	const charLum: number[] = [];
	const ringL: number[] = [];
	const ringLum: number[] = [];
	// the ring is read in the frame without characters, and only where neither frame shows a character
	const rx0 = Math.max(0, x0 - ringPx);
	const ry0 = Math.max(0, y0 - ringPx);
	const rx1 = Math.min(w, x1 + ringPx);
	const ry1 = Math.min(h, y1 + ringPx);
	for (let y = ry0; y < ry1; y++)
		for (let x = rx0; x < rx1; x++) {
			const p = y * w + x;
			if (m[p]) {
				const k = key(full.data, p * 4);
				const L = labOf(k)[0];
				if (L >= 20) {
					charL.push(L);
					charLum.push(lumOf(k));
				}
			} else if (ring[p] && !all[p]) {
				const k = key(noCast.data, p * 4);
				ringL.push(labOf(k)[0]);
				ringLum.push(lumOf(k));
			}
		}
	if (!charL.length || !ringL.length) return null;
	const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
	const cL = mean(charL);
	const rL = mean(ringL);
	return {charL: round(cL, 1), ringL: round(rL, 1), deltaL: round(Math.abs(cL - rL), 1), wcag: round(contrastOfLum(mean(charLum), mean(ringLum)), 2), ringSpreadL: [round(pct(ringL, 10), 1), round(pct(ringL, 90), 1)], pixels: charL.length};
};

export type TextContrast = {box: Rect; top: Array<{hex: string; share: number}>; pairs: Array<{a: string; b: string; wcag: number}>; plateVsSet: number; setL: number};

export const textContrast = (withText: Image, without: Image, ringPx = 10): TextContrast | null => {
	const {width: w, height: h} = withText;
	const m = diffMask(withText, without, 12);
	const counts = new Map<number, number>();
	let n = 0;
	let bx0 = w;
	let by0 = h;
	let bx1 = 0;
	let by1 = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const p = y * w + x;
			if (!m[p]) continue;
			const k = key(withText.data, p * 4);
			counts.set(k, (counts.get(k) ?? 0) + 1);
			n++;
			bx0 = Math.min(bx0, x);
			by0 = Math.min(by0, y);
			bx1 = Math.max(bx1, x);
			by1 = Math.max(by1, y);
		}
	if (!n) return null;
	const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
	const pairs: TextContrast['pairs'] = [];
	for (let i = 0; i < top.length; i++)
		for (let j = i + 1; j < top.length; j++) pairs.push({a: rgbToHex(rgbOf(top[i][0])), b: rgbToHex(rgbOf(top[j][0])), wcag: round(contrastOfLum(lumOf(top[i][0]), lumOf(top[j][0])), 2)});
	const ring = dilate(m, w, h, ringPx);
	let lum = 0;
	let L = 0;
	let c = 0;
	for (let p = 0; p < m.length; p++) {
		if (!ring[p] || m[p]) continue;
		const k = key(without.data, p * 4);
		lum += lumOf(k);
		L += labOf(k)[0];
		c++;
	}
	return {
		box: {x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1},
		top: top.map(([k, v]) => ({hex: rgbToHex(rgbOf(k)), share: round(v / n)})),
		pairs,
		plateVsSet: c ? round(contrastOfLum(lumOf(top[0][0]), lum / c), 2) : NaN,
		setL: c ? round(L / c, 1) : NaN,
	};
};

if (import.meta.url === `file://${process.argv[1]}`) {
	const [cmd, ...a] = process.argv.slice(2);
	if (cmd === 'colours') console.log(JSON.stringify(colours(loadPng(a[0])), null, 1));
	else if (cmd === 'cast') {
		const [x, y, w, h] = a[2].split(',').map(Number);
		console.log(JSON.stringify(castContrast(loadPng(a[0]), loadPng(a[1]), {x, y, w, h}), null, 1));
	} else if (cmd === 'text') console.log(JSON.stringify(textContrast(loadPng(a[0]), loadPng(a[1])), null, 1));
	else {
		console.error('usage: measure.ts colours <png> | cast <full.png> <nocast.png> <x,y,w,h> | text <with.png> <without.png>');
		process.exit(2);
	}
}
