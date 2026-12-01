const crypto = require('crypto');
const QRCode = require('qrcode');
const { getDatabase, runAsync, getAsync, allAsync, transactionAsync } = require('../db/database');
const { generateClaimCode, hashClaimCode, formatCode, generateSerialNumber } = require('./cryptoService');
const config = require('../config/config');

/**
 * Creates a new manufacturing batch of physical boxed products
 * and generates cryptographically unique codes for each box.
 */
async function createBatch({
  productName,
  sku,
  boxCount,
  pointsPerBox = 100,
  mfgDate,
  expiryDate,
  notes = '',
  actor = 'FACTORY_OWNER'
}) {
  if (!productName || !sku || !boxCount || boxCount <= 0) {
    throw new Error('Invalid batch parameters: productName, sku, and positive boxCount are required.');
  }

  const count = parseInt(boxCount, 10);
  const points = parseInt(pointsPerBox, 10) || 100;
  const batchId = `batch-${crypto.randomUUID().slice(0, 8)}`;
  const cleanSku = sku.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
  const year = new Date().getFullYear();
  const batchCode = `BATCH-${year}-${cleanSku}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const nowMfg = mfgDate || new Date().toISOString().split('T')[0];

  const db = getDatabase();

  const generatedCodes = [];

  await transactionAsync(db, async (txDb) => {
    // 1. Insert Batch Record
    await runAsync(
      txDb,
      `INSERT INTO batches (id, batch_code, product_name, sku, box_count, points_per_box, status, mfg_date, expiry_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
      [batchId, batchCode, productName, sku, count, points, nowMfg, expiryDate || null, notes]
    );

    // 2. Generate unique codes for each physical box
    for (let i = 1; i <= count; i++) {
      const rawCode = generateClaimCode();
      const codeHash = hashClaimCode(rawCode);
      const serialNumber = generateSerialNumber(`BOX-${cleanSku}`, i);
      const codeId = `code-${crypto.randomUUID().slice(0, 8)}`;
      const prefix = rawCode.slice(0, 4);

      await runAsync(
        txDb,
        `INSERT INTO codes (id, batch_id, serial_number, code_hash, code_prefix, points, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [codeId, batchId, serialNumber, codeHash, prefix, points]
      );

      generatedCodes.push({
        boxIndex: i,
        serialNumber,
        claimCode: formatCode(rawCode),
        points
      });
    }

    // 3. Log Audit Trail
    await runAsync(
      txDb,
      `INSERT INTO audit_logs (id, action, actor, details)
       VALUES (?, ?, ?, ?)`,
      [
        `audit-${crypto.randomUUID().slice(0, 8)}`,
        'BATCH_CREATED',
        actor,
        `Generated batch ${batchCode} with ${count} boxes (${points} pts/box) for ${productName}.`
      ]
    );
  });

  return {
    batchId,
    batchCode,
    productName,
    sku,
    boxCount: count,
    pointsPerBox: points,
    status: 'ACTIVE',
    codes: generatedCodes
  };
}

/**
 * Updates batch status (ACTIVE, PAUSED, REVOKED, EXPIRED).
 * When revoked or paused, all codes in this batch are protected from claim.
 */
async function updateBatchStatus(batchId, newStatus, reason = '', actor = 'FACTORY_OWNER') {
  const allowed = ['ACTIVE', 'PAUSED', 'REVOKED', 'EXPIRED'];
  if (!allowed.includes(newStatus)) {
    throw new Error(`Invalid status: ${newStatus}. Allowed: ${allowed.join(', ')}`);
  }

  const db = getDatabase();
  const batch = await getAsync(db, 'SELECT * FROM batches WHERE id = ?', [batchId]);
  if (!batch) {
    throw new Error(`Batch not found with ID: ${batchId}`);
  }

  await transactionAsync(db, async (txDb) => {
    await runAsync(
      txDb,
      `UPDATE batches SET status = ?, updated_at = datetime('now') WHERE id = ?`,
      [newStatus, batchId]
    );

    // If batch is revoked, update active codes in this batch to REVOKED as well
    if (newStatus === 'REVOKED') {
      await runAsync(
        txDb,
        `UPDATE codes SET status = 'REVOKED' WHERE batch_id = ? AND status = 'ACTIVE'`,
        [batchId]
      );
    } else if (newStatus === 'ACTIVE' && batch.status === 'REVOKED') {
      // Re-activating a revoked batch restores unredeemed codes
      await runAsync(
        txDb,
        `UPDATE codes SET status = 'ACTIVE' WHERE batch_id = ? AND status = 'REVOKED' AND redeemed_at IS NULL`,
        [batchId]
      );
    }

    await runAsync(
      txDb,
      `INSERT INTO audit_logs (id, action, actor, details)
       VALUES (?, ?, ?, ?)`,
      [
        `audit-${crypto.randomUUID().slice(0, 8)}`,
        `BATCH_STATUS_${newStatus}`,
        actor,
        `Batch ${batch.batch_code} changed from ${batch.status} to ${newStatus}. Reason: ${reason || 'N/A'}`
      ]
    );
  });

  return { batchId, previousStatus: batch.status, newStatus };
}

/**
 * Retrieves all batches with aggregated redemption statistics.
 */
async function getBatchesWithStats() {
  const db = getDatabase();
  const sql = `
    SELECT 
      b.*,
      COUNT(c.id) as total_codes,
      SUM(CASE WHEN c.status = 'REDEEMED' THEN 1 ELSE 0 END) as redeemed_count,
      SUM(CASE WHEN c.status = 'ACTIVE' THEN 1 ELSE 0 END) as active_count,
      SUM(CASE WHEN c.status = 'REVOKED' THEN 1 ELSE 0 END) as revoked_count,
      ROUND((CAST(SUM(CASE WHEN c.status = 'REDEEMED' THEN 1 ELSE 0 END) AS REAL) / MAX(COUNT(c.id), 1)) * 100, 1) as redemption_rate_pct
    FROM batches b
    LEFT JOIN codes c ON b.id = c.batch_id
    GROUP BY b.id
    ORDER BY b.created_at DESC;
  `;
  return allAsync(db, sql);
}

/**
 * Gets a specific batch with its code details.
 */
async function getBatchById(batchId) {
  const db = getDatabase();
  const batch = await getAsync(db, 'SELECT * FROM batches WHERE id = ?', [batchId]);
  if (!batch) return null;

  const codes = await allAsync(
    db,
    `SELECT id, serial_number, code_prefix, points, status, redeemed_at 
     FROM codes WHERE batch_id = ? ORDER BY serial_number ASC`,
    [batchId]
  );

  return { ...batch, codes };
}

/**
 * Generates printable packaging labels with QR codes for factory box printing.
 */
async function generateBatchPrintLabels(batchId, sampleCodes = [], maxLabels = 6) {
  const batch = await getBatchById(batchId);
  if (!batch) throw new Error('Batch not found');

  let demoMap = new Map();
  try {
    const demoPath = path.join(__dirname, '../../DEMO_CODES.json');
    if (fs.existsSync(demoPath)) {
      const demoList = JSON.parse(fs.readFileSync(demoPath, 'utf8'));
      demoList.forEach((d) => demoMap.set(d.serialNumber, d.claimCode));
    }
  } catch (e) {}

  const source = sampleCodes.length > 0 ? sampleCodes : batch.codes;
  const codesToPrint = source.slice(0, maxLabels);

  const labels = await Promise.all(
    codesToPrint.map(async (item) => {
      const serial = item.serial_number || item.serialNumber || '';
      const resolvedCode = item.claimCode || demoMap.get(serial) || '';
      const claimUrl = `${config.appBaseUrl}/customer.html?code=${encodeURIComponent(resolvedCode)}&serial=${encodeURIComponent(serial)}`;
      const qrDataUrl = await QRCode.toDataURL(claimUrl, {
        errorCorrectionLevel: 'L',
        margin: 1,
        width: 140
      });

      return {
        batchCode: batch.batch_code,
        productName: batch.product_name,
        serialNumber: serial,
        claimCode: resolvedCode || `${item.code_prefix || 'BOX'}-****-****-****`,
        points: item.points,
        qrDataUrl,
        claimUrl
      };
    })
  );

  return {
    batch,
    labels
  };
}

module.exports = {
  createBatch,
  updateBatchStatus,
  getBatchesWithStats,
  getBatchById,
  generateBatchPrintLabels
};
