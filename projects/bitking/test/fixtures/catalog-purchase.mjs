// Preloaded (node --import) before the server in purchase.test.js: a gem-pack price history and a retired pack.
import { TOKEN_ITEMS } from '../../server/catalog.js';

const now = Math.floor(Date.now() / 1000);
TOKEN_ITEMS.gems_medium.previousPrices = [{ priceTokens: 40_000, until: now - 86400 }]; // cost 40,000 until yesterday
TOKEN_ITEMS.gems_old = { name: 'Old Pack', gems: 100, priceTokens: 5_000, retired: now - 86400 }; // best rate, retired yesterday
TOKEN_ITEMS.gems_grace = { name: 'Grace Pack', gems: 100, priceTokens: 5_000, retired: now - 580 }; // retired, still inside the grace
TOKEN_ITEMS.gems_tiny = { name: 'Tiny Pack', gems: 20, priceTokens: 2_500, since: now + 86400 }; // worst rate, not on sale yet
TOKEN_ITEMS.gems_rise = { name: 'Rising Pack', gems: 200, priceTokens: 20_000, previousPrices: [{ priceTokens: 10_000, until: now - 300 }] }; // price rose 5 minutes ago
