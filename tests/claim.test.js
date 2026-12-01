const path = require('path');
const fs = require('fs');
const { getDatabase, closeDatabase, runAsync, getAsync } = require('../server/db/database');
const { seedDatabase } = require('../server/db/seeder');
const { claimBoxCode, getCustomerClaimHistory } = require('../server/services/claimService');

const TEST_DB = path.join(__dirname, '../data/test-claim.db');

describe('Customer Box Claim & Verification Engine', () => {
  beforeAll(async () => {
    process.env.DB_PATH = TEST_DB;
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    await seedDatabase(TEST_DB);
  });

  afterAll(async () => {
    await closeDatabase();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  test('should successfully claim an active box code and award loyalty points with tier multiplier', async () => {
    // Rohan Mehta is Gold Tier (1.25x multiplier). APEX-8822-9911-3344 is worth 150 base pts.
    // 150 * 1.25 = 188 pts awarded.
    const result = await claimBoxCode({
      rawCode: 'APEX-8822-9911-3344',
      phone: '+919876543210',
      name: 'Rohan Mehta',
      ipAddress: '192.168.1.50',
      userAgent: 'Jest-Test-Runner'
    });

    expect(result).toBeDefined();
    expect(result.serialNumber).toBe('BOX-APX-0001');
    expect(result.basePoints).toBe(150);
    expect(result.tierMultiplier).toBe(1.25);
    expect(result.bonusPoints).toBe(38);
    expect(result.pointsAwarded).toBe(188);
    expect(result.customer.tier).toBe('GOLD');
    expect(result.customer.currentPoints).toBe(1650 + 188);

    // Verify code is now marked REDEEMED in database
    const db = getDatabase();
    const codeInDb = await getAsync(db, 'SELECT * FROM codes WHERE serial_number = ?', ['BOX-APX-0001']);
    expect(codeInDb.status).toBe('REDEEMED');
    expect(codeInDb.redeemed_by_customer_id).toBe(result.customer.id);
  });

  test('should reject duplicate code redemption with 409 ALREADY_REDEEMED', async () => {
    // Attempting to claim the exact same code again
    await expect(
      claimBoxCode({
        rawCode: 'APEX-8822-9911-3344',
        phone: '+919876543210',
        ipAddress: '192.168.1.50'
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ALREADY_REDEEMED'
    });
  });

  test('should reject pre-seeded already used code USED-1122-3344-5566', async () => {
    await expect(
      claimBoxCode({
        rawCode: 'USED-1122-3344-5566',
        phone: '+919876543211',
        ipAddress: '192.168.1.51'
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ALREADY_REDEEMED'
    });
  });

  test('should reject invalid non-existent code with 404 CODE_NOT_FOUND', async () => {
    await expect(
      claimBoxCode({
        rawCode: 'FAKE-9999-0000-1111',
        phone: '+919876543210',
        ipAddress: '192.168.1.50'
      })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'CODE_NOT_FOUND'
    });
  });

  test('should reject code from a revoked manufacturing batch with 400', async () => {
    // REVK-9900-1122-3344 belongs to revoked batch BATCH-2026-QNT04
    await expect(
      claimBoxCode({
        rawCode: 'REVK-9900-1122-3344',
        phone: '+919876543210',
        ipAddress: '192.168.1.50'
      })
    ).rejects.toMatchObject({
      statusCode: 400
    });
  });

  test('should reject claim from a suspended/flagged customer account with 403', async () => {
    // cust-fraud-005 (+919876500000) is marked is_blocked = 1
    await expect(
      claimBoxCode({
        rawCode: 'GRND-5544-3322-1100',
        phone: '+919876500000',
        ipAddress: '192.168.1.50'
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED'
    });
  });

  test('should auto-create new customer on first box claim', async () => {
    const freshPhone = '+919999888877';
    const result = await claimBoxCode({
      rawCode: 'GRND-5544-3322-1100', // 100 points
      phone: freshPhone,
      name: 'Fresh Buyer',
      ipAddress: '192.168.1.52'
    });

    expect(result.customer.phone).toBe(freshPhone);
    expect(result.customer.name).toBe('Fresh Buyer');
    expect(result.customer.tier).toBe('BRONZE');
    expect(result.pointsAwarded).toBe(100);
    expect(result.customer.currentPoints).toBe(100);
  });

  test('should prevent double-spend concurrency race conditions', async () => {
    // Attempt concurrent simultaneous claims of BATT-9988-7766-5544
    const promises = [
      claimBoxCode({
        rawCode: 'BATT-9988-7766-5544',
        phone: '+919876543210',
        ipAddress: '192.168.1.53'
      }),
      claimBoxCode({
        rawCode: 'BATT-9988-7766-5544',
        phone: '+919876543211',
        ipAddress: '192.168.1.54'
      })
    ];

    const results = await Promise.allSettled(promises);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Exactly one must succeed, and one must fail
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });

  test('getCustomerClaimHistory returns accurate list of registered boxes', async () => {
    const history = await getCustomerClaimHistory('cust-rohan-001');
    expect(history.length).toBeGreaterThanOrEqual(1);

    const claim = history[0];
    expect(claim).toHaveProperty('claim_id');
    expect(claim).toHaveProperty('serial_number');
    expect(claim).toHaveProperty('product_name');
    expect(claim).toHaveProperty('points_awarded');
  });
});
