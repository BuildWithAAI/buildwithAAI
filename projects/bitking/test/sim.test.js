import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBattle, CARDS, DECK_CARDS, RIVER_TOP, RIVER_BOT } from '../public/sim.js';

const deck = (first) => [first, ...DECK_CARDS.filter((k) => k !== first && !CARDS[k].exclusive)].slice(0, 8);
function battle(pFirst, eFirst = 'knight', extra = {}) {
  const b = createBattle({ decks: { p: deck(pFirst), e: deck(eFirst) }, seed: 1, ...extra });
  b.bits.p = b.bits.e = 10;
  return b;
}
const handIdx = (b, team, key) => { b.hands[team][0] = key; return 0; };
const run = (b, s) => { for (let t = 0; t < s; t += 0.05) b.step(0.05); };

test('token cards are not deckable', () => {
  assert.ok(!DECK_CARDS.includes('froglet'));
  assert.ok(DECK_CARDS.includes('rider') && DECK_CARDS.includes('pond') && DECK_CARDS.includes('rugpull'));
});

test('Stampede: needs a deployed champion, then goes on cooldown', () => {
  const b = battle('knight');
  assert.equal(b.ability('p'), 'no_champion');
  b.play('p', handIdx(b, 'p', 'champion'), 180, 450);
  assert.equal(b.ability('p'), 'not_ready'); // still deploying
  run(b, 1.1);
  assert.equal(b.ability('p'), null);
  const c = b.champion('p');
  assert.ok(c.charged && c.stampT > 0);
  assert.equal(b.ability('p'), 'cooldown');
});

test('Rocket Shiba crosses the river away from the bridges', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'rider'), 180, 400); // centre lane, no bridge at x=180
  const r = b.ents.find((u) => u.key === 'rider');
  let crossedMid = false;
  for (let i = 0; i < 200 && r.hp > 0; i++) { b.step(0.05); if (r.y < RIVER_TOP && Math.abs(r.x - 180) < 70) crossedMid = true; }
  assert.ok(crossedMid, 'rider should jump the river near the centre');
});

test('Frog Pond spawns Froglets, and more on death', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'pond'), 180, 520);
  run(b, 7);
  const n = b.ents.filter((u) => u.key === 'froglet' && u.team === 'p').length;
  assert.ok(n >= 1, 'spawned at least one froglet');
  const pond = b.ents.find((u) => u.key === 'pond');
  pond.hp = 0.01; run(b, 0.1);
  assert.ok(b.ents.filter((u) => u.key === 'froglet' && u.team === 'p').length >= n + 2 - 1);
});

test('Rug Pull drags enemies toward its centre', () => {
  const b = battle('knight');
  b.play('e', handIdx(b, 'e', 'knight'), 130, 200);
  b.play('e', handIdx(b, 'e', 'knight'), 190, 200);
  run(b, 0.2);
  const ks = b.ents.filter((u) => u.key === 'knight' && u.team === 'e');
  const gap0 = Math.abs(ks[0].x - ks[1].x);
  b.play('p', handIdx(b, 'p', 'rugpull'), 160, 200);
  run(b, 1);
  assert.ok(Math.abs(ks[0].x - ks[1].x) < gap0 * 0.5, 'units pulled together');
});

test('Overtime: guard towers crumble', () => {
  const b = battle('knight');
  b.time = 0.01; run(b, 0.1);
  assert.ok(b.overtime);
  const g = b.ents.find((u) => u.kind === 'tower' && !u.king);
  const hp0 = g.hp; run(b, 10);
  assert.ok(g.hp < hp0 * 0.96);
});

test('King wakes when hit and emits an event', () => {
  const ev = [];
  const b = battle('knight', 'knight', { onEvent: (e) => ev.push(e.type) });
  const king = b.ents.find((u) => u.team === 'e' && u.king);
  b.play('p', handIdx(b, 'p', 'fireball'), king.x, king.y);
  run(b, 2);
  assert.ok(king.active && ev.includes('kingAwake'));
});

test('Moonshot: Astro Alpha leaps untouchable onto a target, then slams', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'astro'), 180, 400);
  b.play('e', handIdx(b, 'e', 'knight'), 180, 300);
  run(b, 1.1);
  const a = b.champion('p');
  assert.equal(a.key, 'astro');
  const k = b.ents.find((u) => u.team === 'e' && u.key === 'knight');
  const hp0 = k.hp;
  assert.equal(b.ability('p'), null);
  assert.ok(a.leapT > 0 && a.invulnT > 0);
  const aHp = a.hp;
  run(b, 0.4);
  assert.equal(a.hp, aHp, 'untouchable mid-leap');
  run(b, 0.6);
  assert.ok(a.leapT === 0 && k.hp < hp0 - 100, 'slam damage landed');
  assert.equal(b.ability('p'), 'cooldown');
});

test('Moonshot: no target in range -> refused, no cooldown spent', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'astro'), 180, 600);
  run(b, 1.1);
  assert.equal(b.ability('p'), 'no_target');
  assert.equal(b.champion('p').abilCd, 0);
});

test('Tongue Lash: Swamp Shogun yanks the toughest enemy next to it and stuns it', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'shogun'), 150, 400);
  run(b, 1.1);
  assert.equal(b.play('e', handIdx(b, 'e', 'golem'), 120, 300), null);
  assert.equal(b.play('e', handIdx(b, 'e', 'swarm'), 200, 300), null);
  run(b, 1.05);
  const s = b.champion('p');
  const whale = b.ents.find((u) => u.key === 'golem');
  assert.equal(b.ability('p'), null);
  assert.ok(Math.hypot(whale.x - s.x, whale.y - s.y) <= s.r + whale.r + 5, 'pulled next to the Shogun');
  assert.ok(whale.stunT > 0.5);
});

test('one champion per deck', async () => {
  const { fillDeck, isChampion, DECK_CARDS } = await import('../public/sim.js');
  const d = fillDeck(['champion'], DECK_CARDS);
  assert.equal(d.length, 8);
  assert.equal(d.filter(isChampion).length, 1);
});

test('a second Champion cannot be played while the first is alive', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'champion'), 180, 450);
  b.bits.p = 10;
  assert.equal(b.play('p', handIdx(b, 'p', 'champion'), 120, 450), 'champion_alive');
  assert.equal(b.bits.p, 10, 'no Bits spent');
  b.champion('p').hp = 0; run(b, 0.1);
  assert.equal(b.play('p', handIdx(b, 'p', 'champion'), 120, 450), null, 'allowed again once it is gone');
});

test('Tongue Lash cannot grab a hidden Anon Sage', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'shogun'), 180, 420);
  run(b, 1.1);
  b.play('e', handIdx(b, 'e', 'mage'), 180, 300); // ~105 px away, has not attacked yet
  run(b, 1.05);
  const sage = b.ents.find((u) => u.key === 'mage');
  assert.ok(sage.hidden);
  assert.equal(b.ability('p'), 'no_target');
});

test('card text matches the rules: "hits air" on exactly the cards that hit air, and the README table matches the game', () => {
  for (const [k, c] of Object.entries(CARDS)) if (c.type !== 'spell') assert.equal(/hits air/i.test(c.ability), !!c.hitsAir, k);
  const rows = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8').split('\n');
  for (const k of DECK_CARDS) {
    const row = rows.find((l) => l.startsWith(`| ${CARDS[k].name} |`) || l.startsWith(`| ${CARDS[k].name} 🔥 |`));
    assert.ok(row, `README row for ${k}`);
    assert.equal(row.split('|')[4].trim(), CARDS[k].ability, k);
  }
});
