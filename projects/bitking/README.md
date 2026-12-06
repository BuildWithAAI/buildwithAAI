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
node tools/balance-sim.mjs 3000 7   # AI vs AI, random decks; target 45–55% win rate per card
```
Latest run: `tools/balance-results.txt`.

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
| Astro Alpha 🔥 | 5 | Champion · flying | Moonshot (tap the button): rockets onto the nearest enemy within 7.5 tiles, untouchable for 0.8s, then slams down for 150 area damage and a 0.6s stun. 14s cooldown. Flying. |
| Swamp Shogun 🔥 | 5 | Champion · control | Tongue Lash (tap the button): yanks the toughest enemy within 6.5 tiles next to the Shogun and stuns it for 0.8s. Pulls flying units too. 11s cooldown. |
| Rocket Shiba | 4 | Fast win condition | Rocket Jump: hops the river anywhere and rushes the nearest building. Targets buildings only. |
| Frog Pond | 5 | Spawner building | Spawns a Froglet every 5s for 40s, and 2 more when destroyed. |
| Rug Pull | 2 | Control spell | Yanks enemies in the area into its center and cancels charges and dashes. 80 damage, 25% to towers. |

🔥 = exclusive Champion (burn to unlock). Champions are tuned to the same 45–55% win-rate band as every other card: they add new ways to play, not raw power.

Full world, factions and character bios: [LORE.md](LORE.md). Plan: [ROADMAP.md](ROADMAP.md).

## Token store
| Setting | Env var |
|---|---|
| Token mint (Pump.fun CA). Enough for the burn store | `BITKING_MINT` |
| Wallet that receives gem-pack payments (optional) | `BITKING_TREASURY` |
| Server RPC (can be a private/keyed URL) | `SOLANA_RPC_URL` |
| Browser RPC (public only, never keyed) | `CLIENT_RPC_URL` |
| Data folder | `BITKING_DATA_DIR` (default `data/`) |

Sign-in: Phantom message signature (moves no funds).

### 🔥 Exclusive characters: burn to unlock
Bull Champion, Astro Alpha and Swamp Shogun can **only** be unlocked by burning the token. Nobody receives burned tokens, not even the treasury: the wallet sends an SPL `BurnChecked`, which destroys the tokens and lowers the mint's total supply on-chain (unlike sending to a "dead" address). Every unlock makes the supply smaller.

1. Player taps **Burn** → confirms a warning that the burn is permanent.
2. Phantom signs one transaction: `BurnChecked` (from the player's own token account, exact price) + a memo `BitKing burn: <item>`.
3. The server fetches the transaction on-chain and unlocks the character only if: it succeeded; the logged-in wallet signed it **and** is the burn authority; the tokens came from an account that wallet owns; the mint matches; burned ≥ price; the wallet's balance really dropped by ≥ price; it is < 24 h old; the signature was never used before (for any item). Works for legacy SPL Token and Token-2022, top-level or inner instructions, legacy/v0/v1 transactions.
4. If the network drops after the burn, the signature is kept on the device and claimed automatically next time the Store opens.
5. If a player burns for a character they already own (e.g. two tabs), they get gems at the Chest-of-Gems rate instead, so a burn is never wasted.

Public burn tracker in the Store (`GET /api/burns`): total burned through the game, unlock count, live on-chain supply.

Prices (whole tokens, **placeholders**): `BURN_ITEMS` in `server/catalog.js`.

### Gem packs (transfer)
Gem packs are paid with a `TransferChecked` to `BITKING_TREASURY` (gems buy gold and cosmetics, never exclusive characters). The server credits gems only if: it succeeded, the player signed it, the treasury received ≥ price, the player's balance dropped by ≥ price, it is < 1 hour old, and the signature was never used before. Tokens with a transfer fee would fail the "treasury received ≥ price" check. To make gem packs burn too, they would need the same burn flow (ask).

### Early-buyer & holder perks
- **Early buyers**: put their wallet addresses in `server/early-buyers.json` (a snapshot you take from your token's holder/trade history). They get **25% off every exclusive burn**, +50% gems on every gem pack, 500 welcome gems and the Genesis tower aura.
- **Holder tiers** (live balance): Squire / Knight / Lord / BitKing → +10–60% gems and 10–100 daily gems.
- All prices, thresholds and bonuses: `server/catalog.js`. **Current token prices are placeholders**: set them from your token's real price.

### Tests
- `npm test`: burn verification against two **real mainnet transactions** (`test/fixtures/`) plus attack cases, and a server end-to-end test (real wallet signature, mock RPC: unlock, replay, duplicate, underburn, someone else's burn).
- `tools/e2e-burn/` (optional, has its own dependencies): real browser + real `@solana/web3.js`/`spl-token` + fake Phantom. Checks the exact transaction the client builds and the recovery after a dropped connection. `cd tools/e2e-burn && npm i && npm test`.

## Before launch (not done yet)
1. Set the mint, treasury and real prices (gem packs and burn prices).
2. Deploy over HTTPS (Phantom requires it, except localhost).
3. PvP would need a server-authoritative match server; battles today are single-player and client-side, so gold and card levels are stored on the device.
4. Apple App Store / Google Play rules require their own in-app purchase for digital goods, so token payments and burns must stay on the web version (or in Phantom's in-app browser). Get legal review on token-for-item sales in your target countries.
5. Marketing: say burns **reduce supply**; do not promise that the burn will raise the token's price. Price promises tied to a team-run mechanism are what regulators treat as an investment pitch.
6. Exclusive ownership is checked by the server, but battles vs AI run on the device. Before PvP, the match server must re-check entitlements.
