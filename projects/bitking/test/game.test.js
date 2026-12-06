// The battle screen (public/game.js) on a minimal fake DOM: level matching, input messages, the ability button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lvlMult, DECK_CARDS, CARDS, POCKET_TOP, RIVER_TOP, TILE } from '../public/sim.js';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : /^create(Linear|Radial)Gradient$/.test(k) ? () => ({ addColorStop: noop }) : noop), set: (t, k, v) => ((t[k] = v), true) });
function el() {
  const cls = new Set(), listeners = {};
  const e = {
    children: [], style: { setProperty: noop }, dataset: {}, textContent: '', listeners,
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, f) => ((f ?? !cls.has(c)) ? cls.add(c) : cls.delete(c), cls.has(c)) },
    set innerHTML(v) { if (v === '') e.children.length = 0; }, get innerHTML() { return ''; },
    appendChild: (c) => e.children.push(c), querySelector: () => el(), querySelectorAll: () => [],
    addEventListener: (t, f) => ((listeners[t] ??= []).push(f)), removeEventListener: (t, f) => (listeners[t] = (listeners[t] || []).filter((x) => x !== f)),
    getContext: () => ctx2d, getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
  };
  return e;
}
const win = el();
globalThis.window = Object.assign(win, { devicePixelRatio: 1 });
globalThis.document = { createElement: () => el() };
globalThis.Image = class {};
const frames = [];
globalThis.requestAnimationFrame = (f) => frames.push(f);
globalThis.cancelAnimationFrame = noop;
const { startBattle, kingLevel } = await import('../public/game.js');

function setup(deck) {
  const toasts = [], ui = { hand: el(), next: el(), ability: el(), timer: el(), pc: el(), ec: el(), bitsFill: el(), bitsText: el(), toast: (m) => toasts.push(m) };
  ui.ability.classList.add('hidden');
  const canvas = el();
  const aiDeck = ['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt'];
  const { battle: b } = startBattle({ canvas, ui, deck, levels: {}, skin: null, aiDeck, onEnd: noop });
  let t = performance.now();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { const f = frames.shift(); if (f) f((t += 50)); } };
  return { b, ui, canvas, toasts, frame };
}

test('AI and tower level: never above the deck average, so an upgrade never puts the player behind', () => {
  const deck = DECK_CARDS.filter((k) => !CARDS[k].exclusive).slice(0, 8);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const cases = [{ [deck[0]]: 2, [deck[1]]: 2 }, { [deck[0]]: 3 }, Object.fromEntries(deck.slice(0, 4).map((k) => [k, 10]))];
  for (let i = 0; i < 500; i++) cases.push(Object.fromEntries(deck.map((k) => [k, 1 + Math.floor(rnd() * 10)])));
  for (const levels of cases) {
    const kl = kingLevel(deck, levels);
    const mine = deck.reduce((s, k) => s + lvlMult(levels[k] || 1), 0);
    assert.ok(Number.isInteger(kl) && kl >= 1, JSON.stringify(levels));
    assert.ok(mine >= deck.length * lvlMult(kl) - 1e-9, `player ${mine.toFixed(2)} < AI ${(deck.length * lvlMult(kl)).toFixed(2)} for ${JSON.stringify(levels)}`);
  }
  for (let L = 1; L <= 10; L++) assert.equal(kingLevel(deck, Object.fromEntries(deck.map((k) => [k, L]))), L, 'an evenly upgraded deck meets an AI of its own level');
});

test('a drop too deep in the pocket says where the pocket is', () => {
  const { b, ui, canvas, toasts } = setup(['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt']);
  b.guardDown.e[0] = true; // the enemy's left guard tower fell
  b.hands.p[0] = 'knight'; b.bits.p = 10;
  ui.hand.children[0].onpointerdown({ preventDefault: noop, clientX: 0, clientY: 0 }); // tap the card (it stays selected after a refused drop)
  win.listeners.pointerup.forEach((f) => f({ clientX: 0, clientY: 0 }));
  const drop = (x, y) => {
    const n = toasts.length;
    canvas.listeners.pointerdown.forEach((f) => f({ clientX: x, clientY: y })); // tap the arena
    assert.equal(toasts.length, n + 1);
    return toasts.at(-1);
  };
  assert.equal(drop(60, 100), 'Too deep: the pocket reaches 5 tiles from the river (highlighted)');
  assert.equal(drop(300, 100), 'Deploy on your side of the river', 'that side still has its tower');
  assert.equal(drop(60, 215), 'Too deep: the pocket reaches 5 tiles from the river (highlighted)', 'the message and the rule share one edge');
  assert.equal(b.ents.filter((u) => u.team === 'p' && u.key === 'knight').length, 0);
  const n = toasts.length;
  canvas.listeners.pointerdown.forEach((f) => f({ clientX: 60, clientY: 216 }));
  assert.deepEqual([toasts.length, b.ents.filter((u) => u.team === 'p' && u.key === 'knight').length], [n, 1], 'the pocket itself takes the drop');
  // the README and the message state the same depth as the rule
  assert.equal((RIVER_TOP - POCKET_TOP) / TILE, 5);
  assert.match(fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /Pocket: .*up to 5 tiles from the river/);
});

test('the Champion ability button is hidden and inert once the match is over', () => {
  const { b, ui, frame } = setup(['champion', 'knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball']);
  b.hands.p[0] = 'champion'; b.bits.p = 10;
  assert.equal(b.play('p', 0, 180, 450), null);
  frame(60);
  assert.ok(b.champion('p') && !ui.ability.classList.contains('hidden'), 'shown while the Champion is on the field');
  assert.ok(b.champion('p').spawnT <= 0 && b.champion('p').abilCd <= 0, 'deployed, ability ready');
  b.forfeit('e'); // the match ends with the Champion alive
  frame(5);
  assert.ok(b.over && b.champion('p'));
  assert.ok(ui.ability.classList.contains('hidden'), 'hidden at the end');
  const c = b.champion('p'), before = [c.abilCd, c.stampT || 0];
  ui.ability.onclick();
  assert.deepEqual([c.abilCd, c.stampT || 0], before, 'a tap does nothing');
});
