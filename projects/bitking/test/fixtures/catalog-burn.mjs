// Preloaded (node --import) before the server in server.test.js: burn items retired yesterday and 5 minutes ago,
// and a Chest of Gems price cut scheduled for tomorrow (refunds must keep paying today's 50,000-token price).
import { BURN_ITEMS, TOKEN_ITEMS, EARLY_BUYER } from '../../server/catalog.js';

const now = Math.floor(Date.now() / 1000);
BURN_ITEMS.excl_retired = { name: 'Retired Pups', card: 'pups', priceTokens: 250_000, retired: now - 86400 };
BURN_ITEMS.excl_grace = { name: 'Just Retired', card: 'rider', priceTokens: 250_000, retired: now - 580 }; // near the end of the 10-minute grace
EARLY_BUYER.burnDiscountPct = 0; // the early-buyer burn discount (25%) ended yesterday
EARLY_BUYER.previousTerms = [{ burnDiscountPct: 25, bonus: EARLY_BUYER.bonus, until: now - 86400 }];
BURN_ITEMS.excl_cut = { name: 'Price Cut', card: 'oracle', priceTokens: 200_000, previousPrices: [{ priceTokens: 250_000, until: now - 86400 }] }; // cut in the same deploy
TOKEN_ITEMS.gems_medium.priceTokens = 25_000;
TOKEN_ITEMS.gems_medium.previousPrices = [{ priceTokens: 50_000, until: now + 86400 }];
BURN_ITEMS.excl_rise = { name: 'Price Rise', card: 'whale', priceTokens: 300_000, previousPrices: [{ priceTokens: 250_000, until: now - 300 }] }; // rose 5 minutes ago
