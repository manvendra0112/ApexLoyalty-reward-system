const path = require('path');
const fs = require('fs');
const { getDatabase, initSchema, closeDatabase } = require('../server/db/database');
const { seedDatabase } = require('../server/db/seeder');
const {
  createBatch,
  updateBatchStatus,
  getBatchesWithStats,
  getBatchById,
  generateBatchPrintLabels
} = require('../server/services/batchService');

const TEST_DB = path.join(__dirname, '../data/test-batch.db');

describe('Factory Batch Management Service', () => {
  beforeAll(async () => {
    process.env.DB_PATH = TEST_DB;
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    await seedDatabase(TEST_DB);
  });

  afterAll(async () => {
    await closeDatabase();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  });

  test('createBatch should create a manufacturing run and generate unique box codes', async () => {
    const batch = await createBatch({
      productName: 'Apex Pro 18V Hammer Drill',
      sku: 'SKU-APX-HD18',
      boxCount: 15,
      pointsPerBox: 120,
      notes: 'Test production line run'
    });

    expect(batch).toBeDefined();
    expect(batch.batchId).toMatch(/^batch-/);
    expect(batch.batchCode).toContain('SKUAPX');
    expect(batch.boxCount).toBe(15);
    expect(batch.pointsPerBox).toBe(120);
    expect(batch.status).toBe('ACTIVE');
    expect(batch.codes.length).toBe(15);

    // Each box code must have format XXXX-XXXX-XXXX-XXXX
    batch.codes.forEach((c, idx) => {
      expect(c.boxIndex).toBe(idx + 1);
      expect(c.claimCode).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      expect(c.serialNumber).toMatch(/^BOX-SKUAPX-[A-F0-9]{4}-\d{4}$/);
    });
  });

  test('getBatchesWithStats should return all batches with redemption metrics', async () => {
    const batches = await getBatchesWithStats();
    expect(batches.length).toBeGreaterThanOrEqual(4);

    const first = batches[0];
    expect(first).toHaveProperty('batch_code');
    expect(first).toHaveProperty('box_count');
    expect(first).toHaveProperty('redeemed_count');
    expect(first).toHaveProperty('redemption_rate_pct');
  });

  test('updateBatchStatus should change batch status and cascade to unredeemed codes on revocation', async () => {
    const batch = await createBatch({
      productName: 'Defective Pallet Test',
      sku: 'SKU-DEF-001',
      boxCount: 5,
      pointsPerBox: 50
    });

    // Pause batch
    const paused = await updateBatchStatus(batch.batchId, 'PAUSED', 'Temporary QC check');
    expect(paused.newStatus).toBe('PAUSED');

    // Revoke batch (pallet recall)
    const revoked = await updateBatchStatus(batch.batchId, 'REVOKED', 'Packaging transit defect');
    expect(revoked.newStatus).toBe('REVOKED');

    // Verify batch details and that codes reflect revoked state
    const detailed = await getBatchById(batch.batchId);
    expect(detailed.status).toBe('REVOKED');
    detailed.codes.forEach((c) => {
      expect(c.status).toBe('REVOKED');
    });
  });

  test('generateBatchPrintLabels should generate printable QR codes with valid claim URLs', async () => {
    const batches = await getBatchesWithStats();
    const target = batches[0];

    const labelsRes = await generateBatchPrintLabels(target.id, [], 3);
    expect(labelsRes).toBeDefined();
    expect(labelsRes.labels.length).toBeGreaterThan(0);

    const label = labelsRes.labels[0];
    expect(label.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(label.claimUrl).toContain('http://localhost:4000/customer.html?code=');
    expect(label.serialNumber).toBeDefined();
  });
});
