// The early-buyer welcome gift set to 0 (ended): nothing is offered, and the one-time claim is kept for a later gift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (buf) => { let n = BigInt('0x' + buf.toString('hex')), s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b === 0) s = '1' + s; else break; } return s; };

test('welcomeGems 0 ends the gift: no claim offered or accepted, and the claim is still there when a gift returns', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const WALLET = b58(publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
  const rpc = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const result = JSON.parse(b).method === 'getTokenAccountsByOwner' ? { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: 0 } } } } } }] } : null;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  }).listen(0);
  await new Promise((r) => rpc.once('listening', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-early-'));
  fs.writeFileSync(path.join(dir, 'early.json'), JSON.stringify([WALLET]));
  fs.writeFileSync(path.join(dir, 'ended.mjs'), `import * as C from '${pathToFileURL(path.join(ROOT, 'server/catalog.js')).href}';\nC.EARLY_BUYER.welcomeGems = 0;\n`);
  const port = 30000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const start = (pre) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [...(pre ? ['--import', pathToFileURL(pre).href] : []), 'server/server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], env: {
      ...process.env, PORT: String(port), BITKING_MINT: 'Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6', BITKING_TREASURY: '', BITKING_EARLY_BUYERS_FILE: path.join(dir, 'early.json'),
      SOLANA_RPC_URL: `http://127.0.0.1:${rpc.address().port}`, BITKING_DATA_DIR: dir } });
    p.stdout.on('data', (d) => String(d).includes('BitKing on') && resolve(p));
    p.once('exit', (c) => reject(new Error('server exited ' + c)));
  });
  const api = async (m, p, body, token) => {
    const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  let srv;
  try {
    srv = await start(path.join(dir, 'ended.mjs'));
    const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
    const token = (await api('POST', '/api/login', { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), privateKey).toString('base64') })).body.token;
    const prof = (await api('GET', '/api/profile', undefined, token)).body;
    assert.deepEqual([prof.early, prof.canClaimEarly], [true, false]);
    assert.equal((await api('POST', '/api/claim', { kind: 'early' }, token)).status, 409);
    srv.kill(); await new Promise((r) => srv.once('exit', r));
    srv = await start(null); // a gift again (the catalog's own welcomeGems)
    const again = (await api('GET', '/api/profile', undefined, token)).body;
    assert.equal(again.canClaimEarly, true);
    const c = await api('POST', '/api/claim', { kind: 'early' }, token);
    assert.equal(c.status, 200);
    assert.ok(c.body.profile.gems > 0);
  } finally { srv?.kill(); rpc.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
