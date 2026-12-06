import { startBattle, loadAssets, CARDS, DEFAULT_DECK } from './game.js';
const assetsReady = loadAssets();

const $ = (id) => document.getElementById(id);
const KEY = 'bitking.save.v1';
const MAX_LVL = 10;
const save = Object.assign({ gold: 200, levels: {}, deck: DEFAULT_DECK.slice(), wins: 0, losses: 0, draws: 0, skin: null }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const persist = () => localStorage.setItem(KEY, JSON.stringify(save));

let cfg = null, session = null, profile = null;

// ---------- screens ----------
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'menu') renderMenu();
  if (id === 'deck') renderDeck();
  if (id === 'store') renderStore();
  if (id === 'lore') renderLore();
}
document.querySelectorAll('.back').forEach((b) => (b.onclick = () => show('menu')));
let toastT;
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }

function renderMenu() {
  $('goldPill').textContent = `🪙 ${save.gold}`;
  $('gemPill').textContent = `💎 ${profile ? profile.gems : '—'}`;
  $('walletBtn').textContent = session ? short(profile.wallet) : 'Connect Wallet';
  $('record').textContent = `W ${save.wins} · L ${save.losses} · D ${save.draws}`;
  const tb = $('tierBox');
  if (profile) {
    tb.classList.remove('hidden');
    tb.innerHTML = `Tier: <b>${profile.tier}</b>${profile.early ? ' · <b>⭐ Early Buyer</b>' : ''} · Gem bonus +${Math.round((profile.gemMultiplier - 1) * 100)}%`;
  } else tb.classList.add('hidden');
}
const short = (w) => `${w.slice(0, 4)}…${w.slice(-4)}`;

// ---------- battle ----------
$('battleBtn').onclick = async () => {
  await assetsReady;
  show('battle');
  const skin = save.skin && profile?.entitlements.includes(save.skin) ? save.skin : null;
  startBattle({
    canvas: $('arena'),
    ui: { hand: $('hand'), next: $('nextCard'), ability: $('abilityBtn'), timer: $('timer'), pc: $('playerCrowns'), ec: $('enemyCrowns'), bitsFill: $('bitsFill'), bitsText: $('bitsText'), toast },
    deck: save.deck, levels: save.levels, skin,
    onEnd: ({ result, crowns }) => {
      const reward = { win: 100, draw: 30, loss: 10 }[result];
      save.gold += reward; save[{ win: 'wins', loss: 'losses', draw: 'draws' }[result]]++; persist();
      $('resultTitle').textContent = { win: '🏆 VICTORY', loss: '💀 DEFEAT', draw: '🤝 DRAW' }[result];
      $('resultText').textContent = `Crowns ${crowns.p} – ${crowns.e}  ·  +${reward} gold`;
      $('result').classList.remove('hidden');
    },
  });
};
$('resultBtn').onclick = () => { $('result').classList.add('hidden'); show('menu'); };

