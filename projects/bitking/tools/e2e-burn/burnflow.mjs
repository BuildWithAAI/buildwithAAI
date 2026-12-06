// Browser E2E for the burn-to-unlock flow:
// real BitKing server + real browser client + real @solana/web3.js / spl-token (npm builds of the pinned versions)
// + mock Solana RPC (HTTP + websocket) + fake Phantom provider that signs with a Node ed25519 key.
import { createRequire } from 'node:module';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { WebSocketServer } = require('ws');
const web3 = require('@solana/web3.js');
const spl = require('@solana/spl-token');

const HERE = path.dirname(new URL(import.meta.url).pathname);
const GAME = path.resolve(HERE, '..', '..');
const OUT = path.join(HERE, 'out'); fs.mkdirSync(OUT, { recursive: true });
const kp = web3.Keypair.generate();
const WALLET = kp.publicKey.toBase58();
const MINT = new web3.PublicKey('Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6');
const DECIMALS = 6;
const ATA = spl.getAssociatedTokenAddressSync(MINT, kp.publicKey, false, spl.TOKEN_PROGRAM_ID).toBase58();
const BALANCE = 1_000_000n * 10n ** 6n;
const log = (...a) => console.log('[e2e]', ...a);
const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok }); log(ok ? 'PASS' : 'FAIL', name, extra); };

// ---------- mock RPC ----------
const txs = {}; // signature -> parsed tx
const BLOCKHASH = web3.Keypair.generate().publicKey.toBase58();
const rpcPort = 30000 + Math.floor(Math.random() * 10000);
const rpcLog = [];
const rpc = http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', '*');
  res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.end();
  let body = ''; for await (const c of req) body += c;
  const reqs = JSON.parse(body);
  const one = ({ id, method, params }) => {
    rpcLog.push(method);
    const ctx = { context: { slot: 100 } };
    let result = null;
    switch (method) {
      case 'getAccountInfo': result = { ...ctx, value: { data: { parsed: { info: { decimals: DECIMALS, freezeAuthority: null, isInitialized: true, mintAuthority: null, supply: '999000000000000' }, type: 'mint' }, program: 'spl-token', space: 82 }, executable: false, lamports: 1461600, owner: spl.TOKEN_PROGRAM_ID.toBase58(), rentEpoch: 0, space: 82 } }; break;
      case 'getTokenAccountBalance': result = { ...ctx, value: { amount: BALANCE.toString(), decimals: DECIMALS, uiAmount: 1e6, uiAmountString: '1000000' } }; break;
      case 'getLatestBlockhash': result = { ...ctx, value: { blockhash: BLOCKHASH, lastValidBlockHeight: 1000 } }; break;
      case 'getBlockHeight': result = 10; break;
      case 'getSignatureStatuses': result = { ...ctx, value: params[0].map((s) => (txs[s] ? { slot: 100, confirmations: null, err: null, confirmationStatus: 'confirmed', status: { Ok: null } } : null)) }; break;
      case 'getTransaction': result = txs[params[0]] ?? null; break;
      case 'getTokenSupply': result = { ...ctx, value: { amount: (999_000_000n * 10n ** 6n - burnedRaw).toString(), decimals: DECIMALS, uiAmount: 0, uiAmountString: '0' } }; break;
      case 'getTokenAccountsByOwner': result = { ...ctx, value: [] }; break;
      default: log('unhandled rpc', method);
    }
    return { jsonrpc: '2.0', id, result };
  };
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(Array.isArray(reqs) ? reqs.map(one) : one(reqs)));
}).listen(rpcPort);
let burnedRaw = 0n;
// websocket on port+1 (web3.js derives it): confirm any subscribed signature we know about
const wss = new WebSocketServer({ port: rpcPort + 1 });
let subId = 1;
wss.on('connection', (ws) => ws.on('message', (m) => {
  const msg = JSON.parse(m);
  if (msg.method === 'signatureSubscribe') {
    const id = subId++;
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: id }));
    setTimeout(() => ws.send(JSON.stringify({ jsonrpc: '2.0', method: 'signatureNotification', params: { result: { context: { slot: 100 }, value: { err: null } }, subscription: id } })), 50);
  } else if (msg.method?.endsWith('Unsubscribe')) ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: true }));
  else ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: subId++ }));
}));

