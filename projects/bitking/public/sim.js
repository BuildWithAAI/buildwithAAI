// BitKing battle simulation. Pure logic: no DOM, runs in the browser and in Node (balance sims).
// Arena: 360 x 640 logical px; 1 tile = 20 px. Team 'p' is bottom, team 'e' is top.
export const W = 360, H = 640, TILE = 20;
export const RIVER_TOP = 316, RIVER_BOT = 338, RIVER_MID = (RIVER_TOP + RIVER_BOT) / 2, BRIDGES = [77, 282];
export const POCKET_TOP = 216; // a fallen guard tower opens its side of the enemy half from here to the river (mirrored for the top team)
export const MATCH_TIME = 180, DOUBLE_AT = 60, OVERTIME = 120, OT_DECAY = 0.005, MAX_BITS = 10, BIT_RATE = 1 / 2.8, DEPLOY_TIME = 1.0;
const SPEED = { slow: 20, medium: 26, fast: 36, veryFast: 46 }; // px/s (≈1.0 / 1.3 / 1.8 / 2.3 tiles/s)

// Level-1 stats; +10% HP and damage per level. Abilities are described in `ability` (shown in UI).
export const CARDS = {
  knight: { name: 'HODL Knight', role: 'Mini-tank', size: 46, cost: 3, type: 'unit', hp: 680, dmg: 80, hit: 1.1, range: 14, speed: SPEED.medium, r: 10, sight: 110,
    diamondHands: 0.25, ability: 'Diamond Hands: below half HP, takes 25% less damage.' },
  archers: { name: 'Laser Eyes', role: 'Ranged support', size: 38, cost: 3, type: 'unit', count: 2, hp: 195, dmg: 34, hit: 1.0, range: 95, speed: SPEED.medium, r: 8, sight: 120, ranged: true, hitsAir: true,
    focus: 0.1, ability: 'Laser Focus: +10% damage per hit on the same target (max +30%). Hits air.' },
  golem: { name: 'The Whale', role: 'Win condition', size: 66, cost: 5, type: 'unit', hp: 1900, dmg: 120, hit: 1.5, range: 14, speed: SPEED.slow, r: 14, sight: 0, buildingsOnly: true,
    deathDmg: { dmg: 140, radius: 40 }, ability: 'Targets buildings only. Belly Flop: deals 140 area damage when it dies.' },
  swarm: { name: 'Degen Gremlins', role: 'Swarm', size: 30, cost: 2, type: 'unit', count: 4, hp: 95, dmg: 45, hit: 0.9, range: 10, speed: SPEED.veryFast, r: 6, sight: 100,
    firstHitMult: 2, ability: 'Send It: each Gremlin\'s first hit deals double damage.' },
  mage: { name: 'Anon Sage', role: 'Splash support', size: 44, cost: 4, type: 'unit', hp: 330, dmg: 95, hit: 1.4, range: 85, speed: SPEED.medium, r: 9, sight: 120, ranged: true, splash: 28, hitsAir: true,
    stealth: true, ability: 'Anonymous: cannot be targeted until its first attack (spells still hit). Splash, hits air.' },
  cannon: { name: 'Mining Rig', role: 'Building · tank killer', size: 50, cost: 4, type: 'building', hp: 540, dmg: 50, hit: 0.8, range: 105, r: 13, lifetime: 30,
    ramp: [4, 8], ability: 'Hashrate: damage doubles after 4 hits on the same target, and doubles again after 8. Ground only. Pulls buildings-only units.' },
  fireball: { name: 'Liquidation', role: 'Big spell', size: 40, cost: 4, type: 'spell', dmg: 320, radius: 55, towerMult: 0.28, knockback: 18,
    ability: 'Heavy area damage and knockback. 28% damage to towers.' },
  bolt: { name: 'Pump Bolt', role: 'Small spell', size: 40, cost: 2, type: 'spell', dmg: 160, radius: 40, towerMult: 0.2, stun: 0.5,
    ability: 'Stuns for 0.5s and resets attacks (not towers). 20% damage to towers.' },
  ronin: { name: 'Shiba Ronin', role: 'Assassin', size: 48, cost: 4, type: 'unit', hp: 580, dmg: 140, hit: 1.0, range: 14, speed: SPEED.fast, r: 10, sight: 120,
    dash: { min: 40, max: 90, speed: 220, cooldown: 3 }, ability: 'Moon Dash: dashes to enemy units 2-4.5 tiles away (not buildings), untouchable while dashing.' },
  pups: { name: 'Moon Pups', role: 'Air swarm', size: 32, cost: 3, type: 'unit', count: 3, hp: 150, dmg: 50, hit: 0.8, range: 10, speed: SPEED.fast, r: 7, sight: 110, air: true,
    ability: 'Flying: crosses the river anywhere. Only units that hit air, towers, spells and Tongue Lash can hit them.' },
  oracle: { name: 'Ribbit Oracle', role: 'Healer', size: 44, cost: 3, type: 'unit', hp: 360, dmg: 50, hit: 1.2, range: 70, speed: SPEED.medium, r: 9, sight: 110, ranged: true, hitsAir: true,
    heal: { amount: 40, radius: 60, every: 1.5 }, ability: 'Swamp Water: heals nearby allied troops 40 HP every 1.5s (not itself, towers or buildings; heals don\'t stack). Hits air.' },
  sniper: { name: 'Swamp Sniper', role: 'Ranged control', size: 42, cost: 4, type: 'unit', hp: 300, dmg: 150, hit: 1.8, range: 100, speed: SPEED.medium, r: 9, sight: 130, ranged: true, hitsAir: true,
    slow: { mult: 0.65, time: 2 }, ability: 'Poison Dart: slows the target\'s movement and attacks by 35% for 2s (not towers). Hits air.' },
  champion: { name: 'Bull Champion', role: 'Champion', size: 58, cost: 5, type: 'unit', hp: 780, dmg: 122, hit: 1.5, range: 16, speed: SPEED.medium, r: 12, sight: 120, splash: 24, exclusive: true,
    active: { kind: 'stampede', name: 'Stampede', duration: 2.5, cooldown: 14, speedMult: 2, dmgMult: 1.75, knockback: 14 },
    ability: 'Ground splash. Stampede (tap the button): charges at double speed for 2.5s; the next hit deals 75% bonus damage and knocks back. 14s cooldown.' },
  astro: { name: 'Astro Alpha', role: 'Champion · flying', size: 56, cost: 5, type: 'unit', hp: 600, dmg: 75, hit: 1.2, range: 14, speed: SPEED.medium, r: 12, sight: 120, air: true, hitsAir: true, exclusive: true,
    active: { kind: 'moonshot', name: 'Moonshot', cooldown: 14, leap: 0.8, range: 150, dmg: 100, radius: 45, stun: 0.6 },
    ability: 'Moonshot (tap the button): rockets onto its target, or else the nearest enemy, within 7.5 tiles, untouchable for 0.8s, then slams down for 100 area damage and a 0.6s stun (not towers). 14s cooldown. Flying, hits air.' },
  shogun: { name: 'Swamp Shogun', role: 'Champion · control', size: 60, cost: 5, type: 'unit', hp: 880, dmg: 92, hit: 1.3, range: 18, speed: SPEED.medium, r: 13, sight: 120, exclusive: true,
    active: { kind: 'tongue', name: 'Tongue Lash', cooldown: 13, range: 130, dmg: 60, stun: 0.8 },
    ability: 'Tongue Lash (tap the button): yanks the toughest enemy unit within 6.5 tiles (not one still deploying) next to the Shogun, deals 60 damage and stuns it for 0.8s. Pulls flying units too. 13s cooldown.' },
  rider: { name: 'Rocket Shiba', role: 'Fast win condition', size: 50, cost: 4, type: 'unit', hp: 840, dmg: 125, hit: 1.5, range: 12, speed: SPEED.veryFast, r: 11, sight: 0, buildingsOnly: true,
    riverJump: true, ability: 'Rocket Jump: hops the river anywhere and rushes the nearest building. Targets buildings only.' },
  pond: { name: 'Frog Pond', role: 'Spawner building', size: 52, cost: 5, type: 'building', hp: 640, dmg: 0, hit: 1, range: 0, r: 14, lifetime: 40,
    spawner: { key: 'froglet', every: 5, onDeath: 2 }, ability: 'Spawns a Froglet every 5s for 40s, and 2 more when destroyed.' },
  rugpull: { name: 'Rug Pull', role: 'Control spell', size: 40, cost: 2, type: 'spell', dmg: 80, radius: 65, towerMult: 0.25, pull: 0.85,
    ability: 'Yanks enemies in the area into its center and cancels charges and dashes. 80 damage, 25% to towers.' },
  // spawned only (not in decks)
  froglet: { name: 'Froglet', role: 'Spawned by Frog Pond', size: 28, cost: 1, type: 'unit', hp: 150, dmg: 55, hit: 1.0, range: 10, speed: SPEED.fast, r: 6, sight: 100, token: true,
    ability: 'Small melee frog from the Frog Pond.' },
};
/** Cards a player can put in a deck. */
export const DECK_CARDS = Object.keys(CARDS).filter((k) => !CARDS[k].token);
/** Champions are the exclusive cards with an active ability. A deck may hold at most one. */
export const isChampion = (k) => !!CARDS[k]?.active;
export const MAX_CHAMPIONS = 1;
/** Build an 8-card deck from a shuffled pool, keeping at most one champion. */
export function fillDeck(start, pool, size = 8) {
  const d = start.slice(0, size);
  for (const k of pool) {
    if (d.length >= size) break;
    if (d.includes(k) || (isChampion(k) && d.some(isChampion))) continue;
    d.push(k);
  }
  return d;
}
export const DEFAULT_DECK = ['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt'];
export const lvlMult = (lvl) => 1 + 0.1 * (lvl - 1);

