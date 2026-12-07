# BitKing

Mobile-first, two-lane tower battle game (original IP). Exclusive characters are unlocked by **burning** your Pump.fun token on Solana; gem packs are paid in the token.

## Play
```bash
cd projects/bitking
npm start          # http://localhost:8080
npm test           # engine, payment, burn and server end-to-end tests
```
No dependencies. Node 20+.

## Game
- 3-minute match vs AI. Destroy the enemy King tower (3 crowns) or have more crowns when time ends.
- **Bits** = energy (max 10, ×2 in the last 60s). Drag a card onto the arena (or tap card, then tap arena). While aiming you see a ghost of the card, its range or spell radius (green = valid, red = invalid) and the enemy towers' reach.
- 15 cards for everyone + 3 **exclusive Champions** unlocked only by burning the token (see below). Max 1 Champion per deck.
- Each Champion has an ability button (appears while it is on the field): **Stampede** (Bull Champion), **Moonshot** (Astro Alpha), **Tongue Lash** (Swamp Shogun).
- Gold from battles upgrades cards (Lv 1–10, +10% HP/damage per level). Tower and AI card levels match your deck's average card level, rounded down, so an upgrade never puts you behind the AI.
- Overtime: 2 extra minutes, ×2 then ×3 Bits; next tower wins (if two towers fall in the same instant, the first one decides; a later one scores nothing). Side towers crumble 0.5% HP per second so overtime always ends. If still tied, the side with the lowest-HP tower loses.
- A sleeping King wakes when hit or when a side tower falls (gold flash + alert).
- Every stun (Pump Bolt, Moonshot, Tongue Lash) resets the target's attack: its wind-up restarts, Hashrate and Laser Focus build up from zero again, and charges and dashes end. A stun stops actions (moving, attacking, healing, spawning), not the clock: ability and dash cooldowns, slows and a building's lifetime keep counting down.
- Ground units cross the river only by walking over a bridge (flying units and Rocket Shiba cross anywhere). Being pushed apart by other units, knocked back (Liquidation, Stampede) or pulled by Rug Pull never takes a ground unit past the river's middle; Tongue Lash's yank is the one move that can (it lands the target next to the Shogun).
- Pocket: once you destroy an enemy guard tower, you can also deploy on that side of their half, up to 5 tiles from the river (highlighted like your own side while aiming).
- Towers shoot troops first, and a building in their reach only when no troop is in reach. In the pocket only its back part is in a tower's reach (mostly toward the arena's centre line); the 2 tiles nearest the river are out of every tower's reach. Buildings such as the Mining Rig shoot troops only.

## Balance
`public/sim.js` is the single rules engine used by the game and by the simulator.
```bash
node tools/balance-sim.mjs 3000 7 500   # AI vs AI: matches, seed, Champion pairs
```
Metrics: **with-vs-without** (games where exactly one deck has the card: how often that deck wins; target 45–55%), **any Champion vs none**, and the **paired Champion test** (same 7 cards + Champion vs + an ordinary card; target ≤ 52%). Latest run: `tools/balance-results.txt`.

Watchlist (with-vs-without, AI vs AI, seeds 7 and 21): strong: Degen Gremlins (59–62%), Frog Pond (60–61%), Anon Sage, Laser Eyes, The Whale (54–57%); weak: Ribbit Oracle (35–37%), Rocket Shiba (40–41%), Mining Rig (42–45%), Liquidation, Rug Pull (45–48%). The earlier "win% when in deck" metric hid this spread.

## Art & characters
Original crypto-themed art in `public/assets/` (generated for this project). Theme: **Bull Kingdom** (you, orange/gold) vs **Bear Empire** (enemy, purple/crimson).
Palette: navy `#12122B`, royal purple `#4B1E8C`, Bitcoin orange `#F7931A`, gold `#FFC93C`, mint `#2EE6A6`, bear crimson `#E0344B`.

Every card has one ability that gives it a job (stats live in `public/sim.js`):

