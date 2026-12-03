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
- 8 starter cards + **Bit Champion** (exclusive: early buyers or 600 gems).
- Gold from battles upgrades cards (Lv 1–10, +10% HP/damage per level).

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
- **Early buyers**: put their wallet addresses in `server/early-buyers.json` (a snapshot you take from your token's holder/trade history). They get +50% gems on every purchase, 500 welcome gems, Genesis tower skin and the Bit Champion card.
- **Holder tiers** (live balance): Squire / Knight / Lord / BitKing → +10–60% gems and 10–100 daily gems.
- All prices, thresholds and bonuses: `server/catalog.js`. **Current token prices are placeholders** — set them from your token's real price.

## Before launch (not done yet)
1. Set the mint, treasury and real prices.
2. Deploy over HTTPS (Phantom requires it, except localhost).
3. PvP would need a server-authoritative match server; battles today are single-player and client-side, so gold and card levels are stored on the device.
4. Apple App Store / Google Play rules require their own in-app purchase for digital goods, so token payments must stay on the web version (or in Phantom's in-app browser). Get legal review on token-for-item sales in your target countries.
