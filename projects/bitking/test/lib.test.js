import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { base58Decode, isPubkey, isSmallOrderKey, verifyWalletSignature, checkPayment, memosOf, tierFor, gemMultiplier, ipKey } from '../server/lib.js';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = BigInt('0x' + (buf.toString('hex') || '0')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}

const WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const MINT = 'So11111111111111111111111111111111111111112';
const TREASURY = 'Vote111111111111111111111111111111111111111';
const bal = (owner, amount) => ({ mint: MINT, owner, uiTokenAmount: { amount: String(amount), decimals: 6 } });
const tx = (over = {}) => ({
  blockTime: 1000,
  transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: true }] } },
  meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 40_000e6), bal(TREASURY, 10_000e6)] },
  ...over,
});
const args = { wallet: WALLET, mint: MINT, treasury: TREASURY, priceTokens: 10_000, nowSec: 1100 };

test('base58 round trip and pubkey check', () => {
  assert.equal(base58Decode(WALLET).length, 32);
  assert.ok(isPubkey(MINT));
  assert.ok(!isPubkey('abc'));
  assert.ok(!isPubkey('0OIl'));
});

test('huge inputs are refused before the (quadratic) base58 decode runs', () => {
  assert.throws(() => base58Decode('2'.repeat(129)), /too long/);
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) {
    assert.equal(isPubkey('2'.repeat(9_970)), false);
    assert.equal(verifyWalletSignature('2'.repeat(9_970), 'x', 'A'.repeat(9_000)), false);
  }
  assert.ok(performance.now() - t0 < 200, `1000 huge inputs took ${Math.round(performance.now() - t0)} ms`);
});

test('rate-limit keys: IPv4 without port, IPv6 by its real /64', () => {
  assert.equal(ipKey('203.0.113.9:51234'), '203.0.113.9');
  assert.equal(ipKey('::ffff:203.0.113.9'), '203.0.113.9');
  const k = ipKey('2001:db8::1');
  for (const a of ['2001:db8::2', '2001:db8:0:0:1:2:3:4', '2001:db8::1:2:3:4', '[2001:db8::5]:443', '2001:DB8:0:0:ABCD::1']) assert.equal(ipKey(a), k, a);
  assert.notEqual(ipKey('2001:db8:0:1::1'), k);
  assert.equal(ipKey('2001:db8:aaaa:bbbb:cccc:dddd:eeee:ffff'), '2001:db8:aaaa:bbbb::/64');
  // IPv4 clients written as IPv6 keep their own IPv4 key (they must not share one bucket)
  for (const [a, v4] of [['0:0:0:0:0:ffff:192.0.2.1', '192.0.2.1'], ['::ffff:c000:201', '192.0.2.1'], ['64:ff9b::198.51.100.7', '198.51.100.7'], ['64:ff9b::c633:6407', '198.51.100.7']]) assert.equal(ipKey(a), v4, a);
});

test('small-order Ed25519 addresses (no key holder) cannot sign in with forged signatures', () => {
  // the 8 torsion points: y = 1 (identity), p-1, 0 and the two order-8 values, each with both sign bits
  const P = 2n ** 255n - 19n, Y8 = 0x7a03ac9277fdc74ec6cc392cfa53202a0f67100d760b3cba4fd84d3d706a17c7n;
  const enc = (y, sign) => { const b = Buffer.alloc(32); for (let i = 0; i < 32; i++) b[i] = Number((y >> BigInt(8 * i)) & 255n); if (sign) b[31] |= 0x80; return b; };
  const points = [1n, P - 1n, 0n, Y8, P - Y8].flatMap((y) => [enc(y, 0), enc(y, 1)]);
  const msg = 'BitKing sign-in test';
  for (const wallet of ['4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM', '11111111111111111111111111111111']) { // identity; System Program (y = 0)
    for (const R of points) assert.equal(verifyWalletSignature(wallet, msg, Buffer.concat([R, Buffer.alloc(32)]).toString('base64')), false, wallet);
  }
  const k = crypto.generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(12);
  assert.equal(isSmallOrderKey(k), false, 'a real key is not small-order');
  assert.equal(isSmallOrderKey(enc(P + 1n, 0)), true, 'non-canonical encoding of the identity too');
});

