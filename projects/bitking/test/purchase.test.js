// Gem packs (transfer to treasury) end to end: real server, mock RPC, real wallet signature, TRUST_PROXY=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { GEM_ITEMS } = await import('../server/catalog.js');
const GOLD_CHEST_COST = GEM_ITEMS.gold_chest.cost;
const CHEST = { itemId: 'gold_chest', cost: GOLD_CHEST_COST, grants: GEM_ITEMS.gold_chest.grants }; // the offer as the store shows it
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = BigInt('0x' + (buf.toString('hex') || '0')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
const fakeSig = (i) => b58(crypto.createHash('sha512').update('pay' + i).digest());
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const WALLET = b58(publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
const keys2 = crypto.generateKeyPairSync('ed25519'); // a second player (its own claim rate limit)
const WALLET2 = b58(keys2.publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
const MINT = 'Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6';
const TREASURY = 'Feed8SdBBh7NqD3gfnE8uzUan792SYihPpBVWHyYB69e';
const OLD_TREASURY = b58(crypto.createHash('sha256').update('old treasury').digest());
const SWITCH = Math.floor(Date.now() / 1000) - 86400; // the treasury moved yesterday (BITKING_PREVIOUS_TREASURIES)
const raw = (whole) => String(BigInt(whole) * 10n ** 6n);
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const memoIx = (text, programId = MEMO) => ({ program: 'spl-memo', programId, parsed: text, stackHeight: null });
function payTx(whole, from = 2_000_000, treasury = TREASURY, memos = [memoIx('BitKing pack: gems_small')]) { // `from`: the paying account's balance before the payment
  const bal = (idx, owner, w) => ({ accountIndex: idx, mint: MINT, owner, uiTokenAmount: { amount: raw(w), decimals: 6 } });
  return {
    blockTime: Math.floor(Date.now() / 1000) - 5, slot: 777, version: 'legacy',
    transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: true }, { pubkey: 'Vote111111111111111111111111111111111111111', signer: false }, { pubkey: 'Stake11111111111111111111111111111111111111', signer: false }], instructions: memos } },
    meta: { err: null, innerInstructions: [], preTokenBalances: [bal(1, WALLET, from), bal(2, treasury, 0)], postTokenBalances: [bal(1, WALLET, from - whole), bal(2, treasury, whole)] },
  };
}
const as2 = (t) => JSON.parse(JSON.stringify(t).replaceAll(WALLET, WALLET2));
const aged = (t, days) => ({ ...t, blockTime: Math.floor(Date.now() / 1000) - Math.round(days * 86400) });
const TXS = {
  [fakeSig(1)]: payTx(50_000), [fakeSig(2)]: payTx(50_000), [fakeSig('half')]: payTx(5_000), [fakeSig('dust')]: payTx(50), [fakeSig('old')]: aged(payTx(10_000), 31),
  [fakeSig('pouch')]: payTx(10_000),
  [fakeSig('oldprice')]: aged(payTx(40_000), 2), [fakeSig('nowshort')]: payTx(40_000), // gems_medium cost 40,000 until yesterday (fixture)
  [fakeSig('beforeRetire')]: aged(payTx(5_000), 2), [fakeSig('afterRetire')]: payTx(5_000), // gems_old retired yesterday (fixture)
  [fakeSig('inGrace')]: payTx(5_000), // gems_grace retired ~10 minutes ago (fixture)
  [fakeSig('rise')]: payTx(10_000), // gems_rise cost 10,000 until 5 minutes ago (fixture)
  [fakeSig('tier')]: payTx(50_000), // paid from 2,000,000 tokens (Knight); the live balance read later may be lower
  [fakeSig('split')]: payTx(100_000, 600_000), // paid from an account holding 600,000 of the wallet's 1,050,000
  [fakeSig('oldTreasury')]: aged(payTx(50_000, 2_000_000, OLD_TREASURY), 2), // paid the old treasury before the move
  [fakeSig('oldTreasuryGrace')]: { ...payTx(10_000, 2_000_000, OLD_TREASURY), blockTime: SWITCH + 300 }, // signed just before the move
  [fakeSig('oldTreasuryShort')]: aged(payTx(5_000, 2_000_000, OLD_TREASURY), 2), // short payment to the old treasury before the move
  [fakeSig('earlyPaid')]: aged(payTx(50_000), 4), // paid while this wallet was still an early buyer (+50% then)
  [fakeSig('tiersOld')]: aged(payTx(50_000), 6), // under the old tier table
  [fakeSig('tiersNew')]: aged(payTx(50_000), 4.5), // under the current one (both while early, +50%)
  [fakeSig('combo')]: aged(payTx(40_000), 3 - 300 / 86400), // 5 min after the cut + bonus drop (fixture gems_combo)
  [fakeSig('comboLate')]: aged(payTx(40_000), 3 - 1200 / 86400), // 20 min after it
  [fakeSig('notEarlyPaid')]: aged(payTx(50_000), 2.25), // paid after it was taken off the list
  [fakeSig('oldTreasuryLate')]: payTx(50_000, 2_000_000, OLD_TREASURY), // paid the old treasury a day after the move
  [fakeSig('mixOld')]: aged(payTx(40_000), 7 - 300 / 86400), // the old price, 5 min after gems_mix and the tier table changed
  [fakeSig('mixNew')]: aged(payTx(50_000), 7 - 300 / 86400), // the new price at the same time
  // paid by WALLET2:
  [fakeSig('noMemo')]: as2(payTx(50_000, 2_000_000, TREASURY, [])), // a plain transfer to the treasury (not a pack payment)
  [fakeSig('otherMemo')]: as2(payTx(50_000, 2_000_000, TREASURY, [memoIx('rent for March'), memoIx('BitKing burn: excl_astro')])),
  [fakeSig('memoV1')]: as2(payTx(10_000, 2_000_000, TREASURY, [memoIx('BitKing pack: gems_small', 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo')])),
  [fakeSig('memoInner')]: as2((() => { const t = payTx(10_000, 2_000_000, TREASURY, []); t.meta.innerInstructions = [{ index: 0, instructions: [memoIx('BitKing pack: gems_small')] }]; return t; })()),
  [fakeSig('memoFake')]: as2(payTx(50_000, 2_000_000, TREASURY, [memoIx('BitKing pack: gems_small', 'Vote111111111111111111111111111111111111111')])), // the text, but not from the memo program
};
let liveBalance = 6_000_000; // Lord
let balanceDown = false, slowTx = false;
const rpcCalls = [];
let rpcServer, gameProc, base, dataDir;
test.before(async () => {
  rpcServer = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const { method, params } = JSON.parse(body);
    rpcCalls.push({ method, params });
    if (method === 'getTokenAccountsByOwner' && balanceDown) { res.statusCode = 429; return res.end('{}'); }
    if (method === 'getTransaction' && slowTx) await new Promise((r) => setTimeout(r, 300));
    const result = method === 'getTransaction' ? TXS[params[0]] ?? null
      : method === 'getSignatureStatuses' ? { context: { slot: 1 }, value: params[0].map((s) => (TXS[s] ? { slot: 1, err: null, confirmationStatus: 'confirmed' } : null)) }
      : method === 'getTokenAccountsByOwner' ? { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: liveBalance } } } } } }] } : null;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  }).listen(0);
  await new Promise((r) => rpcServer.once('listening', r));
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-pay-'));
  fs.writeFileSync(path.join(dataDir, 'early.json'), JSON.stringify([{ wallet: WALLET, until: Math.floor(Date.now() / 1000) - 2.5 * 86400 }])); // taken off the list 2.5 days ago
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  gameProc = spawn(process.execPath, ['--import', pathToFileURL(path.join(ROOT, 'test/fixtures/catalog-purchase.mjs')).href, 'server/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), BITKING_MINT: MINT, BITKING_TREASURY: TREASURY, TRUST_PROXY: '1', BITKING_BALANCE_TTL_MS: '0', BITKING_MAX_USED_NONCES: '3', BITKING_ORIGIN: 'https://play.bitking.test', BITKING_PREVIOUS_TREASURIES: ` ${OLD_TREASURY}@${SWITCH} `, BITKING_EARLY_BUYERS_FILE: path.join(dataDir, 'early.json'), SOLANA_RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`, BITKING_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    gameProc.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) resolve(); });
    gameProc.once('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
test.after(() => { gameProc?.kill(); rpcServer?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

async function api(method, p, body, { token, xff = '198.51.100.7' } = {}) {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': xff, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}

let token;
test('TRUST_PROXY: the rate limit uses the proxy-appended (rightmost) address, not what the client sent', async () => {
  const codes = [];
  for (let i = 0; i < 32; i++) codes.push((await api('POST', '/api/nonce', { wallet: WALLET }, { xff: `10.0.${i}.1, 203.0.113.9` })).status);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.filter((c) => c === 429).length], [30, 2]);
  const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET })).body; // another client address
  const signature = crypto.sign(null, Buffer.from(message), privateKey).toString('base64');
  const login = await api('POST', '/api/login', { wallet: WALLET, nonce, signature });
  assert.equal(login.status, 200);
  token = login.body.token;
  assert.equal(login.body.profile.tier, 'Lord');
});

test('a balance outage does not credit a gem pack at the wrong (no-bonus) rate: retryable, then full bonus', async () => {
  balanceDown = true;
  const r1 = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig(1) }, { token });
  assert.deepEqual([r1.status, r1.body.retry], [503, true]);
  balanceDown = false;
  const r2 = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig(1) }, { token });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.credited, Math.floor(550 * 1.4)); // Lord +40%
});

