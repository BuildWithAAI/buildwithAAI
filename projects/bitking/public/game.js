// BitKing battle engine. Logical arena: 360 x 560. Player is bottom (team 'p'), AI top (team 'e').
export const W = 360, H = 640;
const RIVER_TOP = 316, RIVER_BOT = 338, BRIDGES = [77, 282];
const MATCH_TIME = 180, DOUBLE_AT = 60, MAX_BITS = 10, BIT_RATE = 1 / 2.8;

export const CARDS = {
  knight:   { name: 'HODL Knight', size: 46, cost: 3, type: 'unit', hp: 700, dmg: 80, hit: 1.1, range: 14, speed: 42, r: 10, sight: 110 },
  archers:  { name: 'Laser Eyes', size: 38, cost: 3, type: 'unit', count: 2, hp: 200, dmg: 45, hit: 1.0, range: 95, speed: 48, r: 8, sight: 120, ranged: true },
  golem:    { name: 'The Whale', size: 66, cost: 5, type: 'unit', hp: 1900, dmg: 120, hit: 1.5, range: 14, speed: 28, r: 14, sight: 0, buildingsOnly: true },
  swarm:    { name: 'Degen Gremlins', size: 30, cost: 2, type: 'unit', count: 4, hp: 80, dmg: 40, hit: 0.9, range: 10, speed: 72, r: 6, sight: 100 },
  mage:     { name: 'Anon Sage', size: 44, cost: 4, type: 'unit', hp: 330, dmg: 110, hit: 1.4, range: 85, speed: 42, r: 9, sight: 120, ranged: true, splash: 28 },
  cannon:   { name: 'Mining Rig', size: 50, cost: 3, type: 'building', hp: 550, dmg: 70, hit: 0.9, range: 105, r: 13, lifetime: 30 },
  fireball: { name: 'Liquidation', size: 40, cost: 4, type: 'spell', dmg: 320, radius: 45, towerMult: 0.35 },
  bolt:     { name: 'Pump Bolt', size: 40, cost: 2, type: 'spell', dmg: 170, radius: 30, towerMult: 0.35 },
  ronin:    { name: 'Shiba Ronin', size: 48, cost: 4, type: 'unit', hp: 620, dmg: 140, hit: 1.0, range: 14, speed: 62, r: 10, sight: 120 },
  pups:     { name: 'Moon Pups', size: 32, cost: 3, type: 'unit', count: 3, hp: 170, dmg: 55, hit: 0.8, range: 10, speed: 82, r: 7, sight: 110 },
  oracle:   { name: 'Ribbit Oracle', size: 44, cost: 4, type: 'unit', hp: 420, dmg: 35, hit: 1.2, range: 70, speed: 40, r: 9, sight: 110, ranged: true, heal: { amount: 45, radius: 65, every: 1.5 } },
  sniper:   { name: 'Swamp Sniper', size: 42, cost: 4, type: 'unit', hp: 260, dmg: 170, hit: 2.0, range: 135, speed: 40, r: 9, sight: 145, ranged: true },
  champion: { name: 'Bull Champion', size: 58, cost: 5, type: 'unit', hp: 1500, dmg: 180, hit: 1.2, range: 16, speed: 44, r: 12, sight: 120, splash: 24, exclusive: true },
};
export const DEFAULT_DECK = ['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt'];
export const IMG = {};
export function loadAssets() {
  const names = [...Object.keys(CARDS), 'tower_p', 'tower_e', 'king_p', 'king_e', 'arena'];
  return Promise.all(names.map((n) => new Promise((res) => {
    const im = new Image(); im.onload = () => { IMG[n + '_flash'] = silhouette(im); res(); }; im.onerror = () => res(); im.src = `assets/${n}.webp`; IMG[n] = im;
  })));
}
function silhouette(im) {
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  return c;
}
const lvlMult = (lvl) => 1 + 0.1 * (lvl - 1);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function startBattle({ canvas, ui, deck, levels, skin, onEnd }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const ents = [], projs = [], fx = [], ruins = [], floats = [];
  let nextId = 1, time = MATCH_TIME, over = false, raf = 0, last = performance.now();
  const crowns = { p: 0, e: 0 };
  const bits = { p: 5, e: 5 };
  const avgLvl = Math.round(deck.reduce((s, c) => s + (levels[c] || 1), 0) / deck.length);
  const pool = shuffle(Object.keys(CARDS).filter((k) => !CARDS[k].exclusive && CARDS[k].type !== 'spell'));
  const aiDeck = [...pool.slice(0, 6), 'fireball', 'bolt'];
  const aiCycle = shuffle(aiDeck.slice());
  let aiThink = 2;

  // player cycle: hand of 4 + queue
  const queue = shuffle(deck.slice());
  const hand = queue.splice(0, 4);
  let selected = -1;

  function tower(team, x, y, king) {
    const hp = king ? 2400 : 1400;
    ents.push({ id: nextId++, team, kind: 'tower', king, x, y, hp, maxHp: hp, dmg: king ? 60 : 50, hit: 0.8, range: 125, r: king ? 24 : 18, cd: 0, active: !king, size: king ? 86 : 68, hitT: 0, atkT: 9 });
  }
  tower('p', 77, 505, false); tower('p', 282, 505, false); tower('p', 180, 588, true);
  tower('e', 77, 150, false); tower('e', 282, 150, false); tower('e', 180, 84, true);

  function spawn(team, key, x, y, lvl) {
    const c = CARDS[key], m = lvlMult(lvl);
    if (c.type === 'spell') {
      const king = ents.find((e) => e.team === team && e.king) || { x: 180, y: team === 'p' ? 588 : 84 };
      projs.push({ x: king.x, y: king.y, sx: king.x, sy: king.y, tx: x, ty: y, speed: 420, spell: c, key, team, m });
      return;
    }
    const n = c.count || 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, off = n > 1 ? 10 : 0;
      ents.push({
        id: nextId++, team, kind: c.type, key, size: c.size, walkT: Math.random() * 6, hitT: 0, atkT: 9, spawnT: 0.35, x: clamp(x + Math.cos(a) * off, 8, W - 8), y: y + Math.sin(a) * off,
        hp: c.hp * m, maxHp: c.hp * m, dmg: c.dmg * m, hit: c.hit, range: c.range, speed: c.speed || 0, r: c.r, sight: c.sight || 0,
        ranged: c.ranged, splash: c.splash || 0, heal: c.heal, healCd: c.heal ? c.heal.every : 0, buildingsOnly: c.buildingsOnly, lifetime: c.lifetime, cd: 0.6, target: null, retarget: 0,
      });
    }
  }

  const alive = (e) => e && e.hp > 0;
  function pickTarget(u) {
    let best = null, bd = Infinity;
    for (const o of ents) {
      if (o.team === u.team || o.hp <= 0) continue;
      const isBuilding = o.kind === 'tower' || o.kind === 'building';
      if (u.buildingsOnly && !isBuilding) continue;
      const d = dist(u, o);
      // units inside sight beat towers; towers/buildings always a fallback
      const score = !isBuilding && d <= u.sight ? d - 1000 : isBuilding ? d : Infinity;
      if (score < bd) { bd = score; best = o; }
    }
    return best;
  }

  function damage(target, amt, team) {
    if (!alive(target)) return;
    target.hp -= amt; target.hitT = 0.15;
    if (amt >= 1) floats.push({ x: target.x + (Math.random() * 10 - 5), y: target.y - (target.size || 30) * 0.6, t: 0.7, txt: Math.round(amt), team });
    if (target.kind === 'tower' && target.king) target.active = true;
    if (target.hp <= 0) onDeath(target, team);
  }
  function areaDamage(x, y, radius, amt, team, towerMult = 1) {
    for (const o of ents) {
      if (o.team === team || o.hp <= 0) continue;
      if (Math.hypot(o.x - x, o.y - y) <= radius + o.r) damage(o, o.kind === 'tower' ? amt * towerMult : amt, team);
    }
  }
  function onDeath(e, byTeam) {
    fx.push({ x: e.x, y: e.y, t: 0.45, max: 0.45, kind: 'boom', r: e.kind === 'tower' ? 50 : 22 });
    if (e.kind !== 'tower') return;
    ruins.push({ x: e.x, y: e.y, team: e.team, king: e.king, size: e.size });
    const other = e.team === 'p' ? 'e' : 'p';
    if (e.king) { crowns[other] = 3; end(); return; }
    crowns[other] += 1;
    const king = ents.find((k) => k.team === e.team && k.king && k.hp > 0);
    if (king) king.active = true;
  }

  function attack(u, t) {
    u.atkT = 0;
    if (u.ranged || u.kind === 'tower' || u.kind === 'building') {
      projs.push({ x: u.x, y: u.y - (u.kind === 'tower' ? u.size * 0.45 : 10), target: t, speed: u.kind === 'unit' ? 340 : 300, dmg: u.dmg, splash: u.splash, team: u.team, style: u.key === 'mage' || u.key === 'oracle' ? 'orb' : u.key === 'archers' ? 'laser' : u.key === 'sniper' ? 'dart' : 'ball' });
    } else if (u.splash) areaDamage(t.x, t.y, u.splash, u.dmg, u.team);
    else damage(t, u.dmg, u.team);
  }

  function moveToward(u, tx, ty, dt) {
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    const s = Math.min(d, u.speed * dt);
    u.x += (dx / d) * s; u.y += (dy / d) * s; u.walkT += dt * 10; u.face = dx < -0.5 ? -1 : dx > 0.5 ? 1 : u.face;
  }

  function step(dt) {
    time -= dt;
    const rate = BIT_RATE * (time <= DOUBLE_AT ? 2 : 1);
    bits.p = Math.min(MAX_BITS, bits.p + rate * dt);
    bits.e = Math.min(MAX_BITS, bits.e + rate * dt);
    if (time <= 0) { time = 0; end(); return; }

    for (const u of ents) {
      u.hitT = Math.max(0, (u.hitT || 0) - dt); u.atkT = (u.atkT ?? 9) + dt;
      if (u.spawnT > 0) { u.spawnT -= dt; continue; }
      if (u.hp <= 0) continue;
      if (u.kind === 'building') { u.hp -= (u.maxHp / u.lifetime) * dt; if (u.hp <= 0) { onDeath(u); continue; } }
      if (u.kind === 'tower' || u.kind === 'building') {
        if (u.kind === 'tower' && !u.active) continue;
        if (!alive(u.target) || dist(u, u.target) > u.range + u.target.r) {
          u.target = null; let bd = Infinity;
          for (const o of ents) if (o.team !== u.team && o.hp > 0 && (o.kind === 'unit') && dist(u, o) <= u.range + o.r && dist(u, o) < bd) { bd = dist(u, o); u.target = o; }
        }
        u.cd -= dt;
        if (u.target && u.cd <= 0) { attack(u, u.target); u.cd = u.hit; }
        continue;
      }
      // mobile unit
      if (u.heal && (u.healCd -= dt) <= 0) {
        u.healCd = u.heal.every;
        let healed = false;
        for (const a of ents) {
          if (a.team !== u.team || a.kind !== 'unit' || a.hp <= 0 || a.hp >= a.maxHp) continue;
          if (dist(a, u) > u.heal.radius) continue;
          const amt = Math.min(u.heal.amount * (u.maxHp / CARDS[u.key].hp), a.maxHp - a.hp);
          a.hp += amt; healed = true;
          floats.push({ x: a.x, y: a.y - (a.size || 30) * 0.6, t: 0.7, txt: '+' + Math.round(amt), team: 'heal' });
        }
        if (healed) fx.push({ x: u.x, y: u.y, t: 0.5, max: 0.5, kind: 'heal', r: u.heal.radius });
      }
      u.retarget -= dt;
      if (!alive(u.target) || u.retarget <= 0) { u.target = pickTarget(u); u.retarget = 0.5; }
      const t = u.target; if (!t) continue;
      const reach = u.range + u.r + t.r;
      if (dist(u, t) <= reach) {
        u.cd -= dt;
        if (u.cd <= 0) { attack(u, t); u.cd = u.hit; }
      } else {
        u.cd = Math.max(u.cd, 0.3);
        const mySideBottom = u.y > (RIVER_TOP + RIVER_BOT) / 2;
        const tBottom = t.y > (RIVER_TOP + RIVER_BOT) / 2;
        if (mySideBottom !== tBottom) {
          const bx = BRIDGES.reduce((a, b) => (Math.abs(b - u.x) < Math.abs(a - u.x) ? b : a));
          const farBank = tBottom ? RIVER_BOT + 8 : RIVER_TOP - 8;
          const nearBank = tBottom ? RIVER_TOP - 8 : RIVER_BOT + 8;
          if (Math.abs(u.x - bx) > 4) moveToward(u, bx, nearBank, dt); else moveToward(u, bx, farBank, dt);
        } else moveToward(u, t.x, t.y, dt);
      }
    }
    // separation
    const units = ents.filter((e) => e.kind === 'unit' && e.hp > 0);
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j], d = dist(a, b), min = a.r + b.r;
      if (d > 0 && d < min) { const p = (min - d) / 2, nx = (b.x - a.x) / d, ny = (b.y - a.y) / d; a.x -= nx * p; a.y -= ny * p; b.x += nx * p; b.y += ny * p; }
    }
    for (const u of units) u.x = clamp(u.x, u.r, W - u.r);

    for (const p of projs) {
      const tx = p.target ? p.target.x : p.tx, ty = p.target ? p.target.y : p.ty;
      const d = Math.hypot(tx - p.x, ty - p.y), s = p.speed * dt;
      if (d <= s) {
        p.done = true;
        if (p.spell) { areaDamage(tx, ty, p.spell.radius, p.spell.dmg * p.m, p.team, p.spell.towerMult); fx.push({ x: tx, y: ty, t: 0.5, max: 0.5, kind: p.key === 'bolt' ? 'zap' : 'blast', r: p.spell.radius }); }
        else if (p.splash) { areaDamage(tx, ty, p.splash, p.dmg, p.team); fx.push({ x: tx, y: ty, t: 0.3, max: 0.3, kind: 'orb', r: p.splash }); }
        else damage(p.target, p.dmg, p.team);
      } else { p.x += ((tx - p.x) / d) * s; p.y += ((ty - p.y) / d) * s; }
    }
    for (let i = projs.length - 1; i >= 0; i--) if (projs[i].done) projs.splice(i, 1);
    for (let i = ents.length - 1; i >= 0; i--) if (ents[i].hp <= 0) ents.splice(i, 1);
    for (let i = fx.length - 1; i >= 0; i--) if ((fx[i].t -= dt) <= 0) fx.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].y -= 30 * dt; if ((floats[i].t -= dt) <= 0) floats.splice(i, 1); }

    aiStep(dt);
  }

  // ---------- AI ----------
  function aiStep(dt) {
    aiThink -= dt;
    if (aiThink > 0) return;
    aiThink = 0.8 + Math.random() * 1.5;
    const key = aiCycle[0], c = CARDS[key];
    if (bits.e < c.cost) return;
    const threats = ents.filter((e) => e.team === 'p' && e.kind === 'unit' && e.y < 330);
    let x, y;
    if (c.type === 'spell') {
      const enemies = ents.filter((e) => e.team === 'p' && e.kind === 'unit');
      let best = null, bestN = 1;
      for (const a of enemies) { const n = enemies.filter((b) => dist(a, b) < c.radius).length; if (n > bestN) { bestN = n; best = a; } }
      if (!best) { aiCycle.push(aiCycle.shift()); return; }
      x = best.x; y = best.y;
    } else if (threats.length) {
      const t = threats[0]; x = clamp(t.x + (Math.random() * 40 - 20), 20, W - 20); y = clamp(t.y - 50, 110, RIVER_TOP - 15);
    } else {
      if (bits.e < Math.min(MAX_BITS - 1, c.cost + 3)) return; // save up for a push
      x = BRIDGES[Math.random() < 0.5 ? 0 : 1] + (Math.random() * 30 - 15); y = c.type === 'building' ? 240 : 170 + Math.random() * 120;
    }
    bits.e -= c.cost;
    spawn('e', key, x, y, avgLvl);
    aiCycle.push(aiCycle.shift());
  }

  // ---------- input ----------
  function toArena(ev) {
    const r = canvas.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H);
    return { x: (ev.clientX - r.left - (r.width - W * s) / 2) / s, y: (ev.clientY - r.top - (r.height - H * s) / 2) / s };
  }
  function validDrop(key, p) {
    if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) return false;
    if (CARDS[key].type === 'spell') return true;
    return p.y >= RIVER_BOT + 6 && p.y <= H - 8;
  }
  function onPointer(ev) {
    if (over || selected < 0) return;
    const key = hand[selected], c = CARDS[key], p = toArena(ev);
    if (!validDrop(key, p)) { ui.toast('Deploy on your side of the river'); return; }
    if (bits.p < c.cost) { ui.toast('Not enough bits'); return; }
    bits.p -= c.cost;
    spawn('p', key, p.x, p.y, levels[key] || 1);
    queue.push(key);
    hand[selected] = queue.shift();
    selected = -1;
    renderHand();
  }
  canvas.addEventListener('pointerdown', onPointer);

  function renderHand() {
    ui.hand.innerHTML = '';
    hand.forEach((key, i) => {
      const c = CARDS[key], el = document.createElement('button');
      el.className = 'card' + (i === selected ? ' sel' : '') + (bits.p < c.cost ? ' poor' : '');
      el.innerHTML = `<img src="assets/${key}.webp" alt=""><span class="cost">${c.cost}</span><span class="nm">${c.name}</span>`;
      el.onclick = () => { selected = selected === i ? -1 : i; renderHand(); };
      ui.hand.appendChild(el);
    });
    const n = CARDS[queue[0]];
    ui.next.innerHTML = n ? `<img src="assets/${queue[0]}.webp" alt="">` : '';
  }

  // ---------- render ----------
  const TEAM = { p: { main: '#F7931A', dark: '#8a4b00', glow: skin === 'skin_genesis' ? '#b06bff' : skin === 'skin_royal' ? '#FFC93C' : null }, e: { main: '#E0344B', dark: '#5a0f1c', glow: null } };
  function sprite(name, x, y, h, opts = {}) {
    const im = IMG[name]; if (!im || !im.naturalWidth) return;
    const w = h * (im.naturalWidth / im.naturalHeight);
    ctx.save(); ctx.translate(x, y);
    if (opts.flip) ctx.scale(-1, 1);
    if (opts.sx || opts.sy) ctx.scale(opts.sx || 1, opts.sy || 1);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.drawImage(im, -w / 2, -h, w, h); // anchored at feet
    if (opts.flash && IMG[name + '_flash']) { ctx.globalAlpha = opts.flash; ctx.drawImage(IMG[name + '_flash'], -w / 2, -h, w, h); }
    ctx.restore();
  }
  function shadow(x, y, rx) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.42, 0, 0, Math.PI * 2); ctx.fill(); }
  function teamRing(x, y, rx, team) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.42, 0, 0, Math.PI * 2);
    ctx.lineWidth = 2.5; ctx.strokeStyle = TEAM[team].main; ctx.stroke();
  }
  function hpBar(x, y, w, frac, team, lvlText) {
    const h = 6;
    ctx.fillStyle = 'rgba(15,10,35,.85)'; roundRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3, 3); ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, team === 'p' ? '#ffd27a' : '#ff8a98'); g.addColorStop(1, TEAM[team].main);
    ctx.fillStyle = g; roundRect(x - w / 2, y, w * clamp(frac, 0, 1), h, 2); ctx.fill();
    if (lvlText) {
      ctx.fillStyle = TEAM[team].main; ctx.beginPath(); ctx.arc(x - w / 2 - 6, y + h / 2, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lvlText, x - w / 2 - 6, y + h / 2 + 0.5);
    }
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, Math.max(0, w), h, r) : ctx.rect(x, y, Math.max(0, w), h); }

  function draw() {
    if (IMG.arena?.naturalWidth) ctx.drawImage(IMG.arena, 0, 0, W, H); else { ctx.fillStyle = '#4c9a3a'; ctx.fillRect(0, 0, W, H); }
    // animated river shimmer
    const sh = (performance.now() / 1000) % 1;
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    for (let x = -40 + sh * 40; x < W; x += 40) ctx.fillRect(x, RIVER_TOP + 6, 14, 2);

    if (selected >= 0 && CARDS[hand[selected]].type !== 'spell') {
      ctx.fillStyle = 'rgba(247,147,26,.16)'; ctx.fillRect(0, RIVER_BOT + 6, W, H - RIVER_BOT - 14);
      ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,201,60,.8)'; ctx.lineWidth = 2; ctx.strokeRect(2, RIVER_BOT + 6, W - 4, H - RIVER_BOT - 16); ctx.setLineDash([]);
    }

    for (const r of ruins) {
      shadow(r.x, r.y + 8, r.size * 0.42);
      sprite((r.king ? 'king_' : 'tower_') + r.team, r.x, r.y + 14, r.size, { sy: 0.35, alpha: 0.55 });
      ctx.fillStyle = 'rgba(40,30,30,.45)'; ctx.beginPath(); ctx.ellipse(r.x, r.y + 6, r.size * 0.34, r.size * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    }

    const list = ents.slice().sort((a, b) => a.y - b.y);
    for (const e of list) {
      if (e.kind === 'tower') {
        const name = (e.king ? 'king_' : 'tower_') + e.team;
        if (e.team === 'p' && TEAM.p.glow) { ctx.fillStyle = TEAM.p.glow + '55'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, e.size * 0.55, e.size * 0.24, 0, 0, Math.PI * 2); ctx.fill(); }
        shadow(e.x, e.y + 8, e.size * 0.42);
        const recoil = e.atkT < 0.12 ? 0.96 : 1;
        sprite(name, e.x, e.y + 14, e.size, { sy: recoil, flash: e.hitT > 0 ? 0.35 : 0, alpha: e.king && !e.active ? 0.92 : 1 });
        if (e.king && !e.active) { ctx.font = '14px serif'; ctx.textAlign = 'center'; ctx.fillText('💤', e.x + e.size * 0.35, e.y - e.size * 0.62); }
        hpBar(e.x, e.y - e.size * 0.78, e.king ? 56 : 44, e.hp / e.maxHp, e.team);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(Math.max(0, Math.ceil(e.hp)), e.x, e.y - e.size * 0.78 - 11);
        continue;
      }
      const spawning = e.spawnT > 0;
      const bob = e.kind === 'unit' && !spawning ? Math.abs(Math.sin(e.walkT)) * 2.5 : 0;
      const atk = e.atkT < 0.15 ? 1 + (0.15 - e.atkT) * 1.2 : 1;
      const drop = spawning ? e.spawnT * 120 : 0;
      shadow(e.x, e.y, e.size * 0.3);
      teamRing(e.x, e.y, e.size * 0.32, e.team);
      sprite(e.key, e.x, e.y - bob - drop + 2, e.size, { flip: e.face === -1, sx: atk, sy: 2 - atk, flash: e.hitT > 0 ? 0.5 : 0, alpha: spawning ? 0.6 : 1 });
      if (e.hp < e.maxHp || e.kind === 'building') hpBar(e.x, e.y - e.size - 8, Math.max(22, e.size * 0.55), e.hp / e.maxHp, e.team);
    }

    for (const p of projs) {
      if (p.spell) {
        const total = Math.hypot(p.tx - p.sx, p.ty - p.sy) || 1, done = 1 - Math.hypot(p.tx - p.x, p.ty - p.y) / total;
        const arc = Math.sin(done * Math.PI) * 60;
        shadow(p.x, p.y, 10);
        sprite(p.key, p.x, p.y - arc + 20, 40);
        continue;
      }
      ctx.save();
      if (p.style === 'laser') {
        const tx = p.target?.x ?? p.x, ty = p.target?.y ?? p.y, ang = Math.atan2(ty - p.y, tx - p.x);
        ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 8;
        ctx.fillStyle = '#ff5050'; ctx.fillRect(-10, -1.5, 20, 3); ctx.fillStyle = '#fff'; ctx.fillRect(-6, -0.6, 12, 1.2);
      } else if (p.style === 'dart') {
        const tx = p.target?.x ?? p.x, ty = p.target?.y ?? p.y;
        ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(ty - p.y, tx - p.x)); ctx.shadowColor = '#F7931A'; ctx.shadowBlur = 6;
        ctx.fillStyle = '#c6ff3d'; ctx.fillRect(-7, -1.2, 14, 2.4); ctx.fillStyle = '#F7931A'; ctx.fillRect(4, -1.6, 4, 3.2);
      } else if (p.style === 'orb') {
        ctx.shadowColor = '#2EE6A6'; ctx.shadowBlur = 12; ctx.fillStyle = '#9fffdc'; ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = p.team === 'p' ? '#3a2a10' : '#2a1030'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = p.team === 'p' ? '#FFC93C' : '#ff7a8a'; ctx.beginPath(); ctx.arc(p.x - 1, p.y - 1, 1.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    for (const f of fx) {
      const k = f.t / f.max, r = f.r * (1.15 - k * 0.4);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      if (f.kind === 'heal') { g.addColorStop(0, `rgba(46,230,166,${k * 0.15})`); g.addColorStop(0.85, `rgba(46,230,166,${k * 0.45})`); g.addColorStop(1, 'rgba(46,230,166,0)'); }
      else if (f.kind === 'zap') { g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(0.4, `rgba(46,230,166,${k * 0.8})`); g.addColorStop(1, 'rgba(46,230,166,0)'); }
      else if (f.kind === 'orb') { g.addColorStop(0, `rgba(200,255,235,${k})`); g.addColorStop(1, 'rgba(46,230,166,0)'); }
      else { g.addColorStop(0, `rgba(255,240,180,${k})`); g.addColorStop(0.45, `rgba(247,147,26,${k * 0.85})`); g.addColorStop(1, 'rgba(224,52,75,0)'); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
      if (f.kind === 'zap' && k > 0.5) {
        ctx.strokeStyle = '#eafff7'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(f.x + 8, f.y - 120);
        for (let i = 1; i <= 6; i++) ctx.lineTo(f.x + (i % 2 ? -10 : 10), f.y - 120 + i * 20); ctx.stroke();
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 11px system-ui';
    for (const t of floats) {
      ctx.globalAlpha = Math.min(1, t.t * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#1a0f33';
      ctx.strokeText(t.txt, t.x, t.y); ctx.fillStyle = t.team === 'heal' ? '#2EE6A6' : t.team === 'p' ? '#FFC93C' : '#ff8a98'; ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  let lastBitsInt = -1;
  function hud() {
    const m = Math.floor(time / 60), s = Math.floor(time % 60);
    ui.timer.textContent = `${m}:${String(s).padStart(2, '0')}${time <= DOUBLE_AT ? ' ×2' : ''}`;
    ui.pc.textContent = `👑 ${crowns.p}`; ui.ec.textContent = `👑 ${crowns.e}`;
    ui.bitsFill.style.width = `${(bits.p / MAX_BITS) * 100}%`;
    const bi = Math.floor(bits.p);
    ui.bitsText.textContent = bi;
    if (bi !== lastBitsInt) { lastBitsInt = bi; renderHand(); }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!over) step(dt);
    draw(); hud();
    if (!over) raf = requestAnimationFrame(loop);
  }

  function end() {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('pointerdown', onPointer);
    const result = crowns.p > crowns.e ? 'win' : crowns.p < crowns.e ? 'loss' : 'draw';
    setTimeout(() => onEnd({ result, crowns: { ...crowns } }), 600);
  }

  renderHand();
  raf = requestAnimationFrame(loop);
  return { quit: () => { crowns.e = Math.max(crowns.e, crowns.p + 1); end(); } };
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
