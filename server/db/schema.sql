-- ==============================================================================
-- Customer Loyalty Rewards System - SQLite Relational Database Schema
-- Designed for high concurrency, cryptographic integrity, and anti-fraud auditing
-- ==============================================================================

-- 1. Batches Table (Tracks manufacturing runs and dispatch lifecycle)
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  batch_code TEXT UNIQUE NOT NULL,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  box_count INTEGER NOT NULL,
  points_per_box INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'DRAFT', 'ACTIVE', 'PAUSED', 'REVOKED', 'EXPIRED'
  mfg_date TEXT NOT NULL,
  expiry_date TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status);
CREATE INDEX IF NOT EXISTS idx_batches_sku ON batches(sku);

-- 2. Codes Table (Individual physical box claim codes)
-- Note: code_hash stores HMAC-SHA256 of the secret scratch code (never plaintext in DB)
CREATE TABLE IF NOT EXISTS codes (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  serial_number TEXT UNIQUE NOT NULL, -- Public box serial (e.g. BOX-A98B-3490)
  code_hash TEXT UNIQUE NOT NULL,     -- HMAC-SHA256(secret_claim_token)
  code_prefix TEXT NOT NULL,         -- First 4 chars for customer support triage
  points INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'REDEEMED', 'REVOKED', 'QUARANTINED'
  redeemed_by_customer_id TEXT REFERENCES customers(id),
  redeemed_at TEXT,
  redeemed_ip TEXT,
  redeemed_user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_codes_batch_id ON codes(batch_id);
CREATE INDEX IF NOT EXISTS idx_codes_code_hash ON codes(code_hash);
CREATE INDEX IF NOT EXISTS idx_codes_serial_number ON codes(serial_number);
CREATE INDEX IF NOT EXISTS idx_codes_status ON codes(status);

-- 3. Customers Table (End-users claiming points and redeeming rewards)
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  email TEXT,
  name TEXT NOT NULL,
  current_points INTEGER NOT NULL DEFAULT 0,
  lifetime_points INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'BRONZE', -- 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM'
  is_blocked INTEGER NOT NULL DEFAULT 0, -- 1 = flagged & blocked
  blocked_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_tier ON customers(tier);

-- 4. Claims Table (Immutable ledger of verified box redemptions)
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  code_id TEXT NOT NULL REFERENCES codes(id),
  batch_id TEXT NOT NULL REFERENCES batches(id),
  base_points INTEGER NOT NULL,
  tier_multiplier REAL NOT NULL DEFAULT 1.0,
  points_awarded INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_claims_customer_id ON claims(customer_id);
CREATE INDEX IF NOT EXISTS idx_claims_created_at ON claims(created_at);

-- 5. Rewards Catalog Table (Defined and managed by the factory owner)
CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL, -- 'DISCOUNT', 'GIFT_CARD', 'PRODUCT', 'WARRANTY'
  points_cost INTEGER NOT NULL,
  min_tier TEXT NOT NULL DEFAULT 'BRONZE',
  inventory_count INTEGER NOT NULL DEFAULT 100, -- -1 represents unlimited digital
  is_active INTEGER NOT NULL DEFAULT 1,
  voucher_prefix TEXT DEFAULT 'REW-',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rewards_active ON rewards(is_active);

-- 6. Redemptions Table (Vouchers/Perks claimed by customers with points)
CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  reward_id TEXT NOT NULL REFERENCES rewards(id),
  points_spent INTEGER NOT NULL,
  voucher_code TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ISSUED', -- 'ISSUED', 'USED', 'EXPIRED', 'CANCELLED'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_redemptions_customer_id ON redemptions(customer_id);

-- 7. Fraud Logs Table (Real-time security events and velocity anomalies)
CREATE TABLE IF NOT EXISTS fraud_logs (
  id TEXT PRIMARY KEY,
  ip_address TEXT NOT NULL,
  customer_id TEXT,
  attempted_code TEXT,
  reason TEXT NOT NULL, -- 'INVALID_CODE', 'ALREADY_REDEEMED', 'BATCH_REVOKED', 'RATE_LIMITED', 'CUSTOMER_BLOCKED', 'VELOCITY_SPIKE'
  severity TEXT NOT NULL DEFAULT 'WARNING', -- 'INFO', 'WARNING', 'CRITICAL'
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_fraud_ip ON fraud_logs(ip_address);
CREATE INDEX IF NOT EXISTS idx_fraud_created ON fraud_logs(created_at);

-- 8. Blocked IPs Table (Firewall blacklist maintained by system and owner)
CREATE TABLE IF NOT EXISTS blocked_ips (
  id TEXT PRIMARY KEY,
  ip_address TEXT UNIQUE NOT NULL,
  reason TEXT NOT NULL,
  blocked_by TEXT DEFAULT 'SYSTEM',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. Audit Logs Table (Administrative accountability trail for factory owner)
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'FACTORY_OWNER',
  details TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
