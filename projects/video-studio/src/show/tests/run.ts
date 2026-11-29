// All show tests (node:test). Run from projects/video-studio:
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON src/show/tests/run.ts
import './contracts.test.ts';
import './validate.test.ts';
import './timing.test.ts';
import './perf.test.ts';
import './layout.test.ts';
// News studios (SPEC §9). studio-podcast runs after layout.test.ts: a copied layout constant would be caught (T3).
import './studio-checks.test.ts';
import './studio-podcast.test.ts';
import './studio-resolve.test.ts';
import './furniture.test.ts';
import './studio-newsroom.test.ts';
import './studio-virtualset.test.ts';
import './studio-opsroom.test.ts';
import './studio-contract.test.ts';
import './studio-plan.test.ts';
import './studio-lint.test.ts';
import './studio-review.test.ts';
import './studio-repair.test.ts';
import './studio-repair2.test.ts';
import './studio-repair3.test.ts';
import './studio-c2repair.test.ts';
import './studio-c2repair2.test.ts';
import './studio-c3.test.ts';
import './studio-c4.test.ts';
import './studio-c5.test.ts';
// round D (owner decision 2026-11-29): the coloured newsroom, Badger beside Zoo, and round C's open items
import './studio-d.test.ts';
