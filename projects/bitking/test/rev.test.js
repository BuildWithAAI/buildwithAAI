// Every profile carries the server's revision (`rev`) so the client can keep the newest state when replies arrive out of
// order. That only works if a rev always describes exactly the state the reply shows, also when requests of one wallet
// interleave while they wait on the same balance read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (buf) => { let n = BigInt('0x' + buf.toString('hex')), s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b === 0) s = '1' + s; else break; } return s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a reply never pairs a rev with an older state (a gold pull and a claim waiting on one balance read)', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const WALLET = b58(publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
  const rpc = http.createServer(async (req, res) => { // a holder of 6,000,000 tokens (Lord: daily gems), slow to answer
    let b = ''; for await (const c of req) b += c;
    if (JSON.parse(b).method === 'getTokenAccountsByOwner') {
      await sleep(300);
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: 6_000_000 } } } } } }] } }));
    }
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: null }));
  }).listen(0);
  await new Promise((r) => rpc.once('listening', r));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-rev-'));
  fs.writeFileSync(path.join(dataDir, 'early.json'), JSON.stringify([WALLET]));
  const port = 30000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], env: {
    ...process.env, PORT: String(port), BITKING_MINT: 'Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6', BITKING_TREASURY: '', BITKING_BALANCE_TTL_MS: '1000',
    BITKING_EARLY_BUYERS_FILE: path.join(dataDir, 'early.json'), SOLANA_RPC_URL: `http://127.0.0.1:${rpc.address().port}`, BITKING_DATA_DIR: dataDir } });
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('BitKing on') && r()));
  const api = async (m, p, body, token) => {
    const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
    const token = (await api('POST', '/api/login', { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), privateKey).toString('base64') })).body.token;
    // [the claim sent first, whether the pull has gold to move]: the claim writes after its balance read, the pull joins
    // that read 60 ms later and resumes after the claim's write
    for (const [kind, withGold] of [['early', false], ['daily', true]]) {
      if (withGold) assert.equal((await api('POST', '/api/spend', { itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }, token)).status, 200);
      await sleep(1100); // the balance cache expired: the claim starts a fresh (slow) read
      const claim = api('POST', '/api/claim', { kind }, token);
      await sleep(60);
      const pull = api('POST', '/api/withdraw-gold', { id: crypto.randomBytes(16).toString('hex') }, token);
      const [c, w] = await Promise.all([claim, pull]);
      assert.deepEqual([c.status, w.status, w.body.gold], [200, 200, withGold ? 1000 : 0]);
      const now = (await api('GET', '/api/profile', undefined, token)).body;
      for (const [name, p] of [['claim', c.body.profile], ['pull', w.body.profile]]) {
        // a reply with the newest rev must show the newest state; an older state must carry an older rev
        assert.ok(p.rev < now.rev || (p.gems === now.gems && p.gold === now.gold && p.canClaimDaily === now.canClaimDaily && p.canClaimEarly === now.canClaimEarly),
          `${kind}: the ${name} reply shows gems ${p.gems} / gold ${p.gold} at rev ${p.rev}; the stored state at rev ${now.rev} is gems ${now.gems} / gold ${now.gold}`);
      }
    }
  } finally { srv.kill(); rpc.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