test('two overlapping claims of my own gem-pack signature: both succeed, gems credited once', async () => {
  slowTx = true;
  const [a, b] = await Promise.all([
    api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig(2) }, { token }),
    api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig(2) }, { token }),
  ]);
  slowTx = false;
  assert.deepEqual([a.status, b.status], [200, 200], JSON.stringify([a.body.error, b.body.error]));
  assert.equal([a, b].filter((x) => x.body.alreadyClaimed).length, 1);
  assert.equal(b.body.profile.gems, 2 * Math.floor(550 * 1.4));
});

test('an underpaid gem pack credits gems in proportion to what arrived (no bonus); dust and >30-day-old payments are refused', async () => {
  const half = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('half') }, { token });
  assert.equal(half.status, 200, JSON.stringify(half.body));
  assert.deepEqual([half.body.underpaid, half.body.credited], [true, 50]); // 5,000 of 10,000 tokens -> 50 of 100 gems
  const again = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('half') }, { token });
  assert.deepEqual([again.body.alreadyClaimed, again.body.underpaid, again.body.credited], [true, true, 50]);
  const dust = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('dust') }, { token });
  assert.deepEqual([dust.status, dust.body.error], [402, 'underpaid']); // 50 tokens = 0.5 gem
  const old = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('old') }, { token });
  assert.deepEqual([old.status, old.body.error], [402, 'too_old']);
});

