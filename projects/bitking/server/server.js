import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TOKEN_ITEMS, GEM_ITEMS, BURN_ITEMS, CLAIM_WINDOW_SEC, TIERS, PREVIOUS_TIERS, EARLY_BUYER } from './catalog.js';
import { isPubkey, isSmallOrderKey, duplicateRate, earlyTermsAt, graceInstants, tiersAt, base58Decode, ipKey, onSaleAt, proratedGems, ratioGems, gemsWithBonus, verifyWalletSignature, signInMessage, tierFor, gemMultiplier, checkPayment, checkBurn, priceAt, burnPriceAt, rawToWhole } from './lib.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8080);
// Bind address. Behind a reverse proxy use 127.0.0.1 (or a firewall) so nobody can reach Node directly and forge X-Forwarded-For.
const HOST = process.env.HOST || undefined;
const MINT = process.env.BITKING_MINT || '';
const TREASURY = process.env.BITKING_TREASURY || '';
// Treasuries used before BITKING_TREASURY was moved: "address@unixSecondsOfTheSwitch,...". Payments that landed there
// before the switch (or up to CHANGE_GRACE_SEC after, from tabs that read the old address) are still credited.
const PREVIOUS_TREASURIES = (process.env.BITKING_PREVIOUS_TREASURIES || '').split(',').map((e) => e.trim()).filter(Boolean).map((e) => {
  const [address, until, extra] = e.split('@');
  if (extra !== undefined || !isPubkey(address) || !/^\d{10}$/.test(until ?? '')) throw new Error(`BITKING_PREVIOUS_TREASURIES: expected address@unixSeconds[,address@unixSeconds...], got "${e}"`);
  return { address, until: Number(until) };
});
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
// RPC the browser uses to build transactions. Never put a keyed/private RPC URL here.
const CLIENT_RPC = process.env.CLIENT_RPC_URL || 'https://api.mainnet-beta.solana.com';
const DATA_DIR = process.env.BITKING_DATA_DIR || path.join(ROOT, 'data');
// The site's public origin (e.g. https://play.example.com). It goes into the sign-in message, so Phantom can warn when
// another site asks for a BitKing sign-in. Unset (local testing): taken from each request's Host header, which protects nothing.
const ORIGIN = process.env.BITKING_ORIGIN ? new URL(process.env.BITKING_ORIGIN).origin : '';
if (process.env.BITKING_ORIGIN && !/^https?:$/.test(new URL(ORIGIN).protocol)) throw new Error('BITKING_ORIGIN must be an http(s) origin');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BURN_ENABLED = isPubkey(MINT); // exclusive characters (burn) need only the mint
const TOKEN_ENABLED = BURN_ENABLED && isPubkey(TREASURY); // gem packs on sale (transfer to treasury)
// Gem-pack payments are still credited after sales stop, while an old treasury is listed (BITKING_PREVIOUS_TREASURIES)
const PACK_CLAIMS = TOKEN_ENABLED || (BURN_ENABLED && PREVIOUS_TREASURIES.length > 0);
// Behind reverse proxies set TRUST_PROXY to the number of proxies that append to X-Forwarded-For (usually 1).
// The client IP is then read that many entries from the RIGHT (the left part is whatever the client sent).
const TRUST_PROXY = Math.max(0, Math.floor(Number(process.env.TRUST_PROXY) || 0));
const SESSION_MS = 24 * 3600_000, NONCE_MS = 5 * 60_000;
const MAX_CLAIMS_IN_FLIGHT = 128; // distinct signatures being verified at once
const MAX_CLAIMS_PER_WALLET = 2;
const STATUS_BATCH_MS = 250; // unknown signatures cost at most ~4 getSignatureStatuses calls per second in total
const BALANCE_TTL_MS = Number(process.env.BITKING_BALANCE_TTL_MS ?? 30_000); // holder balance cache (tiers)

