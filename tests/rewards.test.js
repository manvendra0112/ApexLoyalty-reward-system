const path = require('path');
const fs = require('fs');
const { getDatabase, closeDatabase, getAsync } = require('../server/db/database');
const { seedDatabase } = require('../server/db/seeder');
const {
  getRewardsCatalog,
  redeemReward,
  getCustomerRedemptions,
  createReward,
  toggleRewardActive
} = require('../server/services/rewardService');

const TEST_DB = path.join(__dirname, '../data/test-rewards.db');

describe('Rewards Catalog & Point Redemption Service', () => {
  beforeAll(async () => {
    process.env.DB_PATH = TEST_DB;
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    await seedDatabase(TEST_DB);
  });

  afterAll(async () => {
    await closeDatabase();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  test('getRewardsCatalog annotates customer affordability and tier eligibility', async () => {
    // Rohan Mehta: Gold Tier, 1650 points
    const catalog = await getRewardsCatalog('cust-rohan-001');
    expect(catalog.length).toBeGreaterThanOrEqual(6);

    const discount20 = catalog.find((r) => r.id === 'rew-disc-20');
    expect(discount20.canAfford).toBe(true);
    expect(discount20.isTierEligible).toBe(true);
    expect(discount20.canRedeem).toBe(true);

    const vipTour = catalog.find((r) => r.id === 'rew-vip-tour'); // 3500 pts, Platinum required
    expect(vipTour.canAfford).toBe(false);
    expect(vipTour.isTierEligible).toBe(false);
    expect(vipTour.canRedeem).toBe(false);
    expect(vipTour.pointsShort).toBe(3500 - 1650);
  });

  test('redeemReward successfully issues voucher and deducts points atomically', async () => {
    // Sneha Joshi: Platinum, 4200 points
    // Redeem $25 Gift Card (600 pts)
    const result = await redeemReward('cust-sneha-004', 'rew-gift-25');

    expect(result).toBeDefined();
    expect(result.rewardTitle).toBe('$25 Amazon / Home Depot E-Gift Card');
    expect(result.pointsSpent).toBe(600);
    expect(result.voucherCode).toMatch(/^GIFT25-[A-F0-9]{4}-[A-F0-9]{4}$/);
    expect(result.status).toBe('ISSUED');
    expect(result.remainingPoints).toBe(4200 - 600);

    // Verify in database
    const db = getDatabase();
    const cust = await getAsync(db, 'SELECT current_points FROM customers WHERE id = ?', ['cust-sneha-004']);
    expect(cust.current_points).toBe(3600);
  });

  test('redeemReward rejects when points balance is insufficient', async () => {
    // Amit Patel: 150 points (Bronze). Trying to claim 200 pt Discount Voucher (Bronze eligible)
    await expect(
      redeemReward('cust-amit-003', 'rew-disc-20')
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INSUFFICIENT_POINTS'
    });
  });

  test('redeemReward rejects when customer tier is below reward requirement', async () => {
    // Amit Patel: Bronze Tier. Trying to claim $50 Cashback (Requires Gold Tier)
    await expect(
      redeemReward('cust-amit-003', 'rew-cash-50')
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'TIER_REQUIREMENT_UNMET'
    });
  });

  test('createReward and toggleRewardActive manage rewards catalog', async () => {
    const newRew = await createReward({
      title: 'Factory Safety Goggles',
      description: 'Anti-fog industrial UV eye protection',
      category: 'PRODUCT',
      pointsCost: 250,
      minTier: 'BRONZE',
      inventoryCount: 30,
      voucherPrefix: 'GOGG-'
    });

    expect(newRew.id).toMatch(/^rew-/);
    expect(newRew.title).toBe('Factory Safety Goggles');

    // Deactivate
    const toggled = await toggleRewardActive(newRew.id, false);
    expect(toggled.isActive).toBe(false);
  });

  test('getCustomerRedemptions returns history of claimed vouchers', async () => {
    const vouchers = await getCustomerRedemptions('cust-sneha-004');
    expect(vouchers.length).toBeGreaterThanOrEqual(1);
    expect(vouchers[0]).toHaveProperty('voucher_code');
    expect(vouchers[0]).toHaveProperty('reward_title');
  });
});
