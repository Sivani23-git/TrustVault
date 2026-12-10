const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const request = require('supertest');
const session = require('express-session');

// Prefixed with "mock" so Jest's hoisted jest.mock() factory can access it safely
const mockUsers = new Map();
const mockAuditLogs = [];

jest.mock('../models/User', () => {
  const actual = jest.requireActual('../models/User');
  const mongooseLib = require('mongoose');

  function stripPrivateFields(record) {
    if (!record) return null;
    const copy = { ...record };
    delete copy.passwordHash;
    return copy;
  }

  function makeQuery(resolver) {
    return {
      select(fields) {
        const includeHash = typeof fields === 'string' && fields.includes('+passwordHash');
        return resolver(includeHash);
      },
      then(resolve, reject) {
        return resolver(false).then(resolve, reject);
      },
    };
  }

  const MockUser = {
    findOne({ email }) {
      return makeQuery(async (includeHash) => {
        const normalized = String(email || '').trim().toLowerCase();
        for (const user of mockUsers.values()) {
          if (user.email === normalized) {
            return includeHash ? { ...user } : stripPrivateFields(user);
          }
        }
        return null;
      });
    },
    findById(id) {
      return makeQuery(async (includeHash) => {
        const user = mockUsers.get(String(id));
        if (!user) return null;
        return includeHash ? { ...user } : stripPrivateFields(user);
      });
    },
    async create({ name, email, passwordHash, role = 'user' }) {
      const normalized = String(email).trim().toLowerCase();
      for (const existing of mockUsers.values()) {
        if (existing.email === normalized) {
          const dupErr = new Error('Duplicate key error');
          dupErr.code = 11000;
          throw dupErr;
        }
      }
      const id = new mongooseLib.Types.ObjectId().toString();
      const now = new Date();
      const record = {
        _id: id,
        name: String(name).trim(),
        email: normalized,
        passwordHash,
        role,
        createdAt: now,
        updatedAt: now,
      };
      mockUsers.set(id, record);
      return stripPrivateFields(record);
    },
  };

  return {
    ...actual,
    User: MockUser,
    ActualUserModel: actual.User,
  };
});

jest.mock('../models/AuditLog', () => {
  const actual = jest.requireActual('../models/AuditLog');
  const mongooseLib = require('mongoose');
  return {
    ...actual,
    AuditLog: {
      findOne() {
        return {
          async sort() {
            return mockAuditLogs.length ? mockAuditLogs[mockAuditLogs.length - 1] : null;
          },
        };
      },
      async create(payload) {
        const data = Array.isArray(payload) ? payload[0] : payload;
        const record = { _id: new mongooseLib.Types.ObjectId().toString(), ...data };
        mockAuditLogs.push(record);
        return record;
      },
    },
  };
});

const { createApp } = require('../app');
const { ActualUserModel } = require('../models/User');
const { requireAuth } = require('../middleware/requireAuth');

function extractCookieSid(setCookieHeader = []) {
  const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader.join(';') : String(setCookieHeader);
  const match = cookieStr.match(/trustvault\.sid=s%3A([^.;]+)/);
  return match ? match[1] : null;
}

async function createCsrfClient(targetApp) {
  const agent = request.agent(targetApp);
  const csrfRes = await agent.get('/api/auth/csrf-token');
  let csrfToken = csrfRes.body.csrfToken;

  return {
    agent,
    getToken: () => csrfToken,
    setToken: (nextToken) => {
      csrfToken = nextToken;
    },
    get: (url) => agent.get(url),
    post: (url) => agent.post(url).set('X-CSRF-Token', csrfToken),
    del: (url) => agent.delete(url).set('X-CSRF-Token', csrfToken),
  };
}