test('only a transfer that carries a `BitKing pack:` memo is a pack payment: other transfers to the treasury are refused', async () => {
  const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET2 }, { xff: '198.51.100.8' })).body;
  const login = await api('POST', '/api/login', { wallet: WALLET2, nonce, signature: crypto.sign(null, Buffer.from(message), keys2.privateKey).toString('base64') }, { xff: '198.51.100.8' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const token2 = login.body.token, opts = { token: token2, xff: '198.51.100.8' };
  for (const name of ['noMemo', 'otherMemo', 'memoFake']) {
    const r = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig(name) }, opts);
    assert.deepEqual([name, r.status, r.body.error], [name, 402, 'no_memo']);
  }
  for (const name of ['memoV1', 'memoInner']) { // the older memo program, or a memo another program wrote for the payment
    const r = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig(name) }, opts);
    assert.equal(r.status, 200, `${name} ${JSON.stringify(r.body)}`);
    assert.ok(r.body.credited >= 100, name);
  }
});

test('config: gem packs show the price in effect now, and hide retired packs', async () => {
  const cfg = (await api('GET', '/api/config')).body;
  assert.deepEqual(cfg.tokenItems.gems_medium, { name: 'Chest of Gems', gems: 550, priceTokens: 50_000 });
  assert.equal(cfg.tokenItems.gems_old, undefined);
  assert.equal(cfg.tokenItems.gems_grace, undefined, 'hidden from the moment it is retired');
  assert.equal(cfg.tokenItems.gems_tiny, undefined, 'not on sale yet');
});

test('naming a better-value pack does not raise the rate: short payments get the lowest rate of the packs on sale', async () => {
  const r = await api('POST', '/api/purchase', { itemId: 'gems_large', signature: fakeSig('pouch') }, { token });
  assert.deepEqual([r.status, r.body.underpaid, r.body.credited], [200, true, 100]); // 10,000 tokens = a Pouch: not 120 at the Vault rate, not 80 at the rate of a pack not yet on sale
});

