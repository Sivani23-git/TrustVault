const http = require('http');
const { env, validateEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');

let server = null;

async function startServer() {
  validateEnv();
  await connectDB(env.MONGODB_URI);

  const app = createApp();
  server = http.createServer(app);

  server.listen(env.PORT, () => {
    console.log(
      `[TrustVault] Server listening on port ${env.PORT} (${env.NODE_ENV})`
    );
  });
}

async function shutdown(signal) {
  console.log(`[TrustVault] Received ${signal}. Shutting down gracefully...`);
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('[TrustVault] Error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => {
  console.error('[TrustVault] Unhandled Rejection:', err);
  shutdown('unhandledRejection');
});

startServer().catch((err) => {
  const safeMessage = String(err && err.message ? err.message : err).replace(
    /\/\/[^@\s]+@/g,
    '//***:***@'
  );
  console.error('[TrustVault] Failed to start server:', safeMessage);
  process.exit(1);
});
