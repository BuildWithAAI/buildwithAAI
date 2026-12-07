import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBattle, CARDS, DECK_CARDS, RIVER_TOP, RIVER_BOT, RIVER_MID, BRIDGES } from '../public/sim.js';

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
  // an enemy Pump Bolt lands about 0.5 s into the 0.8 s leap, on the Astro's path
  assert.equal(b.play('e', handIdx(b, 'e', 'bolt'), (a.x + a.leapTo.x) / 2, (a.y + a.leapTo.y) / 2), null);
  run(b, 0.6);
  assert.ok(a.leapT > 0 && !b.projs.length, 'the bolt landed during the leap');
  assert.equal(a.hp, aHp, 'untouchable mid-leap');
  assert.equal(a.stunT, 0, 'not stunned mid-leap');
  run(b, 0.4);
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
  assert.equal(b.play('e', handIdx(b, 'e', 'golem'), 80, 300), null);
  assert.equal(b.play('e', handIdx(b, 'e', 'swarm'), 160, 300), null);
  run(b, 1.05);
  const s = b.champion('p');
  const whale = b.ents.find((u) => u.key === 'golem');
  const d = (o) => Math.hypot(o.x - s.x, o.y - s.y);
  // the toughest, not the nearest: a Gremlin is nearer than the Whale, and both are in reach
  assert.ok(b.ents.some((u) => u.key === 'swarm' && u.team === 'e' && d(u) < d(whale)), 'a Gremlin is nearer than the Whale');
  assert.ok(d(whale) <= CARDS.shogun.active.range, 'the Whale is in reach');
  assert.equal(b.ability('p'), null);
  assert.ok(Math.hypot(whale.x - s.x, whale.y - s.y) <= s.r + whale.r + 5, 'pulled next to the Shogun');
  assert.ok(whale.stunT > 0.5);
});

