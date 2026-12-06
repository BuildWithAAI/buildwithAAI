// End-to-end: real server process + mock Solana RPC + real ed25519 wallets signing in.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = BigInt('0x' + (buf.toString('hex') || '0')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
const fakeSig = (i) => b58(crypto.createHash('sha512').update('sig' + i).digest()); // 64 bytes -> ~88 chars
function keypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { wallet: b58(publicKey.export({ format: 'der', type: 'spki' }).subarray(12)), privateKey };
}
const ME = keypair(), GRIEFER = keypair();
const WALLET = ME.wallet;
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
const LATE = fakeSig('late'), SLOW = fakeSig('slow'), POISON = fakeSig('poison');
const aged = (days) => { const t = burnTx(250_000); t.blockTime = Math.floor(Date.now() / 1000) - days * 86400; return t; };
const TXS = {
  [fakeSig(1)]: burnTx(250_000),
  [fakeSig(2)]: burnTx(250_000),
  [fakeSig(3)]: burnTx(100_000),
  [fakeSig(4)]: burnTx(250_000, { authority: OTHER, signer: OTHER }),
  [fakeSig(5)]: burnTx(250_000),
  [fakeSig('dust')]: (() => { const t = burnTx(1); t.transaction.message.instructions[0].parsed.info.tokenAmount.amount = '1'; t.meta.postTokenBalances[0].uiTokenAmount.amount = String(BigInt(raw(1_000_000)) - 1n); return t; })(),
  [SLOW]: burnTx(250_000),
  [LATE]: burnTx(250_000),
  [fakeSig('2days')]: aged(2),
  [fakeSig('31days')]: aged(31),
  [fakeSig('victim')]: burnTx(250_000),
  [fakeSig('retiredNow')]: burnTx(250_000),
  [fakeSig('retiredBefore')]: aged(2),
  [fakeSig('grace')]: burnTx(250_000),
  [fakeSig('rise')]: burnTx(250_000),
  [fakeSig('ninety')]: burnTx(90_000),
  [fakeSig('early2days')]: (() => { const t = burnTx(187_500); t.blockTime -= 2 * 86400; return t; })(), // 25% off, burned while early
  [fakeSig('earlyGrace')]: (() => { const t = burnTx(187_500); t.blockTime = Math.floor(Date.now() / 1000) - 86400 + 300; return t; })(), // landed 5 min after both ended (signed before)
  [fakeSig('earlyNow')]: burnTx(187_500),
  [fakeSig('cutCombo')]: (() => { const t = burnTx(150_000); t.blockTime = Math.floor(Date.now() / 1000) - 86400 + 300; return t; })(), // new price with the old discount: never offered // the same, after the discount ended and the wallet left the list
  [fakeSig('diskfull')]: burnTx(250_000),
};
let supplyDelay = 0, supplyNull = false;
let myBalance = 1_500_000; // Knight
let lateVisible = false;
const visible = (sig) => TXS[sig] && (sig !== LATE || lateVisible);
const rpcCalls = [];