// ---------- deck ----------
$('deckBtn').onclick = () => show('deck');
const upgradeCost = (lvl) => 100 * 2 ** (lvl - 1);
function owned(key) { return !CARDS[key].exclusive || profile?.entitlements.includes('card_' + key); }
function renderDeck() {
  $('goldPill2').textContent = `🪙 ${save.gold}`;
  save.deck = save.deck.filter(owned);
  const champs = save.deck.filter((k) => CARDS[k].active);
  if (champs.length > 1) save.deck = save.deck.filter((k) => !CARDS[k].active || k === champs[0]); // max 1 champion
  const list = $('deckList');
  list.innerHTML = `<p style="opacity:.7;font-size:13px">Deck: ${save.deck.length}/8 — tap a card to add/remove.</p>`;
  for (const [key, c] of Object.entries(CARDS)) {
    if (c.token) continue;
    const lvl = save.levels[key] || 1, has = owned(key), inDeck = save.deck.includes(key);
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="ic"><img src="assets/${key}.webp" alt=""></div><div class="info"><b>${c.name}</b> ${inDeck ? '✅' : ''}<br>Cost ${c.cost} · Lv ${lvl}${c.exclusive ? ' · ⭐ Exclusive' : ''}<br><small class="abil">${c.role} · ${c.ability}</small></div>`;
    if (!has) { row.innerHTML += `<span style="font-size:12px;opacity:.7;text-align:center">🔒 Burn tokens<br>in the Store</span>`; list.appendChild(row); continue; }
    row.querySelector('.info').onclick = () => {
      if (inDeck) save.deck = save.deck.filter((k) => k !== key);
      else if (c.active && save.deck.some((k) => CARDS[k].active)) return toast('Only 1 Champion per deck');
      else if (save.deck.length < 8) save.deck.push(key); else return toast('Deck full — remove a card first');
      persist(); renderDeck();
    };
    const up = document.createElement('button');
    up.className = 'btn gold';
    if (lvl >= MAX_LVL) { up.textContent = 'MAX'; up.disabled = true; }
    else {
      up.textContent = `⬆ ${upgradeCost(lvl)}🪙`; up.disabled = save.gold < upgradeCost(lvl);
      up.onclick = () => { save.gold -= upgradeCost(lvl); save.levels[key] = lvl + 1; persist(); renderDeck(); };
    }
    row.appendChild(up); list.appendChild(row);
  }
  if (save.deck.length < 8) list.insertAdjacentHTML('afterbegin', '<p style="color:#ffd23f">Add cards until your deck has 8.</p>');
  $('battleBtn').disabled = save.deck.length !== 8;
}

// ---------- API ----------
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `http_${r.status}`), { status: r.status });
  return j;
}
const provider = () => window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);

$('walletBtn').onclick = async () => {
  if (session) return show('store');
  const p = provider();
  if (!p) {
    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
      location.href = `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
    } else toast('Install the Phantom wallet to connect', 3000);
    return;
  }
  try {
    const { publicKey } = await p.connect();
    const wallet = publicKey.toString();
    const { message } = await api('POST', '/api/nonce', { wallet });
    const { signature } = await p.signMessage(new TextEncoder().encode(message), 'utf8');
    const res = await api('POST', '/api/login', { wallet, signature: btoa(String.fromCharCode(...signature)) });
    session = res.token; profile = res.profile;
    await pullGold();
    toast(profile.early ? '⭐ Early buyer detected — perks unlocked!' : `Connected · Tier ${profile.tier}`);
    renderMenu();
  } catch (e) { toast(`Wallet: ${e.message}`, 3000); }
};
async function pullGold() {
  const r = await api('POST', '/api/withdraw-gold');
  if (r.gold) { save.gold += r.gold; persist(); }
  profile = r.profile;
}