// Catalog sanity: `since` / `retired` are the unix seconds an item went on / off sale (a boolean would apply to every past claim).
for (const [id, it] of Object.entries({ ...TOKEN_ITEMS, ...BURN_ITEMS })) {
  // ids travel in the on-chain memo; claim recovery reads them back with [A-Za-z0-9_]+
  if (!/^[A-Za-z0-9_]+$/.test(id)) throw new Error(`catalog ${id}: item ids may use only letters, digits and _`);
  if (!Number.isSafeInteger(it.priceTokens) || it.priceTokens <= 0) throw new Error(`catalog ${id}: priceTokens must be a whole number of tokens > 0`);
  if (id in TOKEN_ITEMS && !(Number.isSafeInteger(it.gems) && it.gems > 0)) throw new Error(`catalog ${id}: gems must be a whole number > 0`);
  for (const k of ['since', 'retired']) if (k in it && !Number.isFinite(it[k])) throw new Error(`catalog ${id}: ${k} must be a unix time in seconds`);
  for (const pp of it.previousPrices || []) {
    if (!Number.isFinite(pp.until) || !Number.isSafeInteger(pp.priceTokens) || pp.priceTokens <= 0) throw new Error(`catalog ${id}: previousPrices entries need a whole-token priceTokens and an until in unix seconds`);
  }
}
// gemsWithBonus credits whole percents: 0.125 would be paid as 13%, 0.005 as nothing
const wholePct = (b) => Number.isFinite(b) && b >= 0 && Math.abs(b * 100 - Math.round(b * 100)) < 1e-9;
for (const p of PREVIOUS_TIERS) if (!Number.isFinite(p.until) || !Array.isArray(p.tiers)) throw new Error('catalog PREVIOUS_TIERS: each entry needs tiers (a table) and an until in unix seconds');
for (const tiers of [TIERS, ...PREVIOUS_TIERS.map((p) => p.tiers)]) {
  if (tiers[0]?.min !== 0 || tiers.some((t, i) => i > 0 && !(t.min > tiers[i - 1].min))) throw new Error('catalog: TIERS must be sorted by ascending min, starting at 0 (PREVIOUS_TIERS tables too)');
  if (tiers.some((t) => !wholePct(t.bonus) || !(Number.isSafeInteger(t.daily) && t.daily >= 0))) throw new Error('catalog: each TIERS entry needs a bonus (a whole percent >= 0, e.g. 0.15) and daily (whole number >= 0)');
}
for (const t of [EARLY_BUYER, ...(EARLY_BUYER.previousTerms || [])]) {
  // at most 99%: a burn must destroy at least one token
  if (!Number.isInteger(t.burnDiscountPct) || t.burnDiscountPct < 0 || t.burnDiscountPct > 99 || !wholePct(t.bonus)) throw new Error('catalog EARLY_BUYER: burnDiscountPct must be a whole percent 0-99 and bonus a whole percent >= 0, e.g. 0.5 (previousTerms entries too)');
}
for (const t of EARLY_BUYER.previousTerms || []) if (!Number.isFinite(t.until)) throw new Error('catalog EARLY_BUYER.previousTerms: each entry needs an until in unix seconds');
if (!Number.isSafeInteger(EARLY_BUYER.welcomeGems) || EARLY_BUYER.welcomeGems < 0 || !Array.isArray(EARLY_BUYER.entitlements) || EARLY_BUYER.entitlements.some((e) => typeof e !== 'string')) {
  throw new Error('catalog EARLY_BUYER: welcomeGems must be a whole number >= 0 (0 ends the welcome gift) and entitlements a list of ids ([] for none)');
}
if (!TOKEN_ITEMS.gems_medium) throw new Error('catalog: keep gems_medium (Chest of Gems): it sets the burn refund rate (retire it instead of deleting it)');
// A transaction signed just before an item was retired or repriced can land a little later: claims allow this much.
const CHANGE_GRACE_SEC = 600;
const PULL_KEEP_MS = 365 * 24 * 3600_000; // gold-pull records (see /api/withdraw-gold)

// Early buyers: server/early-buyers.json (BITKING_EARLY_BUYERS_FILE: tests). An entry is a wallet address, or for a wallet
// taken off the list, { "wallet": "...", "until": <unix seconds of the removal> }: its burns and gem-pack payments that
// landed before then (or within the grace, signed just before) keep the early-buyer terms.
const earlyBuyers = new Set(), formerEarlyBuyers = new Map();
for (const e of JSON.parse(fs.readFileSync(process.env.BITKING_EARLY_BUYERS_FILE || path.join(ROOT, 'server/early-buyers.json'), 'utf8'))) {
  if (typeof e === 'string' && isPubkey(e)) earlyBuyers.add(e);
  else if (isPubkey(e?.wallet) && Number.isInteger(e.until) && e.until >= 1e9 && e.until < 1e10) formerEarlyBuyers.set(e.wallet, Math.max(e.until, formerEarlyBuyers.get(e.wallet) ?? 0));
  else throw new Error(`early-buyers.json: expected a wallet address or { "wallet": address, "until": unixSeconds }, got ${JSON.stringify(e)}`);
}
/** Early buyer at unix time `t`? (a removed wallet: until its removal, which may also be scheduled in the future) */
const earlyAt = (wallet, t) => earlyBuyers.has(wallet) || t < (formerEarlyBuyers.get(wallet) ?? -Infinity);

// ---------- persistence ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : { players: {}, usedSignatures: {} };
db.burns ??= { totalRaw: '0', decimals: null, count: 0, recent: [] };
// Older databases had no unlock counter: count the burns that really unlocked a character (refunds are not unlocks).
db.burns.unlocks ??= Object.values(db.players).reduce((n, p) => n + (p.purchases || []).filter((x) => x.kind === 'burn' && x.unlocked).length, 0);
// Revision of the stored state: every write raises it and every profile carries it, so a client can tell an older reply
// (e.g. one built before a credit that finished later) from a newer one. Starting at the clock keeps it rising after a
// restore from an older backup.
db.rev = Math.max(Number(db.rev) || 0, Date.now());
function save() {
  db.rev += 1;
  const tmp = DB_FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    // This change is in memory but not on disk. Stop before anyone is told it is done: no reply is sent, so the client
    // keeps its claim or gold pull pending and retries; a restart (by a supervisor) reloads the last saved db.json.
    console.error(`Cannot write ${DB_FILE}, stopping so no unsaved credit is ever reported: ${e.message}`);
    process.exit(1);
  }
}
const newPlayer = () => ({ gems: 0, gold: 0, entitlements: [], earlyClaimed: false, lastDaily: 0, purchases: [] });
/** Player row for a write (creates it). */
function player(wallet) {
  db.players[wallet] ??= newPlayer();
  return db.players[wallet];
}
/** Player row for a read: never creates one, so logins and profile reads do not grow the database. */
const peekPlayer = (wallet) => db.players[wallet] ?? newPlayer();

