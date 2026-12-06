// Preloaded (node --import) before the game server in burnflow.mjs: a character retired yesterday, and a cheap one
// burned late in the run (a stalled browser RPC).
import { BURN_ITEMS } from '../../server/catalog.js';

BURN_ITEMS.excl_retired = { name: 'Retired Pups', card: 'pups', priceTokens: 250_000, retired: Math.floor(Date.now() / 1000) - 86400 };
BURN_ITEMS.excl_spare = { name: 'Spare Rocket', card: 'rider', priceTokens: 100_000 };
