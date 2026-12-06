import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TOKEN_ITEMS, GEM_ITEMS, BURN_ITEMS, BURN_CLAIM_WINDOW_SEC, DUPLICATE_GEMS_PER_TOKEN, TIERS, EARLY_BUYER } from './catalog.js';
import { isPubkey, verifyWalletSignature, signInMessage, tierFor, gemMultiplier, checkPayment, checkBurn, burnPriceFor, burnPriceAt, rawToWhole } from './lib.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8080);
const MINT = process.env.BITKING_MINT || '';
const TREASURY = process.env.BITKING_TREASURY || '';
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
// RPC the browser uses to build transactions. Never put a keyed/private RPC URL here.
const CLIENT_RPC = process.env.CLIENT_RPC_URL || 'https://api.mainnet-beta.solana.com';
const DATA_DIR = process.env.BITKING_DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BURN_ENABLED = isPubkey(MINT); // exclusive characters (burn) need only the mint
const TOKEN_ENABLED = BURN_ENABLED && isPubkey(TREASURY); // gem packs (transfer to treasury)
// Behind a reverse proxy (nginx, Cloudflare...) set TRUST_PROXY=1 so rate limits use the client IP from X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const MAX_CLAIMS_IN_FLIGHT = 64; // distinct signatures being verified at once (protects the RPC quota)
const MAX_CLAIMS_PER_WALLET = 2;

const earlyBuyers = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'server/early-buyers.json'), 'utf8')));

// ---------- persistence ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : { players: {}, usedSignatures: {} };
db.burns ??= { totalRaw: '0', decimals: null, count: 0, recent: [] };
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}
const newPlayer = () => ({ gems: 0, gold: 0, entitlements: [], earlyClaimed: false, lastDaily: 0, purchases: [] });
/** Player row for a write (creates it). */
function player(wallet) {
  db.players[wallet] ??= newPlayer();
  return db.players[wallet];
}
/** Player row for a read: never creates one, so logins and profile reads do not grow the database. */
const peekPlayer = (wallet) => db.players[wallet] ?? newPlayer();

// ---------- sessions ----------
// Nonces are keyed by the nonce itself (not by wallet), so nobody can overwrite or burn another wallet's sign-in.
const nonces = new Map(); // nonce -> { wallet, issuedAt, exp }
const sessions = new Map(); // token -> { wallet, exp }
const MAX_NONCES = 50_000, MAX_SESSIONS = 200_000;
function sessionWallet(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const s = sessions.get(tok);
  if (!s || s.exp < Date.now()) return null;
  return s.wallet;
}
function pruneExpired(map) { const now = Date.now(); for (const [k, v] of map) if (v.exp < now) map.delete(k); }

// ---------- rate limits (fixed window, in memory) ----------
const buckets = new Map(); // key -> { n, reset }
function allow(key, max, windowMs = 60_000) {
  const now = Date.now();
  let e = buckets.get(key);
  if (!e || e.reset < now) { e = { n: 0, reset: now + windowMs }; buckets.set(key, e); }
  return ++e.n <= max;
}
const clientIp = (req) => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
setInterval(() => {
  pruneExpired(nonces); pruneExpired(sessions);
  const now = Date.now(); for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
}, 60_000).unref();

// ---------- chain ----------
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
/**
 * Fetch a claimed transaction once per signature: overlapping requests for the same signature share one lookup.
 * A signature the RPC has never seen costs one cheap getSignatureStatuses call and returns null at once.
 */
