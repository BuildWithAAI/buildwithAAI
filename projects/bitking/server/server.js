import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TOKEN_ITEMS, GEM_ITEMS, BURN_ITEMS, BURN_CLAIM_WINDOW_SEC, DUPLICATE_GEMS_PER_TOKEN, TIERS, EARLY_BUYER } from './catalog.js';
import { isPubkey, verifyWalletSignature, signInMessage, tierFor, gemMultiplier, checkPayment, checkBurn, burnPriceFor, rawToWhole } from './lib.js';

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
function player(wallet) {
  db.players[wallet] ??= { gems: 0, gold: 0, entitlements: [], earlyClaimed: false, lastDaily: 0, purchases: [] };
  return db.players[wallet];
}

// ---------- sessions ----------
const nonces = new Map(); // wallet -> { nonce, issuedAt, exp }
const sessions = new Map(); // token -> { wallet, exp }
function sessionWallet(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const s = sessions.get(tok);
  if (!s || s.exp < Date.now()) return null;
  return s.wallet;
}

// ---------- chain ----------
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`rpc ${method}: ${j.error.message}`);
  return j.result;
}
/** getTransaction (jsonParsed). Asks for v1 transactions; falls back to v0 for RPCs that do not know v1 yet. */
async function getTx(sig) {
  for (let i = 0; i < 6; i++) {
    const opts = { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 1 };
    let tx = null;
    try { tx = await rpc('getTransaction', [sig, opts]); }
    catch (e) {
      if (!/version/i.test(e.message)) throw e;
      tx = await rpc('getTransaction', [sig, { ...opts, maxSupportedTransactionVersion: 0 }]);
    }
    if (tx) return tx;
    await sleep(2000);
  }
  return null;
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
const ownsEntitlement = (wallet, ent) => player(wallet).entitlements.includes(ent) || (earlyBuyers.has(wallet) && EARLY_BUYER.entitlements.includes(ent));
async function tokenBalanceWhole(wallet) {
  if (!TOKEN_ENABLED) return 0;
  const res = await rpc('getTokenAccountsByOwner', [wallet, { mint: MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  let total = 0;
  for (const a of res.value) total += Number(a.account.data.parsed.info.tokenAmount.uiAmount || 0);
  return total;
}
async function profileFor(wallet) {
  const p = player(wallet);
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
function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.join(ROOT, 'public', path.normalize(rel));
  if (!file.startsWith(path.join(ROOT, 'public'))) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'not_found' });
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

const inflight = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    if (!BURN_ENABLED) return [503, { error: 'burn_store_not_configured' }];
    const item = Object.hasOwn(BURN_ITEMS, body.itemId) ? BURN_ITEMS[body.itemId] : null;
    const sig = String(body.signature || '');
    if (!item) return [400, { error: 'unknown_item' }];
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return [400, { error: 'bad_signature' }];
    if (db.usedSignatures[sig] || inflight.has(sig)) return [409, { error: 'signature_already_used' }];
    inflight.add(sig);
    try {
      const tx = await getTx(sig);
      const price = burnPriceFor(item, earlyBuyers.has(w));
      const check = checkBurn(tx, { wallet: w, mint: MINT, priceTokens: price, maxAgeSec: BURN_CLAIM_WINDOW_SEC });
      if (!check.ok) return [402, { error: check.reason }];
      const p = player(w);
      const ent = 'card_' + item.card;
      let result;
      if (ownsEntitlement(w, ent)) {
        const gems = Math.floor(price * DUPLICATE_GEMS_PER_TOKEN);
        p.gems += gems;
        result = { duplicate: true, credited: gems };
      } else {
        p.entitlements.push(ent);
        result = { unlocked: item.card };
      }
      const tokens = rawToWhole(check.burned, check.decimals);
      p.purchases.push({ sig, itemId: body.itemId, kind: 'burn', burnedRaw: check.burned, decimals: check.decimals, at: Date.now(), ...result });
      const s = db.burns;
      s.totalRaw = (BigInt(s.totalRaw) + BigInt(check.burned)).toString();
      s.decimals = check.decimals; s.count += 1;
      s.recent.unshift({ item: item.name, tokens, wallet: `${w.slice(0, 4)}…${w.slice(-4)}`, sig, at: Date.now() });
      s.recent.length = Math.min(s.recent.length, 20);
      db.usedSignatures[sig] = w;
      save();
      return [200, { ...result, burnedTokens: tokens, profile: await profileFor(w) }];
    } finally { inflight.delete(sig); }
  },

  'POST /api/nonce': async (req, body) => {
    if (!isPubkey(body.wallet)) return [400, { error: 'bad_wallet' }];
    const nonce = crypto.randomBytes(16).toString('hex');
    const issuedAt = new Date().toISOString();
    nonces.set(body.wallet, { nonce, issuedAt, exp: Date.now() + 5 * 60_000 });
    return [200, { message: signInMessage(body.wallet, nonce, issuedAt) }];
  },

  'POST /api/login': async (req, body) => {
    const n = nonces.get(body.wallet);
    if (!n || n.exp < Date.now()) return [400, { error: 'nonce_expired' }];
    nonces.delete(body.wallet);
    const msg = signInMessage(body.wallet, n.nonce, n.issuedAt);
    if (!verifyWalletSignature(body.wallet, msg, body.signature)) return [401, { error: 'bad_signature' }];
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
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    if (!TOKEN_ENABLED) return [503, { error: 'token_store_not_configured' }];
    const item = Object.hasOwn(TOKEN_ITEMS, body.itemId) ? TOKEN_ITEMS[body.itemId] : null;
    const sig = String(body.signature || '');
    if (!item) return [400, { error: 'unknown_item' }];
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return [400, { error: 'bad_signature' }];
    if (db.usedSignatures[sig] || inflight.has(sig)) return [409, { error: 'signature_already_used' }];
    inflight.add(sig);
    try {
      const tx = await getTx(sig);
      const check = checkPayment(tx, { wallet: w, mint: MINT, treasury: TREASURY, priceTokens: item.priceTokens });
      if (!check.ok) return [402, { error: check.reason }];
      const prof = await profileFor(w);
      const gems = Math.floor(item.gems * prof.gemMultiplier);
      const p = player(w);
      p.gems += gems;
      p.purchases.push({ sig, itemId: body.itemId, gems, at: Date.now() });
      db.usedSignatures[sig] = w;
      save();
      return [200, { credited: gems, profile: await profileFor(w) }];
    } finally { inflight.delete(sig); }
  },

  'POST /api/spend': async (req, body) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    const item = Object.hasOwn(GEM_ITEMS, body.itemId) ? GEM_ITEMS[body.itemId] : null;
    if (!item) return [400, { error: 'unknown_item' }];
    const p = player(w);
    if (item.grants.entitlement && p.entitlements.includes(item.grants.entitlement)) return [409, { error: 'already_owned' }];
    if (p.gems < item.cost) return [402, { error: 'not_enough_gems' }];
    p.gems -= item.cost;
    if (item.grants.gold) p.gold += item.grants.gold;
    if (item.grants.entitlement) p.entitlements.push(item.grants.entitlement);
    save();
    return [200, { profile: await profileFor(w) }];
  },

  'POST /api/claim': async (req, body) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    const p = player(w);
    const prof = await profileFor(w);
    if (body.kind === 'early') {
      if (!prof.canClaimEarly) return [409, { error: 'not_eligible' }];
      p.earlyClaimed = true; p.gems += EARLY_BUYER.welcomeGems;
    } else if (body.kind === 'daily') {
      if (!prof.canClaimDaily) return [409, { error: 'not_eligible' }];
      p.lastDaily = Date.now(); p.gems += prof.dailyGems;
    } else return [400, { error: 'unknown_claim' }];
    save();
    return [200, { profile: await profileFor(w) }];
  },

  // Gold earned in battle is moved into the client's local wallet; server gold is withdrawn here.
  'POST /api/withdraw-gold': async (req) => {
    const w = sessionWallet(req);
    if (!w) return [401, { error: 'login_required' }];
    const p = player(w);
    const gold = p.gold; p.gold = 0; save();
    return [200, { gold, profile: await profileFor(w) }];
  },
};

http.createServer(async (req, res) => {
  const key = `${req.method} ${new URL(req.url, 'http://x').pathname}`;
  const route = routes[key];
  if (!route) return req.method === 'GET' ? serveStatic(req, res) : send(res, 404, { error: 'not_found' });
  try {
    const body = req.method === 'POST' ? await readJson(req) : {};
    const [code, out] = await route(req, body);
    send(res, code, out);
  } catch (e) {
    console.error(key, e.message);
    send(res, 500, { error: 'server_error' });
  }
}).listen(PORT, () => {
  console.log(`BitKing on http://localhost:${PORT}  burn store: ${BURN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT)'}  gem packs: ${TOKEN_ENABLED ? 'ON' : 'OFF (set BITKING_MINT and BITKING_TREASURY)'}`);
});
