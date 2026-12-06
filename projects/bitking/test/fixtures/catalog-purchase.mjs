// Preloaded (node --import) before the server in purchase.test.js: a gem-pack price history and a retired pack.
import { TOKEN_ITEMS, EARLY_BUYER, TIERS, PREVIOUS_TIERS } from '../../server/catalog.js';

const now = Math.floor(Date.now() / 1000);
TOKEN_ITEMS.gems_medium.previousPrices = [{ priceTokens: 40_000, until: now - 86400 }]; // cost 40,000 until yesterday
EARLY_BUYER.bonus = 0.2; // the early-buyer gem bonus was +50% until 3 days ago
EARLY_BUYER.previousTerms = [{ burnDiscountPct: EARLY_BUYER.burnDiscountPct, bonus: 0.5, until: now - 3 * 86400 }];
// cut from 50,000 to 40,000 at the same moment the early bonus dropped (one deploy)
TOKEN_ITEMS.gems_combo = { name: 'Combo Pack', gems: 500, priceTokens: 40_000, previousPrices: [{ priceTokens: 50_000, until: now - 3 * 86400 }] };
PREVIOUS_TIERS.push({ tiers: TIERS.map((t) => ({ ...t, bonus: t.bonus + 1 })), until: now - 5 * 86400 }); // tier bonuses were +100% higher until 5 days ago
PREVIOUS_TIERS.push({ tiers: TIERS.map((t) => ({ ...t, bonus: 0 })), until: now - 7 * 86400 }); // and before 7 days ago there were none
// one deploy 7 days ago raised gems_mix from 40,000 to 50,000 together with those tier bonuses
TOKEN_ITEMS.gems_mix = { name: 'Mix Pack', gems: 500, priceTokens: 50_000, previousPrices: [{ priceTokens: 40_000, until: now - 7 * 86400 }] };
TOKEN_ITEMS.gems_old = { name: 'Old Pack', gems: 100, priceTokens: 5_000, retired: now - 86400 }; // best rate, retired yesterday
TOKEN_ITEMS.gems_grace = { name: 'Grace Pack', gems: 100, priceTokens: 5_000, retired: now - 580 }; // retired, still inside the grace
TOKEN_ITEMS.gems_tiny = { name: 'Tiny Pack', gems: 20, priceTokens: 2_500, since: now + 86400 }; // worst rate, not on sale yet
TOKEN_ITEMS.gems_rise = { name: 'Rising Pack', gems: 200, priceTokens: 20_000, previousPrices: [{ priceTokens: 10_000, until: now - 300 }] }; // price rose 5 minutes ago