let rpcServer, gameProc, base, port, dataDir;
test.before(async () => {
  rpcServer = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const { method, params } = JSON.parse(body);
    rpcCalls.push({ method, params });
    if (method === 'getSignatureStatuses' && params[0][0] === SLOW) await new Promise((r) => setTimeout(r, 400));
    if (method === 'getTokenSupply' && supplyDelay) await new Promise((r) => setTimeout(r, supplyDelay));
    // a node still at slot 4999 (load-balanced RPCs): a read that must include a later slot fails
    if (method === 'getTokenAccountsByOwner' && params[2]?.minContextSlot > 4999) return res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32016, message: 'Minimum context slot has not been reached' } }));
    // like a real node with a parameter it cannot parse: the WHOLE batch fails
    if (method === 'getSignatureStatuses' && params[0].includes(POISON)) return res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Invalid param: WrongSize' } }));
    const result = method === 'getTransaction' ? (visible(params[0]) ? TXS[params[0]] : null)
      : method === 'getSignatureStatuses' ? { context: { slot: 1 }, value: params[0].map((s) => (visible(s) ? { slot: 1, confirmations: null, err: null, confirmationStatus: 'confirmed' } : null)) }
      : method === 'getTokenSupply' ? (supplyNull ? null : { value: { amount: raw(999_500_000), decimals: 6 } })
      : method === 'getTokenAccountsByOwner' ? { value: params[0] === WALLET ? [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: myBalance } } } } } }] : [] } : null;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  }).listen(0);
  await new Promise((r) => rpcServer.once('listening', r));
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-test-'));
  port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  await startGame();
});
/** Start a game server; resolves with the process once it listens, rejects with its stderr if it exits. */
function spawnGame(env) {
  const proc = spawn(process.execPath, ['--import', pathToFileURL(path.join(ROOT, 'test/fixtures/catalog-burn.mjs')).href, 'server/server.js'], {
    cwd: ROOT,
    env: { ...process.env, BITKING_MINT: MINT, BITKING_TREASURY: '', SOLANA_RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = ''; proc.stderr.on('data', (d) => (err += d));
  return new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) resolve(proc); });
    proc.once('close', (c) => reject(Object.assign(new Error('server exited ' + c), { stderr: err }))); // 'close': stderr fully read
  });
}
async function startGame() {
  gameProc = await spawnGame({ PORT: String(port), BITKING_DATA_DIR: dataDir });
}
test.after(() => { gameProc?.kill(); rpcServer?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

async function api(method, p, body, token) { // eslint-disable-line no-shadow
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}
async function login(kp) {
  const { nonce, message } = (await api('POST', '/api/nonce', { wallet: kp.wallet })).body;
  const signature = crypto.sign(null, Buffer.from(message), kp.privateKey).toString('base64');
  return api('POST', '/api/login', { wallet: kp.wallet, nonce, signature });
}
const readDb = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));

let token, griefToken;
test('sign-in: per-request nonces, so nobody can overwrite another wallet\'s pending sign-in', async () => {
  const mine = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
  for (let i = 0; i < 3; i++) await api('POST', '/api/nonce', { wallet: WALLET }); // attacker spams nonces for my wallet
  const signature = crypto.sign(null, Buffer.from(mine.message), ME.privateKey).toString('base64');
  assert.equal((await api('POST', '/api/login', { wallet: WALLET, nonce: mine.nonce, signature: Buffer.alloc(64).toString('base64') })).status, 401, 'bad signature refused');
  const ok = await api('POST', '/api/login', { wallet: WALLET, nonce: mine.nonce, signature });
  assert.equal(ok.status, 200, 'a failed attempt does not consume my nonce');
  token = ok.body.token;
  assert.equal((await api('POST', '/api/login', { wallet: WALLET, nonce: mine.nonce, signature })).status, 400, 'nonce is single use');
  // burn-only deployment (no treasury) still reads the holder balance for tiers
  assert.equal(ok.body.profile.balance, 1_500_000);
  assert.equal(ok.body.profile.tier, 'Knight');
  assert.equal(ok.body.profile.burnPrices.excl_champion, 250_000);
  griefToken = (await login(GRIEFER)).body.token;
  // logins and profile reads do not create database rows
  await api('POST', '/api/withdraw-gold', null, griefToken);
  assert.ok(!fs.existsSync(path.join(dataDir, 'db.json')) || !readDb().players[GRIEFER.wallet]);
});

test('sign-in input hardening: type confusion, replay, tampered tokens, huge wallet strings', async () => {
  // a nonce sent as an array must not slip past single use
  const { nonce, message } = (await api('POST', '/api/nonce', { wallet: GRIEFER.wallet })).body;
  const signature = crypto.sign(null, Buffer.from(message), GRIEFER.privateKey).toString('base64');
  assert.equal((await api('POST', '/api/login', { wallet: GRIEFER.wallet, nonce: [nonce], signature })).status, 400);
  assert.equal((await api('POST', '/api/login', { wallet: GRIEFER.wallet, nonce, signature })).status, 200);
  assert.equal((await api('POST', '/api/login', { wallet: GRIEFER.wallet, nonce, signature })).status, 400, 'replay refused');
  // a nonce issued for one wallet cannot sign in another
  const other = (await api('POST', '/api/nonce', { wallet: GRIEFER.wallet })).body;
  const sigMe = crypto.sign(null, Buffer.from(other.message.replace(GRIEFER.wallet, WALLET)), ME.privateKey).toString('base64');
  assert.equal((await api('POST', '/api/login', { wallet: WALLET, nonce: other.nonce, signature: sigMe })).status, 400);
  // forged / tampered session tokens
  const [w, exp, tag] = token.split('.');
  assert.equal((await api('GET', '/api/profile', null, `${GRIEFER.wallet}.${exp}.${tag}`)).status, 401);
  assert.equal((await api('GET', '/api/profile', null, `${w}.${Number(exp) + 1}.${tag}`)).status, 401);
  assert.equal((await api('GET', '/api/profile', null, token)).status, 200);
  // a 10 KB "wallet" is refused (the decode cost itself is covered in lib.test.js)
  assert.equal((await api('POST', '/api/nonce', { wallet: '2'.repeat(9_970) })).status, 400);
  assert.equal((await api('POST', '/api/nonce', { wallet: '11111111111111111111111111111111' })).status, 400, 'a small-order address (nobody holds its key)');
  assert.equal((await api('POST', '/api/login', { wallet: '2'.repeat(9_900), nonce: 'x', signature: 'y' })).status, 400);
  assert.equal((await api('POST', '/api/login', { wallet: '2'.repeat(20_000) })).status, 413, 'an oversized body is refused, not a server error');
});

