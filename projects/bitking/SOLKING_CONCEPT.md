# SolKing — Concept

> Proposal for the owner's decision (Dec 2026). Nothing in the game has changed yet. Name/IP notes come from a web-search scan, not legal advice.

## 1. The pick
- **Name:** **SOLKING** in the wordmark and "SolKing" in running text. It is one coined word, said aloud as "Soul King". Never print "Soul King" or "SoulKing" anywhere. Launch with no subtitle.
- **Pitch:** a spooky-cute, lantern-lit 3-minute tower battler. Every enemy troop you defeat gives you its soul. Fill your King's Lantern and raise your last fallen card as a ghostly **Echo** for one more fight. *Collect souls. Take the crown.*
- **Why this one:** "Lanterns of the Gloam" (underworld) scored **24/30** (8/8/8, the unanimous pick). Runner-ups: mechanic-first 18.5, solar 18.5, chain-afterlife 15. It has the clearest soul fantasy with one button, the cheapest build (kills already credit `other(e.team)` in `onDeath`), the most ownable icon (a king whose lantern head holds a tiny sun, so it reads as both Sol and soul), and the best meme niche (Familiars that catch souls). The judges' best ideas from the other three concepts are grafted in below.

## 2. World & factions
**The Gloam.** When the last sun sank it did not go out. It became the **Sol**, a small fierce sun that **the SolKing** carries inside his paper-lantern head. Every fighter who falls drifts down as a wisp, and the Sol's light guides it across the **Ferry River** (the arena river). A king who gathers enough souls can call a fallen friend back for one more fight. The King's own name was lost long ago. Fragments of it are the mystery arc, which is also why he has no personal name (see §9 on the KING SOL mark).

- **Dawn Court** (player): the SolKing, a chubby lantern-headed king with two dot eyes, a tiny gold crown and a night-blue cape. Teal flame, ROUND lanterns. Creed "gm. Every night ends." Cards: Holdfast Knight, Glare Twins, Whalegeist, Nameless Sage, Cinder Kiln. Legend: Emberhorn.
- **Dusk Court** (rival and AI): **Old Ursk the Sleeper**, a huge drowsy spirit-bear on a throne of candles who wants everyone to rest. Magenta flame, HORNED lanterns. Creed "gn. Every flame rests." He is a rival, not a villain. He fields the same cards in magenta.
- **The Hauntlings** (free spirits, the meme support cast): the Bogfolk frogs, the Fetch Pack dogs and the Ember Imps. They fight for whoever brings the best candle snacks, which is why both armies use them.
- **The Pyre:** whatever is offered there is gone forever. Only offerings wake the three Legends.
- **Arenas:** Lantern Crossing → Bogmire → Howling Heights (starry sky, no moon) → The Long Night → Solspire.
- **Seasons:** S1 First Light, S2 The Last Ferry (Bogfolk featured), S3 Starhowl (Fetch Pack featured).
- **Events:**
  - Night of Many Souls: souls ×2.
  - Haunt Night: see §5.
  - "Dawn or Dusk": a gm/gn pledge with an underdog bonus. It is cosmetic only and never splits matchmaking. It is never named after candles or colours, and never framed as burn vs hold.

## 3. Souls