// ---------- sessions and sign-in nonces: stateless (HMAC), so there is no table anyone can fill ----------
// The secret lives in the data folder (or BITKING_SECRET). Sessions survive restarts; deleting it signs everyone out.
const SECRET_FILE = path.join(DATA_DIR, 'secret');
const SECRET = process.env.BITKING_SECRET || (() => {
  let s = fs.existsSync(SECRET_FILE) ? fs.readFileSync(SECRET_FILE, 'utf8').trim() : '';
  if (!s) { // missing, or left empty by an interrupted first start: no session can exist yet, so make a new one
    s = crypto.randomBytes(32).toString('hex');
    const tmp = SECRET_FILE + '.tmp';
    fs.writeFileSync(tmp, s, { mode: 0o600 });
    fs.renameSync(tmp, SECRET_FILE);
  }
  return s;
})();
// A short or empty key would let anyone forge sessions: refuse to start.
if (Buffer.byteLength(SECRET) < 32) throw new Error('Session secret too short: set BITKING_SECRET to 32+ random characters, or delete data/secret');
const mac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const sameMac = (a, b) => {
  if (typeof a !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b); // compare BYTE lengths: a non-ASCII tag must not throw
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const B58_KEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function issueSession(wallet) {
  const exp = Date.now() + SESSION_MS;
  return `${wallet}.${exp}.${mac(`session|${wallet}|${exp}`)}`;
}
function sessionWallet(req) {
  const [wallet, exp, tag, extra] = String(req.headers.authorization || '').replace(/^Bearer /, '').split('.');
  if (extra !== undefined || !B58_KEY.test(wallet || '') || !/^\d{13}$/.test(exp || '') || Number(exp) < Date.now()) return null;
  return sameMac(tag, mac(`session|${wallet}|${exp}`)) ? wallet : null;
}
// A nonce carries its own issue time and MAC. Only nonces that were USED are remembered (to make them single-use),
// and only until they expire; that set grows only through valid, rate-limited sign-ins.
// Nonces are signed with a key that lives only in memory, so the used-nonce set never has to outlive it:
// a restart (or a full set) changes the key, which voids every nonce issued before. Players just sign in again.
// When the used set fills up, the key rotates; the previous generation is still accepted until its nonces expire,
// so a rotation only voids nonces older than one fill period.
let nonceGen = { key: crypto.randomBytes(32), used: new Map() }; // used: nonce -> expiry
let prevGen = null; // { key, used, until }
const nonceMac = (key, s) => crypto.createHmac('sha256', key).update(s).digest('hex');
const MAX_USED_NONCES = Number(process.env.BITKING_MAX_USED_NONCES || 500_000); // env: tests only
function issueNonce(wallet) {
  const issued = Date.now(), rand = crypto.randomBytes(12).toString('hex');
  return `${issued}${rand}${nonceMac(nonceGen.key, `nonce|${wallet}|${issued}|${rand}`)}`; // alphanumeric, as SIWS requires
}
/** { issued, gen } for a valid, unexpired nonce of this wallet (used or not), else null. */
function checkNonce(wallet, nonce) {
  const m = /^(\d{13})([0-9a-f]{24})([0-9a-f]{64})$/.exec(nonce);
  if (!m) return null;
  const [, issued, rand, tag] = m;
  if (Date.now() - Number(issued) > NONCE_MS || Number(issued) > Date.now() + 60_000) return null;
  const msg = `nonce|${wallet}|${issued}|${rand}`;
  if (prevGen && Date.now() > prevGen.until) prevGen = null;
  for (const gen of [nonceGen, prevGen]) if (gen && sameMac(tag, nonceMac(gen.key, msg))) return { issued: Number(issued), gen };
  return null;
}
function useNonce(nonce, n) {
  n.gen.used.set(nonce, n.issued + NONCE_MS); // single use, consumed only by a valid signature
  if (n.gen === nonceGen && nonceGen.used.size >= MAX_USED_NONCES) {
    prevGen = { ...nonceGen, until: Date.now() + NONCE_MS };
    nonceGen = { key: crypto.randomBytes(32), used: new Map() };
  }
}

// ---------- rate limits (fixed window, in memory) ----------
const buckets = new Map(); // key -> { n, reset }
function allow(key, max, windowMs = 60_000) {
  const now = Date.now();
  let e = buckets.get(key);
  if (!e || e.reset < now) {
    if (buckets.size >= 300_000) trimOldest(buckets, 100_000);
    e = { n: 0, reset: now + windowMs }; buckets.set(key, e);
  }
  return ++e.n <= max;
}
function trimOldest(map, n) { for (const k of map.keys()) { if (n-- <= 0) break; map.delete(k); } }
function clientKey(req) {
  let ip = req.socket.remoteAddress || '?';
  if (TRUST_PROXY) {
    const hops = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (hops.length >= TRUST_PROXY) ip = hops[hops.length - TRUST_PROXY];
  }
  return ipKey(ip);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  for (const gen of [nonceGen, prevGen]) if (gen) for (const [k, exp] of gen.used) if (exp < now) gen.used.delete(k);
  for (const [k, v] of balances) if (now - v.at > BALANCE_TTL_MS) balances.delete(k);
}, 60_000).unref();