const GUARD = { hp: 1250, dmg: 42, hit: 0.8, range: 125, r: 18, size: 68 };
const KING = { hp: 2250, dmg: 55, hit: 1.0, range: 125, r: 24, size: 86 };
const TOWERS = { p: [[77, 504, false], [282, 504, false], [180, 570, true]], e: [[77, 150, false], [282, 150, false], [180, 84, true]] };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const other = (t) => (t === 'p' ? 'e' : 'p');

export function mulberry32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(a, rng = Math.random) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Valid deploy check, including the pocket after an enemy guard tower falls. */
function dropOk(b, team, key, x, y) {
  if (x < 0 || x > W || y < 0 || y > H) return false;
  if (CARDS[key].type === 'spell') return true;
  if (team === 'p' ? y >= RIVER_BOT + 6 && y <= H - 8 : y <= RIVER_TOP - 6 && y >= 2 * RIVER_MID - (H - 8)) return true; // mirrored back edge
  // pocket
  const side = x < W / 2 ? 0 : 1;
  if (!b.guardDown[other(team)][side]) return false;
  return team === 'p' ? y >= POCKET_TOP && y <= RIVER_TOP - 6 : y >= RIVER_BOT + 6 && y <= 2 * RIVER_MID - POCKET_TOP;
}

/**
 * Create a battle.
 * opts: { decks: {p, e}, levels: {p: {card: lvl}, e: {card: lvl}}, towerLevel: {p, e}, ai: {p: bool, e: bool}, seed, onEvent }
 */