test('gem packs are judged at the price in effect when the payment landed', async () => {
  const before = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('oldprice') }, { token });
  assert.deepEqual([before.status, before.body.underpaid, before.body.credited], [200, undefined, Math.floor(550 * 1.4)]); // full pack + Lord bonus
  const now = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('nowshort') }, { token });
  assert.deepEqual([now.status, now.body.underpaid, now.body.credited], [200, true, 400]); // 40,000 of 50,000, at the Pouch rate
});

test('a retired pack: paid before it was retired = credited normally; after = gems at the lowest rate', async () => {
  const before = await api('POST', '/api/purchase', { itemId: 'gems_old', signature: fakeSig('beforeRetire') }, { token });
  assert.deepEqual([before.status, before.body.notOnSale, before.body.credited], [200, undefined, Math.floor(100 * 1.4)]);
  const after = await api('POST', '/api/purchase', { itemId: 'gems_old', signature: fakeSig('afterRetire') }, { token });
  assert.deepEqual([after.status, after.body.notOnSale, after.body.credited], [200, true, 50]); // 5,000 tokens at 0.01, not the old 0.02
  const grace = await api('POST', '/api/purchase', { itemId: 'gems_grace', signature: fakeSig('inGrace') }, { token });
  assert.deepEqual([grace.status, grace.body.notOnSale, grace.body.credited], [200, undefined, Math.floor(100 * 1.4)], 'landed within 10 minutes of the retirement: a normal purchase');
});

test('a payment signed at the old price just before a price rise (landed within 10 minutes) buys the pack', async () => {
  const r = await api('POST', '/api/purchase', { itemId: 'gems_rise', signature: fakeSig('rise') }, { token });
  assert.deepEqual([r.status, r.body.underpaid, r.body.credited], [200, undefined, Math.floor(200 * 1.4)]);
});

test('the tier bonus is the tier the wallet had when it paid, not after the payment left it', async () => {
  liveBalance = 50_000; // Peasant now; the paying account held 2,000,000 (Knight) before the payment
  try {
    const r = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('tier') }, { token });
    assert.deepEqual([r.status, r.body.credited], [200, Math.floor(550 * 1.25)]);
  } finally { liveBalance = 6_000_000; }
});

test('the tier bonus counts all the wallet\'s token accounts as they were before the payment', async () => {
  liveBalance = 950_000; // after paying 100,000: 500,000 in the paying account + 450,000 in another (Knight before, 1,050,000)
  try {
    const from = rpcCalls.length;
    const r = await api('POST', '/api/purchase', { itemId: 'gems_large', signature: fakeSig('split') }, { token });
    assert.deepEqual([r.status, r.body.credited], [200, Math.floor(1200 * 1.25)]);
    const read = rpcCalls.slice(from).find((c) => c.method === 'getTokenAccountsByOwner');
    assert.equal(read?.params[2].minContextSlot, 777, 'the balance is read from RPC state that already includes the payment');
  } finally { liveBalance = 6_000_000; }
});

test('sign-in message names BITKING_ORIGIN, whatever Host the request carries', async () => {
  const { message } = await new Promise((resolve, reject) => { // node:http, because fetch() cannot set Host
    const req = http.request(base + '/api/nonce', { method: 'POST', headers: { 'content-type': 'application/json', host: 'evil.example', 'x-forwarded-for': '198.51.100.60' } }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve(JSON.parse(b)));
    });
    req.on('error', reject); req.end(JSON.stringify({ wallet: WALLET }));
  });
  assert.ok(message.startsWith('play.bitking.test wants you to sign in with your Solana account:\n') && message.includes('\nURI: https://play.bitking.test\n'), message);
});

test('gold withdrawal can be repeated safely: a pull whose reply was lost returns the same gold again', async () => {
  assert.equal((await api('POST', '/api/spend', CHEST, { token })).status, 200); // 1000 gold on the server
  const id = 'ab'.repeat(16);
  const first = await api('POST', '/api/withdraw-gold', { id }, { token });
  assert.deepEqual([first.status, first.body.gold, first.body.profile.gold], [200, 1000, 0]);
  const again = await api('POST', '/api/withdraw-gold', { id }, { token }); // the client never saw the first reply
  assert.equal(again.body.gold, 1000, 'same pull id: the same gold, so it is not lost');
  assert.equal((await api('POST', '/api/withdraw-gold', { id: 'cd'.repeat(16) }, { token })).body.gold, 0, 'a new pull: nothing left');
  assert.equal((await api('POST', '/api/withdraw-gold', {}, { token })).body.gold, 0);
});

