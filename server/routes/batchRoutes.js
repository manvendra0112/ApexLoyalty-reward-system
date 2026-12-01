const express = require('express');
const router = express.Router();
const {
  createBatch,
  updateBatchStatus,
  getBatchesWithStats,
  getBatchById,
  generateBatchPrintLabels
} = require('../services/batchService');
const { requireAdminAuth } = require('../middleware/auth');

/**
 * GET /api/batches
 * Returns list of manufacturing batches with live redemption stats.
 */
router.get('/', async (req, res) => {
  try {
    const batches = await getBatchesWithStats();
    return res.json({ success: true, count: batches.length, data: batches });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/batches/:id
 * Returns single batch details and associated box codes.
 */
router.get('/:id', async (req, res) => {
  try {
    const batch = await getBatchById(req.params.id);
    if (!batch) {
      return res.status(404).json({ success: false, error: 'Batch not found.' });
    }
    return res.json({ success: true, data: batch });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/batches
 * Factory Owner creates a new manufacturing run of boxed products.
 */
router.post('/', requireAdminAuth, async (req, res) => {
  const { productName, sku, boxCount, pointsPerBox, mfgDate, expiryDate, notes } = req.body;

  try {
    const result = await createBatch({
      productName,
      sku,
      boxCount: parseInt(boxCount, 10),
      pointsPerBox: parseInt(pointsPerBox, 10),
      mfgDate,
      expiryDate,
      notes,
      actor: 'FACTORY_OWNER'
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('batch:created', {
        batchId: result.batchId,
        batchCode: result.batchCode,
        productName: result.productName,
        boxCount: result.boxCount
      });
    }

    return res.status(201).json({
      success: true,
      message: `Batch ${result.batchCode} successfully created with ${result.boxCount} physical box codes.`,
      data: result
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * PATCH /api/batches/:id/status
 * Updates batch state (ACTIVE, PAUSED, REVOKED, EXPIRED).
 */
router.patch('/:id/status', requireAdminAuth, async (req, res) => {
  const { status, reason } = req.body;

  try {
    const result = await updateBatchStatus(req.params.id, status, reason, 'FACTORY_OWNER');

    const io = req.app.get('io');
    if (io) {
      io.emit('batch:status_changed', result);
    }

    return res.json({
      success: true,
      message: `Batch status changed to ${status}.`,
      data: result
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/batches/:id/labels
 * Generates factory box packaging labels with high-res QR codes.
 */
router.get('/:id/labels', async (req, res) => {
  try {
    const result = await generateBatchPrintLabels(req.params.id);
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