const lookups = new Map(); // sig -> Promise<tx | null>
function lookupTx(sig) {
  let p = lookups.get(sig);
  if (!p) {
    p = (async () => {
      const st = (await rpc('getSignatureStatuses', [[sig], { searchTransactionHistory: true }]))?.value?.[0];
      return st ? getTx(sig) : null;
    })().finally(() => lookups.delete(sig));
    lookups.set(sig, p);
  }
  return p;
}
let supplyCache = { at: 0, value: null };
async function mintSupply() {
  if (Date.now() - supplyCache.at < 60_000) return supplyCache.value;
  try {
    const r = await rpc('getTokenSupply', [MINT, { commitment: 'confirmed' }]);
    supplyCache = { at: Date.now(), value: { tokens: rawToWhole(r.value.amount, r.value.decimals), decimals: r.value.decimals } };
  } catch { supplyCache = { at: Date.now(), value: null }; }
  return supplyCache.value;
}
const ownsEntitlement = (wallet, ent) => peekPlayer(wallet).entitlements.includes(ent) || (earlyBuyers.has(wallet) && EARLY_BUYER.entitlements.includes(ent));
async function tokenBalanceWhole(wallet) {
  if (!BURN_ENABLED) return 0; // needs only the mint
  const res = await rpc('getTokenAccountsByOwner', [wallet, { mint: MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  let total = 0;
  for (const a of res.value) total += Number(a.account.data.parsed.info.tokenAmount.uiAmount || 0);
  return total;
}
async function profileFor(wallet) {
  const p = peekPlayer(wallet);
  let balance = 0, balanceError = null;
  try { balance = await tokenBalanceWhole(wallet); } catch (e) { balanceError = 'balance_unavailable'; }
  const tier = tierFor(balance);
  const early = earlyBuyers.has(wallet);
  const entitlements = new Set(p.entitlements);
  if (early) EARLY_BUYER.entitlements.forEach((e) => entitlements.add(e));
  return {
    wallet, gems: p.gems, gold: p.gold, balance, balanceError, tier: tier.name, early,
    gemMultiplier: gemMultiplier(tier, early),
    canClaimEarly: early && !p.earlyClaimed,
    canClaimDaily: tier.daily > 0 && Date.now() - p.lastDaily >= 20 * 3600 * 1000,
    dailyGems: tier.daily,
    entitlements: [...entitlements],
    burnPrices: Object.fromEntries(Object.entries(BURN_ITEMS).map(([id, it]) => [id, burnPriceFor(it, early)])),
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
  return s ? JSON.parse(s) : {};
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const walletClaims = new Map(); // wallet -> claims in flight

/**
 * Shared front half of /api/burn and /api/purchase. Statuses the client relies on:
 *   200 settled (also when this wallet already claimed this signature: safe to repeat)
 *   409 signature used by ANOTHER wallet (final)
 *   404 / 429 / 503 with retry: true  -> keep the claim pending and try again later
 *   402 / 400 final rejection
 */
async function claimSignature(req, body, items, settle) {
  const w = sessionWallet(req);
  if (!w) return [401, { error: 'login_required', retry: true }];
  const item = Object.hasOwn(items, body.itemId) ? items[body.itemId] : null;
  const sig = String(body.signature || '');
  if (!item) return [400, { error: 'unknown_item' }];
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return [400, { error: 'bad_signature' }];
  const settled = () => {
    const by = db.usedSignatures[sig];
    if (!by) return null;
    if (by !== w) return [409, { error: 'signature_already_used' }];
    const rec = peekPlayer(w).purchases.find((x) => x.sig === sig) || {};
    return (async () => [200, { alreadyClaimed: true, unlocked: rec.unlocked, duplicate: rec.duplicate, credited: rec.credited ?? rec.gems, underburned: rec.underburned,
      burnedTokens: rec.burnedRaw ? rawToWhole(rec.burnedRaw, rec.decimals) : undefined, profile: await profileFor(w) }])();
  };
  const early = settled(); if (early) return early;
  if (!allow('claim:' + w, 30)) return [429, { error: 'too_many_requests', retry: true }];
  if ((walletClaims.get(w) || 0) >= MAX_CLAIMS_PER_WALLET) return [429, { error: 'claim_in_progress', retry: true }];
  if (!lookups.has(sig) && lookups.size >= MAX_CLAIMS_IN_FLIGHT) return [503, { error: 'busy', retry: true }];
  walletClaims.set(w, (walletClaims.get(w) || 0) + 1);
  try {
    let tx;
    try { tx = await lookupTx(sig); } catch (e) { console.error('lookup', e.message); return [503, { error: 'rpc_unavailable', retry: true }]; }
    const again = settled(); if (again) return again; // settled by an overlapping request while we waited
    if (!tx) return [404, { error: 'tx_not_found', retry: true }]; // not visible yet, or never landed
    return await settle(w, item, sig, tx);
  } finally {
    const n = (walletClaims.get(w) || 1) - 1;
    if (n) walletClaims.set(w, n); else walletClaims.delete(w);
  }
}
function recordBurn(w, item, sig, burnedRaw, decimals) {
  const s = db.burns;
  s.totalRaw = (BigInt(s.totalRaw) + BigInt(burnedRaw)).toString();
  s.decimals = decimals; s.count += 1;
  s.recent.unshift({ item: item.name, tokens: rawToWhole(burnedRaw, decimals), wallet: `${w.slice(0, 4)}…${w.slice(-4)}`, sig, at: Date.now() });
  s.recent.length = Math.min(s.recent.length, 20);
}

const routes = {
  'GET /api/config': async () => [200, {
    tokenEnabled: TOKEN_ENABLED, burnEnabled: BURN_ENABLED, mint: MINT, treasury: TREASURY, clientRpc: CLIENT_RPC,
    tokenItems: TOKEN_ITEMS, gemItems: GEM_ITEMS, burnItems: BURN_ITEMS, tiers: TIERS, earlyBuyer: EARLY_BUYER,
  }],

  // Public burn tracker: tokens destroyed through the store, plus the live on-chain supply.
  'GET /api/burns': async () => {
    const s = db.burns;
    return [200, {
      count: s.count,
      totalBurned: s.decimals === null ? 0 : rawToWhole(s.totalRaw, s.decimals),
      recent: s.recent.slice(0, 10),
      supply: BURN_ENABLED ? await mintSupply() : null,
    }];
  },

  // Unlock an exclusive character by proving a burn transaction signed by the logged-in wallet.
  'POST /api/burn': async (req, body) => {
    if (!BURN_ENABLED) return [503, { error: 'burn_store_not_configured' }];
    return claimSignature(req, body, BURN_ITEMS, async (w, item, sig, tx) => {
      // Priced at the time of the burn (blockTime), so a later price change never strands a pending claim.
      const price = burnPriceAt(item, tx.blockTime, earlyBuyers.has(w));
      const check = checkBurn(tx, { wallet: w, mint: MINT, priceTokens: price, maxAgeSec: BURN_CLAIM_WINDOW_SEC });
      const short = check.reason === 'underburned' && BigInt(check.burned || 0) > 0n;
      if (!check.ok && !short) return [402, { error: check.reason }];
      const p = player(w);
      const ent = 'card_' + item.card;
      let result;
      if (check.ok && !ownsEntitlement(w, ent)) {
        p.entitlements.push(ent);
        result = { unlocked: item.card };
      } else {
        // Already owned, or the burn fell short of the price: the tokens are gone either way, so pay them back as gems.
        const gems = Math.floor(rawToWhole(check.burned, check.decimals) * DUPLICATE_GEMS_PER_TOKEN);
        p.gems += gems;
        result = check.ok ? { duplicate: true, credited: gems } : { underburned: true, credited: gems, price };
      }
      p.purchases.push({ sig, itemId: body.itemId, kind: 'burn', burnedRaw: check.burned, decimals: check.decimals, at: Date.now(), ...result });
      recordBurn(w, item, sig, check.burned, check.decimals);
      db.usedSignatures[sig] = w;
      save();
      return [200, { ...result, burnedTokens: rawToWhole(check.burned, check.decimals), profile: await profileFor(w) }];
    });
  },

  'POST /api/nonce': async (req, body) => {
    if (!isPubkey(body.wallet)) return [400, { error: 'bad_wallet' }];
    if (!allow('nonce:' + clientIp(req), 30)) return [429, { error: 'too_many_requests' }];
    if (nonces.size >= MAX_NONCES) { pruneExpired(nonces); if (nonces.size >= MAX_NONCES) return [503, { error: 'busy' }]; }
    const nonce = crypto.randomBytes(16).toString('hex');
    const issuedAt = new Date().toISOString();
    nonces.set(nonce, { wallet: body.wallet, issuedAt, exp: Date.now() + 5 * 60_000 });
    return [200, { nonce, message: signInMessage(body.wallet, nonce, issuedAt) }];
  },

  'POST /api/login': async (req, body) => {
    if (!allow('login:' + clientIp(req), 30)) return [429, { error: 'too_many_requests' }];
    const n = nonces.get(String(body.nonce || ''));
    if (!n || n.exp < Date.now() || n.wallet !== body.wallet) return [400, { error: 'nonce_expired' }];
    const msg = signInMessage(body.wallet, body.nonce, n.issuedAt);
    if (!verifyWalletSignature(body.wallet, msg, body.signature)) return [401, { error: 'bad_signature' }];
    nonces.delete(body.nonce); // single use, consumed only by a valid signature
    if (sessions.size >= MAX_SESSIONS) { pruneExpired(sessions); if (sessions.size >= MAX_SESSIONS) return [503, { error: 'busy' }]; }
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { wallet: body.wallet, exp: Date.now() + 24 * 3600_000 });
    return [200, { token, profile: await profileFor(body.wallet) }];
  },

  'GET /api/profile': async (req) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    return [200, await profileFor(w)];
  },

  'POST /api/purchase': async (req, body) => {
    if (!TOKEN_ENABLED) return [503, { error: 'token_store_not_configured' }];
    return claimSignature(req, body, TOKEN_ITEMS, async (w, item, sig, tx) => {
      const check = checkPayment(tx, { wallet: w, mint: MINT, treasury: TREASURY, priceTokens: item.priceTokens, maxAgeSec: BURN_CLAIM_WINDOW_SEC });
      if (!check.ok) return [402, { error: check.reason }];
      const prof = await profileFor(w);
      if (db.usedSignatures[sig]) return [409, { error: 'signature_already_used' }]; // settled while the balance was read
      const gems = Math.floor(item.gems * prof.gemMultiplier);
      const p = player(w);
      p.gems += gems;
      p.purchases.push({ sig, itemId: body.itemId, kind: 'purchase', gems, credited: gems, at: Date.now() });
      db.usedSignatures[sig] = w;
      save();
      return [200, { credited: gems, profile: await profileFor(w) }];
    });
  },

  'POST /api/spend': async (req, body) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    const item = Object.hasOwn(GEM_ITEMS, body.itemId) ? GEM_ITEMS[body.itemId] : null;
    if (!item) return [400, { error: 'unknown_item' }];
    const cur = peekPlayer(w);
    if (item.grants.entitlement && cur.entitlements.includes(item.grants.entitlement)) return [409, { error: 'already_owned' }];
    if (cur.gems < item.cost) return [402, { error: 'not_enough_gems' }];
    const p = player(w);
    p.gems -= item.cost;
    if (item.grants.gold) p.gold += item.grants.gold;
    if (item.grants.entitlement) p.entitlements.push(item.grants.entitlement);
    save();
    return [200, { profile: await profileFor(w) }];
  },

  'POST /api/claim': async (req, body) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    if (body.kind !== 'early' && body.kind !== 'daily') return [400, { error: 'unknown_claim' }];
    const prof = await profileFor(w); // reads the on-chain balance (await): eligibility is re-checked after it
    if (body.kind === 'early') {
      if (!prof.canClaimEarly || peekPlayer(w).earlyClaimed) return [409, { error: 'not_eligible' }];
      const p = player(w); p.earlyClaimed = true; p.gems += EARLY_BUYER.welcomeGems;
    } else {
      if (!prof.canClaimDaily || Date.now() - peekPlayer(w).lastDaily < 20 * 3600 * 1000) return [409, { error: 'not_eligible' }];
      const p = player(w); p.lastDaily = Date.now(); p.gems += prof.dailyGems;
    }
    save();
    return [200, { profile: await profileFor(w) }];
  },

  // Gold earned in battle is moved into the client's local wallet; server gold is withdrawn here.
  'POST /api/withdraw-gold': async (req) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    const gold = peekPlayer(w).gold;
    if (gold > 0) { player(w).gold = 0; save(); } // no write (and no new row) when there is nothing to move
    return [200, { gold, profile: await profileFor(w) }];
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
    const body = req.method === 'POST' ? await readJson(req) : {};
    const [code, out] = await route(req, body);
    send(res, code, out);
  } catch (e) {
    console.error(key, e.message);
    if (!res.headersSent) send(res, 500, { error: 'server_error' });
  }
}).listen(PORT, () => {
  console.log(`BitKing on http://localhost:${PORT}  burn store: ${BURN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT)'}  gem packs: ${TOKEN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT and BITKING_TREASURY)'}`);
});