### In battle
| Rule | Value |
|---|---|
| **Reap** | When an enemy **troop** dies, its souls go straight to your Lantern (`other(e.team)` in `sim.js onDeath`, no killer tracking). Towers, buildings, spells and Echoes give 0. |
| **Soul value per body** | Card cost ÷ number of units, rounded to the nearest 0.5, **minimum 1**. Holdfast 3 · Glare Twin 1.5 each · Whalegeist 5 · Ember Imp 1 each (4 per cast) · Nameless Sage 4 · Hound Ronin 4 · Wisp Pup 1 each · Croak Oracle 3 · Mire Sniper 4 · Fetch Phantom 4 · Pollywisp 1 · Legends 5. The minimum of 1 is a soul tax: swarms and spawners feed the opponent, which brakes today's strongest cards (Frog Pond 60–61%, Gremlins 59–62%). |
| **Croak Oracle bonus** | Kills within 3 tiles (60 px) of your living Croak Oracle reap ×1.5 (no stacking). This gives the weakest card (35–37%) a job. |
| **Comeback** | When a guard tower falls, **its owner** gets +5 souls. Nothing goes to the attacker. |
| **Lantern** | Holds 20. Overflow fizzles. |
| **Raise an Echo** | A full Lantern shows your **last fallen card**: the most recent cast whose units are **all** dead (tracked by `castId`, so the portrait does not flicker while some Imps are still alive). It is never a Legend, Pollywisp, building, spell or Echo. Drag it onto **your own half** (no pocket, so it cannot take a free crown). The Echo is the same card, unit count and ability at **60% HP and damage**, with a lilac tint and team outline and a 1 s deploy. It costs 0 Glow and does not cycle your hand. It drops 0 souls and never becomes "last fallen", so it cannot loop. Raising empties the Lantern. If nothing has fallen yet, the Lantern fills but stays locked. |
| **Pace (estimate)** | About 55–85 souls reaped per side, 2–4 Echoes per side, about 8% extra value. Symmetric. |

**Decisions it creates:**
- **Sequencing:** whatever fell last is what you can raise, so let the Whalegeist fall last.
- **Overflow:** raise the Imps now, or hold the Lantern for a bigger card.
- **Trades:** spells on swarms pay you in souls.
- **Comeback:** losing a tower refills you.

**On a phone (360 px):**
- **Lantern button:** 64 px, at `left:10px; bottom:150px`, mirroring the 74 px Champion button. It has a lilac fill ring with the ghost portrait inside and pulses **RAISE** when full. Tap or drag it like a card, reusing the aim ghost. Long-press shows "Echo: Holdfast Knight · 60%". Check that it does not cover the left-bridge drop zone (x=77) or the left tower's HP bar.
- **Enemy Lantern:** a small ring plus a faded icon of their next Echo beside the enemy crowns, so you can play around it.
- **Wisps:** a 0.6 s lilac arc from the body to the King. Visual only; the credit is instant. Merge wisps within 10 px and draw at most 12.
- **Card frames:** each card shows its soul value as a lilac wisp pip, so the deck builder teaches the economy.
- **Timer:** a burning candle-clock. **Last Light** is the final 60 s (×2 Glow). **Midnight** is overtime ("Next tower wins").
- **Onboarding, one layer per battle:**
  - Battle 1: Glow only, with souls off.
  - Battle 2: souls fill but Raise is locked.
  - Battle 3: Raise unlocks, with Croak Oracle as the guide.

**AI:**
- When its Lantern is full and a fallen card exists, push `{k: fallen, c: CARDS[fallen], cost: 0, echo: true}` into `affordable()`. The existing defend, support-push and attack placement then handles it.
- It needs a separate `b.raise(team, key, x, y)` path, because `place()` calls `b.play` with a hand index.
- If the Lantern has been full and unused for 8 s, raise at back-centre.
- Deterministic under a fixed seed.

**Kill switch and ship gate:**
- `createBattle({souls:false})` allows A/B runs and lets souls ship switched off.
- Ship only if **all** of these hold:
  - Overtime is at or below today's 63%.
  - The paired Legend test stays at or below 52% (today Bull 51.0 / Astro 47.4 / Shogun 49.2).
  - Every card's with-vs-without result stays within ±2 points of today.
  - Three-crown and tiebreak rates are tracked.
- Watch Echoes of Whalegeist, Nameless Sage and Glare Twins (already 54–57%).
- Tuning knobs:
  - `LANTERN_MAX` 16–24
  - `ECHO_MULT` 0.5–0.7
  - `TOWER_SOULS` 0–5
  - `ORACLE_MULT` 1.5–2
  - per-card Echo exclusions

