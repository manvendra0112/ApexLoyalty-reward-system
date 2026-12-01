const express = require('express');
const router = express.Router();
const { getDashboardSummary, getAuditLogs, exportCsv } = require('../services/analyticsService');
const { seedDatabase } = require('../db/seeder');
const { requireAdminAuth } = require('../middleware/auth');

/**
 * GET /api/analytics/dashboard
 * Aggregated executive KPI metrics for the Factory Owner Command Center.
 */
router.get('/dashboard', requireAdminAuth, async (req, res) => {
  try {
    const summary = await getDashboardSummary();
    return res.json({ success: true, data: summary });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/analytics/audit-logs
 * Chronological administrative activity history.
 */
router.get('/audit-logs', requireAdminAuth, async (req, res) => {
  try {
    const logs = await getAuditLogs(100);
    return res.json({ success: true, count: logs.length, data: logs });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/analytics/export/:type
 * Generates and downloads downloadable CSV reports.
 */
router.get('/export/:type', requireAdminAuth, async (req, res) => {
  const { type } = req.params;
  const allowed = ['claims', 'customers', 'batches'];
  if (!allowed.includes(type)) {
    return res.status(400).json({ success: false, error: `Invalid export type. Allowed: ${allowed.join(', ')}` });
  }

  try {
    const csvData = await exportCsv(type);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="factory-loyalty-${type}-${Date.now()}.csv"`);
    return res.send(csvData);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/analytics/reset-demo
 * Resets the factory database to a clean demo baseline.
 */
router.post('/reset-demo', requireAdminAuth, async (req, res) => {
  try {
    await seedDatabase();
    const io = req.app.get('io');
    if (io) {
      io.emit('demo:reset', { timestamp: new Date().toISOString() });
    }
    return res.json({ success: true, message: 'Database reset to fresh demo baseline!' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
