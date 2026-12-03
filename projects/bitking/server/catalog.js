// Store catalog. Token prices are in WHOLE tokens (not raw units).
// PLACEHOLDER PRICES: set these from your token's real market price before launch.
export const TOKEN_ITEMS = {
  gems_small: { name: 'Pouch of Gems', gems: 100, priceTokens: 10_000 },
  gems_medium: { name: 'Chest of Gems', gems: 550, priceTokens: 50_000 },
  gems_large: { name: 'Vault of Gems', gems: 1200, priceTokens: 100_000 },
};

// Items bought with gems (server ledger).
export const GEM_ITEMS = {
  gold_chest: { name: 'Gold Chest', cost: 50, grants: { gold: 1000 } },
  royal_skin: { name: 'Golden Bull Tower Aura', cost: 200, grants: { entitlement: 'skin_royal' } },
  champion_card: { name: 'Bull Champion Card', cost: 600, grants: { entitlement: 'card_champion' } },
};

// Holder tiers by CURRENT token balance (whole tokens). Thresholds are placeholders.
export const TIERS = [
  { name: 'Peasant', min: 0, bonus: 0, daily: 0 },
  { name: 'Squire', min: 100_000, bonus: 0.10, daily: 10 },
  { name: 'Knight', min: 1_000_000, bonus: 0.25, daily: 25 },
  { name: 'Lord', min: 5_000_000, bonus: 0.40, daily: 50 },
  { name: 'BitKing', min: 20_000_000, bonus: 0.60, daily: 100 },
];

// Early buyers (wallets in server/early-buyers.json) get these on top of their tier.
export const EARLY_BUYER = {
  bonus: 0.50, // +50% gems on every token purchase
  welcomeGems: 500, // one-time claim
  entitlements: ['skin_genesis', 'card_champion'],
};