// ---------- chain ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10_000) });
  if (r.status === 429) throw new Error(`rpc ${method}: rate limited`);
  const j = await r.json();
  if (j.error) throw new Error(`rpc ${method}: ${j.error.message}`);
  return j.result;
}
/** getTransaction (jsonParsed). Asks for v1 transactions; falls back to v0 for RPCs that do not know v1 yet. */
async function getTx(sig, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const opts = { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 1 };
    let tx = null;
    try { tx = await rpc('getTransaction', [sig, opts]); }
    catch (e) {
      if (!/version/i.test(e.message)) throw e;
      tx = await rpc('getTransaction', [sig, { ...opts, maxSupportedTransactionVersion: 0 }]);
    }
    if (tx) return tx;
    if (i < tries - 1) await sleep(1500);
  }
  return null;
}
// getSignatureStatuses for many claims at once: signatures queue for STATUS_BATCH_MS and go out in one call.
const statusQueue = new Map(); // sig -> [[resolve, reject], ...]
let statusTimer = null;
function sigStatus(sig) {
  return new Promise((resolve, reject) => {
    if (!statusQueue.has(sig)) statusQueue.set(sig, []);
    statusQueue.get(sig).push([resolve, reject]);
    if (statusQueue.size >= 256) flushStatuses();
    else statusTimer ??= setTimeout(flushStatuses, STATUS_BATCH_MS);
  });
}
async function flushStatuses() {
  clearTimeout(statusTimer); statusTimer = null;
  const batch = [...statusQueue]; statusQueue.clear();
  if (!batch.length) return;
  try {
    const r = await rpc('getSignatureStatuses', [batch.map(([s]) => s), { searchTransactionHistory: true }]);
    batch.forEach(([, waiters], i) => waiters.forEach(([res]) => res(r?.value?.[i] ?? null)));
  } catch (e) {
    // Signatures are checked before they are queued, but if the RPC still rejects a parameter, one bad entry
    // must not fail everyone's claim: ask for each signature on its own.
    if (batch.length > 1 && /param/i.test(e.message)) {
      await Promise.all(batch.map(async ([s, waiters]) => {
        try {
          const r = await rpc('getSignatureStatuses', [[s], { searchTransactionHistory: true }]);
          waiters.forEach(([res]) => res(r?.value?.[0] ?? null));
        } catch (e1) { waiters.forEach(([, rej]) => rej(e1)); }
      }));
    } else batch.forEach(([, waiters]) => waiters.forEach(([, rej]) => rej(e)));
  }
}
/**
 * Fetch a claimed transaction once per signature: overlapping requests for the same signature share one lookup.
 * A signature the RPC has never seen costs a share of one batched status call and returns null at once.
 */
const lookups = new Map(); // sig -> Promise<tx | null>
function lookupTx(sig) {
  let p = lookups.get(sig);
  if (!p) {
    p = (async () => ((await sigStatus(sig)) ? getTx(sig) : null))().finally(() => lookups.delete(sig));
    lookups.set(sig, p);
  }
  return p;
}
// Caches the in-flight lookup, so concurrent requests share one RPC call (a failure is cached as null for the same 60 s).
let supplyCache = { at: 0, promise: null };
function mintSupply() {
  if (supplyCache.promise && Date.now() - supplyCache.at < 60_000) return supplyCache.promise;
  const promise = rpc('getTokenSupply', [MINT, { commitment: 'confirmed' }])
    .then((r) => ({ tokens: rawToWhole(r.value.amount, r.value.decimals), decimals: r.value.decimals }))
    .catch(() => null); // also a malformed answer (no `value`)
  supplyCache = { at: Date.now(), promise };
  return promise;
}
// Holder balance (for tiers), cached per wallet so profile reads cannot drain the RPC quota.
const balances = new Map(); // wallet -> { at, promise }
/** `minSlot`: read fresh, from RPC state at least as new as that slot (e.g. one that already includes a payment). */
function tokenBalanceWhole(wallet, minSlot) {
  if (!BURN_ENABLED) return Promise.resolve(0); // needs only the mint
  const hit = balances.get(wallet);
  if (hit && Date.now() - hit.at < BALANCE_TTL_MS && minSlot === undefined) return hit.promise;
  const opts = { encoding: 'jsonParsed', commitment: 'confirmed', ...(Number.isSafeInteger(minSlot) && { minContextSlot: minSlot }) };
  const promise = rpc('getTokenAccountsByOwner', [wallet, { mint: MINT }, opts]).then((res) => {
    let total = 0;
    for (const a of res.value) total += Number(a.account.data.parsed.info.tokenAmount.uiAmount || 0);
    return total;
  });
  promise.catch(() => balances.delete(wallet)); // do not cache failures
  if (balances.size >= 100_000) trimOldest(balances, 20_000);
  balances.set(wallet, { at: Date.now(), promise });
  return promise;
}
const ownsEntitlement = (wallet, ent) => peekPlayer(wallet).entitlements.includes(ent) || (earlyAt(wallet, nowSec()) && EARLY_BUYER.entitlements.includes(ent));
const nowSec = () => Date.now() / 1000;
async function profileFor(wallet, minSlot) {
  let balance = 0, balanceError = null;
  try { balance = await tokenBalanceWhole(wallet, minSlot); } catch (e) { balanceError = 'balance_unavailable'; }
  const p = peekPlayer(wallet); // read after the wait, together with rev: the stored state as of this moment
  const tier = tierFor(balance, tiersAt(nowSec())); // the table in effect now (a scheduled change counts from its time)
  const early = earlyAt(wallet, nowSec()); // the same rule burns and payments are judged by
  const entitlements = new Set(p.entitlements);
  if (early) EARLY_BUYER.entitlements.forEach((e) => entitlements.add(e));
  return {
    rev: db.rev, wallet, gems: p.gems, gold: p.gold, balance, balanceError, tier: tier.name, early,
    gemMultiplier: gemMultiplier(tier, early, earlyTermsAt(nowSec()).bonus),
    canClaimEarly: early && !p.earlyClaimed && EARLY_BUYER.welcomeGems > 0, // 0: the gift ended (the claim is kept for a later one)
    canClaimDaily: tier.daily > 0 && Date.now() - p.lastDaily >= 20 * 3600 * 1000,
    dailyGems: tier.daily,
    entitlements: [...entitlements],
    // the price that applies right now, exactly as a burn landing now is judged
    burnPrices: Object.fromEntries(Object.entries(BURN_ITEMS).filter(([, it]) => onSaleAt(it, nowSec())).map(([id, it]) => [id, burnPriceAt(it, nowSec(), early)])),
  };
}

