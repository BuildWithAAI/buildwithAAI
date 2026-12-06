// AI-vs-AI balance simulation. Usage: node tools/balance-sim.mjs [matches=3000] [seed=1] [pairs=500]
// Random 8-card decks (1-2 spells, max 1 Champion), equal levels, the same AI on both sides.
//
// Metrics (all from the deck's point of view; 50% = neutral):
//  - with-vs-without: games where EXACTLY ONE deck has the card; how often that deck wins.
//    (The old "win% when in deck" is diluted by mirror games and hides real gaps.)
//  - any Champion vs none: games where exactly one deck has a Champion.
//  - paired (Champions only): the same 7 cards + the Champion vs the same 7 cards + a random normal 8th card.
//    This is the pay-to-win gate: an exclusive must not beat an ordinary card choice.
import { createBattle, CARDS, DECK_CARDS, mulberry32, shuffle, fillDeck, isChampion } from '../public/sim.js';

const N = Number(process.argv[2] || 3000);
const rng = mulberry32(Number(process.argv[3] || 1));
const PAIRS = Number(process.argv[4] ?? 500);
const keys = DECK_CARDS;
const spells = keys.filter((k) => CARDS[k].type === 'spell');
const others = keys.filter((k) => CARDS[k].type !== 'spell');
const normal = others.filter((k) => !isChampion(k));
const randomDeck = () => fillDeck(shuffle(spells.slice(), rng).slice(0, 1 + Math.floor(rng() * 2)), shuffle(others.slice(), rng));

let abilityUses = 0;
function play(decks, onEnd) {
  let ot = false;
  const b = createBattle({ decks, ai: { p: true, e: true }, seed: Math.floor(rng() * 1e9), onEvent: (ev) => { if (ev.type === 'overtime') ot = true; if (ev.type === 'ability') abilityUses++; } });
  let steps = 0;
  while (!b.over && steps < 7000) { b.step(0.05); steps++; }
  onEnd?.(b, ot, steps);
  return b.result === 'win' ? 1 : b.result === 'draw' ? 0.5 : 0; // p's score
}

const card = Object.fromEntries(keys.map((k) => [k, { xs: 0, xg: 0, plays: 0, inDeck: 0 }]));
const anyC = { s: 0, g: 0 };
const out = { p: 0, e: 0, draw: 0, crowns: [0, 0, 0, 0], overtime: 0, tiebreak: 0, threeCrown: 0, time: 0 };
for (let i = 0; i < N; i++) {
  const decks = { p: randomDeck(), e: randomDeck() };
  const sp = play(decks, (b, ot, steps) => {
    if (b.result === 'win') out.p++; else if (b.result === 'loss') out.e++; else out.draw++;
    if (ot) out.overtime++;
    if (b.tiebreak) out.tiebreak++;
    if (b.crowns.p === 3 || b.crowns.e === 3) out.threeCrown++;
    out.crowns[Math.min(3, b.crowns.p)]++; out.crowns[Math.min(3, b.crowns.e)]++;
    out.time += steps * 0.05;
    for (const t of ['p', 'e']) for (const k of b.stats.played[t]) if (card[k]) card[k].plays++;
  });
  for (const k of keys) {
    const a = decks.p.includes(k), e = decks.e.includes(k);
    card[k].inDeck += a + e;
    if (a !== e) { card[k].xg++; card[k].xs += a ? sp : 1 - sp; }
  }
  const cp = decks.p.some(isChampion), ce = decks.e.some(isChampion);
  if (cp !== ce) { anyC.g++; anyC.s += cp ? sp : 1 - sp; }
}

const pct = (s, g) => (100 * s / Math.max(1, g)).toFixed(1);
console.log(`matches ${N} | p ${out.p} e ${out.e} draw ${out.draw} | overtime ${(100 * out.overtime / N).toFixed(0)}% | decided by tiebreak ${(100 * out.tiebreak / N).toFixed(0)}% | 3-crown ${(100 * out.threeCrown / N).toFixed(0)}% | avg length ${(out.time / N).toFixed(0)}s`);
console.log(`champion ability uses: ${abilityUses}`);
console.log(`crowns per side: 0=${out.crowns[0]} 1=${out.crowns[1]} 2=${out.crowns[2]} 3=${out.crowns[3]}`);
console.log('\ncard            with-vs-without   games  plays/game   (🔥 = exclusive Champion)');
for (const [k, s] of Object.entries(card).sort((a, b) => b[1].xs / b[1].xg - a[1].xs / a[1].xg)) {
  const wr = 100 * s.xs / Math.max(1, s.xg);
  const flag = wr > 55 ? '  ▲ strong' : wr < 45 ? '  ▼ weak' : '';
  console.log(`${(CARDS[k].name + (CARDS[k].exclusive ? ' 🔥' : '')).padEnd(16)} ${wr.toFixed(1).padStart(8)}%   ${String(s.xg).padStart(6)}  ${(s.plays / Math.max(1, s.inDeck)).toFixed(1).padStart(8)}${flag}`);
}
console.log(`\nany Champion vs no Champion: ${pct(anyC.s, anyC.g)}%  (${anyC.g} games)`);

if (PAIRS > 0) {
  console.log(`\npaired test (${2 * PAIRS} games each): same 7 cards + Champion vs + a normal 8th card`);
  for (const ch of keys.filter(isChampion)) {
    let s = 0;
    for (let i = 0; i < PAIRS; i++) {
      const nS = 1 + Math.floor(rng() * 2);
      const base = [...shuffle(spells.slice(), rng).slice(0, nS), ...shuffle(normal.slice(), rng).slice(0, 7 - nS)];
      const rest = normal.filter((k) => !base.includes(k)), alt = rest[Math.floor(rng() * rest.length)];
      s += play({ p: [...base, ch], e: [...base, alt] }) + 1 - play({ p: [...base, alt], e: [...base, ch] });
    }
    const wr = 100 * s / (2 * PAIRS);
    console.log(`  ${CARDS[ch].name.padEnd(14)} ${wr.toFixed(1)}%${wr > 53 ? '  ▲ pay-to-win risk' : ''}`);
  }
}
