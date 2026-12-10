const { env } = require('../config/env');
const { getConnectionStatus } = require('../config/db');

/**
 * GET /api/health
 * Reports service availability and database connectivity status.
 */
function getHealth(_req, res) {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'trustvault-api',
    environment: env.NODE_ENV,
    database: getConnectionStatus(),
    timestamp: new Date().toISOString(),
  });
}

module.exports = {
  getHealth,
};