// ---------- lore ----------
const TRIBES = [
  { name: '🐂 Bull Kingdom', note: 'the BitKing\'s army', cards: {
    knight: ['Tank', 'Gauntlets of solid diamond that cannot be pried open. Once he grabs a bridge, he does not let go.', 'Hold the line.'],
    archers: ['Ranged', 'Trained to stare at the Genesis Block until their eyes glowed red. They do not blink. Ever.', 'Target acquired.'],
    golem: ['Tower breaker', 'A colossal sea brute carrying a treasure chest. When he walks into a tower, the tower moves.', 'Make way.'],
    cannon: ['Building', 'A cannon built from humming crystal engines. Loud, hot, and powered entirely by Bits.', null],
    champion: ['Legendary', 'The BitKing\'s personal guard. He answers only to tokens burned in the royal forge.', 'For the Genesis!'] } },
  { name: '🐸 Marsh Clans', note: 'frogs of the Liquidity Swamp', cards: {
    oracle: ['Healer', 'A tree-frog shaman who heals allies with glowing swamp water. Speaks only in riddles.', 'The pond remembers.'],
    sniper: ['Long range', 'A poison-dart frog who never misses and never explains. She has been aiming at the same target for three seasons.', '...'],
    pond: ['Spawner', 'A sacred pond where the Clans raise their young. Every few breaths, another Froglet hops out ready to fight.', 'Ribbit. Ribbit. Ribbit.'],
    shogun: ['Legendary', 'Warlord of the Liquidity Swamp. His tongue has pulled whales out of the deep and bears off the bridge. Only those who burn an offering at the pond may call him.', 'Come here.'] } },
  { name: '🐕 Moon Pack', note: 'shibas of the Rocket Peaks', cards: {
    ronin: ['Fast melee', 'A wandering samurai with a notched ear and a jade blade. Serves no king, only the Pack.', 'The moon is gold. I will see it.'],
    pups: ['Swarm', 'Rocket-strapped puppies in tiny helmets. Nobody has ever successfully told them to wait.', 'Wen launch?'],
    rider: ['Tower rusher', 'The fastest shiba in the Peaks. Rides a rocket with a battering-ram nose straight over the river. Has never once used the brakes.', 'Full send!'],
    astro: ['Legendary', 'Leader of the Moon Pack and the first shiba to touch the moon. Answers only to offerings burned in the Pack\'s rocket fires.', 'See you on the moon.'] } },
  { name: '🌀 Wanderers', note: 'free agents of Blockhaven', cards: {
    mage: ['Splash', 'Hooded scholars of the unknown script left on the Genesis Block. No one has seen their faces.', 'We are all Anon.'],
    swarm: ['Swarm', 'Mischief-makers who strap rockets to their backs and charge anything shiny. Nobody hired them.', 'Send it!'] } },
  { name: '✨ Spells', note: 'Genesis magic', cards: {
    fireball: ['Area damage', 'A falling red candle of fire, the meteors of the Bear Season.', null],
    bolt: ['Quick strike', 'A green lightning bolt shaped like a rising arrow. Bull Season energy, all at once.', null],
    rugpull: ['Control', 'A cursed carpet that yanks everything standing on it into one spot. Nobody sees it coming.', null] } },
];
function renderLore() {
  const el = $('loreList');
  el.innerHTML = `<div class="lore-intro">Long ago the <b>Genesis Block</b> fell from the sky and the land of <b>Blockhaven</b> grew around it, one block at a time. Its power, <b>Bits</b>, rises from every arena. Each cycle the <b>Bull Kingdom</b> and the <b>Bear Empire</b> fight for it, and the free <b>Meme Tribes</b> fight for whoever brings the best snacks.</div>`;
  for (const t of TRIBES) {
    el.insertAdjacentHTML('beforeend', `<div class="tribe">${t.name} <small>${t.note}</small></div>`);
    for (const [key, [role, bio, quote]] of Object.entries(t.cards)) {
      el.insertAdjacentHTML('beforeend', `<div class="lore-card"><img src="assets/${key}.webp" alt=""><div><b>${CARDS[key].name}</b> <span class="role">${role} · ${CARDS[key].cost} Bits</span><p>${bio}</p><p class="abil">⚡ ${CARDS[key].ability}</p>${quote ? `<q>${quote}</q>` : ''}</div></div>`);
    }
  }
  el.insertAdjacentHTML('beforeend', `<div class="tribe">🐻 Bear Empire <small>the rivals</small></div><div class="lore-card"><img src="assets/king_e.webp" alt=""><div><b>Ursa Grimm, the Bear King</b> <span class="role">Rival ruler</span><p>A grumpy giant who has seen a hundred cycles. Not evil, just certain that everything that rises, falls.</p><q>Everything that rises, falls.</q></div></div>`);
}
$('loreBtn').onclick = () => show('lore');

