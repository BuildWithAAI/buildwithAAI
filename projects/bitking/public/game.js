// BitKing battle engine. Logical arena: 360 x 560. Player is bottom (team 'p'), AI top (team 'e').
export const W = 360, H = 560;
const RIVER_TOP = 265, RIVER_BOT = 295, BRIDGES = [80, 280];
const MATCH_TIME = 180, DOUBLE_AT = 60, MAX_BITS = 10, BIT_RATE = 1 / 2.8;

export const CARDS = {
  knight:   { name: 'Byte Knight', icon: '🗡️', cost: 3, type: 'unit', hp: 700, dmg: 80, hit: 1.1, range: 14, speed: 42, r: 10, sight: 110 },
  archers:  { name: 'Pixel Archers', icon: '🏹', cost: 3, type: 'unit', count: 2, hp: 200, dmg: 45, hit: 1.0, range: 95, speed: 48, r: 8, sight: 120, ranged: true },
  golem:    { name: 'Block Golem', icon: '🗿', cost: 5, type: 'unit', hp: 1900, dmg: 120, hit: 1.5, range: 14, speed: 28, r: 14, sight: 0, buildingsOnly: true },
  swarm:    { name: 'Bug Swarm', icon: '🐞', cost: 2, type: 'unit', count: 4, hp: 80, dmg: 40, hit: 0.9, range: 10, speed: 72, r: 6, sight: 100 },
  mage:     { name: 'Hash Mage', icon: '🧙', cost: 4, type: 'unit', hp: 330, dmg: 110, hit: 1.4, range: 85, speed: 42, r: 9, sight: 120, ranged: true, splash: 28 },
  cannon:   { name: 'Byte Cannon', icon: '💣', cost: 3, type: 'building', hp: 550, dmg: 70, hit: 0.9, range: 105, r: 13, lifetime: 30 },
  fireball: { name: 'Fireball', icon: '🔥', cost: 4, type: 'spell', dmg: 320, radius: 45, towerMult: 0.35 },
  bolt:     { name: 'Bit Bolt', icon: '⚡', cost: 2, type: 'spell', dmg: 170, radius: 30, towerMult: 0.35 },
  champion: { name: 'Bit Champion', icon: '🦁', cost: 5, type: 'unit', hp: 1500, dmg: 180, hit: 1.2, range: 16, speed: 44, r: 12, sight: 120, splash: 24, exclusive: true },
};
export const DEFAULT_DECK = ['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt'];
const lvlMult = (lvl) => 1 + 0.1 * (lvl - 1);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function startBattle({ canvas, ui, deck, levels, skin, onEnd }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const ents = [], projs = [], fx = [];
  let nextId = 1, time = MATCH_TIME, over = false, raf = 0, last = performance.now();
  const crowns = { p: 0, e: 0 };
  const bits = { p: 5, e: 5 };
  const avgLvl = Math.round(deck.reduce((s, c) => s + (levels[c] || 1), 0) / deck.length);
  const aiDeck = DEFAULT_DECK.slice();
  const aiCycle = shuffle(aiDeck.slice());
  let aiThink = 2;

  // player cycle: hand of 4 + queue
  const queue = shuffle(deck.slice());
  const hand = queue.splice(0, 4);
  let selected = -1;

  function tower(team, x, y, king) {
    const hp = king ? 2400 : 1400;
    ents.push({ id: nextId++, team, kind: 'tower', king, x, y, hp, maxHp: hp, dmg: king ? 60 : 50, hit: 0.8, range: 120, r: king ? 20 : 16, cd: 0, active: !king });
  }
  tower('p', 80, 450, false); tower('p', 280, 450, false); tower('p', 180, 515, true);
  tower('e', 80, 110, false); tower('e', 280, 110, false); tower('e', 180, 45, true);

  function spawn(team, key, x, y, lvl) {
    const c = CARDS[key], m = lvlMult(lvl);
    if (c.type === 'spell') {
      const king = ents.find((e) => e.team === team && e.king) || { x: 180, y: team === 'p' ? 515 : 45 };
      projs.push({ x: king.x, y: king.y, tx: x, ty: y, speed: 420, spell: c, team, m, icon: c.icon });
      return;
    }
    const n = c.count || 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, off = n > 1 ? 10 : 0;
      ents.push({
        id: nextId++, team, kind: c.type, key, icon: c.icon, x: clamp(x + Math.cos(a) * off, 8, W - 8), y: y + Math.sin(a) * off,
        hp: c.hp * m, maxHp: c.hp * m, dmg: c.dmg * m, hit: c.hit, range: c.range, speed: c.speed || 0, r: c.r, sight: c.sight || 0,
        ranged: c.ranged, splash: c.splash || 0, buildingsOnly: c.buildingsOnly, lifetime: c.lifetime, cd: 0.6, target: null, retarget: 0,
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
    target.hp -= amt;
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
    fx.push({ x: e.x, y: e.y, t: 0.4, kind: 'boom' });
    if (e.kind !== 'tower') return;
    const other = e.team === 'p' ? 'e' : 'p';
    if (e.king) { crowns[other] = 3; end(); return; }
    crowns[other] += 1;
    const king = ents.find((k) => k.team === e.team && k.king && k.hp > 0);
    if (king) king.active = true;
  }

  function attack(u, t) {
    if (u.ranged || u.kind === 'tower' || u.kind === 'building') {
      projs.push({ x: u.x, y: u.y, target: t, speed: 320, dmg: u.dmg, splash: u.splash, team: u.team });
    } else if (u.splash) areaDamage(t.x, t.y, u.splash, u.dmg, u.team);
    else damage(t, u.dmg, u.team);
  }

  function moveToward(u, tx, ty, dt) {
    const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    const s = Math.min(d, u.speed * dt);
    u.x += (dx / d) * s; u.y += (dy / d) * s;
  }

  function step(dt) {
    time -= dt;
    const rate = BIT_RATE * (time <= DOUBLE_AT ? 2 : 1);
    bits.p = Math.min(MAX_BITS, bits.p + rate * dt);
    bits.e = Math.min(MAX_BITS, bits.e + rate * dt);
    if (time <= 0) { time = 0; end(); return; }

    for (const u of ents) {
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
        if (p.spell) { areaDamage(tx, ty, p.spell.radius, p.spell.dmg * p.m, p.team, p.spell.towerMult); fx.push({ x: tx, y: ty, t: 0.35, kind: 'blast', r: p.spell.radius }); }
        else if (p.splash) areaDamage(tx, ty, p.splash, p.dmg, p.team);
        else damage(p.target, p.dmg, p.team);
      } else { p.x += ((tx - p.x) / d) * s; p.y += ((ty - p.y) / d) * s; }
    }
    for (let i = projs.length - 1; i >= 0; i--) if (projs[i].done) projs.splice(i, 1);
    for (let i = ents.length - 1; i >= 0; i--) if (ents[i].hp <= 0) ents.splice(i, 1);
    for (let i = fx.length - 1; i >= 0; i--) if ((fx[i].t -= dt) <= 0) fx.splice(i, 1);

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
      const t = threats[0]; x = clamp(t.x + (Math.random() * 40 - 20), 20, W - 20); y = clamp(t.y - 50, 60, RIVER_TOP - 15);
    } else {
      if (bits.e < Math.min(MAX_BITS - 1, c.cost + 3)) return; // save up for a push
      x = BRIDGES[Math.random() < 0.5 ? 0 : 1] + (Math.random() * 30 - 15); y = c.type === 'building' ? 200 : 150 + Math.random() * 90;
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
      el.innerHTML = `<span class="cost">${c.cost}</span>${c.icon}<span class="nm">${c.name}</span>`;
      el.onclick = () => { selected = selected === i ? -1 : i; renderHand(); };
      ui.hand.appendChild(el);
    });
    const n = CARDS[queue[0]];
    ui.next.innerHTML = n ? n.icon : '';
  }

  // ---------- render ----------
  const teamColor = { p: skin === 'skin_genesis' ? '#b06bff' : skin === 'skin_royal' ? '#ffd23f' : '#4d8dff', e: '#ff5d5d' };
  function draw() {
    ctx.fillStyle = '#3d8b3d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#367d36';
    for (let y = 0; y < H; y += 40) for (let x = (y / 40) % 2 ? 0 : 40; x < W; x += 80) ctx.fillRect(x, y, 40, 40);
    ctx.fillStyle = '#2f7fd1'; ctx.fillRect(0, RIVER_TOP, W, RIVER_BOT - RIVER_TOP);
    ctx.fillStyle = '#8a5a2b'; for (const bx of BRIDGES) ctx.fillRect(bx - 20, RIVER_TOP - 4, 40, RIVER_BOT - RIVER_TOP + 8);
    if (selected >= 0 && CARDS[hand[selected]].type !== 'spell') { ctx.fillStyle = '#ffffff22'; ctx.fillRect(0, RIVER_BOT + 6, W, H - RIVER_BOT - 14); }

    for (const e of ents) {
      const col = teamColor[e.team];
      if (e.kind === 'tower') {
        const s = e.r * 1.6;
        ctx.fillStyle = '#555'; ctx.fillRect(e.x - s / 2 - 3, e.y - s / 2 - 3, s + 6, s + 6);
        ctx.fillStyle = col; ctx.fillRect(e.x - s / 2, e.y - s / 2, s, s);
        ctx.font = `${e.king ? 22 : 16}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e.king ? '👑' : '🏰', e.x, e.y);
        if (e.king && !e.active) { ctx.font = '10px sans-serif'; ctx.fillText('💤', e.x + 16, e.y - 16); }
      } else {
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fillStyle = col + 'cc'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#0006'; ctx.stroke();
        ctx.font = `${Math.round(e.r * 1.4)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e.icon, e.x, e.y + 1);
      }
      if (e.hp < e.maxHp || e.kind === 'tower') {
        const w = e.kind === 'tower' ? 36 : e.r * 2.2, y = e.y - e.r - (e.kind === 'tower' ? 12 : 7);
        ctx.fillStyle = '#000a'; ctx.fillRect(e.x - w / 2, y, w, 4);
        ctx.fillStyle = col; ctx.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
    }
    for (const p of projs) {
      if (p.spell) { ctx.font = '18px serif'; ctx.textAlign = 'center'; ctx.fillText(p.icon, p.x, p.y); }
      else { ctx.fillStyle = p.team === 'p' ? '#fff' : '#ffd0d0'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
    }
    for (const f of fx) {
      ctx.beginPath(); ctx.arc(f.x, f.y, f.kind === 'blast' ? f.r : 14 * (1 - f.t / 0.4) + 4, 0, Math.PI * 2);
      ctx.fillStyle = f.kind === 'blast' ? `rgba(255,140,0,${f.t})` : `rgba(255,255,255,${f.t})`; ctx.fill();
    }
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