describe('TrustVault Authentication Module', () => {
  let app;
  let store;

  const validUser = {
    name: 'Ada Lovelace',
    email: 'Ada.Lovelace@Example.COM',
    password: 'StrongPassword!123',
  };

  beforeEach(() => {
    mockUsers.clear();
    mockAuditLogs.length = 0;
    store = new session.MemoryStore();
    app = createApp({
      session: { store },
      auth: { loginRateLimit: { limit: 20, windowMs: 60 * 1000 } },
    });
  });

  describe('User Mongoose Schema', () => {
    test('normalizes email to lowercase, defaults role to user, and hides passwordHash in JSON', async () => {
      const doc = new ActualUserModel({
        name: '  Grace Hopper  ',
        email: 'GRACE@NAVY.MIL',
        passwordHash: 'hashed-value',
      });

      await expect(doc.validate()).resolves.toBeUndefined();
      expect(doc.email).toBe('grace@navy.mil');
      expect(doc.name).toBe('Grace Hopper');
      expect(doc.role).toBe('user');

      const json = doc.toJSON();
      expect(json.passwordHash).toBeUndefined();
      expect(json.id).toBeDefined();
      expect(json.email).toBe('grace@navy.mil');
    });

    test('rejects invalid email and missing required fields', async () => {
      const invalidDoc = new ActualUserModel({
        name: 'A',
        email: 'not-an-email',
      });

      let validationError;
      try {
        await invalidDoc.validate();
      } catch (err) {
        validationError = err;
      }
      expect(validationError).toBeDefined();
      expect(validationError.errors.name).toBeDefined();
      expect(validationError.errors.email).toBeDefined();
      expect(validationError.errors.passwordHash).toBeDefined();
    });
  });

  describe('POST /api/auth/register', () => {
    test('registers a user, hashes password with bcrypt, and omits passwordHash', async () => {
      const client = await createCsrfClient(app);
      const res = await client.post('/api/auth/register').send(validUser);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.user).toMatchObject({
        name: 'Ada Lovelace',
        email: 'ada.lovelace@example.com',
        role: 'user',
      });
      expect(res.body.user.id).toBeDefined();
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();

      const storedRecord = Array.from(mockUsers.values())[0];
      expect(storedRecord).toBeDefined();
      expect(storedRecord.passwordHash).not.toBe(validUser.password);
      expect(storedRecord.passwordHash.startsWith('$2')).toBe(true);
      await expect(bcrypt.compare(validUser.password, storedRecord.passwordHash)).resolves.toBe(true);
    });

    test('rejects duplicate email registration (case-insensitive)', async () => {
      const client = await createCsrfClient(app);
      await client.post('/api/auth/register').send(validUser);

      const dupRes = await client.post('/api/auth/register').send({
        name: 'Duplicate User',
        email: 'ada.lovelace@example.com',
        password: 'AnotherStrong!Password1',
      });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body).toMatchObject({
        success: false,
        code: 'EMAIL_EXISTS',
      });
    });

    test('rejects weak passwords and invalid emails', async () => {
      const client = await createCsrfClient(app);
      const weakRes = await client.post('/api/auth/register').send({
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        password: 'password',
      });
      expect(weakRes.status).toBe(400);
      expect(weakRes.body.code).toBe('WEAK_PASSWORD');

      const badEmailRes = await client.post('/api/auth/register').send({
        name: 'Ada Lovelace',
        email: 'invalid-email',
        password: validUser.password,
      });
      expect(badEmailRes.status).toBe(400);
      expect(badEmailRes.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/auth/login, GET /api/auth/me & POST /api/auth/logout', () => {
    beforeEach(async () => {
      const client = await createCsrfClient(app);
      await client.post('/api/auth/register').send(validUser);
    });

    test('logs in with valid credentials, stores only userId and csrfToken in session, and sets HttpOnly cookie', async () => {
      const client = await createCsrfClient(app);
      const loginRes = await client.post('/api/auth/login').send({
        email: 'ADA.LOVELACE@EXAMPLE.COM',
        password: validUser.password,
      });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.csrfToken).toBeTruthy();
      expect(loginRes.body.user).toMatchObject({
        name: 'Ada Lovelace',
        email: 'ada.lovelace@example.com',
        role: 'user',
      });
      expect(loginRes.body.user.passwordHash).toBeUndefined();

      const setCookie = loginRes.headers['set-cookie'] || [];
      expect(setCookie.some((c) => c.includes('trustvault.sid=') && c.includes('HttpOnly'))).toBe(true);

      const sid = extractCookieSid(setCookie);
      expect(sid).toBeTruthy();

      const storedSession = await new Promise((resolve) =>
        store.get(sid, (_err, sess) => resolve(sess))
      );
      expect(storedSession).toBeDefined();
      expect(storedSession.userId).toBe(loginRes.body.user.id);
      expect(Object.keys(storedSession).sort()).toEqual(['cookie', 'csrfToken', 'userId']);
    });

    test('rejects incorrect password and unknown email with identical generic message', async () => {
      const client = await createCsrfClient(app);
      const wrongPasswordRes = await client.post('/api/auth/login').send({
        email: validUser.email,
        password: 'WrongPassword!999',
      });
      const unknownEmailRes = await client.post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: validUser.password,
      });

      expect(wrongPasswordRes.status).toBe(401);
      expect(unknownEmailRes.status).toBe(401);
      expect(wrongPasswordRes.body.message).toBe('Invalid email or password.');
      expect(unknownEmailRes.body.message).toBe('Invalid email or password.');
    });

    test('regenerates session ID on login to prevent session fixation', async () => {
      const express = require('express');
      const { createSessionMiddleware } = require('../config/session');
      const { createApiRoutes } = require('../routes');
      const { errorHandler, notFoundHandler } = require('../middleware/errorHandler');

      const testApp = express();
      testApp.use(express.json());
      testApp.use(createSessionMiddleware({ store }));
      testApp.get('/seed-session', (req, res) => {
        req.session.preLoginMarker = 'attacker-known-session';
        req.session.save(() => res.json({ sid: req.sessionID }));
      });
      testApp.use('/api', createApiRoutes());
      testApp.use(notFoundHandler);
      testApp.use(errorHandler);

      const agent = request.agent(testApp);
      const seedRes = await agent.get('/seed-session');
      const preLoginSid = seedRes.body.sid;
      expect(preLoginSid).toBeTruthy();

      const loginRes = await agent.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      expect(loginRes.status).toBe(200);

      const postLoginSid = extractCookieSid(loginRes.headers['set-cookie']);
      expect(postLoginSid).toBeTruthy();
      expect(postLoginSid).not.toBe(preLoginSid);

      const oldSession = await new Promise((resolve) =>
        store.get(preLoginSid, (_err, sess) => resolve(sess))
      );
      expect(oldSession).toBeFalsy();
    });

    test('GET /api/auth/me returns 401 without session and 200 with valid session', async () => {
      const unauthRes = await request(app).get('/api/auth/me');
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.body.code).toBe('UNAUTHORIZED');

      const client = await createCsrfClient(app);
      await client.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });

      const meRes = await client.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.success).toBe(true);
      expect(meRes.body.user).toMatchObject({
        name: 'Ada Lovelace',
        email: 'ada.lovelace@example.com',
        role: 'user',
      });
      expect(meRes.body.user.passwordHash).toBeUndefined();
    });

    test('POST /api/auth/logout destroys server session, clears cookie, and blocks subsequent /me calls', async () => {
      const client = await createCsrfClient(app);
      const loginRes = await client.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      client.setToken(loginRes.body.csrfToken);
      const sid = extractCookieSid(loginRes.headers['set-cookie']);

      const logoutRes = await client.post('/api/auth/logout');
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.success).toBe(true);

      const setCookie = logoutRes.headers['set-cookie'] || [];
      expect(
        setCookie.some((c) => c.includes('trustvault.sid=;') || c.includes('Expires=Thu, 01 Jan 1970'))
      ).toBe(true);

      const destroyedSession = await new Promise((resolve) =>
        store.get(sid, (_err, sess) => resolve(sess))
      );
      expect(destroyedSession).toBeFalsy();

      const afterLogoutMe = await client.get('/api/auth/me');
      expect(afterLogoutMe.status).toBe(401);
    });

    test('requireAuth protects routes, ignores client-supplied user IDs, and rejects deleted users', async () => {
      const express = require('express');
      const { createSessionMiddleware } = require('../config/session');
      const { createApiRoutes } = require('../routes');
      const { notFoundHandler, errorHandler } = require('../middleware/errorHandler');

      const protectedApp = express();
      protectedApp.use(express.json());
      protectedApp.use(createSessionMiddleware({ store }));
      protectedApp.use('/api', createApiRoutes());
      protectedApp.get('/api/protected-resource', requireAuth, (req, res) => {
        res.json({ success: true, actorId: req.user.id });
      });
      protectedApp.use(notFoundHandler);
      protectedApp.use(errorHandler);

      const seededUserId = Array.from(mockUsers.keys())[0];

      const spoofRes = await request(protectedApp)
        .get(`/api/protected-resource?userId=${seededUserId}`)
        .set('x-user-id', seededUserId);
      expect(spoofRes.status).toBe(401);

      const agent = request.agent(protectedApp);
      await agent.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      const okRes = await agent.get('/api/protected-resource');
      expect(okRes.status).toBe(200);
      expect(okRes.body.actorId).toBe(seededUserId);

      mockUsers.delete(seededUserId);
      const deletedRes = await agent.get('/api/protected-resource');
      expect(deletedRes.status).toBe(401);
    });

    test('rate limits repeated login attempts with HTTP 429', async () => {
      const limitedApp = createApp({
        session: { store },
        auth: { loginRateLimit: { limit: 3, windowMs: 60 * 1000 } },
      });
      const client = await createCsrfClient(limitedApp);

      for (let i = 0; i < 3; i += 1) {
        const res = await client.post('/api/auth/login').send({
          email: validUser.email,
          password: 'WrongPassword!1',
        });
        expect(res.status).toBe(401);
      }

      const blockedRes = await client.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body).toMatchObject({
        success: false,
        statusCode: 429,
        code: 'RATE_LIMITED',
      });
    });
  });

  describe('CSRF Protection & Origin Validation', () => {
    beforeEach(async () => {
      const client = await createCsrfClient(app);
      await client.post('/api/auth/register').send(validUser);
    });

    test('rejects state-changing requests with missing or invalid CSRF tokens', async () => {
      const client = await createCsrfClient(app);
      const loginRes = await client.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      const preLoginToken = client.getToken();
      const postLoginToken = loginRes.body.csrfToken;
      expect(postLoginToken).not.toBe(preLoginToken);

      // Missing CSRF token
      const missingTokenRes = await client.agent.post('/api/auth/logout');
      expect(missingTokenRes.status).toBe(403);
      expect(missingTokenRes.body.code).toBe('CSRF_TOKEN_INVALID');

      // Stale pre-login token (session regenerated -> CSRF token rotated)
      const staleTokenRes = await client.agent
        .post('/api/auth/logout')
        .set('X-CSRF-Token', preLoginToken);
      expect(staleTokenRes.status).toBe(403);
      expect(staleTokenRes.body.code).toBe('CSRF_TOKEN_INVALID');

      // Invalid token
      const badTokenRes = await client.agent
        .post('/api/auth/logout')
        .set('X-CSRF-Token', 'invalid-csrf-token');
      expect(badTokenRes.status).toBe(403);
      expect(badTokenRes.body.code).toBe('CSRF_TOKEN_INVALID');

      // Valid rotated token succeeds
      const validLogoutRes = await client.agent
        .post('/api/auth/logout')
        .set('X-CSRF-Token', postLoginToken);
      expect(validLogoutRes.status).toBe(200);
    });

    test('validates Origin and Referer headers against allowed origin', async () => {
      const client = await createCsrfClient(app);
      const loginRes = await client.post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });
      client.setToken(loginRes.body.csrfToken);

      const evilOriginRes = await client
        .post('/api/auth/logout')
        .set('Origin', 'https://attacker.example');
      expect(evilOriginRes.status).toBe(403);
      expect(evilOriginRes.body.code).toBe('CSRF_ORIGIN_MISMATCH');

      const evilRefererRes = await client
        .post('/api/auth/logout')
        .set('Referer', 'https://attacker.example/csrf.html');
      expect(evilRefererRes.status).toBe(403);
      expect(evilRefererRes.body.code).toBe('CSRF_ORIGIN_MISMATCH');

      const allowedOriginRes = await client
        .post('/api/auth/logout')
        .set('Origin', 'http://localhost:5173');
      expect(allowedOriginRes.status).toBe(200);
    });
  });
});