test('every profile carries the revision of the stored state: each write raises it, a read does not', async () => {
  const rev = async () => (await api('GET', '/api/profile', undefined, { token })).body.rev;
  const r0 = await rev();
  assert.ok(Number.isSafeInteger(r0) && r0 > 0, String(r0));
  assert.equal(await rev(), r0, 'a read changes nothing');
  const spent = (await api('POST', '/api/spend', CHEST, { token })).body.profile;
  assert.ok(spent.rev > r0, 'a purchase is newer state');
  const id = '5e'.repeat(16);
  const pulled = (await api('POST', '/api/withdraw-gold', { id }, { token })).body;
  assert.deepEqual([pulled.gold, pulled.profile.gold], [1000, 0]);
  assert.ok(pulled.profile.rev > spent.rev, 'the pull reply shows the state after its own write');
  assert.equal((await api('POST', '/api/withdraw-gold', { id }, { token })).body.profile.rev, pulled.profile.rev, 'a repeated pull writes nothing');
  assert.equal(await rev(), pulled.profile.rev);
});

test('a lost gold-pull reply is still returned after many pulls from other devices', async () => {
  assert.equal((await api('POST', '/api/spend', CHEST, { token })).status, 200);
  const lost = 'ee'.repeat(16);
  assert.equal((await api('POST', '/api/withdraw-gold', { id: lost }, { token })).body.gold, 1000); // this reply never arrived
  for (let i = 0; i < 11; i++) { // another device buys and pulls 11 more chests
    assert.equal((await api('POST', '/api/spend', CHEST, { token })).status, 200);
    assert.equal((await api('POST', '/api/withdraw-gold', { id: i.toString(16).padStart(32, '0') }, { token })).body.gold, 1000);
  }
  assert.equal((await api('POST', '/api/withdraw-gold', { id: lost }, { token })).body.gold, 1000, 'the first device gets its gold again');
});

test('after moving the treasury, payments already sent to the old one are still credited; later ones are not', async () => {
  const before = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('oldTreasury') }, { token });
  assert.equal(before.status, 200, JSON.stringify(before.body));
  assert.ok(before.body.credited >= 550, String(before.body.credited));
  const grace = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('oldTreasuryGrace') }, { token });
  assert.equal(grace.status, 200, 'landed 5 minutes after the move (signed in a tab that still had the old address)');
  const short = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('oldTreasuryShort') }, { token });
  assert.deepEqual([short.status, short.body.underpaid, short.body.credited], [200, true, 50], 'short: credited for what arrived (Pouch rate)');
  const late = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('oldTreasuryLate') }, { token });
  assert.deepEqual([late.status, late.body.error], [402, 'underpaid']);
});

test('the early-buyer gem bonus is judged as of the payment: membership then and the bonus then (+50%, now +20%)', async () => {
  const early = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('earlyPaid') }, { token });
  const later = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('notEarlyPaid') }, { token });
  assert.deepEqual([early.status, later.status], [200, 200]);
  assert.equal(early.body.credited - later.body.credited, 275, `${early.body.credited} vs ${later.body.credited}: +50% of 550`);
});

test('the 10-minute grace judges price and early bonus of the same moment (a cut and a bonus drop in one deploy)', async () => {
  // 40,000 tokens 5 minutes after the change: only the new price (40,000, bonus +20%) was ever offered for that amount
  const combo = await api('POST', '/api/purchase', { itemId: 'gems_combo', signature: fakeSig('combo') }, { token });
  const late = await api('POST', '/api/purchase', { itemId: 'gems_combo', signature: fakeSig('comboLate') }, { token });
  assert.deepEqual([combo.status, late.status], [200, 200]);
  assert.equal(combo.body.credited, late.body.credited, 'not the old +50% bonus with the new price');
});

test('the tier bonus uses the tier table in effect when the payment was sent (PREVIOUS_TIERS)', async () => {
  const old = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('tiersOld') }, { token });
  const cur = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('tiersNew') }, { token });
  assert.deepEqual([old.status, cur.status], [200, 200]);
  assert.equal(old.body.credited - cur.body.credited, 550, `${old.body.credited} vs ${cur.body.credited}: +100% of 550`);
});