test('burn store end to end', async () => {
  const cfg = (await api('GET', '/api/config')).body;
  assert.equal(cfg.burnEnabled, true);
  assert.equal(cfg.tokenEnabled, false, 'gem packs stay off without a treasury');
  assert.ok(cfg.burnItems.excl_champion && cfg.burnItems.excl_astro && cfg.burnItems.excl_shogun);
  assert.equal(cfg.burnItems.excl_retired, undefined, 'retired items are not offered');
  assert.equal(cfg.burnItems.excl_grace, undefined, 'hidden from the moment it is retired');
  const prof = (await api('GET', '/api/profile', null, token)).body;
  assert.ok(prof.burnPrices.excl_champion && !('excl_retired' in prof.burnPrices) && !('excl_grace' in prof.burnPrices), 'a stale tab cannot price a retired burn');
  assert.ok(!Object.values(cfg.gemItems).some((it) => String(it.grants.entitlement).startsWith('card_')), 'no exclusive cards for gems');

  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) })).status, 401);
  assert.equal((await api('POST', '/api/burn', { itemId: '__proto__', signature: fakeSig(1) }, token)).body.error, 'unknown_item');
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: 'nope' }, token)).body.error, 'bad_signature');

  // valid burn unlocks the champion
  const ok = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.unlocked, 'champion');
  assert.equal(ok.body.burnedTokens, 250_000);
  assert.ok(ok.body.profile.entitlements.includes('card_champion'));

  // the same wallet repeating its claim is safe: 200, nothing credited twice
  const again = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) }, token);
  assert.equal(again.status, 200);
  assert.equal(again.body.alreadyClaimed, true);
  assert.equal(again.body.unlocked, 'champion');
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(1) }, token)).body.alreadyClaimed, true, 'cannot be re-used for another item');
  assert.ok(!again.body.profile.entitlements.includes('card_astro'));
  // another wallet cannot use it
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) }, griefToken)).status, 409);

  // a second burn for an owned character becomes gems, not a lost burn
  const dup = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(2) }, token);
  assert.equal(dup.status, 200);
  assert.equal(dup.body.duplicate, true);
  assert.equal(dup.body.credited, Math.floor(250_000 * 550 / 50_000));

  // a burn below the price does not unlock, but is refunded as gems instead of being lost
  const short = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(3) }, token);
  assert.equal(short.status, 200);
  assert.equal(short.body.underburned, true);
  assert.equal(short.body.credited, Math.floor(100_000 * 550 / 50_000));
  assert.ok(!short.body.profile.entitlements.includes('card_astro'));
  // someone else's burn: final rejection, and the signature stays unused
  const foreign = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(4) }, token);
  assert.equal(foreign.status, 402);
  assert.equal(foreign.body.error, 'wallet_not_signer');
  const astro = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig(5) }, token);
  assert.equal(astro.body.unlocked, 'astro');

  assert.equal((await api('POST', '/api/spend', { itemId: 'champion_card' }, token)).body.error, 'unknown_item');

  // a dust burn (worth less than 1 gem) is a final rejection, not a stored "purchase"
  const dust = await api('POST', '/api/burn', { itemId: 'excl_shogun', signature: fakeSig('dust') }, token);
  assert.deepEqual([dust.status, dust.body.error], [402, 'underburned']);

  const burns = (await api('GET', '/api/burns')).body;
  assert.equal(burns.count, 4);
  assert.equal(burns.unlocks, 2, 'duplicates and underburns are burns, not unlocks');
  assert.equal(burns.totalBurned, 850_000);
  assert.equal(burns.supply.tokens, 999_500_000);
  assert.equal(burns.recent[0].item, 'Astro Alpha');
  assert.ok(rpcCalls.some((c) => c.method === 'getTransaction' && c.params[1].maxSupportedTransactionVersion === 1));
  const db = readDb();
  assert.equal(Object.keys(db.usedSignatures).length, 4);
  assert.deepEqual(db.players[WALLET].entitlements.sort(), ['card_astro', 'card_champion']);
});

