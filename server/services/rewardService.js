const crypto = require('crypto');
const { getDatabase, runAsync, getAsync, allAsync, transactionAsync } = require('../db/database');

const TIER_ORDER = {
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
  PLATINUM: 4
};

/**
 * Returns rewards catalog with optional customer eligibility annotations.
 */
async function getRewardsCatalog(customerId = null) {
  const db = getDatabase();
  const rewards = await allAsync(db, 'SELECT * FROM rewards WHERE is_active = 1 ORDER BY points_cost ASC');

  let customer = null;
  if (customerId) {
    customer = await getAsync(db, 'SELECT * FROM customers WHERE id = ?', [customerId]);
  }

  return rewards.map((r) => {
    const minTierRank = TIER_ORDER[r.min_tier] || 1;
    const custTierRank = customer ? TIER_ORDER[customer.tier] || 1 : 1;
    const canAfford = customer ? customer.current_points >= r.points_cost : false;
    const isTierEligible = custTierRank >= minTierRank;

    return {
      ...r,
      canAfford,
      isTierEligible,
      canRedeem: canAfford && isTierEligible && (r.inventory_count > 0 || r.inventory_count === -1),
      pointsShort: customer ? Math.max(0, r.points_cost - customer.current_points) : r.points_cost
    };
  });
}

/**
 * Redeems an item from the rewards catalog using accumulated customer points.
 * Atomically deducts points, claims inventory, and issues a voucher.
 */
async function redeemReward(customerId, rewardId) {
  if (!customerId || !rewardId) {
    throw new Error('customerId and rewardId are required.');
  }

  const db = getDatabase();
  let result = null;

  await transactionAsync(db, async (txDb) => {
    // 1. Fetch customer
    const customer = await getAsync(txDb, 'SELECT * FROM customers WHERE id = ?', [customerId]);
    if (!customer) {
      const err = new Error('Customer account not found.');
      err.statusCode = 404;
      throw err;
    }

    if (customer.is_blocked === 1) {
      const err = new Error('Account suspended. Cannot redeem rewards.');
      err.statusCode = 403;
      throw err;
    }

    // 2. Fetch reward
    const reward = await getAsync(txDb, 'SELECT * FROM rewards WHERE id = ?', [rewardId]);
    if (!reward || reward.is_active !== 1) {
      const err = new Error('Reward item is inactive or not found.');
      err.statusCode = 404;
      throw err;
    }

    // 3. Verify Tier Requirement
    const custTierRank = TIER_ORDER[customer.tier] || 1;
    const minTierRank = TIER_ORDER[reward.min_tier] || 1;
    if (custTierRank < minTierRank) {
      const err = new Error(
        `Tier requirement not met. This reward requires ${reward.min_tier} tier (your tier is ${customer.tier}).`
      );
      err.statusCode = 403;
      err.code = 'TIER_REQUIREMENT_UNMET';
      throw err;
    }

    // 4. Verify Points Balance
    if (customer.current_points < reward.points_cost) {
      const err = new Error(
        `Insufficient points balance. You need ${reward.points_cost} points, but have ${customer.current_points}.`
      );
      err.statusCode = 400;
      err.code = 'INSUFFICIENT_POINTS';
      throw err;
    }

    // 5. Verify and decrement inventory
    if (reward.inventory_count !== -1) {
      if (reward.inventory_count <= 0) {
        const err = new Error('This reward is currently out of stock.');
        err.statusCode = 400;
        err.code = 'OUT_OF_STOCK';
        throw err;
      }

      await runAsync(
        txDb,
        'UPDATE rewards SET inventory_count = inventory_count - 1 WHERE id = ? AND inventory_count > 0',
        [rewardId]
      );
    }

    // 6. Deduct customer points atomically
    const updateCustRes = await runAsync(
      txDb,
      'UPDATE customers SET current_points = current_points - ?, updated_at = datetime("now") WHERE id = ? AND current_points >= ?',
      [reward.points_cost, customerId, reward.points_cost]
    );

    if (updateCustRes.changes === 0) {
      const err = new Error('Failed to deduct points: Balance mismatch during checkout.');
      err.statusCode = 400;
      throw err;
    }

    // 7. Generate Voucher Code
    const prefix = reward.voucher_prefix || 'REW-';
    const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
    const voucherCode = `${prefix}${randPart.slice(0, 4)}-${randPart.slice(4, 8)}`;
    const redemptionId = `red-${crypto.randomUUID().slice(0, 8)}`;

    // 8. Insert Redemption record
    await runAsync(
      txDb,
      `INSERT INTO redemptions (id, customer_id, reward_id, points_spent, voucher_code, status)
       VALUES (?, ?, ?, ?, ?, 'ISSUED')`,
      [redemptionId, customerId, rewardId, reward.points_cost, voucherCode]
    );

    const remainingPoints = customer.current_points - reward.points_cost;

    result = {
      redemptionId,
      rewardTitle: reward.title,
      category: reward.category,
      pointsSpent: reward.points_cost,
      voucherCode,
      remainingPoints,
      status: 'ISSUED',
      createdAt: new Date().toISOString()
    };
  });

  return result;
}

/**
 * Retrieves past voucher redemptions for a customer.
 */
async function getCustomerRedemptions(customerId) {
  const db = getDatabase();
  const sql = `
    SELECT 
      rd.id as redemption_id,
      rd.points_spent,
      rd.voucher_code,
      rd.status,
      rd.created_at,
      r.title as reward_title,
      r.category as reward_category,
      r.description as reward_description
    FROM redemptions rd
    JOIN rewards r ON rd.reward_id = r.id
    WHERE rd.customer_id = ?
    ORDER BY rd.created_at DESC;
  `;
  return allAsync(db, sql, [customerId]);
}

/**
 * Creates a new reward in the catalog (Factory Owner action).
 */
async function createReward({ title, description, category, pointsCost, minTier = 'BRONZE', inventoryCount = 100, voucherPrefix = 'REW-' }) {
  const db = getDatabase();
  const id = `rew-${crypto.randomUUID().slice(0, 8)}`;

  await runAsync(
    db,
    `INSERT INTO rewards (id, title, description, category, points_cost, min_tier, inventory_count, is_active, voucher_prefix)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [id, title, description || '', category, parseInt(pointsCost, 10), minTier.toUpperCase(), parseInt(inventoryCount, 10), voucherPrefix]
  );

  return { id, title, category, pointsCost, minTier, inventoryCount, voucherPrefix };
}

/**
 * Toggles reward active status (Factory Owner action).
 */
async function toggleRewardActive(rewardId, isActive) {
  const db = getDatabase();
  await runAsync(db, 'UPDATE rewards SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, rewardId]);
  return { rewardId, isActive: !!isActive };
}

module.exports = {
  getRewardsCatalog,
  redeemReward,
  getCustomerRedemptions,
  createReward,
  toggleRewardActive
};
