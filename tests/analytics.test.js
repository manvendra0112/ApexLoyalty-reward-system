const path = require('path');
const fs = require('fs');
const { getDatabase, closeDatabase } = require('../server/db/database');
const { seedDatabase } = require('../server/db/seeder');
const {
  getDashboardSummary,
  getAllCustomers,
  getAuditLogs,
  exportCsv
} = require('../server/services/analyticsService');

const TEST_DB = path.join(__dirname, '../data/test-analytics.db');

describe('Analytics & Factory Operations Service', () => {
  beforeAll(async () => {
    process.env.DB_PATH = TEST_DB;
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    await seedDatabase(TEST_DB);
  });

  afterAll(async () => {
    await closeDatabase();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  test('getDashboardSummary returns aggregated KPIs and product rankings', async () => {
    const summary = await getDashboardSummary();
    expect(summary).toBeDefined();

    // Verify KPIs
    expect(summary.kpis).toBeDefined();
    expect(summary.kpis.totalBatches).toBeGreaterThanOrEqual(4);
    expect(summary.kpis.totalBoxes).toBeGreaterThanOrEqual(15);
    expect(summary.kpis.redeemedBoxes).toBeGreaterThanOrEqual(1);
    expect(summary.kpis.claimRatePct).toBeGreaterThan(0);
    expect(summary.kpis.totalCustomers).toBeGreaterThanOrEqual(5);

    // Verify Tiers distribution
    expect(Array.isArray(summary.tierDistribution)).toBe(true);
    expect(summary.tierDistribution.length).toBeGreaterThanOrEqual(3);

    // Verify Top Products
    expect(Array.isArray(summary.topProducts)).toBe(true);

    // Verify Popular Rewards
    expect(Array.isArray(summary.popularRewards)).toBe(true);
  });

  test('getAllCustomers returns roster and filters by search query', async () => {
    const all = await getAllCustomers();
    expect(all.length).toBeGreaterThanOrEqual(5);

    // Filter by name
    const rohan = await getAllCustomers('Rohan');
    expect(rohan.length).toBe(1);
    expect(rohan[0].name).toBe('Rohan Mehta');
    expect(rohan[0].tier).toBe('GOLD');

    // Filter by phone
    const priya = await getAllCustomers('9876543211');
    expect(priya.length).toBe(1);
    expect(priya[0].name).toBe('Priya Sharma');
  });

  test('getAuditLogs retrieves chronological administrative actions', async () => {
    const logs = await getAuditLogs(20);
    expect(logs.length).toBeGreaterThanOrEqual(2);

    const first = logs[0];
    expect(first).toHaveProperty('action');
    expect(first).toHaveProperty('actor');
    expect(first).toHaveProperty('details');
  });

  test('exportCsv generates compliant CSV reports for claims, customers, and batches', async () => {
    // Claims CSV
    const claimsCsv = await exportCsv('claims');
    expect(claimsCsv).toContain('Claim ID,Claimed At,Product Name,SKU,Box Serial,Customer Name,Phone');
    expect(claimsCsv).toContain('Rohan Mehta');

    // Customers CSV
    const customersCsv = await exportCsv('customers');
    expect(customersCsv).toContain('Customer ID,Name,Phone,Email,Tier,Current Points');
    expect(customersCsv).toContain('Sneha Joshi');

    // Batches CSV
    const batchesCsv = await exportCsv('batches');
    expect(batchesCsv).toContain('Batch Code,Product Name,SKU,Box Count,Points Per Box,Status');
    expect(batchesCsv).toContain('Apex Pro Cordless Drill Kit');
  });
});