test('a burn the RPC cannot see yet is retryable (404 retry), then unlocks', async () => {
  const before = rpcCalls.filter((c) => c.method === 'getTransaction').length;
  const t0 = Date.now();
  const r1 = await api('POST', '/api/burn', { itemId: 'excl_shogun', signature: LATE }, token);
  assert.equal(r1.status, 404);
  assert.deepEqual([r1.body.error, r1.body.retry], ['tx_not_found', true]);
  assert.ok(Date.now() - t0 < 1500, 'unknown signatures fail fast');
  assert.equal(rpcCalls.filter((c) => c.method === 'getTransaction').length, before, 'no getTransaction polling for unknown signatures');
  lateVisible = true;
  const r2 = await api('POST', '/api/burn', { itemId: 'excl_shogun', signature: LATE }, token);
  assert.equal(r2.status, 200);
  assert.equal(r2.body.unlocked, 'shogun');
});

test('a griefer posting my signature first cannot make my claim fail', async () => {
  const grief = api('POST', '/api/burn', { itemId: 'excl_champion', signature: SLOW }, griefToken);
  await new Promise((r) => setTimeout(r, 50)); // griefer's lookup is in flight
  const mine = api('POST', '/api/burn', { itemId: 'excl_champion', signature: SLOW }, token);
  const [g, m] = await Promise.all([grief, mine]);
  assert.equal(g.status, 402);
  assert.equal(g.body.error, 'wallet_not_signer');
  assert.equal(m.status, 200, JSON.stringify(m.body));
  assert.equal(m.body.duplicate, true); // champion already owned -> gems
  assert.equal(rpcCalls.filter((c) => c.method === 'getSignatureStatuses' && c.params[0][0] === SLOW).length, 1, 'one shared lookup');
});

test('claim window: a 2-day-old burn is credited; one older than 30 days is a final too_old', async () => {
  const ok = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('2days') }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const old = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('31days') }, token);
  assert.deepEqual([old.status, old.body.error, old.body.retry], [402, 'too_old', undefined]);
});

test('signatures must be 64 bytes, and one bad entry cannot fail everyone\'s batched status lookup', async () => {
  for (const sig of ['z'.repeat(88), '2'.repeat(64), 'z'.repeat(90)]) {
    assert.deepEqual([(await api('POST', '/api/burn', { itemId: 'excl_champion', signature: sig }, token)).body.error], ['bad_signature'], sig);
  }
  // POISON is well-formed but the mock RPC rejects any batch containing it
  const [p, v] = await Promise.all([
    api('POST', '/api/burn', { itemId: 'excl_champion', signature: POISON }, griefToken),
    api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('victim') }, token),
  ]);
  assert.ok(rpcCalls.some((c) => c.method === 'getSignatureStatuses' && c.params[0].includes(POISON) && c.params[0].includes(fakeSig('victim'))), 'both were in one batch');
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.deepEqual([p.status, p.body.retry], [503, true]);
});

test('a retired character: a burn from before it was retired (or within 10 min after) unlocks it; a later burn becomes gems', async () => {
  const after = await api('POST', '/api/burn', { itemId: 'excl_retired', signature: fakeSig('retiredNow') }, token);
  assert.deepEqual([after.status, after.body.notOnSale, after.body.unlocked, after.body.credited], [200, true, undefined, Math.floor(250_000 * 550 / 50_000)]);
  assert.ok(!after.body.profile.entitlements.includes('card_pups'));
  const before = await api('POST', '/api/burn', { itemId: 'excl_retired', signature: fakeSig('retiredBefore') }, token);
  assert.deepEqual([before.status, before.body.unlocked], [200, 'pups']);
  const grace = await api('POST', '/api/burn', { itemId: 'excl_grace', signature: fakeSig('grace') }, token);
  assert.deepEqual([grace.status, grace.body.unlocked], [200, 'rider'], 'signed just before the retirement, landed just after');
});

