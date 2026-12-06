import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkBurn, duplicateRate, earlyTermsAt, graceInstants, burnPriceFor, burnPriceAt, priceAt, rawToWhole, onSaleAt, proratedGems, ratioGems, gemsWithBonus } from '../server/lib.js';
import { BURN_ITEMS, EARLY_BUYER } from '../server/catalog.js';

const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- real mainnet transactions (getTransaction jsonParsed, maxSupportedTransactionVersion 1) ----------
// 1) legacy tx, top-level BurnChecked on the legacy SPL Token program
const LEGACY = fixture('burnchecked-legacy-token.json');
const L = { wallet: '49kXzmbQfcC1fJNUQ8JSXLq27Ldd12tV2jqKxdkwWYbo', mint: 'Tokena1kQ2NyHt9yv7eFiZrGrL8U9RVW7wq8m5zjjR6', nowSec: LEGACY.blockTime + 60 };
// 2) v0 tx with address lookup tables, inner (CPI) Burn on Token-2022, token account closed afterwards
const T22 = fixture('burn-token2022-inner.json');
const T = { wallet: 'oz8vB2kmNTap9uVSyJM5VpZGtFGTHQf41tsQMD6734c', mint: 'Ac5r3XzLJgxgCJHUvxBoG9fqb3iHKLMXZMD3tumGEJ5N', nowSec: T22.blockTime + 60 };

test('real tx: reads the exact BurnChecked amount (legacy program, top level)', () => {
  assert.deepEqual(checkBurn(LEGACY, { ...L, priceTokens: 0 }), { ok: true, burned: '344400', decimals: 6 });
  assert.equal(checkBurn(LEGACY, { ...L, priceTokens: 1 }).reason, 'underburned'); // 0.3444 < 1 token
});
test('real tx: accepts an inner Burn on Token-2022 in a v0 transaction', () => {
  assert.deepEqual(checkBurn(T22, { ...T, priceTokens: 1 }), { ok: true, burned: '1', decimals: 0 });
  assert.equal(checkBurn(T22, { ...T, priceTokens: 2 }).reason, 'underburned');
});
test('real tx: another signer of the same tx cannot claim the burn', () => {
  const other = 'Feed8SdBBh7NqD3gfnE8uzUan792SYihPpBVWHyYB69e'; // signed the tx, but is not the burn authority
  assert.equal(checkBurn(LEGACY, { ...L, wallet: other, priceTokens: 0 }).reason, 'no_burn');
  assert.equal(checkBurn(T22, { ...T, wallet: 'AWZeRbVhiY8gtUFJXPpXoiv25e3xe3gw7Kz24RDGYN7D', priceTokens: 1 }).reason, 'no_burn');
});
test('real tx: wrong mint, non-signer, failed, too old, no blockTime', () => {
  assert.equal(checkBurn(LEGACY, { ...L, mint: T.mint, priceTokens: 0 }).reason, 'no_burn');
  assert.equal(checkBurn(LEGACY, { ...L, wallet: T.wallet, priceTokens: 0 }).reason, 'wallet_not_signer');
  const failed = clone(LEGACY); failed.meta.err = { InstructionError: [0, 'Custom'] };
  assert.equal(checkBurn(failed, { ...L, priceTokens: 0 }).reason, 'tx_failed');
  assert.equal(checkBurn(LEGACY, { ...L, priceTokens: 0, nowSec: LEGACY.blockTime + 3601 }).reason, 'too_old');
  const noTime = clone(LEGACY); noTime.blockTime = null;
  assert.equal(checkBurn(noTime, { ...L, priceTokens: 0 }).reason, 'too_old');
  assert.equal(checkBurn(null, { ...L, priceTokens: 0 }).reason, 'not_found');
});
test('real tx: a look-alike instruction from another program is ignored', () => {
  const fake = clone(LEGACY);
  for (const ix of fake.transaction.message.instructions) if (ix.parsed?.type === 'burnChecked') ix.programId = 'Fake1111111111111111111111111111111111111111';
  assert.equal(checkBurn(fake, { ...L, priceTokens: 0 }).reason, 'no_burn');
});
test('real tx: burning from an account the wallet does not own (delegate) is ignored', () => {
  const del = clone(LEGACY);
  for (const b of del.meta.preTokenBalances) if (b.accountIndex === 5) b.owner = 'Feed8SdBBh7NqD3gfnE8uzUan792SYihPpBVWHyYB69e';
  assert.equal(checkBurn(del, { ...L, priceTokens: 0 }).reason, 'no_burn');
});

