const crypto = require('crypto');
const { getDatabase, runAsync, getAsync, allAsync, transactionAsync } = require('../db/database');
const { normalizeCode, hashClaimCode, formatCode } = require('./cryptoService');
const {
  isIpBlocked,
  checkIpRateLimit,
  recordFailedAttempt,
  resetIpAttempts,
  checkCustomerDailyLimit,
  isCustomerBlocked
} = require('./antiFraudService');
const { calculateTier, calculatePointsAwarded, checkTierUpgrade } = require('./loyaltyTierService');

/**
 * Claims a box code for a customer with atomic concurrency protection,
 * multi-tier anti-fraud validation, and loyalty gamification.
 */
async function claimBoxCode({
  rawCode,
  phone,
  name = 'Valued Customer',
  email = '',
  ipAddress = '127.0.0.1',
  userAgent = 'Unknown'
}) {
  const db = getDatabase();

  // 1. IP Blacklist & Firewall Check
  if (await isIpBlocked(ipAddress)) {
    const error = new Error('Access denied: Your IP address has been restricted by security policy.');
    error.statusCode = 403;
    error.code = 'IP_BLACKLISTED';
    throw error;
  }

  // 2. IP Rate Limit (Brute Force Protection)
  const rateLimitStatus = checkIpRateLimit(ipAddress);
  if (!rateLimitStatus.allowed) {
    const error = new Error(
      `Too many failed attempts. Temporary cooldown active. Please try again in ${rateLimitStatus.retryAfterSeconds} seconds.`
    );
    error.statusCode = 429;
    error.code = 'RATE_LIMIT_EXCEEDED';
    error.retryAfter = rateLimitStatus.retryAfterSeconds;
    throw error;
  }

  // 3. Normalize & Format Code
  const normalized = normalizeCode(rawCode);
  if (!normalized || normalized.length < 10) {
    await recordFailedAttempt(ipAddress, 'INVALID_CODE_SYNTAX', { attemptedCode: rawCode, userAgent });
    const error = new Error('Invalid code format. Please check the 16-character code printed inside your box.');
    error.statusCode = 400;
    error.code = 'INVALID_FORMAT';
    throw error;
  }

  const codeHash = hashClaimCode(normalized);

  // 4. Retrieve or Create Customer Account
  const cleanPhone = phone ? phone.replace(/[\s\-()]/g, '').trim() : '';
  if (!cleanPhone || cleanPhone.length < 7) {
    const error = new Error('Valid phone number is required to claim loyalty points.');
    error.statusCode = 400;
    error.code = 'INVALID_PHONE';
    throw error;
  }

  let altPhone = cleanPhone;
  if (cleanPhone.startsWith('+91') && cleanPhone.length === 13) {
    altPhone = cleanPhone.slice(3);
  } else if (/^[6-9]\d{9}$/.test(cleanPhone)) {
    altPhone = `+91${cleanPhone}`;
  }

  let customer = await getAsync(
    db,
    'SELECT * FROM customers WHERE phone = ? OR phone = ? LIMIT 1',
    [cleanPhone, altPhone]
  );
  if (!customer) {
    const newCustId = `cust-${crypto.randomUUID().slice(0, 8)}`;
    await runAsync(
      db,
      `INSERT INTO customers (id, phone, email, name, current_points, lifetime_points, tier, is_blocked)
       VALUES (?, ?, ?, ?, 0, 0, 'BRONZE', 0)`,
      [newCustId, cleanPhone, email || null, name || 'Valued Customer']
    );
    customer = await getAsync(db, 'SELECT * FROM customers WHERE id = ?', [newCustId]);
  }

  // Check if Customer is Suspended
  if (customer.is_blocked === 1) {
    await recordFailedAttempt(ipAddress, 'CUSTOMER_BLOCKED', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      `Your loyalty account has been suspended: ${customer.blocked_reason || 'Contact factory customer care.'}`
    );
    error.statusCode = 403;
    error.code = 'ACCOUNT_SUSPENDED';
    throw error;
  }

  // Check Customer Daily Claim Velocity
  const velocityCheck = await checkCustomerDailyLimit(customer.id);
  if (!velocityCheck.allowed) {
    await recordFailedAttempt(ipAddress, 'DAILY_LIMIT_EXCEEDED', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      `Daily box claim limit reached (${velocityCheck.currentCount}/${velocityCheck.limit} boxes). Please try again in 24 hours.`
    );
    error.statusCode = 429;
    error.code = 'DAILY_LIMIT_EXCEEDED';
    throw error;
  }

  // 5. Look up Box Code by Cryptographic Hash
  const code = await getAsync(db, 'SELECT * FROM codes WHERE code_hash = ?', [codeHash]);
  if (!code) {
    await recordFailedAttempt(ipAddress, 'INVALID_CODE_NOT_FOUND', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      'Invalid claim code. Code was not found or was misread. Please inspect the inner sticker inside your box.'
    );
    error.statusCode = 404;
    error.code = 'CODE_NOT_FOUND';
    throw error;
  }

  // 6. Check Code Status (Duplicate Reuse Prevention)
  if (code.status === 'REDEEMED') {
    await recordFailedAttempt(ipAddress, 'ALREADY_REDEEMED', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      `This box code has already been claimed on ${code.redeemed_at}. Each physical product code can only be used once.`
    );
    error.statusCode = 409;
    error.code = 'ALREADY_REDEEMED';
    error.redeemedAt = code.redeemed_at;
    throw error;
  }

  if (code.status === 'REVOKED' || code.status === 'QUARANTINED') {
    await recordFailedAttempt(ipAddress, 'CODE_REVOKED', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      'This box code has been deactivated or recalled by the factory. Please contact customer support.'
    );
    error.statusCode = 400;
    error.code = 'CODE_REVOKED';
    throw error;
  }

  // 7. Check Associated Batch Status and Expiry
  const batch = await getAsync(db, 'SELECT * FROM batches WHERE id = ?', [code.batch_id]);
  if (!batch || batch.status !== 'ACTIVE') {
    await recordFailedAttempt(ipAddress, 'BATCH_INACTIVE', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(
      `The production batch for this box is currently ${batch ? batch.status : 'inactive'}. Please try again later.`
    );
    error.statusCode = 400;
    error.code = 'BATCH_INACTIVE';
    throw error;
  }

  if (batch.expiry_date && new Date(batch.expiry_date) < new Date()) {
    await recordFailedAttempt(ipAddress, 'BATCH_EXPIRED', {
      customerId: customer.id,
      attemptedCode: normalized,
      userAgent
    });
    const error = new Error(`The promotional reward period for this batch expired on ${batch.expiry_date}.`);
    error.statusCode = 400;
    error.code = 'BATCH_EXPIRED';
    throw error;
  }

  // 8. Atomic Claim Execution (Transaction Isolation with Immediate Locking)
  let claimResult = null;

  await transactionAsync(db, async (txDb) => {
    // Re-verify code status atomically to eliminate race conditions
    const updateRes = await runAsync(
      txDb,
      `UPDATE codes 
       SET status = 'REDEEMED',
           redeemed_by_customer_id = ?,
           redeemed_at = datetime('now'),
           redeemed_ip = ?,
           redeemed_user_agent = ?
       WHERE id = ? AND status = 'ACTIVE'`,
      [customer.id, ipAddress, userAgent, code.id]
    );

    if (updateRes.changes === 0) {
      // Another concurrent thread successfully redeemed this exact code milliseconds earlier!
      const raceErr = new Error('Concurrent redemption conflict: Code was just redeemed by another session.');
      raceErr.statusCode = 409;
      raceErr.code = 'CONCURRENT_DOUBLE_SPEND';
      throw raceErr;
    }

    // Calculate Points with Tier Multiplier
    const pointsCalc = calculatePointsAwarded(code.points, customer.tier);
    const claimId = `claim-${crypto.randomUUID().slice(0, 8)}`;

    // Insert immutable claim record
    await runAsync(
      txDb,
      `INSERT INTO claims (id, customer_id, code_id, batch_id, base_points, tier_multiplier, points_awarded, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        claimId,
        customer.id,
        code.id,
        batch.id,
        pointsCalc.basePoints,
        pointsCalc.multiplier,
        pointsCalc.totalAwarded,
        ipAddress,
        userAgent
      ]
    );

    // Update customer points and calculate tier progression
    const newLifetime = customer.lifetime_points + pointsCalc.totalAwarded;
    const newCurrent = customer.current_points + pointsCalc.totalAwarded;
    const tierCheck = checkTierUpgrade(customer.lifetime_points, newLifetime);
    const targetTier = tierCheck.newTier;

    await runAsync(
      txDb,
      `UPDATE customers 
       SET current_points = ?,
           lifetime_points = ?,
           tier = ?,
           name = COALESCE(NULLIF(?, ''), name),
           email = COALESCE(NULLIF(?, ''), email),
           updated_at = datetime('now')
       WHERE id = ?`,
      [newCurrent, newLifetime, targetTier, name, email, customer.id]
    );

    // Reset failed rate limit counter on success
    resetIpAttempts(ipAddress);

    const updatedTierData = calculateTier(newLifetime);

    claimResult = {
      claimId,
      serialNumber: code.serial_number,
      productName: batch.product_name,
      sku: batch.sku,
      batchCode: batch.batch_code,
      basePoints: pointsCalc.basePoints,
      tierMultiplier: pointsCalc.multiplier,
      bonusPoints: pointsCalc.bonusPoints,
      pointsAwarded: pointsCalc.totalAwarded,
      redeemedAt: new Date().toISOString(),
      customer: {
        id: customer.id,
        name: customer.name || name,
        phone: customer.phone,
        currentPoints: newCurrent,
        lifetimePoints: newLifetime,
        tier: targetTier,
        tierName: updatedTierData.name,
        progressPercent: updatedTierData.progressPercent,
        pointsToNextTier: updatedTierData.pointsToNextTier,
        nextTier: updatedTierData.nextTier
      },
      tierUpgrade: tierCheck
    };
  });

  return claimResult;
}

/**
 * Retrieves past claimed boxes for a specific customer.
 */
async function getCustomerClaimHistory(customerId) {
  const db = getDatabase();
  const sql = `
    SELECT 
      c.id as claim_id,
      c.base_points,
      c.tier_multiplier,
      c.points_awarded,
      c.created_at as claimed_at,
      cd.serial_number,
      b.product_name,
      b.sku,
      b.batch_code
    FROM claims c
    JOIN codes cd ON c.code_id = cd.id
    JOIN batches b ON c.batch_id = b.id
    WHERE c.customer_id = ?
    ORDER BY c.created_at DESC;
  `;
  return allAsync(db, sql, [customerId]);
}

module.exports = {
  claimBoxCode,
  getCustomerClaimHistory
};