// ---------- store ----------
$('storeBtn').onclick = () => show('store');
function renderStore() {
  $('gemPill2').textContent = `💎 ${profile ? profile.gems : '—'}`;
  const perks = $('perks'), ti = $('tokenItems'), gi = $('gemItems'), bi = $('burnItems');
  perks.innerHTML = ''; ti.innerHTML = ''; gi.innerHTML = ''; bi.innerHTML = '';
  if (!cfg) { perks.innerHTML = '<div class="perk">Store server offline. Battles still work.</div>'; return; }
  if (!session) perks.innerHTML = '<div class="perk">Connect your wallet to buy with the token and unlock holder perks.</div>';
  else {
    perks.innerHTML = `<div class="perk">Tier <b>${profile.tier}</b> · balance ${profile.balance.toLocaleString()} · gem bonus <b>+${Math.round((profile.gemMultiplier - 1) * 100)}%</b>${profile.early ? `<br>⭐ <b>Early Buyer</b>: Genesis tower aura + ${cfg.earlyBuyer.burnDiscountPct}% off exclusive characters` : ''}</div>`;
    if (profile.canClaimEarly) perks.appendChild(claimBtn(`Claim ${cfg.earlyBuyer.welcomeGems} early-buyer gems`, 'early'));
    if (profile.canClaimDaily) perks.appendChild(claimBtn(`Claim daily ${profile.dailyGems} gems`, 'daily'));
    const skins = profile.entitlements.filter((e) => e.startsWith('skin_'));
    if (skins.length) {
      const d = document.createElement('div'); d.className = 'perk'; d.innerHTML = 'Tower skin: ';
      for (const s of [null, ...skins]) {
        const b = document.createElement('button'); b.className = 'pill'; b.style.marginRight = '6px';
        b.textContent = (save.skin === s ? '✓ ' : '') + (s ? { skin_royal: 'Golden Bull', skin_genesis: 'Genesis' }[s] || s : 'Default');
        b.onclick = () => { save.skin = s; persist(); renderStore(); };
        d.appendChild(b);
      }
      perks.appendChild(d);
    }
  }
  for (const [id, it] of Object.entries(cfg.burnItems || {})) {
    const c = CARDS[it.card], has = !!profile?.entitlements.includes('card_' + it.card);
    const price = profile?.burnPrices?.[id] ?? it.priceTokens;
    const label = has ? 'Owned ✓' : `🔥 Burn ${price.toLocaleString()}`;
    const el = item(c.name, `<img class="excl" src="assets/${it.card}.webp" alt=""><b>${c.role}</b><br>${c.ability}`, label, !session || !cfg.burnEnabled || has, () => burnForExclusive(id, it, price));
    el.classList.add('exclusive'); bi.appendChild(el);
  }
  if (!cfg.burnEnabled) bi.insertAdjacentHTML('beforebegin', '<p class="fine" style="opacity:.8">Burning is not configured on this server yet.</p>');
  loadBurnStats();
  if (session) retryPendingBurns();
  for (const [id, it] of Object.entries(cfg.tokenItems)) {
    const mult = profile?.gemMultiplier || 1;
    ti.appendChild(item(it.name, `${it.gems} gems${mult > 1 ? ` → <b>${Math.floor(it.gems * mult)}</b> with your bonus` : ''}`, `${it.priceTokens.toLocaleString()} tokens`, !session || !cfg.tokenEnabled, () => buyWithToken(id, it)));
  }
  if (!cfg.tokenEnabled) ti.insertAdjacentHTML('beforebegin', '<p class="fine" style="opacity:.8">Token payments are not configured on this server yet.</p>');
  for (const [id, it] of Object.entries(cfg.gemItems)) {
    const ent = it.grants.entitlement, has = ent && profile?.entitlements.includes(ent);
    gi.appendChild(item(it.name, it.grants.gold ? `${it.grants.gold} gold` : has ? 'Owned' : 'Unlock forever', `${it.cost} 💎`, !session || has || profile.gems < it.cost, () => spendGems(id)));
  }
  $('tierTable').innerHTML = `<table><tr><th>Tier</th><th>Hold</th><th>Gem bonus</th><th>Daily</th></tr>${cfg.tiers.map((t) => `<tr${profile?.tier === t.name ? ' style="color:#ffd23f"' : ''}><td>${t.name}</td><td>${t.min.toLocaleString()}+</td><td>+${Math.round(t.bonus * 100)}%</td><td>${t.daily}💎</td></tr>`).join('')}<tr><td>⭐ Early buyer</td><td>snapshot</td><td>+${cfg.earlyBuyer.bonus * 100}% extra</td><td>${cfg.earlyBuyer.welcomeGems}💎 once</td></tr></table>`;
}
function item(title, desc, price, disabled, onBuy) {
  const d = document.createElement('div'); d.className = 'item';
  d.innerHTML = `<div class="t">${title}</div><div class="d">${desc}</div>`;
  const b = document.createElement('button'); b.className = 'btn gold'; b.textContent = price; b.disabled = disabled; b.onclick = onBuy;
  d.appendChild(b); return d;
}
function claimBtn(label, kind) {
  const b = document.createElement('button'); b.className = 'btn gold'; b.textContent = label;
  b.onclick = async () => { try { profile = (await api('POST', '/api/claim', { kind })).profile; toast('Claimed!'); renderStore(); } catch (e) { toast(e.message); } };
  const d = document.createElement('div'); d.className = 'perk'; d.appendChild(b); return d;
}
async function spendGems(itemId) {
  try { profile = (await api('POST', '/api/spend', { itemId })).profile; await pullGold(); toast('Purchased!'); renderStore(); }
  catch (e) { toast(e.message); }
}

