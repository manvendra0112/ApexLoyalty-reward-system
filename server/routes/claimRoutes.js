const express = require('express');
const router = express.Router();
const { claimBoxCode, getCustomerClaimHistory } = require('../services/claimService');

/**
 * POST /api/claim
 * Customer claims a physical box code.
 */
router.post('/', async (req, res) => {
  const { code, phone, name, email } = req.body;
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'Unknown Browser';

  try {
    const result = await claimBoxCode({
      rawCode: code,
      phone,
      name,
      email,
      ipAddress: Array.isArray(ipAddress) ? ipAddress[0] : ipAddress.split(',')[0].trim(),
      userAgent
    });

    // Broadcast real-time event to Factory Owner Dashboard via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.emit('claim:created', {
        claimId: result.claimId,
        productName: result.productName,
        serialNumber: result.serialNumber,
        pointsAwarded: result.pointsAwarded,
        customerName: result.customer.name,
        customerPhone: result.customer.phone,
        customerTier: result.customer.tier,
        redeemedAt: result.redeemedAt
      });

      if (result.tierUpgrade && result.tierUpgrade.isUpgraded) {
        io.emit('tier:upgraded', {
          customerName: result.customer.name,
          oldTier: result.tierUpgrade.oldTier,
          newTier: result.tierUpgrade.newTierName,
          multiplier: result.tierUpgrade.multiplier
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Congratulations! You earned ${result.pointsAwarded} loyalty points!`,
      data: result
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;

    // Broadcast security event if duplicate or malicious attempt
    const io = req.app.get('io');
    if (io && (statusCode === 409 || statusCode === 429 || statusCode === 403)) {
      io.emit('fraud:alert', {
        type: error.code || 'SUSPICIOUS_ATTEMPT',
        reason: error.message,
        ipAddress: Array.isArray(ipAddress) ? ipAddress[0] : ipAddress.split(',')[0].trim(),
        timestamp: new Date().toISOString()
      });
    }

    return res.status(statusCode).json({
      success: false,
      code: error.code || 'CLAIM_FAILED',
      error: error.message,
      retryAfter: error.retryAfter || null,
      redeemedAt: error.redeemedAt || null
    });
  }
});

/**
 * GET /api/claim/history/:customerId
 * Retrieves redemption history for a specific customer.
 */
router.get('/history/:customerId', async (req, res) => {
  try {
    const history = await getCustomerClaimHistory(req.params.customerId);
    return res.json({ success: true, count: history.length, data: history });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