export function createBattle(opts) {
  const rng = opts.seed !== undefined ? mulberry32(opts.seed) : Math.random;
  const b = {
    ents: [], projs: [], fx: [], floats: [], ruins: [],
    time: MATCH_TIME, overtime: false, over: false, result: null, clock: 0,
    crowns: { p: 0, e: 0 }, bits: { p: 5, e: 5 },
    guardDown: { p: [false, false], e: [false, false] },
    hands: {}, queues: {}, stats: { played: { p: [], e: [] } },
  };
  let nextId = 1;
  const levelOf = (team, key) => (opts.levels?.[team]?.[key]) || 1;
  const onEvent = opts.onEvent || (() => {});

  for (const team of ['p', 'e']) {
    const q = shuffle(opts.decks[team].slice(), rng);
    b.hands[team] = q.splice(0, 4); b.queues[team] = q;
    const tm = lvlMult(opts.towerLevel?.[team] || 1);
    for (const [x, y, king] of TOWERS[team]) {
      const s = king ? KING : GUARD;
      b.ents.push({ id: nextId++, team, kind: 'tower', king, side: x < W / 2 ? 0 : 1, x, y, hp: s.hp * tm, maxHp: s.hp * tm, dmg: s.dmg * tm, hit: s.hit, range: s.range, r: s.r, size: s.size, hitsAir: true, cd: 0, active: !king, hitT: 0, atkT: 9 });
    }
  }

  const alive = (e) => e && e.hp > 0;
  const isBuilding = (o) => o.kind === 'tower' || o.kind === 'building';
  const reachOf = (u, t) => u.range + u.r + t.r; // edge-to-edge for everyone
  function canHit(u, o) {
    if (!o || o.team === u.team || o.hp <= 0) return false;
    if (o.air && !u.hitsAir) return false;
    if (o.hidden || o.leapT > 0) return false;
    if (u.buildingsOnly && !isBuilding(o)) return false;
    return true;
  }

  function spawn(team, key, x, y, lvl, spawnT = DEPLOY_TIME) {
    const c = CARDS[key], m = lvlMult(lvl);
    if (c.type === 'spell') {
      const king = b.ents.find((e) => e.team === team && e.king) || { x: 180, y: team === 'p' ? 570 : 84 };
      b.projs.push({ x: king.x, y: king.y, sx: king.x, sy: king.y, tx: x, ty: y, speed: 520, spell: c, key, team, m });
      return;
    }
    const n = c.count || 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, off = n > 1 ? 10 : 0;
      b.ents.push({
        id: nextId++, team, kind: c.type, key, size: c.size, level: lvl,
        x: clamp(x + Math.cos(a) * off, 8, W - 8), y: y + Math.sin(a) * off, vx: 0, vy: 0,
        hp: c.hp * m, maxHp: c.hp * m, dmg: c.dmg * m, hit: c.hit, range: c.range, speed: c.speed || 0, r: c.r, sight: c.sight || 0,
        air: !!c.air, hitsAir: !!c.hitsAir, ranged: !!c.ranged, splash: c.splash || 0, buildingsOnly: !!c.buildingsOnly, lifetime: c.lifetime,
        cd: 0.5, target: null, retarget: 0, spawnT, stunT: 0, slowT: 0, invulnT: 0,
        hidden: !!c.stealth, struck: false, focusId: 0, focus: 0, rampId: 0, rampHits: 0, moved: 0, charged: false, dashing: false, dashCd: 0,
        healCd: c.heal ? c.heal.every : 0, healedAt: -9, spawnCd: c.spawner ? 1 : 0, stampT: 0, abilCd: 0, leapT: 0, leapTo: null, walkT: rng() * 6, hitT: 0, atkT: 9, face: 1,
      });
    }
  }

  function addFloat(t, txt, kind) { b.floats.push({ x: t.x + (rng() * 10 - 5), y: t.y - (t.size || 30) * 0.6 - (t.air ? 18 : 0), t: 0.7, txt, team: kind }); }

  function damage(t, amt, team) {
    if (!alive(t) || t.invulnT > 0) return;
    const c = CARDS[t.key];
    if (c?.diamondHands && t.hp < t.maxHp / 2) amt *= 1 - c.diamondHands;
    t.hp -= amt; t.hitT = 0.15;
    if (amt >= 1) addFloat(t, Math.round(amt), team);
    if (t.kind === 'tower' && t.king) wake(t);
    if (t.hp <= 0) onDeath(t);
  }
  function wake(k) {
    if (k.active) return;
    k.active = true;
    b.fx.push({ x: k.x, y: k.y - 20, t: 0.8, max: 0.8, kind: 'wake', r: 60 });
    onEvent({ type: 'kingAwake', team: k.team });
  }
  function cancelMomentum(o) { o.charged = false; o.stampT = 0; o.moved = 0; if (o.dashing) { o.dashing = false; o.invulnT = 0; o.dashCd = CARDS[o.key].dash.cooldown; } }
  /** A stun resets the attack: the wind-up restarts, Hashrate and Laser Focus start over, charges and dashes end. */
  function stun(o, s) { o.stunT = Math.max(o.stunT, s); o.cd = Math.max(o.cd, o.hit); o.rampId = 0; o.rampHits = 0; o.focusId = 0; o.focus = 0; cancelMomentum(o); }
  function areaDamage(x, y, radius, amt, team, { towerMult = 1, air = true, ground = true, stun: stunFor = 0, knockback = 0, pull = 0 } = {}) {
    for (const o of b.ents.slice()) { // a snapshot: units spawned by a death in this blast (Frog Pond) are not hit by it
      if (o.team === team || o.hp <= 0 || o.leapT > 0) continue;
      if (o.air ? !air : !ground) continue;
      if (Math.hypot(o.x - x, o.y - y) > radius + o.r) continue;
      damage(o, o.kind === 'tower' ? amt * towerMult : amt, team);
      if (o.hp > 0 && o.kind !== 'tower') {
        const untouchable = o.invulnT > 0; // a dashing Ronin: no damage, stun, knockback or slow (Rug Pull's pull still lands)
        if (stunFor && !untouchable) stun(o, stunFor);
        if (pull && o.kind === 'unit') { const bottom = o.y > RIVER_MID; o.x = x + (o.x - x) * (1 - pull); o.y = y + (o.y - y) * (1 - pull); keepSide(o, bottom); cancelMomentum(o); o.target = null; }
        if (knockback && o.kind === 'unit' && !untouchable) push(o, x, y, knockback);
      }
    }
  }
  function push(o, fromX, fromY, d) {
    const dx = o.x - fromX, dy = o.y - fromY, len = Math.hypot(dx, dy) || 1, bottom = o.y > RIVER_MID;
    o.x = clamp(o.x + (dx / len) * d, o.r, W - o.r); o.y = clamp(o.y + (dy / len) * d, o.r, H - o.r);
    keepSide(o, bottom);
  }
  /**
   * A ground unit crosses the river only by walking over a bridge (pathStep). Being moved by something else (pushed apart
   * from other units, knocked back, pulled by Rug Pull) never takes it past the river's middle: it stops there.
   * Flying units and Rocket Shiba cross anywhere. (Tongue Lash's yank is a move by design: it lands next to the Shogun.)
   */
  function keepSide(u, bottom) {
    if (u.air || CARDS[u.key]?.riverJump || (u.y > RIVER_MID) === bottom) return;
    u.y = bottom ? RIVER_MID + 0.01 : RIVER_MID;
  }
  function onDeath(e) {
    b.fx.push({ x: e.x, y: e.y, t: 0.45, max: 0.45, kind: 'boom', r: e.kind === 'tower' ? 50 : 22 });
    const c = CARDS[e.key];
    if (c?.deathDmg) {
      const m = lvlMult(e.level || 1);
      areaDamage(e.x, e.y, c.deathDmg.radius, c.deathDmg.dmg * m, e.team, { air: false });
      b.fx.push({ x: e.x, y: e.y, t: 0.5, max: 0.5, kind: 'splash', r: c.deathDmg.radius });
    }
    if (c?.spawner) for (let i = 0; i < c.spawner.onDeath; i++) spawn(e.team, c.spawner.key, e.x + (i ? 10 : -10), e.y, e.level || 1, 0.3);
    if (e.kind !== 'tower') return;
    b.ruins.push({ x: e.x, y: e.y, team: e.team, king: e.king, size: e.size });
    if (b.over) return; // the result was decided earlier this tick: a tower falling after it scores nothing
    const winner = other(e.team);
    if (e.king) { b.crowns[winner] = 3; finish(); return; }
    b.crowns[winner] += 1;
    b.guardDown[e.team][e.side] = true;
    const king = b.ents.find((k) => k.team === e.team && k.king && k.hp > 0);
    if (king) wake(king);
    if (b.overtime) finish(); // sudden death
  }

  function attack(u, t) {
    const c = CARDS[u.key] || {};
    u.atkT = 0; u.hidden = false;
    let mult = 1;
    if (c.firstHitMult && !u.struck) mult *= c.firstHitMult;
    u.struck = true;
    if (c.focus) { u.focus = u.focusId === t.id ? Math.min(3, u.focus + 1) : 0; u.focusId = t.id; mult *= 1 + c.focus * u.focus; }
    if (c.ramp) { u.rampHits = u.rampId === t.id ? u.rampHits + 1 : 1; u.rampId = t.id; mult *= u.rampHits > c.ramp[1] ? 4 : u.rampHits > c.ramp[0] ? 2 : 1; }
    let kb = 0;
    if (c.active?.kind === 'stampede' && u.charged) { mult *= c.active.dmgMult; kb = c.active.knockback; u.charged = false; }
    u.moved = 0;
    const dmg = u.dmg * mult;
    if (u.ranged || u.kind === 'tower' || u.kind === 'building') {
      const style = u.key === 'mage' || u.key === 'oracle' ? 'orb' : u.key === 'archers' ? 'laser' : u.key === 'sniper' ? 'dart' : u.key === 'cannon' ? (u.rampHits > c.ramp[0] ? 'hash' : 'ball') : 'ball';
      b.projs.push({ x: u.x, y: u.y + (u.team === 'p' ? -1 : 1) * (u.kind === 'tower' ? u.size * 0.45 : 10), target: t, speed: u.kind === 'unit' ? 360 : 320, dmg, splash: u.splash, team: u.team, slow: c.slow, style });
    } else {
      if (u.splash) areaDamage(t.x, t.y, u.splash, dmg, u.team, { air: false });
      else damage(t, dmg, u.team);
      if (kb && t.hp > 0 && t.kind === 'unit' && !(t.invulnT > 0)) push(t, u.x, u.y, kb); // not a dashing Ronin
      if (kb) b.fx.push({ x: t.x, y: t.y, t: 0.35, max: 0.35, kind: 'boom', r: 26 });
    }
  }

  function moveToward(u, tx, ty, dt, speed) {
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
    if (d < 0.5) return 0;
    const s = Math.min(d, speed * dt);
    u.vx = (dx / d) * speed; u.vy = (dy / d) * speed;
    u.x += (dx / d) * s; u.y += (dy / d) * s; u.walkT += dt * 10; u.face = dx < -0.5 ? -1 : dx > 0.5 ? 1 : u.face;
    return s;
  }
  function pathStep(u, t, dt, speed) {
    if (u.air || CARDS[u.key]?.riverJump) return moveToward(u, t.x, t.y, dt, speed);
    const myBottom = u.y > RIVER_MID, tBottom = t.y > RIVER_MID;
    if (myBottom === tBottom) return moveToward(u, t.x, t.y, dt, speed);
    const bx = BRIDGES.reduce((a, c) => (Math.abs(c - u.x) < Math.abs(a - u.x) ? c : a));
    const farBank = tBottom ? RIVER_BOT + 8 : RIVER_TOP - 8, nearBank = tBottom ? RIVER_TOP - 8 : RIVER_BOT + 8;
    // close enough to the bridge to cross: within the unit's own radius (two units converging on the bridgehead are held
    // apart by separation, so a fixed 4 px could never be reached and both would stand there for good)
    return Math.abs(u.x - bx) > 4 + u.r ? moveToward(u, bx, nearBank, dt, speed) : moveToward(u, bx, farBank, dt, speed);
  }

  function pickTarget(u) {
    let best = null, bd = Infinity;
    for (const o of b.ents) {
      if (!canHit(u, o)) continue;
      const d = dist(u, o);
      const score = !isBuilding(o) && d <= u.sight ? d - 1000 : isBuilding(o) ? d : Infinity;
      if (score < bd) { bd = score; best = o; }
    }
    return best;
  }

  function finish(forced) {
    if (b.over) return;
    b.over = true;
    let { p, e } = b.crowns;
    let tiebreak = null;
    if (!forced && p === e && b.overtime && b.time <= 0) {
      const low = (team) => Math.min(...b.ents.filter((x) => x.team === team && x.kind === 'tower' && x.hp > 0).map((x) => x.hp));
      const lp = low('p'), le = low('e');
      if (lp !== le) { tiebreak = lp < le ? 'e' : 'p'; }
    }
    b.result = p > e || tiebreak === 'p' ? 'win' : p < e || tiebreak === 'e' ? 'loss' : 'draw';
    b.tiebreak = tiebreak;
    onEvent({ type: 'end', result: b.result, crowns: { ...b.crowns }, tiebreak });
  }

  function bitRate() {
    if (!b.overtime) return BIT_RATE * (b.time <= DOUBLE_AT ? 2 : 1);
    return BIT_RATE * (b.time > 60 ? 2 : 3);
  }

  b.validDrop = (team, key, x, y) => dropOk(b, team, key, x, y);
  /** Why `team` cannot drop `key` at (x, y) right now, or null. The aiming ghost shows this same verdict. */
  b.dropError = (team, key, x, y) => {
    if (!dropOk(b, team, key, x, y)) return 'bad_drop';
    if (b.bits[team] < CARDS[key].cost) return 'no_bits';
    if (isChampion(key) && b.champion(team)) return 'champion_alive'; // one Champion on the field at a time
    return null;
  };
  b.play = (team, idx, x, y) => {
    if (b.over) return 'over';
    const key = b.hands[team][idx]; if (!key) return 'no_card';
    const c = CARDS[key];
    const err = b.dropError(team, key, x, y); if (err) return err;
    b.bits[team] -= c.cost;
    spawn(team, key, x, y, levelOf(team, key));
    b.queues[team].push(key);
    b.hands[team][idx] = b.queues[team].shift();
    b.stats.played[team].push(key);
    onEvent({ type: 'play', team, key });
    return null;
  };

  b.step = (dt) => {
    if (b.over) return;
    b.clock += dt;
    b.time -= dt;
    const rate = bitRate();
    for (const t of ['p', 'e']) b.bits[t] = Math.min(MAX_BITS, b.bits[t] + rate * dt);
    if (b.time <= 0) {
      if (!b.overtime && b.crowns.p === b.crowns.e) { b.overtime = true; b.time = OVERTIME; onEvent({ type: 'overtime' }); }
      else { b.time = 0; finish(); return; }
    }

    // Alternate update order every tick so neither team always acts first.
    b.tick = (b.tick || 0) + 1;
    const order = b.tick % 2 ? b.ents.slice() : b.ents.slice().reverse();
    for (const u of order) {
      u.hitT = Math.max(0, u.hitT - dt); u.atkT += dt;
      if (u.hp <= 0) continue;
      if (u.spawnT > 0) { u.spawnT -= dt; continue; }
      // the clock runs on during a stun (it stops actions only): slows, cooldowns and a building's lifetime keep counting
      const slowF = u.slowT > 0 ? CARDS.sniper.slow.mult : 1;
      if (u.slowT > 0) u.slowT -= dt;
      if (u.abilCd > 0) u.abilCd -= dt;
      if (u.dashCd > 0) u.dashCd -= dt;
      if (u.kind === 'building') { u.hp -= (u.maxHp / u.lifetime) * dt; if (u.hp <= 0) { onDeath(u); continue; } }
      if (u.stunT > 0) { u.stunT -= dt; continue; }
      if (u.invulnT > 0 && !u.dashing && !(u.leapT > 0)) u.invulnT = 0;
      if (u.kind === 'building') {
        const sp = CARDS[u.key].spawner;
        if (sp) {
          if ((u.spawnCd -= dt) <= 0) { // a step toward the enemy, but never past the river's middle (that skips the bridges)
            u.spawnCd = sp.every;
            const fy = u.y + (u.team === 'p' ? -18 : 18);
            spawn(u.team, sp.key, u.x, (fy > RIVER_MID) === (u.y > RIVER_MID) ? fy : u.y, u.level, 0.3);
          }
          continue;
        }
      }
      if (u.kind === 'tower' && b.overtime && !u.king) { u.hp -= u.maxHp * OT_DECAY * dt; if (u.hp <= 0) { onDeath(u); continue; } }
      if (u.kind === 'tower' || u.kind === 'building') {
        if (u.kind === 'tower' && !u.active) continue;
        // towers shoot troops first, then buildings (one dropped in the pocket); buildings shoot troops only.
        // A tower aiming at a building looks again every tick, so a troop that comes into reach is shot instead.
        if (!(canHit(u, u.target) && dist(u, u.target) <= reachOf(u, u.target) && u.target.kind === 'unit')) {
          u.target = null; let bd = Infinity;
          for (const o of b.ents) {
            if (!(o.kind === 'unit' || (u.kind === 'tower' && o.kind === 'building')) || !canHit(u, o)) continue;
            const d = dist(u, o);
            if (d > reachOf(u, o)) continue;
            const score = d + (o.kind === 'building' ? 1e6 : 0);
            if (score < bd) { bd = score; u.target = o; }
          }
        }
        u.cd -= dt * slowF;
        if (u.target && u.cd <= 0) { attack(u, u.target); u.cd = u.hit; }
        continue;
      }
      // mobile unit
      const c = CARDS[u.key];
      if (u.leapT > 0) { // Moonshot in flight
        const k = Math.min(1, dt / u.leapT);
        u.x += (u.leapTo.x - u.x) * k; u.y += (u.leapTo.y - u.y) * k; u.walkT += dt * 10;
        u.leapT -= dt;
        if (u.leapT <= 0) {
          u.leapT = 0; u.invulnT = 0;
          const a = c.active, m = lvlMult(u.level);
          areaDamage(u.x, u.y, a.radius, a.dmg * m, u.team, { stun: a.stun });
          b.fx.push({ x: u.x, y: u.y, t: 0.5, max: 0.5, kind: 'blast', r: a.radius });
          u.target = null; u.cd = 0.2;
        }
        continue;
      }
      if (c.heal && (u.healCd -= dt) <= 0) {
        u.healCd = c.heal.every;
        let healed = false;
        const amt0 = c.heal.amount * lvlMult(u.level);
        for (const a of b.ents) {
          if (a === u || a.team !== u.team || a.kind !== 'unit' || a.hp <= 0 || a.hp >= a.maxHp) continue;
          if (dist(a, u) > c.heal.radius || b.clock - a.healedAt < c.heal.every - 0.01) continue; // no stacking
          const amt = Math.min(amt0, a.maxHp - a.hp);
          a.hp += amt; a.healedAt = b.clock; healed = true;
          addFloat(a, '+' + Math.round(amt), 'heal');
        }
        if (healed) b.fx.push({ x: u.x, y: u.y, t: 0.5, max: 0.5, kind: 'heal', r: c.heal.radius });
      }
      if (u.stampT > 0) u.stampT -= dt;
      // target lock: keep the current target while it is in reach
      const locked = canHit(u, u.target) && dist(u, u.target) <= reachOf(u, u.target);
      u.retarget -= dt;
      if (!locked && (!canHit(u, u.target) || u.retarget <= 0)) { u.target = pickTarget(u); u.retarget = 0.5; }
      const t = u.target;
      u.vx = 0; u.vy = 0;
      if (!t) continue;
      const d = dist(u, t), reach = reachOf(u, t);
      if (d <= reach) {
        if (u.dashing) { u.dashing = false; u.invulnT = 0; u.dashCd = c.dash.cooldown; u.cd = 0; }
        u.cd -= dt * slowF;
        if (u.cd <= 0) { attack(u, t); u.cd = u.hit; }
        continue;
      }
      u.cd = Math.max(u.cd, 0.3);
      // Ronin dash
      if (c.dash && !u.dashing && u.dashCd <= 0 && !isBuilding(t) && d >= c.dash.min && d <= c.dash.max && (u.y > RIVER_MID) === (t.y > RIVER_MID)) {
        u.dashing = true; u.invulnT = 1; u.dashTo = t;
      }
      // a dash only goes to the target it started on, on the same side of the river: retargeted or crossing, it stops
      if (u.dashing && (t !== u.dashTo || (u.y > RIVER_MID) !== (t.y > RIVER_MID))) cancelMomentum(u);
      if (u.dashing) { moveToward(u, t.x, t.y, dt, c.dash.speed * slowF); continue; } // a slow on it slows the dash too
      let speed = u.speed * slowF;
      if (c.active?.kind === 'stampede' && u.stampT > 0) speed *= c.active.speedMult;
      pathStep(u, t, dt, speed);
    }

    // separation (ground with ground, air with air)
    const units = b.ents.filter((e) => e.kind === 'unit' && e.hp > 0 && !e.dashing);
    const sides = units.map((u) => u.y > RIVER_MID); // taken after walking: a push apart never moves a ground unit over the river
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], c2 = units[j];
      if (a.air !== c2.air) continue;
      const d = dist(a, c2), min = a.r + c2.r;
      if (d > 0 && d < min) { const p = (min - d) / 2, nx = (c2.x - a.x) / d, ny = (c2.y - a.y) / d; a.x -= nx * p; a.y -= ny * p; c2.x += nx * p; c2.y += ny * p; }
    }
    units.forEach((u, i) => { u.x = clamp(u.x, u.r, W - u.r); keepSide(u, sides[i]); });

    for (const p of b.projs) {
      const tx = p.target ? p.target.x : p.tx, ty = p.target ? p.target.y : p.ty;
      const d = Math.hypot(tx - p.x, ty - p.y), s = p.speed * dt;
      if (d <= s) {
        p.done = true;
        if (p.spell) {
          areaDamage(tx, ty, p.spell.radius, p.spell.dmg * p.m, p.team, { towerMult: p.spell.towerMult, stun: p.spell.stun, knockback: p.spell.knockback, pull: p.spell.pull });
          b.fx.push({ x: tx, y: ty, t: 0.5, max: 0.5, kind: p.key === 'bolt' ? 'zap' : p.spell.pull ? 'vortex' : 'blast', r: p.spell.radius });
        } else if (p.splash) {
          areaDamage(tx, ty, p.splash, p.dmg, p.team, { air: true, ground: true });
          b.fx.push({ x: tx, y: ty, t: 0.3, max: 0.3, kind: 'orb', r: p.splash });
        } else {
          damage(p.target, p.dmg, p.team);
          if (p.slow && alive(p.target) && p.target.kind !== 'tower' && !(p.target.invulnT > 0)) p.target.slowT = p.slow.time;
        }
      } else { p.x += ((tx - p.x) / d) * s; p.y += ((ty - p.y) / d) * s; }
    }
    b.projs = b.projs.filter((p) => !p.done);
    b.ents = b.ents.filter((e) => e.hp > 0);
    b.fx = b.fx.filter((f) => (f.t -= dt) > 0);
    b.floats = b.floats.filter((f) => { f.y -= 30 * dt; return (f.t -= dt) > 0; });

    for (const team of b.tick % 2 ? ['p', 'e'] : ['e', 'p']) if (opts.ai?.[team]) ai[team].step(dt);
  };

  /** Champion active ability. Returns null on success or an error string. */
  b.champion = (team) => b.ents.find((u) => u.team === team && CARDS[u.key]?.active && u.hp > 0) || null;
  b.abilityTarget = (u) => {
    const a = CARDS[u.key].active;
    if (a.kind === 'moonshot') {
      if (canHit(u, u.target) && dist(u, u.target) <= a.range) return u.target;
      let best = null, bd = Infinity;
      for (const o of b.ents) { if (!canHit(u, o)) continue; const d = dist(u, o); if (d <= a.range && d < bd) { bd = d; best = o; } }
      return best;
    }
    if (a.kind === 'tongue') {
      let best = null;
      for (const o of b.ents) {
        if (o.team === u.team || o.kind !== 'unit' || o.hp <= 0 || o.hidden || o.invulnT > 0 || o.leapT > 0 || o.spawnT > 0) continue;
        if (dist(u, o) > a.range) continue;
        if (!best || o.maxHp > best.maxHp || (o.maxHp === best.maxHp && dist(u, o) < dist(u, best))) best = o;
      }
      return best;
    }
    return null;
  };
  b.ability = (team) => {
    if (b.over) return 'over';
    const u = b.champion(team);
    if (!u) return 'no_champion';
    if (u.spawnT > 0 || u.stunT > 0 || u.leapT > 0) return 'not_ready';
    if (u.abilCd > 0) return 'cooldown';
    const a = CARDS[u.key].active, m = lvlMult(u.level);
    if (a.kind === 'stampede') {
      u.stampT = a.duration; u.charged = true;
      b.fx.push({ x: u.x, y: u.y, t: 0.4, max: 0.4, kind: 'wake', r: 34 });
    } else if (a.kind === 'moonshot') {
      const t = b.abilityTarget(u);
      if (!t) return 'no_target';
      u.leapT = a.leap; u.leapTo = { x: t.x, y: t.y }; u.invulnT = a.leap + 0.05; u.target = null;
    } else if (a.kind === 'tongue') {
      const t = b.abilityTarget(u);
      if (!t) return 'no_target';
      const dx = t.x - u.x, dy = t.y - u.y, d = Math.hypot(dx, dy) || 1, gap = u.r + t.r + 4;
      b.fx.push({ x: u.x, y: u.y, x2: t.x, y2: t.y, t: 0.35, max: 0.35, kind: 'tongue', r: 0 });
      t.x = clamp(u.x + (dx / d) * gap, t.r, W - t.r); t.y = clamp(u.y + (dy / d) * gap, t.r, H - t.r);
      stun(t, a.stun); t.target = null;
      damage(t, a.dmg * m, team);
      u.target = t.hp > 0 && canHit(u, t) ? t : u.target;
    }
    u.abilCd = a.cooldown;
    onEvent({ type: 'ability', team, key: u.key });
    return null;
  };

  b.forfeit = (team) => { b.crowns[other(team)] = Math.max(b.crowns[other(team)], b.crowns[team] + 1); finish(true); };

  // ---------- AI (plays from a real 4-card hand with the same Bits as a human) ----------
  const ai = {};
  for (const team of ['p', 'e']) if (opts.ai?.[team]) ai[team] = makeAI(b, team, rng, opts.aiSkill?.[team] ?? 1);
  return b;
}