test('a burn signed at the old price just before a price rise (landed within 10 minutes) unlocks', async () => {
  const r = await api('POST', '/api/burn', { itemId: 'excl_rise', signature: fakeSig('rise') }, token);
  assert.deepEqual([r.status, r.body.unlocked, r.body.underburned], [200, 'whale', undefined]);
  assert.equal(r.body.profile.burnPrices.excl_rise, 300_000, 'the store quotes the new price');
});

test('a forged tag with a non-ASCII character is refused (401/400), not a server error', async () => {
  const [w, exp] = token.split('.');
  const tag = 'é' + 'A'.repeat(42); // 43 characters, as long as a real tag, but 44 bytes
  assert.equal((await api('GET', '/api/profile', null, `${w}.${exp}.${tag}`)).status, 401);
  assert.equal((await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig(1) }, `${w}.${exp}.${tag}`)).status, 401);
  const { nonce } = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
  assert.equal((await api('POST', '/api/login', { wallet: WALLET, nonce: nonce.slice(0, 37) + 'é' + 'a'.repeat(63), signature: 'x' })).status, 400);
});

test('sign-in message: Sign In With Solana format naming the site (without BITKING_ORIGIN: the request host), alphanumeric nonce', async () => {
  const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET })).body;
  assert.match(nonce, /^\d{13}[0-9a-f]{88}$/);
  const lines = message.split('\n');
  assert.deepEqual(lines.slice(0, 2), [`127.0.0.1:${port} wants you to sign in with your Solana account:`, WALLET]);
  assert.ok(lines.includes(`URI: http://127.0.0.1:${port}`) && lines.includes('Version: 1') && lines.includes(`Nonce: ${nonce}`) && lines.some((l) => /^Issued At: \d{4}-\d\d-\d\dT/.test(l)), message);
  assert.equal((await login(ME)).status, 200);
});

test('burn refunds are exact: 90,000 tokens below the price pay 990 gems at the Chest rate the store sells now (not a scheduled cut)', async () => {
  const r = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('ninety') }, token);
  assert.deepEqual([r.status, r.body.underburned, r.body.credited], [200, true, 990]);
});

test('the public burn tracker survives a malformed supply answer and shares one lookup between concurrent requests', async () => {
  gameProc.kill(); await new Promise((r) => gameProc.once('exit', r));
  await startGame(); // empty supply cache
  supplyNull = true; // a malformed answer: the tracker still works, without the supply
  try {
    for (let i = 0; i < 2; i++) { const r = await api('GET', '/api/burns'); assert.deepEqual([r.status, r.body.supply], [200, null]); }
  } finally { supplyNull = false; }
  gameProc.kill(); await new Promise((r) => gameProc.once('exit', r));
  await startGame();
  supplyDelay = 300;
  try {
    const before = rpcCalls.filter((c) => c.method === 'getTokenSupply').length;
    const rs = await Promise.all(Array.from({ length: 20 }, () => api('GET', '/api/burns')));
    assert.ok(rs.every((r) => r.status === 200 && r.body.supply.tokens === 999_500_000));
    assert.equal(rpcCalls.filter((c) => c.method === 'getTokenSupply').length - before, 1);
  } finally { supplyDelay = 0; }
});

let replay;
test('session tokens survive a server restart (stateless, signed with the data-folder secret); sign-in nonces do not', async () => {
  const used = (await api('POST', '/api/nonce', { wallet: GRIEFER.wallet })).body;
  const usedBody = { wallet: GRIEFER.wallet, nonce: used.nonce, signature: crypto.sign(null, Buffer.from(used.message), GRIEFER.privateKey).toString('base64') };
  assert.equal((await api('POST', '/api/login', usedBody)).status, 200);
  const unused = (await api('POST', '/api/nonce', { wallet: GRIEFER.wallet })).body;
  replay = { used: usedBody, unused: { wallet: GRIEFER.wallet, nonce: unused.nonce, signature: crypto.sign(null, Buffer.from(unused.message), GRIEFER.privateKey).toString('base64') } };
  gameProc.kill(); await new Promise((r) => gameProc.once('exit', r));
  await startGame();
  const prof = await api('GET', '/api/profile', null, token);
  assert.equal(prof.status, 200);
  assert.ok(prof.body.entitlements.includes('card_shogun'));
  // a captured sign-in cannot be replayed after the restart emptied the used-nonce list
  assert.equal((await api('POST', '/api/login', replay.used)).status, 400);
  assert.equal((await api('POST', '/api/login', replay.unused)).status, 400, 'nonces from before a restart are void: sign in again');
  assert.equal((await login(GRIEFER)).status, 200);
});