test('one deploy raised a price and the tier bonuses: the old price inside the grace gets the old table, never the new one', async () => {
  // fixture: gems_mix 40,000 -> 50,000 seven days ago, when the tier table went from no bonuses to +100%+ bonuses.
  // Real offers then: 40,000 with no tier bonus (+50% early), or 50,000 with the new table (+50% early).
  const old = await api('POST', '/api/purchase', { itemId: 'gems_mix', signature: fakeSig('mixOld') }, { token });
  const cur = await api('POST', '/api/purchase', { itemId: 'gems_mix', signature: fakeSig('mixNew') }, { token });
  assert.deepEqual([old.status, cur.status], [200, 200]);
  assert.equal(old.body.credited, 750, 'the old offer: 500 gems +50% early, no tier bonus');
  assert.ok(cur.body.credited >= 1250, `the new offer: at least +100% tier and +50% early (${cur.body.credited})`);
});

test('a gem-store offer (price or contents) that changed since the tab showed it is refused, nothing charged', async () => {
  const before = (await api('GET', '/api/profile', null, { token })).body.gems;
  const r = await api('POST', '/api/spend', { ...CHEST, cost: GOLD_CHEST_COST - 1 }, { token });
  assert.deepEqual([r.status, r.body.error, r.body.cost], [409, 'price_changed', GOLD_CHEST_COST]);
  assert.equal((await api('POST', '/api/spend', { ...CHEST, grants: { gold: 2000 } }, { token })).status, 409, 'other contents shown: refused');
  assert.equal((await api('POST', '/api/spend', { itemId: 'gold_chest' }, { token })).status, 409, 'no offer: refused too');
  // a tab still running the game code from before the contents check sends only the price: told to reload, not
  // 'price_changed' (it would refetch the same price and fail again, forever)
  const legacy = await api('POST', '/api/spend', { itemId: 'gold_chest', cost: GOLD_CHEST_COST }, { token });
  assert.deepEqual([legacy.status, legacy.body.error], [409, 'reload_required']);
  assert.equal((await api('GET', '/api/profile', null, { token })).body.gems, before);
});

