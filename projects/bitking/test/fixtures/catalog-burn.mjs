// Preloaded (node --import) before the server in server.test.js: a burn item retired yesterday.
import { BURN_ITEMS } from '../../server/catalog.js';

BURN_ITEMS.excl_retired = { name: 'Retired Pups', card: 'pups', priceTokens: 250_000, retired: Math.floor(Date.now() / 1000) - 86400 };
