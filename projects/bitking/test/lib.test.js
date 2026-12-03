import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { base58Decode, isPubkey, verifyWalletSignature, checkPayment, tierFor, gemMultiplier } from '../server/lib.js';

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

test('accepts an exact payment', () => assert.deepEqual(checkPayment(tx(), args), { ok: true, received: String(10_000e6) }));
test('rejects missing tx', () => assert.equal(checkPayment(null, args).reason, 'not_found'));
test('rejects failed tx', () => assert.equal(checkPayment(tx({ meta: { ...tx().meta, err: { x: 1 } } }), args).reason, 'tx_failed'));
test('rejects old tx', () => assert.equal(checkPayment(tx(), { ...args, nowSec: 1000 + 7200 }).reason, 'too_old'));
test('rejects when wallet did not sign', () => {
  const t = tx({ transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: false }] } } });
  assert.equal(checkPayment(t, args).reason, 'wallet_not_signer');
});
test('rejects underpayment', () => {
  const t = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 41_000e6), bal(TREASURY, 9_000e6)] } });
  assert.equal(checkPayment(t, args).reason, 'underpaid');
});
test('rejects payment from someone else to the treasury', () => {
  const t = tx({ meta: { err: null, preTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 0)], postTokenBalances: [bal(WALLET, 50_000e6), bal(TREASURY, 10_000e6)] } });
  assert.equal(checkPayment(t, args).reason, 'payer_mismatch');
});
test('rejects other mints', () => assert.equal(checkPayment(tx(), { ...args, mint: TREASURY }).reason, 'no_token_movement'));

test('tiers and multipliers', () => {
  assert.equal(tierFor(0).name, 'Peasant');
  assert.equal(tierFor(1_000_000).name, 'Knight');
  assert.equal(tierFor(1e12).name, 'BitKing');
  assert.equal(gemMultiplier(tierFor(0), true), 1.5);
  assert.equal(gemMultiplier(tierFor(1_000_000), false), 1.25);
});