// ---------- http ----------
function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 10_000) throw new Error('too_large'); }
  let v = {};
  try { v = s ? JSON.parse(s) : {}; } catch { /* treated as an empty body: the route answers 400 */ }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
const str = (v) => (typeof v === 'string' ? v : '');
/** Domain and URI for the sign-in message: BITKING_ORIGIN, else (local testing) the request's own Host. */
function site(req) {
  if (ORIGIN) return { domain: new URL(ORIGIN).host, uri: ORIGIN };
  const host = /^[A-Za-z0-9.:[\]-]{1,255}$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
  return { domain: host, uri: `http://${host}` };
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const PUBLIC_DIR = path.join(ROOT, 'public');
function serveStatic(pathname, res) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'not_found' });
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

const walletClaims = new Map(); // wallet -> claims in flight
/** A transaction signature: base58 of exactly 64 bytes (the RPC rejects anything else, for the whole batch). */
function isSignature(sig) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(sig)) return false;
  try { return base58Decode(sig).length === 64; } catch { return false; }
}

/**
 * Shared front half of /api/burn and /api/purchase. Statuses the client relies on:
 *   200 settled (also when this wallet already claimed this signature: safe to repeat)
 *   409 signature used by ANOTHER wallet (final)
 *   401 / 404 / 429 / 503 (retry: true) -> keep the claim pending and try again later
 *   400 / 402 final rejection
 */
async function claimSignature(req, body, items, settle) {
  const w = sessionWallet(req);
  if (!w) return [401, { error: 'login_required', retry: true }];
  const itemId = str(body.itemId), sig = str(body.signature);
  const item = Object.hasOwn(items, itemId) ? items[itemId] : null;
  if (!item) return [400, { error: 'unknown_item' }];
  if (!isSignature(sig)) return [400, { error: 'bad_signature' }];
  if (!allow('claim:' + w, 30) || !allow('claimip:' + clientKey(req), 60)) return [429, { error: 'too_many_requests', retry: true }];
  const settled = () => {
    const by = db.usedSignatures[sig];
    if (!by) return null;
    if (by !== w) return [409, { error: 'signature_already_used' }];
    const rec = peekPlayer(w).purchases.find((x) => x.sig === sig) || {};
    return (async () => [200, { alreadyClaimed: true, unlocked: rec.unlocked, duplicate: rec.duplicate, credited: rec.credited ?? rec.gems, underburned: rec.underburned, underpaid: rec.underpaid, notOnSale: rec.notOnSale,
      burnedTokens: rec.burnedRaw ? rawToWhole(rec.burnedRaw, rec.decimals) : undefined, profile: await profileFor(w) }])();
  };
  const early = settled(); if (early) return early;
  if ((walletClaims.get(w) || 0) >= MAX_CLAIMS_PER_WALLET) return [429, { error: 'claim_in_progress', retry: true }];
  if (!lookups.has(sig) && lookups.size >= MAX_CLAIMS_IN_FLIGHT) return [503, { error: 'busy', retry: true }];
  walletClaims.set(w, (walletClaims.get(w) || 0) + 1);
  try {
    let tx;
    try { tx = await lookupTx(sig); } catch (e) { console.error('lookup', e.message); return [503, { error: 'rpc_unavailable', retry: true }]; }
    const again = settled(); if (again) return again; // settled by an overlapping request while we waited
    if (!tx) return [404, { error: 'tx_not_found', retry: true }]; // not visible yet, or never landed
    if (!tx.blockTime) return [503, { error: 'tx_not_final', retry: true }]; // the RPC has no block time yet
    return await settle(w, item, itemId, sig, tx, settled);
  } finally {
    const n = (walletClaims.get(w) || 1) - 1;
    if (n) walletClaims.set(w, n); else walletClaims.delete(w);
  }
}
function recordBurn(w, item, sig, burnedRaw, decimals, unlocked) {
  const s = db.burns;
  s.totalRaw = (BigInt(s.totalRaw) + BigInt(burnedRaw)).toString();
  s.decimals = decimals; s.count += 1;
  if (unlocked) s.unlocks += 1;
  s.recent.unshift({ item: item.name, tokens: rawToWhole(burnedRaw, decimals), wallet: `${w.slice(0, 4)}…${w.slice(-4)}`, sig, at: Date.now() });
  s.recent.length = Math.min(s.recent.length, 20);
}
/** Routes that need a session and may reach the RPC: per-wallet and per-client limits. */
function authed(req, max = 60) {
  const w = sessionWallet(req);
  if (!w) return { err: [401, { error: 'login_required' }] };
  if (!allow('w:' + w, max) || !allow('wip:' + clientKey(req), max * 2)) return { err: [429, { error: 'too_many_requests' }] };
  return { w };
}

