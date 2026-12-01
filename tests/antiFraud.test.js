const path = require('path');
const fs = require('fs');
const { getDatabase, closeDatabase } = require('../server/db/database');
const { seedDatabase } = require('../server/db/seeder');
const {
  isIpBlocked,
  isCustomerBlocked,
  checkIpRateLimit,
  recordFailedAttempt,
  resetIpAttempts,
  blockIp,
  unblockIp,
  setCustomerBlockedState,
  getSecurityKPIs
} = require('../server/services/antiFraudService');

const TEST_DB = path.join(__dirname, '../data/test-fraud.db');

describe('Anti-Fraud Defense & Security Service', () => {
  beforeAll(async () => {
    process.env.DB_PATH = TEST_DB;
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    await seedDatabase(TEST_DB);
  });

  afterAll(async () => {
    await closeDatabase();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  test('isIpBlocked correctly identifies pre-seeded blacklisted IP', async () => {
    const isBlocked = await isIpBlocked('198.51.100.254');
    expect(isBlocked).toBe(true);

    const isClean = await isIpBlocked('127.0.0.1');
    expect(isClean).toBe(false);
  });

  test('isCustomerBlocked identifies suspended accounts', async () => {
    const blockedCust = await isCustomerBlocked('cust-fraud-005');
    expect(blockedCust).toBe(true);

    const activeCust = await isCustomerBlocked('cust-rohan-001');
    expect(activeCust).toBe(false);
  });

  test('blockIp and unblockIp manage firewall blacklist dynamically', async () => {
    const targetIp = '203.0.113.99';

    // Block IP
    await blockIp(targetIp, 'Manual security quarantine test', 'FACTORY_OWNER');
    expect(await isIpBlocked(targetIp)).toBe(true);

    // Unblock IP
    await unblockIp(targetIp, 'FACTORY_OWNER');
    expect(await isIpBlocked(targetIp)).toBe(false);
  });

  test('setCustomerBlockedState toggles customer account suspension', async () => {
    const targetCust = 'cust-amit-003';

    // Suspend
    await setCustomerBlockedState(targetCust, true, 'Velocity anomaly detected');
    expect(await isCustomerBlocked(targetCust)).toBe(true);

    // Restore
    await setCustomerBlockedState(targetCust, false);
    expect(await isCustomerBlocked(targetCust)).toBe(false);
  });

  test('rate limiter tracks failed attempts and triggers cooldown', async () => {
    const bruteForceIp = '10.99.88.77';
    resetIpAttempts(bruteForceIp);

    // Initial check should be allowed
    const initial = checkIpRateLimit(bruteForceIp);
    expect(initial.allowed).toBe(true);

    // Simulate 10 failed attempts
    for (let i = 0; i < 10; i++) {
      await recordFailedAttempt(bruteForceIp, 'INVALID_CODE_BRUTE_FORCE', {
        attemptedCode: `BAD-CODE-000${i}`
      });
    }

    // After 10 failures, rate limiter must block with cooldown
    const rateLimited = checkIpRateLimit(bruteForceIp);
    expect(rateLimited.allowed).toBe(false);
    expect(rateLimited.retryAfterSeconds).toBeGreaterThan(0);

    // Also verify automated system rule blacklisted the IP
    const isAutoBlacklisted = await isIpBlocked(bruteForceIp);
    expect(isAutoBlacklisted).toBe(true);
  });

  test('getSecurityKPIs returns aggregated metrics and recent incident logs', async () => {
    const summary = await getSecurityKPIs();
    expect(summary).toHaveProperty('kpis');
    expect(summary.kpis.totalAlerts).toBeGreaterThanOrEqual(1);
    expect(summary.kpis.blockedIps).toBeGreaterThanOrEqual(1);
    expect(summary.recentEvents.length).toBeGreaterThanOrEqual(1);
  });
});