// ---------- synthetic transactions for price thresholds ----------
const WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const ACCT = 'Vote111111111111111111111111111111111111111';
const MINT = 'So11111111111111111111111111111111111111112';
const LEGACY_PROG = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', T22_PROG = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const burnIx = (whole, { type = 'burnChecked', programId = LEGACY_PROG, authority = WALLET, mint = MINT } = {}) => ({
  program: 'spl-token', programId,
  parsed: { type, info: type === 'burnChecked'
    ? { account: ACCT, authority, mint, tokenAmount: { amount: String(BigInt(whole) * 10n ** 6n), decimals: 6 } }
    : { account: ACCT, authority, mint, amount: String(BigInt(whole) * 10n ** 6n) } },
});
const bal = (whole) => ({ accountIndex: 1, mint: MINT, owner: WALLET, programId: LEGACY_PROG, uiTokenAmount: { amount: String(BigInt(whole) * 10n ** 6n), decimals: 6 } });
const synth = (ixs, pre = 500_000, post = 250_000) => ({
  blockTime: 1000, version: 'legacy',
  transaction: { message: { accountKeys: [{ pubkey: WALLET, signer: true }, { pubkey: ACCT, signer: false }], instructions: ixs } },
  meta: { err: null, preTokenBalances: [bal(pre)], postTokenBalances: [bal(post)], innerInstructions: [] },
});
const S = { wallet: WALLET, mint: MINT, priceTokens: 250_000, nowSec: 1100 };

test('synthetic: exact BurnChecked, plain Burn, Token-2022, and split burns are accepted', () => {
  assert.deepEqual(checkBurn(synth([burnIx(250_000)]), S), { ok: true, burned: String(250_000n * 10n ** 6n), decimals: 6 });
  assert.ok(checkBurn(synth([burnIx(250_000, { type: 'burn' })]), S).ok);
  assert.ok(checkBurn(synth([burnIx(250_000, { programId: T22_PROG })]), S).ok);
  assert.ok(checkBurn(synth([burnIx(100_000), burnIx(150_000)]), S).ok);
});
test('synthetic: underburn, transfer instead of burn, balance did not drop', () => {
  assert.equal(checkBurn(synth([burnIx(249_999)], 500_000, 250_001), S).reason, 'underburned');
  const transfer = { program: 'spl-token', programId: LEGACY_PROG, parsed: { type: 'transferChecked', info: { source: ACCT, authority: WALLET, mint: MINT, tokenAmount: { amount: '250000000000', decimals: 6 } } } };
  assert.equal(checkBurn(synth([transfer]), S).reason, 'no_burn');
  assert.equal(checkBurn(synth([burnIx(250_000)], 500_000, 500_000), S).reason, 'balance_mismatch');
});
test('synthetic: a burn signed by someone else in the wallet\'s tx does not count', () => {
  assert.equal(checkBurn(synth([burnIx(250_000, { authority: ACCT })]), S).reason, 'no_burn');
});

