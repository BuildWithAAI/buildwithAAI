import crypto from 'node:crypto';
import net from 'node:net';
import { TIERS, PREVIOUS_TIERS, EARLY_BUYER, TOKEN_ITEMS } from './catalog.js';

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
// Small-order Ed25519 points (the 8 torsion points, in any encoding). Nobody holds a key for them, but OpenSSL's verify
// accepts forged signatures for them (e.g. the System Program address 1111…1), so they can never sign in.
const P25519 = 2n ** 255n - 19n;
const Y8 = 0x7a03ac9277fdc74ec6cc392cfa53202a0f67100d760b3cba4fd84d3d706a17c7n; // y of the order-8 points
const SMALL_ORDER_Y = new Set([0n, 1n, P25519 - 1n, Y8, P25519 - Y8]);
export function isSmallOrderKey(raw) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? raw[i] & 0x7f : raw[i]); // little-endian, sign bit cleared
  return SMALL_ORDER_Y.has(y % P25519);
}

/** Verify a Phantom signMessage signature (base64) over `message` by `wallet` (base58). */
export function verifyWalletSignature(wallet, message, signatureB64) {
  try {
    if (!isPubkey(wallet) || typeof signatureB64 !== 'string' || signatureB64.length > 200) return false;
    const raw = base58Decode(wallet);
    if (isSmallOrderKey(raw)) return false;
    const key = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
    const sig = Buffer.from(signatureB64, 'base64');
    if (sig.length !== 64) return false;
    return crypto.verify(null, Buffer.from(message, 'utf8'), key, sig);
  } catch { return false; }
}

/**
 * Sign-in text in the Sign In With Solana format (like EIP-4361). It names the site, so a wallet can warn when a
 * different site asks for it (a look-alike site relaying a real BitKing sign-in).
 */
export function signInMessage({ domain, uri, wallet, nonce, issuedAt }) {
  return `${domain} wants you to sign in with your Solana account:\n${wallet}\n\nSign in to BitKing. This signature does not move funds.\n\nURI: ${uri}\nVersion: 1\nNonce: ${nonce}\nIssued At: ${issuedAt}`;
}
/** `gems` with a bonus multiplier (e.g. 1.65), rounded down exactly (no floating-point shortfall). */
export const gemsWithBonus = (gems, mult) => Math.floor((gems * Math.round(mult * 100)) / 100);

/** The tier table in effect at unix time `t` (PREVIOUS_TIERS keeps old tables with the time they stopped applying). */
export const tiersAt = (t) => PREVIOUS_TIERS.filter((p) => t < p.until).sort((a, b) => a.until - b.until)[0]?.tiers ?? TIERS;

export function tierFor(balanceWhole, tiers = TIERS) {
  let t = tiers[0];
  for (const tier of tiers) if (balanceWhole >= tier.min) t = tier;
  return t;
}

export function gemMultiplier(tier, isEarly, earlyBonus = EARLY_BUYER.bonus) {
  return 1 + tier.bonus + (isEarly ? earlyBonus : 0);
}

/**
 * Early-buyer terms { burnDiscountPct, bonus } in effect at unix time `atSec`. Old terms are kept in
 * EARLY_BUYER.previousTerms = [{ burnDiscountPct, bonus, until }] (like previousPrices). `grace`: the most generous
 * terms in effect during [atSec - grace, atSec], for transactions signed just before a change.
 */