test('session secret: an empty secret file is replaced; a short BITKING_SECRET refuses to start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-secret-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000);
  try {
    fs.writeFileSync(path.join(dir, 'secret'), '  \n'); // e.g. left empty by an interrupted first start
    const proc = await spawnGame({ PORT: String(p2), BITKING_DATA_DIR: dir });
    try {
      assert.match(fs.readFileSync(path.join(dir, 'secret'), 'utf8'), /^[0-9a-f]{64}$/);
      const exp = Date.now() + 3600_000;
      const forged = `${WALLET}.${exp}.${crypto.createHmac('sha256', '').update(`session|${WALLET}|${exp}`).digest('base64url')}`;
      const r = await fetch(`http://127.0.0.1:${p2}/api/profile`, { headers: { authorization: `Bearer ${forged}` } });
      assert.equal(r.status, 401, 'a token signed with an empty key is refused');
    } finally { proc.kill(); }
    await assert.rejects(spawnGame({ PORT: String(p2 + 1), BITKING_DATA_DIR: dir, BITKING_SECRET: 'short' }).then((p) => { p.kill(); return p; }), (e) => /too short/.test(e.stderr));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('upgrading an old database counts unlocks from the ledger (refunds are not unlocks)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-migrate-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000);
  const rec = (x) => ({ sig: fakeSig('m' + JSON.stringify(x)), itemId: 'excl_astro', kind: 'burn', burnedRaw: raw(250_000), decimals: 6, at: 1, ...x });
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ usedSignatures: {}, players: { [WALLET]: { gems: 0, gold: 0, entitlements: ['card_astro'], earlyClaimed: false, lastDaily: 0,
    purchases: [rec({ unlocked: 'astro' }), rec({ duplicate: true, credited: 2750 }), rec({ underburned: true, credited: 1100 }), { sig: 'p', kind: 'purchase', gems: 550 }] } },
  burns: { totalRaw: raw(750_000), decimals: 6, count: 3, recent: [] } }));
  const proc = await spawnGame({ PORT: String(p2), BITKING_DATA_DIR: dir });
  try {
    const b = await (await fetch(`http://127.0.0.1:${p2}/api/burns`)).json();
    assert.deepEqual([b.count, b.unlocks], [3, 1]);
  } finally { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('malformed request URLs do not crash the server', async () => {
  for (const target of ['//', '//x/../..', '/%zz']) {
    const reply = await new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
      let out = ''; s.on('data', (d) => (out += d)); s.on('end', () => resolve(out)); s.on('error', () => resolve(out));
    });
    assert.match(reply, target === '//' ? /^HTTP\/1\.1 400/ : /^HTTP\/1\.1 \d{3}/, `${target}: ${reply.slice(0, 40)}`);
  }
  assert.equal((await api('GET', '/api/config')).status, 200, 'still up');
  assert.equal(gameProc.exitCode, null);
});