### Between battles
| Today | SolKing |
|---|---|
| Bits (energy) | **Glow** (a wick bar with gold flame pips) |
| Gold | **Souls** (lilac wisp pill; still stored in `save.gold`) |
| Gems | **Embers** (orange ember pill; server ledger key stays `gems`) |
| Battle reward 100 / 30 / 10 | **Victory 60 / Draw 25 / Defeat 10, plus half the souls you reaped (max +40).** A typical win banks about 95 (same as today) and a typical loss about 40 (up from 10). Raising Echoes never reduces it. Result line: "Crowns 2–1 · 64 souls reaped · +92 banked". |
| Upgrade | **Empower**, on the same curve: 100 × 2^(lvl−1), Lv 1–10 |
| Gold Chest | **Soul Urn**: 1,000 Souls for 50 Embers, fixed contents, never random. Keep it at 1,000 for launch and retune from week-1 data; per the catalog rules a change needs a new item id. |
| — | **Soul Ledger** (lifetime souls, device-side, cosmetic): 1k unlocks a free Pollywisp Familiar, 10k the "Soulwarden" title and a lantern trail, 100k the "Sol Herald" title. **Soulbook:** reap 50 souls from a card to unlock its Codex page and a Spectral frame. No leaderboards or prizes on device-side data until PvP runs on the server. |

## 4. Token (contracts unchanged; only the words change)
- **Burns become offerings at the Pyre.**
  - Same SPL BurnChecked flow, server checks, prices, ids (`excl_champion`, `excl_astro`, `excl_shogun`) and 30-day claim window.
  - The button reads **"Burn to wake"**, with a small sub-label "Offer to the Pyre".
  - The confirm dialog still says: "This BURNS <n> tokens forever. Nobody receives them."
  - Duplicate or underpriced burns are refunded in Embers at the Ember Jar rate (the existing rule).
- **Pyre Ledger** (`/api/burns`): "<n> tokens burned · <count> offerings · <n> Legends woken · supply now <n>". Facts only: no value claims, no charts.
- **Gem packs become Ember packs:** Ember Pouch 100 / Ember Jar 550 / Ember Brazier 1,200. Same TransferChecked to the treasury and the same ids (`gems_small/medium/large`). Labelled "paid to the treasury", so they are never confused with burns.
- **Early buyers become Firstlight:** 25% off burns, +50% Embers on packs, 500 welcome Embers, and the **Firstlight Aura** (`skin_genesis`, a gold halo ring on your King).
- **Holder tiers** (display names only, same thresholds and bonuses): Wisp / Candle / Lantern / Beacon / Sol Crown. The daily Embers are claimed with a **"Say gm"** button.
- **Before any mainnet sale:**
  - Memos become `SolKing burn: <id>` / `SolKing pack: <id>`. The server and the client recovery regex accept both `(?:Bit|Sol)King`.
  - Phantom sign-in becomes "Sign in to SolKing. This signature does not move funds." A wallet prompt that names another brand looks like phishing.
- **No pay-to-win:**
  - Souls in battle and Echoes can never be bought.
  - Embers buy only the Soul Urn and cosmetics, never Legends.
  - Legends are sidegrades held to the ≤52% paired gate, cannot be raised, and get no soul bonuses.
  - AI levels match your deck average, and future ranked play equalizes levels.
  - Souls, the ledger and Familiars are never redeemable for tokens.
  - Never use "earn" language next to the token.

## 5. Meme characters: the Hauntlings
**They are the support cast and the comic relief, not the face.** The logo, key art, app icon and King are the SolKing and the Dawn Court.
1. **Support cards:** healer, sniper, spawner, swarm, air swarm, assassin, fast win condition. Frogs are wise and weird, dogs loud and loyal, Imps pure chaos. Croak Oracle's ×1.5 souls makes them the **soul-economy specialists**.
2. **Familiars** (cosmetic, phase 4): your chosen Hauntling sits on your King tower and visibly **catches every soul wisp**. The frog snaps it with its tongue, the pup catches it like a ball, the Imp juggles it. About 150 Embers each, added as new `GEM_ITEMS` with new entitlement ids. The Pollywisp Familiar is free from the Soul Ledger. A Familiar must never hide the King's HP bar.
3. **Haunt Night** (weekend mode, the "whole niche" you asked for): Hauntling cards and spells only, souls ×2, the Lantern fills at 10, cosmetic rewards (Familiar banners, wisp trails).
4. **Around the battle:** Ferrytoad runs the Night Market counter. Croak Oracle is the tutorial guide ("gm. drag a card, ser."). Familiars voice the "Say gm" claim and the loading tips.
5. **Emotes:** gm · gn · "good mourning" · ser? · wen Echo? · few understand · hold fast.
6. **Legends:** two of the three burn exclusives are Hauntlings who grew up (Howlstar, Ferrytoad), so the meme cast is what holders unlock.

