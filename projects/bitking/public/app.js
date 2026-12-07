import { startBattle, loadAssets, CARDS, DEFAULT_DECK } from './game.js';
const assetsReady = loadAssets();

const $ = (id) => document.getElementById(id);
const KEY = 'bitking.save.v1';
const MAX_LVL = 10;
const save = Object.assign({ gold: 200, levels: {}, deck: DEFAULT_DECK.slice(), wins: 0, losses: 0, draws: 0, skin: null }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const persist = () => localStorage.setItem(KEY, JSON.stringify(save));
// Another tab may have changed the save (e.g. withdrawn bought gold): every change starts from the stored copy,
// so one tab never writes back a stale one over the other's.
const reloadSave = () => Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}'));
const editSave = (fn) => { reloadSave(); fn(); persist(); };
addEventListener('storage', (e) => {
  // another tab's claim started or settled: redraw this tab's buttons. That tab retries its claims, but it may close or sign
  // out first, so this tab keeps a (backed-off) retry of its wallet's claims going too; one settled there: re-read the profile.
  if (e.key === PENDING_KEY) {
    if (activeScreen() === 'store') renderStore(false);
    if (session) {
      if (!retryTimer && pendingClaims().some((x) => x.wallet === sessionWallet())) retryTimer = setTimeout(() => { retryTimer = null; retryPending(); }, retryDelay);
      let before = []; try { before = JSON.parse(e.oldValue || '[]'); } catch { /* unreadable: treat as empty */ }
      const now = new Set(pendingClaims().map((x) => x.signature));
      if (Array.isArray(before) && before.some((x) => x?.wallet === sessionWallet() && !now.has(x.signature))) refreshProfile();
    }
    return;
  }
  if (e.key !== KEY) return;
  reloadSave();
  if (activeScreen() === 'menu') renderMenu();
  if (activeScreen() === 'deck') renderDeck();
  // another tab may have unlocked a card and put it in the shared deck: this tab's profile does not know it yet
  if (session && save.deck.some((k) => CARDS[k] && !owned(k))) refreshProfile();
});

let cfg = null, session = null, profile = null;

// ---------- screens ----------
const activeScreen = () => document.querySelector('.screen.active')?.id;
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'menu') renderMenu();
  if (id === 'deck') renderDeck();
  if (id === 'store') { renderStore(); refreshProfile(); } // gems, offers and tier as they are now (another tab or device may have changed them)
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
    tb.innerHTML = profile.balanceError // the server could not read the balance: its tier and bonus are unknown, not zero
      ? `Tier: <b>?</b>${profile.early ? ' · <b>⭐ Early Buyer</b>' : ''} · balance unavailable right now`
      : `Tier: <b>${profile.tier}</b>${profile.early ? ' · <b>⭐ Early Buyer</b>' : ''} · Gem bonus +${Math.round((profile.gemMultiplier - 1) * 100)}%`;
  } else tb.classList.add('hidden');
}
const short = (w) => `${w.slice(0, 4)}…${w.slice(-4)}`;

