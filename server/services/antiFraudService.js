const crypto = require('crypto');
const { getDatabase, runAsync, getAsync, allAsync } = require('../db/database');
const { hashIp } = require('./cryptoService');
const config = require('../config/config');

// In-memory sliding window cache for fast rate limiting
const ipAttemptWindow = new Map();

/**
 * Checks if an IP is permanently or temporarily blacklisted.
 */
async function isIpBlocked(ip) {
  const db = getDatabase();
  const blocked = await getAsync(db, 'SELECT * FROM blocked_ips WHERE ip_address = ?', [ip]);
  return !!blocked;
}

/**
 * Checks if a customer account is suspended.
 */
async function isCustomerBlocked(customerId) {
  if (!customerId) return false;
  const db = getDatabase();
  const cust = await getAsync(db, 'SELECT is_blocked, blocked_reason FROM customers WHERE id = ?', [customerId]);
  return cust && cust.is_blocked === 1;
}

/**
 * Enforces rate limiting on claim attempts per IP address.
 * Returns { allowed: boolean, remainingAttempts: number, retryAfterSeconds: number }
 */
function checkIpRateLimit(ip) {
  const now = Date.now();
  const windowMs = config.rateLimit.windowMs;
  const maxAttempts = config.rateLimit.maxFailedAttempts;

  let record = ipAttemptWindow.get(ip);
  if (!record || now - record.startTime > windowMs) {
    record = { startTime: now, failedAttempts: 0 };
    ipAttemptWindow.set(ip, record);
  }

  if (record.failedAttempts >= maxAttempts) {
    const retryAfter = Math.ceil((record.startTime + windowMs - now) / 1000);
    return {
      allowed: false,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(retryAfter, 1)
    };
  }

  return {
    allowed: true,
    remainingAttempts: maxAttempts - record.failedAttempts,
    retryAfterSeconds: 0
  };
}

/**
 * Increments failed attempt count and triggers auto-ban if threshold exceeded.
 */
async function recordFailedAttempt(ip, reason, details = {}) {
  const now = Date.now();
  let record = ipAttemptWindow.get(ip);
  if (!record || now - record.startTime > config.rateLimit.windowMs) {
    record = { startTime: now, failedAttempts: 0 };
    ipAttemptWindow.set(ip, record);
  }

  record.failedAttempts += 1;

  // Log to database
  await logFraudEvent({
    ip,
    customerId: details.customerId || null,
    attemptedCode: details.attemptedCode || null,
    reason,
    severity: record.failedAttempts >= config.rateLimit.maxFailedAttempts ? 'CRITICAL' : 'WARNING',
    userAgent: details.userAgent || null
  });

  // Auto-blacklist IP if threshold breached
  if (record.failedAttempts >= config.rateLimit.maxFailedAttempts) {
    await blockIp(
      ip,
      `Exceeded max failed attempts (${record.failedAttempts}/${config.rateLimit.maxFailedAttempts}) within ${config.rateLimit.windowMs / 60000} minutes`,
      'AUTOMATED_SYSTEM_RULE'
    );
  }
}

/**
 * Resets failed attempts upon successful authorized claim.
 */
function resetIpAttempts(ip) {
  ipAttemptWindow.delete(ip);
}

/**
 * Checks customer daily claim velocity (e.g. max 5 boxes per 24 hours).
 */
async function checkCustomerDailyLimit(customerId) {
  const db = getDatabase();
  const limit = config.rateLimit.dailyClaimLimitPerCustomer;

  const result = await getAsync(
    db,
    `SELECT COUNT(*) as count FROM claims 
     WHERE customer_id = ? AND created_at >= datetime('now', '-24 hours')`,
    [customerId]
  );

  const claimCount = result ? result.count : 0;
  return {
    allowed: claimCount < limit,
    currentCount: claimCount,
    limit
  };
}

/**
 * Logs a security event into the immutable fraud_logs table.
 */