/** Run `fn` against another server instance (same helpers, other base URL). */
async function onServer(env, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-alt-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000), saved = base;
  const proc = await spawnGame({ PORT: String(p2), BITKING_DATA_DIR: dir, ...env(dir) });
  base = `http://127.0.0.1:${p2}`;
  try { await fn(proc, dir, p2); } finally { base = saved; proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('early-buyer status and discount are judged as of the burn: a discounted burn from before both ended still unlocks', async () => {
  // fixture: the 25% discount ended yesterday; this wallet was taken off the list yesterday too
  await onServer((dir) => {
    fs.writeFileSync(path.join(dir, 'early.json'), JSON.stringify([{ wallet: WALLET, until: Math.floor(Date.now() / 1000) - 86400 }]));
    return { BITKING_EARLY_BUYERS_FILE: path.join(dir, 'early.json') };
  }, async () => {
    const t = (await login(ME)).body.token;
    const before = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig('early2days') }, t);
    assert.deepEqual([before.status, before.body.unlocked], [200, 'astro'], JSON.stringify(before.body));
    const grace = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('earlyGrace') }, t);
    assert.deepEqual([grace.status, grace.body.unlocked], [200, 'champion'], 'landed within 10 minutes of the change: signed before it');
    const after = await api('POST', '/api/burn', { itemId: 'excl_shogun', signature: fakeSig('earlyNow') }, t);
    assert.deepEqual([after.status, after.body.underburned, after.body.unlocked], [200, true, undefined], 'the same burn today is short');
    assert.equal((await api('GET', '/api/profile', null, t)).body.early, false);
  });
});

test('a removal scheduled for later keeps every perk until then; the grace never mixes a new price with an old discount', async () => {
  await onServer((dir) => {
    fs.writeFileSync(path.join(dir, 'early.json'), JSON.stringify([{ wallet: WALLET, until: Math.floor(Date.now() / 1000) + 7 * 86400 }]));
    return { BITKING_EARLY_BUYERS_FILE: path.join(dir, 'early.json') };
  }, async () => {
    const t = (await login(ME)).body.token;
    const prof = (await api('GET', '/api/profile', null, t)).body;
    assert.deepEqual([prof.early, prof.canClaimEarly, prof.entitlements.includes('skin_genesis')], [true, true, true], 'still an early buyer for 7 days');
    // fixture: excl_cut went 250,000 -> 200,000 when the 25% discount ended (one deploy). Real early offers: 187,500, then 200,000.
    const r = await api('POST', '/api/burn', { itemId: 'excl_cut', signature: fakeSig('cutCombo') }, t);
    assert.deepEqual([r.status, r.body.underburned, r.body.unlocked, r.body.price], [200, true, undefined, 187_500], JSON.stringify(r.body));
  });
});

test('a database that cannot be written stops the server before it reports the credit; after a restart the claim succeeds', async () => {
  await onServer(() => ({}), async (proc, dir, p2) => {
    const t = (await login(ME)).body.token;
    fs.mkdirSync(path.join(dir, 'db.json.tmp')); // every write now fails (EISDIR), like a full or read-only disk
    const exited = new Promise((r) => proc.once('exit', r));
    await assert.rejects(api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig('diskfull') }, t), 'no reply, so the client keeps the claim pending');
    assert.equal(await exited, 1);
    fs.rmdirSync(path.join(dir, 'db.json.tmp'));
    const again = await spawnGame({ PORT: String(p2), BITKING_DATA_DIR: dir });
    try {
      const r = await api('POST', '/api/burn', { itemId: 'excl_astro', signature: fakeSig('diskfull') }, t);
      assert.deepEqual([r.status, r.body.unlocked, r.body.alreadyClaimed], [200, 'astro', undefined]);
    } finally { again.kill(); }
  });
});