export function earlyTermsAt(atSec, grace = 0) {
  const cur = { burnDiscountPct: EARLY_BUYER.burnDiscountPct || 0, bonus: EARLY_BUYER.bonus || 0 };
  if (!Number.isFinite(atSec)) return cur;
  const prev = EARLY_BUYER.previousTerms || [];
  const at = (t) => prev.filter((p) => t < p.until).sort((a, b) => a.until - b.until)[0] ?? cur;
  const seen = [at(atSec), at(atSec - grace), ...prev.map((p) => p.until).filter((u) => u > atSec - grace && u <= atSec).map(at)];
  return { burnDiscountPct: Math.max(...seen.map((x) => x.burnDiscountPct)), bonus: Math.max(...seen.map((x) => x.bonus)) };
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

const MEMO_PROGRAMS = new Set(['MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo']);
/** The memo texts of a parsed transaction: its own instructions and the ones its programs called. */
export function memosOf(tx) {
  const ixs = [...(tx?.transaction?.message?.instructions || []), ...(tx?.meta?.innerInstructions || []).flatMap((g) => g?.instructions || [])];
  return ixs.flatMap((ix) => {
    if (!ix || !MEMO_PROGRAMS.has(ix.programId)) return [];
    if (typeof ix.parsed === 'string') return [ix.parsed];
    try { return typeof ix.data === 'string' ? [base58Decode(ix.data).toString('utf8')] : []; } catch { return []; }
  });
}

/**
 * Check a parsed transaction (getTransaction, jsonParsed) pays `priceTokens` whole tokens
 * of `mint` from `wallet` to `treasury`. Returns { ok, received, paid, preBalance, decimals } or { ok: false, reason, paid?, decimals? }.
 */
export function checkPayment(tx, { wallet, mint, treasury, priceTokens, memo, maxAgeSec = 3600, nowSec = Date.now() / 1000 }) {
  if (!tx) return { ok: false, reason: 'not_found' };
  if (!tx.meta || tx.meta.err !== null) return { ok: false, reason: 'tx_failed' };
  if (tx.blockTime && nowSec - tx.blockTime > maxAgeSec) return { ok: false, reason: 'too_old' };
  const keys = tx.transaction?.message?.accountKeys || [];
  const signed = keys.some((k) => (k.pubkey ?? k) === wallet && k.signer);
  if (!signed) return { ok: false, reason: 'wallet_not_signer' };
  // `memo`: the payment must carry a memo starting with it, so a transfer to the treasury made for any other reason never counts
  if (memo !== undefined && !memosOf(tx).some((m) => m.startsWith(memo))) return { ok: false, reason: 'no_memo' };

  const preT = sumRaw(tx.meta.preTokenBalances, mint, treasury);
  const postT = sumRaw(tx.meta.postTokenBalances, mint, treasury);
  const preW = sumRaw(tx.meta.preTokenBalances, mint, wallet);
  const postW = sumRaw(tx.meta.postTokenBalances, mint, wallet);
  const decimals = postT.decimals ?? preW.decimals;
  if (decimals === null || decimals === undefined) return { ok: false, reason: 'no_token_movement' };

  const required = BigInt(priceTokens) * 10n ** BigInt(decimals);
  const received = postT.total - preT.total;
  const sent = preW.total - postW.total;
  // `paid`: what reached the treasury from this wallet (the server credits an underpaid pack in proportion)
  const paid = received < sent ? received : sent;
  if (received < required) return { ok: false, reason: 'underpaid', paid: (paid > 0n ? paid : 0n).toString(), decimals };
  if (sent < required) return { ok: false, reason: 'payer_mismatch' };
  // `preBalance`: the paying wallet's balance just before this transaction (its holder tier when it paid)
  return { ok: true, received: received.toString(), paid: paid.toString(), preBalance: preW.total.toString(), decimals };
}

/** Whole tokens a wallet must burn for an exclusive item (early buyers get a discount). */
export function burnPriceFor(item, isEarly, discountPct = EARLY_BUYER.burnDiscountPct || 0) {
  const pct = isEarly ? discountPct : 0;
  return Math.ceil((item.priceTokens * (100 - pct)) / 100);
}

/**
 * Price (whole tokens) in effect at unix time `atSec` (a transaction's blockTime).
 * `item.previousPrices` = [{ priceTokens, until }] where `until` is the unix second the price stopped applying.
 * `grace`: the LOWEST price in effect during [atSec - grace, atSec], for claims of transactions signed
 * at the old price just before a change landed after it.
 */
export function priceAt(item, atSec, grace = 0) {
  if (!Number.isFinite(atSec)) return item.priceTokens;
  const prev = item.previousPrices || [];
  const at = (t) => {
    const older = prev.filter((p) => t < p.until).sort((a, b) => a.until - b.until);
    return older.length ? older[0].priceTokens : item.priceTokens;
  };
  const changes = prev.map((p) => p.until).filter((u) => u > atSec - grace && u <= atSec); // each price that started in the window
  return Math.min(at(atSec), at(atSec - grace), ...changes.map(at));
}
/**
 * Was the item on sale at unix time `atSec`? Optional catalog fields `since` / `retired` (unix seconds).
 * `grace` extends the end, for claims of transactions signed just before the item was retired.
 */
export const onSaleAt = (item, atSec, grace = 0) => !(Number.isFinite(item.since) && atSec < item.since) && !(Number.isFinite(item.retired) && atSec >= item.retired + grace);

/**
 * Burn refund rate at `atSec`: the Chest of Gems at the price the store sells it for (a scheduled change counts only
 * once it applies). While the Chest is not on sale (retired), the lowest gems-per-token rate of the packs on sale, as
 * for a short pack payment; if no pack is on sale, the Chest's last price.
 */
export function duplicateRate(atSec) {
  const rate = (it) => ({ gems: it.gems, tokens: priceAt(it, atSec) });
  const chest = TOKEN_ITEMS.gems_medium;
  if (onSaleAt(chest, atSec)) return rate(chest);
  const onSale = Object.values(TOKEN_ITEMS).filter((it) => onSaleAt(it, atSec)).map(rate);
  // r is a lower rate than lo: r.gems / r.tokens < lo.gems / lo.tokens, compared exactly
  return onSale.reduce((lo, r) => (BigInt(r.gems) * BigInt(lo.tokens) < BigInt(lo.gems) * BigInt(r.tokens) ? r : lo), onSale[0] ?? rate(chest));
}
/**
 * Gems for a payment that did not buy a pack at its price (no tier bonus). The transfer does not say which pack it was for,
 * so it is credited at the LOWEST gems-per-token rate of the packs on sale at `atSec` (and never above the named pack's
 * own rate): naming another pack can never pay better than buying the cheapest one.
 */
export function proratedGems(item, paidRaw, decimals, atSec, packs, grace = 0) {
  const onSale = packs.filter((it) => onSaleAt(it, atSec, grace));
  const started = packs.filter((it) => !(Number.isFinite(it.since) && atSec < it.since));
  const candidates = [item, ...(onSale.length ? onSale : started)]; // nothing on sale: still never better than the lowest rate
  return Math.min(...candidates.map((it) => ratioGems(paidRaw, decimals, it.gems, priceAt(it, atSec, grace))));
}
/** floor(raw tokens × gems / wholeTokens), in exact integer math (`raw` has `decimals` decimals). */
export function ratioGems(raw, decimals, gems, wholeTokens) {
  return Number((BigInt(raw || '0') * BigInt(gems)) / (BigInt(wholeTokens) * 10n ** BigInt(decimals || 0)));
}
/**
 * The moments a transaction landing at `atSec` may have been signed under: `grace` seconds before, each price or
 * early-terms change in between, and `atSec`. Prices and terms are judged together at each moment (a real offer),
 * never the lowest price of one moment with the best terms of another.
 */
export function graceInstants(item, atSec, grace = 0) {
  if (!Number.isFinite(atSec)) return [atSec];
  // never before the item went on sale: no offer existed then
  const from = Math.max(atSec - grace, Number.isFinite(item.since) ? Math.min(item.since, atSec) : -Infinity);
  const changes = [...(item.previousPrices || []), ...(EARLY_BUYER.previousTerms || []), ...PREVIOUS_TIERS].map((p) => p.until).filter((u) => u > from && u <= atSec);
  return [from, ...changes, atSec];
}
/**
 * Burn price for a burn landing at `atSec`: the lowest real offer during the `grace` seconds before it (price and
 * early-buyer discount of the same moment). `isEarly`: a boolean, or (unixSec) => boolean for a wallet's status then.
 */
export function burnPriceAt(item, atSec, isEarly, grace = 0) {
  const early = typeof isEarly === 'function' ? isEarly : () => isEarly;
  return Math.min(...graceInstants(item, atSec, grace).map((t) => burnPriceFor({ priceTokens: priceAt(item, t) }, early(t), earlyTermsAt(t).burnDiscountPct)));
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

/** The 8 groups of an IPv6 address (expands `::` and a trailing dotted IPv4 part). */
export function ipv6Groups(ip) {
  ip = ip.split('%')[0]; // zone id
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) { const [a, b, c, d] = v4.slice(1).map(Number); ip = ip.slice(0, v4.index) + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16); }
  const [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return groups.map((g) => parseInt(g, 16).toString(16));
}
/** Rate-limit key for an address: IPv4 as is, IPv6 by its /64 (one host usually owns a whole /64). Ports are ignored. */
export function ipKey(raw) {
  let ip = String(raw).trim(), m;
  if ((m = /^\[([^\]]+)\](?::\d+)?$/.exec(ip))) ip = m[1]; // [v6]:port
  else if ((m = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip))) ip = m[1]; // v4:port
  const v = net.isIP(ip);
  if (v === 4) return ip;
  if (v !== 6) return '?' + ip.slice(0, 64);
  const g = ipv6Groups(ip);
  // An IPv4 client written as IPv6 (::ffff:a.b.c.d mapped, or the 64:ff9b::/96 NAT64 prefix) is keyed by its IPv4 address.
  if (g.slice(0, 5).every((x) => x === '0') && g[5] === 'ffff' || (g[0] === '64' && g[1] === 'ff9b' && g.slice(2, 6).every((x) => x === '0'))) {
    const a = parseInt(g[6], 16), b = parseInt(g[7], 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  return g.slice(0, 4).join(':') + '::/64';
}
