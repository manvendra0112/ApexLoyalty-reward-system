const express = require('express');
const router = express.Router();
const { getDatabase, getAsync } = require('../db/database');
const { getAllTiers, calculateTier } = require('../services/loyaltyTierService');
const { getAllCustomers } = require('../services/analyticsService');
const { setCustomerBlockedState } = require('../services/antiFraudService');
const { requireAdminAuth } = require('../middleware/auth');

/**
 * GET /api/customer/lookup
 * Finds a customer profile by phone number for portal sign-in.
 */
router.get('/lookup', async (req, res) => {
  const rawPhone = req.query.phone || '';
  const cleanPhone = rawPhone.replace(/[\s\-()]/g, '').trim();
  if (!cleanPhone) {
    return res.status(400).json({ success: false, error: 'Phone number is required.' });
  }

  try {
    const db = getDatabase();
    // Allow lookup by either formatted (+91...) or standard 10-digit number
    let altPhone = cleanPhone;
    if (cleanPhone.startsWith('+91') && cleanPhone.length === 13) {
      altPhone = cleanPhone.slice(3);
    } else if (/^[6-9]\d{9}$/.test(cleanPhone)) {
      altPhone = `+91${cleanPhone}`;
    }

    const customer = await getAsync(
      db,
      'SELECT * FROM customers WHERE phone = ? OR phone = ? LIMIT 1',
      [cleanPhone, altPhone]
    );
    if (!customer) {
      return res.status(404).json({ success: false, error: 'Customer not found.' });
    }

    const tierInfo = calculateTier(customer.lifetime_points);

    return res.json({
      success: true,
      data: {
        ...customer,
        tierName: tierInfo.name,
        tierMultiplier: tierInfo.multiplier,
        tierPerks: tierInfo.perks,
        nextTier: tierInfo.nextTier,
        pointsToNextTier: tierInfo.pointsToNextTier,
        progressPercent: tierInfo.progressPercent
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/customer/tiers
 * Returns all loyalty tier configurations.
 */
router.get('/tiers', (req, res) => {
  return res.json({ success: true, data: getAllTiers() });
});

/**
 * GET /api/customers
 * Factory owner view of customer roster.
 */
router.get('/', requireAdminAuth, async (req, res) => {
  try {
    const search = req.query.search || '';
    const customers = await getAllCustomers(search);
    return res.json({ success: true, count: customers.length, data: customers });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/customers/:id/block
 * Factory owner suspends or restores a customer loyalty account.
 */
router.post('/:id/block', requireAdminAuth, async (req, res) => {
  const { isBlocked, reason } = req.body;
  try {
    const result = await setCustomerBlockedState(req.params.id, isBlocked, reason, 'FACTORY_OWNER');
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
