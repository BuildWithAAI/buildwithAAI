// Store catalog. Token prices are in WHOLE tokens (not raw units).
// PLACEHOLDER PRICES: set these from your token's real market price before launch.
// Rules for gem packs AND burn items (claims can arrive up to CLAIM_WINDOW_SEC after the transaction):
// - CHANGING A PRICE: keep the old one so transactions already sent are judged at the price they were sent for, e.g.
//     priceTokens: 300_000, previousPrices: [{ priceTokens: 250_000, until: 1767225600 /* unix time of the change */ }]
//   A transaction is judged at the lowest price in effect when it landed or in the 10 minutes before (it may have
//   been signed at the old price just before the change), so the old price still works for 10 minutes after it.
// - REMOVING AN ITEM: never delete it while claims may be pending. Set `retired: <unix time in seconds>` instead:
//   hidden from the store from then on; transactions that landed before it (plus 10 minutes, for transactions signed
//   just before) are still credited normally; later ones get gems instead (a burn: like a duplicate; a gem-pack
//   payment: at the lowest pack rate).
// - ADDING A GEM PACK later: set `since: <unix time in seconds>` (when it goes on sale), so it does not change how
//   payments that landed before it are credited.
// - CHANGING WHAT AN ITEM GIVES (a pack's `gems`, a burn item's `card`): never edit it in place (pending claims would
//   get the new amount). Retire the item and add a new id with the new value and `since` set to the same time.
// - Item ids: letters, digits and _ only (they travel in the on-chain memo; the server refuses to start otherwise).
export const TOKEN_ITEMS = {
  gems_small: { name: 'Pouch of Gems', gems: 100, priceTokens: 10_000 },
  gems_medium: { name: 'Chest of Gems', gems: 550, priceTokens: 50_000 },
  gems_large: { name: 'Vault of Gems', gems: 1200, priceTokens: 100_000 },
};
// Burn refunds (duplicate, below the price, not on sale) pay the Chest of Gems rate at the price the store sells it
// for at that moment (lib.js duplicateRate), so repricing the Chest reprices refunds too: a refund never pays more
// gems per token than buying the Chest would. While the Chest is retired: the lowest rate of the packs on sale.

// Exclusive characters. The ONLY way to get them: burn tokens from your own wallet.
// A burn destroys the tokens (total supply goes down); nobody receives them, not even the treasury.
// Each unlocks the card `card` (entitlement `card_<card>`). PLACEHOLDER PRICES in whole tokens (see the rules above).
export const BURN_ITEMS = {
  excl_champion: { name: 'Bull Champion', card: 'champion', priceTokens: 250_000 },
  excl_astro: { name: 'Astro Alpha', card: 'astro', priceTokens: 250_000 },
  excl_shogun: { name: 'Swamp Shogun', card: 'shogun', priceTokens: 250_000 },
};
// A burn (or gem-pack payment) can be claimed this long after it lands, so a player who closed the tab or could not
// sign in for a while still gets credited. Each signature can only ever be credited once (db.usedSignatures),
// so BACK UP data/db.json: if it is lost, transactions from this window could be claimed again.
export const CLAIM_WINDOW_SEC = 30 * 24 * 3600;
// If a burn arrives for a character the wallet already owns (e.g. bought in two tabs at once),
// the player gets gems instead, at the Chest of Gems rate, so the burned tokens are never wasted.


// Items bought with gems (server ledger). Exclusive characters are NOT sold for gems.
export const GEM_ITEMS = {
  gold_chest: { name: 'Gold Chest', cost: 50, grants: { gold: 1000 } },
  royal_skin: { name: 'Golden Bull Tower Aura', cost: 200, grants: { entitlement: 'skin_royal' } },
};

// Holder tiers by CURRENT token balance (whole tokens). Thresholds are placeholders. Keep them sorted by `min`, starting at 0.
// CHANGING THE TABLE (thresholds or bonuses): keep the old one in PREVIOUS_TIERS with the time of the change, so gem-pack
// payments already sent get the bonus of the table they were sent under:
//   export const PREVIOUS_TIERS = [{ tiers: [ ...the old entries... ], until: 1767225600 /* unix time of the change */ }];
export const TIERS = [
  { name: 'Peasant', min: 0, bonus: 0, daily: 0 },
  { name: 'Squire', min: 100_000, bonus: 0.10, daily: 10 },
  { name: 'Knight', min: 1_000_000, bonus: 0.25, daily: 25 },
  { name: 'Lord', min: 5_000_000, bonus: 0.40, daily: 50 },
  { name: 'BitKing', min: 20_000_000, bonus: 0.60, daily: 100 },
];
export const PREVIOUS_TIERS = [];


// Early buyers (wallets in server/early-buyers.json) get these on top of their tier.
export const EARLY_BUYER = {
  bonus: 0.50, // +50% gems on every token purchase
  welcomeGems: 500, // one-time claim
  entitlements: ['skin_genesis'],
  burnDiscountPct: 25, // exclusive characters cost 25% fewer tokens to burn
  // CHANGING OR ENDING burnDiscountPct / bonus: keep the old terms with the time of the change (like previousPrices),
  // so burns and payments already sent keep the terms they were sent under:
  //   previousTerms: [{ burnDiscountPct: 25, bonus: 0.50, until: 1767225600 /* unix time of the change */ }],
  // Taking a wallet OFF early-buyers.json: replace its address with { "wallet": "<address>", "until": <unix time> }.
};
