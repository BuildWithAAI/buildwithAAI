/**
 * The set lab's designs. Round D: each designer owns exactly one of a.tsx, b.tsx, c.tsx. Round E: p.tsx, the owner's
 * painted studio (concept 5) with its three treatments p1, p2, p3; `p` is the chosen one. This file is the lab's.
 */
import type {SetDesign} from '../types.ts';
import {design as a} from './a.tsx';
import {design as b} from './b.tsx';
import {design as c} from './c.tsx';
import {design as p, designP1 as p1, designP2 as p2, designP3 as p3} from './p.tsx';

import type {DesignKey} from './keys.ts';

export {DESIGN_KEYS, type DesignKey} from './keys.ts';

export const DESIGNS: Record<DesignKey, SetDesign> = {a, b, c, p, p1, p2, p3};