// ---------- battle ----------
let battleStarting = false;
$('battleBtn').onclick = async () => {
  if (battleStarting) return; // a second tap while the card art loads would start a second battle
  battleStarting = true;
  try {
    await assetsReady;
    reloadSave();
    // another tab may have unlocked a card in this deck since this tab read the profile: ask once before refusing
    if (session && save.deck.some((k) => CARDS[k] && !owned(k))) await refreshProfile();
  } finally { battleStarting = false; }
  if (activeScreen() !== 'menu') return; // the player opened Deck or Store meanwhile
  reloadSave();
  if (save.deck.some((k) => !CARDS[k])) return toast('Your deck has a card this version of the game does not know. Reload the page, or remove it in Deck.', 4000);
  if (save.deck.length !== 8) return toast(`Your deck has ${save.deck.length}/8 cards. Open Deck to finish it.`, 3000);
  const locked = save.deck.filter((k) => !owned(k)).map((k) => CARDS[k].name);
  if (locked.length) return toast(profile ? `This wallet does not own ${locked.join(', ')}. Swap it out in Deck.` : `Connect your wallet to play with ${locked.join(', ')}.`, 3500);
  show('battle');
  const skin = save.skin && profile?.entitlements.includes(save.skin) ? save.skin : null;
  startBattle({
    canvas: $('arena'),
    ui: { hand: $('hand'), next: $('nextCard'), ability: $('abilityBtn'), timer: $('timer'), pc: $('playerCrowns'), ec: $('enemyCrowns'), bitsFill: $('bitsFill'), bitsText: $('bitsText'), toast },
    deck: save.deck, levels: save.levels, skin,
    onEnd: ({ result, crowns }) => {
      const reward = { win: 100, draw: 30, loss: 10 }[result];
      editSave(() => { save.gold += reward; save[{ win: 'wins', loss: 'losses', draw: 'draws' }[result]]++; });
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
const upgradedAt = {}; // card -> when its last upgrade was bought (double-tap guard; other cards stay tappable)
function owned(key) { return !!CARDS[key] && (!CARDS[key].exclusive || !!profile?.entitlements.includes('card_' + key)); }
function renderDeck() {
  $('goldPill2').textContent = `🪙 ${save.gold}`;
  // Ownership is only known after sign-in, so it is checked when a battle starts; the saved deck is never edited for it.
  // (a deck saved by a newer version of the game in another tab may hold cards this tab does not know: kept as they are)
  const champs = save.deck.filter((k) => CARDS[k]?.active);
  if (champs.length > 1) save.deck = save.deck.filter((k) => !CARDS[k]?.active || k === champs[0]); // max 1 champion
  const list = $('deckList');
  list.innerHTML = `<p style="opacity:.7;font-size:13px">Deck: ${save.deck.length}/8 — tap a card to add/remove.</p>`;
  for (const [key, c] of Object.entries(CARDS)) {
    if (c.token) continue;
    const lvl = save.levels[key] || 1, has = owned(key), inDeck = save.deck.includes(key);
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="ic"><img src="assets/${key}.webp" alt=""></div><div class="info"><b>${c.name}</b> ${inDeck ? '✅' : ''}<br>Cost ${c.cost} · Lv ${lvl}${c.exclusive ? ' · ⭐ Exclusive' : ''}<br><small class="abil">${c.role} · ${c.ability}</small></div>`;
    if (!has) {
      row.innerHTML += `<span style="font-size:12px;opacity:.7;text-align:center">${inDeck && !profile ? '🔒 Connect wallet<br>to use' : '🔒 Burn tokens<br>in the Store'}</span>`;
      if (inDeck) row.querySelector('.info').onclick = () => { editSave(() => { save.deck = save.deck.filter((k) => k !== key); }); renderDeck(); };
      list.appendChild(row); continue;
    }
    row.querySelector('.info').onclick = () => {
      reloadSave();
      if (save.deck.includes(key)) save.deck = save.deck.filter((k) => k !== key);
      else if (c.active && save.deck.some((k) => CARDS[k]?.active)) { renderDeck(); return toast('Only 1 Champion per deck'); }
      else if (save.deck.length < 8) save.deck.push(key); else { renderDeck(); return toast('Deck full — remove a card first'); }
      persist(); renderDeck();
    };
    const up = document.createElement('button');
    up.className = 'btn gold';
    if (lvl >= MAX_LVL) { up.textContent = 'MAX'; up.disabled = true; }
    else {
      up.textContent = `⬆ ${upgradeCost(lvl)}🪙`; up.disabled = save.gold < upgradeCost(lvl);
      up.onclick = () => {
        // a double tap must not buy two levels: its second tap lands on the redrawn button for the next level
        if (Date.now() - (upgradedAt[key] || 0) < 1000) return;
        reloadSave(); // charge what the stored save says now
        const l = save.levels[key] || 1, cost = upgradeCost(l);
        if (l < MAX_LVL && save.gold >= cost) { save.gold -= cost; save.levels[key] = l + 1; persist(); upgradedAt[key] = Date.now(); }
        renderDeck();
      };
    }
    row.appendChild(up); list.appendChild(row);
  }
  // cards this version does not know (saved by a newer version in another tab, or removed by an update): a reload fixes
  // the first, only removing them fixes the second
  for (const key of new Set(save.deck.filter((k) => !CARDS[k]))) {
    const row = document.createElement('div');
    row.className = 'row unknown';
    row.innerHTML = '<div class="info"><b>Unknown card</b> ✅<br><small class="abil">From another version of the game. Tap to remove it from your deck.</small></div>';
    row.querySelector('.info').onclick = () => { editSave(() => { save.deck = save.deck.filter((k) => k !== key); }); renderDeck(); };
    list.appendChild(row);
  }
  if (save.deck.length < 8) list.insertAdjacentHTML('afterbegin', '<p style="color:#ffd23f">Add cards until your deck has 8.</p>');
}

// ---------- API ----------
// The session token is kept for this tab (sessionStorage), so a reload does not need a new signature.
const SESSION_KEY = 'bitking.session.v1';
function setSession(token, prof) {
  session = token; profile = prof;
  if (token) sessionStorage.setItem(SESSION_KEY, token); else sessionStorage.removeItem(SESSION_KEY);
}
/** The wallet the current session belongs to (the token starts with it), or null. Never stale, unlike `profile`. */
const sessionWallet = () => (session ? session.split('.')[0] : null);
/**
 * Keep a profile from a reply only if it belongs to the session that is still active (it may have ended meanwhile) and
 * is not older server state than the one shown (the server's `rev` rises with every write): a reply built before a
 * change that another reply already showed never takes it back. Returns whether the session is still active.
 */
function adopt(token, prof) {
  if (token && session === token && isProfile(prof, token) && !(prof.rev < profile?.rev)) profile = prof;
  return session === token;
}
/** A profile from the game server for this token's wallet. A 200 page from something in between (a captive portal, a proxy) or a cut-off body is not one. */
function isProfile(p, token) {
  return !!p && typeof p === 'object' && typeof token === 'string' && p.wallet === token.split('.')[0] && Array.isArray(p.entitlements)
    && !!p.burnPrices && typeof p.burnPrices === 'object' && Number.isFinite(p.gems) && Number.isFinite(p.balance);
}
/** Read this token's profile. Anything but a real profile throws with no status: no clear answer, nothing adopted. */
async function readProfile(t, query = '') {
  const pr = await api('GET', '/api/profile' + query, undefined, t);
  if (!isProfile(pr, t)) throw new Error('no_profile');
  return pr;
}
/**
 * No clear answer: no reply at all, a gateway's error page, or a 500 (the request may have been done). The game server's
 * own deliberate 5xx answers (JSON, e.g. 503 balance_unavailable) are clear: they refused before changing anything.
 */
const unclear = (e) => e.status === undefined || (e.status >= 500 && !(e.server && e.status !== 500));
/** Re-read the profile (a lost or refused reply means this tab may be behind the server) and redraw. */
async function refreshProfile(t = session) {
  if (!t) return;
  try { if (!adopt(t, await readProfile(t))) return; } catch { return; }
  renderMenu();
  if (activeScreen() === 'store') renderStore();
  if (activeScreen() === 'deck') renderDeck();
}
/** Phantom's key for this page. After a reload it is null until connect(), which a site the user approved gets silently. */
async function walletKey(p) {
  return p.publicKey || (await p.connect()).publicKey;
}
function signOut() {
  setSession(null, null);
  clearTimeout(retryTimer); retryTimer = null;
  try { Promise.resolve(provider()?.disconnect?.()).catch(() => {}); } catch { /* lets the player pick another account next time */ }
  renderMenu(); renderDeck(); if (activeScreen() === 'store') renderStore();
  toast('Signed out. Pending burns stay saved on this device.', 3000);
}
async function api(method, path, body, token = session) {
  const r = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && session && token === session && path !== '/api/login') { // expired, or the server's secret was reset
    setSession(null, null);
    renderMenu(); if (activeScreen() === 'store') renderStore();
    toast('Session expired: tap Connect Wallet to sign in again', 4000);
  }
  // `final`: only the game server's own definitive answers. A proxy/CDN error page (no JSON error) is never final.
  if (!r.ok) throw Object.assign(new Error(j.error || `http_${r.status}`), { status: r.status, retry: !!j.retry, final: [400, 402, 409].includes(r.status) && typeof j.error === 'string' && !j.retry, server: typeof j.error === 'string' });
  return j;
}
const provider = () => window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);

$('walletBtn').onclick = async () => {
  if (session) return show('store');
  const p = provider();
  if (!p) {
    // Tablets that send desktop user agents: iPadOS sends a Mac one (no Mac has a touch screen); an Android tablet on
    // Chrome's default "desktop site" sends an X11 Linux one, like a Linux PC, so there touch must also be the primary
    // input (no mouse or touchpad). Chromebooks ('X11; CrOS') and PCs can install the extension: they get the toast.
    const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
    if (/Android|iPhone|iPad/i.test(ua) || (/Macintosh/.test(ua) && touch) || (/X11; Linux/.test(ua) && touch && matchMedia('(pointer: coarse)').matches)) {
      location.href = `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`;
    } else toast('Install the Phantom wallet to connect', 3000);
    return;
  }
  try {
    const { publicKey } = await p.connect();
    const wallet = publicKey.toString();
    const { nonce, message } = await api('POST', '/api/nonce', { wallet });
    const { signature } = await p.signMessage(new TextEncoder().encode(message), 'utf8');
    const res = await api('POST', '/api/login', { wallet, nonce, signature: btoa(String.fromCharCode(...signature)) });
    if (!isProfile(res.profile, res.token)) throw new Error('no_profile'); // not the game server's answer: not signed in
    setSession(res.token, res.profile);
    try { await pullGold(); } catch { /* the gold stays on the server until the next pull */ }
    if (session !== res.token) return;
    toast(profile.early ? '⭐ Early buyer detected — perks unlocked!' : profile.balanceError ? 'Connected · tier unknown (balance unavailable right now)' : `Connected · Tier ${profile.tier}`);
    renderMenu(); renderDeck(); if (activeScreen() === 'store') renderStore(false); // opened while signing in
    kickRetry(true); // claims saved on this device first; recovery may take a while
    recoverClaims(wallet).then((n) => { if (n && session === res.token) kickRetry(true); });
  } catch (e) { toast(`Wallet: ${e.message}`, 3000); }
};
/**
 * Move gold bought with gems from the server into this device's save. The pull id is stored first and reused until the
 * reply has been applied, so a reply lost to a reload or a dropped connection is fetched again by the next pull.
 * Pulls take turns across this device's tabs (a lock), so two tabs never pull with different ids at once. Whether an id's
 * gold was applied is kept in the save itself, written together with the gold: never read from the id key, which another
 * tab may have replaced or removed before its save write reached this tab.
 */
const PULL_LOCK_WAIT_MS = 10_000;
async function pullGold() {
  const t = session, w = sessionWallet();
  if (!w) return;
  const k = `bitking.goldPull.v1.${w}`;
  const pull = async () => {
    for (let again = false; session === t; again = true) {
      let id = localStorage.getItem(k);
      if (!id) { id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(k, id); }
      const r = await api('POST', '/api/withdraw-gold', { id }, t);
      if (!isProfile(r.profile, t)) throw new Error('no_profile'); // not the game server's answer: nothing applied, the id stays
      // 0 gold: the server recorded nothing, so the id is still unused and stays (a later pull with it may move gold)
      if (r.gold > 0) {
        editSave(() => {
          const done = Array.isArray(save.pulled) ? save.pulled : [];
          if (done.includes(id)) return; // applied already (by another tab, or before a reload cut this one short)
          save.gold += r.gold;
          save.pulled = [id, ...done].slice(0, 20);
        });
        if (localStorage.getItem(k) === id) localStorage.removeItem(k); // only once the save holds the gold
      }
      adopt(t, r.profile);
      // A reused id answers only its own earlier pull: gold credited since (a second purchase) is still on the server.
      // A fresh id moves everything, so this repeats at most once.
      if (again || !(r.profile.gold > 0)) return;
    }
  };
  if (!navigator.locks?.request) return pull();
  // wait for a pull in flight (any tab), but not for good: a request that never answers must not stop every later pull
  let granted = false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), PULL_LOCK_WAIT_MS);
  try {
    return await navigator.locks.request(k, { signal: stop.signal }, () => { granted = true; clearTimeout(timer); return pull(); });
  } catch (e) {
    if (granted) throw e;
    return pull(); // waited too long: pull anyway (the record in the save still keeps one id's gold from being added twice)
  } finally { clearTimeout(timer); }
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
    oracle: ['Healer', 'A tree-frog shaman who heals allied troops with glowing swamp water. Speaks only in riddles.', 'The pond remembers.'],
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
function renderStore(kick = true) {
  $('gemPill2').textContent = `💎 ${profile ? profile.gems : '—'}`;
  const perks = $('perks'), ti = $('tokenItems'), gi = $('gemItems'), bi = $('burnItems');
  perks.innerHTML = ''; ti.innerHTML = ''; gi.innerHTML = ''; bi.innerHTML = '';
  document.querySelectorAll('#store .cfgnote').forEach((n) => n.remove()); // notices sit next to the lists: redrawn below
  if (!cfg) {
    perks.innerHTML = '<div class="perk">Store server offline. Battles still work.</div>';
    loadConfig().then((c) => { if (c && activeScreen() === 'store') renderStore(); });
    return;
  }
  if (!session) perks.innerHTML = '<div class="perk">Connect your wallet to buy with the token and unlock holder perks.</div>';
  else {
    const holder = profile.balanceError ? 'balance unavailable right now (gem packs still get your tier bonus when credited)'
      : `Tier <b>${profile.tier}</b> · balance ${profile.balance.toLocaleString()} · gem bonus <b>+${Math.round((profile.gemMultiplier - 1) * 100)}%</b>`;
    perks.innerHTML = `<div class="perk">${short(profile.wallet)} · ${holder}${profile.early ? `<br>⭐ <b>Early Buyer</b>: Genesis tower aura + ${cfg.earlyBuyer.burnDiscountPct}% off exclusive characters` : ''} <button class="pill" id="signOutBtn">Sign out</button></div>`;
    $('signOutBtn').onclick = signOut;
    if (profile.canClaimEarly) perks.appendChild(claimBtn(`Claim ${cfg.earlyBuyer.welcomeGems} early-buyer gems`, 'early'));
    if (profile.canClaimDaily) perks.appendChild(claimBtn(`Claim daily ${profile.dailyGems} gems`, 'daily'));
    const skins = profile.entitlements.filter((e) => e.startsWith('skin_'));
    if (skins.length) {
      const d = document.createElement('div'); d.className = 'perk'; d.innerHTML = 'Tower skin: ';
      for (const s of [null, ...skins]) {
        const b = document.createElement('button'); b.className = 'pill'; b.style.marginRight = '6px';
        b.textContent = (save.skin === s ? '✓ ' : '') + (s ? { skin_royal: 'Golden Bull', skin_genesis: 'Genesis' }[s] || s : 'Default');
        b.onclick = () => { editSave(() => { save.skin = s; }); renderStore(); };
        d.appendChild(b);
      }
      perks.appendChild(d);
    }
  }
  for (const [id, it] of Object.entries(cfg.burnItems || {})) {
    const c = CARDS[it.card], has = !!profile?.entitlements.includes('card_' + it.card), pending = isPending(id);
    if (!c) continue; // added by a newer deploy than this tab's game code: a reload shows it
    if (profile?.burnPrices && !(id in profile.burnPrices) && !has && !pending) continue; // no longer sold
    const price = profile?.burnPrices?.[id] ?? it.priceTokens;
    const label = has ? 'Owned ✓' : pending ? '⏳ Confirming…' : `🔥 Burn ${price.toLocaleString()}`;
    const el = item(c.name, `<img class="excl" src="assets/${it.card}.webp" alt=""><b>${c.role}</b><br>${c.ability}`, label, !session || !cfg.burnEnabled || has || pending || burning, () => burnForExclusive(id));
    el.classList.add('exclusive'); bi.appendChild(el);
  }
  if (!cfg.burnEnabled) bi.insertAdjacentHTML('beforebegin', '<p class="fine cfgnote" style="opacity:.8">Burning is not configured on this server yet.</p>');
  loadBurnStats();
  if (session && kick) kickRetry();
  for (const [id, it] of Object.entries(cfg.tokenItems)) {
    const mult = profile?.gemMultiplier || 1; // bonus rounded like the server's gemsWithBonus
    const bonus = profile?.balanceError ? ' + your tier bonus' : mult > 1 ? ` → <b>${Math.floor((it.gems * Math.round(mult * 100)) / 100)}</b> with your bonus` : '';
    const shownMult = profile && !profile.balanceError ? profile.gemMultiplier : null; // the bonus this button shows (a later profile may differ)
    ti.appendChild(item(it.name, `${it.gems} gems${bonus}`, `${it.priceTokens.toLocaleString()} tokens`, !session || !cfg.tokenEnabled || buying, () => buyWithToken(id, it, shownMult)));
  }
  if (!cfg.tokenEnabled) ti.insertAdjacentHTML('beforebegin', '<p class="fine cfgnote" style="opacity:.8">Token payments are not configured on this server yet.</p>');
  for (const [id, it] of Object.entries(cfg.gemItems)) {
    const ent = it.grants.entitlement, has = ent && profile?.entitlements.includes(ent);
    gi.appendChild(item(it.name, it.grants.gold ? `${it.grants.gold} gold` : has ? 'Owned' : 'Unlock forever', `${it.cost} 💎`, !session || has || profile.gems < it.cost || spending, () => spendGems(id, it)));
  }
  $('tierTable').innerHTML = `<table><tr><th>Tier</th><th>Hold</th><th>Gem bonus</th><th>Daily</th></tr>${cfg.tiers.map((t) => `<tr${profile && !profile.balanceError && profile.tier === t.name ? ' style="color:#ffd23f"' : ''}><td>${t.name}</td><td>${t.min.toLocaleString()}+</td><td>+${Math.round(t.bonus * 100)}%</td><td>${t.daily}💎</td></tr>`).join('')}<tr><td>⭐ Early buyer</td><td>snapshot</td><td>+${Math.round(cfg.earlyBuyer.bonus * 100)}% extra</td><td>${cfg.earlyBuyer.welcomeGems > 0 ? `${cfg.earlyBuyer.welcomeGems}💎 once` : '—'}</td></tr></table>`;
}
function item(title, desc, price, disabled, onBuy) {
  const d = document.createElement('div'); d.className = 'item';
  d.innerHTML = `<div class="t">${title}</div><div class="d">${desc}</div>`;
  const b = document.createElement('button'); b.className = 'btn gold'; b.textContent = price; b.disabled = disabled; b.onclick = onBuy;
  d.appendChild(b); return d;
}
const claimingKinds = new Set(); // claims on their way: a redrawn Store must not offer them again meanwhile
function claimBtn(label, kind) {
  const b = document.createElement('button'); b.className = 'btn gold'; b.textContent = label;
  b.disabled = claimingKinds.has(kind);
  b.onclick = async () => {
    if (claimingKinds.has(kind)) return; // a double tap: one claim at a time (the second would only be refused)
    claimingKinds.add(kind); b.disabled = true;
    const t = session;
    try {
      const r = await api('POST', '/api/claim', { kind }, t);
      if (session === t && !isProfile(r.profile, t)) throw new Error('no_profile'); // a page from something in between: no clear answer
      if (adopt(t, r.profile)) { toast('Claimed!'); renderStore(); }
    } catch (e) {
      if (e.status === 401) return;
      // no clear answer: the server may have credited it; refused: this tab's profile is behind (e.g. claimed in another tab)
      toast(e.status === undefined && e.message !== 'no_profile' ? 'Connection lost. Check your gems before claiming again.' : unclear(e) ? 'No clear answer from the store. Check your gems before claiming again.'
        : e.message === 'balance_unavailable' ? 'Your token balance cannot be read right now. Try again in a minute.' : e.message, 3500);
      if (unclear(e) || e.status === 409) await refreshProfile(t);
    } finally {
      claimingKinds.delete(kind); b.disabled = false;
      if (!b.isConnected && activeScreen() === 'store') renderStore(false); // a button drawn meanwhile was disabled
    }
  };
  const d = document.createElement('div'); d.className = 'perk'; d.appendChild(b); return d;
}
/** Buy `shown` (the offer exactly as this button showed it: the server refuses it if the offer changed since). */
let spending = false; // one gem purchase at a time: a double tap must not buy twice
async function spendGems(itemId, shown) {
  if (spending) return;
  spending = true;
  // released once the server answered AND at least a second after the tap (the second tap of a double tap can land
  // after a fast reply); never held for the gold pull, which may be slow
  const tapped = Date.now();
  const release = () => setTimeout(() => { spending = false; renderMenu(); if (activeScreen() === 'store') renderStore(); }, Math.max(0, 1000 - (Date.now() - tapped)));
  const redraw = () => { renderMenu(); if (activeScreen() === 'store') renderStore(); };
  redraw(); // greys the buttons out
  const t = session;
  let r;
  try {
    r = await api('POST', '/api/spend', { itemId, cost: shown.cost, grants: shown.grants }, t);
    if (session === t && !isProfile(r.profile, t)) throw new Error('no_profile'); // a page from something in between: no clear answer
  }
  catch (e) {
    if (e.message === 'price_changed') { // the store changed since this tab showed it: show the new offer, charge nothing
      // the new offer; the config this tab has stays in use until it arrives (other code reads it meanwhile)
      const fresh = validConfig(await api('GET', '/api/config').catch(() => null)); if (fresh) cfg = fresh;
      release(); redraw();
      return toast('This offer just changed. Check it and tap again.', 3500);
    }
    if (unclear(e)) { // no reply, or a gateway's error page: the server may have completed the purchase
      try { adopt(t, await readProfile(t)); } catch { /* still offline */ }
      release(); redraw();
      try { await pullGold(); } catch { /* the next pull brings any gold */ }
      redraw();
      return toast(`${e.status === undefined && e.message !== 'no_profile' ? 'Connection lost' : 'No clear answer from the store'}. Check your gems and gold before buying again.`, 4000);
    }
    release(); redraw();
    if (e.status !== 401) toast(e.message);
    if (e.status === 402 || e.status === 409) await refreshProfile(t); // not enough gems / already owned: this tab is behind
    return;
  }
  release();
  if (!adopt(t, r.profile)) return;
  redraw();
  // bought: a failed gold pull does not undo that (the gold stays on the server and comes with the next pull)
  let pulled = true;
  try { await pullGold(); } catch { pulled = false; }
  toast(pulled ? 'Purchased!' : 'Purchased! Your gold arrives with the next sign-in, reload or purchase.', 3500);
  redraw();
}

let solana = null;
/** Fails with `msg` after `ms` (a timer, so a request that never answers cannot hold the store's buttons for good). */
const within = (promise, ms, msg) => {
  let timer;
  promise.catch(() => {}); // a late failure after the time ran out is not an error of the page
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(msg)), ms); })]).finally(() => clearTimeout(timer));
};
async function loadSolana() {
  solana ??= await within((async () => {
    // spl-token uses Node's global Buffer; make sure it exists in the browser before loading it.
    if (!globalThis.Buffer) globalThis.Buffer = (await import('https://esm.sh/buffer@6.0.3')).Buffer;
    const [web3, spl] = await Promise.all([import('https://esm.sh/@solana/web3.js@1.98.0'), import('https://esm.sh/@solana/spl-token@0.4.9')]);
    return { web3, spl };
  })(), 30_000, 'the wallet library did not load (check your connection)');
  return solana;
}
const RPC_WAIT_MS = 20_000;
/** The browser's RPC connection: each request that gets no answer fails after RPC_WAIT_MS instead of waiting forever. */
function browserConn(web3) {
  const fetchBounded = (url, opts = {}) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new Error('the Solana RPC did not answer')), RPC_WAIT_MS); // a no-op once the body was read
    return fetch(url, { ...opts, signal: opts.signal ? AbortSignal.any([opts.signal, stop.signal]) : stop.signal });
  };
  return new web3.Connection(cfg.clientRpc, { commitment: 'confirmed', fetch: fetchBounded });
}
let buying = false;
async function buyWithToken(itemId, shown, shownMult) {
  const p = provider(); if (!p) return toast('Phantom not found');
  if (buying) return;
  buying = true;
  let pb = null;
  try {
    toast('Preparing transaction…', 10000);
    // Current price from the server (this tab may have loaded before a price change).
    const fresh = validConfig(await api('GET', '/api/config'));
    if (!fresh) return toast('Store unavailable, try again', 3000);
    cfg = fresh;
    // the fresh config may list a character this tab's profile has no price for yet: refresh it so the store shows it
    if (profile?.burnPrices && Object.keys(cfg.burnItems).some((id) => !(id in profile.burnPrices))) {
      const t = session;
      readProfile(t).then((pr) => { if (adopt(t, pr) && activeScreen() === 'store') renderStore(); }).catch(() => {});
    }
    const it = cfg.tokenItems[itemId];
    if (!it) return toast('That pack is no longer sold', 3000);
    if (it.priceTokens !== shown.priceTokens) return toast(`The price changed to ${it.priceTokens.toLocaleString()} tokens. Tap again to buy.`, 4000);
    const { web3, spl } = await loadSolana();
    const conn = browserConn(web3);
    const wallet = sessionWallet();
    const owner = await walletKey(p);
    if (!wallet || !owner || owner.toString() !== wallet) return toast('Switch Phantom to the wallet you signed in with', 4000);
    const mint = new web3.PublicKey(cfg.mint), treasury = new web3.PublicKey(cfg.treasury);
    const mintAcc = await conn.getParsedAccountInfo(mint);
    const programId = mintAcc.value.owner; // legacy SPL Token or Token-2022
    const decimals = mintAcc.value.data.parsed.info.decimals;
    const amount = BigInt(it.priceTokens) * 10n ** BigInt(decimals);
    const from = await pickTokenAccount(conn, spl, mint, owner, programId, amount, it.priceTokens);
    if (!from) return;
    const to = spl.getAssociatedTokenAddressSync(mint, treasury, true, programId); // the treasury may be a multisig vault (off-curve)
    const tx = new web3.Transaction().add(
      spl.createAssociatedTokenAccountIdempotentInstruction(owner, to, treasury, mint, programId),
      spl.createTransferCheckedInstruction(from, mint, to, owner, amount, decimals, [], programId),
      new web3.TransactionInstruction({ keys: [], programId: new web3.PublicKey(MEMO_PROGRAM), data: new TextEncoder().encode(`BitKing pack: ${itemId}`) }), // lets another device find it
    );
    // A Phantom connect/unlock popup may have stayed open past a treasury move, a retirement or a price change: check
    // again. From here on, the blockhash expiry (about a minute) bounds the time until the payment lands, inside the grace.
    const again = validConfig(await api('GET', '/api/config'));
    if (!again) return toast('Store unavailable, try again. Nothing was sent.', 3000);
    const now = again.tokenItems[itemId];
    if (!again.tokenEnabled || again.treasury !== cfg.treasury || again.mint !== cfg.mint || now?.priceTokens !== it.priceTokens) {
      cfg = again; // the store re-renders with it (finally)
      return toast(now && again.tokenEnabled ? 'The store changed while your wallet was open. Nothing was sent. Check it and tap again.' : 'That pack is no longer sold. Nothing was sent.', 4000);
    }
    // The tier bonus counts as of the payment (live balance, tier table then in effect), and the button showed it from a
    // profile that may be hours old: read it again, so nobody pays for a bonus the server no longer grants.
    const t = session, pr = await readProfile(t, '?fresh=1'); // fresh: not the server's cached balance
    if (!adopt(t, pr)) return toast('Signed out. Nothing was sent.', 3000);
    if (shownMult > 1 && pr.balanceError) return toast('Your gem bonus cannot be checked right now. Nothing was sent. Try again in a minute.', 4500);
    if (shownMult !== null && !pr.balanceError && Math.round(pr.gemMultiplier * 100) < Math.round(shownMult * 100)) {
      return toast(`Your gem bonus is now +${Math.round((pr.gemMultiplier - 1) * 100)}% (tier ${pr.tier}). Nothing was sent. Check it and tap again.`, 4500);
    }
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    tx.recentBlockhash = blockhash; tx.feePayer = owner;
    toast('Approve in your wallet…', 30000);
    let signature;
    try { ({ signature } = await p.signAndSendTransaction(tx)); } catch (e) { return toast(`Purchase not sent: ${e.message}`, 4000); }
    pb = { kind: 'purchase', signature, itemId, wallet, at: Date.now(), lastValidBlockHeight };
    addPending(pb);
    toast('Confirming on Solana…', 60000);
    await finishClaim(conn, pb, blockhash);
  } catch (e) {
    if (pb) toast('Payment sent and still confirming. Your gems will be credited automatically.', 5000);
    else toast(`Purchase failed: ${e.message}`, 4000);
  } finally { buying = false; renderMenu(); if (activeScreen() === 'store') renderStore(); } // a credit may have landed
}

/** A token account of `owner` for `mint` holding at least `amount` (the ATA first). Toasts and returns null if none. */
async function pickTokenAccount(conn, spl, mint, owner, programId, amount, wholeTokens) {
  const ata = spl.getAssociatedTokenAddressSync(mint, owner, false, programId);
  const res = await conn.getParsedTokenAccountsByOwner(owner, { mint });
  const accs = res.value.map((a) => ({ pubkey: a.pubkey, amount: BigInt(a.account.data.parsed.info.tokenAmount.amount), state: a.account.data.parsed.info.state }));
  const usable = accs.filter((a) => a.state === 'initialized' && a.amount >= amount);
  const pick = usable.find((a) => a.pubkey.equals(ata)) || usable.sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0))[0];
  if (pick) return pick.pubkey;
  const total = accs.reduce((t, a) => t + a.amount, 0n);
  toast(total >= amount ? 'Your tokens are split across several token accounts. Send them to yourself in Phantom to merge them, then try again.' : `You need ${wholeTokens.toLocaleString()} tokens in this wallet`, 5000);
  return null;
}

// ---------- exclusive characters: burn to unlock ----------
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
// Signed transactions (burns and gem-pack payments) waiting for the server to credit them. Kept until settled.
const PENDING_KEY = 'bitking.pendingBurns.v1';
const CLAIM_WINDOW_MS = 30 * 24 * 3600_000; // server: CLAIM_WINDOW_SEC
const pendingClaims = () => JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
const setPendingClaims = (l) => localStorage.setItem(PENDING_KEY, JSON.stringify(l));
const addPending = (pb) => setPendingClaims([...pendingClaims(), pb]);
// Signatures settled on this device, so recovery does not claim them again on every sign-in.
const SETTLED_KEY = 'bitking.settledClaims.v1';
const settledClaims = () => JSON.parse(localStorage.getItem(SETTLED_KEY) || '[]');
const removePending = (sig) => { // called once a claim is settled
  setPendingClaims(pendingClaims().filter((x) => x.signature !== sig));
  localStorage.setItem(SETTLED_KEY, JSON.stringify([...settledClaims().filter((x) => x !== sig), sig].slice(-1000)));
};
const isPending = (itemId) => !!session && pendingClaims().some((x) => x.wallet === sessionWallet() && x.itemId === itemId && x.kind !== 'purchase');
const fmt = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadBurnStats() {
  try {
    const s = await api('GET', '/api/burns');
    const n = s.unlocks ?? s.count;
    $('burnStats').innerHTML = `🔥 <b>${fmt(s.totalBurned)}</b> tokens burned by players · ${n} unlock${n === 1 ? '' : 's'}${s.supply ? `<br>Total supply now <b>${fmt(s.supply.tokens)}</b>` : ''}`;
  } catch { $('burnStats').textContent = '🔥 Burn tracker unavailable'; }
}

async function chainRpc(method, params) {
  const r = await fetch(cfg.clientRpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15_000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
/** True only when the chain proves the transaction can never land: unknown signature AND its blockhash has expired. */
async function neverLanded(pb) {
  if (!pb.lastValidBlockHeight) return false;
  try {
    const st = (await chainRpc('getSignatureStatuses', [[pb.signature], { searchTransactionHistory: true }]))?.value?.[0];
    if (st) return false;
    return (await chainRpc('getBlockHeight', [{ commitment: 'finalized' }])) > pb.lastValidBlockHeight;
  } catch { return false; }
}

/**
 * Burns and gem-pack payments this wallet sent within the claim window, found on-chain by their memo, are added to the
 * pending list: a claim left pending on another device or browser, or whose saved entry was lost (site data cleared),
 * is still credited. Already-credited ones come back as `alreadyClaimed` (silently). Returns how many were added; never throws.
 * The RPC lists every transaction that merely MENTIONS the wallet, and anyone can send one with a BitKing memo, so a
 * candidate is kept only if this wallet paid its fee (the client always builds ours that way). Ones that are not ours
 * are remembered while the scan reaches them, so a flood of fakes is worked through 100 per sign-in. One list per wallet:
 * a scan prunes only the list of the wallet it scanned (another wallet's sign-in must not forget this one's fakes).
 */
const OLD_FOREIGN_KEY = 'bitking.foreignClaims.v1', foreignKey = (w) => `${OLD_FOREIGN_KEY}.${w}`;
async function recoverClaims(wallet) {
  try {
    if (!(await loadConfig())) return 0;
    // the device-wide list of older versions: the first wallet to sign in keeps what its scan still reaches
    const foreign = [...JSON.parse(localStorage.getItem(foreignKey(wallet)) || '[]'), ...JSON.parse(localStorage.getItem(OLD_FOREIGN_KEY) || '[]')];
    const known = new Set([...pendingClaims().map((x) => x.signature), ...settledClaims(), ...foreign]);
    const found = [], scanned = new Set();
    let before;
    scan: for (let page = 0; page < 20; page++) { // newest first, back to the start of the claim window (at most 20,000)
      const sigs = await chainRpc('getSignaturesForAddress', [wallet, { limit: 1000, commitment: 'confirmed', ...(before && { before }) }]);
      for (const s of sigs || []) {
        if (s.blockTime && Date.now() - s.blockTime * 1000 > CLAIM_WINDOW_MS) break scan;
        scanned.add(s.signature);
        const m = /BitKing (burn|pack): ([A-Za-z0-9_]+)/.exec(s.memo || '');
        if (!m || s.err !== null || known.has(s.signature)) continue;
        if (m[1] === 'burn' ? !cfg.burnEnabled : !(cfg.packClaims ?? cfg.tokenEnabled)) continue; // this server does not credit that kind
        found.push({ kind: m[1] === 'burn' ? 'burn' : 'purchase', signature: s.signature, itemId: m[2], wallet, at: (s.blockTime || Date.now() / 1000) * 1000, recovered: true });
      }
      if (!sigs || sigs.length < 1000) break;
      before = sigs.at(-1).signature;
    }
    // Is it ours? Up to 100 answers per sign-in (at most 200 lookups), newest first, 4 at a time.
    const mine = [], notMine = [], queue = found.slice();
    let calls = 0;
    const get = (sig, v) => { calls++; return chainRpc('getTransaction', [sig, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: v }]); };
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let x; mine.length + notMine.length < 100 && calls < 200 && (x = queue.shift());) {
        let tx;
        try { tx = await get(x.signature, 1); } catch (e) {
          if (!/version/i.test(e.message)) continue; // timeout, rate limit...: asked again at the next sign-in
          try { tx = await get(x.signature, 0); } catch (e2) {
            if (/version/i.test(e2.message)) notMine.push(x); // a version this client never sends: not ours
            continue;
          }
        }
        if (!tx) continue; // not visible yet: asked again at the next sign-in
        const payer = tx.transaction?.message?.accountKeys?.[0];
        ((payer?.pubkey ?? payer) === wallet ? mine : notMine).push(x);
      }
    }));
    // Remembered for as long as the scan still reaches them (30 days / 20,000 transactions), never cut by count:
    // a forgotten fake would take a slot again and could keep an older real claim out of reach.
    try {
      localStorage.setItem(foreignKey(wallet), JSON.stringify([...new Set([...foreign.filter((sig) => scanned.has(sig)), ...notMine.map((x) => x.signature)])]));
      localStorage.removeItem(OLD_FOREIGN_KEY);
    } catch { /* storage full */ }
    const now = new Set(pendingClaims().map((x) => x.signature)); // may have changed while scanning
    const add = mine.filter((x) => !now.has(x.signature));
    if (add.length) setPendingClaims([...pendingClaims(), ...add]);
    return add.length;
  } catch { return 0; /* the chain RPC is optional here: claims saved on this device still work */ }
}

const claiming = new Set(); // signatures a finishClaim() is working on right now (retryPending leaves them alone)

/** Ask the server to credit one signed transaction. Returns true once settled (credited, or finally rejected); false to keep it; null when rate-limited. */
async function settleClaim(pb) {
  const token = session;
  if (!token || sessionWallet() !== pb.wallet) return false; // only the wallet that sent it can claim it: keep it
  const burn = pb.kind !== 'purchase';
  const name = ((burn ? cfg?.burnItems : cfg?.tokenItems) || {})[pb.itemId]?.name || pb.itemId;
  try {
    const res = await api('POST', burn ? '/api/burn' : '/api/purchase', { itemId: pb.itemId, signature: pb.signature }, token);
    if (!res?.profile) return false; // not the game server's answer (e.g. a page served by something in between): retry
    adopt(token, res.profile); // the player may have switched wallets meanwhile
    // settled before (by another tab of this wallet, or a reply lost on the way): its outcome is still news to this tab
    const outcome = res.unlocked || res.credited !== undefined;
    if (res.alreadyClaimed && (pb.recovered || !outcome)) { if (!pb.recovered) toast('Already credited ✓'); }
    else if (!burn) toast(res.notOnSale ? `${name} was not on sale when that payment landed: +${res.credited} gems for what arrived 💎` : res.underpaid ? `That payment was below the ${name} price: +${res.credited} gems for what arrived 💎` : `+${res.credited} gems credited 💎`, 4000);
    else if (res.notOnSale) toast(`${name} was not on sale when that burn landed: +${res.credited} gems instead 💎`, 4500);
    else if (res.underburned) toast(`That burn was below the ${name} price: +${res.credited} gems instead 💎`, 4500);
    else if (res.duplicate) toast(`You already own ${name}: +${res.credited} gems instead 💎`, 4000);
    else toast(res.burnedTokens !== undefined ? `🔥 Burned ${fmt(res.burnedTokens)} tokens. ${name} unlocked!` : `${name} unlocked!`, 4000);
    return true;
  } catch (e) {
    if (e.final) { // the game server's definitive no (e.g. someone else's transaction)
      if (!pb.recovered) toast(`${burn ? 'Burn' : 'Payment'} not accepted: ${e.message}`, 4500); // a recovered one may not even be ours
      return true;
    }
    // Anything else (not visible yet, busy, signed out, proxy error page, network): keep it and retry.
    if (e.message === 'tx_not_found' && await neverLanded(pb)) {
      toast(`The ${burn ? 'burn' : 'payment'} for ${name} never reached Solana. No tokens were spent.`, 4500);
      return true;
    }
    if (Date.now() - pb.at > CLAIM_WINDOW_MS + 3600_000) { // past the claim window the server refuses it anyway
      if (!pb.recovered) toast(`The ${burn ? 'burn' : 'payment'} for ${name} is older than 30 days and can no longer be claimed.`, 5000);
      return true;
    }
    return e.status === 429 ? null : false; // null: rate-limited, the caller should stop this pass
  }
}

let cfgLoading = null;
/** /api/config, fetched again whenever it is missing (e.g. the page loaded during a server restart). */
const validConfig = (c) => (c && typeof c.tokenItems === 'object' && c.tokenItems && typeof c.burnItems === 'object' && c.burnItems ? c : null);
function loadConfig() {
  if (cfg) return Promise.resolve(cfg);
  return (cfgLoading ??= api('GET', '/api/config').then((c) => (cfg = validConfig(c))).catch(() => null).finally(() => { cfgLoading = null; }));
}

let retrying = false, retryTimer = null, retryDelay = 5000;
/** Retry pending claims now (unless a retry is already scheduled), then back off 5s → 2 min while any remain. */
function kickRetry(reset = false) {
  if (reset) { retryDelay = 5000; clearTimeout(retryTimer); retryTimer = null; }
  if (!retryTimer) retryPending();
}
async function retryPending() {
  if (retrying || !session) return;
  retrying = true;
  let settled = 0;
  try {
    if (await loadConfig()) {
      // this wallet's claims, the ones sent from this device before the ones recovered from the chain
      const mine = pendingClaims().filter((x) => x.wallet === sessionWallet()).sort((a, b) => !!a.recovered - !!b.recovered);
      for (const pb of mine) {
        // being claimed right now, or settled since this pass started (e.g. by the burn's own finishClaim): not again
        if (claiming.has(pb.signature) || !pendingClaims().some((x) => x.signature === pb.signature)) continue;
        const r = await settleClaim(pb);
        if (r) { removePending(pb.signature); settled++; }
        if (r === null || !session) break; // rate-limited: the rest waits for the next pass
      }
    }
  } finally { retrying = false; }
  clearTimeout(retryTimer); retryTimer = null;
  const left = !!session && pendingClaims().some((x) => x.wallet === sessionWallet()); // incl. any added during this pass
  if (left) { retryTimer = setTimeout(() => { retryTimer = null; retryPending(); }, retryDelay); retryDelay = Math.min(retryDelay * 2, 120_000); }
  else retryDelay = 5000;
  if (settled) { renderMenu(); if (activeScreen() === 'store') renderStore(); if (activeScreen() === 'deck') renderDeck(); }
}

/** After the wallet sent a transaction: wait for it, then claim it. Never reports "failed": the tokens may be gone. */
const CONFIRM_WAIT_MS = 90_000; // a blockhash lives about 60-90 s; a browser RPC that stopped answering would never end the wait
async function finishClaim(conn, pb, blockhash) {
  const mine = () => sessionWallet() === pb.wallet;
  claiming.add(pb.signature);
  try {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), CONFIRM_WAIT_MS);
    try { await conn.confirmTransaction({ signature: pb.signature, blockhash, lastValidBlockHeight: pb.lastValidBlockHeight, abortSignal: stop.signal }, 'confirmed'); }
    catch { /* timeout or expiry here does not prove anything; the server (its own RPC) and the chain decide */ }
    finally { clearTimeout(timer); }
    for (let i = 0; i < 4 && mine(); i++) {
      if (await settleClaim(pb)) { removePending(pb.signature); return true; }
      if (mine()) await sleep(3000);
    }
  } finally { claiming.delete(pb.signature); }
  const what = pb.kind === 'purchase' ? 'Payment' : 'Burn';
  toast(mine() ? `${what} sent and still confirming. It will finish automatically: keep the Store open or come back later.`
    : `${what} sent from ${short(pb.wallet)}. Connect that wallet again to finish.`, 6000);
  kickRetry(true);
  return false;
}

let burning = false;
async function burnForExclusive(itemId) {
  const p = provider(); if (!p) return toast('Phantom not found');
  if (burning) return;
  if (isPending(itemId)) { // sent from another tab (this tab's Store was drawn before): say so instead of doing nothing
    if (activeScreen() === 'store') renderStore(false);
    return toast(`A burn for ${cfg.burnItems[itemId]?.name || 'that character'} is already confirming.`, 3500);
  }
  const it = cfg.burnItems[itemId];
  if (!it) { if (activeScreen() === 'store') renderStore(); return toast('That character is no longer available', 3000); } // config refreshed meanwhile
  const name = it.name;
  burning = true; renderStore();
  let pb = null;
  try {
    // Fresh profile first: proves the session is still alive and gives the current price.
    const t = session;
    try { if (!adopt(t, await readProfile(t))) return; } catch (e) { if (e.status !== 401) toast(`Store unavailable: ${e.message}`, 4000); return; }
    if (profile.entitlements.includes('card_' + it.card)) return toast(`You already own ${name}`);
    const price = profile.burnPrices[itemId];
    if (price === undefined) { delete cfg.burnItems[itemId]; return toast(`${name} is no longer available`, 3000); } // retired since this tab loaded
    if (!confirm(`Burn ${price.toLocaleString()} tokens to unlock ${name}?\n\nBurned tokens are destroyed forever and removed from the total supply. This cannot be undone.`)) return;
    toast('Preparing burn…', 10000);
    const { web3, spl } = await loadSolana();
    const conn = browserConn(web3);
    const wallet = sessionWallet();
    const owner = await walletKey(p);
    if (!wallet || profile.wallet !== wallet || !owner || owner.toString() !== wallet) return toast('Switch Phantom to the wallet you signed in with', 4000);
    const mint = new web3.PublicKey(cfg.mint);
    const mintAcc = await conn.getParsedAccountInfo(mint);
    const programId = mintAcc.value.owner; // legacy SPL Token or Token-2022
    const decimals = mintAcc.value.data.parsed.info.decimals;
    const amount = BigInt(price) * 10n ** BigInt(decimals);
    const from = await pickTokenAccount(conn, spl, mint, owner, programId, amount, price);
    if (!from) return;
    const tx = new web3.Transaction().add(
      spl.createBurnCheckedInstruction(from, mint, owner, amount, decimals, [], programId),
      new web3.TransactionInstruction({ keys: [], programId: new web3.PublicKey(MEMO_PROGRAM), data: new TextEncoder().encode(`BitKing burn: ${itemId}`) }),
    );
    // The dialog or a Phantom popup may have stayed open past a retirement or a price change: check again. From here on,
    // the blockhash expiry (about a minute) bounds the time until the burn lands, well inside the server's grace.
    try { if (!adopt(t, await readProfile(t))) return; } catch (e) { if (e.status !== 401) toast(`Store unavailable: ${e.message}`, 4000); return; }
    if (profile.entitlements.includes('card_' + it.card)) return toast(`You already own ${name}. Nothing was burned.`, 4000); // e.g. another tab
    if (isPending(itemId)) return toast(`A burn for ${name} is already confirming. Nothing was burned.`, 4000);
    if (profile.burnPrices[itemId] !== price) {
      if (profile.burnPrices[itemId] === undefined) delete cfg.burnItems[itemId];
      return toast(`${name} is no longer available at that price. Nothing was burned.`, 4000);
    }
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    tx.recentBlockhash = blockhash; tx.feePayer = owner;
    toast('Approve the burn in your wallet…', 30000);
    let signature;
    try { ({ signature } = await p.signAndSendTransaction(tx)); } catch (e) { return toast(`Burn not sent: ${e.message}`, 4000); }
    // Remember it before anything else can fail (nothing above may read state that changed while the wallet was open).
    pb = { kind: 'burn', signature, itemId, wallet, at: Date.now(), lastValidBlockHeight };
    addPending(pb);
    renderStore();
    toast('Burning on Solana…', 60000);
    await finishClaim(conn, pb, blockhash);
  } catch (e) {
    if (pb) toast('Burn sent and still confirming. It will finish automatically.', 5000);
    else toast(`Burn not sent: ${e.message}`, 4000);
  } finally {
    burning = false;
    renderMenu(); // a refund in gems may have landed
    if (activeScreen() === 'store') renderStore();
    renderDeck();
  }
}

// ---------- boot ----------
loadConfig();
renderDeck();
show('menu');
// Same tab reloaded: resume the session without asking for a new signature.
const savedSession = sessionStorage.getItem(SESSION_KEY);
if (savedSession) {
  readProfile(savedSession).then((prof) => { // anything but a real profile: not resumed (the next reload tries again)
    if (session) return; // signed in by hand meanwhile
    setSession(savedSession, prof);
    provider()?.connect({ onlyIfTrusted: true }).catch(() => {}); // silent for an approved site; burns connect again if needed
    renderMenu(); renderDeck(); if (activeScreen() === 'store') renderStore();
    kickRetry(true);
    // a purchase's gold-pull reply may have been lost to this reload: the stored pull id brings it back (a pull with
    // nothing to move changes nothing, so this is not gated on the profile's gold)
    pullGold().catch(() => {}).finally(() => { renderMenu(); if (activeScreen() === 'deck') renderDeck(); });
  }).catch((e) => { if (e.status === 401) sessionStorage.removeItem(SESSION_KEY); });
}