test('burn prices: early buyers get their discount, rounded up', () => {
  const item = { priceTokens: 250_000 };
  assert.equal(burnPriceFor(item, false), 250_000);
  assert.equal(burnPriceFor(item, true), Math.ceil(250_000 * (100 - EARLY_BUYER.burnDiscountPct) / 100));
  assert.equal(burnPriceFor({ priceTokens: 3 }, true), 3); // ceil(2.25)
});
test('burn prices: a burn is priced at the price in effect when it landed', () => {
  const item = { priceTokens: 300_000, previousPrices: [{ priceTokens: 250_000, until: 2000 }, { priceTokens: 200_000, until: 1000 }] };
  assert.equal(burnPriceAt(item, 999, false), 200_000);
  assert.equal(burnPriceAt(item, 1000, false), 250_000);
  assert.equal(burnPriceAt(item, 1999, false), 250_000);
  assert.equal(burnPriceAt(item, 2000, false), 300_000);
  assert.equal(burnPriceAt(item, null, false), 300_000);
  assert.equal(burnPriceAt(item, 1500, true), burnPriceFor({ priceTokens: 250_000 }, true));
  assert.equal(priceAt(item, 1500), 250_000, 'gem packs use the same history, without the burn discount');
  assert.equal(priceAt({ priceTokens: 10 }, 1500), 10);
});
test('price changes: a claim is judged at the lowest price in effect during the grace period before it landed', () => {
  const item = { priceTokens: 300_000, previousPrices: [{ priceTokens: 250_000, until: 2000 }, { priceTokens: 200_000, until: 1000 }] };
  assert.equal(priceAt(item, 2000, 600), 250_000, 'just after a rise: still the old price');
  assert.equal(priceAt(item, 2599, 600), 250_000);
  assert.equal(priceAt(item, 2600, 600), 300_000, 'grace over');
  assert.equal(priceAt(item, 1500, 600), 200_000, 'two older prices in the window: the lowest');
  assert.equal(priceAt(item, 2000), 300_000, 'no grace: the price at that second (store quotes)');
  const cut = { priceTokens: 100, previousPrices: [{ priceTokens: 150, until: 1000 }] };
  assert.equal(priceAt(cut, 1000, 600), 100, 'a price cut applies at once');
  assert.equal(priceAt(cut, 999, 600), 150);
  const brief = { priceTokens: 300, previousPrices: [{ priceTokens: 500, until: 1000 }, { priceTokens: 100, until: 1100 }] };
  assert.equal(priceAt(brief, 1200, 600), 100, 'a price that started and ended inside the window counts');
  assert.equal(burnPriceAt(item, 2100, true, 600), burnPriceFor({ priceTokens: 250_000 }, true));
  const pouch = { gems: 100, priceTokens: 10_000, previousPrices: [{ priceTokens: 5_000, until: 2000 }] };
  assert.equal(proratedGems(pouch, '10000', 0, 2100, [pouch], 600), 200, 'short payments use the same grace');
});
test('burn refunds follow the price the store sells the Chest of Gems for (repricing the Chest reprices refunds)', async () => {
  const { TOKEN_ITEMS } = await import('../server/catalog.js');
  const chest = TOKEN_ITEMS.gems_medium, old = { ...chest };
  try {
    chest.priceTokens = 100_000;
    assert.deepEqual(duplicateRate(5000), { gems: chest.gems, tokens: 100_000 });
    chest.priceTokens = 25_000; chest.previousPrices = [{ priceTokens: 50_000, until: 6000 }]; // a cut scheduled for t = 6000
    assert.deepEqual(duplicateRate(5999), { gems: chest.gems, tokens: 50_000 }, 'a scheduled cut does not count before it applies');
    assert.deepEqual(duplicateRate(6000), { gems: chest.gems, tokens: 25_000 });
  } finally { for (const k of Object.keys(chest)) delete chest[k]; Object.assign(chest, old); }
});
test('gem math is exact integer math (no floating-point shortfall)', () => {
  assert.equal(ratioGems(String(90_000n * 10n ** 6n), 6, 550, 50_000), 990, '90,000 tokens at the Chest rate (float math gave 989)');
  assert.equal(ratioGems(String(180_000n * 10n ** 6n), 6, 550, 50_000), 1980);
  assert.equal(ratioGems('90999999', 6, 550, 50_000), 1, 'rounded down');
  assert.equal(ratioGems('90000000', 6, 550, 50_000), 0, 'under ~91 tokens: no gem');
  assert.equal(gemsWithBonus(100, 1 + 0.15 + 0.5), 165, '100 × 1.65 (float math gave 164)');
  assert.equal(gemsWithBonus(550, 1.4), 770);
  assert.equal(gemsWithBonus(1200, 1.25), 1500);
  assert.equal(proratedGems({ gems: 100, priceTokens: 1210 }, '12100000', 6, 0, []), 1, 'raw amounts with decimals');
});
test('underburn reports the verified amount (so it can be refunded), but only what the balance really lost', () => {
  assert.deepEqual(checkBurn(synth([burnIx(100_000)], 500_000, 400_000), S), { ok: false, reason: 'underburned', burned: String(100_000n * 10n ** 6n), decimals: 6 });
  assert.equal(checkBurn(synth([burnIx(100_000)], 500_000, 500_000), S).burned, '0');
});
test('catalog: every exclusive has a positive whole-token price and a real exclusive card', async () => {
  const { CARDS } = await import('../public/sim.js');
  for (const [id, it] of Object.entries(BURN_ITEMS)) {
    assert.ok(Number.isSafeInteger(it.priceTokens) && it.priceTokens > 0, id);
    assert.ok(CARDS[it.card]?.exclusive, `${id} -> ${it.card} must be an exclusive card`);
  }
  for (const [k, c] of Object.entries(CARDS)) if (c.exclusive) assert.ok(Object.values(BURN_ITEMS).some((it) => it.card === k), `${k} must be sold in BURN_ITEMS`);
});
test('rawToWhole', () => {
  assert.equal(rawToWhole('344400', 6), 0.3444);
  assert.equal(rawToWhole(String(250_000n * 10n ** 6n), 6), 250_000);
});