const routes = {
  'GET /api/config': async () => [200, {
    tokenEnabled: TOKEN_ENABLED, packClaims: PACK_CLAIMS, burnEnabled: BURN_ENABLED, mint: MINT, treasury: TREASURY, clientRpc: CLIENT_RPC,
    // only items on sale now (claims for retired items are still credited)
    tokenItems: Object.fromEntries(Object.entries(TOKEN_ITEMS).filter(([, it]) => onSaleAt(it, nowSec())).map(([id, it]) => [id, { name: it.name, gems: it.gems, priceTokens: priceAt(it, nowSec()) }])),
    // the tier table and early-buyer terms in effect now, as profiles and payments landing now are judged
    gemItems: GEM_ITEMS, tiers: tiersAt(nowSec()), earlyBuyer: { ...EARLY_BUYER, ...earlyTermsAt(nowSec()) },
    burnItems: Object.fromEntries(Object.entries(BURN_ITEMS).filter(([, it]) => onSaleAt(it, nowSec())).map(([id, it]) => [id, { name: it.name, card: it.card, priceTokens: burnPriceAt(it, nowSec(), false) }])),
  }],

  // Public burn tracker: tokens destroyed through the store, plus the live on-chain supply.
  'GET /api/burns': async () => {
    const s = db.burns;
    return [200, {
      count: s.count, unlocks: s.unlocks,
      totalBurned: s.decimals === null ? 0 : rawToWhole(s.totalRaw, s.decimals),
      recent: s.recent.slice(0, 10),
      supply: BURN_ENABLED ? await mintSupply() : null,
    }];
  },

  // Unlock an exclusive character by proving a burn transaction signed by the logged-in wallet.
  'POST /api/burn': async (req, body) => {
    if (!BURN_ENABLED) return [503, { error: 'burn_store_not_configured' }];
    return claimSignature(req, body, BURN_ITEMS, async (w, item, itemId, sig, tx) => {
      // Priced at the time of the burn (blockTime), so a later price change never strands a pending claim;
      // the lowest price of the CHANGE_GRACE_SEC before it, for a burn signed just before a price rise.
      const price = burnPriceAt(item, tx.blockTime, (t) => earlyAt(w, t), CHANGE_GRACE_SEC); // early-buyer status and discount as of the burn
      const check = checkBurn(tx, { wallet: w, mint: MINT, priceTokens: price, maxAgeSec: CLAIM_WINDOW_SEC });
      const rate = duplicateRate(nowSec()); // what the Chest sells for now
      const refund = (raw) => ratioGems(raw, check.decimals, rate.gems, rate.tokens);
      // Below the price: refunded as gems, unless it is dust worth less than one gem.
      if (!check.ok && !(check.reason === 'underburned' && refund(check.burned) >= 1)) return [402, { error: check.reason }];
      const p = player(w);
      const ent = 'card_' + item.card;
      const onSale = onSaleAt(item, tx.blockTime, CHANGE_GRACE_SEC); // false: burned when the character was not sold
      let result;
      if (check.ok && onSale && !ownsEntitlement(w, ent)) {
        p.entitlements.push(ent);
        result = { unlocked: item.card };
      } else {
        // Already owned, short of the price, or no longer sold: the tokens are gone either way, so pay them back as gems.
        const gems = refund(check.burned);
        p.gems += gems;
        result = !check.ok ? { underburned: true, credited: gems, price } : !onSale ? { notOnSale: true, credited: gems } : { duplicate: true, credited: gems };
      }
      if (result.credited === 0) return [402, { error: 'not_on_sale' }]; // dust burned for an item not on sale
      p.purchases.push({ sig, itemId, kind: 'burn', burnedRaw: check.burned, decimals: check.decimals, at: Date.now(), ...result });
      recordBurn(w, item, sig, check.burned, check.decimals, !!result.unlocked);
      db.usedSignatures[sig] = w;
      save();
      // the balance after the burn (its tier); an RPC node still behind the burn's slot cannot read it yet: then the latest
      // balance it has, rather than a profile with no balance at all
      let prof = await profileFor(w, tx.slot ?? 0);
      if (prof.balanceError) prof = await profileFor(w);
      return [200, { ...result, burnedTokens: rawToWhole(check.burned, check.decimals), profile: prof }];
    });
  },

  'POST /api/nonce': async (req, body) => {
    if (!allow('nonce:' + clientKey(req), 30)) return [429, { error: 'too_many_requests' }];
    const wallet = str(body.wallet);
    if (!B58_KEY.test(wallet) || !isPubkey(wallet) || isSmallOrderKey(base58Decode(wallet))) return [400, { error: 'bad_wallet' }];
    const nonce = issueNonce(wallet);
    return [200, { nonce, message: signInMessage({ ...site(req), wallet, nonce, issuedAt: new Date(Number(nonce.slice(0, 13))).toISOString() }) }];
  },

  'POST /api/login': async (req, body) => {
    if (!allow('login:' + clientKey(req), 30)) return [429, { error: 'too_many_requests' }];
    const wallet = str(body.wallet), nonce = str(body.nonce), signature = str(body.signature);
    if (!B58_KEY.test(wallet)) return [400, { error: 'bad_wallet' }];
    const n = checkNonce(wallet, nonce);
    if (!n || n.gen.used.has(nonce)) return [400, { error: 'nonce_expired' }];
    if (!verifyWalletSignature(wallet, signInMessage({ ...site(req), wallet, nonce, issuedAt: new Date(n.issued).toISOString() }), signature)) return [401, { error: 'bad_signature' }];
    useNonce(nonce, n);
    return [200, { token: issueSession(wallet), profile: await profileFor(wallet) }];
  },

  'GET /api/profile': async (req) => {
    const { w, err } = authed(req); if (err) return err;
    // ?fresh: the balance read now, not the cached one (the client's check of the tier bonus right before a payment)
    const fresh = new URL(req.url, 'http://x').searchParams.has('fresh');
    return [200, await profileFor(w, fresh ? 0 : undefined)];
  },

  'POST /api/purchase': async (req, body) => {
    if (!PACK_CLAIMS) return [503, { error: 'token_store_not_configured' }];
    return claimSignature(req, body, TOKEN_ITEMS, async (w, item, itemId, sig, tx, settled) => {
      // Priced at the time of the payment (blockTime) with the same grace as burns: a later price change never strands a pending claim.
      const price = priceAt(item, tx.blockTime, CHANGE_GRACE_SEC), onSale = onSaleAt(item, tx.blockTime, CHANGE_GRACE_SEC);
      // The current treasury, plus old ones for payments that landed before their switch (+ grace). Each is checked
      // on its own and the best result is used, so one transaction paying two of them is never counted twice.
      const treasuries = [...(TOKEN_ENABLED ? [TREASURY] : []), ...PREVIOUS_TREASURIES.filter((t) => tx.blockTime < t.until + CHANGE_GRACE_SEC).map((t) => t.address)];
      if (!treasuries.length) return [402, { error: 'underpaid' }]; // packs not on sale, and no listed treasury took payments then
      const checks = treasuries.map((treasury) => checkPayment(tx, { wallet: w, mint: MINT, treasury, priceTokens: price, memo: 'BitKing pack:', maxAgeSec: CLAIM_WINDOW_SEC }));
      const check = checks.find((c) => c.ok) ?? checks.reduce((a, c) => (BigInt(c.paid ?? '0') > BigInt(a.paid ?? '0') ? c : a));
      const credit = async (result) => {
        const p = player(w);
        p.gems += result.credited;
        p.purchases.push({ sig, itemId, kind: 'purchase', gems: result.credited, at: Date.now(), ...result });
        db.usedSignatures[sig] = w;
        save();
        return [200, { ...result, profile: await profileFor(w) }];
      };
      if (check.ok && onSale) {
        const prof = await profileFor(w, tx.slot ?? 0); // a fresh balance that already includes this payment
        const again = settled(); if (again) return again; // settled by an overlapping request while the balance was read
        if (prof.balanceError) return [503, { error: 'rpc_unavailable', retry: true }]; // the tier bonus needs the balance
        // Tier as of the payment: the wallet's balance with this payment added back (all its token accounts),
        // and never below what the paying account held just before it.
        const before = Math.max(prof.balance + rawToWhole(check.paid, check.decimals), rawToWhole(check.preBalance, check.decimals));
        // The early-buyer bonus of the moment it was signed under (within the grace), judged together with that moment's
        // price: the best real offer this payment covers, never one moment's price with another's bonus.
        // The tier table of that moment too (PREVIOUS_TIERS).
        // The floor (only used when no single moment's price was covered) is the lowest tier bonus in the window.
        const unit = 10n ** BigInt(check.decimals), tierAt = (t) => tierFor(before, tiersAt(t));
        const instants = graceInstants(item, tx.blockTime, CHANGE_GRACE_SEC);
        const offers = instants.filter((t) => BigInt(check.paid) >= BigInt(priceAt(item, t)) * unit);
        const floor = Math.min(...instants.map((t) => gemMultiplier(tierAt(t), false)));
        const mult = Math.max(floor, ...offers.map((t) => gemMultiplier(tierAt(t), earlyAt(w, t), earlyTermsAt(t).bonus)));
        return credit({ credited: gemsWithBonus(item.gems, mult) });
      }
      // Below the price, or a pack no longer sold: the tokens reached the treasury anyway, so credit gems for what arrived.
      const gems = check.ok || check.reason === 'underpaid' ? proratedGems(item, check.paid, check.decimals, tx.blockTime, Object.values(TOKEN_ITEMS), CHANGE_GRACE_SEC) : 0;
      if (gems < 1) return [402, { error: check.ok ? 'not_on_sale' : check.reason }];
      return credit(check.ok ? { credited: gems, notOnSale: true } : { credited: gems, underpaid: true, price });
    });
  },

  'POST /api/spend': async (req, body) => {
    const { w, err } = authed(req); if (err) return err;
    const itemId = str(body.itemId);
    const item = Object.hasOwn(GEM_ITEMS, itemId) ? GEM_ITEMS[itemId] : null;
    if (!item) return [400, { error: 'unknown_item' }];
    // a tab running game code from before the contents check (no `grants`): it cannot show what it would buy, so it
    // must reload (its own 'price_changed' handling would only refetch the config and fail again)
    if (body.grants === undefined) return [409, { error: 'reload_required' }];
    // the offer the tab showed (price and contents) must still be the offer
    if (body.cost !== item.cost || JSON.stringify(body.grants ?? null) !== JSON.stringify(item.grants)) return [409, { error: 'price_changed', cost: item.cost }];
    const cur = peekPlayer(w);
    if (item.grants.entitlement && cur.entitlements.includes(item.grants.entitlement)) return [409, { error: 'already_owned' }];
    if (!(cur.gems >= item.cost)) return [402, { error: 'not_enough_gems' }]; // also never sells for a balance that is not a number
    const p = player(w);
    p.gems -= item.cost;
    if (item.grants.gold) p.gold += item.grants.gold;
    if (item.grants.entitlement) p.entitlements.push(item.grants.entitlement);
    save();
    return [200, { profile: await profileFor(w) }];
  },

  'POST /api/claim': async (req, body) => {
    const { w, err } = authed(req); if (err) return err;
    if (body.kind !== 'early' && body.kind !== 'daily') return [400, { error: 'unknown_claim' }];
    const prof = await profileFor(w); // reads the on-chain balance (await): eligibility is re-checked after it
    if (body.kind === 'early') {
      if (!prof.canClaimEarly || peekPlayer(w).earlyClaimed) return [409, { error: 'not_eligible' }];
      const p = player(w); p.earlyClaimed = true; p.gems += EARLY_BUYER.welcomeGems;
    } else {
      if (prof.balanceError) return [503, { error: 'balance_unavailable' }];
      if (!prof.canClaimDaily || Date.now() - peekPlayer(w).lastDaily < 20 * 3600 * 1000) return [409, { error: 'not_eligible' }];
      const p = player(w); p.lastDaily = Date.now(); p.gems += prof.dailyGems;
    }
    save();
    return [200, { profile: await profileFor(w) }];
  },

  // Gold earned in battle is moved into the client's local wallet; server gold is withdrawn here.
  // Moves the server gold (from gem purchases) into the device save. `id` (chosen by the client, reused until it has
  // applied the reply) makes it safe to repeat: a pull whose reply was lost returns the same gold again.
  'POST /api/withdraw-gold': async (req, body) => {
    const { w, err } = authed(req); if (err) return err;
    const id = /^[0-9a-f]{32}$/.test(str(body.id)) ? body.id : '';
    const prof = await profileFor(w);
    const done = id && peekPlayer(w).pulls?.find((x) => x.id === id);
    if (done) return [200, { gold: done.gold, profile: prof }];
    const gold = peekPlayer(w).gold;
    if (!(gold > 0)) return [200, { gold: 0, profile: prof }]; // no write (and no new row) when there is nothing to move
    // Other requests may have written while this one waited for the balance: then prof is older than db.rev and is read
    // again after the write below (a profile's rev must describe exactly the state it shows).
    const fresh = db.rev === prof.rev;
    const p = player(w);
    p.gold = 0;
    // every pull that moved gold is kept for a year (each one cost a gem purchase, so this is bounded by spending):
    // a device whose reply was lost can come back much later, after many pulls from other devices
    if (id) p.pulls = [{ id, gold, at: Date.now() }, ...(p.pulls || []).filter((x) => !(Date.now() - x.at > PULL_KEEP_MS))];
    save();
    return [200, { gold, profile: fresh ? { ...prof, gold: 0, rev: db.rev } : await profileFor(w) }];
  },
};

