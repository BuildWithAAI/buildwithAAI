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
- Gold from battles upgrades cards (Lv 1–10, +10% HP/damage per level). Tower and AI levels match your top-4 card average, so upgrades never make a match one-sided.
- Overtime: 2 extra minutes, ×2 then ×3 Bits; next tower wins. Side towers crumble 0.5% HP per second so overtime always ends. If still tied, the side with the lowest-HP tower loses.
- A sleeping King wakes when hit or when a side tower falls (gold flash + alert).
- Pocket: once you destroy an enemy guard tower, you can deploy on that side of their half.

## Balance
`public/sim.js` is the single rules engine used by the game and by the simulator.
```bash
node tools/balance-sim.mjs 3000 7 500   # AI vs AI: matches, seed, Champion pairs
```
Metrics: **with-vs-without** (games where exactly one deck has the card: how often that deck wins; target 45–55%), **any Champion vs none**, and the **paired Champion test** (same 7 cards + Champion vs + an ordinary card; target ≤ 52%). Latest run: `tools/balance-results.txt`.

Watchlist (with-vs-without, AI vs AI): strong: Anon Sage, Frog Pond, Laser Eyes (56–60%), The Whale (55–56%); weak: Ribbit Oracle (36–39%), Rug Pull, Rocket Shiba, Mining Rig (42–45%). The earlier "win% when in deck" metric hid this spread.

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
| Pump Bolt | 2 | Small spell | Stuns for 0.5s and resets attacks. 20% damage to towers. |
| Shiba Ronin | 4 | Assassin | Moon Dash: dashes to targets 2-4.5 tiles away, untouchable while dashing. |
| Moon Pups | 3 | Air swarm | Flying: crosses the river anywhere. Only ranged units, towers and spells can hit them. |
| Ribbit Oracle | 3 | Healer | Swamp Water: heals nearby allies 40 HP every 1.5s (not itself; heals don't stack). Hits air. |
| Swamp Sniper | 4 | Ranged control | Poison Dart: slows the target's movement and attacks by 35% for 2s. Hits air. |
| Bull Champion 🔥 | 5 | Champion | Stampede (tap the button): charges at double speed for 2.5s; the next hit deals 75% bonus damage and knocks back. 14s cooldown. |
| Astro Alpha 🔥 | 5 | Champion · flying | Moonshot (tap the button): rockets onto the nearest enemy within 7.5 tiles, untouchable for 0.8s, then slams down for 100 area damage and a 0.6s stun. 14s cooldown. Flying. |
| Swamp Shogun 🔥 | 5 | Champion · control | Tongue Lash (tap the button): yanks the toughest enemy within 6.5 tiles next to the Shogun and stuns it for 0.8s. Pulls flying units too. 13s cooldown. |
| Rocket Shiba | 4 | Fast win condition | Rocket Jump: hops the river anywhere and rushes the nearest building. Targets buildings only. |
| Frog Pond | 5 | Spawner building | Spawns a Froglet every 5s for 40s, and 2 more when destroyed. |
| Rug Pull | 2 | Control spell | Yanks enemies in the area into its center and cancels charges and dashes. 80 damage, 25% to towers. |

🔥 = exclusive Champion (burn to unlock). Pay-to-win gate: a deck with a Champion vs the same deck with an ordinary 8th card wins on average Bull 50.7%, Astro 49.3%, Shogun 50.6% (8 seeds, 14,000 paired games each; single runs of 1,000–2,000 games range 47–54% from sampling noise). Details: `tools/balance-results.txt`. Champions add new ways to play, not raw power. Only one Champion per deck, and only one on the field at a time.

Full world, factions and character bios: [LORE.md](LORE.md). Plan: [ROADMAP.md](ROADMAP.md).

## Token store
| Setting | Env var |
|---|---|
| Token mint (Pump.fun CA). Enough for the burn store | `BITKING_MINT` |
| Wallet that receives gem-pack payments (optional) | `BITKING_TREASURY` |
| Server RPC (can be a private/keyed URL) | `SOLANA_RPC_URL` |
| Browser RPC (public only, never keyed) | `CLIENT_RPC_URL` |
| Data folder | `BITKING_DATA_DIR` (default `data/`) |
| Behind reverse proxies: how many append to `X-Forwarded-For` (usually 1). The client IP is read that many entries from the right, so it cannot be spoofed | `TRUST_PROXY=1` |
| Session signing key (optional; default: random key saved in `data/secret`) | `BITKING_SECRET` |

Sign-in: Phantom message signature (moves no funds). Each sign-in gets its own signed, single-use nonce (5 min), so nobody can block another wallet's sign-in. Sessions are signed tokens (24 h, kept per browser tab): they survive server restarts; deleting `data/secret` or changing `BITKING_SECRET` signs everyone out.

Use a private/keyed `SOLANA_RPC_URL` in production: public RPCs rate-limit, and claims then wait (pending) until the RPC answers.

**Back up `data/` (`db.json` and `secret`).** `db.json` holds every entitlement and every claimed signature; if it is lost, transactions from the last 30 days could be claimed again.

### 🔥 Exclusive characters: burn to unlock
Bull Champion, Astro Alpha and Swamp Shogun can **only** be unlocked by burning the token. Nobody receives burned tokens, not even the treasury: the wallet sends an SPL `BurnChecked`, which destroys the tokens and lowers the mint's total supply on-chain (unlike sending to a "dead" address). Every unlock makes the supply smaller.

1. Player taps **Burn** → confirms a warning that the burn is permanent.
2. Phantom signs one transaction: `BurnChecked` (from the player's own token account, exact price) + a memo `BitKing burn: <item>`.
3. The server fetches the transaction on-chain and unlocks the character only if: it succeeded; the logged-in wallet signed it **and** is the burn authority; the tokens came from an account that wallet owns; the mint matches; burned ≥ the price in effect **when the burn landed**; the wallet's balance really dropped; it landed < 30 days ago; the signature was never used by another wallet. Works for legacy SPL Token and Token-2022, top-level or inner instructions, legacy/v0/v1 transactions.
4. The signature is saved on the device before anything else. If the chain or the server is slow, the claim stays pending (button shows ⏳) and retries by itself; it is never reported as failed. It is dropped only when the server finally rejects it, or when the chain proves the transaction never landed (unknown signature and expired blockhash: no tokens spent).
5. Burns are never wasted: a burn for a character already owned (e.g. two tabs), or below the price (e.g. after a price change), is paid back as gems at the Chest-of-Gems rate.
6. Repeating a claim is safe (the same wallet gets the stored result again). Someone else posting your signature cannot block or steal it.

Public burn tracker in the Store (`GET /api/burns`): total burned through the game, number of burns (`count`), characters unlocked (`unlocks`; a duplicate or underpriced burn is refunded as gems, so it counts as a burn but not an unlock), live on-chain supply.

Prices (whole tokens, **placeholders**): `BURN_ITEMS` in `server/catalog.js`. When you change a price, keep the old one in `previousPrices` (see the comment there) so burns already sent are judged at their price.

### Gem packs (transfer)
Gem packs are paid with a `TransferChecked` to `BITKING_TREASURY` (gems buy gold and cosmetics, never exclusive characters). The server credits gems only if: it succeeded, the player signed it, the treasury received ≥ price, the player's balance dropped by ≥ price, it landed < 30 days ago, and the signature was never used by another wallet. It uses the same pending/retry flow as burns (30-day claim window). Tokens with a transfer fee would fail the "treasury received ≥ price" check. To make gem packs burn too, they would need the same burn flow (ask).

### Early-buyer & holder perks
- **Early buyers**: put their wallet addresses in `server/early-buyers.json` (a snapshot you take from your token's holder/trade history). They get **25% off every exclusive burn**, +50% gems on every gem pack, 500 welcome gems and the Genesis tower aura.
- **Holder tiers** (live balance): Squire / Knight / Lord / BitKing → +10–60% gems and 10–100 daily gems.
- All prices, thresholds and bonuses: `server/catalog.js`. **Current token prices are placeholders**: set them from your token's real price.

### Tests
- `npm test`: burn verification against two **real mainnet transactions** (`test/fixtures/`) plus attack cases, and server end-to-end tests (real wallet signatures, mock RPC): unlock, safe repeat, duplicate and underburn refunds, someone else's burn, a burn the RPC sees late, a burn older than the claim window, a griefer racing your claim, overlapping claims from two tabs, nonce spam and forged sign-ins, spoofed `X-Forwarded-For`, a holder-balance outage, sessions surviving a restart, malformed URLs.
- `tools/e2e-burn/` (optional, has its own dependencies): real browser + real `@solana/web3.js`/`spl-token` + fake Phantom. Checks the exact transaction the client builds, a dropped connection, a burn the RPC sees late, a transaction that never lands, the config failing to load, the deck and session after a reload, a server restart, an expired session, and the session expiring while the wallet popup is open (the burn stays pending and finishes after signing in again). `cd tools/e2e-burn && npm i && npm test`.

## Before launch (not done yet)
1. Set the mint, treasury and real prices (gem packs and burn prices).
2. Deploy over HTTPS (Phantom requires it, except localhost).
3. PvP would need a server-authoritative match server; battles today are single-player and client-side, so gold and card levels are stored on the device.
4. Apple App Store / Google Play rules require their own in-app purchase for digital goods, so token payments and burns must stay on the web version (or in Phantom's in-app browser). Get legal review on token-for-item sales in your target countries.
5. Marketing: say burns **reduce supply**; do not promise that the burn will raise the token's price. Price promises tied to a team-run mechanism are what regulators treat as an investment pitch.
6. Exclusive ownership is checked by the server, but battles vs AI run on the device. Before PvP, the match server must re-check entitlements.