test('on sale: since / retired (with a grace period for claims)', () => {
  const it = { since: 1000, retired: 2000 };
  assert.deepEqual([999, 1000, 1999, 2000].map((t) => onSaleAt(it, t)), [false, true, true, false]);
  assert.equal(onSaleAt(it, 2599, 600), true);
  assert.equal(onSaleAt(it, 2600, 600), false);
  assert.equal(onSaleAt({}, 0), true);
});

test('short payments: lowest rate of the packs on sale then, whatever pack is named', () => {
  const pouch = { gems: 100, priceTokens: 10_000 }, vault = { gems: 1200, priceTokens: 100_000 };
  const later = { gems: 20, priceTokens: 2_500, since: 5000 }, gone = { gems: 100, priceTokens: 5_000, retired: 1000 };
  const packs = [pouch, vault, later, gone];
  assert.equal(proratedGems(vault, '10000', 0, 2000, packs), 100, 'Pouch rate, not the Vault rate');
  assert.equal(proratedGems(gone, '10000', 0, 2000, packs), 100, 'a retired pack pays the lowest rate');
  assert.equal(proratedGems(vault, '10000', 0, 6000, packs), 80, 'a pack added later counts only from its start');
  const allGone = [{ ...pouch, retired: 1 }, { ...vault, retired: 1 }];
  assert.equal(proratedGems(allGone[1], '100000', 0, 2000, allGone), 1000, 'nothing on sale: still the lowest rate');
  assert.equal(proratedGems(allGone[1], '100000', 0, 2000, [...allGone, later]), 1000, '...of the packs that had started by then');
});

test('burn refunds while the Chest is retired: the lowest gems-per-token rate of the packs on sale', async () => {
  const { TOKEN_ITEMS } = await import('../server/catalog.js');
  const chest = TOKEN_ITEMS.gems_medium, old = { ...chest };
  try {
    chest.retired = 5000;
    assert.deepEqual(duplicateRate(4999), { gems: 550, tokens: 50_000 }, 'still on sale: the Chest');
    // on sale after: Pouch 100 per 10,000 (1 per 100 tokens) and Vault 1,200 per 100,000 (1.2 per 100): the Pouch
    assert.deepEqual(duplicateRate(5000), { gems: TOKEN_ITEMS.gems_small.gems, tokens: TOKEN_ITEMS.gems_small.priceTokens });
  } finally { for (const k of Object.keys(chest)) delete chest[k]; Object.assign(chest, old); }
});

test('early-buyer terms are judged as of the transaction (previousTerms), the most generous within the grace', () => {
  const old = { ...EARLY_BUYER };
  try {
    Object.assign(EARLY_BUYER, { burnDiscountPct: 0, bonus: 0.2, previousTerms: [{ burnDiscountPct: 25, bonus: 0.5, until: 1000 }] });
    assert.deepEqual(earlyTermsAt(999), { burnDiscountPct: 25, bonus: 0.5 });
    assert.deepEqual(earlyTermsAt(1000), { burnDiscountPct: 0, bonus: 0.2 });
    assert.deepEqual(earlyTermsAt(1500, 600), { burnDiscountPct: 25, bonus: 0.5 }, 'signed just before the change');
    assert.deepEqual(earlyTermsAt(1600, 600), { burnDiscountPct: 0, bonus: 0.2 });
    assert.equal(burnPriceAt({ priceTokens: 250_000 }, 999, true), 187_500, 'a burn from before the discount ended keeps it');
    assert.equal(burnPriceAt({ priceTokens: 250_000 }, 2000, true), 250_000);
    assert.equal(burnPriceAt({ priceTokens: 250_000 }, 999, false), 250_000, 'not an early buyer');
  } finally { delete EARLY_BUYER.previousTerms; Object.assign(EARLY_BUYER, old); }
});

test('the grace window never reaches back before an item went on sale (no offer existed then)', () => {
  const old = { ...EARLY_BUYER };
  try {
    Object.assign(EARLY_BUYER, { burnDiscountPct: 0, previousTerms: [{ burnDiscountPct: 25, bonus: EARLY_BUYER.bonus, until: 1000 }] });
    const fresh = { priceTokens: 250_000, since: 1000 }; // added in the same deploy that ended the discount
    assert.deepEqual(graceInstants(fresh, 1115, 600), [1000, 1115]);
    assert.equal(burnPriceAt(fresh, 1115, true, 600), 250_000, 'never sold with the discount');
    assert.equal(burnPriceAt({ priceTokens: 250_000 }, 1115, true, 600), 187_500, 'an item already on sale: signed before the change');
  } finally { delete EARLY_BUYER.previousTerms; Object.assign(EARLY_BUYER, old); }
});
