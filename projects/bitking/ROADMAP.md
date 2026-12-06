# BitKing Roadmap — from prototype to real web game

Based on the research report (genre, mobile rules, lore, PvP, crypto gaming). Platform decision: **web game first** (mobile browser + desktop, installable as a web app). App stores later.

## Phase 1 — Fun first (closed alpha)
Goal: prove the battles are fun before adding more economy.
- [x] Core battle loop, 13 cards, AI opponent, deck builder, upgrades
- [x] Original art, Bull vs Bear factions, Meme Tribes (frogs, shibas), lore codex
- [ ] 16+ cards (add 3: one more Bear-flavored card, one building, one spell)
- [ ] Sound effects + music
- [ ] Tutorial (first 3 battles scripted)
- [ ] Analytics: day-1 / day-7 return rate, match length, card win/use rates
- [ ] **Gate:** ≥35–40% of testers return next day, ≥12% after a week

**Balance pass done:** shared rules engine (`public/sim.js`), one ability per card, level matching, overtime, pocket deploys, AI-vs-AI simulator. Watchlist (with-vs-without metric): Ribbit Oracle 36–39%, Rug Pull / Rocket Shiba / Mining Rig 42–45%; Anon Sage / Frog Pond / Laser Eyes 56–60%, The Whale 55–56%. Next: a balance pass on these.

**Mechanics pass done:** side towers 1250 HP / 42 dmg, overtime tower decay, drag-to-deploy with range preview, 2-card preview, Champion Stampede button, King wake alert, new cards Rocket Shiba (fast win condition), Frog Pond (spawner), Rug Pull (pull spell). Bot games: overtime 75% → 57%, tiebreak 45% → 7%. Air role now covered by Astro Alpha (exclusive).

**Burn store done:** exclusive Champions (Bull Champion, Astro Alpha, Swamp Shogun) unlock only by burning the token (`BurnChecked`, verified on-chain), max 1 Champion per deck, public burn tracker, early buyers 25% off. Pay-to-win gate: a Champion vs an ordinary 8th card wins 49–51% on average (paired AI-vs-AI test, 8 seeds, 14,000 games per Champion; Astro's Moonshot cut 120 → 100 damage to get there); one Champion on the field at a time.

## Phase 2 — Real PvP
- [ ] Move battle logic to a shared TypeScript simulation (fixed-point math, seeded randomness; no `Math.sin/cos` in game logic)
- [ ] Node server runs every match (authoritative); clients send only "play card X at (x, y)"
- [ ] WebSocket matchmaking, hidden skill rating (Glicko-2) + visible trophies
- [ ] Reconnect, replays (store inputs), basic anti-cheat (server validation, hidden opponent hand)
- [ ] Ranked mode with equalized card levels

## Phase 3 — Economy (fair + compliant)
- [ ] Store priced in USD, token converted at checkout
- [ ] Holder / early-buyer perks become cosmetic (skins, emotes, frames, faction banners); no stat advantage
- [ ] Battle pass (seasonal, lore-driven)
- [ ] No paid random boxes; no "earn" language; no token price talk
- [ ] Bot / multi-account protection before any token rewards
- [ ] Legal review (securities, EU MiCA, gambling/loot-box, prize tournaments)

## Phase 4 — Live game
- [ ] Market War faction events (Bull vs Bear, underdog bonus)
- [ ] Seasons from LORE.md: Halving Moon → Rug of the Marsh → To the Moon
- [ ] New arenas: Liquidity Swamp, Rocket Peaks, Hibernation Halls, Goldspire
- [ ] Free-entry tournaments with fixed prizes
- [ ] Android app (Google Play + Solana dApp Store); iOS app without crypto, linking to web shop (US)