// Mirror helpers: the AI reasons as if it were the top team.
const mirrorY = (team, y) => (team === 'e' ? y : 2 * RIVER_MID - y);

function makeAI(b, team, rng, skill) {
  const foe = other(team);
  let think = 1.5;
  const my = (u) => mirrorY(team, u.y); // y in top-team coordinates (small = my back line)
  const toWorld = (x, yTop) => ({ x: clamp(x, 14, W - 14), y: mirrorY(team, yTop) });

  function enemyThreats() { return b.ents.filter((u) => u.team === foe && u.kind === 'unit' && my(u) < RIVER_BOT + 30); }
  function myTowers() { return b.ents.filter((u) => u.team === team && u.kind === 'tower'); }
  function enemyTowers() { return b.ents.filter((u) => u.team === foe && u.kind === 'tower'); }
  const hand = () => b.hands[team];
  const affordable = () => hand().map((k, i) => ({ k, i, c: CARDS[k] })).filter((o) => o.c.cost <= b.bits[team] && !(isChampion(o.k) && b.champion(team)));

  function lead(u, t) { return { x: u.x + u.vx * t, y: u.y + u.vy * t }; }
  function spellValue(c, x, y) {
    let value = 0, kills = 0;
    for (const u of b.ents) {
      if (u.team !== foe || u.kind === 'tower' || u.hp <= 0) continue;
      if (Math.hypot(u.x - x, u.y - y) > c.radius + u.r) continue;
      const card = CARDS[u.key];
      const share = card.cost / (card.count || 1);
      value += u.hp <= c.dmg ? share : share * 0.4;
      if (u.hp <= c.dmg) kills++;
    }
    return { value, kills };
  }
  function trySpell(opt) {
    const c = opt.c;
    let best = null;
    const king = b.ents.find((e) => e.team === team && e.king) || { x: 180, y: mirrorY(team, 84) };
    for (const u of b.ents) {
      if (u.team !== foe || u.kind === 'tower') continue;
      const flight = Math.hypot(u.x - king.x, u.y - king.y) / 520;
      const p = lead(u, flight * skill);
      const v = spellValue(c, p.x, p.y);
      if (!best || v.value > best.v.value) best = { p, v };
    }
    // finish a low tower
    for (const t of enemyTowers()) {
      if (t.hp <= c.dmg * c.towerMult) return { x: t.x, y: t.y };
    }
    if (c.pull) { // Rug Pull: clump 3+ enemies, or yank a charging/dashing threat
      let bp = null, bn = 0;
      for (const u of b.ents) {
        if (u.team !== foe || u.kind !== 'unit') continue;
        const n = b.ents.filter((o) => o.team === foe && o.kind === 'unit' && Math.hypot(o.x - u.x, o.y - u.y) <= c.radius).length + (u.charged || u.dashing ? 2 : 0);
        if (n > bn) { bn = n; bp = { x: u.x, y: u.y }; }
      }
      return bn >= 4 ? bp : null;
    }
    if (best && best.v.value >= c.cost * 0.9) return best.p;
    return null;
  }
  function place(opt, x, yTop) {
    const p = toWorld(x, yTop);
    if (!b.validDrop(team, opt.k, p.x, p.y)) {
      p.y = clamp(p.y, team === 'p' ? RIVER_BOT + 8 : 2 * RIVER_MID - (H - 12), team === 'p' ? H - 12 : RIVER_TOP - 8);
    }
    return b.play(team, opt.i, p.x, p.y) === null;
  }

  return {
    step(dt) {
      const champ = b.champion(team);
      if (champ && champ.abilCd <= 0 && champ.spawnT <= 0 && champ.stunT <= 0 && !(champ.leapT > 0)) {
        const a = CARDS[champ.key].active;
        if (a.kind === 'stampede' && champ.target) {
          const d = Math.hypot(champ.target.x - champ.x, champ.target.y - champ.y);
          if (d > 50 && d < 160) b.ability(team);
        } else if (a.kind === 'moonshot') {
          const t = b.abilityTarget(champ);
          if (t && Math.hypot(t.x - champ.x, t.y - champ.y) > 40) b.ability(team);
        } else if (a.kind === 'tongue') {
          const t = b.abilityTarget(champ);
          if (t && (CARDS[t.key].buildingsOnly || t.maxHp >= 600 || t.ranged) && Math.hypot(t.x - champ.x, t.y - champ.y) > champ.range + champ.r + t.r + 10) b.ability(team);
        }
      }
      think -= dt;
      if (think > 0) return;
      think = (0.5 + rng() * 0.8) / skill;
      const opts = affordable();
      if (!opts.length) return;
      const threats = enemyThreats();
      // spells first if they are worth it
      for (const o of opts.filter((o) => o.c.type === 'spell')) {
        const p = trySpell(o);
        if (p && b.play(team, o.i, p.x, p.y) === null) return;
      }
      if (threats.length) {
        const lead0 = threats.reduce((a, t) => (my(t) < my(a) ? t : a)); // deepest threat
        const air = threats.some((t) => t.air);
        const tank = threats.some((t) => CARDS[t.key].buildingsOnly);
        const pool = opts.filter((o) => o.c.type !== 'spell' && !o.c.buildingsOnly);
        let pick = null;
        if (tank) pick = pool.find((o) => o.c.type === 'building' && o.c.dmg) || pool.find((o) => o.k === 'ronin' || o.k === 'knight' || o.k === 'swarm');
        if (!pick && air) pick = pool.find((o) => o.c.hitsAir);
        if (!pick) pick = pool.filter((o) => o.c.type === 'unit' || o.c.dmg).sort((a, c) => a.c.cost - c.c.cost).find((o) => !(air && !o.c.hitsAir && threats.every((t) => t.air)));
        if (!pick) return;
        if (pick.c.type === 'building') return void place(pick, 180 + (lead0.x < 180 ? -30 : 30), 230);
        if (pick.c.ranged) return void place(pick, lead0.x + (rng() * 30 - 15), Math.min(my(lead0) - 70, 200));
        return void place(pick, lead0.x + (rng() * 20 - 10), Math.max(60, my(lead0) - 30));
      }
      // support an existing push: a friendly win condition / tank crossing toward the enemy
      const pushers = b.ents.filter((u) => u.team === team && u.kind === 'unit' && (CARDS[u.key].buildingsOnly || u.maxHp >= 600) && my(u) > 150);
      if (pushers.length) {
        const front = pushers.reduce((a, u) => (my(u) > my(a) ? u : a));
        const support = opts.filter((o) => o.c.type === 'unit' && !o.c.buildingsOnly && o.c.cost <= b.bits[team] - 1);
        const pick = support.find((o) => o.c.ranged || o.c.heal) || support.find((o) => o.c.count > 1);
        if (pick && my(front) < RIVER_TOP + 40) return void place(pick, front.x + (rng() * 20 - 10), Math.max(40, my(front) - 40));
      }
      // attack: build a push when near full Bits
      if (b.bits[team] < 6) return;
      const towers = enemyTowers().filter((t) => !t.king);
      const lane = towers.length ? towers.reduce((a, t) => (t.hp < a.hp ? t : a)).x : (rng() < 0.5 ? BRIDGES[0] : BRIDGES[1]);
      const laneX = lane < W / 2 ? BRIDGES[0] : BRIDGES[1];
      const spawner = opts.find((o) => o.c.spawner);
      if (spawner && rng() < 0.5) return void place(spawner, laneX < W / 2 ? 120 : 240, 70);
      const units = opts.filter((o) => o.c.type === 'unit');
      if (!units.length) return;
      const tank = units.find((o) => o.c.buildingsOnly || o.c.active || o.k === 'knight');
      const pick = tank || units.sort((a, c) => c.c.cost - a.c.cost)[0];
      const backline = pick.k === 'golem' || !!pick.c.active;
      place(pick, laneX + (rng() * 16 - 8), backline ? 120 : 290);
    },
  };
}
