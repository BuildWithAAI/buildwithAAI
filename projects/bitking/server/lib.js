import crypto from 'node:crypto';
import { TIERS, EARLY_BUYER } from './catalog.js';

/** Legacy SPL Token and Token-2022 program ids (both show up as program "spl-token" in jsonParsed). */
export const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(str) {
  if (typeof str !== 'string' || !str.length) throw new Error('empty base58');
  if (str.length > 128) throw new Error('base58 too long'); // decoding is quadratic: never run it on big inputs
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
  if (typeof str !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(str)) return false;
  try { return base58Decode(str).length === 32; } catch { return false; }
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Verify a Phantom signMessage signature (base64) over `message` by `wallet` (base58). */
export function verifyWalletSignature(wallet, message, signatureB64) {
  try {
    if (!isPubkey(wallet) || typeof signatureB64 !== 'string' || signatureB64.length > 200) return false;
    const raw = base58Decode(wallet);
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

/** Whole tokens a wallet must burn for an exclusive item (early buyers get a discount). */
export function burnPriceFor(item, isEarly) {
  const pct = isEarly ? EARLY_BUYER.burnDiscountPct || 0 : 0;
  return Math.ceil((item.priceTokens * (100 - pct)) / 100);
}

/**
 * Price in effect when the burn happened (`atSec` = the transaction's blockTime).
 * `item.previousPrices` = [{ priceTokens, until }] where `until` is the unix second the price stopped applying.
 */
export function burnPriceAt(item, atSec, isEarly) {
  let priceTokens = item.priceTokens;
  if (Number.isFinite(atSec)) {
    const older = (item.previousPrices || []).filter((p) => atSec < p.until).sort((a, b) => a.until - b.until);
    if (older.length) priceTokens = older[0].priceTokens;
  }
  return burnPriceFor({ priceTokens }, isEarly);
}

/**
 * Check a parsed transaction (getTransaction, jsonParsed) burns at least `priceTokens` whole tokens
 * of `mint` from a token account OWNED by `wallet`, signed by `wallet` as the burn authority.
 * Counts top-level and inner (CPI) Burn / BurnChecked instructions of the SPL Token or Token-2022 program.
 * Returns { ok, reason?, burned?, decimals? } (burned in raw units, as a string).
 */
export function checkBurn(tx, { wallet, mint, priceTokens, maxAgeSec = 3600, nowSec = Date.now() / 1000 }) {
  if (!tx) return { ok: false, reason: 'not_found' };
  if (!tx.meta || tx.meta.err !== null) return { ok: false, reason: 'tx_failed' };
  if (!tx.blockTime || nowSec - tx.blockTime > maxAgeSec) return { ok: false, reason: 'too_old' };
  const msg = tx.transaction?.message;
  const keys = msg?.accountKeys || [];
  const keyAt = (i) => keys[i]?.pubkey ?? keys[i];
  if (!keys.some((k) => (k.pubkey ?? k) === wallet && k.signer)) return { ok: false, reason: 'wallet_not_signer' };

  // Token accounts as they were BEFORE the transaction: who owned them, which mint, decimals.
  const before = new Map();
  for (const b of tx.meta.preTokenBalances || []) before.set(keyAt(b.accountIndex), b);

  const ixs = [...(msg.instructions || []), ...(tx.meta.innerInstructions || []).flatMap((g) => g.instructions || [])];
  let burned = 0n, decimals = null;
  for (const ix of ixs) {
    if (!TOKEN_PROGRAMS.has(ix.programId)) continue;
    const type = ix.parsed?.type;
    if (type !== 'burn' && type !== 'burnChecked') continue;
    const info = ix.parsed.info || {};
    if (info.mint !== mint || info.authority !== wallet) continue; // delegate / multisig burns are not accepted
    const acct = before.get(info.account);
    if (!acct || acct.owner !== wallet || acct.mint !== mint) continue; // must be the wallet's own tokens
    const amount = type === 'burnChecked' ? info.tokenAmount?.amount : info.amount;
    if (!/^[0-9]+$/.test(String(amount ?? ''))) continue;
    const d = acct.uiTokenAmount?.decimals;
    if (!Number.isInteger(d)) continue;
    if (decimals !== null && d !== decimals) return { ok: false, reason: 'decimals_mismatch' };
    decimals = d;
    burned += BigInt(amount);
  }
  if (burned === 0n) return { ok: false, reason: 'no_burn' };
  const required = BigInt(priceTokens) * 10n ** BigInt(decimals);
  // Belt and braces: the wallet's own balance of this mint must actually have dropped by what we count.
  const pre = sumRaw(tx.meta.preTokenBalances, mint, wallet), post = sumRaw(tx.meta.postTokenBalances, mint, wallet);
  const drop = pre.total - post.total;
  // Short of the price: report the verified amount so the caller can refund it (as gems) instead of losing it.
  if (burned < required) return { ok: false, reason: 'underburned', burned: (drop >= burned ? burned : 0n).toString(), decimals };
  if (drop < required) return { ok: false, reason: 'balance_mismatch' };
  return { ok: true, burned: burned.toString(), decimals };
}

/** Raw token units -> whole tokens as a Number (fine for display; supply < 2^53 whole tokens). */
export function rawToWhole(raw, decimals) {
  const r = BigInt(raw), d = 10n ** BigInt(decimals || 0);
  return Number(r / d) + Number(r % d) / Number(d);
}
