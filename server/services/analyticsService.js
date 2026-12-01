const { getDatabase, getAsync, allAsync } = require('../db/database');

/**
 * Aggregates high-level executive KPIs for the factory owner dashboard.
 */
async function getDashboardSummary() {
  const db = getDatabase();

  // 1. Manufacturing & Code Metrics
  const batchCounts = await getAsync(db, 'SELECT COUNT(*) as count FROM batches');
  const codeStats = await getAsync(
    db,
    `SELECT 
      COUNT(*) as total_boxes,
      SUM(CASE WHEN status = 'REDEEMED' THEN 1 ELSE 0 END) as redeemed_boxes,
      SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as active_boxes,
      SUM(CASE WHEN status = 'REVOKED' THEN 1 ELSE 0 END) as revoked_boxes
     FROM codes`
  );

  const totalBoxes = codeStats.total_boxes || 0;
  const redeemedBoxes = codeStats.redeemed_boxes || 0;
  const claimRatePct = totalBoxes > 0 ? ((redeemedBoxes / totalBoxes) * 100).toFixed(1) : 0;

  // 2. Points & Financial Liability Metrics
  const pointsStats = await getAsync(
    db,
    `SELECT 
      COALESCE(SUM(points_awarded), 0) as total_points_awarded
     FROM claims`
  );

  const pointsSpentStats = await getAsync(
    db,
    `SELECT 
      COALESCE(SUM(points_spent), 0) as total_points_spent
     FROM redemptions`
  );

  const pointsOutstandingStats = await getAsync(
    db,
    `SELECT 
      COALESCE(SUM(current_points), 0) as total_points_liability
     FROM customers`
  );

  // 3. Customer & Tier Counts
  const customerCount = await getAsync(db, 'SELECT COUNT(*) as count FROM customers');
  const tierDistribution = await allAsync(
    db,
    `SELECT tier, COUNT(*) as count 
     FROM customers 
     GROUP BY tier 
     ORDER BY count DESC`
  );

  // 4. Rewards Metrics
  const rewardsClaimedCount = await getAsync(db, 'SELECT COUNT(*) as count FROM redemptions');

  // 5. Security & Fraud Metrics
  const fraudCount = await getAsync(db, 'SELECT COUNT(*) as count FROM fraud_logs');
  const duplicateBlocks = await getAsync(
    db,
    `SELECT COUNT(*) as count FROM fraud_logs WHERE reason = 'ALREADY_REDEEMED'`
  );

  // 6. Recent Daily Redemption Trends (Last 14 days)
  const dailyTrends = await allAsync(
    db,
    `SELECT 
      strftime('%Y-%m-%d', created_at) as date,
      COUNT(*) as claims,
      SUM(points_awarded) as points
     FROM claims
     WHERE created_at >= datetime('now', '-14 days')
     GROUP BY strftime('%Y-%m-%d', created_at)
     ORDER BY date ASC`
  );

  // 7. Top Products by Claim Volume
  const topProducts = await allAsync(
    db,
    `SELECT 
      b.product_name,
      b.sku,
      COUNT(c.id) as claim_count,
      SUM(c.points_awarded) as total_points
     FROM claims c
     JOIN batches b ON c.batch_id = b.id
     GROUP BY b.id
     ORDER BY claim_count DESC
     LIMIT 5`
  );

  // 8. Most Popular Redeemed Rewards
  const popularRewards = await allAsync(
    db,
    `SELECT 
      r.title,
      r.category,
      COUNT(rd.id) as redemption_count,
      SUM(rd.points_spent) as total_spent
     FROM redemptions rd
     JOIN rewards r ON rd.reward_id = r.id
     GROUP BY r.id
     ORDER BY redemption_count DESC
     LIMIT 5`
  );

  // 9. Recent Live Activity Feed (last 10 claims and redemptions)
  const recentClaims = await allAsync(
    db,
    `SELECT 
      c.id,
      c.created_at,
      c.points_awarded,
      cust.name as customer_name,
      cust.phone as customer_phone,
      cust.tier as customer_tier,
      b.product_name,
      cd.serial_number
     FROM claims c
     JOIN customers cust ON c.customer_id = cust.id
     JOIN batches b ON c.batch_id = b.id
     JOIN codes cd ON c.code_id = cd.id
     ORDER BY c.created_at DESC
     LIMIT 10`
  );

  return {
    kpis: {
      totalBatches: batchCounts.count,
      totalBoxes,
      redeemedBoxes,
      activeBoxes: codeStats.active_boxes || 0,
      revokedBoxes: codeStats.revoked_boxes || 0,
      claimRatePct: parseFloat(claimRatePct),
      totalPointsAwarded: pointsStats.total_points_awarded,
      totalPointsSpent: pointsSpentStats.total_points_spent,
      pointsLiabilityOutstanding: pointsOutstandingStats.total_points_liability,
      totalCustomers: customerCount.count,
      totalRewardsClaimed: rewardsClaimedCount.count,
      fraudIncidentsBlocked: fraudCount.count,
      duplicateCodesBlocked: duplicateBlocks.count
    },
    tierDistribution,
    dailyTrends,
    topProducts,
    popularRewards,
    recentClaims
  };
}

