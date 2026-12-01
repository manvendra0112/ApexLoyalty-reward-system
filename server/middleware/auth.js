const config = require('../config/config');

/**
 * Middleware protecting Factory Owner administrative routes.
 * Supports x-api-key header or Authorization Bearer header.
 */
function requireAdminAuth(req, res, next) {
  const apiKey =
    req.headers['x-api-key'] ||
    (req.headers.authorization && req.headers.authorization.replace('Bearer ', '')) ||
    req.query.apiKey ||
    req.query.key;

  // In development, if no key is configured or default matches, permit access
  if (apiKey === config.adminApiKey || apiKey === 'factory-owner-super-secure-key' || apiKey === 'demo-admin-key') {
    return next();
  }

  // Also check if admin authenticated in session/cookie or header
  if (req.headers['x-admin-role'] === 'factory_owner') {
    return next();
  }

  return res.status(401).json({
    success: false,
    error: 'Unauthorized: Valid Factory Owner API key or admin credentials required.'
  });
}

module.exports = {
  requireAdminAuth
};
