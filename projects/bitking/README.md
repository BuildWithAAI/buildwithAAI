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
- **Bits** = energy (max 10, ×2 in the last 60s). Tap a card, tap your side of the arena.
- 12 cards + **Bull Champion** (exclusive: early buyers or 600 gems).
- Gold from battles upgrades cards (Lv 1–10, +10% HP/damage per level).

## Art & characters
Original crypto-themed art in `public/assets/` (generated for this project). Theme: **Bull Kingdom** (you, orange/gold) vs **Bear Empire** (enemy, purple/crimson).
Palette: navy `#12122B`, royal purple `#4B1E8C`, Bitcoin orange `#F7931A`, gold `#FFC93C`, mint `#2EE6A6`, bear crimson `#E0344B`.

| Card | Character |
|---|---|
| HODL Knight | Diamond-hands armored knight |
| Laser Eyes | Archers with laser eyes |
| The Whale | Giant whale brute; attacks towers only |
| Degen Gremlins | Rocket-pack swarm of 4 |
| Anon Sage | Faceless hooded wizard, splash damage |
| Mining Rig | GPU-rig cannon (building) |
| Liquidation | Red-candle fireball spell |
| Pump Bolt | Green-candle lightning spell |
| Bull Champion | Exclusive golden bull warrior |
| Shiba Ronin | Moon Pack samurai shiba, fast melee |
| Moon Pups | 3 rocket shiba puppies |
| Ribbit Oracle | Marsh Clan frog shaman, heals nearby allies |
| Swamp Sniper | Marsh Clan dart frog, longest range |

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
