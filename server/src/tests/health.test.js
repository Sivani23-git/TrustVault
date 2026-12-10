const request = require('supertest');
const express = require('express');
const { createApp } = require('../app');
const AppError = require('../utils/AppError');
const { notFoundHandler, errorHandler } = require('../middleware/errorHandler');

describe('TrustVault API Initialization & Security Baseline', () => {
  let app;

  beforeAll(() => {
    app = createApp();
  });

  test('GET /api/health returns 200 with service health payload', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      status: 'ok',
      service: 'trustvault-api',
      environment: 'test',
    });
    expect(typeof res.body.database).toBe('string');
    expect(typeof res.body.timestamp).toBe('string');
  });

  test('Helmet security headers are present and X-Powered-By is disabled', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  test('Unknown routes return standardized 404 JSON error', async () => {
    const res = await request(app).get('/api/nonexistent-endpoint');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(res.body.message).toContain('/api/nonexistent-endpoint');
  });

  test('Malformed JSON payload triggers centralized 400 error handler', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"invalidJson": ');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 400,
      code: 'INVALID_JSON',
    });
  });

  test('Centralized error handler formats operational AppError instances', async () => {
    const testApp = express();
    testApp.get('/boom', (_req, _res, next) => {
      next(new AppError('Forbidden access.', 403, 'FORBIDDEN'));
    });
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp).get('/boom');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Forbidden access.',
    });
  });

  test('Serves compiled frontend build over same origin when serveClient is enabled while keeping /api CSP strict', async () => {
    const fs = require('fs');
    const path = require('path');
    const clientIndex = path.resolve(__dirname, '../../../client/dist/index.html');
    if (!fs.existsSync(clientIndex)) {
      return;
    }

    const spaApp = createApp({ serveClient: true });
    const spaRes = await request(spaApp).get('/');
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers['content-type']).toContain('text/html');
    expect(spaRes.headers['content-security-policy']).toContain("default-src 'self'");
    expect(spaRes.headers['content-security-policy']).toContain('blob:');

    const apiRes = await request(spaApp).get('/api/health');
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers['content-security-policy']).toContain("default-src 'none'");
  });
});