process.on('unhandledRejection', (e) => console.error('unhandled', e));

http.createServer(async (req, res) => {
  let key = '?';
  try {
    let pathname;
    try { pathname = new URL(req.url, 'http://x').pathname; } catch { return send(res, 400, { error: 'bad_url' }); }
    key = `${req.method} ${pathname}`;
    const route = Object.hasOwn(routes, key) ? routes[key] : null;
    if (!route) return req.method === 'GET' ? serveStatic(pathname, res) : send(res, 404, { error: 'not_found' });
    // one cheap per-client ceiling on all API calls, checked before the body is read or parsed
    if (!allow('api:' + clientKey(req), 600)) return send(res, 429, { error: 'too_many_requests', retry: true });
    const body = req.method === 'POST' ? await readJson(req) : {};
    const [code, out] = await route(req, body);
    send(res, code, out);
  } catch (e) {
    if (e.message === 'too_large') return send(res, 413, { error: 'too_large' });
    console.error(key, e.message);
    if (!res.headersSent) send(res, 500, { error: 'server_error' });
  }
}).listen(PORT, HOST, () => {
  if (TRUST_PROXY && !/^(127\.|::1$|localhost$)/.test(HOST || '')) console.warn('TRUST_PROXY is set: make sure only your proxy can reach this port (HOST=127.0.0.1 or a firewall), or X-Forwarded-For can be forged.');
  if (!ORIGIN) console.warn('BITKING_ORIGIN is not set: set it to the site\'s public origin (e.g. https://play.example.com) so wallets can flag look-alike sites asking for a BitKing sign-in.');
  console.log(`BitKing on http://localhost:${PORT}  burn store: ${BURN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT)'}  gem packs: ${TOKEN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT and BITKING_TREASURY)'}`);
});