let solana = null;
async function loadSolana() {
  if (!solana) {
    // spl-token uses Node's global Buffer; make sure it exists in the browser before loading it.
    if (!globalThis.Buffer) globalThis.Buffer = (await import('https://esm.sh/buffer@6.0.3')).Buffer;
    const [web3, spl] = await Promise.all([import('https://esm.sh/@solana/web3.js@1.98.0'), import('https://esm.sh/@solana/spl-token@0.4.9')]);
    solana = { web3, spl };
  }
  return solana;
}
async function buyWithToken(itemId, it) {
  const p = provider(); if (!p) return toast('Phantom not found');
  try {
    toast('Preparing transaction…', 10000);
    const { web3, spl } = await loadSolana();
    const conn = new web3.Connection(cfg.clientRpc, 'confirmed');
    const mint = new web3.PublicKey(cfg.mint), treasury = new web3.PublicKey(cfg.treasury), owner = p.publicKey;
    const mintAcc = await conn.getParsedAccountInfo(mint);
    const programId = mintAcc.value.owner; // legacy SPL Token or Token-2022
    const decimals = mintAcc.value.data.parsed.info.decimals;
    const amount = BigInt(it.priceTokens) * 10n ** BigInt(decimals);
    const from = spl.getAssociatedTokenAddressSync(mint, owner, false, programId);
    const to = spl.getAssociatedTokenAddressSync(mint, treasury, false, programId);
    const tx = new web3.Transaction().add(
      spl.createAssociatedTokenAccountIdempotentInstruction(owner, to, treasury, mint, programId),
      spl.createTransferCheckedInstruction(from, mint, to, owner, amount, decimals, [], programId),
    );
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    tx.recentBlockhash = blockhash; tx.feePayer = owner;
    toast('Approve in your wallet…', 30000);
    const { signature } = await p.signAndSendTransaction(tx);
    toast('Confirming on Solana…', 60000);
    await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
    const res = await api('POST', '/api/purchase', { itemId, signature });
    profile = res.profile;
    toast(`+${res.credited} gems credited 💎`, 3500);
    renderStore();
  } catch (e) { toast(`Purchase failed: ${e.message}`, 4000); }
}

// ---------- exclusive characters: burn to unlock ----------
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const PENDING_KEY = 'bitking.pendingBurns.v1';
const pendingBurns = () => JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
const setPendingBurns = (l) => localStorage.setItem(PENDING_KEY, JSON.stringify(l));
const fmt = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 });

async function loadBurnStats() {
  try {
    const s = await api('GET', '/api/burns');
    $('burnStats').innerHTML = `🔥 <b>${fmt(s.totalBurned)}</b> tokens burned by players · ${s.count} unlock${s.count === 1 ? '' : 's'}${s.supply ? `<br>Total supply now <b>${fmt(s.supply.tokens)}</b>` : ''}`;
  } catch { $('burnStats').textContent = '🔥 Burn tracker unavailable'; }
}