**Inside jokes that never need explaining:**
- Holdfast (HODL) and Glare Twins (laser eyes): faint visual winks only.
- Whalegeist (whale; Codex calls it "the Wailer").
- Nameless (anon) and "Send It".
- Firstlight (early buyers) and the Pyre (burns).
- The SolKing's bull steed vs a sleepy bear king, as characters only.

**Cut:**
- Rug Pull, Liquidation, Pump Bolt, "Candlefall" (a falling red candle).
- Moon framing for the dogs.
- Airdrop, FUD/FOMO, "dead coins", and any "sell your soul" marketing.

## 6. Art direction
**Style: spooky-cute.**
- Chunky vinyl-toy proportions (head about 40% of height), 3 px ink outlines, flat cel shading plus ONE soft glow layer, two glowing dot eyes. Night scenes lit by lanterns.
- Every unit must read as a black silhouette at 40 px. Team is never shown by colour alone: Dawn has round lanterns, Dusk has horned lanterns, plus a team base ring.
- **Banned:** skulls, bones, blood, crosses, coffins, scythes, sugar skulls, judgment imagery.
- **Look-alikes to avoid:** One Piece's Brook (skeleton gentleman, afro, violin, top hat, cane sword, soul-leaving-body move), Bleach and Solo Leveling vocabulary, Over the Garden Wall's lantern figure, Calcifer-style faces in flames, Hollow Knight masks, Spiritfarer and Hades styling, Clash Royale skeletons.

**Frog and dog guardrails:**
- Frogs are round lantern-frogs with big glassy eyes, glowing spots, leaf hoods and non-Pepe palettes. No lips, no droopy heavy lids, no smug pose, no blue shirt.
- Dogs are ghost-white, fox-eared, with flame tails. No tan-and-white or cream-and-copper Shiba colouring, no side-eye, no knit hat.

