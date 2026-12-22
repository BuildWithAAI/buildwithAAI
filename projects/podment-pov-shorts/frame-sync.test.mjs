import assert from "node:assert/strict";
import { test } from "node:test";
import { calibrate, LiveFrameSync } from "./frame-sync.mjs";

test("maps independent clock offsets and drift", () => {
  const map = calibrate(1000, 300, 2001, 1300);
  assert.equal(map(1000), 300);
  assert.equal(map(2001), 1300);
  assert.throws(() => calibrate(0, 0, 1000, 2000));
});

test("aligns out-of-order packets without using a future frame", () => {
  const m = new LiveFrameSync();
  m.bind("game", t => t);
  m.bind("pov", calibrate(0, 20, 1000, 1020));
  m.push("game", 100, "G");
  m.push("pov", 115, "future");
  m.push("pov", 60, "P");
  const tick = m.tick(350);
  assert.equal(tick.targetMs, 100);
  assert.equal(tick.pov.frame, "P");
  assert.equal(tick.skewMs, 20);
  assert.equal(tick.mode, "picture-in-picture");
  assert.equal(m.tick(351), null);
});

test("falls back to game, then slate; reconnect flushes stale POV", () => {
  const m = new LiveFrameSync({maxAgeMs: 150, maxSkewMs: 40, delayMs: 0});
  m.bind("game", t => t); m.bind("pov", t => t);
  m.push("pov", 20, "old");
  m.push("game", 100, "G");
  assert.equal(m.tick(100).mode, "game-only");
  m.bind("pov", t => t);
  assert.equal(m.queues.pov.length, 0);
  assert.equal(m.tick(300).mode, "slate");
  assert.equal(m.push("pov", 1, "very late"), false);
});

test("bounds memory, rejects duplicate PTS and reports missed ticks", () => {
  const m = new LiveFrameSync({limit: 2, delayMs: 0});
  m.bind("game", t => t);
  m.push("game", 0, "A"); m.push("game", 100, "B"); m.push("game", 200, "C");
  assert.equal(m.push("game", 200, "dup"), false);
  assert.equal(m.queues.game.length, 2);
  m.tick(0);
  assert.equal(m.tick(200).skipped, 5);
});