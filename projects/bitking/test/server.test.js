// End-to-end: real server process + mock Solana RPC + a real ed25519 wallet signing in.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = BigInt('0x' + (buf.toString('hex') || '0')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
const fakeSig = (i) => b58(crypto.createHash('sha512').update('sig' + i).digest()); // 64 bytes -> ~88 chars

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const WALLET = b58(publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
const OTHER = 'Feed8SdBBh7NqD3gfnE8uzUan792SYihPpBVWHyYB69e';
const MINT = 'Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6';
const ACCT = 'Vote111111111111111111111111111111111111111';
const PROG = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const raw = (whole) => String(BigInt(whole) * 10n ** 6n);
function burnTx(whole, { authority = WALLET, signer = WALLET } = {}) {
  const bal = (w) => ({ accountIndex: 1, mint: MINT, owner: WALLET, programId: PROG, uiTokenAmount: { amount: raw(w), decimals: 6 } });
  return {
    blockTime: Math.floor(Date.now() / 1000) - 5, version: 'legacy',
    transaction: { message: {
      accountKeys: [{ pubkey: signer, signer: true }, { pubkey: ACCT, signer: false }, ...(signer !== WALLET ? [{ pubkey: WALLET, signer: false }] : [])],
      instructions: [{ program: 'spl-token', programId: PROG, parsed: { type: 'burnChecked', info: { account: ACCT, authority, mint: MINT, tokenAmount: { amount: raw(whole), decimals: 6 } } } }],
    } },
    meta: { err: null, preTokenBalances: [bal(1_000_000)], postTokenBalances: [bal(1_000_000 - whole)], innerInstructions: [] },
  };
}
const TXS = {
  [fakeSig(1)]: burnTx(250_000),
  [fakeSig(2)]: burnTx(250_000),
  [fakeSig(3)]: burnTx(100_000),
  [fakeSig(4)]: burnTx(250_000, { authority: OTHER, signer: OTHER }),
  [fakeSig(5)]: burnTx(250_000),
};
const rpcCalls = [];

let rpcServer, gameProc, base, dataDir;
test.before(async () => {
  rpcServer = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const { method, params } = JSON.parse(body);
    rpcCalls.push({ method, params });
    const result = method === 'getTransaction' ? TXS[params[0]] ?? null
      : method === 'getTokenSupply' ? { value: { amount: raw(999_500_000), decimals: 6 } }
      : method === 'getTokenAccountsByOwner' ? { value: [] } : null;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  }).listen(0);
  await new Promise((r) => rpcServer.once('listening', r));
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-test-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  gameProc = spawn(process.execPath, ['server/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), BITKING_MINT: MINT, BITKING_TREASURY: '', SOLANA_RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`, BITKING_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    gameProc.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) resolve(); });
    gameProc.once('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
test.after(() => { gameProc?.kill(); rpcServer?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

let token = null;
async function api(method, p, body) {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}

test('burn store end to end', async () => {
  const cfg = (await api('GET', '/api/config')).body;
  assert.equal(cfg.burnEnabled, true);
  assert.equal(cfg.tokenEnabled, false, 'gem packs stay off without a treasury');
  assert.ok(cfg.burnItems.excl_champion && cfg.burnItems.excl_astro && cfg.burnItems.excl_shogun);
  assert.ok(!Object.values(cfg.gemItems).some((it) => String(it.grants.entitlement).startsWith('card_')), 'no exclusive cards for gems');

  // not logged in
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) })).status, 401);

  // sign in with the wallet
  const { message } = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
  const signature = crypto.sign(null, Buffer.from(message), privateKey).toString('base64');
  const login = await api('POST', '/api/login', { wallet: WALLET, signature });
  assert.equal(login.status, 200);
  token = login.body.token;
  assert.equal(login.body.profile.burnPrices.excl_champion, 250_000);
  assert.ok(!login.body.profile.entitlements.includes('card_champion'));

  // bad inputs
  assert.equal((await api('POST', '/api/burn', { itemId: '__proto__', signature: fakeSig(1) })).body.error, 'unknown_item');
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: 'nope' })).body.error, 'bad_signature');

  // valid burn unlocks the champion
  const ok = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.unlocked, 'champion');
  assert.equal(ok.body.burnedTokens, 250_000);
  assert.ok(ok.body.profile.entitlements.includes('card_champion'));

  // replay of the same signature, for any item, is refused
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) })).status, 409);
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(1) })).status, 409);

  // a second burn for an owned character becomes gems, not a lost burn
  const dup = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(2) });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.duplicate, true);
  assert.equal(dup.body.credited, Math.floor(250_000 * 550 / 50_000));

  // too small a burn
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(3) })).body.error, 'underburned');
  // someone else's burn
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(4) })).body.error, 'wallet_not_signer');
  // a failed claim does not burn the signature: a valid one still works afterwards
  const astro = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(5) });
  assert.equal(astro.body.unlocked, 'astro');

  // exclusives cannot be bought with gems
  assert.equal((await api('POST', '/api/spend', { itemId: 'champion_card' })).body.error, 'unknown_item');

  // public burn tracker
  const burns = (await api('GET', '/api/burns')).body;
  assert.equal(burns.count, 3);
  assert.equal(burns.totalBurned, 750_000);
  assert.equal(burns.supply.tokens, 999_500_000);
  assert.equal(burns.recent[0].item, 'Astro Alpha');

  // the server asked the RPC for v1 transactions
  assert.ok(rpcCalls.some((c) => c.method === 'getTransaction' && c.params[1].maxSupportedTransactionVersion === 1));

  // ledger persisted
  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  assert.equal(Object.keys(db.usedSignatures).length, 3);
  assert.deepEqual(db.players[WALLET].entitlements.sort(), ['card_astro', 'card_champion']);
});
