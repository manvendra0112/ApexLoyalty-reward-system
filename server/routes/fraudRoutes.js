const express = require('express');
const router = express.Router();
const { getSecurityKPIs, blockIp, unblockIp } = require('../services/antiFraudService');
const { requireAdminAuth } = require('../middleware/auth');

/**
 * GET /api/fraud/kpis
 * Returns real-time anti-fraud alerts, KPIs, and blocked IPs.
 */
router.get('/kpis', requireAdminAuth, async (req, res) => {
  try {
    const data = await getSecurityKPIs();
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/fraud/block-ip
 * Factory owner manually blacklists an IP address.
 */
router.post('/block-ip', requireAdminAuth, async (req, res) => {
  const { ip, reason } = req.body;
  if (!ip) return res.status(400).json({ success: false, error: 'IP address required.' });

  try {
    const result = await blockIp(ip, reason || 'Manually blocked by factory owner', 'FACTORY_OWNER');
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/fraud/unblock-ip
 * Factory owner removes an IP from the blacklist.
 */
router.post('/unblock-ip', requireAdminAuth, async (req, res) => {
  const { ip } = req.body;
  if (!ip) return res.status(400).json({ success: false, error: 'IP address required.' });

  try {
    const result = await unblockIp(ip, 'FACTORY_OWNER');
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
