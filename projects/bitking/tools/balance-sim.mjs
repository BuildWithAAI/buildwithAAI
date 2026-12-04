// AI-vs-AI balance simulation. Usage: node tools/balance-sim.mjs [matches=1000] [seed=1]
// Each match: two random 8-card decks (2 spells max), equal levels, same AI on both sides.
import { createBattle, CARDS, DECK_CARDS, mulberry32, shuffle } from '../public/sim.js';

const N = Number(process.argv[2] || 1000);
const rng = mulberry32(Number(process.argv[3] || 1));
const keys = DECK_CARDS;
const spells = keys.filter((k) => CARDS[k].type === 'spell');
const others = keys.filter((k) => CARDS[k].type !== 'spell');

function randomDeck() {
  const nSpells = 1 + Math.floor(rng() * 2);
  return [...shuffle(spells.slice(), rng).slice(0, nSpells), ...shuffle(others.slice(), rng).slice(0, 8 - nSpells)];
}

const card = Object.fromEntries(keys.map((k) => [k, { games: 0, score: 0, plays: 0 }]));
let abilityUses = 0;
const out = { p: 0, e: 0, draw: 0, crowns: [0, 0, 0, 0], overtime: 0, tiebreak: 0, threeCrown: 0, time: 0, towerDmg: 0 };

for (let i = 0; i < N; i++) {
  const decks = { p: randomDeck(), e: randomDeck() };
  let ot = false;
  const b = createBattle({ decks, ai: { p: true, e: true }, seed: Math.floor(rng() * 1e9), onEvent: (ev) => { if (ev.type === 'overtime') ot = true; if (ev.type === 'ability') abilityUses++; } });
  let steps = 0;
  while (!b.over && steps < 7000) { b.step(0.05); steps++; }
  const res = b.result; // from p's view
  const sc = { p: res === 'win' ? 1 : res === 'draw' ? 0.5 : 0 }; sc.e = 1 - sc.p;
  if (res === 'win') out.p++; else if (res === 'loss') out.e++; else out.draw++;
  if (ot) out.overtime++;
  if (b.tiebreak) out.tiebreak++;
  if (b.crowns.p === 3 || b.crowns.e === 3) out.threeCrown++;
  out.crowns[Math.min(3, b.crowns.p)]++; out.crowns[Math.min(3, b.crowns.e)]++;
  out.time += steps * 0.05;
  // tower damage dealt (% of max) per side
  for (const t of ['p', 'e']) {
    for (const k of new Set(decks[t])) { card[k].games++; card[k].score += sc[t]; }
    for (const k of b.stats.played[t]) if (card[k]) card[k].plays++;
  }
}

console.log(`matches ${N} | p ${out.p} e ${out.e} draw ${out.draw} | overtime ${(100 * out.overtime / N).toFixed(0)}% | decided by tiebreak ${(100 * out.tiebreak / N).toFixed(0)}% | 3-crown ${(100 * out.threeCrown / N).toFixed(0)}% | avg length ${(out.time / N).toFixed(0)}s`);
console.log(`champion Stampede uses: ${abilityUses}`);
console.log(`crowns per side: 0=${out.crowns[0]} 1=${out.crowns[1]} 2=${out.crowns[2]} 3=${out.crowns[3]}`);
console.log('\ncard            win%   games  plays/game');
for (const [k, s] of Object.entries(card).sort((a, b) => b[1].score / b[1].games - a[1].score / a[1].games)) {
  const wr = (100 * s.score) / Math.max(1, s.games);
  const flag = wr > 55 ? '  ▲ strong' : wr < 45 ? '  ▼ weak' : '';
  console.log(`${CARDS[k].name.padEnd(15)} ${wr.toFixed(1).padStart(5)}  ${String(s.games).padStart(5)}  ${(s.plays / Math.max(1, s.games)).toFixed(1).padStart(6)}${flag}`);
}