test('verifies a real ed25519 wallet signature and rejects tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(12);
  const wallet = b58(raw);
  const msg = 'BitKing sign-in test';
  const sig = crypto.sign(null, Buffer.from(msg), privateKey).toString('base64');
  assert.ok(verifyWalletSignature(wallet, msg, sig));
  assert.ok(!verifyWalletSignature(wallet, msg + 'x', sig));
  assert.ok(!verifyWalletSignature(WALLET, msg, sig));
});

test('accepts an exact payment', () => assert.deepEqual(checkPayment(tx(), args), { ok: true, received: String(10_000e6), paid: String(10_000e6), preBalance: String(50_000e6), decimals: 6 }));
test('rejects missing tx', () => assert.equal(checkPayment(null, args).reason, 'not_found'));
test('rejects failed tx', () => assert.equal(checkPayment(tx({ meta: { ...tx().meta, err: { x: 1 } } }), args).reason, 'tx_failed'));
test('rejects old tx', () => assert.equal(checkPayment(tx(), { ...args, nowSec: 1000 + 7200 }).reason, 'too_old'));
test('rejects when wallet did not sign', () => {
  const t = tx({ transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: false }] } } });
  assert.equal(checkPayment(t, args).reason, 'wallet_not_signer');
});
test('rejects underpayment, reporting what this wallet really paid (for a prorated credit)', () => {
  const t = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 41_000e6), bal(TREASURY, 9_000e6)] } });
  assert.deepEqual(checkPayment(t, args), { ok: false, reason: 'underpaid', paid: String(9_000e6), decimals: 6 });
  // someone else paid the treasury: nothing counts as paid by this wallet
  const other = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 9_000e6)] } });
  assert.equal(checkPayment(other, args).paid, '0');
  // the wallet lost more than the treasury got (the rest went elsewhere): only what arrived counts
  const leak = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 1_000e6), bal(TREASURY, 9_000e6)] } });
  assert.equal(checkPayment(leak, args).paid, String(9_000e6));
});
test('rejects payment from someone else to the treasury', () => {
  const t = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 10_000e6)] } });
  assert.equal(checkPayment(t, args).reason, 'payer_mismatch');
});
test('memos: parsed or raw (base58) data, top-level or called by another program, memo programs only', () => {
  const M2 = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', M1 = 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo';
  const t = tx({ transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: true }], instructions: [
    { programId: M2, parsed: 'BitKing pack: a' }, { programId: M1, accounts: [], data: b58(Buffer.from('BitKing pack: b')) },
    { programId: TREASURY, parsed: 'BitKing pack: not a memo' }, { programId: M2, data: '0OIl' }] } } });
  t.meta = { ...t.meta, innerInstructions: [{ index: 0, instructions: [{ programId: M2, parsed: 'BitKing pack: c' }] }] };
  assert.deepEqual(memosOf(t), ['BitKing pack: a', 'BitKing pack: b', 'BitKing pack: c']);
  assert.equal(checkPayment(t, { ...args, memo: 'BitKing pack:' }).ok, true);
  assert.equal(checkPayment(tx(), { ...args, memo: 'BitKing pack:' }).reason, 'no_memo');
  assert.deepEqual(memosOf(null), []);
});
test('rejects other mints', () => assert.equal(checkPayment(tx(), { ...args, mint: TREASURY }).reason, 'no_token_movement'));

test('tiers and multipliers', () => {
  assert.equal(tierFor(0).name, 'Peasant');
  assert.equal(tierFor(1_000_000).name, 'Knight');
  assert.equal(tierFor(1e12).name, 'BitKing');
  assert.equal(gemMultiplier(tierFor(0), true), 1.5);
  assert.equal(gemMultiplier(tierFor(1_000_000), false), 1.25);
  assert.equal(gemMultiplier(tierFor(0), true, 0.2), 1.2, 'early bonus as of a transaction');
});