/**
 * Retrieves all customers with their loyalty stats.
 */
async function getAllCustomers(search = '') {
  const db = getDatabase();
  let sql = `
    SELECT 
      c.*,
      COUNT(DISTINCT cl.id) as total_boxes_claimed,
      COUNT(DISTINCT rd.id) as total_rewards_redeemed
    FROM customers c
    LEFT JOIN claims cl ON c.id = cl.customer_id
    LEFT JOIN redemptions rd ON c.id = rd.customer_id
  `;
  const params = [];

  if (search) {
    sql += ` WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ? `;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  sql += ` GROUP BY c.id ORDER BY c.lifetime_points DESC`;

  return allAsync(db, sql, params);
}

/**
 * Retrieves audit trail logs for the factory owner.
 */
async function getAuditLogs(limit = 50) {
  const db = getDatabase();
  return allAsync(db, 'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?', [limit]);
}

/**
 * Exports data to CSV string format.
 */
async function exportCsv(type = 'claims') {
  const db = getDatabase();
  let headers = [];
  let rows = [];

  if (type === 'claims') {
    headers = ['Claim ID', 'Claimed At', 'Product Name', 'SKU', 'Box Serial', 'Customer Name', 'Phone', 'Points Awarded', 'Tier Multiplier', 'IP Address'];
    const data = await allAsync(
      db,
      `SELECT c.id, c.created_at, b.product_name, b.sku, cd.serial_number, cust.name, cust.phone, c.points_awarded, c.tier_multiplier, c.ip_address
       FROM claims c
       JOIN batches b ON c.batch_id = b.id
       JOIN codes cd ON c.code_id = cd.id
       JOIN customers cust ON c.customer_id = cust.id
       ORDER BY c.created_at DESC`
    );
    rows = data.map((r) => [
      r.id,
      r.created_at,
      `"${r.product_name}"`,
      r.sku,
      r.serial_number,
      `"${r.name}"`,
      r.phone,
      r.points_awarded,
      r.tier_multiplier,
      r.ip_address
    ]);
  } else if (type === 'customers') {
    headers = ['Customer ID', 'Name', 'Phone', 'Email', 'Tier', 'Current Points', 'Lifetime Points', 'Status', 'Created At'];
    const data = await allAsync(db, 'SELECT * FROM customers ORDER BY lifetime_points DESC');
    rows = data.map((c) => [
      c.id,
      `"${c.name}"`,
      c.phone,
      c.email || '',
      c.tier,
      c.current_points,
      c.lifetime_points,
      c.is_blocked ? 'BLOCKED' : 'ACTIVE',
      c.created_at
    ]);
  } else if (type === 'batches') {
    headers = ['Batch Code', 'Product Name', 'SKU', 'Box Count', 'Points Per Box', 'Status', 'Mfg Date', 'Expiry Date', 'Created At'];
    const data = await allAsync(db, 'SELECT * FROM batches ORDER BY created_at DESC');
    rows = data.map((b) => [
      b.batch_code,
      `"${b.product_name}"`,
      b.sku,
      b.box_count,
      b.points_per_box,
      b.status,
      b.mfg_date,
      b.expiry_date || 'N/A',
      b.created_at
    ]);
  }

  const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
  return csvContent;
}

module.exports = {
  getDashboardSummary,
  getAllCustomers,
  getAuditLogs,
  exportCsv
};
