const crypto = require('crypto');
const config = require('../config/config');

// Unambiguous character set (32 chars): excludes 0, O, 1, I, L to prevent customer reading errors
const CHARSET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Normalizes user-entered claim code:
 * Strips whitespace, hyphens, converts to uppercase.
 */
function normalizeCode(rawCode) {
  if (!rawCode || typeof rawCode !== 'string') return '';
  return rawCode.replace(/[\s\-_]/g, '').trim().toUpperCase();
}

/**
 * Formats a 16-character code into four 4-character hyphenated chunks:
 * e.g., ABCD-EFGH-JKMN-PQRS
 */
function formatCode(unformatted) {
  const clean = normalizeCode(unformatted);
  if (clean.length !== 16) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}`;
}

/**
 * Generates a cryptographically strong 16-character claim code
 * with ~80 bits of cryptographic entropy.
 */
function generateClaimCode() {
  const bytes = crypto.randomBytes(16);
  let code = '';
  for (let i = 0; i < 16; i++) {
    const randomIndex = bytes[i] % CHARSET.length;
    code += CHARSET[randomIndex];
  }
  return code;
}

/**
 * Produces an HMAC-SHA256 hash of a normalized claim code.
 * Ensures the database never stores plaintext secret codes.
 */
function hashClaimCode(code) {
  const normalized = normalizeCode(code);
  return crypto
    .createHmac('sha256', config.hmacSecret)
    .update(normalized)
    .digest('hex');
}

/**
 * Generates a human-friendly public box serial number
 * e.g. BOX-A98F-0012
 */
function generateSerialNumber(prefix = 'BOX', index = 1) {
  const randomSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const paddedIndex = String(index).padStart(4, '0');
  return `${prefix}-${randomSuffix}-${paddedIndex}`;
}

/**
 * Hashes an IP address with a secret salt for GDPR/privacy compliance
 * while still enabling fraud correlation and velocity tracking.
 */
function hashIp(ip) {
  if (!ip) return '0.0.0.0';
  return crypto
    .createHmac('sha256', config.hmacSecret)
    .update(ip)
    .digest('hex')
    .slice(0, 16);
}

module.exports = {
  normalizeCode,
  formatCode,
  generateClaimCode,
  hashClaimCode,
  generateSerialNumber,
  hashIp
};
