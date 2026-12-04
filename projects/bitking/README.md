# BitKing

Mobile-first, two-lane tower battle game (original IP) with a store paid in your Pump.fun token on Solana.

## Play
```bash
cd projects/bitking
npm start          # http://localhost:8080
npm test           # payment + signature verification tests
```
No dependencies. Node 20+.

## Game
- 3-minute match vs AI. Destroy the enemy King tower (3 crowns) or have more crowns when time ends.
- **Bits** = energy (max 10, ×2 in the last 60s). Drag a card onto the arena (or tap card, then tap arena). While aiming you see a ghost of the card, its range or spell radius (green = valid, red = invalid) and the enemy towers' reach.
- Bull Champion has a **Stampede** button (appears when it is on the field, 14s cooldown).
- 15 cards + **Bull Champion** (exclusive: early buyers or 600 gems).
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
| Bull Champion | 5 | Champion | Stampede (tap the button): charges at double speed for 2.5s; the next hit deals 75% bonus damage and knocks back. 14s cooldown. |
| Rocket Shiba | 4 | Fast win condition | Rocket Jump: hops the river anywhere and rushes the nearest building. Targets buildings only. |
| Frog Pond | 5 | Spawner building | Spawns a Froglet every 5s for 40s, and 2 more when destroyed. |
| Rug Pull | 2 | Control spell | Yanks enemies in the area into its center and cancels charges and dashes. 80 damage, 25% to towers. |

Full world, factions and character bios: [LORE.md](LORE.md). Plan: [ROADMAP.md](ROADMAP.md).

## Token store
| Setting | Env var |
|---|---|
| Token mint (Pump.fun CA) | `BITKING_MINT` |
| Wallet that receives payments | `BITKING_TREASURY` |
| Server RPC (can be a private/keyed URL) | `SOLANA_RPC_URL` |
| Browser RPC (public only, never keyed) | `CLIENT_RPC_URL` |
| Data folder | `BITKING_DATA_DIR` (default `data/`) |

Flow: Phantom sign-in (message signature, moves no funds) → player buys a gem pack → wallet sends a `TransferChecked` to the treasury → server fetches the transaction on-chain and credits gems only if: it succeeded, the player signed it, the treasury received ≥ price, the player's balance dropped by ≥ price, it is < 1 hour old, and the signature was never used before.

Supports legacy SPL Token and Token-2022 mints (Pump.fun uses both). Tokens with a transfer fee would fail the "treasury received ≥ price" check.

### Early-buyer & holder perks
- **Early buyers**: put their wallet addresses in `server/early-buyers.json` (a snapshot you take from your token's holder/trade history). They get +50% gems on every purchase, 500 welcome gems, Genesis tower aura and the Bull Champion card.
- **Holder tiers** (live balance): Squire / Knight / Lord / BitKing → +10–60% gems and 10–100 daily gems.
- All prices, thresholds and bonuses: `server/catalog.js`. **Current token prices are placeholders** — set them from your token's real price.

## Before launch (not done yet)
1. Set the mint, treasury and real prices.
2. Deploy over HTTPS (Phantom requires it, except localhost).
3. PvP would need a server-authoritative match server; battles today are single-player and client-side, so gold and card levels are stored on the device.
4. Apple App Store / Google Play rules require their own in-app purchase for digital goods, so token payments must stay on the web version (or in Phantom's in-app browser). Get legal review on token-for-item sales in your target countries.
