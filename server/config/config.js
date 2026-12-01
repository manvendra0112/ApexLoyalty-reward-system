require('dotenv').config();
const path = require('path');

module.exports = {
  port: parseInt(process.env.PORT, 10) || 4000,
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  dbPath: process.env.DB_PATH || path.join(__dirname, '../../data/loyalty.db'),
  hmacSecret: process.env.HMAC_SECRET || 'factory-loyalty-dev-secret-key-change-in-prod-2026',
  adminApiKey: process.env.ADMIN_API_KEY || 'factory-owner-dev-key-2026',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:4000',

  // Rate Limiting & Anti-Fraud Thresholds
  rateLimit: {
    windowMs: (parseInt(process.env.RATE_LIMIT_WINDOW_MINUTES, 10) || 15) * 60 * 1000,
    maxFailedAttempts: parseInt(process.env.MAX_REDEMPTION_ATTEMPTS_PER_IP_WINDOW, 10) || 10,
    dailyClaimLimitPerCustomer: parseInt(process.env.DAILY_CUSTOMER_CLAIM_LIMIT, 10) || 5,
    velocityAlertThresholdPerHour: parseInt(process.env.VELOCITY_ALERT_THRESHOLD_PER_HOUR, 10) || 20
  },

  // Customer Loyalty Tiers and Multipliers
  tiers: {
    BRONZE: {
      name: 'Bronze',
      minPoints: 0,
      multiplier: 1.0,
      perks: ['Standard box points', 'Digital voucher access']
    },
    SILVER: {
      name: 'Silver',
      minPoints: parseInt(process.env.TIER_SILVER_THRESHOLD, 10) || 500,
      multiplier: 1.1, // 10% bonus points on redemptions
      perks: ['10% bonus points', 'Priority reward claim', 'Quarterly lucky draw entry']
    },
    GOLD: {
      name: 'Gold',
      minPoints: parseInt(process.env.TIER_GOLD_THRESHOLD, 10) || 1500,
      multiplier: 1.25, // 25% bonus points
      perks: ['25% bonus points', 'Free extended warranty vouchers', 'VIP seasonal catalog items']
    },
    PLATINUM: {
      name: 'Platinum',
      minPoints: parseInt(process.env.TIER_PLATINUM_THRESHOLD, 10) || 4000,
      multiplier: 1.5, // 50% bonus points
      perks: ['50% bonus points', 'Exclusive factory gift boxes', 'Direct factory concierge line']
    }
  }
};