// Build the parsed tx the chain would return for the wallet's signed message.
function parsedFromMessage(message, signature) {
  const keys = message.accountKeys.map((k) => k.toBase58());
  const ixs = message.instructions.map((ix) => {
    const programId = keys[ix.programIdIndex];
    const accounts = ix.accounts.map((i) => keys[i]);
    const data = Buffer.from(decodeB58(ix.data));
    if (programId === spl.TOKEN_PROGRAM_ID.toBase58()) {
      const ti = new web3.TransactionInstruction({ programId: new web3.PublicKey(programId), keys: accounts.map((a) => ({ pubkey: new web3.PublicKey(a), isSigner: a === WALLET, isWritable: true })), data });
      const d = spl.decodeBurnCheckedInstruction(ti, spl.TOKEN_PROGRAM_ID);
      return { program: 'spl-token', programId, parsed: { type: 'burnChecked', info: { account: d.keys.account.pubkey.toBase58(), authority: d.keys.owner.pubkey.toBase58(), mint: d.keys.mint.pubkey.toBase58(), tokenAmount: { amount: d.data.amount.toString(), decimals: d.data.decimals } } }, stackHeight: 1, _decoded: d };
    }
    return { program: 'spl-memo', programId, parsed: data.toString('utf8'), stackHeight: 1 };
  });
  const burn = ixs.find((i) => i.parsed?.type === 'burnChecked');
  const amount = BigInt(burn.parsed.info.tokenAmount.amount);
  const balIdx = keys.indexOf(burn.parsed.info.account);
  const bal = (amt) => ({ accountIndex: balIdx, mint: MINT.toBase58(), owner: WALLET, programId: spl.TOKEN_PROGRAM_ID.toBase58(), uiTokenAmount: { amount: amt.toString(), decimals: DECIMALS, uiAmount: 0, uiAmountString: '0' } });
  return {
    tx: {
      blockTime: Math.floor(Date.now() / 1000), slot: 100, version: 'legacy',
      transaction: { signatures: [signature], message: { accountKeys: keys.map((k, i) => ({ pubkey: k, signer: message.isAccountSigner(i), writable: message.isAccountWritable(i), source: 'transaction' })), instructions: ixs.map(({ _decoded, ...r }) => r), recentBlockhash: message.recentBlockhash } },
      meta: { err: null, status: { Ok: null }, fee: 5000, preTokenBalances: [bal(BALANCE - burnedRaw)], postTokenBalances: [bal(BALANCE - burnedRaw - amount)], innerInstructions: [], logMessages: [] },
    },
    amount, burn, ixs,
  };
}
function encodeB58(buf) {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + buf.toString('hex')), out = '';
  while (n > 0n) { out = A[Number(n % 58n)] + out; n /= 58n; }
  for (const b of buf) { if (b === 0) out = '1' + out; else break; }
  return out;
}
function decodeB58(s) {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = 0n; for (const c of s) n = n * 58n + BigInt(A.indexOf(c));
  const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === '1') out.unshift(0); else break; }
  return out;
}