test('one champion per deck', async () => {
  const { fillDeck, isChampion, DECK_CARDS } = await import('../public/sim.js');
  // other Champions early in the pool, where the deck still has room for them
  const d = fillDeck(['champion'], ['astro', 'shogun', ...DECK_CARDS]);
  assert.equal(d.length, 8);
  assert.equal(d.filter(isChampion).length, 1);
  // AI decks start with two spells and take the rest from a shuffled pool
  const ai = fillDeck(['fireball', 'bolt'], ['astro', 'shogun', 'champion', ...DECK_CARDS]);
  assert.equal(ai.length, 8);
  assert.deepEqual(ai.filter(isChampion), ['astro']);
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

test('Shiba Ronin: a dash only goes to the target it started on (never on to a tower, never across the river)', () => {
  // seed 3: the Gremlin the Ronin dashes at dies mid-dash (the Ronin used to dash on to the guard tower over the water)
  const b = createBattle({ decks: { p: deck('ronin'), e: deck('swarm') }, seed: 3 });
  b.bits.p = b.bits.e = 10;
  b.hands.e[0] = 'swarm'; b.play('e', 0, 180, 290);
  run(b, 4.5);
  b.hands.p[0] = 'ronin'; b.play('p', 0, 140, 500);
  const r = b.ents.find((u) => u.key === 'ronin');
  let dashes = 0, was = false, side;
  for (let i = 0; i < 400 && r.hp > 0 && !b.over; i++) {
    b.step(0.05);
    if (r.dashing && !was) { dashes++; side = r.y > RIVER_MID; }
    if (r.dashing) {
      assert.equal(r.target?.kind, 'unit', `dashing at a ${r.target?.kind}`);
      assert.equal(r.y > RIVER_MID, side, 'crossed the river while dashing');
    }
    was = r.dashing;
  }
  assert.ok(dashes >= 1, 'the Ronin dashed');
});

test('Frog Pond: destroyed by a spell, its 2 death Froglets are not killed by that same spell', () => {
  for (const [spell, casts] of [['fireball', 2], ['bolt', 4]]) {
    const b = createBattle({ decks: { p: deck('pond'), e: deck(spell) }, seed: 1 });
    b.hands.p[0] = 'pond'; b.bits.p = 10; b.play('p', 0, 180, 520);
    const pond = b.ents.find((u) => u.key === 'pond');
    let born = [];
    for (let n = 0; n < casts && pond.hp > 0; n++) {
      b.bits.e = 10; b.hands.e[0] = spell; b.play('e', 0, pond.x, pond.y);
      for (let i = 0; i < 40 && pond.hp > 0; i++) {
        const before = new Set(b.ents);
        b.step(0.05);
        if (pond.hp <= 0) born = b.ents.filter((u) => !before.has(u) && u.key === 'froglet');
      }
    }
    assert.ok(pond.hp <= 0, `${spell} x${casts} destroys the Pond`);
    assert.equal(born.length, 2, spell);
    assert.ok(born.every((f) => f.hp === f.maxHp), `${spell}: death Froglets hit by the spell that killed the Pond: ${born.map((f) => f.hp)}`);
  }
});

test('the aiming ghost and play share one verdict: a second Champion while one is alive is refused before the drop', () => {
  const b = createBattle({ decks: { p: deck('champion'), e: deck('knight') }, seed: 1 });
  b.bits.p = 10; b.hands.p[0] = 'champion';
  assert.equal(b.dropError('p', 'champion', 180, 450), null);
  assert.equal(b.play('p', 0, 180, 450), null);
  b.bits.p = 10; b.hands.p[1] = 'champion';
  assert.equal(b.validDrop('p', 'champion', 120, 450), true, 'the spot itself is fine');
  assert.equal(b.dropError('p', 'champion', 120, 450), 'champion_alive');
  assert.equal(b.play('p', 1, 120, 450), 'champion_alive');
});

test('Shiba Ronin is untouchable while dashing: no stun, knockback or slow (only damage was blocked before)', () => {
  const put = (b, team, key, x, y) => { b.hands[team][0] = key; b.bits[team] = 10; assert.equal(b.play(team, 0, x, y), null); return b.ents.filter((u) => u.key === key && u.team === team).at(-1); };
  const setup = () => {
    const b = createBattle({ decks: { p: deck('ronin'), e: deck('knight') }, seed: 1 });
    const k = put(b, 'e', 'knight', 180, 250), r = put(b, 'p', 'ronin', 180, 460);
    run(b, 1.0); k.x = 180; k.y = 380; k.spawnT = 0; // an enemy Knight 80 px ahead: the Ronin dashes at it
    while (!r.dashing) b.step(0.02);
    return { b, r };
  };
  const spellOn = (b, r, spell) => { b.hands.e[0] = spell; b.bits.e = 10; b.play('e', 0, r.x, r.y); const p = b.projs.at(-1); p.x = r.x; p.y = r.y - 1; };
  { const { b, r } = setup(); spellOn(b, r, 'bolt'); const hp = r.hp; b.step(0.01); assert.deepEqual([r.hp, r.stunT, r.dashing], [hp, 0, true], 'Pump Bolt'); }
  { // Liquidation: no knockback (the same tick without the spell ends at the same spot)
    const a = setup(), c = setup();
    spellOn(a.b, a.r, 'fireball'); a.b.step(0.01); c.b.step(0.01);
    assert.deepEqual([a.r.x, a.r.y, a.r.dashing], [c.r.x, c.r.y, true], 'Liquidation');
  }
  { const { b, r } = setup(); b.projs.push({ x: r.x, y: r.y - 1, target: r, speed: 360, dmg: 150, team: 'e', slow: CARDS.sniper.slow, style: 'dart' }); b.step(0.01); assert.equal(r.slowT || 0, 0, 'Swamp Sniper dart'); }
  { // a charged Bull Champion's knockback hit
    const a = setup(), c = setup();
    for (const [s, charged] of [[a, true], [c, false]]) {
      const bull = put(s.b, 'e', 'champion', 180, 250); // dropped on its own side, then placed beside the dashing Ronin
      Object.assign(bull, { x: s.r.x - 30, y: s.r.y, spawnT: 0, charged, cd: 0, target: s.r });
      s.b.step(0.01);
    }
    assert.deepEqual([a.r.x, a.r.y, a.r.dashing], [c.r.x, c.r.y, true], 'Stampede knockback');
  }
});

test('ground units converging on a bridge from both sides cross it (they used to stand at the bridgehead for good)', () => {
  for (const [key, x, y] of [['archers', 77, 420], ['archers', 282, 420], ['swarm', 77, 380]]) {
    const b = createBattle({ decks: { p: deck(key), e: deck('knight') }, seed: 1 });
    b.hands.p[0] = key; b.bits.p = 10; assert.equal(b.play('p', 0, x, y), null);
    const mine = b.ents.filter((u) => u.team === 'p' && u.key === key);
    run(b, 20); // the enemy AI is off: nothing interferes
    for (const u of mine) assert.ok(u.hp <= 0 || u.y < RIVER_MID, `${key} at ${x}: a unit stuck at (${u.x.toFixed(0)}, ${u.y.toFixed(0)})`);
  }
});

test('no ability once the match is over (the button could still be tapped for a moment)', () => {
  const b = battle('knight');
  b.play('p', handIdx(b, 'p', 'champion'), 180, 450);
  run(b, 1.1);
  b.forfeit('e');
  assert.ok(b.over);
  const c = b.champion('p');
  assert.equal(b.ability('p'), 'over');
  assert.deepEqual([c.abilCd, c.stampT || 0], [0, 0], 'nothing happened');
});

test('card text names every damage and splash the rules apply', () => {
  for (const [k, c] of Object.entries(CARDS)) {
    if (c.splash) assert.match(c.ability, /splash/i, k);
    if (c.active?.dmg) assert.match(c.ability, new RegExp(`\\b${c.active.dmg} (area )?damage`), k);
  }
  assert.match(CARDS.ronin.ability, /dashes to enemy units .*\(not buildings\)/, 'the Moon Dash never goes to a tower or building');
});

test('a stun resets the attack: Hashrate and Laser Focus build up from zero again', () => {
  const put = (b, team, key, x, y) => { b.hands[team][0] = key; b.bits[team] = 10; assert.equal(b.play(team, 0, x, y), null); return b.ents.filter((u) => u.key === key && u.team === team).at(-1); };
  const hits = (b, t, n) => { const h = []; for (let i = 0; i < 600 && h.length < n; i++) { const p = t.hp; b.step(0.05); if (t.hp < p) h.push(Math.round(p - t.hp)); } return h; };
  { // Mining Rig vs a Whale held still
    const b = battle('knight');
    const rig = put(b, 'p', 'cannon', 180, 450), w = put(b, 'e', 'golem', 180, 300);
    run(b, 1); Object.assign(w, { spawnT: 0, speed: 0, x: 180, y: 360 }); rig.spawnT = 0;
    const before = hits(b, w, 6), base = before[0];
    assert.ok(before.at(-1) === 2 * base, `ramped up: ${before}`);
    put(b, 'e', 'bolt', rig.x, rig.y); run(b, 1.5);
    assert.deepEqual(hits(b, w, 3), [base, base, base], 'starts over after the Pump Bolt');
  }
  { // Laser Eyes vs a Whale held still
    const b = battle('knight');
    const ar = put(b, 'p', 'archers', 180, 450), w = put(b, 'e', 'golem', 180, 300);
    run(b, 1); Object.assign(w, { spawnT: 0, speed: 0, x: 180, y: 360 });
    const lasers = b.ents.filter((u) => u.key === 'archers' && u.team === 'p');
    for (const l of lasers) { l.speed = 0; l.spawnT = 0; }
    hits(b, w, 8);
    const focused = lasers.filter((l) => l.focus > 0);
    assert.ok(focused.length > 0, 'focused');
    put(b, 'e', 'bolt', ar.x, ar.y);
    for (let i = 0; i < 40 && !lasers.some((l) => l.stunT > 0); i++) b.step(0.05);
    const stunned = lasers.filter((l) => l.stunT > 0);
    assert.ok(stunned.some((l) => focused.includes(l)) && stunned.every((l) => l.focus === 0 && l.focusId === 0), `focus cleared by the stun: ${lasers.map((l) => [l.stunT.toFixed(2), l.focus])}`);
  }
});

test('two towers falling in the same tick: the first decides and the crowns on screen match the result', () => {
  const deck = DECK_CARDS.filter((k) => !CARDS[k].exclusive).slice(0, 8);
  const results = new Set();
  for (const extra of [0, 1]) { // the update order alternates every tick: try both
    let end = null;
    const b = createBattle({ decks: { p: deck, e: deck }, seed: 1, onEvent: (e) => { if (e.type === 'end') end = e; } });
    b.time = 0.01; b.step(0.05); // -> overtime (sudden death)
    assert.ok(b.overtime);
    for (let i = 0; i < extra; i++) b.step(0.05);
    for (const t of b.ents) if (t.kind === 'tower' && !t.king && t.side === 0) t.hp = 0.1; // both crumble this tick
    b.step(0.05);
    assert.ok(b.over && end);
    assert.deepEqual(b.crowns, end.crowns, 'the HUD reads b.crowns; the result screen reads the end event');
    assert.equal(b.crowns.p + b.crowns.e, 1);
    results.add(b.result);
  }
  assert.deepEqual([...results].sort(), ['loss', 'win'], 'which tower falls first alternates, so neither side is always favoured');
  // regular time: one Liquidation finishes a King and a guard together: 3 crowns, not 4, whichever is hit first
  // (towers are created guards first; putting the King first is the order two different attackers can give)
  const fdeck = ['fireball', ...deck.filter((k) => k !== 'fireball')].slice(0, 8);
  for (const kingFirst of [false, true]) {
    let end = null;
    const b = createBattle({ decks: { p: fdeck, e: fdeck }, seed: 1, onEvent: (e) => { if (e.type === 'end') end = e; } });
    b.step(0.05);
    const king = b.ents.find((t) => t.team === 'e' && t.king), guards = b.ents.filter((t) => t.team === 'e' && !t.king && t.kind === 'tower');
    if (kingFirst) { b.ents.splice(b.ents.indexOf(king), 1); b.ents.unshift(king); }
    king.hp = 50; for (const g of guards) g.hp = 50;
    b.hands.p[0] = 'fireball'; b.bits.p = 10;
    const g = guards[0];
    assert.equal(b.play('p', 0, (king.x + g.x) / 2, (king.y + g.y) / 2), null);
    for (let i = 0; i < 200 && !b.over; i++) b.step(1 / 60);
    assert.ok(guards.some((t) => t.hp <= 0) && king.hp <= 0, 'the spell reached both');
    assert.deepEqual([b.crowns, end.crowns], [{ p: 3, e: 0 }, { p: 3, e: 0 }], kingFirst ? 'King hit first' : 'guard hit first');
  }
});

test('a slowed Shiba Ronin dashes slowed too (Poison Dart: movement -35%)', () => {
  const put = (b, team, key, x, y) => { b.hands[team][0] = key; b.bits[team] = 10; assert.equal(b.play(team, 0, x, y), null); return b.ents.filter((u) => u.key === key && u.team === team).at(-1); };
  const speedOf = (slowed) => {
    const b = createBattle({ decks: { p: deck('ronin'), e: deck('knight') }, seed: 1 });
    const k = put(b, 'e', 'knight', 180, 250), r = put(b, 'p', 'ronin', 180, 460);
    run(b, 1);
    Object.assign(k, { x: 180, y: 380, spawnT: 0, speed: 0 }); // a target 2-4.5 tiles away, standing still
    if (slowed) r.slowT = 5;
    for (let n = 0; !r.dashing && n < 100; n++) b.step(0.02);
    assert.ok(r.dashing, 'the Ronin dashes');
    const y = r.y; b.step(0.02);
    return (y - r.y) / 0.02;
  };
  assert.ok(Math.abs(speedOf(false) - CARDS.ronin.dash.speed) < 1);
  assert.ok(Math.abs(speedOf(true) - CARDS.ronin.dash.speed * CARDS.sniper.slow.mult) < 1);
});


test('a stun stops actions, not the clock: ability cooldowns, slows and a building\'s lifetime run on', () => {
  const put = (b, team, key, x, y) => { b.hands[team][0] = key; b.bits[team] = 10; assert.equal(b.play(team, 0, x, y), null); return b.ents.filter((u) => u.key === key && u.team === team).at(-1); };
  { // the Bull Champion's 14 s Stampede cooldown, with three enemy Pump Bolts on it meanwhile
    const b = createBattle({ decks: { p: deck('champion'), e: deck('bolt') }, seed: 1 });
    const c = put(b, 'p', 'champion', 180, 600);
    run(b, 1.1); c.speed = 0;
    assert.equal(b.ability('p'), null);
    let t = 0, stunned = 0;
    for (; c.abilCd > 0 && t < 20; t += 0.05) {
      if ([2, 5, 8].some((s) => Math.abs(t - s) < 0.025)) put(b, 'e', 'bolt', c.x, c.y);
      b.step(0.05); if (c.stunT > 0) stunned += 0.05;
    }
    assert.ok(stunned >= 1.4, `stunned ${stunned.toFixed(2)} s`);
    assert.ok(Math.abs(t - CARDS.champion.active.cooldown) < 0.11, `ready after ${t.toFixed(2)} s`);
  }
  { // a Poison Dart's 2 s slow, and a Mining Rig's 30 s lifetime, while stunned for 0.5 s
    const b = createBattle({ decks: { p: deck('knight'), e: deck('cannon') }, seed: 1 });
    const k = put(b, 'p', 'knight', 180, 600), rig = put(b, 'p', 'cannon', 100, 600);
    run(b, 1.1); k.speed = 0;
    const hp0 = rig.hp;
    k.slowT = CARDS.sniper.slow.time; k.stunT = 0.5; rig.stunT = 0.5;
    let t = 0;
    for (; k.slowT > 0 && t < 5; t += 0.05) b.step(0.05);
    assert.ok(Math.abs(t - CARDS.sniper.slow.time) < 0.11, `slowed for ${t.toFixed(2)} s`);
    assert.ok(Math.abs(hp0 - rig.hp - (rig.maxHp / CARDS.cannon.lifetime) * t) < 1, `the Rig lost ${(hp0 - rig.hp).toFixed(1)} hp in ${t.toFixed(2)} s`);
  }
  { // the Shiba Ronin's dash cooldown, while stunned for 0.5 s
    const b = createBattle({ decks: { p: deck('ronin'), e: deck('knight') }, seed: 1 });
    const r = put(b, 'p', 'ronin', 180, 600);
    run(b, 1.1); r.speed = 0;
    r.dashCd = CARDS.ronin.dash.cooldown; r.stunT = 0.5;
    let t = 0;
    for (; r.dashCd > 0 && t < 10; t += 0.05) b.step(0.05);
    assert.ok(Math.abs(t - CARDS.ronin.dash.cooldown) < 0.11, `dash ready after ${t.toFixed(2)} s`);
  }
});

test('a Frog Pond on the front row of the deploy zone: its Froglets still cross at a bridge (never straight over the water)', () => {
  for (const [team, y] of [['p', RIVER_BOT + 6], ['e', RIVER_TOP - 6]]) {
    const b = createBattle({ decks: { p: deck('pond'), e: deck('pond') }, seed: 1 });
    b.hands[team][0] = 'pond'; b.bits[team] = 10;
    assert.equal(b.play(team, 0, 180, y), null, 'a valid drop');
    let at = null;
    for (let i = 0; i < 400 && !at; i++) {
      b.step(0.05);
      const f = b.ents.find((u) => u.key === 'froglet' && u.team === team && (team === 'p' ? u.y < RIVER_TOP : u.y > RIVER_BOT));
      if (f) at = { x: f.x, y: f.y };
    }
    assert.ok(at, `${team}: a Froglet reached the other bank`);
    assert.ok(BRIDGES.some((bx) => Math.abs(at.x - bx) < 25), `${team}: crossed at x=${at.x.toFixed(1)} (bridges at ${BRIDGES})`);
  }
});

test('units stacked on the front row push each other apart, never over the river: they cross at a bridge', () => {
  for (const [team, y0, dir] of [['p', RIVER_BOT + 6, 1], ['e', RIVER_TOP - 6, -1]]) {
    const b = createBattle({ decks: { p: deck('golem'), e: deck('golem') }, seed: 1 });
    b.bits[team] = 10;
    for (const [k, dy] of [['golem', 0], ['knight', 6], ['swarm', 12]]) { b.hands[team][0] = k; assert.equal(b.play(team, 0, 180, y0 + dir * dy), null, `${team}: ${k} is a valid drop`); }
    const crossed = new Map(); // unit -> x where it first reached the other bank
    for (let i = 0; i < 400; i++) {
      b.step(0.05);
      for (const u of b.ents) if (u.team === team && u.kind === 'unit' && !u.air && !crossed.has(u) && (team === 'p' ? u.y < RIVER_TOP : u.y > RIVER_BOT)) crossed.set(u, u.x);
    }
    assert.ok(crossed.size >= 3, `${team}: units reached the other bank (${crossed.size})`);
    for (const [u, x] of crossed) assert.ok(BRIDGES.some((bx) => Math.abs(x - bx) < 25), `${team}: ${u.key} crossed at x=${x.toFixed(1)} (bridges at ${BRIDGES})`);
  }
});

test('a knockback or a Rug Pull never takes a ground unit over the river: it stops at the middle', () => {
  for (const [spell, cy] of [['fireball', 296], ['rugpull', 350]]) {
    const b = battle(spell);
    b.hands.e[0] = 'golem'; assert.equal(b.play('e', 0, 180, 300), null);
    run(b, 1.1); // deployed
    const w = b.ents.find((u) => u.team === 'e' && u.key === 'golem');
    w.x = 180; w.y = 312; w.stunT = 5; // on its own bank by the river, away from the bridges, held still
    assert.equal(b.play('p', handIdx(b, 'p', spell), 180, cy), null);
    run(b, 2);
    assert.ok(w.hp < w.maxHp, `${spell}: hit`);
    assert.ok(w.y > 320, `${spell}: moved toward the river (y=${w.y.toFixed(1)})`);
    assert.ok(w.y <= RIVER_MID, `${spell}: still on its own side (y=${w.y.toFixed(1)}, middle ${RIVER_MID})`);
  }
});

test('towers shoot a building in their reach (one dropped in the pocket), troops first; a building never shoots a building', () => {
  for (const key of ['pond', 'cannon']) {
    const b = battle('bolt');
    const g = b.ents.find((u) => u.team === 'e' && u.kind === 'tower' && !u.king && u.side === 0);
    g.hp = 1; assert.equal(b.play('p', handIdx(b, 'p', 'bolt'), g.x, g.y), null);
    run(b, 2);
    const king = b.ents.find((u) => u.team === 'e' && u.king);
    assert.ok(g.hp <= 0 && king.active, 'the guard fell and the King woke');
    b.bits.p = 10; assert.equal(b.play('p', handIdx(b, 'p', key), 150, 220), null, `${key} in the pocket`);
    const bld = b.ents.filter((u) => u.team === 'p' && u.key === key).at(-1);
    assert.ok(Math.hypot(bld.x - king.x, bld.y - king.y) < king.range + king.r + bld.r, 'inside the King\'s reach');
    const step = (s) => { for (let t = 0; t < s; t += 0.05) { b.ents = b.ents.filter((u) => u.key !== 'froglet'); b.step(0.05); } };
    step(1.2); // deployed
    const hp0 = bld.hp;
    step(3);
    assert.equal(king.target, bld, `${key}: the King aims at the building`);
    assert.ok(hp0 - bld.hp > (bld.maxHp / bld.lifetime) * 3 + 1, `${key}: it takes more than its lifetime decay (${(hp0 - bld.hp).toFixed(1)})`);
    b.bits.p = 10; assert.equal(b.play('p', handIdx(b, 'p', 'knight'), 125, 222), null, 'knight in the pocket'); // a troop comes into reach
    const knight = b.ents.find((u) => u.team === 'p' && u.key === 'knight');
    assert.ok(Math.hypot(knight.x - king.x, knight.y - king.y) > Math.hypot(bld.x - king.x, bld.y - king.y), 'the troop is farther than the building');
    assert.ok(Math.hypot(knight.x - king.x, knight.y - king.y) < king.range + king.r + knight.r, 'the troop is in reach');
    step(0.1);
    assert.equal(king.target, knight, `${key}: the King turns to the troop`);
  }
  // an enemy Mining Rig next to the player's Frog Pond: it does not shoot the Pond
  const b = battle('pond', 'cannon');
  assert.equal(b.play('p', handIdx(b, 'p', 'pond'), 120, 400), null);
  run(b, 1.2);
  const pond = b.ents.find((u) => u.team === 'p' && u.key === 'pond');
  assert.equal(b.play('e', handIdx(b, 'e', 'cannon'), 120, 240), null);
  run(b, 1.2);
  const cannon = b.ents.find((u) => u.team === 'e' && u.key === 'cannon');
  cannon.x = pond.x + 40; cannon.y = pond.y; // moved beside it (no deploy zone allows that)
  let aimed = false;
  for (let t = 0; t < 3; t += 0.05) { b.ents = b.ents.filter((u) => u.key !== 'froglet'); b.step(0.05); if (cannon.target === pond) aimed = true; }
  assert.ok(!aimed, 'the Mining Rig never aims at the Frog Pond');
});
