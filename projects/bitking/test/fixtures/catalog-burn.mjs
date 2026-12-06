// Preloaded (node --import) before the server in server.test.js: burn items retired yesterday and 5 minutes ago.
import { BURN_ITEMS } from '../../server/catalog.js';

const now = Math.floor(Date.now() / 1000);
BURN_ITEMS.excl_retired = { name: 'Retired Pups', card: 'pups', priceTokens: 250_000, retired: now - 86400 };
BURN_ITEMS.excl_grace = { name: 'Just Retired', card: 'rider', priceTokens: 250_000, retired: now - 580 }; // near the end of the 10-minute grace