// ---------- game server ----------
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-e2e-'));
const port = 40000 + Math.floor(Math.random() * 10000);
const server = spawn(process.execPath, ['server/server.js'], { cwd: GAME, env: { ...process.env, PORT: String(port), BITKING_MINT: MINT.toBase58(), BITKING_TREASURY: '', SOLANA_RPC_URL: `http://127.0.0.1:${rpcPort}`, CLIENT_RPC_URL: `http://127.0.0.1:${rpcPort}`, BITKING_DATA_DIR: dataDir }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('BitKing on') && r()));

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let confirmText = null;
  page.on('dialog', (d) => { confirmText = d.message(); d.accept(); });
  await page.route('https://esm.sh/@solana/web3.js@1.98.0', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'web3.js')), headers: { 'access-control-allow-origin': '*' } }));
  await page.route('https://esm.sh/@solana/spl-token@0.4.9', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'spl-token.js')), headers: { 'access-control-allow-origin': '*' } }));

  await page.route('https://esm.sh/buffer@6.0.3', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'buffer.js')), headers: { 'access-control-allow-origin': '*' } }));
  let captured = null;
  await page.exposeFunction('__nodeSignMessage', (b64) => Buffer.from(crypto.sign(null, Buffer.from(b64, 'base64'), crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(kp.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' }))).toString('base64'));
  await page.exposeFunction('__nodeSendTx', (msgB64) => {
    const message = web3.Message.from(Buffer.from(msgB64, 'base64'));
    const sig = encodeB58(crypto.randomBytes(64)); // real 64-byte signature shape
    const built = parsedFromMessage(message, sig);
    captured = { message, built, sig };
    txs[sig] = built.tx;
    burnedRaw += built.amount;
    return sig;
  });
  await page.addInitScript(({ WALLET }) => {
    window.phantom = { solana: {
      isPhantom: true, publicKey: null,
      async connect() { const { PublicKey } = await import('https://esm.sh/@solana/web3.js@1.98.0'); this.publicKey = new PublicKey(WALLET); return { publicKey: this.publicKey }; },
      async signMessage(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); const sig = atob(await window.__nodeSignMessage(btoa(s))); return { signature: Uint8Array.from(sig, (c) => c.charCodeAt(0)) }; },
      async signAndSendTransaction(tx) { const m = tx.serializeMessage(); let s = ''; for (const b of m) s += String.fromCharCode(b); return { signature: await window.__nodeSendTx(btoa(s)) }; },
    } };
  }, { WALLET });

  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForTimeout(500);
  // deck: exclusives locked before purchase
  await page.click('#deckBtn'); await page.waitForTimeout(200);
  const lockedBefore = await page.locator('.row', { hasText: 'Astro Alpha' }).innerText();
  check('Astro Alpha locked before burn', lockedBefore.includes('Burn tokens'));
  await page.goBack().catch(() => {});
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForTimeout(300);

  await page.click('#walletBtn');
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Connected'), null, { timeout: 15000 });
  check('wallet sign-in', true);
  await page.click('#storeBtn');
  await page.waitForSelector('#burnItems .item.exclusive');
  await page.waitForFunction(() => !document.querySelector('#burnStats').textContent.includes('Loading'));
  check('burn tracker shows', (await page.textContent('#burnStats')).includes('0 tokens burned'), await page.textContent('#burnStats'));
  const astroBtn = page.locator('#burnItems .item', { hasText: 'Astro Alpha' }).locator('button');
  check('burn button priced', (await astroBtn.textContent()).includes('250,000'), await astroBtn.textContent());
  await page.screenshot({ path: path.join(OUT, 'store_burn.png') });

  // first claim fails at the network level -> stays pending, then retried
  let failOnce = true;
  let pendingAtFailure = null;
  await page.route('**/api/burn', async (r) => {
    if (failOnce) { failOnce = false; pendingAtFailure = await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]')); return r.abort(); }
    return r.continue();
  });
  await astroBtn.click();
  await page.waitForFunction(() => /Burn sent|unlocked|failed/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 30000 });
  const t1 = await page.textContent('#toast');
  check('confirm dialog warns burn is permanent', !!confirmText && confirmText.includes('destroyed forever'), confirmText?.split('\n')[0]);
  check('network failure does not lose the burn (pending, then recovered)', /Burn sent|unlocked/.test(t1), t1);
  check('pending burn saved before the claim was sent', pendingAtFailure?.length === 1 && pendingAtFailure[0].itemId === 'excl_astro', JSON.stringify(pendingAtFailure));

  // verify the transaction the client built
  const d = captured.built.burn;
  const memo = captured.built.ixs.find((i) => i.program === 'spl-memo');
  check('instruction is BurnChecked on the token program', d.programId === spl.TOKEN_PROGRAM_ID.toBase58());
  check('burns from the wallet ATA', d.parsed.info.account === ATA);
  check('wallet is the burn authority', d.parsed.info.authority === WALLET);
  check('correct mint', d.parsed.info.mint === MINT.toBase58());
  check('exact amount 250,000 tokens', d.parsed.info.tokenAmount.amount === (250_000n * 10n ** 6n).toString() && d.parsed.info.tokenAmount.decimals === 6, d.parsed.info.tokenAmount.amount);
  check('memo names the item', memo?.parsed === 'BitKing burn: excl_astro', memo?.parsed);
  check('fee payer is the wallet', captured.message.accountKeys[0].toBase58() === WALLET);
  check('only two instructions (burn + memo)', captured.message.instructions.length === 2);

  // reopen the store: pending claim is retried and succeeds
  await page.click('#store .back'); await page.click('#storeBtn');
  await page.waitForFunction(() => /unlocked/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 30000 });
  check('retry unlocks the character', (await page.textContent('#toast')).includes('Astro Alpha unlocked'), await page.textContent('#toast'));
  await page.waitForFunction(() => document.querySelector('#burnItems')?.textContent.includes('Owned'), null, { timeout: 10000 });
  check('store shows Owned', true);
  check('pending list cleared', (await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]'))).length === 0);
  await page.waitForFunction(() => document.querySelector('#burnStats').textContent.includes('250,000'), null, { timeout: 10000 }).catch(() => {});
  check('burn tracker updated', (await page.textContent('#burnStats')).includes('250,000'), await page.textContent('#burnStats'));
  await page.screenshot({ path: path.join(OUT, 'store_owned.png') });

  // deck: Astro now available, and only one champion allowed
  await page.click('#store .back'); await page.click('#deckBtn'); await page.waitForTimeout(200);
  const astroRow = page.locator('.row', { hasText: 'Astro Alpha' });
  check('Astro unlocked in deck', !(await astroRow.innerText()).includes('Burn tokens'));
  await astroRow.locator('.info').click(); // deck full (8) -> toast; remove a card first
  await page.locator('.row', { hasText: 'HODL Knight' }).locator('.info').click();
  await astroRow.locator('.info').click();
  check('Astro added to deck', (await astroRow.innerText()).includes('✅'));
  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  check('server ledger: entitlement + burn recorded', db.players[WALLET].entitlements.includes('card_astro') && db.burns.count === 1);
  const real = errors.filter((e) => !e.includes('net::ERR_FAILED')); // the one request we aborted on purpose
  check('no page errors', real.length === 0 && errors.length <= 1, JSON.stringify(errors.slice(0, 3)));
} finally {
  await browser.close(); server.kill(); rpc.close(); wss.close(); fs.rmSync(dataDir, { recursive: true, force: true });
}
const failed = checks.filter((c) => !c.ok);
log(`${checks.length - failed.length}/${checks.length} checks passed`);
process.exit(failed.length ? 1 : 0);
