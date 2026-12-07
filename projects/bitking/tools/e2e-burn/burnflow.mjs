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
const kpB = web3.Keypair.generate(); // a second wallet used on the same device
let activeKp = kp; // the account the fake Phantom has selected
const MINT = new web3.PublicKey('Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6');
const DECIMALS = 6;
const ATA = spl.getAssociatedTokenAddressSync(MINT, kp.publicKey, false, spl.TOKEN_PROGRAM_ID).toBase58();
const BALANCE = 1_000_000n * 10n ** 6n;
const log = (...a) => console.log('[e2e]', ...a);
const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok }); log(ok ? 'PASS' : 'FAIL', name, extra); };

// ---------- mock RPC ----------
const txs = {}; // signature -> parsed tx
const hidden = new Set(); // landed, but the RPC does not show them yet (lag)
let blockHeight = 10; // > lastValidBlockHeight (1000) means every blockhash we handed out has expired
const seen = (s) => txs[s] && !hidden.has(s);
const BLOCKHASH = web3.Keypair.generate().publicKey.toBase58();
const rpcPort = 30000 + Math.floor(Math.random() * 10000);
const rpcLog = [];
let browserRpcDown = false, wsSilent = false; // the browser's RPC stops answering (the server's own RPC still works)
let browserRpcHang = false; // the browser's RPC accepts requests and never answers them
let serverTxDelay = 0; // ms the server's getTransaction lookups take
const scanned = []; // addresses getSignaturesForAddress was asked for
let getTxCalls = 0;
const txLookups = []; // signatures getTransaction was asked for
const ataOf = (addr) => spl.getAssociatedTokenAddressSync(MINT, new web3.PublicKey(addr), false, spl.TOKEN_PROGRAM_ID).toBase58();
const mentions = (t, addr) => t.transaction.message.accountKeys.some((k) => [addr, ataOf(addr)].includes(k.pubkey ?? k));
const rpc = http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', '*');
  res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.end();
  if (browserRpcDown && req.headers.origin) { res.statusCode = 503; return res.end('{}'); } // only the page's requests
  if (browserRpcHang && req.headers.origin) return; // accepted, never answered
  let body = ''; for await (const c of req) body += c;
  const reqs = JSON.parse(body);
  if (serverTxDelay && !req.headers.origin && [reqs].flat().some((q) => q.method === 'getTransaction')) await new Promise((r) => setTimeout(r, serverTxDelay));
  if (!Array.isArray(reqs) && reqs.method === 'getSignaturesForAddress' && sigsDelay) await new Promise((r) => setTimeout(r, sigsDelay));
  const one = ({ id, method, params }) => {
    rpcLog.push(method);
    const ctx = { context: { slot: 100 } };
    let result = null, error = null;
    switch (method) {
      case 'getAccountInfo': result = { ...ctx, value: { data: { parsed: { info: { decimals: DECIMALS, freezeAuthority: null, isInitialized: true, mintAuthority: null, supply: '999000000000000' }, type: 'mint' }, program: 'spl-token', space: 82 }, executable: false, lamports: 1461600, owner: spl.TOKEN_PROGRAM_ID.toBase58(), rentEpoch: 0, space: 82 } }; break;
      case 'getTokenAccountBalance': result = { ...ctx, value: { amount: BALANCE.toString(), decimals: DECIMALS, uiAmount: 1e6, uiAmountString: '1000000' } }; break;
      case 'getLatestBlockhash': result = { ...ctx, value: { blockhash: BLOCKHASH, lastValidBlockHeight: 1000 } }; break;
      case 'getBlockHeight': result = blockHeight; break;
      case 'getSignatureStatuses': result = { ...ctx, value: params[0].map((s) => (seen(s) ? { slot: 100, confirmations: null, err: null, confirmationStatus: 'confirmed', status: { Ok: null } } : null)) }; break;
      case 'getTransaction': { // like a node without v1 support; encoding 'json' gives accountKeys as plain strings
        getTxCalls++; txLookups.push(params[0]);
        const t = seen(params[0]) ? txs[params[0]] : null, max = params[1]?.maxSupportedTransactionVersion;
        if (max === 1) { error = { code: -32602, message: 'Invalid params: unsupported maxSupportedTransactionVersion 1' }; break; }
        if (t?.version === 1) { error = { code: -32015, message: 'Transaction version (1) is not supported by the requesting client' }; break; }
        result = t && params[1]?.encoding === 'json' ? { ...t, transaction: { ...t.transaction, message: { ...t.transaction.message, accountKeys: t.transaction.message.accountKeys.map((k) => k.pubkey ?? k) } } } : t;
        break;
      }
      case 'getSignaturesForAddress': scanned.push(params[0]); result = Object.keys(txs).filter(seen).filter((s) => mentions(txs[s], params[0])).reverse().map((signature) => { // newest first, memo as the RPC formats it
        const t = txs[signature], m = t.transaction.message.instructions.find((i) => i.program === 'spl-memo')?.parsed;
        return { signature, slot: 100, err: null, memo: m ? `[${m.length}] ${m}` : null, blockTime: t.blockTime, confirmationStatus: 'confirmed' };
      }); break;
      case 'getTokenSupply': result = { ...ctx, value: { amount: (999_000_000n * 10n ** 6n - burnedRaw).toString(), decimals: DECIMALS, uiAmount: 0, uiAmountString: '0' } }; break;
      case 'getTokenAccountsByOwner': result = { ...ctx, value: params[0] !== WALLET ? [] : [{ pubkey: ATA, account: { executable: false, lamports: 2039280, owner: spl.TOKEN_PROGRAM_ID.toBase58(), rentEpoch: 0, space: 165,
        data: { program: 'spl-token', space: 165, parsed: { type: 'account', info: { isNative: false, mint: MINT.toBase58(), owner: WALLET, state: 'initialized',
          tokenAmount: { amount: (BALANCE - burnedRaw).toString(), decimals: DECIMALS, uiAmount: Number((BALANCE - burnedRaw) / 10n ** 6n), uiAmountString: String((BALANCE - burnedRaw) / 10n ** 6n) } } } } } }] }; break;
      default: log('unhandled rpc', method);
    }
    return error ? { jsonrpc: '2.0', id, error } : { jsonrpc: '2.0', id, result };
  };
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(Array.isArray(reqs) ? reqs.map(one) : one(reqs)));
}).listen(rpcPort);
let burnedRaw = 0n;
let sigsDelay = 0; // ms before getSignaturesForAddress answers (a slow RPC)
// websocket on port+1 (web3.js derives it): confirm any subscribed signature we know about
const wss = new WebSocketServer({ port: rpcPort + 1 });
let subId = 1;
wss.on('connection', (ws) => ws.on('message', (m) => {
  const msg = JSON.parse(m);
  if (msg.method === 'signatureSubscribe') {
    const id = subId++;
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: id }));
    if (!wsSilent) setTimeout(() => ws.send(JSON.stringify({ jsonrpc: '2.0', method: 'signatureNotification', params: { result: { context: { slot: 100 }, value: { err: null } }, subscription: id } })), 50);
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
/** A burn that landed on the mock chain without this browser sending it (e.g. from another device). Returns its signature. */
function landBurn(tokens, memo) {
  const t = new web3.Transaction().add(
    spl.createBurnCheckedInstruction(new web3.PublicKey(ATA), MINT, kp.publicKey, tokens * 10n ** 6n, DECIMALS, [], spl.TOKEN_PROGRAM_ID),
    new web3.TransactionInstruction({ keys: [], programId: new web3.PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), data: Buffer.from(memo) }),
  );
  t.recentBlockhash = BLOCKHASH; t.feePayer = kp.publicKey;
  const sig = encodeB58(crypto.randomBytes(64));
  const built = parsedFromMessage(t.compileMessage(), sig);
  txs[sig] = built.tx; burnedRaw += built.amount;
  return sig;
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
let server;
async function startServer() {
  server = spawn(process.execPath, ['--import', new URL('./retired-fixture.mjs', import.meta.url).href, 'server/server.js'], { cwd: GAME, env: { ...process.env, PORT: String(port), BITKING_MINT: MINT.toBase58(), BITKING_TREASURY: '', SOLANA_RPC_URL: `http://127.0.0.1:${rpcPort}`, CLIENT_RPC_URL: `http://127.0.0.1:${rpcPort}`, BITKING_DATA_DIR: dataDir }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('BitKing on') && r()));
}
await startServer();
let sendMode = 'land'; // 'land' | 'lag' (lands, RPC shows it later) | 'drop' (never lands)

const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); // a context, so a second tab can share its storage
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let confirmText = null;
  page.on('dialog', (d) => { confirmText = d.message(); d.accept(); });
  await page.route('https://esm.sh/@solana/web3.js@1.98.0', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'web3.js')), headers: { 'access-control-allow-origin': '*' } }));
  await page.route('https://esm.sh/@solana/spl-token@0.4.9', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'spl-token.js')), headers: { 'access-control-allow-origin': '*' } }));

  await page.route('https://esm.sh/buffer@6.0.3', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(HERE, 'dist', 'buffer.js')), headers: { 'access-control-allow-origin': '*' } }));
  let captured = null;
  const sent = [];
  const toastText = () => page.textContent('#toast');
  const waitToast = (re, timeout = 30000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#toast')?.textContent || ''), re.source, { timeout })
    .catch(async (e) => { throw new Error(`waiting for toast ${re}: last toast was "${await toastText()}" (${e.message.split('\n')[0]})`); });
  const pending = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]'));
  const burnBtn = (name) => page.locator('#burnItems .item', { hasText: name }).locator('button');
  async function signIn() {
    await page.waitForTimeout(300);
    if (!(await page.textContent('#walletBtn')).includes('Connect')) return; // session restored for this tab
    await page.click('#walletBtn');
    await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Connected'), null, { timeout: 15000 });
  }
  await page.exposeFunction('__nodeSignMessage', (b64) => Buffer.from(crypto.sign(null, Buffer.from(b64, 'base64'), crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(activeKp.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' }))).toString('base64'));
  await page.exposeFunction('__nodeWallet', () => activeKp.publicKey.toBase58());
  let duringSign = null; // optional async hook run while the "wallet popup" is open
  let duringConnect = null; // optional async hook run while Phantom's connect/unlock popup is open
  let onPackTx = null; // receives a gem-pack transaction (not a burn) instead of sending it
  await page.exposeFunction('__nodeOnConnect', async () => { if (duringConnect) { const f = duringConnect; duringConnect = null; await f(); } });
  await page.exposeFunction('__nodeSendTx', async (msgB64) => {
    if (duringSign) { const f = duringSign; duringSign = null; await f(); }
    if (onPackTx) { const f = onPackTx; onPackTx = null; return f(web3.Message.from(Buffer.from(msgB64, 'base64'))); }
    const message = web3.Message.from(Buffer.from(msgB64, 'base64'));
    const sig = encodeB58(crypto.randomBytes(64)); // real 64-byte signature shape
    const built = parsedFromMessage(message, sig);
    captured = { message, built, sig };
    sent.push(sig);
    if (sendMode === 'drop') return sig; // the wallet returned a signature, but the transaction never lands
    txs[sig] = built.tx;
    burnedRaw += built.amount;
    if (sendMode === 'lag') hidden.add(sig);
    return sig;
  });
  await page.addInitScript(({ WALLET }) => {
    window.phantom = { solana: {
      isPhantom: true, publicKey: null,
      // like Phantom: no key until connect() on each page load. onlyIfTrusted is refused here (worst case: site not trusted).
      async connect(opts) { window.__connects = (window.__connects || 0) + 1; if (opts?.onlyIfTrusted) throw new Error('User rejected the request.'); await window.__nodeOnConnect?.(); const { PublicKey } = await import('https://esm.sh/@solana/web3.js@1.98.0'); this.publicKey = new PublicKey((await window.__nodeWallet?.()) ?? WALLET); return { publicKey: this.publicKey }; },
      async disconnect() { this.publicKey = null; },
      async signMessage(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); const sig = atob(await window.__nodeSignMessage(btoa(s))); return { signature: Uint8Array.from(sig, (c) => c.charCodeAt(0)) }; },
      async signAndSendTransaction(tx) { const m = tx.serializeMessage(); let s = ''; for (const b of m) s += String.fromCharCode(b); return { signature: await window.__nodeSendTx(btoa(s)) }; },
    } };
  }, { WALLET });

  let cfgFailures = 0;
  await page.route('**/api/config', (r) => (cfgFailures++ === 0 ? r.fulfill({ status: 502, contentType: 'text/html', body: '<h1>502 Bad Gateway</h1>' }) : r.continue()));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForTimeout(500);
  // deck: exclusives locked before purchase
  await page.click('#deckBtn'); await page.waitForTimeout(200);
  const lockedBefore = await page.locator('.row', { hasText: 'Astro Alpha' }).innerText();
  check('Astro Alpha locked before burn', lockedBefore.includes('Burn tokens'));
  await page.click('#deck .back');
  await signIn();
  check('wallet sign-in', true);
  check('tier read from the holder balance', (await page.textContent('#tierBox')).includes('Knight'), await page.textContent('#tierBox'));
  await page.click('#storeBtn');
  await page.waitForSelector('#burnItems .item.exclusive');
  check('store loads after the first /api/config failed (fetched again)', cfgFailures >= 2, String(cfgFailures));
  await page.unroute('**/api/config');
  await page.waitForFunction(() => !document.querySelector('#burnStats').textContent.includes('Loading'));
  check('burn tracker shows', (await page.textContent('#burnStats')).includes('0 tokens burned'), await page.textContent('#burnStats'));
  const astroBtn = page.locator('#burnItems .item', { hasText: 'Astro Alpha' }).locator('button');
  check('burn button priced', (await astroBtn.textContent()).includes('250,000'), await astroBtn.textContent());
  await page.screenshot({ path: path.join(OUT, 'store_burn.png') });

  // first claim fails at the network level, the second gets a proxy's HTML 429 page: stays pending, then succeeds
  let claimNo = 0;
  let pendingAtFailure = null;
  await page.route('**/api/burn', async (r) => {
    claimNo++;
    if (claimNo === 1) { pendingAtFailure = await pending(); return r.abort(); }
    if (claimNo === 2) return r.fulfill({ status: 429, contentType: 'text/html', body: '<html>Too Many Requests</html>' });
    return r.continue();
  });
  await astroBtn.click();
  await waitToast(/unlocked|still confirming|not sent/);
  const t1 = await toastText();
  check('confirm dialog warns burn is permanent', !!confirmText && confirmText.includes('destroyed forever'), confirmText?.split('\n')[0]);
  check('pending burn saved before the claim was sent', pendingAtFailure?.length === 1 && pendingAtFailure[0].itemId === 'excl_astro' && pendingAtFailure[0].lastValidBlockHeight === 1000, JSON.stringify(pendingAtFailure));
  check('network failure and a proxy 429 page are retried, then it unlocks', t1.includes('Astro Alpha unlocked'), t1);
  check('no duplicate claims for the same burn (exactly 3 attempts)', claimNo === 3, String(claimNo));
  await page.unroute('**/api/burn');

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
  await page.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Astro Alpha') && el.textContent.includes('Owned')), null, { timeout: 10000 });
  check('store shows Owned', (await astroBtn.textContent()).includes('Owned'), await astroBtn.textContent());
  check('pending list cleared', (await pending()).length === 0);
  await page.click('#store .back'); await page.click('#storeBtn');
  await page.waitForFunction(() => document.querySelector('#burnStats').textContent.includes('250,000'), null, { timeout: 10000 }).catch(() => {});
  check('burn tracker updated', (await page.textContent('#burnStats')).includes('250,000'), await page.textContent('#burnStats'));
  await page.screenshot({ path: path.join(OUT, 'store_owned.png') });

  // the burn lands, but the RPC only shows it later: never reported as failed, stays pending, unlocks by itself
  sendMode = 'lag';
  await burnBtn('Swamp Shogun').click();
  await waitToast(/still confirming/, 40000);
  const lagSig = sent.at(-1);
  check('late burn: kept pending, not reported as failed', (await pending()).some((x) => x.signature === lagSig), await toastText());
  check('late burn: button shows Confirming and is disabled', (await burnBtn('Swamp Shogun').textContent()).includes('Confirming') && await burnBtn('Swamp Shogun').isDisabled(), await burnBtn('Swamp Shogun').textContent());
  hidden.delete(lagSig); sendMode = 'land';
  await waitToast(/Swamp Shogun unlocked/, 40000);
  check('late burn: unlocked automatically once visible', true);
  check('late burn: pending cleared', (await pending()).length === 0);

  // the wallet returns a signature but the transaction never lands and its blockhash expires: no tokens spent, entry dropped
  sendMode = 'drop';
  const burnedBefore = burnedRaw;
  blockHeight = 2000;
  await burnBtn('Bull Champion').click();
  await waitToast(/never reached Solana/, 40000);
  check('dropped burn: player told no tokens were spent', burnedRaw === burnedBefore, await toastText());
  await page.waitForTimeout(300);
  check('dropped burn: pending cleared, can burn again', (await pending()).length === 0 && (await burnBtn('Bull Champion').textContent()).includes('Burn'), await burnBtn('Bull Champion').textContent());
  sendMode = 'land'; blockHeight = 10;

  // the price changes (or the character is retired) while the confirm dialog is open: checked again, nothing burned
  let profileCalls = 0;
  await page.route('**/api/profile', async (r) => {
    const res = await r.fetch(); const j = await res.json();
    if (++profileCalls >= 2) j.burnPrices.excl_champion += 1; // the check after the dialog sees a new price
    r.fulfill({ response: res, json: j });
  });
  const sentBeforePriceChange = sent.length;
  await burnBtn('Bull Champion').click();
  await waitToast(/no longer available at that price/, 20000);
  check('price changed while the confirm dialog was open: refused, nothing burned', sent.length === sentBeforePriceChange && profileCalls === 2, await toastText());
  await page.unroute('**/api/profile');

  // the character was unlocked elsewhere (another tab) while the confirm dialog was open: refused, nothing burned
  profileCalls = 0;
  await page.route('**/api/profile', async (r) => {
    const res = await r.fetch(); const j = await res.json();
    if (++profileCalls >= 2) j.entitlements.push('card_champion');
    r.fulfill({ response: res, json: j });
  });
  await burnBtn('Bull Champion').click();
  await waitToast(/already own Bull Champion\. Nothing was burned/, 20000);
  check('unlocked elsewhere while the dialog was open: refused, nothing burned', sent.length === sentBeforePriceChange && profileCalls === 2, await toastText());
  await page.unroute('**/api/profile');
  await page.reload(); await page.waitForTimeout(500); // back to the real profile (the faked one said Owned)
  await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
  await page.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Bull Champion') && !el.querySelector('button').disabled), null, { timeout: 10000 });

  // the session ends while the dialog is open (the check after it gets 401): the sign-in prompt stays, nothing burned
  profileCalls = 0;
  await page.route('**/api/profile', async (r) => (++profileCalls >= 2 ? r.fulfill({ status: 401, json: { error: 'login_required' } }) : r.continue()));
  await burnBtn('Bull Champion').click();
  await waitToast(/Session expired/, 20000);
  await page.waitForTimeout(300);
  check('session ended while the dialog was open: sign-in prompt kept, nothing burned', sent.length === sentBeforePriceChange && /Session expired/.test(await toastText()), await toastText());
  await page.unroute('**/api/profile');
  await page.click('#store .back');
  await signIn();
  await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');

  // deck: Astro now available, and only one champion allowed
  await page.click('#store .back'); await page.click('#deckBtn'); await page.waitForTimeout(200);
  const astroRow = page.locator('.row', { hasText: 'Astro Alpha' });
  check('Astro unlocked in deck', !(await astroRow.innerText()).includes('Burn tokens'));
  await page.locator('.row', { hasText: 'HODL Knight' }).locator('.info').click();
  await astroRow.locator('.info').click();
  check('Astro added to deck', (await astroRow.innerText()).includes('✅'));
  await page.locator('.row', { hasText: 'Laser Eyes' }).locator('.info').click();
  await page.locator('.row', { hasText: 'Swamp Shogun' }).locator('.info').click();
  check('only one Champion per deck', (await toastText()).includes('Only 1 Champion') && !(await page.locator('.row', { hasText: 'Swamp Shogun' }).innerText()).includes('✅'), await toastText());
  await page.locator('.row', { hasText: 'Laser Eyes' }).locator('.info').click();

  // a reload in the same tab keeps the session (no new signature)
  await page.reload(); await page.waitForFunction(() => !document.querySelector('#walletBtn').textContent.includes('Connect'), null, { timeout: 5000 }).catch(() => {});
  check('reload keeps you signed in', !(await page.textContent('#walletBtn')).includes('Connect'), await page.textContent('#walletBtn'));
  // after the reload Phantom has no key until connect(): a burn must still reach the wallet (dropped here, so nothing is spent)
  await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
  sendMode = 'drop'; blockHeight = 2000;
  const sentBeforeReloadBurn = sent.length;
  await burnBtn('Bull Champion').click();
  await waitToast(/never reached Solana|Switch Phantom|not sent/, 40000);
  check('burn right after a reload reaches the wallet (Phantom reconnected)', sent.length === sentBeforeReloadBurn + 1 && /never reached Solana/.test(await toastText()), await toastText());
  sendMode = 'land'; blockHeight = 10;
  await page.click('#signOutBtn');
  check('Sign out: signed out, wallet released', (await page.textContent('#walletBtn')).includes('Connect') && await page.evaluate(() => window.phantom.solana.publicKey === null && !sessionStorage.getItem('bitking.session.v1')));
  await page.click('#store .back');
  // a new visit (no session yet): the owned Champion stays in the saved deck; Battle explains what to do
  await page.evaluate(() => sessionStorage.clear());
  await page.reload(); await page.waitForTimeout(400);
  check('reload keeps the Champion in the saved deck', (await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).deck)).includes('astro'));
  await page.click('#battleBtn');
  check('Battle before sign-in explains the locked card', (await toastText()).includes('Connect your wallet to play with Astro Alpha'), await toastText());
  await page.click('#deckBtn'); await page.waitForTimeout(200);
  check('deck shows the Champion as in-deck, needs sign-in', /✅[\s\S]*Connect wallet/.test(await page.locator('.row', { hasText: 'Astro Alpha' }).innerText()));
  await page.click('#deck .back');
  await signIn();
  await page.click('#battleBtn'); await page.waitForTimeout(300);
  check('after sign-in the Champion deck starts a battle', await page.locator('#battle.active').count() === 1);
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForTimeout(400);

  // a plain server restart keeps sessions (signed tokens); resetting the secret ends them
  async function restartServer({ resetSecret }) {
    server.kill(); await new Promise((r) => server.once('exit', r));
    if (resetSecret) fs.rmSync(path.join(dataDir, 'secret'));
    await startServer();
  }
  // the Store's re-read on opening has been answered before the server stops (else the page logs a refused connection)
  const storeOpened = async () => { const reread = page.waitForResponse((r) => r.url().endsWith('/api/profile'), { timeout: 10000 }); await page.click('#storeBtn'); await reread; };
  await signIn();
  await storeOpened(); await page.waitForSelector('#burnItems .item.exclusive');
  await restartServer({ resetSecret: false });
  check('server restart keeps the session', (await page.evaluate(() => fetch('/api/profile', { headers: { authorization: 'Bearer ' + sessionStorage.getItem('bitking.session.v1') } }).then((r) => r.status))) === 200);
  await restartServer({ resetSecret: true });
  const sentBefore = sent.length;
  await burnBtn('Bull Champion').click();
  await waitToast(/Session expired/, 10000);
  check('dead session: nothing signed or burned', sent.length === sentBefore, await toastText());
  check('dead session: store asks to connect again', (await page.textContent('#walletBtn')).includes('Connect'));

  // the session dies WHILE the wallet popup is open (another request gets 401): the sent burn must not be lost
  await page.click('#store .back');
  await signIn();
  await storeOpened(); await page.waitForSelector('#burnItems .item.exclusive');
  await page.waitForSelector('#perks button:has-text("Claim daily")');
  duringSign = async () => {
    await restartServer({ resetSecret: true });
    await page.click('#perks button:has-text("Claim daily")'); // its 401 signs the page out
    await page.waitForFunction(() => /Session expired/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 10000 });
  };
  await burnBtn('Bull Champion').click();
  await waitToast(/Connect that wallet again/, 30000);
  const champSig = sent.at(-1);
  check('session lost during signing: burn kept pending', (await pending()).some((x) => x.signature === champSig && x.wallet === WALLET), await toastText());
  await page.click('#store .back');
  await signIn();
  await waitToast(/Bull Champion unlocked/, 30000);
  check('session lost during signing: unlocked after signing in again', (await pending()).length === 0);

  // a tab whose cached store config still lists a character retired since: the fresh profile has no price, so it is not offered
  await page.route('**/api/config', async (r) => {
    const res = await r.fetch(); const c = await res.json();
    c.burnItems.excl_retired = { name: 'Retired Pups', card: 'pups', priceTokens: 250_000 };
    r.fulfill({ response: res, json: c });
  });
  await page.reload(); await page.waitForTimeout(500);
  await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
  await page.waitForFunction(() => document.querySelector('#walletBtn').textContent.includes('…'), null, { timeout: 5000 }).catch(() => {});
  check('stale config: a retired character is not offered for burning', await page.locator('#burnItems .item', { hasText: 'Moon Pups' }).count() === 0 && await page.locator('#burnItems .item').count() === 4, await page.locator('#burnItems').innerText());
  await page.unroute('**/api/config');

  // a character added by a newer deploy than this tab's game code (unknown card, but priced): skipped, the store still renders
  await page.route('**/api/config', async (r) => {
    const res = await r.fetch(); const c = await res.json();
    c.burnItems.excl_future = { name: 'Future Hero', card: 'future_hero', priceTokens: 250_000 };
    r.fulfill({ response: res, json: c });
  });
  await page.route('**/api/profile', async (r) => {
    const res = await r.fetch(); const j = await res.json();
    if (j.burnPrices) j.burnPrices.excl_future = 250_000;
    r.fulfill({ response: res, json: j });
  });
  const pageErrorsBefore = errors.length;
  await page.reload(); await page.waitForTimeout(500);
  await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
  await page.waitForTimeout(500);
  check('unknown card from a newer deploy: skipped, rest of the store renders', errors.length === pageErrorsBefore && await page.locator('#burnItems .item').count() === 4 && await page.locator('#gemItems .item').count() > 0, JSON.stringify(errors.slice(pageErrorsBefore)));
  await page.unroute('**/api/config'); await page.unroute('**/api/profile');

  // another device: a burn landed but was never claimed there, and this browser has no record of it.
  // Signing in finds it on-chain by its memo and claims it; burns already credited are not claimed again visibly.
  {
    const lostSig = landBurn(5_000n, 'BitKing burn: excl_astro');
    // newer than it: a transaction someone ELSE paid for that only mentions this wallet, with a BitKing memo (spam),
    // and a gem-pack memo, which this burn-only server does not sell
    const fakeSig = encodeB58(crypto.randomBytes(64));
    txs[fakeSig] = structuredClone(txs[lostSig]);
    txs[fakeSig].transaction.message.accountKeys[0] = { pubkey: web3.Keypair.generate().publicKey.toBase58(), signer: true, writable: true, source: 'transaction' };
    txs[fakeSig].transaction.message.instructions.find((i) => i.program === 'spl-memo').parsed = 'BitKing burn: excl_champion';
    const v1Sigs = Array.from({ length: 60 }, () => { // spam in a transaction version this client never sends (the RPC cannot return it)
      const sig = encodeB58(crypto.randomBytes(64));
      txs[sig] = { ...structuredClone(txs[fakeSig]), version: 1 };
      return sig;
    });
    const staleForeign = encodeB58(crypto.randomBytes(64)); // remembered from before, no longer in the scan
    const oldFake = encodeB58(crypto.randomBytes(64)); // remembered by an older version (device-wide list), still in the scan
    txs[oldFake] = structuredClone(txs[fakeSig]);
    const packSig = encodeB58(crypto.randomBytes(64));
    txs[packSig] = structuredClone(txs[lostSig]);
    txs[packSig].transaction.message.instructions.find((i) => i.program === 'spl-memo').parsed = 'BitKing pack: gems_small';
    const claimPosts = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/(burn|purchase)$/.test(r.url())) claimPosts.push(JSON.parse(r.postData()).signature); });
    await page.route('**/api/withdraw-gold', (r) => r.abort(), { times: 1 }); // the gold pull at sign-in fails once
    await page.click('#store .back');
    await page.evaluate((stale) => { sessionStorage.clear(); localStorage.removeItem('bitking.pendingBurns.v1'); localStorage.removeItem('bitking.settledClaims.v1'); localStorage.setItem('bitking.foreignClaims.v1', JSON.stringify(stale)); }, [staleForeign, oldFake]);
    await page.reload(); await page.waitForTimeout(400);
    const gemsBefore = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET].gems;
    const toasts = [];
    await page.exposeFunction('__toastSeen', (t) => toasts.push(t));
    await page.evaluate(() => new MutationObserver(() => window.__toastSeen(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'), { childList: true, characterData: true, subtree: true }));
    await signIn();
    await waitToast(/below the Astro Alpha price: \+55 gems instead/, 30000);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]').length === 0, null, { timeout: 15000 }).catch(() => {});
    const dbNow = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
    check('lost claim from another device: recovered on sign-in and credited', dbNow.usedSignatures[lostSig] === WALLET && dbNow.players[WALLET].gems === gemsBefore + 55 && (await pending()).length === 0, `gems ${gemsBefore} -> ${dbNow.players[WALLET].gems}`);
    check('recovery: already-credited burns claimed again silently', !toasts.some((t) => /Already credited/.test(t)) && (await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.settledClaims.v1') || '[]').length)) === 4, JSON.stringify(toasts));
    const foreignNow = await page.evaluate((w) => JSON.parse(localStorage.getItem('bitking.foreignClaims.v1.' + w) || '[]'), WALLET);
    check('recovery ignores a memo transaction the wallet did not pay for (remembered for this wallet, never claimed)', !claimPosts.includes(fakeSig) && foreignNow.includes(fakeSig), JSON.stringify(claimPosts.length));
    check('the device-wide list of older versions is folded into the wallet list once (its fakes are not looked up again)', foreignNow.includes(oldFake) && !txLookups.includes(oldFake) && !claimPosts.includes(oldFake) && await page.evaluate(() => localStorage.getItem('bitking.foreignClaims.v1')) === null);
    check('recovery files transactions of a version it cannot read as not ours (they cannot block real claims)', v1Sigs.every((x) => foreignNow.includes(x)) && v1Sigs.every((x) => !claimPosts.includes(x)), `${v1Sigs.filter((x) => foreignNow.includes(x)).length}/60`);
    check('recovery forgets fakes only once the scan no longer reaches them', !foreignNow.includes(staleForeign) && foreignNow.includes(fakeSig));
    check('recovery skips gem-pack memos on a burn-only server', !claimPosts.includes(packSig) && !(await pending()).some((x) => x.signature === packSig));
    check('a failed gold pull at sign-in does not undo the sign-in or skip recovery', !(await page.textContent('#walletBtn')).includes('Connect'));
  }

  // claims saved on this device are retried right after sign-in, even while the chain scan is slow
  {
    const sig = landBurn(40_000n, 'BitKing burn: excl_shogun');
    await page.evaluate(() => sessionStorage.clear());
    await page.reload(); await page.waitForTimeout(400);
    await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_shogun', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
    sigsDelay = 12_000;
    await signIn();
    const t0 = Date.now();
    await waitToast(/below the Swamp Shogun price: \+440 gems instead/, 8_000).catch(() => {});
    check('slow chain scan: the saved claim settles right after sign-in', /Swamp Shogun/.test(await toastText()) && Date.now() - t0 < 8_000, await toastText());
    sigsDelay = 0;
  }

  // two tabs: gold bought in one tab must survive a change made in the other (it once wrote back its old copy)
  {
    const tab2 = await page.context().newPage();
    await tab2.goto(`http://127.0.0.1:${port}/`); await tab2.waitForTimeout(400);
    await tab2.click('#deckBtn'); await tab2.waitForTimeout(200);
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    const goldBefore = await gold();
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await waitToast(/Purchased/, 10_000);
    const up = tab2.locator('.row', { hasText: 'HODL Knight' }).locator('button');
    const cost = Number((await up.textContent()).replace(/\D/g, ''));
    await up.click(); await tab2.waitForTimeout(200);
    check('two tabs: gold bought in one tab survives an upgrade in the other', await gold() === goldBefore + 1000 - cost, `${goldBefore} + 1000 - ${cost} -> ${await gold()}`);

    // the other tab runs a newer version of the game and saves a deck with a card this tab does not know
    await page.click('#store .back'); await page.click('#deckBtn'); await page.waitForTimeout(200);
    const errorsBefore = errors.length;
    const deckBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).deck);
    await tab2.evaluate(() => { const v = JSON.parse(localStorage.getItem('bitking.save.v1')); v.deck = [...v.deck.slice(0, 7), 'future_hero']; localStorage.setItem('bitking.save.v1', JSON.stringify(v)); });
    await page.waitForTimeout(300);
    await page.click('#deck .back'); await page.click('#battleBtn'); await page.waitForTimeout(200);
    check('a deck saved by a newer version in another tab: no crash, Battle says to reload or remove it', errors.length === errorsBefore && /does not know\. Reload the page, or remove it in Deck/.test(await toastText()) && await page.locator('#battle.active').count() === 0, `${JSON.stringify(errors.slice(errorsBefore))} ${await toastText()}`);
    // after an update removed a card, a reload does not help: the Deck screen shows it and a tap removes it
    await page.click('#deckBtn'); await page.waitForTimeout(200);
    const unknown = page.locator('#deckList .row.unknown');
    const shownUnknown = await unknown.count();
    await unknown.locator('.info').click(); await page.waitForTimeout(200);
    const deckNow = await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).deck);
    check('an unknown card in the deck is listed in Deck and a tap removes it', shownUnknown === 1 && !deckNow.includes('future_hero') && deckNow.length === 7 && await unknown.count() === 0, JSON.stringify(deckNow));
    await page.click('#deck .back');
    await tab2.evaluate((d) => { const v = JSON.parse(localStorage.getItem('bitking.save.v1')); v.deck = d; localStorage.setItem('bitking.save.v1', JSON.stringify(v)); }, deckBefore);
    await tab2.close();
    await page.waitForTimeout(200);
  }

  // the reply to a gold pull is lost (reload, dropped connection): the server already moved the gold, so the next pull
  // (same pull id) must return it again
  {
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    const before = await gold();
    await page.route('**/api/withdraw-gold', async (r) => { await r.fetch(); r.abort(); }, { times: 1 }); // reaches the server, reply lost
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await page.waitForTimeout(800);
    const afterLoss = await gold();
    check('a lost gold-pull reply: the purchase is still reported as done', /Purchased! Your gold arrives/.test(await toastText()), await toastText());
    await page.click('#signOutBtn'); await page.click('#store .back');
    await signIn(); await page.waitForTimeout(500); // sign-in pulls gold
    check('a lost gold-pull reply: the gold arrives with the next pull', afterLoss === before && await gold() === before + 1000, `${before} -> ${afterLoss} -> ${await gold()}`);
  }

  // two pulls with the same id, replies out of order: the first (0 gold, nothing recorded) must not use the id up. (Pulls
  // take turns, so the second waits for the first; here the first is held until the second is sent, so the second goes
  // ahead once its wait runs out.)
  {
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    const before = await gold();
    let releaseFirst; const firstHeld = new Promise((r) => (releaseFirst = r));
    let n = 0;
    await page.route('**/api/withdraw-gold', async (r) => {
      const res = await r.fetch(); // reaches the server now
      if (++n === 1) { await firstHeld; return r.fulfill({ response: res }); } // the 0-gold reply, delayed
      releaseFirst(); await new Promise((x) => setTimeout(x, 300)); return r.fulfill({ response: res }); // the 1000-gold one lands after it
    });
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.locator('#gemItems .item', { hasText: 'Golden Bull' }).locator('button').click(); // no gold in it: its pull moves 0
    await page.waitForTimeout(1200); // the store takes the next purchase a second after a tap
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, before + 1000, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(500);
    check('two gold pulls sharing an id, replies out of order: the gold still arrives', n === 2 && await gold() === before + 1000, `${n} pulls, ${before} -> ${await gold()}`);
    await page.unroute('**/api/withdraw-gold');
    await page.click('#store .back');
  }

  // a gem-store price changed after this tab loaded the store: the server refuses it, nothing is charged, the new price shows
  {
    let stale = true, holdRefetch = null;
    await page.route('**/api/config', async (r) => {
      if (!stale) { await holdRefetch; return r.continue(); }
      stale = false;
      const res = await r.fetch(); const j = await res.json();
      j.gemItems.gold_chest.cost -= 1; // what this tab believes
      await r.fulfill({ response: res, json: j });
    });
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    const gemsBefore = await page.evaluate(() => document.querySelector('#gemPill')?.textContent);
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    const shown = await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).innerText();
    let releaseRefetch; holdRefetch = new Promise((x) => { releaseRefetch = x; }); // the new config arrives late
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await page.waitForTimeout(800); // refused: the tab is fetching the new offer
    await page.click('#store .back'); await page.click('#storeBtn'); // the Store drawn again meanwhile
    const meanwhile = { items: await page.locator('#gemItems .item').count(), offline: /Store server offline/.test(await page.textContent('#perks')) };
    releaseRefetch();
    await waitToast(/This offer just changed/, 8000);
    check('the store config is kept while the new offer loads: the Store drawn meanwhile still shows its items', meanwhile.items > 0 && !meanwhile.offline, JSON.stringify(meanwhile));
    check('a toast does not swallow taps on what is under it', await page.evaluate(() => { const t = document.querySelector('#toast'), r = t.getBoundingClientRect(); return !t.classList.contains('hidden') && r.width > 0 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== t; }));
    const after = await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).innerText();
    check('a gem-store price changed since the tab loaded: refused, nothing charged, new price shown', /49 💎/.test(shown) && /50 💎/.test(after) && gemsBefore === await page.evaluate(() => document.querySelector('#gemPill')?.textContent), `${shown.replace(/\s+/g, ' ')} -> ${after.replace(/\s+/g, ' ')}`);
    await page.unroute('**/api/config');
    await page.click('#store .back');
  }

  // a double tap on a gem-store item buys it once
  {
    const spends = [], onReq = (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/spend')) spends.push(1); };
    page.on('request', onReq);
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    // two taps 150 ms apart, each on the button as it is at that moment (the store redraws while a purchase runs):
    // force skips Playwright's wait for an enabled button, so the second tap lands like a human's would
    const chest = page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button');
    await chest.click({ force: true });
    await page.waitForTimeout(150); // a human double tap: the reply may already be back
    await chest.click({ force: true });
    await waitToast(/Purchased/, 10000); await page.waitForTimeout(1200);
    page.off('request', onReq);
    check('a double tap on a gem-store item buys it once', spends.length === 1, `${spends.length} purchases`);
    await page.click('#store .back');
  }

  // the reply to a gem purchase is lost after the server completed it: the player is told to check, and the gem count
  // and gold are fetched again (no 'failed' purchase that invites a second one)
  {
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    const goldBefore = await gold();
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    await page.route('**/api/spend', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await waitToast(/Connection lost\. Check your gems and gold/, 10000); await page.waitForTimeout(500);
    const serverGems = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET].gems;
    const pill = await page.textContent('#gemPill2');
    check('a lost reply to a gem purchase: told to check, and the gem count and gold match the server', pill.includes(String(serverGems)) && await gold() === goldBefore + 1000, `${pill} vs server ${serverGems}, gold ${goldBefore} -> ${await gold()}`);
    await page.waitForTimeout(1000);
    await page.click('#store .back');
  }

  // a second purchase while the first one's gold-pull reply is still on its way: both purchases' gold arrives
  {
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    { // gems for two more chests: a duplicate burn sent from another device, refunded in gems
      const sig = landBurn(10_000n, 'BitKing burn: excl_astro');
      await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
      await page.click('#storeBtn'); await waitToast(/\+110 gems/, 20000); await page.click('#store .back');
    }
    const before = await gold();
    let n = 0;
    await page.route('**/api/withdraw-gold', async (r) => { const res = await r.fetch(); if (++n === 1) await new Promise((x) => setTimeout(x, 2500)); await r.fulfill({ response: res }); });
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    const chest = page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button');
    await chest.click();
    await page.waitForTimeout(1200);
    await chest.click();
    await page.waitForTimeout(4000);
    const left = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET].gold;
    check('a second purchase while the first gold pull is slow: the gold of both arrives', await gold() === before + 2000 && left === 0, `${before} -> ${await gold()}, ${left} left on the server, ${n} pulls`);
    const gemsNow = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET].gems, pill = await page.textContent('#gemPill2');
    check('...and the slow pull\'s older reply does not take the gem count back', pill === `💎 ${gemsNow}` && await chest.isDisabled() === gemsNow < 50, `${pill} vs server ${gemsNow}, Gold Chest ${await chest.isDisabled() ? 'disabled' : 'enabled'}`);
    await page.unroute('**/api/withdraw-gold');
    await page.click('#store .back');
  }

  // a tab whose gem count is behind the server (spent in another tab) buys: refused, and the real count is fetched
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    // another tab spends the gems down below a Gold Chest (its gold is pulled by this tab's reload below)
    await page.evaluate(async () => {
      const t = sessionStorage.getItem('bitking.session.v1'), buy = () => fetch('/api/spend', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }) });
      while ((await buy()).ok);
    });
    { // opening the Store reads the profile again: it shows the gems the server has now
      const menuPill = await page.textContent('#gemPill');
      await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
      await page.waitForFunction((g) => document.querySelector('#gemPill2')?.textContent === `💎 ${g}`, server().gems, { timeout: 5000 }).catch(() => {});
      check('gems spent in another tab: opening the Store shows the count the server has now', menuPill !== `💎 ${server().gems}` && await page.textContent('#gemPill2') === `💎 ${server().gems}`, `menu ${menuPill}, store ${await page.textContent('#gemPill2')}, server ${server().gems}`);
      await page.click('#store .back');
    }
    // the other tab spends after this tab's Store was opened (its re-read on opening is faked too)
    const stale = /\/api\/(profile|withdraw-gold)$/;
    await page.route(stale, async (r) => { const res = await r.fetch(); const j = await res.json(); (j.profile ?? j).gems = 500; await r.fulfill({ response: res, json: j }); });
    await page.reload(); await page.waitForFunction(() => document.querySelector('#gemPill')?.textContent === '💎 500', null, { timeout: 10000 });
    await page.waitForTimeout(800); // the restored session's gold pull (also faked) has answered
    const reread = page.waitForResponse((r) => r.url().endsWith('/api/profile'), { timeout: 10000 }).catch(() => {});
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await reread; await page.waitForTimeout(200);
    await page.unroute(stale);
    const chest = page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button');
    const had = server().gems;
    await chest.click();
    await waitToast(/not_enough_gems/, 10000);
    await page.waitForFunction((g) => document.querySelector('#gemPill2')?.textContent === `💎 ${g}`, had, { timeout: 5000 }).catch(() => {});
    check('a purchase refused because this tab was behind: the real gem count is fetched', had < 50 && server().gems === had && await page.textContent('#gemPill2') === `💎 ${had}` && await chest.isDisabled(), `server ${had}, pill ${await page.textContent('#gemPill2')}, Gold Chest ${await chest.isDisabled() ? 'disabled' : 'enabled'}`);
    await page.waitForTimeout(1000);
    await page.click('#store .back');
  }

  // the server cannot read the holder balance: tier, balance and bonus are shown as unknown, not as zero
  {
    const noBalance = /\/api\/(profile|login|withdraw-gold)$/;
    await page.route(noBalance, async (r) => {
      const res = await r.fetch(); const j = await res.json();
      Object.assign(j.profile ?? j, { balance: 0, balanceError: 'balance_unavailable', tier: 'Peasant', gemMultiplier: 1, canClaimDaily: false, dailyGems: 0 }); // as profileFor answers then
      await r.fulfill({ response: res, json: j });
    });
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    const menuTier = await page.textContent('#tierBox');
    await page.click('#storeBtn'); await page.waitForSelector('#tokenItems .item');
    const perk = await page.textContent('#perks'), pack = await page.locator('#tokenItems .item').first().innerText();
    const highlighted = await page.locator('#tierTable tr[style]').count();
    check('balance unavailable: menu and store say so instead of showing Peasant / balance 0 / +0%', /balance unavailable/.test(menuTier) && !/Peasant/.test(menuTier) && /balance unavailable/.test(perk) && !/Peasant|balance 0/.test(perk) && /your tier bonus/.test(pack) && highlighted === 0, `${menuTier} | ${perk.slice(0, 120)} | ${pack.replace(/\s+/g, ' ')} | ${highlighted} tier rows highlighted`);
    await page.click('#signOutBtn'); await page.click('#store .back');
    await signIn();
    const signedIn = await toastText();
    check('balance unavailable at sign-in: the toast does not name the lowest tier', /tier unknown/.test(signedIn) && !/Peasant/.test(signedIn), signedIn);
    await page.unroute(noBalance);
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
  }

  // every Store opening reads the profile again: let the per-wallet limit (60 a minute) start afresh before the claims
  await page.waitForTimeout(61_000);

  // the reply to a daily claim is lost after the server credited it: the player is told, and the gems are fetched again
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    const daily = page.locator('#perks button', { hasText: 'Claim daily' });
    await daily.waitFor({ timeout: 10000 });
    const before = server().gems;
    { // the server could not read the token balance: a clear refusal (nothing credited), not "no clear answer"
      await page.route('**/api/claim', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.fulfill({ status: 503, json: { error: 'balance_unavailable' } }); }, { times: 1 });
      await daily.click();
      await page.click('#store .back'); await page.click('#storeBtn'); // the Store is drawn again while the claim is on its way
      await waitToast(/token balance cannot be read right now/, 10000).catch(() => {});
      await page.waitForTimeout(200);
      const usable = await daily.count() === 1 && !(await daily.isDisabled());
      check('a daily claim refused because the token balance cannot be read: told so, the offer stays and can be tapped again', /token balance cannot be read right now\. Try again in a minute/.test(await toastText()) && server().gems === before && usable, `toast "${await toastText()}", ${await daily.count()} claim buttons, ${usable ? 'usable' : 'not usable'}`);
    }
    { // first a gateway's error page (the request never reached the server): told to check, and the profile is read again
      const reads = [], onReq = (r) => { if (r.method() === 'GET' && r.url().endsWith('/api/profile')) reads.push(1); };
      await page.route('**/api/claim', (r) => r.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>502 Bad Gateway</body></html>' }), { times: 1 });
      page.on('request', onReq);
      await daily.click();
      await waitToast(/No clear answer from the store\. Check your gems before claiming again/, 10000); await page.waitForTimeout(500);
      page.off('request', onReq);
      check('a 502 page instead of the claim reply: told to check, and the profile is read again', reads.length > 0 && server().gems === before && await daily.count() === 1, `${reads.length} profile reads, toast "${await toastText()}"`);
    }
    { // a 200 page from a captive portal (the request never reached the server): not "Claimed!", the offer stays
      await page.route('**/api/claim', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in to the Wi-Fi</body></html>' }), { times: 1 });
      await daily.click();
      await waitToast(/Check your gems before claiming again|Claimed!/, 10000).catch(() => {}); await page.waitForTimeout(500);
      check('a captive-portal page instead of the claim reply: not reported as claimed, the offer stays', /No clear answer from the store\. Check your gems before claiming again/.test(await toastText()) && server().gems === before && await daily.count() === 1 && !(await daily.isDisabled()),
        `toast "${await toastText()}", server ${before} -> ${server().gems}, ${await daily.count()} claim buttons`);
    }
    await page.route('**/api/claim', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await daily.click();
    await waitToast(/Connection lost\. Check your gems before claiming again/, 10000);
    await page.waitForFunction((g) => document.querySelector('#gemPill2')?.textContent === `💎 ${g}`, server().gems, { timeout: 5000 }).catch(() => {});
    check('a lost reply to a daily claim: told to check, and the gems and the claim button match the server', server().gems > before && await page.textContent('#gemPill2') === `💎 ${server().gems}` && await daily.count() === 0, `server ${before} -> ${server().gems}, pill ${await page.textContent('#gemPill2')}, ${await daily.count()} claim buttons`);
    await page.click('#store .back');
  }

  // a tab that still offers the daily claim after another tab took it: refused, and the offer goes away
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const stale = /\/api\/(profile|withdraw-gold)$/;
    await page.route(stale, async (r) => { const res = await r.fetch(); const j = await res.json(); Object.assign(j.profile ?? j, { canClaimDaily: true }); await r.fulfill({ response: res, json: j }); });
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    await page.waitForTimeout(800); // the restored session's gold pull (also faked) has answered
    // the other tab claims after this tab's Store was opened (its re-reads on opening are faked too)
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    const daily = page.locator('#perks button', { hasText: 'Claim daily' });
    await daily.waitFor({ timeout: 10000 });
    const had = server().gems;
    let claimReqs = 0; // a double tap while the first claim is on its way sends one claim, also after the Store was redrawn
    await page.route('**/api/claim', async (r) => { claimReqs++; await new Promise((x) => setTimeout(x, 3000)); await r.continue(); });
    await daily.click({ force: true }); await page.waitForTimeout(100); await daily.click({ force: true });
    const reread = page.waitForResponse((r) => r.url().endsWith('/api/profile'), { timeout: 10000 }).catch(() => {});
    await page.click('#store .back'); await page.click('#storeBtn'); await reread; await daily.waitFor({ timeout: 1000 }).catch(() => {});
    const redrawnDisabled = await daily.isDisabled().catch(() => null);
    await daily.click({ force: true, timeout: 1000 }).catch(() => {});
    await page.unroute(stale); // before the refusal: the re-read after it gets the real profile
    await waitToast(/not_eligible/, 10000);
    await page.waitForFunction(() => ![...document.querySelectorAll('#perks button')].some((b) => b.textContent.includes('Claim daily')), null, { timeout: 5000 }).catch(() => {});
    await page.unroute('**/api/claim');
    check('a daily claim already taken in another tab: refused, and the offer goes away', server().gems === had && await daily.count() === 0 && await page.textContent('#gemPill2') === `💎 ${had}`, `${await daily.count()} claim buttons, pill ${await page.textContent('#gemPill2')}, server ${had}`);
    check('a double tap on the daily claim (also on the button drawn again meanwhile): one claim sent', claimReqs === 1 && redrawnDisabled === true, `${claimReqs} claims, redrawn button ${redrawnDisabled ? 'disabled' : 'enabled'}`);
    await page.click('#store .back');
  }

  // a reload while a Gold Chest purchase is on its way (the server completed it): the restored session brings the gold
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    { // gems for one more chest: a duplicate burn sent from another device, refunded in gems
      const sig = landBurn(10_000n, 'BitKing burn: excl_astro');
      await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
      await page.click('#storeBtn'); await waitToast(/\+110 gems/, 20000); await page.click('#store .back');
    }
    { // a 200 page from a captive portal instead of the purchase reply (the request never reached the server): not "Purchased!"
      const goldNow = await gold(), gemsNow = server().gems;
      await page.route('**/api/spend', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in to the Wi-Fi</body></html>' }), { times: 1 });
      await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
      await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
      await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
      await waitToast(/before buying again|Purchased/, 10000).catch(() => {}); await page.waitForTimeout(300);
      check('a captive-portal page instead of the purchase reply: not reported as bought, nothing charged', /No clear answer from the store\. Check your gems and gold before buying again/.test(await toastText()) && server().gems === gemsNow && await gold() === goldNow && await page.textContent('#gemPill2') === `💎 ${gemsNow}`,
        `toast "${await toastText()}", gems ${gemsNow} -> ${server().gems} (pill ${await page.textContent('#gemPill2')}), gold ${goldNow} -> ${await gold()}`);
      await page.waitForTimeout(1000); // the store takes the next purchase a second after a tap
      // bought, but a captive-portal page answers the gold pull: "arrives with the next pull" (not plain "Purchased!"), and it does
      await page.route('**/api/withdraw-gold', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in to the Wi-Fi</body></html>' }), { times: 1 });
      await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
      await waitToast(/Purchased/, 10000).catch(() => {}); await page.waitForTimeout(300);
      const pullToast = await toastText(), goldThen = await gold(), onServer = server().gold;
      await page.click('#store .back');
      await page.reload();
      await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, goldNow + 1000, { timeout: 10000 }).catch(() => {});
      check('a captive-portal page instead of the gold-pull reply: bought, the gold arrives with the next pull', /Purchased! Your gold arrives with the next/.test(pullToast) && goldThen === goldNow && onServer === 1000 && await gold() === goldNow + 1000 && server().gold === 0,
        `toast "${pullToast}", gold ${goldNow} -> ${goldThen} (server ${onServer}) -> ${await gold()} after a reload (server ${server().gold})`);
    }
    const before = await gold(), gemsBefore = server().gems;
    await page.route('**/api/spend', async (r) => { await r.fetch(); /* the reply never arrives */ });
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    for (let i = 0; i < 50 && server().gold === 0; i++) await page.waitForTimeout(100); // the server completed the purchase
    await page.unroute('**/api/spend');
    await page.reload();
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, before + 1000, { timeout: 10000 }).catch(() => {});
    check('a reload while a gem purchase is on its way: the restored session brings its gold', server().gems === gemsBefore - 50 && await gold() === before + 1000 && server().gold === 0, `gems ${gemsBefore} -> ${server().gems}, gold ${before} -> ${await gold()}, ${server().gold} left on the server`);
  }

  // two tabs restore the session at the same moment and both pull gold bought on another device: it arrives once
  // (they once made different pull ids, and the one holding the gold took it for "applied by the other tab")
  await page.waitForTimeout(61_000); // the per-wallet limit (60 a minute) starts afresh: these blocks make many requests
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    { // gems for three more chests: a duplicate burn sent from another device, refunded in gems
      const sig = landBurn(20_000n, 'BitKing burn: excl_astro');
      await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
      await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
      await page.click('#storeBtn'); await waitToast(/\+2\d\d gems/, 20000); await page.click('#store .back');
    }
    const token = await page.evaluate(() => sessionStorage.getItem('bitking.session.v1'));
    const tabB = await page.context().newPage();
    await tabB.goto(`http://127.0.0.1:${port}/`); await tabB.evaluate((t) => sessionStorage.setItem('bitking.session.v1', t), token);
    const bought = await fetch(`http://127.0.0.1:${port}/api/spend`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }) });
    const before = await gold();
    let release; const gate = new Promise((x) => { release = x; }); let held = 0;
    const hold = async (r) => { held++; await gate; await r.continue(); }; // both restores answer in the same moment
    await page.route('**/api/profile', hold); await tabB.route('**/api/profile', hold);
    const ids = [], onReq = (r) => { if (r.url().endsWith('/api/withdraw-gold')) ids.push(JSON.parse(r.postData()).id); };
    page.on('request', onReq); tabB.on('request', onReq);
    const pullAt = []; let firstSent = 0; // the first pull is held a while: the other tab's pull must wait for it
    const turns = async (r) => { if (pullAt.push(Date.now()) === 1) { await new Promise((x) => setTimeout(x, 1500)); firstSent = Date.now(); } await r.continue(); };
    await page.route('**/api/withdraw-gold', turns); await tabB.route('**/api/withdraw-gold', turns);
    await Promise.all([page.reload(), tabB.reload()]);
    for (let i = 0; i < 100 && held < 2; i++) await page.waitForTimeout(50);
    const released = Date.now();
    release();
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, before + 1000, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500); // a second credit would have landed by now
    page.off('request', onReq); tabB.off('request', onReq);
    await page.unroute('**/api/profile'); await tabB.unroute('**/api/profile');
    await page.unroute('**/api/withdraw-gold'); await tabB.unroute('**/api/withdraw-gold');
    check('two tabs pull gold bought elsewhere at the same moment: it arrives once', bought.ok && held >= 2 && await gold() === before + 1000 && server().gold === 0,
      `bought ${bought.status}, ${held} held restores, ${ids.length} pulls (${new Set(ids).size} ids), gold ${before} -> ${await gold()}, ${server().gold} left on the server`);
    check('two tabs pulling at the same moment take turns: the second pull is sent only after the first one went through', pullAt.length >= 2 && pullAt[0] - released < 1000 && pullAt[1] >= firstSent,
      `${pullAt.length} pulls, the first ${pullAt[0] - released} ms after both restores were answered, the second ${pullAt[1] - pullAt[0]} ms after it (the first was held 1500 ms)`);

    // the same, and the first pull's reply is lost (it reached the server) while the device keeps the other pull's id:
    // the tabs take turns, so the second waits and pulls with the first one's id, which brings the gold
    const bought2 = await fetch(`http://127.0.0.1:${port}/api/spend`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }) });
    const before2 = await gold();
    let first = null, firstDone; const firstReached = new Promise((x) => { firstDone = x; });
    const pullRoute = (tab) => async (r) => {
      const id = JSON.parse(r.request().postData()).id;
      if (first === null) { first = id; await r.fetch(); firstDone(); return r.abort(); } // reached the server, reply lost
      await firstReached;
      await tab.evaluate(({ w, id }) => localStorage.setItem(`bitking.goldPull.v1.${w}`, id), { w: WALLET, id }); // the id the device keeps
      return r.continue();
    };
    await page.route('**/api/withdraw-gold', pullRoute(page)); await tabB.route('**/api/withdraw-gold', pullRoute(tabB));
    let release2; const gate2 = new Promise((x) => { release2 = x; }); let held2 = 0;
    const hold2 = async (r) => { held2++; await gate2; await r.continue(); };
    await page.route('**/api/profile', hold2); await tabB.route('**/api/profile', hold2);
    await Promise.all([page.reload(), tabB.reload()]);
    for (let i = 0; i < 100 && held2 < 2; i++) await page.waitForTimeout(50);
    release2();
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, before2 + 1000, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await page.unroute('**/api/profile'); await tabB.unroute('**/api/profile');
    await page.unroute('**/api/withdraw-gold'); await tabB.unroute('**/api/withdraw-gold');
    check('a pull whose reply is lost while another tab pulls too: the other tab waits its turn and brings the gold', bought2.ok && held2 >= 2 && first !== null && await gold() === before2 + 1000 && server().gold === 0,
      `bought ${bought2.status}, gold ${before2} -> ${await gold()}, ${server().gold} left on the server`);
    await tabB.close();

    // the save holds a pull's gold but the id was not removed yet (the tab closed in between): the next pull gets the same
    // gold again from the server, and the save's record keeps it from being added twice
    const before3 = await gold();
    await page.evaluate(({ w, id }) => localStorage.setItem(`bitking.goldPull.v1.${w}`, id), { w: WALLET, id: first });
    const replays = []; const onPull = async (res) => { if (res.url().endsWith('/api/withdraw-gold')) replays.push((await res.json().catch(() => ({}))).gold); };
    page.on('response', onPull);
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    page.off('response', onPull);
    const keyLeft = await page.evaluate((w) => localStorage.getItem(`bitking.goldPull.v1.${w}`), WALLET);
    check('a pull id whose gold the save already holds: the server returns it again, and it is not added twice', replays[0] === 1000 && await gold() === before3 && keyLeft !== first,
      `replies ${JSON.stringify(replays)}, gold ${before3} -> ${await gold()}, id ${keyLeft === first ? 'still kept' : 'gone'}`);

    // another tab put its own pull id in place while this tab's pull was on its way (the key is shared): the gold this
    // pull brings is still added, once, and the other tab's id stays for its own pull
    const bought4 = await fetch(`http://127.0.0.1:${port}/api/spend`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ itemId: 'gold_chest', cost: 50, grants: { gold: 1000 } }) });
    const before4 = await gold();
    await page.route('**/api/withdraw-gold', async (r) => {
      const res = await r.fetch(); // the server moved the gold
      await page.evaluate((w) => localStorage.setItem(`bitking.goldPull.v1.${w}`, 'other-tab-id'), WALLET);
      await r.fulfill({ response: res });
    }, { times: 1 });
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    await page.waitForFunction((g) => JSON.parse(localStorage.getItem('bitking.save.v1')).gold === g, before4 + 1000, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1000);
    const keyNow = await page.evaluate((w) => localStorage.getItem(`bitking.goldPull.v1.${w}`), WALLET);
    check('another tab replaced the pull id while this pull was on its way: the gold is still added, once', bought4.ok && await gold() === before4 + 1000 && server().gold === 0 && keyNow === 'other-tab-id',
      `bought ${bought4.status}, gold ${before4} -> ${await gold()}, ${server().gold} left on the server, key ${keyNow}`);
    await page.evaluate((w) => localStorage.removeItem(`bitking.goldPull.v1.${w}`), WALLET);
  }
  await page.waitForTimeout(61_000);

  // a double tap on a Deck upgrade buys one level (its second tap lands on the redrawn button for the next level)
  {
    await page.click('#deckBtn'); await page.waitForTimeout(200);
    const save0 = await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')));
    const btn = page.locator('#deckList .row', { hasText: 'Swamp Sniper' }).locator('button', { hasText: '⬆' });
    const cost = Number((await btn.textContent()).replace(/\D/g, ''));
    await btn.scrollIntoViewIfNeeded();
    const box = await btn.boundingBox();
    const other = page.locator('#deckList .row', { hasText: 'HODL Knight' }).locator('button', { hasText: '⬆' });
    const costK = Number((await other.textContent()).replace(/\D/g, ''));
    const t0 = Date.now();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    // another card's upgrade right after (inside the double-tap guard time): its own tap, so it is bought
    await page.waitForTimeout(250);
    await other.click();
    const tapped = Date.now() - t0;
    await page.waitForTimeout(300);
    const save1 = await page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')));
    const lvl0 = save0.levels.sniper || 1, lvl1 = save1.levels.sniper || 1, k0 = save0.levels.knight || 1, k1 = save1.levels.knight || 1;
    check('a double tap on a Deck upgrade buys one level', save0.gold >= 2 * cost + costK && lvl1 === lvl0 + 1, `level ${lvl0} -> ${lvl1} (one level costs ${cost})`);
    check('another card upgraded right after a Deck upgrade is bought too (the double-tap guard is per card)', tapped < 1000 && k1 === k0 + 1 && save1.gold === save0.gold - cost - costK,
      `tapped ${tapped} ms later, HODL Knight ${k0} -> ${k1}, gold ${save0.gold} -> ${save1.gold} (${cost} + ${costK})`);
    await page.click('#deck .back');
  }

  // another tab unlocked a Champion that this tab's profile does not list yet: this tab asks the server again instead of
  // showing it locked in Deck or refusing the battle
  {
    const tok = await page.evaluate(() => sessionStorage.getItem('bitking.session.v1'));
    const setDeck = (deck) => page.evaluate((deck) => { const s = JSON.parse(localStorage.getItem('bitking.save.v1')); s.deck = deck; localStorage.setItem('bitking.save.v1', JSON.stringify(s)); }, deck);
    const BASE = ['knight', 'archers', 'golem', 'swarm', 'mage', 'cannon', 'fireball', 'bolt'], WITH_ASTRO = [...BASE.slice(0, 7), 'astro'];
    const staleTab = async () => { // a tab whose profile was read before the unlock
      const tab = await page.context().newPage();
      const stale = /\/api\/(profile|withdraw-gold)$/;
      await tab.route(stale, async (r) => { const res = await r.fetch(); const j = await res.json(); const pr = j.profile ?? j; pr.entitlements = pr.entitlements.filter((e) => e !== 'card_astro'); await r.fulfill({ response: res, json: j }); });
      await tab.goto(`http://127.0.0.1:${port}/`);
      await tab.evaluate((t) => sessionStorage.setItem('bitking.session.v1', t), tok);
      await tab.reload(); await tab.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
      await tab.waitForTimeout(800); // the restored session's gold pull (also faked) has answered
      await tab.unroute(stale);
      return tab;
    };
    const owns = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET].entitlements.includes('card_astro');
    await setDeck(BASE);
    const tab2 = await staleTab();
    await tab2.click('#deckBtn'); await tab2.waitForSelector('#deckList .row');
    const astroRow = () => tab2.locator('#deckList .row', { hasText: 'Astro Alpha' }).innerText();
    const lockedBefore = (await astroRow()).includes('🔒');
    await setDeck(WITH_ASTRO); // the other tab puts the new Champion in the shared deck
    await tab2.waitForFunction(() => ![...document.querySelectorAll('#deckList .row')].find((r) => r.textContent.includes('Astro Alpha'))?.textContent.includes('🔒'), null, { timeout: 5000 }).catch(() => {});
    check('a Champion unlocked and put in the deck in another tab: shown as owned here too', owns && lockedBefore && !(await astroRow()).includes('🔒'), `${lockedBefore ? 'locked' : 'owned'} -> ${(await astroRow()).includes('🔒') ? 'locked' : 'owned'}`);
    await tab2.close();
    const tab3 = await staleTab(); // the deck already held the Champion when this tab read its profile
    await tab3.click('#battleBtn');
    await tab3.waitForSelector('#battle.active', { timeout: 10000 }).catch(() => {});
    check('a deck with a Champion unlocked in another tab: the battle starts', await tab3.locator('#battle.active').count() === 1, await tab3.textContent('#toast'));
    await tab3.close();
    await setDeck(BASE);
  }

  // the checks above sent many requests for this wallet: one more request there (e.g. a second claim) would make the next
  // purchase's gold pull hit the per-minute limit, so let it start afresh
  await page.waitForTimeout(61_000);

  // a claim the server credits slowly while a purchase sent after it is answered first: the credit still shows (replies
  // are ordered by the server's revision, not by when they were sent)
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const sig = landBurn(10_000n, 'BitKing burn: excl_astro'); // a duplicate burn from another device: refunded in gems
    await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
    serverTxDelay = 3000; // the server's lookup of that burn is slow
    const claimed = page.waitForResponse((r) => r.url().endsWith('/api/burn'), { timeout: 20000 });
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item'); // opening the store sends the claim
    await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click(); // sent later, answered first
    await waitToast(/Purchased/, 10000);
    await claimed; await waitToast(/\+110 gems/, 10000).catch(() => {});
    serverTxDelay = 0;
    await page.waitForTimeout(500);
    const pill = await page.textContent('#gemPill2');
    check('a claim credited while a later purchase was answered first: the credit still shows', pill === `💎 ${server().gems}` && (await pending()).length === 0, `${pill} vs server ${server().gems}`);
    await page.waitForTimeout(1000);
    await page.click('#store .back');
  }

  // a gateway's error page instead of the purchase reply (the server completed the purchase): handled like a lost reply
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const gold = () => page.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')).gold);
    const goldBefore = await gold(), gemsBefore = server().gems;
    await page.click('#storeBtn'); await page.waitForSelector('#gemItems .item');
    await page.waitForFunction(() => [...document.querySelectorAll('#gemItems .item')].some((el) => el.textContent.includes('Gold Chest') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    await page.route('**/api/spend', async (r) => { await r.fetch(); await r.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>502 Bad Gateway</body></html>' }); }, { times: 1 });
    await page.locator('#gemItems .item', { hasText: 'Gold Chest' }).locator('button').click();
    await waitToast(/No clear answer from the store\. Check your gems and gold/, 10000); await page.waitForTimeout(500);
    const pill = await page.textContent('#gemPill2');
    check('a 502 page instead of the purchase reply: told to check, and gems and gold match the server', server().gems === gemsBefore - 50 && pill === `💎 ${server().gems}` && await gold() === goldBefore + 1000 && server().gold === 0, `${pill} vs server ${server().gems}, gold ${goldBefore} -> ${await gold()}, ${server().gold} left on the server`);
    await page.waitForTimeout(1000);
    await page.click('#store .back');
  }

  // the early-buyer bonus in the tier table is a whole percent, like every other percentage (0.55 * 100 is not 55 exactly)
  { // a visitor's tab (no wallet), so it costs this wallet's request budget nothing
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('**/api/config', async (r) => { const res = await r.fetch(); const j = await res.json(); j.earlyBuyer.bonus = 0.55; j.earlyBuyer.welcomeGems = 0; await r.fulfill({ response: res, json: j }); });
    const p2 = await ctx.newPage();
    await p2.goto(`http://127.0.0.1:${port}/`);
    await p2.click('#storeBtn'); await p2.waitForSelector('#tierTable tr');
    const row = await p2.locator('#tierTable tr', { hasText: 'Early buyer' }).innerText();
    check('the early-buyer bonus shows as a whole percent', /\+55% extra/.test(row), row);
    check('an ended welcome gift (0 gems) shows as —, not "0💎 once"', /—/.test(row) && !/0💎/.test(row), row);
    for (let i = 0; i < 2; i++) { await p2.click('#store .back'); await p2.click('#storeBtn'); await p2.waitForSelector('#tierTable tr'); }
    const notes = await p2.locator('#store p', { hasText: 'Token payments are not configured' }).count();
    check('the store opened three times: one "not configured" notice, not three', notes === 1, `${notes} notices`);
    await ctx.close();
  }

  // the checks above sent many requests for this wallet: let the server's per-minute limits start afresh
  await page.waitForTimeout(61_000);

  // gem packs (this server sells none: the store config is faked to sell the Pouch)
  {
    const SQUADS = new web3.PublicKey('SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf');
    const vault = web3.PublicKey.findProgramAddressSync([Buffer.from('bitking vault')], SQUADS)[0]; // a multisig vault: off-curve
    let treasuryNow = web3.Keypair.generate().publicKey.toBase58();
    await page.route('**/api/config', async (r) => {
      const res = await r.fetch(); const j = await res.json();
      Object.assign(j, { tokenEnabled: true, treasury: treasuryNow, tokenItems: { gems_small: { name: 'Pouch of Gems', gems: 100, priceTokens: 10_000 } } });
      await r.fulfill({ response: res, json: j });
    });
    await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    await page.click('#storeBtn');
    const pouch = page.locator('#tokenItems .item', { hasText: 'Pouch of Gems' }).locator('button');
    await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
    // the treasury moves while Phantom's unlock popup is open (after a reload Phantom has no key until connect())
    const packTxs = [], sentBefore = sent.length;
    const armPack = () => { onPackTx = (m) => { packTxs.push(m); throw new Error('User rejected the request.'); }; }; // one-shot: armed again before each tap
    armPack();
    duringConnect = async () => { treasuryNow = web3.Keypair.generate().publicKey.toBase58(); };
    await pouch.click();
    await waitToast(/store changed while your wallet was open\. Nothing was sent/, 15000);
    check('gem pack: the treasury moved while the wallet popup was open: checked again, nothing signed', packTxs.length === 0 && sent.length === sentBefore && duringConnect === null, await toastText());
    // a multisig vault as the treasury: the transfer goes to the vault's token account
    treasuryNow = vault.toBase58();
    await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
    await pouch.click();
    await waitToast(/Purchase not sent/, 15000);
    const ixs = packTxs[0] ? web3.Transaction.populate(packTxs[0]).instructions : [];
    const transfer = ixs.find((i) => i.programId.equals(spl.TOKEN_PROGRAM_ID));
    const d = transfer && spl.decodeTransferCheckedInstruction(transfer, spl.TOKEN_PROGRAM_ID);
    const vaultAta = spl.getAssociatedTokenAddressSync(MINT, vault, true, spl.TOKEN_PROGRAM_ID);
    check('gem pack to a multisig vault (off-curve) treasury: transfer of the price to its token account', !!d && d.keys.destination.pubkey.equals(vaultAta) && d.data.amount === 10_000n * 10n ** 6n && d.keys.source.pubkey.toBase58() === ATA,
      `${await toastText()} | ${d?.keys.destination.pubkey.toBase58()} vs ${vaultAta.toBase58()}`);
    check('gem pack: nothing pending after the wallet refused', (await pending()).length === 0);
    { // the bonus the button showed was read before the player's tier dropped: read again, nothing signed
      await page.click('#store .back');
      const higher = /\/api\/(profile|withdraw-gold)$/;
      await page.route(higher, async (r) => { const res = await r.fetch(); const j = await res.json(); Object.assign(j.profile ?? j, { gemMultiplier: 1.4, tier: 'Whale' }); await r.fulfill({ response: res, json: j }); });
      await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
      await page.waitForTimeout(800); // the restored session's gold pull (also faked) has answered
      await page.click('#storeBtn'); // ordinary reads keep the old bonus (like the server's 30 s balance cache): only a fresh read shows the drop
      await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
      const shown = await page.locator('#tokenItems .item', { hasText: 'Pouch of Gems' }).innerText();
      const txsBefore = packTxs.length, sentNow = sent.length;
      armPack(); await pouch.click();
      await waitToast(/Your gem bonus is now/, 15000).catch(() => {});
      check('gem pack: the tier bonus dropped since the button was drawn: told so, nothing signed', /\b140\b/.test(shown) && /Your gem bonus is now \+\d+% \(tier [^)]+\)\. Nothing was sent/.test(await toastText()) && packTxs.length === txsBefore && sent.length === sentNow,
        `${shown.replace(/\s+/g, ' ')} | ${await toastText()} | ${packTxs.length - txsBefore} signed`);
      await page.unroute(higher);
      // the balance cannot be read right before signing: the bonus the button showed cannot be confirmed, nothing signed
      const fresh = /\/api\/profile\?fresh=1$/;
      await page.route(fresh, async (r) => { const res = await r.fetch(); const j = await res.json(); Object.assign(j, { balance: 0, balanceError: 'balance_unavailable', tier: 'Peasant', gemMultiplier: 1 }); await r.fulfill({ response: res, json: j }); });
      await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
      const shown2 = await page.locator('#tokenItems .item', { hasText: 'Pouch of Gems' }).innerText();
      armPack(); await pouch.click();
      await waitToast(/cannot be checked right now/, 15000).catch(() => {});
      check('gem pack: the bonus the button showed cannot be checked right before signing: nothing signed', /with your bonus/.test(shown2) && /Your gem bonus cannot be checked right now\. Nothing was sent/.test(await toastText()) && packTxs.length === txsBefore && sent.length === sentNow,
        `${shown2.replace(/\s+/g, ' ')} | ${await toastText()} | ${packTxs.length - txsBefore} signed`);
      await page.unroute(fresh);
      // a 200 page that is not the game server's profile (a captive portal, a proxy) right before signing: no clear
      // answer, nothing signed, and the profile this tab shows is kept
      const portal = (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in to the Wi-Fi</body></html>' });
      await page.route(fresh, portal);
      await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
      armPack(); await pouch.click();
      await waitToast(/Purchase (failed|not sent)/, 15000).catch(() => {});
      const portalToast = await toastText();
      await page.unroute(fresh);
      await page.click('#store .back');
      const pill = await page.textContent('#gemPill');
      await page.click('#storeBtn');
      await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 }).catch(() => {});
      const signOutBtns = await page.locator('#signOutBtn').count(), burnRows = await page.locator('#burnItems .item').count();
      check('gem pack: a 200 page instead of the profile right before signing: nothing signed, the profile is kept', /Purchase failed: no_profile/.test(portalToast) && packTxs.length === txsBefore && sent.length === sentNow && /💎 \d/.test(pill) && signOutBtns === 1 && burnRows > 0,
        `${portalToast} | ${packTxs.length - txsBefore} signed | pill ${pill} | sign out ${signOutBtns}, burn rows ${burnRows}`);
      // a claim settled during a retry pass brings a profile with a lower bonus, but the Store is redrawn only after the
      // pass: the pack button still shows the bonus it was drawn with, and that is the bonus checked before signing
      await page.click('#store .back');
      await page.route(higher, async (r) => { const res = await r.fetch(); const j = await res.json(); Object.assign(j.profile ?? j, { gemMultiplier: 1.4, tier: 'Whale' }); await r.fulfill({ response: res, json: j }); });
      await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
      await page.waitForTimeout(800); // the restored session's gold pull (also faked) has answered
      const sigA = encodeB58(crypto.randomBytes(64)), sigB = encodeB58(crypto.randomBytes(64));
      let openGate; const gate = new Promise((x) => { openGate = x; });
      const reread = page.waitForResponse((r) => r.url().endsWith('/api/profile'), { timeout: 10000 }).catch(() => {}); // the Store's re-read on opening
      await page.route('**/api/burn', async (r) => { // the server's answer for a claim settled before: the real (lower) profile
        await reread; await new Promise((x) => setTimeout(x, 200)); // after the Store's re-read on opening (faked: the old bonus) was taken in
        if (r.request().postDataJSON().signature === sigB) await gate; // the pass is still busy with this one
        const prof = await (await fetch(`http://127.0.0.1:${port}/api/profile`, { headers: { authorization: r.request().headers().authorization } })).json();
        await r.fulfill({ json: { alreadyClaimed: true, profile: prof } });
      });
      await page.evaluate(({ WALLET, sigs }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify(sigs.map((signature) => ({ kind: 'burn', signature, itemId: 'excl_astro', wallet: WALLET, at: Date.now() })))), { WALLET, sigs: [sigA, sigB] });
      await page.click('#storeBtn'); // draws the Pouch with the bonus shown so far, then the retry pass starts
      const shown3 = await page.locator('#tokenItems .item', { hasText: 'Pouch of Gems' }).innerText();
      await page.waitForFunction((a) => !JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]').some((x) => x.signature === a), sigA, { timeout: 15000 }).catch(() => {});
      const stillShown = await page.locator('#tokenItems .item', { hasText: 'Pouch of Gems' }).innerText();
      await page.waitForFunction(() => document.querySelector('#tokenItems .item button')?.disabled === false, null, { timeout: 10000 });
      armPack(); await pouch.click();
      await waitToast(/Your gem bonus is now|Purchase/, 15000).catch(() => {});
      const pinnedToast = await toastText();
      openGate();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]').length === 0, null, { timeout: 15000 }).catch(() => {});
      check('gem pack: a claim settled mid-pass lowered the bonus but the button still showed the old one: told so, nothing signed', /\b140\b/.test(shown3) && /\b140\b/.test(stillShown) && /Your gem bonus is now \+\d+% \(tier [^)]+\)\. Nothing was sent/.test(pinnedToast) && packTxs.length === txsBefore && sent.length === sentNow,
        `${shown3.replace(/\s+/g, ' ')} | ${stillShown.replace(/\s+/g, ' ')} | ${pinnedToast} | ${packTxs.length - txsBefore} signed | ${(await pending()).length} pending`);
      await page.unroute('**/api/burn');
      await page.unroute(higher);
      // a 200 page instead of the profile when this tab's session is restored, and at sign-in: not signed in with it (no
      // broken menu); with the server answering, the next reload resumes the session
      await page.click('#store .back');
      await page.route('**/api/profile', portal);
      await page.reload(); await page.waitForTimeout(1500);
      const restored = { pill: await page.textContent('#gemPill'), btn: await page.textContent('#walletBtn'), kept: await page.evaluate(() => !!sessionStorage.getItem('bitking.session.v1')) };
      await page.unroute('**/api/profile');
      await page.route('**/api/login', portal);
      await page.click('#walletBtn');
      await waitToast(/Wallet:|Connected/, 15000).catch(() => {});
      const loginToast = await toastText(), afterLogin = { pill: await page.textContent('#gemPill'), btn: await page.textContent('#walletBtn') };
      await page.unroute('**/api/login');
      await page.reload(); await page.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      const resumed = await page.textContent('#walletBtn');
      check('a 200 page instead of the profile on reload or sign-in: not signed in with it, and the next reload resumes the session',
        !/undefined/.test(restored.pill + restored.btn + afterLogin.pill + afterLogin.btn) && /Connect Wallet/.test(restored.btn) && restored.kept && /Wallet: no_profile/.test(loginToast) && /Connect Wallet/.test(afterLogin.btn) && !/Connect Wallet/.test(resumed),
        `${JSON.stringify(restored)} | ${loginToast} ${JSON.stringify(afterLogin)} | after: ${resumed}`);
      await page.click('#storeBtn'); await page.waitForSelector('#tokenItems .item');
    }
    await page.unroute('**/api/config');
    await page.click('#store .back');
    onPackTx = null; duringConnect = null;
  }

  // a claim still unsettled 30 days later (server: not found) is dropped, and the player is told
  await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() - 31 * 86400_000 }])), { WALLET, sig: encodeB58(crypto.randomBytes(64)) });
  await page.click('#storeBtn'); // the store retries pending claims
  await waitToast(/older than 30 days and can no longer be claimed/, 20000);
  check('claim past the 30-day window: dropped with a message', (await pending()).length === 0, await toastText());
  await page.click('#store .back');

  // two wallets on one device: signing in with the second must not make the first forget the fakes it already checked,
  // or a flood of them keeps an older real claim of the first out of reach for good
  {
    const realSig = landBurn(5_000n, 'BitKing burn: excl_astro'); // sent from another device, never claimed here
    for (let i = 0; i < 110; i++) { // newer spam that mentions the wallet's token account, paid for by someone else
      const sig = encodeB58(crypto.randomBytes(64));
      txs[sig] = structuredClone(txs[realSig]);
      txs[sig].transaction.message.accountKeys[0] = { pubkey: web3.Keypair.generate().publicKey.toBase58(), signer: true, writable: true, source: 'transaction' };
    }
    const claimed = [];
    const onReq = (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/burn')) claimed.push(JSON.parse(r.postData()).signature); };
    page.on('request', onReq);
    const signOutNow = async () => { await page.click('#storeBtn'); await page.click('#signOutBtn'); await page.click('#store .back'); };
    const scanDone = async (addr, minTx) => { // the scan asked for this address, then made its lookups
      const n0 = scanned.filter((a) => a === addr).length, t0 = getTxCalls;
      await signIn();
      const end = Date.now() + 20000;
      while (Date.now() < end && (scanned.filter((a) => a === addr).length === n0 || getTxCalls - t0 < minTx)) await page.waitForTimeout(100);
      await page.waitForTimeout(800);
    };
    await signOutNow(); await scanDone(WALLET, 100); // A: works through the newest 100, the real claim is past them
    const firstReached = claimed.includes(realSig);
    await signOutNow(); activeKp = kpB; await scanDone(kpB.publicKey.toBase58(), 0); // B on the same device
    await signOutNow(); activeKp = kp; await scanDone(WALLET, 1); // A again: the fakes it checked are skipped
    const end = Date.now() + 15000;
    while (Date.now() < end && !claimed.includes(realSig)) await page.waitForTimeout(100);
    page.off('request', onReq);
    check('two wallets on one device: the second sign-in of the first still gets past the fakes it checked', !firstReached && claimed.includes(realSig), `first ${firstReached}, claimed ${claimed.includes(realSig)}`);
    await page.waitForTimeout(1000);
  }

  // the checks above sent many requests for this wallet: let the server's per-minute limits start afresh (a probe would
  // only show the count is under the limit, not that the next block's requests fit)
  await page.waitForTimeout(61_000);

  // a burn refunded in gems that settles after the player went back to the menu: the menu shows the new gems
  {
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).players[WALLET];
    const cheaper = async (r) => { const res = await r.fetch(); const j = await res.json(); j.burnPrices.excl_spare = 1_000; await r.fulfill({ response: res, json: j }); }; // below the server's price (the wallet keeps enough for the Rocket burns below)
    await page.route('**/api/profile', cheaper);
    await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
    await page.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Rocket Shiba') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    const before = server().gems;
    serverTxDelay = 3000; // the server's lookup of the burn is slow: the player leaves the store meanwhile
    await burnBtn('Rocket Shiba').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]').length === 1, null, { timeout: 15000 });
    await page.click('#store .back');
    await waitToast(/below the Spare Rocket price: \+\d+ gems instead/, 20000).catch(() => {});
    serverTxDelay = 0;
    await page.unroute('**/api/profile');
    await page.waitForTimeout(300);
    check('a burn refunded in gems while the player is on the menu: the menu shows the new gems', server().gems > before && await page.textContent('#gemPill') === `💎 ${server().gems}`, `toast "${await toastText()}", server ${before} -> ${server().gems}, pill ${await page.textContent('#gemPill')}`);
  }

  // a burn sent from another tab while this tab's Store is open: its button changes, and a tap says it is confirming
  {
    const tok = await page.evaluate(() => sessionStorage.getItem('bitking.session.v1'));
    const tab2 = await page.context().newPage();
    await tab2.addInitScript(() => { window.phantom = { solana: { isPhantom: true, publicKey: null, connect: () => Promise.reject(new Error('User rejected the request.')), disconnect: async () => {} } }; }); // a wallet is installed (never asked here)
    await tab2.goto(`http://127.0.0.1:${port}/`);
    await tab2.evaluate((t) => sessionStorage.setItem('bitking.session.v1', t), tok);
    await tab2.reload(); await tab2.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 });
    await tab2.click('#storeBtn'); await tab2.waitForSelector('#burnItems .item.exclusive');
    const server = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
    const rocket = tab2.locator('#burnItems .item', { hasText: 'Rocket Shiba' }).locator('button');
    await tab2.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Rocket Shiba') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    await tab2.evaluate(() => { window.__oldBtn = [...document.querySelectorAll('#burnItems .item')].find((el) => el.textContent.includes('Rocket Shiba')).querySelector('button'); });
    const sentBefore = sent.length;
    await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_spare', wallet: WALLET, at: Date.now() }])), { WALLET, sig: encodeB58(crypto.randomBytes(64)) });
    await tab2.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].find((el) => el.textContent.includes('Rocket Shiba'))?.textContent.includes('Confirming'), null, { timeout: 5000 }).catch(() => {});
    const label = await rocket.textContent();
    await tab2.evaluate(() => window.__oldBtn.click()); // a tap on the button as drawn before the other tab's burn
    await tab2.waitForFunction(() => /already confirming/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
    const said = await tab2.textContent('#toast');
    check('a burn sent from another tab: the Store here shows it confirming, and a tap on the old button says so', /Confirming/.test(label) && /A burn for Spare Rocket is already confirming/.test(said) && sent.length === sentBefore, `label "${label}", toast "${said}"`);
    { // the tab that sent a burn closes before it settles: this tab (Store open) claims it (a duplicate Astro burn: refunded in gems)
      const dupSig = landBurn(10_000n, 'BitKing burn: excl_astro');
      const claimsFrom = { page: 0, tab2: 0 };
      const count = (who) => (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/burn') && JSON.parse(r.postData()).signature === dupSig) claimsFrom[who]++; };
      const onPage = count('page'), onTab2 = count('tab2');
      page.on('request', onPage); tab2.on('request', onTab2);
      // added next to the one above (nothing of this wallet removed: this tab has no reason to read its profile again)
      await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([...JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]'), { kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig: dupSig });
      await tab2.waitForFunction(() => /Astro Alpha.*\+\d+ gems instead/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 25000 }).catch(() => {});
      page.off('request', onPage); tab2.off('request', onTab2);
      const credited = server().usedSignatures[dupSig] === WALLET;
      check('a burn another tab sent and never settled: this tab, with the Store open, claims it', credited && claimsFrom.tab2 >= 1 && claimsFrom.page === 0 && !(await pending()).some((x) => x.signature === dupSig), `credited ${credited}, claims ${JSON.stringify(claimsFrom)}, toast "${await tab2.textContent('#toast')}"`);
    }
    { // a claim settled in the other tab: this tab reads its profile again (before its own retry would come round)
      await page.evaluate(() => localStorage.removeItem('bitking.pendingBurns.v1'));
      await tab2.reload(); await tab2.waitForFunction(() => /\d/.test(document.querySelector('#gemPill')?.textContent || ''), null, { timeout: 10000 }); // no retry timer left
      await tab2.click('#storeBtn'); await tab2.waitForSelector('#burnItems .item.exclusive'); await tab2.waitForTimeout(300);
      const sig2 = landBurn(10_000n, 'BitKing burn: excl_astro');
      await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig: sig2 });
      await page.click('#storeBtn'); await waitToast(/Astro Alpha.*gems instead/, 10000).catch(() => {}); // that tab settles it
      const gems = server().players[WALLET].gems;
      await tab2.waitForFunction((g) => document.querySelector('#gemPill2')?.textContent === `💎 ${g}`, gems, { timeout: 3000 }).catch(() => {});
      check('a claim settled in another tab: this tab shows the new gems without its own retry', (await pending()).length === 0 && await tab2.textContent('#gemPill2') === `💎 ${gems}`, `pill ${await tab2.textContent('#gemPill2')}, server ${gems}`);
      await page.click('#store .back');
    }
    await tab2.close();
    await page.evaluate(() => localStorage.removeItem('bitking.pendingBurns.v1'));
  }

  // the checks above sent many requests for this wallet: let the server's per-minute limits start afresh
  await page.waitForTimeout(61_000);

  // the reply to a claim is lost after the server settled it: the answer to the next try (already claimed) still says what
  // happened (here a burn below the price, refunded in gems), not just "Already credited"
  {
    const sig = landBurn(10_000n, 'BitKing burn: excl_astro');
    await page.route('**/api/burn', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await page.evaluate(({ WALLET, sig }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify([{ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() }])), { WALLET, sig });
    await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); // an earlier toast said the same
    await page.click('#storeBtn'); // the Store retries pending claims: the first reply is lost, the retry 5 s later is answered
    await waitToast(/Astro Alpha.*\+\d+ gems instead|Already credited/, 20000).catch(() => {});
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('bitking.pendingBurns.v1') || '[]').length === 0, null, { timeout: 5000 }).catch(() => {}); // removed right after the toast
    check('a claim whose reply was lost: the next try still says what happened (refunded in gems), not just "Already credited"', /below the Astro Alpha price: \+\d+ gems instead/.test(await toastText()) && (await pending()).length === 0, await toastText());
    await page.click('#store .back');
  }

  // a retry pass works through the list it read when it started: a claim settled meanwhile (e.g. by the burn's own wait
  // for it) is not claimed again
  {
    const slow = encodeB58(crypto.randomBytes(64)), done = encodeB58(crypto.randomBytes(64));
    const posts = [];
    const onReq = (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/burn')) posts.push(JSON.parse(r.postData()).signature); };
    page.on('request', onReq);
    await page.route('**/api/burn', async (r) => { if (JSON.parse(r.request().postData()).signature === slow) await new Promise((x) => setTimeout(x, 2500)); await r.continue(); });
    await page.evaluate(({ WALLET, list }) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify(list.map((sig) => ({ kind: 'burn', signature: sig, itemId: 'excl_astro', wallet: WALLET, at: Date.now() })))), { WALLET, list: [slow, done] });
    await page.click('#storeBtn'); // the Store starts a pass over [slow, done]
    for (let i = 0; i < 60 && !posts.includes(slow); i++) await page.waitForTimeout(50);
    await page.evaluate((slow) => localStorage.setItem('bitking.pendingBurns.v1', JSON.stringify(JSON.parse(localStorage.getItem('bitking.pendingBurns.v1')).filter((x) => x.signature === slow))), slow); // `done` settled meanwhile
    await page.waitForTimeout(4000);
    page.off('request', onReq); await page.unroute('**/api/burn');
    check('a retry pass skips a claim settled since the pass started', posts.includes(slow) && !posts.includes(done), JSON.stringify(posts.map((x) => (x === slow ? 'slow' : x === done ? 'done' : 'other'))));
    await page.evaluate(() => localStorage.removeItem('bitking.pendingBurns.v1'));
    await page.click('#store .back');
  }

  // signing in while the Store is open (a slow sign-in): once it completes, the Store shows the signed-in state
  {
    await page.click('#storeBtn'); await page.click('#signOutBtn'); await page.click('#store .back');
    await page.route('**/api/login', async (r) => { await new Promise((x) => setTimeout(x, 2000)); await r.continue(); }, { times: 1 });
    await page.click('#walletBtn');
    await page.waitForTimeout(300); await page.click('#storeBtn');
    await waitToast(/Connected/, 15000).catch(() => {});
    await page.waitForTimeout(300);
    const perks = await page.textContent('#perks');
    check('signed in while the Store was open: it shows the signed-in perks and buttons', !/Connect your wallet/.test(perks) && await page.locator('#signOutBtn').count() === 1 && !(await burnBtn('Rocket Shiba').isDisabled()), perks.replace(/\s+/g, ' ').slice(0, 120));
    await page.click('#store .back');
  }

  // the checks above sent many requests for this wallet: let the server's per-minute limits start afresh
  await page.waitForTimeout(61_000);

  // the browser's RPC stops answering right after a burn is sent (the server's RPC still sees it): the wait for it is
  // bounded, so the claim goes to the server instead of hanging with every burn button disabled
  {
    await page.clock.install(); // fake timers (time still flows) so the bounded wait can be fast-forwarded
    await page.reload(); await page.waitForTimeout(500);
    await page.click('#storeBtn'); await page.waitForSelector('#burnItems .item.exclusive');
    await page.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Rocket Shiba') && !el.querySelector('button').disabled), null, { timeout: 10000 });
    { // first, the browser's RPC accepts requests and never answers before anything is signed: each request gives up
      // after 20 s, the player is told, and the burn buttons work again
      browserRpcHang = true;
      await burnBtn('Rocket Shiba').click();
      await page.waitForTimeout(1500);
      const stuck = await burnBtn('Rocket Shiba').isDisabled();
      await page.clock.fastForward(21_000);
      await waitToast(/Burn not sent/, 10000).catch(() => {});
      browserRpcHang = false;
      await page.waitForFunction(() => [...document.querySelectorAll('#burnItems .item')].some((el) => el.textContent.includes('Rocket Shiba') && !el.querySelector('button').disabled), null, { timeout: 5000 }).catch(() => {});
      check('a browser RPC that never answers before signing: the burn gives up with a message and the buttons work again', stuck && /Burn not sent/.test(await toastText()) && !(await burnBtn('Rocket Shiba').isDisabled()) && (await pending()).length === 0, `${stuck ? 'disabled' : 'enabled'} while waiting, toast "${await toastText()}", ${await burnBtn('Rocket Shiba').isDisabled() ? 'still disabled' : 'enabled again'}`);
      await page.waitForTimeout(1000);
    }
    const claims = [];
    const onReq = (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/burn')) claims.push(1); };
    page.on('request', onReq);
    duringSign = async () => { browserRpcDown = true; wsSilent = true; };
    await burnBtn('Rocket Shiba').click();
    await page.waitForTimeout(4000);
    const before = claims.length;
    await page.clock.fastForward(91_000);
    await waitToast(/Spare Rocket unlocked/, 20000).catch(() => {});
    page.off('request', onReq);
    check('a stalled browser RPC after a burn: no claim while waiting, then the bounded wait ends and the server credits it', before === 0 && /Spare Rocket unlocked/.test(await toastText()), `${before} claims before, toast "${await toastText()}"`);
    browserRpcDown = false; wsSilent = false;
    await page.click('#store .back');
  }

  // a double tap on BATTLE while the card art is still loading starts one battle, with one result and one reward
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { // fast-forward battles: every frame is 50 ms of game time
      let now = 0; performance.now = () => now;
      window.requestAnimationFrame = (cb) => setTimeout(() => cb((now += 50)), 0);
      window.cancelAnimationFrame = (id) => clearTimeout(id);
    });
    await ctx.route('**/assets/**', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); }); // slow first visit
    const p2 = await ctx.newPage();
    await p2.goto(`http://127.0.0.1:${port}/`);
    await p2.evaluate(() => { const b = document.getElementById('battleBtn'); b.click(); b.click(); });
    await p2.waitForSelector('#result:not(.hidden)', { timeout: 180000 });
    await p2.waitForTimeout(5000); // a second battle would end now too
    const s = await p2.evaluate(() => JSON.parse(localStorage.getItem('bitking.save.v1')));
    check('double tap on BATTLE while the art loads: one battle, one result', s.wins + s.losses + s.draws === 1, JSON.stringify({ gold: s.gold, wins: s.wins, losses: s.losses, draws: s.draws }));
    await ctx.close();
  }

  // Connect Wallet without Phantom: phones and tablets open the page in Phantom's app, desktops are told to install it.
  // iPadOS browsers send a desktop Mac user agent, so an iPad is a Mac with a touch screen.
  {
    const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const tries = [ // name, user agent, touch points, primary pointer coarse (touch only), opens Phantom
      ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', 5, true, true],
      ['iPad (desktop user agent)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 5, true, true],
      ['Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 0, false, false],
      ['Android tablet (desktop user agent)', LINUX, 5, true, true],
      ['Linux touch-screen laptop (touchpad)', LINUX, 10, false, false],
      ['Linux PC', LINUX, 0, false, false],
      ['Chromebook (touch screen)', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 10, true, false],
    ];
    const seen = [];
    for (const [name, userAgent, touch, coarse, deepLink] of tries) {
      const ctx = await browser.newContext({ userAgent });
      await ctx.addInitScript(([n, c]) => {
        Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => n });
        const mm = window.matchMedia.bind(window);
        window.matchMedia = (q) => (/^\(\s*pointer\s*:\s*coarse\s*\)$/.test(q) ? { matches: c, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false } : mm(q));
      }, [touch, coarse]);
      let opened = null;
      await ctx.route('https://phantom.app/**', (r) => { opened = r.request().url(); return r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Phantom</body></html>' }); });
      const p3 = await ctx.newPage();
      await p3.goto(`http://127.0.0.1:${port}/`);
      await p3.click('#walletBtn');
      await p3.waitForTimeout(1500);
      const said = await p3.textContent('#toast').catch(() => '');
      const ok = deepLink ? !!opened && opened.startsWith(`https://phantom.app/ul/browse/${encodeURIComponent(`http://127.0.0.1:${port}/`)}`) : !opened && /Install the Phantom wallet/.test(said);
      seen.push(`${name}: ${opened ? 'opened Phantom' : `toast "${said}"`}${ok ? '' : ' (wrong)'}`);
      await ctx.close();
    }
    check('Connect Wallet without Phantom: an iPhone, an iPad and an Android tablet (desktop user agents) open the game in Phantom; a Mac, a Linux PC, a Linux touch-screen laptop and a Chromebook are told to install it', seen.every((x) => !x.endsWith('(wrong)')), seen.join(' | '));
  }

  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  check('server ledger: entitlements + burns recorded', ['card_astro', 'card_shogun', 'card_champion'].every((e) => db.players[WALLET].entitlements.includes(e)) && db.burns.count === 15 && db.burns.unlocks === 4, JSON.stringify(db.burns));
  const real = errors.filter((e) => !e.includes('net::ERR_FAILED') && !/status of (40[1249]|429|50[23])/.test(e) && !/^503 Service Unavailable/.test(e)); // injected failures (incl. the stalled RPC); expected 401/402/404/409 replies
  check('no page errors', real.length === 0, JSON.stringify(real.slice(0, 3)));
} finally {
  await browser.close(); server.kill(); rpc.close(); wss.close(); fs.rmSync(dataDir, { recursive: true, force: true });
}
const failed = checks.filter((c) => !c.ok);
log(`${checks.length - failed.length}/${checks.length} checks passed`);
process.exit(failed.length ? 1 : 0);
