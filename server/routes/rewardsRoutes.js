const express = require('express');
const router = express.Router();
const {
  getRewardsCatalog,
  redeemReward,
  getCustomerRedemptions,
  createReward,
  toggleRewardActive
} = require('../services/rewardService');
const { requireAdminAuth } = require('../middleware/auth');

/**
 * GET /api/rewards
 * Returns the active rewards catalog with eligibility status.
 */
router.get('/', async (req, res) => {
  try {
    const customerId = req.query.customerId || null;
    const catalog = await getRewardsCatalog(customerId);
    return res.json({ success: true, count: catalog.length, data: catalog });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/rewards/redeem
 * Customer redeems accumulated points for a digital voucher / physical perk.
 */
router.post('/redeem', async (req, res) => {
  const { customerId, rewardId } = req.body;

  try {
    const result = await redeemReward(customerId, rewardId);

    const io = req.app.get('io');
    if (io) {
      io.emit('reward:redeemed', {
        rewardTitle: result.rewardTitle,
        pointsSpent: result.pointsSpent,
        voucherCode: result.voucherCode,
        createdAt: result.createdAt
      });
    }

    return res.json({
      success: true,
      message: `Reward claimed successfully! Use voucher code: ${result.voucherCode}`,
      data: result
    });
  } catch (err) {
    const status = err.statusCode || 400;
    return res.status(status).json({
      success: false,
      code: err.code || 'REDEEM_ERROR',
      error: err.message
    });
  }
});

/**
 * GET /api/rewards/my-vouchers/:customerId
 * Customer views their claimed reward vouchers.
 */
router.get('/my-vouchers/:customerId', async (req, res) => {
  try {
    const vouchers = await getCustomerRedemptions(req.params.customerId);
    return res.json({ success: true, count: vouchers.length, data: vouchers });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/rewards
 * Factory owner adds a new reward to the loyalty catalog.
 */
router.post('/', requireAdminAuth, async (req, res) => {
  const { title, description, category, pointsCost, minTier, inventoryCount, voucherPrefix } = req.body;

  try {
    const reward = await createReward({
      title,
      description,
      category,
      pointsCost,
      minTier,
      inventoryCount,
      voucherPrefix
    });
    return res.status(201).json({ success: true, data: reward });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * PATCH /api/rewards/:id/toggle
 * Factory owner toggles reward active status.
 */
router.patch('/:id/toggle', requireAdminAuth, async (req, res) => {
  const { isActive } = req.body;
  try {
    const result = await toggleRewardActive(req.params.id, isActive);
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
