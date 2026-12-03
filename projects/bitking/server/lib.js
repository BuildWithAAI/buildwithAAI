import crypto from 'node:crypto';
import { TIERS, EARLY_BUYER } from './catalog.js';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(str) {
  if (typeof str !== 'string' || !str.length) throw new Error('empty base58');
  let n = 0n;
  for (const c of str) {
    const v = B58.indexOf(c);
    if (v < 0) throw new Error('invalid base58');
    n = n * 58n + BigInt(v);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
  for (const c of str) { if (c === '1') bytes.unshift(0); else break; }
  return Buffer.from(bytes);
}

export function isPubkey(str) {
  try { return base58Decode(str).length === 32; } catch { return false; }
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Verify a Phantom signMessage signature (base64) over `message` by `wallet` (base58). */
export function verifyWalletSignature(wallet, message, signatureB64) {
  try {
    const raw = base58Decode(wallet);
    if (raw.length !== 32) return false;
    const key = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
    const sig = Buffer.from(signatureB64, 'base64');
    if (sig.length !== 64) return false;
    return crypto.verify(null, Buffer.from(message, 'utf8'), key, sig);
  } catch { return false; }
}

export function signInMessage(wallet, nonce, issuedAt) {
  return `BitKing sign-in\nWallet: ${wallet}\nNonce: ${nonce}\nIssued: ${issuedAt}\nThis signature does not move funds.`;
}

export function tierFor(balanceWhole) {
  let t = TIERS[0];
  for (const tier of TIERS) if (balanceWhole >= tier.min) t = tier;
  return t;
}

export function gemMultiplier(tier, isEarly) {
  return 1 + tier.bonus + (isEarly ? EARLY_BUYER.bonus : 0);
}

function sumRaw(balances, mint, owner) {
  let total = 0n;
  let decimals = null;
  for (const b of balances || []) {
    if (b.mint === mint && b.owner === owner) {
      total += BigInt(b.uiTokenAmount.amount);
      decimals = b.uiTokenAmount.decimals;
    }
  }
  return { total, decimals };
}

/**
 * Check a parsed transaction (getTransaction, jsonParsed) pays `priceTokens` whole tokens
 * of `mint` from `wallet` to `treasury`. Returns { ok, reason?, received? }.
 */
export function checkPayment(tx, { wallet, mint, treasury, priceTokens, maxAgeSec = 3600, nowSec = Date.now() / 1000 }) {
  if (!tx) return { ok: false, reason: 'not_found' };
  if (!tx.meta || tx.meta.err !== null) return { ok: false, reason: 'tx_failed' };
  if (tx.blockTime && nowSec - tx.blockTime > maxAgeSec) return { ok: false, reason: 'too_old' };
  const keys = tx.transaction?.message?.accountKeys || [];
  const signed = keys.some((k) => (k.pubkey ?? k) === wallet && k.signer);
  if (!signed) return { ok: false, reason: 'wallet_not_signer' };

  const preT = sumRaw(tx.meta.preTokenBalances, mint, treasury);
  const postT = sumRaw(tx.meta.postTokenBalances, mint, treasury);
  const preW = sumRaw(tx.meta.preTokenBalances, mint, wallet);
  const postW = sumRaw(tx.meta.postTokenBalances, mint, wallet);
  const decimals = postT.decimals ?? preW.decimals;
  if (decimals === null || decimals === undefined) return { ok: false, reason: 'no_token_movement' };

  const required = BigInt(priceTokens) * 10n ** BigInt(decimals);
  const received = postT.total - preT.total;
  const sent = preW.total - postW.total;
  if (received < required) return { ok: false, reason: 'underpaid' };
  if (sent < required) return { ok: false, reason: 'payer_mismatch' };
  return { ok: true, received: received.toString() };
}