/** Ask the server to verify a burn signature. Returns true when the claim is settled (success or final error). */
async function claimBurn(signature, itemId) {
  try {
    const res = await api('POST', '/api/burn', { itemId, signature });
    profile = res.profile;
    const name = cfg.burnItems[itemId]?.name || itemId;
    toast(res.duplicate ? `You already own ${name}: +${res.credited} gems instead 💎` : `🔥 Burned ${fmt(res.burnedTokens)} tokens. ${name} unlocked!`, 4000);
    return true;
  } catch (e) {
    if (e.status === 409) return true; // already claimed
    if (e.status === 402 || e.status === 400) { toast(`Burn not accepted: ${e.message}`, 4000); return true; }
    return false; // network / server error: keep it pending and retry later
  }
}
let retrying = false;
async function retryPendingBurns() {
  if (retrying) return;
  retrying = true;
  let settled = 0;
  try {
    for (const pb of pendingBurns()) {
      if (pb.wallet !== profile?.wallet) continue;
      if (await claimBurn(pb.signature, pb.itemId)) { setPendingBurns(pendingBurns().filter((x) => x.signature !== pb.signature)); settled++; }
    }
  } finally { retrying = false; }
  if (settled) { renderStore(); renderDeck(); } // only re-render when something changed (no retry loop)
}

async function burnForExclusive(itemId, it, price) {
  const p = provider(); if (!p) return toast('Phantom not found');
  const name = cfg.burnItems[itemId].name;
  if (!confirm(`Burn ${price.toLocaleString()} tokens to unlock ${name}?\n\nBurned tokens are destroyed forever and removed from the total supply. This cannot be undone.`)) return;
  try {
    toast('Preparing burn…', 10000);
    const { web3, spl } = await loadSolana();
    const conn = new web3.Connection(cfg.clientRpc, 'confirmed');
    const owner = p.publicKey;
    if (!owner || owner.toString() !== profile.wallet) return toast('Switch Phantom to the wallet you signed in with', 4000);
    const mint = new web3.PublicKey(cfg.mint);
    const mintAcc = await conn.getParsedAccountInfo(mint);
    const programId = mintAcc.value.owner; // legacy SPL Token or Token-2022
    const decimals = mintAcc.value.data.parsed.info.decimals;
    const amount = BigInt(price) * 10n ** BigInt(decimals);
    const from = spl.getAssociatedTokenAddressSync(mint, owner, false, programId);
    const bal = await conn.getTokenAccountBalance(from).catch(() => null);
    if (!bal || BigInt(bal.value.amount) < amount) return toast(`You need ${price.toLocaleString()} tokens in this wallet`, 4000);
    const tx = new web3.Transaction().add(
      spl.createBurnCheckedInstruction(from, mint, owner, amount, decimals, [], programId),
      new web3.TransactionInstruction({ keys: [], programId: new web3.PublicKey(MEMO_PROGRAM), data: new TextEncoder().encode(`BitKing burn: ${itemId}`) }),
    );
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    tx.recentBlockhash = blockhash; tx.feePayer = owner;
    toast('Approve the burn in your wallet…', 30000);
    const { signature } = await p.signAndSendTransaction(tx);
    // Remember it before anything else can fail, so a lost connection never loses the unlock.
    setPendingBurns([...pendingBurns(), { signature, itemId, wallet: profile.wallet, at: Date.now() }]);
    toast('Burning on Solana…', 60000);
    await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
    if (await claimBurn(signature, itemId)) setPendingBurns(pendingBurns().filter((x) => x.signature !== signature));
    else toast('Burn sent. We will finish unlocking next time you open the Store.', 5000);
    renderStore(); renderDeck();
  } catch (e) { toast(`Burn failed: ${e.message}`, 4000); }
}

// ---------- boot ----------
api('GET', '/api/config').then((c) => { cfg = c; }).catch(() => { cfg = null; });
renderDeck();
show('menu');
