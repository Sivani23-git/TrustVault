const mongoose = require('mongoose');
const request = require('supertest');
const { MongoStore } = require('connect-mongo');
const { connectDB, disconnectDB, getGridFSBucket } = require('../../config/db');
const { createApp } = require('../../app');
const { User } = require('../../models/User');
const { Document } = require('../../models/Document');
const { Share } = require('../../models/Share');
const { AuditLog } = require('../../models/AuditLog');
const { recordAuditEvent, verifyAuditChain } = require('../../services/audit.service');

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI
  ? process.env.MONGODB_TEST_URI.trim()
  : '';

/**
 * Ensures MONGODB_TEST_URI points to a dedicated test database and cannot
 * accidentally target a production/development database from MONGODB_URI.
 */
function assertSafeTestDatabaseUri(testUri, primaryUri) {
  let parsedTest;
  try {
    parsedTest = new URL(testUri);
  } catch {
    throw new Error('MONGODB_TEST_URI is not a valid MongoDB connection URI.');
  }

  const testDbName = parsedTest.pathname.replace(/^\//, '').trim();
  if (!testDbName || !/test/i.test(testDbName)) {
    throw new Error(
      `Refusing to run destructive integration tests: database name "${testDbName || '(default)'}" in MONGODB_TEST_URI must explicitly contain "test" (e.g., trustvault_test).`
    );
  }

  if (primaryUri) {
    try {
      const parsedPrimary = new URL(primaryUri.trim());
      const primaryDbName = parsedPrimary.pathname.replace(/^\//, '').trim();
      if (
        testUri === primaryUri.trim() ||
        (parsedTest.host === parsedPrimary.host && testDbName === primaryDbName)
      ) {
        throw new Error(
          'Refusing to run integration tests: MONGODB_TEST_URI must target a separate database from MONGODB_URI.'
        );
      }
    } catch (err) {
      if (err.message.startsWith('Refusing to run integration tests')) {
        throw err;
      }
    }
  }
}

if (!MONGODB_TEST_URI) {
  console.info(
    '[TrustVault] Skipping live MongoDB Atlas integration tests: MONGODB_TEST_URI is not configured.'
  );
}

const describeIfMongo = MONGODB_TEST_URI ? describe : describe.skip;

const VALID_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF',
  'ascii'
);

async function resetLiveDatabase() {
  await Promise.all([
    User.collection.deleteMany({}),
    Document.collection.deleteMany({}),
    Share.collection.deleteMany({}),
    AuditLog.collection.deleteMany({}),
    mongoose.connection.db.collection('test_sessions').deleteMany({}),
    mongoose.connection.db.collection('documents.files').deleteMany({}),
    mongoose.connection.db.collection('documents.chunks').deleteMany({}),
  ]);
}

async function createCsrfAgent(app) {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf-token');
  let csrfToken = res.body.csrfToken;

  return {
    agent,
    getToken: () => csrfToken,
    setToken: (t) => {
      csrfToken = t;
    },
    post(url) {
      return agent.post(url).set('X-CSRF-Token', csrfToken);
    },
    del(url) {
      return agent.delete(url).set('X-CSRF-Token', csrfToken);
    },
  };
}

async function registerAndLogin(
  app,
  { name, email, password = 'StrongPassword!123', role = 'user' }
) {
  const client = await createCsrfAgent(app);
  await client.post('/api/auth/register').send({ name, email, password });

  if (role === 'admin') {
    await User.updateOne({ email: email.toLowerCase() }, { $set: { role: 'admin' } });
  }

  const loginRes = await client.post('/api/auth/login').send({ email, password });
  if (loginRes.body.csrfToken) {
    client.setToken(loginRes.body.csrfToken);
  }
  return { client, user: loginRes.body.user };
}

describeIfMongo('TrustVault Live MongoDB Atlas Integration Suite (No Mocks)', () => {
  let app;
  let mongoStore;

  beforeAll(async () => {
    assertSafeTestDatabaseUri(MONGODB_TEST_URI, process.env.MONGODB_URI);
    await connectDB(MONGODB_TEST_URI);

    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) {
      throw new Error(
        'MONGODB_TEST_URI must point to a MongoDB replica set (such as MongoDB Atlas) to test multi-document transactions.'
      );
    }

    await Promise.all([
      User.syncIndexes(),
      Document.syncIndexes(),
      Share.syncIndexes(),
      AuditLog.syncIndexes(),
    ]);

    mongoStore = MongoStore.create({
      client: mongoose.connection.getClient(),
      collectionName: 'test_sessions',
      ttl: 3600,
    });

    app = createApp({
      session: { store: mongoStore },
      auth: {
        loginRateLimit: { limit: 100, windowMs: 60 * 1000 },
        registerRateLimit: { limit: 100, windowMs: 60 * 1000 },
      },
    });
  }, 30000);

  beforeEach(async () => {
    await resetLiveDatabase();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await resetLiveDatabase();
    }
    if (mongoStore && typeof mongoStore.close === 'function') {
      await mongoStore.close();
    }
    await disconnectDB();
  }, 30000);

  test('persists user registration, bcrypt hash, connect-mongo session, and logout destruction', async () => {
    const { client, user } = await registerAndLogin(app, {
      name: 'Live User',
      email: 'live.user@example.com',
      password: 'LivePassword!123',
    });

    const dbUser = await User.findById(user.id).select('+passwordHash');
    expect(dbUser).toBeTruthy();
    expect(dbUser.passwordHash).not.toBe('LivePassword!123');

    const sessionsCount = await mongoose.connection.db
      .collection('test_sessions')
      .countDocuments();
    expect(sessionsCount).toBe(1);

    const logoutRes = await client.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const remainingSessions = await mongoose.connection.db
      .collection('test_sessions')
      .countDocuments();
    expect(remainingSessions).toBe(0);
  });

  test('stores and streams documents in real GridFS, enforces shares, revocation, deletion cleanup, and audit verification', async () => {
    const { client: alice, user: aliceUser } = await registerAndLogin(app, {
      name: 'Alice Live',
      email: 'alice.live@example.com',
    });
    const { client: bob, user: bobUser } = await registerAndLogin(app, {
      name: 'Bob Live',
      email: 'bob.live@example.com',
    });
    const { client: admin } = await registerAndLogin(app, {
      name: 'Admin Live',
      email: 'admin.live@example.com',
      role: 'admin',
    });

    // Upload to real GridFS
    const uploadRes = await alice
      .post('/api/documents/upload')
      .attach('file', VALID_PDF_BUFFER, 'atlas-doc.pdf');
    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.document.id;

    const dbDoc = await Document.findById(docId);
    expect(String(dbDoc.ownerId)).toBe(aliceUser.id);
    const bucketFiles = await getGridFSBucket().find({ _id: dbDoc.gridFsId }).toArray();
    expect(bucketFiles).toHaveLength(1);

    // Non-owner cannot view, download, or delete before sharing
    expect((await bob.agent.get(`/api/documents/${docId}/view`)).status).toBe(403);
    expect((await bob.del(`/api/documents/${docId}`)).status).toBe(403);

    // Share with view-only permission
    const shareRes = await alice.post('/api/shares').send({
      documentId: docId,
      recipientEmail: bobUser.email,
      permission: 'view',
    });
    expect(shareRes.status).toBe(201);
    const shareId = shareRes.body.share.id;

    // Duplicate active share rejected via API and MongoDB partial unique index
    const dupApiShare = await alice.post('/api/shares').send({
      documentId: docId,
      recipientEmail: bobUser.email,
      permission: 'download',
    });
    expect(dupApiShare.status).toBe(409);

    await expect(
      Share.create({
        documentId: dbDoc._id,
        ownerId: dbDoc.ownerId,
        sharedWith: bobUser.id,
        permission: 'download',
        revokedAt: null,
      })
    ).rejects.toMatchObject({ code: 11000 });

    // Bob can view actual PDF bytes from GridFS, cannot download
    const bobView = await bob.agent
      .get(`/api/documents/${docId}/view`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(bobView.status).toBe(200);
    expect(bobView.body.equals(VALID_PDF_BUFFER)).toBe(true);
    expect((await bob.agent.get(`/api/documents/${docId}/download`)).status).toBe(403);

    // Immediate revocation
    expect((await alice.del(`/api/shares/${shareId}`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${docId}/view`)).status).toBe(403);

    // Re-share with download permission before testing retrieval & document deletion cleanup
    const reshareRes = await alice.post('/api/shares').send({
      documentId: docId,
      recipientEmail: bobUser.email,
      permission: 'download',
    });
    expect(reshareRes.status).toBe(201);

    const bobDownload = await bob.agent
      .get(`/api/documents/${docId}/download`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(bobDownload.status).toBe(200);
    expect(bobDownload.body.equals(VALID_PDF_BUFFER)).toBe(true);

    // Owner deletes document -> revokes active shares (preserves records), deletes GridFS & metadata
    const delRes = await alice.del(`/api/documents/${docId}`);
    expect(delRes.status).toBe(200);

    const preservedShares = await Share.find({ documentId: docId });
    expect(preservedShares).toHaveLength(2);
    expect(preservedShares.every((s) => s.revokedAt instanceof Date)).toBe(true);
    expect((await getGridFSBucket().find({ _id: dbDoc.gridFsId }).toArray())).toHaveLength(0);
    expect((await bob.agent.get(`/api/documents/${docId}/view`)).status).toBe(404);

    // Admin can still read and verify full audit chain after document deletion
    const adminAudit = await admin.agent.get(`/api/audit/${docId}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.logs.some((l) => l.action === 'DOCUMENT_DELETE')).toBe(true);

    const verifyRes = await admin.agent.get(`/api/audit/${docId}/verify`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.verification.valid).toBe(true);
  }, 30000);

  test('handles concurrent audit writes without forking and rolls back MongoDB transactions & operations on failure', async () => {
    const { client: alice } = await registerAndLogin(app, {
      name: 'Alice Tx',
      email: 'alice.tx@example.com',
    });

    // Concurrent audit writes
    await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        recordAuditEvent({
          actorId: null,
          action: 'LOGIN_FAILURE',
          documentId: null,
          details: { attempt: idx },
        })
      )
    );

    const allLogs = await AuditLog.find({}).sort({ sequence: 1 });
    expect(verifyAuditChain(allLogs).valid).toBe(true);

    // 1. Audit failure during upload rolls back GridFS file and Document metadata
    const uploadAuditSpy = jest
      .spyOn(AuditLog, 'create')
      .mockRejectedValueOnce(new Error('Simulated Mongo audit write failure'));
    const failedUpload = await alice
      .post('/api/documents/upload')
      .attach('file', VALID_PDF_BUFFER, 'rollback-upload.pdf');
    expect(failedUpload.status).toBe(500);
    uploadAuditSpy.mockRestore();
    expect(await Document.countDocuments()).toBe(0);
    expect(await getGridFSBucket().find({}).toArray()).toHaveLength(0);

    // 2. Upload & share validly, then fail Document.deleteOne inside MongoDB replica-set transaction
    //    to verify MongoDB transaction rolls back Share.updateMany revocation
    const uploadRes = await alice
      .post('/api/documents/upload')
      .attach('file', VALID_PDF_BUFFER, 'tx-rollback.pdf');
    const docId = uploadRes.body.document.id;

    const { user: bobUser } = await registerAndLogin(app, {
      name: 'Bob Tx',
      email: 'bob.tx@example.com',
    });
    await alice.post('/api/shares').send({
      documentId: docId,
      recipientEmail: bobUser.email,
      permission: 'view',
    });

    const deleteDocSpy = jest
      .spyOn(Document, 'deleteOne')
      .mockRejectedValueOnce(new Error('Simulated failure inside MongoDB transaction'));

    const failedDelete = await alice.del(`/api/documents/${docId}`);
    expect(failedDelete.status).toBe(500);
    deleteDocSpy.mockRestore();

    // MongoDB transaction rolled back Share.updateMany: active share and document remain intact
    expect(await Document.findById(docId)).toBeTruthy();
    expect(await Share.findOne({ documentId: docId, revokedAt: null })).toBeTruthy();
    expect(await getGridFSBucket().find({}).toArray()).toHaveLength(1);
  }, 30000);
});
