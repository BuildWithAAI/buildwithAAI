// Pure frame-selection logic. Capture, video composition and encoding are adapters.
export function calibrate(source0, host0, source1, host1) {
  if (![source0, host0, source1, host1].every(Number.isFinite) ||
      source1 <= source0 || host1 <= host0) throw new Error("Invalid clock anchors");
  const scale = (host1 - host0) / (source1 - source0);
  if (Math.abs(scale - 1) > 0.01) throw new Error("Clock rate mismatch: check units or reconnect");
  return (sourceMs) => host0 + (sourceMs - source0) * scale;
}

export class LiveFrameSync {
  constructor({fps = 30, delayMs = 250, maxAgeMs = 100, maxSkewMs = 50, limit = 120} = {}) {
    if (![fps, delayMs, maxAgeMs, maxSkewMs, limit].every(Number.isFinite) ||
        fps <= 0 || delayMs < 0 || maxAgeMs <= 0 || maxSkewMs < 0 ||
        !Number.isInteger(limit) || limit < 1) throw new Error("Invalid sync configuration");
    Object.assign(this, {fps, delayMs, maxAgeMs, maxSkewMs, limit});
    this.queues = {game: [], pov: []};
    this.maps = {game: null, pov: null};
    this.lastTarget = -Infinity;
    this.start = null;
    this.index = -1;
  }

  // Pass a source-to-host clock transform. Rebinding clears the previous session.
  bind(source, map) {
    this.checkSource(source);
    if (typeof map !== "function") throw new Error("A clock map is required");
    this.maps[source] = map;
    this.queues[source] = [];
  }

  checkSource(source) {
    if (source !== "game" && source !== "pov") throw new Error("Unknown source");
  }

  push(source, ptsMs, frame) {
    this.checkSource(source);
    if (!Number.isFinite(ptsMs) || !this.maps[source]) throw new Error("Timestamp and bound clock required");
    const t = this.maps[source](ptsMs);
    if (!Number.isFinite(t)) throw new Error("Invalid mapped timestamp");
    if (t < this.lastTarget - this.maxAgeMs) return false;
    const q = this.queues[source];
    const i = q.findIndex(item => item.t >= t);
    if (i >= 0 && q[i].t === t) return false;
    if (i === -1) q.push({t, frame});
    else q.splice(i, 0, {t, frame});
    if (q.length > this.limit) q.shift();
    return true;
  }

  take(source, t) {
    const q = this.queues[source];
    while (q.length > 1 && q[1].t <= t) q.shift();
    return q[0] && q[0].t <= t && t - q[0].t <= this.maxAgeMs ? q[0] : null;
  }

  // Call on the encoder's host clock. A missed tick is skipped, never backfilled.
  tick(nowMs) {
    if (!Number.isFinite(nowMs)) throw new Error("A host timestamp is required");
    if (this.start === null) this.start = nowMs;
    const i = Math.floor((nowMs - this.start) * this.fps / 1000 + 1e-8);
    if (i <= this.index) return null;
    const skipped = i - this.index - 1;
    this.index = i;
    const targetMs = this.start + i * 1000 / this.fps - this.delayMs;
    this.lastTarget = targetMs;
    const game = this.take("game", targetMs);
    const candidate = this.take("pov", targetMs);
    const skewMs = game && candidate ? Math.abs(game.t - candidate.t) : null;
    const pov = skewMs !== null && skewMs <= this.maxSkewMs ? candidate : null;
    return {index: i, skipped, targetMs, game, pov, skewMs,
            mode: !game ? "slate" : pov ? "picture-in-picture" : "game-only"};
  }
}
