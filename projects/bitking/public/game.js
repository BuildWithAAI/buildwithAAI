// BitKing renderer + input. Game rules live in sim.js (shared with the balance simulator).
import { createBattle, CARDS, DEFAULT_DECK, W, H, RIVER_TOP, RIVER_BOT, MAX_BITS, DOUBLE_AT, clamp, shuffle } from './sim.js';
export { CARDS, DEFAULT_DECK };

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

/** Player "king level": mean of the 4 highest card levels in the deck. Used for towers and the AI. */
export function kingLevel(deck, levels) {
  const top = deck.map((k) => levels[k] || 1).sort((a, b) => b - a).slice(0, 4);
  return Math.max(1, Math.round(top.reduce((s, v) => s + v, 0) / top.length));
}

export function startBattle({ canvas, ui, deck, levels, skin, aiDeck, onEnd }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const kl = kingLevel(deck, levels);
  const pool = shuffle(Object.keys(CARDS).filter((k) => CARDS[k].type !== 'spell'));
  const enemyDeck = aiDeck || [...pool.slice(0, 6), 'fireball', 'bolt'];
  const enemyLevels = Object.fromEntries(enemyDeck.map((k) => [k, kl]));
  let ended = false, raf = 0, last = performance.now(), selected = -1;

  const b = createBattle({
    decks: { p: deck, e: enemyDeck }, levels: { p: levels, e: enemyLevels }, towerLevel: { p: kl, e: kl }, ai: { e: true },
    onEvent: (ev) => {
      if (ev.type === 'overtime') ui.toast('⏱ Overtime! Next tower wins', 2500);
      if (ev.type === 'end') end(ev);
    },
  });
  const hand = b.hands.p;

  // ---------- input ----------
  function toArena(ev) {
    const r = canvas.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H);
    return { x: (ev.clientX - r.left - (r.width - W * s) / 2) / s, y: (ev.clientY - r.top - (r.height - H * s) / 2) / s };
  }
  function onPointer(ev) {
    if (b.over || selected < 0) return;
    const p = toArena(ev);
    const err = b.play('p', selected, p.x, p.y);
    if (err === 'bad_drop') return ui.toast('Deploy on your side of the river');
    if (err === 'no_bits') return ui.toast('Not enough Bits');
    if (err) return;
    selected = -1; renderHand();
  }
  canvas.addEventListener('pointerdown', onPointer);

  function renderHand() {
    ui.hand.innerHTML = '';
    hand.forEach((key, i) => {
      const c = CARDS[key], el = document.createElement('button');
      el.className = 'card' + (i === selected ? ' sel' : '') + (b.bits.p < c.cost ? ' poor' : '');
      el.innerHTML = `<img src="assets/${key}.webp" alt=""><span class="cost">${c.cost}</span><span class="nm">${c.name}</span>`;
      el.onclick = () => { selected = selected === i ? -1 : i; renderHand(); if (selected >= 0) ui.toast(c.ability, 1800); };
      ui.hand.appendChild(el);
    });
    const n = b.queues.p[0];
    ui.next.innerHTML = n ? `<img src="assets/${n}.webp" alt="">` : '';
  }

  // ---------- render ----------
  const TEAM = { p: { main: '#F7931A', glow: skin === 'skin_genesis' ? '#b06bff' : skin === 'skin_royal' ? '#FFC93C' : null }, e: { main: '#E0344B', glow: null } };
  function sprite(name, x, y, h, opts = {}) {
    const im = IMG[name]; if (!im || !im.naturalWidth) return;
    const w = h * (im.naturalWidth / im.naturalHeight);
    ctx.save(); ctx.translate(x, y);
    if (opts.flip) ctx.scale(-1, 1);
    if (opts.sx || opts.sy) ctx.scale(opts.sx || 1, opts.sy || 1);
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.drawImage(im, -w / 2, -h, w, h);
    if (opts.flash && IMG[name + '_flash']) { ctx.globalAlpha = opts.flash; ctx.drawImage(IMG[name + '_flash'], -w / 2, -h, w, h); }
    ctx.restore();
  }
  function shadow(x, y, rx, a = 0.28) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.42, 0, 0, Math.PI * 2); ctx.fill(); }
  function ring(x, y, rx, color, w = 2.5) { ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.42, 0, 0, Math.PI * 2); ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke(); }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, Math.max(0, w), h, r) : ctx.rect(x, y, Math.max(0, w), h); }
  function hpBar(x, y, w, frac, team) {
    const h = 6;
    ctx.fillStyle = 'rgba(15,10,35,.85)'; roundRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3, 3); ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, team === 'p' ? '#ffd27a' : '#ff8a98'); g.addColorStop(1, TEAM[team].main);
    ctx.fillStyle = g; roundRect(x - w / 2, y, w * clamp(frac, 0, 1), h, 2); ctx.fill();
  }
  function zone(x, y, w, h) {
    ctx.fillStyle = 'rgba(247,147,26,.16)'; ctx.fillRect(x, y, w, h);
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,201,60,.8)'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y, w - 4, h); ctx.setLineDash([]);
  }

  function draw() {
    if (IMG.arena?.naturalWidth) ctx.drawImage(IMG.arena, 0, 0, W, H); else { ctx.fillStyle = '#4c9a3a'; ctx.fillRect(0, 0, W, H); }
    const sh = (performance.now() / 1000) % 1;
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    for (let x = -40 + sh * 40; x < W; x += 40) ctx.fillRect(x, RIVER_TOP + 6, 14, 2);

    if (selected >= 0 && CARDS[hand[selected]].type !== 'spell') {
      zone(0, RIVER_BOT + 6, W, H - RIVER_BOT - 14);
      if (b.guardDown.e[0]) zone(0, 216, W / 2, RIVER_TOP - 6 - 216);
      if (b.guardDown.e[1]) zone(W / 2, 216, W / 2, RIVER_TOP - 6 - 216);
    }

    for (const r of b.ruins) {
      shadow(r.x, r.y + 8, r.size * 0.42);
      sprite((r.king ? 'king_' : 'tower_') + r.team, r.x, r.y + 14, r.size, { sy: 0.35, alpha: 0.55 });
    }

    const list = b.ents.slice().sort((a, c) => (a.y - (a.air ? 1000 : 0)) - (c.y - (c.air ? 1000 : 0)) || 0).sort((a, c) => (a.air === c.air ? a.y - c.y : a.air ? 1 : -1));
    for (const e of list) {
      if (e.kind === 'tower') {
        const name = (e.king ? 'king_' : 'tower_') + e.team;
        if (e.team === 'p' && TEAM.p.glow) { ctx.fillStyle = TEAM.p.glow + '55'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, e.size * 0.55, e.size * 0.24, 0, 0, Math.PI * 2); ctx.fill(); }
        shadow(e.x, e.y + 8, e.size * 0.42);
        sprite(name, e.x, e.y + 14, e.size, { sy: e.atkT < 0.12 ? 0.96 : 1, flash: e.hitT > 0 ? 0.35 : 0 });
        if (e.king && !e.active) { ctx.font = '14px serif'; ctx.textAlign = 'center'; ctx.fillText('💤', e.x + e.size * 0.35, e.y - e.size * 0.62); }
        hpBar(e.x, e.y - e.size * 0.78, e.king ? 56 : 44, e.hp / e.maxHp, e.team);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(Math.max(0, Math.ceil(e.hp)), e.x, e.y - e.size * 0.78 - 11);
        continue;
      }
      const spawning = e.spawnT > 0;
      const lift = e.air ? 22 + Math.sin(e.walkT * 0.6) * 2 : 0;
      const bob = e.kind === 'unit' && !spawning && !e.air ? Math.abs(Math.sin(e.walkT)) * 2.5 : 0;
      const atk = e.atkT < 0.15 ? 1 + (0.15 - e.atkT) * 1.2 : 1;
      const drop = spawning ? Math.min(e.spawnT, 0.35) * 120 : 0;
      shadow(e.x, e.y, e.size * 0.3, e.air ? 0.18 : 0.28);
      ring(e.x, e.y, e.size * 0.32, TEAM[e.team].main);
      if (e.slowT > 0) ring(e.x, e.y, e.size * 0.38, '#9cff3d', 2);
      if (e.charged) ring(e.x, e.y, e.size * 0.42, '#FFC93C', 3);
      if (e.dashing) { ctx.fillStyle = 'rgba(46,230,166,.35)'; ctx.beginPath(); ctx.ellipse(e.x - e.vx * 0.06, e.y - e.vy * 0.06, e.size * 0.3, e.size * 0.18, 0, 0, Math.PI * 2); ctx.fill(); }
      const alpha = spawning ? 0.55 : e.hidden ? 0.42 : 1;
      sprite(e.key, e.x, e.y - bob - drop - lift + 2, e.size, { flip: e.face === -1, sx: atk, sy: 2 - atk, flash: e.hitT > 0 ? 0.5 : 0, alpha });
      if (spawning) { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(e.x, e.y - e.size * 0.5 - lift, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - e.spawnT)); ctx.stroke(); }
      if (e.stunT > 0) { ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.fillText('⚡', e.x, e.y - e.size - lift - 2); }
      if (e.hp < e.maxHp || e.kind === 'building') hpBar(e.x, e.y - e.size - 8 - lift, Math.max(22, e.size * 0.55), e.hp / e.maxHp, e.team);
    }

    for (const p of b.projs) {
      if (p.spell) {
        const total = Math.hypot(p.tx - p.sx, p.ty - p.sy) || 1, done = 1 - Math.hypot(p.tx - p.x, p.ty - p.y) / total;
        shadow(p.x, p.y, 10); sprite(p.key, p.x, p.y - Math.sin(done * Math.PI) * 60 + 20, 40);
        continue;
      }
      ctx.save();
      const tx = p.target?.x ?? p.x, ty = (p.target?.y ?? p.y) - (p.target?.air ? 22 : 0);
      if (p.style === 'laser') {
        ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(ty - p.y, tx - p.x)); ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 8;
        ctx.fillStyle = '#ff5050'; ctx.fillRect(-10, -1.5, 20, 3); ctx.fillStyle = '#fff'; ctx.fillRect(-6, -0.6, 12, 1.2);
      } else if (p.style === 'dart') {
        ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(ty - p.y, tx - p.x)); ctx.shadowColor = '#9cff3d'; ctx.shadowBlur = 6;
        ctx.fillStyle = '#c6ff3d'; ctx.fillRect(-7, -1.2, 14, 2.4); ctx.fillStyle = '#F7931A'; ctx.fillRect(4, -1.6, 4, 3.2);
      } else if (p.style === 'orb') {
        ctx.shadowColor = '#2EE6A6'; ctx.shadowBlur = 12; ctx.fillStyle = '#9fffdc'; ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
      } else if (p.style === 'hash') {
        ctx.shadowColor = '#F7931A'; ctx.shadowBlur = 14; ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = p.team === 'p' ? '#3a2a10' : '#2a1030'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = p.team === 'p' ? '#FFC93C' : '#ff7a8a'; ctx.beginPath(); ctx.arc(p.x - 1, p.y - 1, 1.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    for (const f of b.fx) {
      const k = f.t / f.max, r = f.r * (1.15 - k * 0.4);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      if (f.kind === 'heal') { g.addColorStop(0, `rgba(46,230,166,${k * 0.15})`); g.addColorStop(0.85, `rgba(46,230,166,${k * 0.45})`); g.addColorStop(1, 'rgba(46,230,166,0)'); }
      else if (f.kind === 'splash') { g.addColorStop(0, `rgba(120,200,255,${k * 0.8})`); g.addColorStop(1, 'rgba(60,140,255,0)'); }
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
    for (const t of b.floats) {
      ctx.globalAlpha = Math.min(1, t.t * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#1a0f33';
      ctx.strokeText(t.txt, t.x, t.y); ctx.fillStyle = t.team === 'heal' ? '#2EE6A6' : t.team === 'p' ? '#FFC93C' : '#ff8a98'; ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  let lastBitsInt = -1;
  function hud() {
    const t = Math.max(0, b.time), m = Math.floor(t / 60), s = Math.floor(t % 60);
    const mult = b.overtime ? (b.time > 60 ? ' ×2' : ' ×3') : b.time <= DOUBLE_AT ? ' ×2' : '';
    ui.timer.textContent = `${b.overtime ? 'OT ' : ''}${m}:${String(s).padStart(2, '0')}${mult}`;
    ui.pc.textContent = `👑 ${b.crowns.p}`; ui.ec.textContent = `👑 ${b.crowns.e}`;
    ui.bitsFill.style.width = `${(b.bits.p / MAX_BITS) * 100}%`;
    const bi = Math.floor(b.bits.p);
    ui.bitsText.textContent = bi;
    if (bi !== lastBitsInt) { lastBitsInt = bi; renderHand(); }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    b.step(dt);
    draw(); hud();
    if (!ended) raf = requestAnimationFrame(loop);
  }

  function end(ev) {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('pointerdown', onPointer);
    draw(); hud();
    setTimeout(() => onEnd({ result: ev.result, crowns: ev.crowns, tiebreak: ev.tiebreak }), 600);
  }

  renderHand();
  raf = requestAnimationFrame(loop);
  return { quit: () => b.forfeit('p') };
}