test('gem packs no longer sold (treasury unset): payments from before the switch are still credited, later ones refused', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-nosale-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000), saved = base;
  const proc = spawn(process.execPath, ['--import', pathToFileURL(path.join(ROOT, 'test/fixtures/catalog-purchase.mjs')).href, 'server/server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(p2), BITKING_MINT: MINT, BITKING_TREASURY: '', BITKING_PREVIOUS_TREASURIES: `${TREASURY}@${Math.floor(Date.now() / 1000) - 86400}`, BITKING_ORIGIN: 'https://play.bitking.test', SOLANA_RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`, BITKING_DATA_DIR: dir },
  });
  try {
    await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) resolve(); }); proc.once('exit', (c) => reject(new Error('server exited ' + c))); });
    base = `http://127.0.0.1:${p2}`;
    const cfg = (await api('GET', '/api/config')).body;
    assert.deepEqual([cfg.tokenEnabled, cfg.packClaims], [false, true]);
    const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET }, { xff: '198.51.100.90' })).body;
    const t = (await api('POST', '/api/login', { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), privateKey).toString('base64') }, { xff: '198.51.100.90' })).body.token;
    const r = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('oldprice') }, { token: t });
    assert.equal(r.status, 200, 'paid 2 days ago, before the switch: ' + JSON.stringify(r.body));
    assert.ok(r.body.credited >= 550);
    const late = await api('POST', '/api/purchase', { itemId: 'gems_small', signature: fakeSig('pouch') }, { token: t });
    assert.deepEqual([late.status, late.body.error], [402, 'underpaid'], 'paid after the switch, with no treasury now: final, not a server error');
  } finally { base = saved; proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a tier table or early-buyer terms scheduled for later: the store, the profile and daily gems use the ones in effect now', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-sched-'));
  const p2 = 20000 + Math.floor(Math.random() * 20000), saved = base;
  // the current table (bonuses, daily gems) and early terms start tomorrow; until then the old ones apply
  fs.writeFileSync(path.join(dir, 'sched.mjs'), `import { TIERS, PREVIOUS_TIERS, EARLY_BUYER } from '${pathToFileURL(path.join(ROOT, 'server/catalog.js')).href}';
const tomorrow = Math.floor(Date.now() / 1000) + 86400;
PREVIOUS_TIERS.push({ tiers: TIERS.map((t) => ({ ...t, bonus: 0, daily: 0 })), until: tomorrow });
EARLY_BUYER.previousTerms.push({ burnDiscountPct: 10, bonus: 0.3, until: tomorrow });\n`);
  const fx = (f) => ['--import', pathToFileURL(f).href];
  const proc = spawn(process.execPath, [...fx(path.join(ROOT, 'test/fixtures/catalog-purchase.mjs')), ...fx(path.join(dir, 'sched.mjs')), 'server/server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(p2), BITKING_MINT: MINT, BITKING_TREASURY: TREASURY, BITKING_ORIGIN: 'https://play.bitking.test', BITKING_BALANCE_TTL_MS: '0', SOLANA_RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`, BITKING_DATA_DIR: dir },
  });
  try {
    await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) resolve(); }); proc.once('exit', (c) => reject(new Error('server exited ' + c))); });
    base = `http://127.0.0.1:${p2}`;
    const cfg = (await api('GET', '/api/config')).body;
    assert.ok(cfg.tiers.every((t) => t.bonus === 0 && t.daily === 0), 'the store shows the table in effect now');
    assert.deepEqual([cfg.earlyBuyer.bonus, cfg.earlyBuyer.burnDiscountPct], [0.3, 10], 'and the early-buyer terms in effect now');
    const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET }, { xff: '198.51.100.91' })).body;
    const t = (await api('POST', '/api/login', { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), privateKey).toString('base64') }, { xff: '198.51.100.91' })).body.token;
    const prof = (await api('GET', '/api/profile', null, { token: t })).body;
    assert.deepEqual([prof.gemMultiplier, prof.dailyGems, prof.canClaimDaily], [1, 0, false], JSON.stringify(prof));
    assert.equal((await api('POST', '/api/claim', { kind: 'daily' }, { token: t })).status, 409, 'no daily gems before the new table starts');
    const r = await api('POST', '/api/purchase', { itemId: 'gems_medium', signature: fakeSig('tier') }, { token: t });
    assert.deepEqual([r.status, r.body.credited], [200, Math.floor(550 * prof.gemMultiplier)], 'credited what the store promised');
  } finally { base = saved; proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a malformed BITKING_PREVIOUS_TREASURIES stops the server at startup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitking-prev-'));
  try {
    for (const value of ['nope', OLD_TREASURY, `${OLD_TREASURY}@${SWITCH}000`, `${OLD_TREASURY}@${SWITCH}@1`, `notakey@${SWITCH}`]) {
      const outcome = await new Promise((resolve) => {
        const p = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: '0', BITKING_DATA_DIR: dir, BITKING_MINT: MINT, BITKING_TREASURY: TREASURY, BITKING_PREVIOUS_TREASURIES: value }, stdio: ['ignore', 'pipe', 'pipe'] });
        let err = ''; p.stderr.on('data', (d) => (err += d));
        p.stdout.on('data', (d) => { if (String(d).includes('BitKing on')) { p.kill(); resolve('started'); } });
        p.once('exit', (code) => resolve(code ? err : 'exited 0'));
      });
      assert.match(outcome, /BITKING_PREVIOUS_TREASURIES: expected address@unixSeconds/, value);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('sign-in nonce key rotation (used set full) keeps recent nonces valid and replay impossible', async () => {
  // this server rotates after 3 used nonces (BITKING_MAX_USED_NONCES=3); 1 was used by the first test
  const xff = '198.51.100.50';
  const fresh = async () => {
    const { nonce, message } = (await api('POST', '/api/nonce', { wallet: WALLET }, { xff })).body;
    return { wallet: WALLET, nonce, signature: crypto.sign(null, Buffer.from(message), privateKey).toString('base64') };
  };
  const login = (b) => api('POST', '/api/login', b, { xff }).then((r) => r.status);
  const a = await fresh(), b = await fresh(), old = await fresh(); // generation 1
  assert.equal(await login(a), 200);
  assert.equal(await login(await fresh()), 200); // 3rd use: rotates to generation 2
  assert.equal(await login(b), 200, 'an unused nonce from the previous generation still works');
  assert.equal(await login(b), 400, 'and it is single use too');
  assert.equal(await login(a), 400, 'replay refused across the rotation');
  for (let i = 0; i < 3; i++) assert.equal(await login(await fresh()), 200); // fills generation 2: rotates again
  assert.equal(await login(old), 400, 'two rotations later, generation-1 nonces are void');
});