**Palette** (no violet-to-teal gradient anywhere, to stay clear of Solana's brand):

| Name | Hex | Use |
|---|---|---|
| Gloam Ink | #0E0B1F | background, outlines, `theme-color` |
| Night Navy | #1C2340 | panels |
| Moss Stone | #23423A / #2D5248 | arena tiles |
| Ferry River | #1B3D6E, glints #6FE3FF | river |
| Dawn Teal | #29E3D9 (core #CFFFFB) | player flame |
| Dusk Magenta | #FF3D6E (core #FFC6D3) | rival flame |
| Sol Gold | #FFC93C | King, crowns, Glow, Legend halos |
| Soul Lilac | #C8B6FF | souls, Lantern, wisps, Echo tint (souls only) |
| Ember Orange | #FF7A1A | Embers, Pyre |
| Parchment | #FFF4DC | text |

Teal vs magenta, rather than green vs red, also works for red-green colour-blind players.

**UI motifs:**
- Cards are lantern windows, with cost in a gold flame pip (top left) and soul value in a lilac wisp pip (bottom left).
- The Glow bar is a burning wick. The timer is a candle-clock.
- Buttons are wax seals, menus have hanging lanterns, and the Codex is ghost-paper.
- **Logo:** SOLKING, with the O drawn as the King's round paper lantern holding a gold sun-flame, under a small crown.

**Arena 1, Lantern Crossing:**
- A mossy night courtyard with the glowing Ferry River and two lantern bridges (x = 77 and 282), lily pads and mushroom rings.
- Round teal lantern posts on the bottom half, horned magenta candles on the top half.
- Dark, low-contrast ground so units pop.
- King towers are the SolKing and Old Ursk. Guard towers are Lantern Spires.

## 7. Roster
The game has 15 regular cards + 3 burn-only Legends (18 playable), plus the spawned token. Internal keys are unchanged.

| Key | Current | New | Concept |
|---|---|---|---|
| knight | HODL Knight | **Holdfast Knight** | Dawn. A stout ghost in oversized armour whose gauntlets locked on his sword. *Never Let Go:* below half HP takes 25% less damage. Soul 3. |
| archers | Laser Eyes | **Glare Twins** | Dawn. Two hooded archers with lantern eyes that never blink. *Unblinking:* +10% per hit on the same target (max +30%), hits air. Soul 1.5 each. |
| golem | The Whale | **Whalegeist** | Dawn. A whale spirit in lead diving boots that haunts only buildings. *Last Splash:* 140 area damage on death. Soul 5. Echo watchlist. |
| swarm | Degen Gremlins | **Ember Imps** | Hauntlings. Four wax-candle imps with lit wicks. *Send It:* each one's first hit deals double damage. Soul 1 each (soul tax). |
| mage | Anon Sage | **Nameless Sage** | Dawn. A faceless hooded wraith whose name was lost crossing the river. *Nameless:* cannot be targeted until its first attack. Splash, hits air. Soul 4. |
| cannon | Mining Rig | **Cinder Kiln** | Dawn building. A squat kiln-cannon. *Stoke:* ×2 damage after 4 hits on one target, ×4 after 8. Ground only; pulls buildings-only units. Soul 0. |
| fireball | Liquidation | **Lanternfall** | Spell. A great burning sky-lantern comes down: 320 area damage, knockback, 28% to towers. |
| bolt | Pump Bolt | **Greenflash** | Spell. The sinking sun's last green flash: 0.5 s stun that resets attacks, 20% to towers. |
| ronin | Shiba Ronin | **Hound Ronin** | Fetch Pack. A ghost-white, fox-eared swordsman. *Shadowstep:* dashes 2–4.5 tiles onto enemy units, untouchable while dashing. Soul 4. |
| pups | Moon Pups | **Wisp Pups** | Fetch Pack. Three ghost pups under lantern balloons. Flying, cross the river anywhere. Soul 1 each. |
| oracle | Ribbit Oracle | **Croak Oracle** | Bogfolk. A lantern-frog shaman who speaks in riddles. *Bogwater:* heals allied troops 40 HP every 1.5 s (not itself, towers or buildings). NEW *Soul Lantern:* kills within 3 tiles reap ×1.5. Soul 3. |
| sniper | Swamp Sniper | **Mire Sniper** | Bogfolk. A dart frog with a reed blowpipe. *Sleep Dart:* −35% move and attack speed for 2 s, hits air. Soul 4. |
| rider | Rocket Shiba | **Fetch Phantom** | Fetch Pack. A phantom pup that leaps the river to "fetch" the nearest building. *Big Leap*, buildings only. Soul 4. Weak (40%), needs its own balance pass. |
| pond | Frog Pond | **Lily Hatchery** | Bogfolk building. Hatches a Pollywisp every 5 s for 40 s, plus 2 when destroyed. Its Pollywisps feed the enemy (soft nerf). Soul 0. |
| rugpull | Rug Pull | **Undertow** | Spell. The Ferry River surges into a whirlpool: pulls enemies to the centre and cancels charges and dashes. 80 damage, 25% to towers. |
| froglet (token) | Froglet | **Pollywisp** | A glowing tadpole spirit. Soul 1, never raised as an Echo. Codex pun: "croak". |
| champion (Legend) | Bull Champion | **Emberhorn** | Pyre Legend, Dawn. The SolKing's steed, a bull of ember-gold fire. *Stampede* unchanged (2× speed for 2.5 s; next hit +75% with knockback; 14 s cooldown). |
| astro (Legend) | Astro Alpha | **Howlstar** | Pyre Legend, Fetch Pack. Flying. The hound who chased a falling star until he became one. *Comet Pounce* (was Moonshot), same numbers: 0.8 s untouchable leap, 100 area damage, 0.6 s stun. |
| shogun (Legend) | Swamp Shogun | **Ferrytoad** | Pyre Legend, Bogfolk. The old toad in a straw raincoat who poles souls across the river. *Tongue Lash* unchanged (pulls the toughest enemy within 6.5 tiles, 60 damage, 0.8 s stun). |
| king_p / king_e | BitKing / Ursa Grimm | **the SolKing / Old Ursk** | King towers. |
| tower_p / tower_e | Guard towers | **Lantern Spires** | Guard towers; when one falls, its owner gets +5 souls. |

## 8. UI words
| Old | New |
|---|---|
| Bits, "x2 Bits" | Glow, "Last Light ×2 Glow" |
| Overtime | Midnight: "Next tower wins" |
| Gold / Gems | Souls / Embers |
| Trophies (future) | Lumens (Crowns keep their name) |
| Upgrade, "Deck & Upgrades" | Empower, "Deck & Empower" |
| Lore | Lantern Codex (+ Soulbook tab) |
| Store | Night Market |
| Exclusive Characters / Champion | The Pyre: Legends |
| Burn button | "Burn to wake" (sub-label "Offer to the Pyre") |
| Burn tracker | Pyre Ledger |
| Gem packs / Pouch, Chest, Vault of Gems | Ember Packs (paid to the treasury) / Ember Pouch, Jar, Brazier |
| Spend gems / Gold Chest | Spend Embers / Soul Urn |
| Golden Bull Tower Aura / Genesis aura | Sunflare Aura / Firstlight Aura |
| Early buyer | Firstlight |
| Peasant / Squire / Knight / Lord / BitKing | Wisp / Candle / Lantern / Beacon / Sol Crown |
| Claim daily gems | Say gm (+N Embers) |
| Champion buttons | STAMPEDE / COMET POUNCE / TONGUE LASH |
| "Bull Kingdom vs Bear Empire" | "Dawn vs Dusk" |
| King-wake toast | "The SolKing wakes!" / "Old Ursk stirs!" |
| Results | VICTORY · the night is yours / DEFEAT · the flame gutters / DRAW · two lanterns lit, plus "64 souls reaped · +92 banked" |
| BATTLE, Connect Wallet, Sign out | unchanged |

## 9. Name & IP check
This comes from a web-search scan only; the official registers were not checked. It is not legal advice.

| Name | Risk | Why |
|---|---|---|
| SoulKing | **HIGH, do not use** | Netmarble/FunnyPaw shipped a global mobile RPG called "SoulKing" (adweek.com/socialtimes/netmarble-games-launches-soul-king-on-ios-android/642196; taptap.io/jp/app/10500). Its US mark 87086667 / Reg. 5242807 (Classes 9, 41) is reported cancelled in 2024, unverified (markinton.com/trademark/soulking-87086667). Also one letter from "Soul Knight" (apps.apple.com/app/id1184159988). |
| Soul King | **HIGH** | An active Steam game, "Soul King" by CakeNeq (store.steampowered.com/app/1930310). Brook's title in One Piece (en.wikipedia.org/wiki/Brook_(One_Piece)), and Toei enforces actively (kotaku.com/cease-and-desist-toei-animation-looks-to-tackle-chines-1524262708). A god-like ruler in Bleach. A pump.fun token "Solking (sol King Luffy)" already ties the pun to One Piece. |
| Sol King | MODERATE | No game found, but it sounds identical to "Soul King" and the crypto space is crowded ("King Of Solana ($SOLKING)", coinranking.com/coin/ZSmV630KJ-+kingofsolana-solking). |
| **SOLKING** (coined) | **LOW–MODERATE, use this** | No exact US mark, Steam or app-store game. Nearby marks are unrelated goods (SOLOKING clothing 90743529). **Check KING SOL 87149471** (trademark.justia.com/871/49/king-87149471.html), which is why the King has no personal name "King Sol". |

**Clear before launch:**
1. **Attorney search and filing.** A knockout and full search on SOLKING, SOL KING, SOUL KING, SOULKING and KING SOL in Classes 9, 41 and 28 (plus 35/36 if the token is branded). Use USPTO TSDR (confirm 87086667 is dead, check 87149471), EUIPO, WIPO, UK IPO, KIPRIS (Netmarble) and J-PlatPat (ソウルキング, Shueisha/Toei/Bandai). Then file SOLKING.
2. **Name searches.** Search Emberhorn, Howlstar, Whalegeist, Ferrytoad, Hauntlings, Old Ursk and Holdfast Knight. Do not use "Pyre" or "Gloam" as a subtitle.
3. **Ticker.** Not $SOLKING, $SKING or anything with SOUL; micro-cap pump.fun tokens already use these (dexrabbit.bitquery.io/solana/token/9jjtZD5thvtNtBciwZ4yyS7dVM2o6LWjVEzW3XZ3pump; coinmarketcap.com/currencies/solo-king/). On launch day search pump.fun, DexScreener, Jupiter, Birdeye and Solscan. Pin the contract address in every bio and prepare a clone and scam warning.
4. **Domains and handles.** These were not checked. Cover solking.com/.gg/.io/.fun/.xyz, playsolking.com, defensive soulking.*, and X, TikTok, Telegram, Discord, YouTube, Instagram and the store developer name.
5. **Pepe enforcement (art sign-off).** Matt Furie enforces actively:
   - "Pepe and Pede" pulled in 2017 (abajournal.com/news/article/pepe_the_frog_creator_wins_copyright_lawsuit_against_author_of_conservative).
   - Infowars settled for $15,000 in 2019 after fair use failed (copyright.gov/fair-use/summaries/furie-infowars-cdcal2019.pdf).
   - The "Sad Frogs District" NFTs were delisted by DMCA in 2021 even though they did not directly depict Pepe (decrypt.co/78788/pepe-the-frog-meme-nfts-opensea-copyright-dmca).

   So compare every frog and dog side by side with Pepe, Doge and WIF. Doge and WIF are also real dogs with real owners. Keep a provenance log for every asset.
6. **Solana brand** (solana.com/branding): no Solana logo or gradient, no "Soulana", no "official Solana game". Never call energy "Sol".
7. **App stores.** App Store and Google Play rules on crypto and token features have not been researched yet.

## 10. Build plan
**Phase 0: money and wallet strings, before any mainnet payment (about half a day).**
- Put the memo prefix in one constant and switch `public/app.js:534` (pack) and `:822` (burn) to `SolKing`.
- Change the recovery regex at `app.js:647` to `(?:Bit|Sol)King`.
- Make the `server/server.js:517` memo check accept both prefixes.
- Change the sign-in text at `server/lib.js:60`.
- **Trap:** `server.js:636` prints "BitKing on", and every `includes('BitKing on')` wait in `test/early`, `purchase` (4 places), `rev`, `server` (2) and `tools/e2e-burn/burnflow.mjs` must change in the same commit or those suites hang. Also update the memo literals and `tierFor(1e12).name === 'BitKing'` in `test/lib.test.js` and `purchase.test.js`.

**Phase 1: rename and reskin, no rule changes (about 1 day).**
- `sim.js`: CARDS `name`, `ability` and `active.name` strings.
- `app.js`: TRIBES Codex, labels, store sections, "Say gm", burn button copy.
- `index.html`: title SolKing, `theme-color` #0E0B1F.
- `style.css`: palette variables, pills, remove ₿.
- `server/catalog.js`: **display `name` fields only** (packs, burn items, `GEM_ITEMS`, tiers).
- Rewrite README, LORE and ROADMAP.

**Phase 2: souls (about 2 days).**
- `sim.js` (about +100 lines):
  - Constants `LANTERN_MAX=20`, `ECHO_MULT=0.6`, `TOWER_SOULS=5`, `ORACLE_MULT=1.5`.
  - State `b.souls`, `b.reaped`, `b.fallen` with `castId`.
  - Soul credit in `onDeath` (troops only, so buildings that expire through line 342 give 0).
  - Owner tower bonus.
  - A stat multiplier and `echo` flag in `spawn()`.
  - `b.raise` / `b.raiseError` (own half only).
  - The AI virtual card and raise path.
  - A `wisp` event.
  - `createBattle({souls:false})`, plus Haunt Night options (multiplier, max, deck filter).
- `game.js` (about +90): Lantern button and ring, enemy Lantern icon, wisp arcs (merge and cap), Echo tint via the existing silhouette canvas, candle-clock timer.
- `app.js`: reward formula, result line, onboarding gating, Soulbook counters.
- Tests:
  - New sim tests: soul values, cap, owner tower bonus, Oracle ×1.5, `castId` slot, Echo at 60%, Echoes give 0, Legends and Pollywisps excluded, own-half rule, seeded determinism.
  - `tools/balance-sim.mjs`: souls on/off, souls and Echoes per match, overtime, three-crown and tiebreak rates. Run the §3 gate.

**Phase 3: art (the long pole).**
- Regenerate 25 webp files **under the same filenames**: 19 unit and spell portraits (including froglet), `king_p/e`, `tower_p/e`, `arena`, `logo`.
- New assets: a Lantern icon and 3 Familiars. Wisps are drawn in code.
- Keep a provenance log and do the side-by-side checks from §9.

**Phase 4 (after launch):** Familiars (new `GEM_ITEMS` and entitlement ids), emotes, Haunt Night, Night of Many Souls, the Dawn or Dusk pledge, Soulbook frames.

**Untouched:**
- Card keys; item ids `gems_small/medium/large`, `excl_champion/astro/shogun`, `gold_chest`, `royal_skin`; entitlements `skin_royal`, `skin_genesis`, `card_*`.
- Prices, BurnChecked/TransferChecked verification, claim window, refund math.
- Ledger keys `gems` and `gold`, `save.gold`, `bitking.*` localStorage keys.
- API routes, `BITKING_*` env vars (`SOLKING_*` aliases can come later), asset filenames.

## 11. Decisions for the owner
1. **Name and ticker.** *Recommend:* SOLKING as one word with no subtitle, and have an attorney clear and file it now. Keep **SOLLECTOR** as the fallback; it had no hits in the scan. Pick a ticker without SOLKING, SKING or SOUL on launch day, and do not name the token after an in-game currency.
2. **Meme cast role.** *Recommend:* support cast plus the Familiars plus the Haunt Night mode, as specified above, rather than making them the main faction. Lead the key art with the SolKing; the memes become what holders unlock (Howlstar, Ferrytoad) and the weekend niche.
3. **Launch order.** *Recommend:* do not launch the token until Phases 0, 1 and 3 are done (no BitKing art under a SolKing name). Ship souls switched on only if the §3 gate passes. Otherwise launch the reskin with `souls:false` and switch souls on after tuning.

## 12. Runner-ups
- **Solar, "Throne of the Sun" (18.5):** a warm, readable look; we took gm/gn, "Say gm", Haunt Night, the soul tax and the burn-button wording. It lost because the Soul Nova is a generic super-meter that worsens stalemates, and its palette and protocol names (Sealevel, Turbine) lean on Solana's brand.
- **Mechanic-first, "Reap the Eclipse" (18.5):** the deepest play (contested souls in the Mist at the bridges, a comeback rule); we took the art guardrails, onboarding by layer, "good mourning" and the owner tower bonus. It lost because a fog band plus timed wisps clutters a 360 px phone, the Reaper, coffins and "Surprise airdrop!" carry IP and phishing risk, and Eclipse is an existing chain.
- **Chain-afterlife, "Every Soul Counts" (15):** the funniest for crypto natives; we took the Soulbook, the `castId` rule, the `souls:false` kill switch and the enemy Lantern display. It lost because "ghosts of dead coins" is a losing-money joke, skeleton cards sit near Brook, and jargon names (FUD, FOMO, Mempool) lose players who never owned crypto.