| Card | Bits | Role | Ability |
|---|---|---|---|
| HODL Knight | 3 | Mini-tank | Diamond Hands: below half HP, takes 25% less damage. |
| Laser Eyes | 3 | Ranged support | Laser Focus: +10% damage per hit on the same target (max +30%). Hits air. |
| The Whale | 5 | Win condition | Targets buildings only. Belly Flop: deals 140 area damage when it dies. |
| Degen Gremlins | 2 | Swarm | Send It: each Gremlin's first hit deals double damage. |
| Anon Sage | 4 | Splash support | Anonymous: cannot be targeted until its first attack (spells still hit). Splash, hits air. |
| Mining Rig | 4 | Building · tank killer | Hashrate: damage doubles after 4 hits on the same target, and doubles again after 8. Ground only. Pulls buildings-only units. |
| Liquidation | 4 | Big spell | Heavy area damage and knockback. 28% damage to towers. |
| Pump Bolt | 2 | Small spell | Stuns for 0.5s and resets attacks (not towers). 20% damage to towers. |
| Shiba Ronin | 4 | Assassin | Moon Dash: dashes to enemy units 2-4.5 tiles away (not buildings), untouchable while dashing. |
| Moon Pups | 3 | Air swarm | Flying: crosses the river anywhere. Only units that hit air, towers, spells and Tongue Lash can hit them. |
| Ribbit Oracle | 3 | Healer | Swamp Water: heals nearby allied troops 40 HP every 1.5s (not itself, towers or buildings; heals don't stack). Hits air. |
| Swamp Sniper | 4 | Ranged control | Poison Dart: slows the target's movement and attacks by 35% for 2s (not towers). Hits air. |
| Bull Champion 🔥 | 5 | Champion | Ground splash. Stampede (tap the button): charges at double speed for 2.5s; the next hit deals 75% bonus damage and knocks back. 14s cooldown. |
| Astro Alpha 🔥 | 5 | Champion · flying | Moonshot (tap the button): rockets onto its target, or else the nearest enemy, within 7.5 tiles, untouchable for 0.8s, then slams down for 100 area damage and a 0.6s stun (not towers). 14s cooldown. Flying, hits air. |
| Swamp Shogun 🔥 | 5 | Champion · control | Tongue Lash (tap the button): yanks the toughest enemy unit within 6.5 tiles (not one still deploying) next to the Shogun, deals 60 damage and stuns it for 0.8s. Pulls flying units too. 13s cooldown. |
| Rocket Shiba | 4 | Fast win condition | Rocket Jump: hops the river anywhere and rushes the nearest building. Targets buildings only. |
| Frog Pond | 5 | Spawner building | Spawns a Froglet every 5s for 40s, and 2 more when destroyed. |
| Rug Pull | 2 | Control spell | Yanks enemies in the area into its center and cancels charges and dashes. 80 damage, 25% to towers. |

🔥 = exclusive Champion (burn to unlock). Pay-to-win gate: a deck with a Champion vs the same deck with an ordinary 8th card wins on average Bull 51.0%, Astro 47.4%, Shogun 49.2% (8 seeds, 16,000 paired games each, ±0.8% at 95% confidence; single runs of 2,000 games range 45–53% from sampling noise). Bull stays on the watchlist. Details: `tools/balance-results.txt`. Champions add new ways to play, not raw power. Only one Champion per deck, and only one on the field at a time.

Full world, factions and character bios: [LORE.md](LORE.md). Plan: [ROADMAP.md](ROADMAP.md).

## Token store
| Setting | Env var |
|---|---|
| Token mint (Pump.fun CA). Enough for the burn store | `BITKING_MINT` |
| Wallet that receives gem-pack payments (optional; a multisig vault works too) | `BITKING_TREASURY` |
| After moving the treasury: the old address and the unix time (seconds) of the switch, comma-separated (`address@1767225600,...`). Payments that landed there before the switch, or up to 10 minutes after, are still credited. Keep each for at least 31 days after the switch | `BITKING_PREVIOUS_TREASURIES` |
| Server RPC (can be a private/keyed URL) | `SOLANA_RPC_URL` |
| Browser RPC (public only, never keyed) | `CLIENT_RPC_URL` |
| Data folder | `BITKING_DATA_DIR` (default `data/`) |
| Behind reverse proxies: how many append to `X-Forwarded-For` (usually 1). The client IP is read that many entries from the right; that is only safe if nobody can reach Node except the proxy (set `HOST=127.0.0.1` or firewall the port) | `TRUST_PROXY=1` |
| Bind address (default: all interfaces) | `HOST` |
| Session signing key (optional, 32+ characters; default: random key saved in `data/secret`). The server refuses to start with a shorter key | `BITKING_SECRET` |
| The site's public origin, e.g. `https://play.example.com` (**set it in production**). It is named in the sign-in message so Phantom can warn when a look-alike site relays a BitKing sign-in. Unset, the request's own host is used, which protects nothing (fine for local testing) | `BITKING_ORIGIN` |

Sign-in: Phantom message signature (moves no funds), in the Sign In With Solana format naming the site (`BITKING_ORIGIN`). Addresses that are small-order Ed25519 points (nobody holds their key, e.g. the System Program `1111…1`) can never sign in. Each sign-in gets its own signed, single-use nonce (5 min), so nobody can block another wallet's sign-in. A server restart voids sign-ins in progress (the player taps Connect again). Sessions are signed tokens (24 h, kept per browser tab): they survive server restarts; deleting `data/secret` or changing `BITKING_SECRET` signs everyone out. **Sign out** (Store) ends the session and releases Phantom so the player can pick another account; pending claims stay saved on the device.

Use a private/keyed `SOLANA_RPC_URL` in production: public RPCs rate-limit, and claims then wait (pending) until the RPC answers. Both RPC URLs must serve transaction history for at least the 30-day claim window (`getSignatureStatuses` with `searchTransactionHistory`; hosted providers do, a pruned self-hosted node does not). Otherwise an old pending claim can look like a transaction that never landed and be dropped.

**Run the server under a supervisor that restarts it (systemd, pm2, Docker `restart: always`) and watch disk space:** if `data/db.json` cannot be written, the server stops rather than report a credit it could not save (clients keep the claim pending and retry).

**Back up `data/` (`db.json` and `secret`).** `db.json` holds every entitlement and every claimed signature; if it is lost, transactions from the last 30 days could be claimed again.

### 🔥 Exclusive characters: burn to unlock
Bull Champion, Astro Alpha and Swamp Shogun can **only** be unlocked by burning the token. Nobody receives burned tokens, not even the treasury: the wallet sends an SPL `BurnChecked`, which destroys the tokens and lowers the mint's total supply on-chain (unlike sending to a "dead" address). Every unlock makes the supply smaller.

1. Player taps **Burn** → confirms a warning that the burn is permanent.
2. Phantom signs one transaction: `BurnChecked` (from the player's own token account, exact price) + a memo `BitKing burn: <item>`.
3. The server fetches the transaction on-chain and unlocks the character only if: it succeeded; the logged-in wallet signed it **and** is the burn authority; the tokens came from an account that wallet owns; the mint matches; burned ≥ the price in effect **when the burn landed** (or the lowest price of the 10 minutes before it: a burn signed just before a price rise still unlocks); the wallet's balance really dropped; it landed < 30 days ago; the signature was never used by another wallet. Works for legacy SPL Token and Token-2022, top-level or inner instructions, legacy/v0/v1 transactions.
4. The signature is saved on the device before anything else. If the chain or the server is slow, the claim stays pending (button shows ⏳) and retries by itself (the client waits at most 90 s for its own RPC to confirm, then asks the server, whose RPC decides; any single request to the browser's RPC gives up after 20 s, so a stalled RPC before signing ends with "Burn not sent" instead of disabled buttons); it is never reported as failed. It is dropped only when the server finally rejects it, when the chain proves the transaction never landed (unknown signature and expired blockhash: no tokens spent), or once it is past the 30-day claim window (the player is told).
   On every sign-in the client also asks the chain RPC (`getSignaturesForAddress`) for this wallet's transactions of the last 30 days (at most 20,000 back) with a `BitKing burn:` / `BitKing pack:` memo of a kind this server sells, and claims any this device has not settled. So a claim left pending on another device or browser, or lost with cleared site data, is still credited; ones already credited are answered silently. That list also holds transactions that only *mention* the wallet, which anyone can send with a fake memo, so each candidate is kept only if this wallet paid its fee (`getTransaction`, up to 100 per sign-in); fakes, and transactions of a version this client never sends, are remembered (per wallet, so another wallet signing in on the same device does not erase them) and skipped while the scan still reaches them. Up to 100 candidates are checked per sign-in, so a flood of fakes delays recovery by one sign-in per 100. Claims saved on the device are retried first, without waiting for this scan. `CLIENT_RPC_URL` must serve `getSignaturesForAddress` and `getTransaction` for 30 days; if it does not, only claims saved on the device are retried.
5. Burns are not wasted: a burn for a character already owned (e.g. two tabs), or below the price (e.g. after a price change), is paid back as gems at the Chest-of-Gems rate (the price the store sells the Chest for at the moment of the claim, so repricing the Chest reprices refunds; a price scheduled in `previousPrices` counts only once it applies; while the Chest is retired, the lowest rate of the packs on sale). Exception: a burn worth less than 1 gem (under ~91 tokens at today's placeholder price) is refused and not credited.
6. Repeating a claim is safe (the same wallet gets the stored result again). Someone else posting your signature cannot block or steal it.

Public burn tracker in the Store (`GET /api/burns`): total burned through the game, number of burns (`count`), characters unlocked (`unlocks`; a duplicate or underpriced burn is refunded as gems, so it counts as a burn but not an unlock), live on-chain supply.

Prices (whole tokens, **placeholders**): `BURN_ITEMS` and `TOKEN_ITEMS` in `server/catalog.js`. Claims can arrive up to 30 days after the transaction, so:
- **Changing a price:** keep the old one in `previousPrices` (see the comment there) so transactions already sent are judged at their price. A claim is judged at the lowest price in effect when it landed or in the 10 minutes before (it may have been signed just before the change), so after a rise the old price still works for 10 minutes. The store always quotes the current price.
- **Removing an item:** set `retired: <unix time in seconds>` instead of deleting it. From then on it is hidden from the store (open tabs refuse the burn too). Transactions that landed before that time, or up to 10 minutes after (signed just before), are still credited normally, so pending claims are safe. Later ones only get gems: a burn as if it were a duplicate, a gem-pack payment at the lowest pack rate.
- **Changing what an item gives** (a pack's `gems`, a burn item's `card`): never edit it in place, or pending claims get the new amount. Retire the item and add a new id (letters, digits and `_` only) with the new value and `since` set to the same time.
- **Moving the treasury:** list the old address in `BITKING_PREVIOUS_TREASURIES` with the time of the switch (see Token store), or payments already sent to it are refused. To stop selling gem packs, retire them, or unset `BITKING_TREASURY` and list it there the same way (payments already sent are still credited). Never change `BITKING_MINT` once players have paid: claims for the old token are refused.
- **Adding a gem pack later:** set `since: <unix time in seconds>` (when it goes on sale), so it does not change how payments that landed before it are credited.

### Gem packs (transfer)
Gem packs are paid with a `TransferChecked` to `BITKING_TREASURY` plus a memo `BitKing pack: <item>` (gems buy gold and cosmetics, never exclusive characters). The client reads the price, the treasury and the player's tier bonus from the server again right before it fetches the blockhash and asks the wallet to sign (after any Phantom unlock popup), so a payment it sends lands well inside the 10-minute grace, and a bonus lower than the button showed (or a reply that is not the server's, such as a captive-portal page) stops the purchase before anything is signed. The server credits gems only if: it succeeded, the player signed it, it carries a `BitKing pack:` memo (so a transfer to the treasury made for any other reason never buys gems), the treasury received ≥ the price in effect **when the payment landed** (or the lowest of the 10 minutes before), the player's balance dropped by ≥ that price, it landed < 30 days ago, and the signature was never used by another wallet. A payment below the price is credited for what arrived, without the tier bonus, at the **lowest** gems-per-token rate of the packs on sale (today the Pouch: 1 gem per 100 tokens), unless that is worth less than 1 gem. The server does not trust the pack named in the memo or the claim, so naming a better-value pack never pays more. It uses the same pending/retry flow as burns (30-day claim window). Tokens with a transfer fee would arrive short and be credited at that lowest rate. To make gem packs burn too, they would need the same burn flow (ask).

Gold bought with gems (Gold Chest) is moved from the server into the device save (battles are client-side, so gold lives on the device). Each pull carries an id that the client keeps until it has applied gold from it, so a reply lost to a reload or a dropped connection is returned again by the next pull (at sign-in, a reload, or the next purchase), for up to a year, however many pulls other devices make meanwhile. The tabs of one device take turns pulling, and the save records which pull ids it has applied (in the same write as the gold), so two tabs pulling at once add the gold exactly once.

### Early-buyer & holder perks
- **Early buyers**: put their wallet addresses in `server/early-buyers.json` (a snapshot you take from your token's holder/trade history). They get **25% off every exclusive burn**, +50% gems on every gem pack, 500 welcome gems and the Genesis tower aura. Burns and payments are judged with the early-buyer terms in effect when they landed: to change or end the discount or bonus, keep the old terms in `EARLY_BUYER.previousTerms` (see `server/catalog.js`); to take a wallet off the list, replace its address with `{ "wallet": "<address>", "until": <unix time> }`. Otherwise pending claims are judged by the new terms (a discounted burn would become a gem refund instead of an unlock).
- **Holder tiers** (live balance): Squire / Knight / Lord / BitKing → +10–60% gems and 10–100 daily gems. A gem pack's bonus uses the tier the wallet had when it paid: its live balance (all its token accounts, read from RPC state that already includes the payment) plus this payment, and never less than what the paying account held just before. So the payment itself never lowers the tier. To change the tier table, keep the old one in `PREVIOUS_TIERS` with the time of the change (see `server/catalog.js`), so payments already sent keep their bonus.
- All prices, thresholds and bonuses: `server/catalog.js`. Bonuses are whole percents (0.15, not 0.125): the server refuses to start otherwise. **Current token prices are placeholders**: set them from your token's real price.

### Tests
- `npm test`: burn verification against two **real mainnet transactions** (`test/fixtures/`) plus attack cases, and server end-to-end tests (real wallet signatures, mock RPC): unlock, safe repeat, duplicate and underburn refunds, someone else's burn, a burn the RPC sees late, a 2-day-old burn and one older than the claim window, malformed signatures and one bad signature in a batched RPC lookup, a griefer racing your claim, overlapping claims from two tabs, nonce spam, forged sign-ins and a replayed sign-in after a restart, an empty or short session secret, upgrading an old database, spoofed `X-Forwarded-For` and IPv6 /64 grouping, a holder-balance outage, underpaid gem packs (credited at the lowest pack rate), gem-pack price history, retired packs and characters (with the 10-minute grace), a price rise just before a payment or burn landed, the gem-pack tier bonus after the payment lowered the balance (also with tokens split across two accounts), a malformed supply answer, packs added later, forged tags with non-ASCII characters, the sign-in message format and `BITKING_ORIGIN`, forged signatures for small-order addresses, exact refund and bonus math, repeating a gold withdrawal (also after many pulls from other devices), concurrent burn-tracker requests sharing one supply lookup, sign-in nonce key rotation, sessions surviving a restart, oversized bodies, malformed URLs.
- `tools/e2e-burn/` (optional, has its own dependencies): real browser + real `@solana/web3.js`/`spl-token` + fake Phantom. Checks the exact transaction the client builds, a dropped connection, a burn the RPC sees late, a transaction that never lands, the config failing to load, the deck and session after a reload, a burn right after a reload (Phantom has to reconnect), Sign out, the price changing, the character being unlocked elsewhere, or the session ending while the confirm dialog is open, a stale tab offering a character retired since it loaded, gems spent in another tab shown as soon as the Store opens (every opening reads the profile again), Connect Wallet without Phantom on an iPhone, an iPad and an Android tablet (the last two send desktop user agents: all open the game in Phantom's app) and on a Mac, a Linux PC, a Linux touch-screen laptop and a Chromebook (told to install it), a character added by a newer deploy, recovering a claim lost on another device from its on-chain memo (ignoring a fake memo transaction someone else paid for, and gem-pack memos on a burn-only server), a failed gold pull during sign-in, a gold pull whose reply was lost (and the purchase still reported as done), two gold pulls sharing an id whose replies arrive out of order, saved claims settling while the chain scan is slow, gold bought in one tab surviving a change in another, a deck saved by a newer version in another tab (and removing a card this version does not know in Deck), two wallets on one device behind a flood of fake memos, the browser's RPC stalling right after a burn, a double tap on a gem-store item, the holder balance being unavailable, a captive-portal page answering instead of the server (on reload, at sign-in, right before a gem-pack payment, and to a gem purchase or a daily claim), two tabs pulling bought gold at the same moment, gem-pack checkout when the treasury moves while the Phantom popup is open, a multisig-vault treasury, spam transactions the RPC cannot return, dropping a claim past the 30-day window, a server restart, an expired session, and the session expiring while the wallet popup is open (the burn stays pending and finishes after signing in again). Needs Playwright with Chromium: `npm i -D playwright && npx playwright install chromium` in that folder (a global install is found only with `NODE_PATH=$(npm root -g)`). Then `cd tools/e2e-burn && npm i && npm test`.

## Before launch (not done yet)
1. Set the mint, treasury and real prices (gem packs and burn prices).
2. Deploy over HTTPS (Phantom requires it, except localhost).
3. PvP would need a server-authoritative match server; battles today are single-player and client-side, so gold and card levels are stored on the device.
4. Apple App Store / Google Play rules require their own in-app purchase for digital goods, so token payments and burns must stay on the web version (or in Phantom's in-app browser). Get legal review on token-for-item sales in your target countries.
5. Marketing: say burns **reduce supply**; do not promise that the burn will raise the token's price. Price promises tied to a team-run mechanism are what regulators treat as an investment pitch.
6. Exclusive ownership is checked by the server, but battles vs AI run on the device. Before PvP, the match server must re-check entitlements.