test('catalog and early-buyer mistakes stop the server at startup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-cfg-'));
  const cat = pathToFileURL(path.join(ROOT, 'server/catalog.js')).href;
  try {
    const cases = [
      [`C.TOKEN_ITEMS['gems-xl'] = { name: 'XL', gems: 10, priceTokens: 1000 };`, {}, /item ids may use only letters, digits and _/],
      [`C.TIERS.push({ name: 'Pleb+', min: 10_000, bonus: 0.05, daily: 5 });`, {}, /TIERS must be sorted/],
      [`C.EARLY_BUYER.previousTerms = [{ burnDiscountPct: 25, until: 1767225600 }];`, {}, /EARLY_BUYER/],
      ['', { BITKING_EARLY_BUYERS_FILE: path.join(dir, 'bad-early.json') }, /early-buyers\.json: expected a wallet address/],
      [`C.TIERS.push({ name: 'Whale', min: 50_000_000, daily: 200 });`, {}, /each TIERS entry needs a bonus/],
      [`C.EARLY_BUYER.burnDiscountPct = 100;`, {}, /burnDiscountPct must be a whole percent 0-99/],
      // bonuses are credited in whole percents: 12.5% would be paid as 13%, 0.5% as nothing
      [`C.TIERS[1].bonus = 0.125;`, {}, /each TIERS entry needs a bonus \(a whole percent/],
      [`C.PREVIOUS_TIERS.push({ until: 1767225600, tiers: [{ name: 'Peasant', min: 0, bonus: 0.075, daily: 0 }] });`, {}, /each TIERS entry needs a bonus \(a whole percent/],
      [`C.EARLY_BUYER.bonus = 0.005;`, {}, /EARLY_BUYER: .*bonus a whole percent/],
      [`C.BURN_ITEMS.excl_champion.priceTokens = 0;`, {}, /priceTokens must be a whole number/],
      [`C.TOKEN_ITEMS.gems_small.gems = 0;`, {}, /gems must be a whole number/],
      // a welcome gift of undefined gems would make balances NaN (which then buy everything); a missing list would crash
      [`delete C.EARLY_BUYER.welcomeGems;`, {}, /welcomeGems must be a whole number/],
      [`C.EARLY_BUYER.entitlements = 'skin_royal';`, {}, /entitlements a list of ids/],
    ];
    fs.writeFileSync(path.join(dir, 'bad-early.json'), JSON.stringify(['not-a-wallet']));
    for (const [i, [src, env, msg]] of cases.entries()) {
      const fx = path.join(dir, `fx${i}.mjs`);
      fs.writeFileSync(fx, `import * as C from '${cat}';\n${src}\n`);
      const out = await new Promise((resolve) => {
        const p = spawn(process.execPath, ['--import', pathToFileURL(fx).href, 'server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: '0', BITKING_DATA_DIR: dir, BITKING_MINT: MINT, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
        let err = ''; p.stderr.on('data', (d) => (err += d));
        p.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) { p.kill(); resolve('started'); } });
        p.once('close', (code) => resolve(code ? err : 'exited 0'));
      });
      assert.match(out, msg, src || JSON.stringify(env));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the balance behind the tier: cached for ordinary reads, read now for ?fresh and for the reply to a burn', async () => {
  const tier = async (q = '') => (await api('GET', '/api/profile' + q, null, token)).body;
  try {
    await tier('?fresh=1'); // the cache holds 1,500,000 (Knight)
    myBalance = 900_000; // tokens left the wallet: Squire
    assert.equal((await tier()).tier, 'Knight', 'an ordinary read may use the cached balance');
    const fresh = await tier('?fresh=1');
    assert.deepEqual([fresh.tier, fresh.balance, fresh.gemMultiplier], ['Squire', 900_000, 1.1]);
    myBalance = 1_500_000; await tier('?fresh=1');
    // a burn lowers the balance: its reply shows the tier after it (not the cached one from before)
    TXS[fakeSig('tierdrop')] = burnTx(250_000);
    myBalance = 900_000;
    const r = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('tierdrop') }, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.profile.tier, r.body.profile.balance], ['Squire', 900_000]);
  } finally { myBalance = 1_500_000; await tier('?fresh=1'); }
});

test('a stored balance that is not a number buys nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-nan-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000);
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ usedSignatures: {}, players: { [WALLET]: { gems: 'lots', gold: 0, entitlements: [], earlyClaimed: false, lastDaily: 0, purchases: [] } }, burns: { totalRaw: '0', decimals: 6, count: 0, unlocks: 0, recent: [] } }));
  const proc = await spawnGame({ PORT: String(p2), BITKING_DATA_DIR: dir });
  const call = async (m, p, body, t) => { const r = await fetch(`http://127.0.0.1:${p2}${p}`, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    const { nonce, message } = (await call('POST', '/api/nonce', { wallet: WALLET })).body; // this data folder has its own session secret
    const t = (await call('POST', '/api/login', { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), ME.privateKey).toString('base64') })).body.token;
    const r = await call('POST', '/api/spend', { itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }, t);
    assert.deepEqual([r.status, r.body.error], [402, 'not_enough_gems']);
  } finally { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the reply to a burn read on an RPC node behind its slot still shows the balance (the latest it has), not "unavailable"', async () => {
  TXS[fakeSig('slotAhead')] = { ...burnTx(250_000), slot: 5000 };
  const r = await api('POST', '/api/burn', { itemId: 'excl_champion', signature: fakeSig('slotAhead') }, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.profile.balanceError, r.body.profile.tier, r.body.profile.balance], [null, 'Knight', 1_500_000]);
});