async function logFraudEvent({ ip, customerId, attemptedCode, reason, severity = 'WARNING', userAgent }) {
  const db = getDatabase();
  const id = `fraud-${crypto.randomUUID().slice(0, 8)}`;
  const ipHashed = hashIp(ip);

  try {
    await runAsync(
      db,
      `INSERT INTO fraud_logs (id, ip_address, customer_id, attempted_code, reason, severity, ip_hash, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ip, customerId || null, attemptedCode ? attemptedCode.slice(0, 20) : null, reason, severity, ipHashed, userAgent || null]
    );
  } catch (err) {
    console.error('[AntiFraud] Failed to record fraud log:', err.message);
  }

  return id;
}

/**
 * Blocks an IP address.
 */
async function blockIp(ip, reason, blockedBy = 'FACTORY_OWNER') {
  const db = getDatabase();
  const id = `blk-${crypto.randomUUID().slice(0, 8)}`;

  await runAsync(
    db,
    `INSERT OR REPLACE INTO blocked_ips (id, ip_address, reason, blocked_by, created_at)
     VALUES (?, ?, ?, ?, datetime('now'))`,
    [id, ip, reason, blockedBy]
  );

  // Also record audit log
  await runAsync(
    db,
    `INSERT INTO audit_logs (id, action, actor, details, ip_address)
     VALUES (?, 'IP_BLOCKED', ?, ?, ?)`,
    [`audit-${crypto.randomUUID().slice(0, 8)}`, blockedBy, `Blocked IP: ${ip}. Reason: ${reason}`, ip]
  );

  return { ip, blocked: true, reason };
}

/**
 * Unblocks an IP address.
 */
async function unblockIp(ip, unblockedBy = 'FACTORY_OWNER') {
  const db = getDatabase();
  await runAsync(db, 'DELETE FROM blocked_ips WHERE ip_address = ?', [ip]);
  ipAttemptWindow.delete(ip);

  await runAsync(
    db,
    `INSERT INTO audit_logs (id, action, actor, details, ip_address)
     VALUES (?, 'IP_UNBLOCKED', ?, ?, ?)`,
    [`audit-${crypto.randomUUID().slice(0, 8)}`, unblockedBy, `Unblocked IP: ${ip}`, ip]
  );

  return { ip, unblocked: true };
}

/**
 * Suspends or activates a customer account.
 */
async function setCustomerBlockedState(customerId, isBlocked, reason = '', actor = 'FACTORY_OWNER') {
  const db = getDatabase();
  await runAsync(
    db,
    `UPDATE customers SET is_blocked = ?, blocked_reason = ?, updated_at = datetime('now') WHERE id = ?`,
    [isBlocked ? 1 : 0, isBlocked ? reason : null, customerId]
  );

  await runAsync(
    db,
    `INSERT INTO audit_logs (id, action, actor, details)
     VALUES (?, ?, ?, ?)`,
    [
      `audit-${crypto.randomUUID().slice(0, 8)}`,
      isBlocked ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_RESTORED',
      actor,
      `Customer ${customerId} ${isBlocked ? 'suspended' : 'restored'}. Reason: ${reason || 'N/A'}`
    ]
  );

  return { customerId, isBlocked: !!isBlocked };
}

/**
 * Retrieves security dashboard statistics.
 */
async function getSecurityKPIs() {
  const db = getDatabase();

  const totalLogs = await getAsync(db, 'SELECT COUNT(*) as count FROM fraud_logs');
  const recentLogs24h = await getAsync(db, `SELECT COUNT(*) as count FROM fraud_logs WHERE created_at >= datetime('now', '-24 hours')`);
  const criticalCount = await getAsync(db, `SELECT COUNT(*) as count FROM fraud_logs WHERE severity = 'CRITICAL'`);
  const blockedIpsCount = await getAsync(db, 'SELECT COUNT(*) as count FROM blocked_ips');
  const blockedCustomersCount = await getAsync(db, 'SELECT COUNT(*) as count FROM customers WHERE is_blocked = 1');
  const duplicateAttemptsCount = await getAsync(db, `SELECT COUNT(*) as count FROM fraud_logs WHERE reason = 'ALREADY_REDEEMED'`);

  const recentEvents = await allAsync(
    db,
    `SELECT f.*, c.name as customer_name, c.phone as customer_phone 
     FROM fraud_logs f 
     LEFT JOIN customers c ON f.customer_id = c.id 
     ORDER BY f.created_at DESC LIMIT 20`
  );

  const blockedList = await allAsync(db, 'SELECT * FROM blocked_ips ORDER BY created_at DESC');

  return {
    kpis: {
      totalAlerts: totalLogs.count,
      alerts24h: recentLogs24h.count,
      criticalAlerts: criticalCount.count,
      blockedIps: blockedIpsCount.count,
      blockedCustomers: blockedCustomersCount.count,
      duplicateRejections: duplicateAttemptsCount.count
    },
    recentEvents,
    blockedList
  };
}

module.exports = {
  isIpBlocked,
  isCustomerBlocked,
  checkIpRateLimit,
  recordFailedAttempt,
  resetIpAttempts,
  checkCustomerDailyLimit,
  logFraudEvent,
  blockIp,
  unblockIp,
  setCustomerBlockedState,
  getSecurityKPIs
};
