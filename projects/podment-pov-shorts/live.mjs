// Local RGB + PCM receiver. See LIVE_CAPTURE.md for the wire format.
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {existsSync} from "node:fs";
import {LiveFrameSync} from './frame-sync.mjs';

const [output, duration, port = '49160'] = process.argv.slice(2);
const slots = Number(duration) * 30;
const base = Number(port);
if (!output?.endsWith('.mp4') || !Number.isSafeInteger(slots) || slots < 1 ||
    !Number.isInteger(base) || base < 1024 || base > 65534) {
  throw Error('Usage: node live.mjs output.mp4 seconds [base-port]');
}
if (existsSync(output)) throw Error("Choose a new output file");
process.umask(0o077);
const now = () => performance.timeOrigin + performance.now();
const sync = new LiveFrameSync({limit: 20, maxSkewMs: 1000 / 30});
const silence = Buffer.alloc(3200);
const stats = {sessions: {game: 0, pov: 0}, rejected: 0, skipped: 0,
               held: 0, slate: 0, 'game-only': 0, 'picture-in-picture': 0};
const clients = new Set();
let encoder, timer, lastGame, started, stopping = false;
let worstSkew = 0, worstAge = 0;

function stop(error) {
  if (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  for (const server of servers) server.close();
  for (const socket of clients) socket.destroy();
  encoder?.stdin?.end();
  encoder?.stdio[3]?.end();
}

function receiver(name, width, height, port) {
  const size = 8 + width * height * 3 + (name === 'game' ? silence.length : 0);
  const server = createServer(socket => {
    clients.add(socket);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => clients.delete(socket));
    sync.bind(name, t => t);
    stats.sessions[name]++;
    let packet = Buffer.allocUnsafe(size), used = 0, previous = -Infinity;
    socket.on('data', chunk => {
      while (chunk.length) {
        const count = chunk.copy(packet, used);
        used += count;
        chunk = chunk.subarray(count);
        if (used !== size) continue;
        const pts = packet.readDoubleBE();
        const age = now() - pts;
        if (!Number.isFinite(pts) || pts <= previous || age < -20 || age > 350 ||
            !sync.push(name, pts, packet)) {
          stats.rejected++;
        } else {
          previous = pts;
          if (name === 'game' && !encoder) start(pts);
        }
        packet = Buffer.allocUnsafe(size);
        used = 0;
      }
    });
  });
  server.maxConnections = 1;
  server.on('error', stop);
  server.listen(port, '127.0.0.1', () => console.log(name, port));
  return server;
}

function start(pts) {
  const input = ['-thread_queue_size','16','-probesize','32','-analyzeduration','0'];
  encoder = spawn('ffmpeg', [
    '-nostdin','-loglevel','error','-n',
    ...input,'-f','rawvideo','-pix_fmt','rgb24','-s','720x1280','-r','30','-i','pipe:0',
    ...input,'-f','s16le','-ar','48000','-ac','1','-i','pipe:3',
    '-c:v','libx264','-preset','veryfast','-tune','zerolatency','-threads','4',
    '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',resolve(output)
  ], {stdio: ['pipe','ignore','inherit','pipe']});
  encoder.on('error', stop);
  encoder.once('close', code => {
    if (code !== 0 || !stopping) return stop(Error('Encoder stopped: ' + code));
    console.log(JSON.stringify({...stats, worstSkew, worstAge,
      elapsedMs: now() - started, frames: written}));
  });
  for (const pipe of [encoder.stdin, encoder.stdio[3]]) pipe?.on('error', stop);
  started = pts + sync.delayMs + 0.5;
  sync.start = started;
  schedule();
}

function blit(canvas, item, w, h, x, y) {
  for (let row = 0; row < h; row++) {
    const src = 8 + row * w * 3;
    item.frame.copy(canvas, ((row + y) * 720 + x) * 3, src, src + w * 3);
  }
}

let written = 0;
const blank = Buffer.alloc(720 * 1280 * 3, 18);
function write(video, audio) {
  encoder.stdin.write(video);
  encoder.stdio[3].write(audio);
  written++;
}

function schedule() {
  timer = setTimeout(render, Math.max(1, started + written * 1000 / 30 - now()));
}

function render() {
  const slot = sync.tick(now());
  if (!slot) return schedule();
  if (slot.skipped > 5 || encoder.stdin.writableLength > blank.length * 8 ||
      encoder.stdio[3].writableLength > silence.length * 16) {
    return stop(Error('Encoder falling behind. Stopped to bound latency.'));
  }
  // Preserve the media timeline across missed deadlines without replaying audio.
  while (written < Math.min(slot.index, slots)) {
    stats.skipped++;
    write(blank, silence);
  }
  if (written === slots) return stop();
  const {game, pov, mode} = slot;
  stats[mode]++;
  const canvas = Buffer.from(blank);
  let audio = silence;
  if (game) {
    blit(canvas, game, 576, 1024, 72, 256);
    worstAge = Math.max(worstAge, now() - game.t);
    if (game === lastGame) stats.held++;
    else audio = game.frame.subarray(-silence.length);
    if (pov) {
      blit(canvas, pov, 448, 252, 136, 2);
      worstSkew = Math.max(worstSkew, slot.skewMs);
    }
  }
  lastGame = game;
  write(canvas, audio);
  if (written === slots) stop();
  else schedule();
}

const servers = [receiver('game', 576, 1024, base), receiver('pov', 448, 252, base + 1)];
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
