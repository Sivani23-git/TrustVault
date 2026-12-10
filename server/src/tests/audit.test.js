const mongoose = require('mongoose');
const request = require('supertest');
const session = require('express-session');

const mockUsers = new Map();
const mockDocuments = new Map();
const mockShares = new Map();
const mockGridFsFiles = new Map();
const mockAuditLogs = [];
const mockTestFlags = { failNextAuditCreate: false };

jest.mock('../models/User', () => {
  const actual = jest.requireActual('../models/User');
  const mongooseLib = require('mongoose');

  function stripPrivate(record) {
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
            return includeHash ? { ...user } : stripPrivate(user);
          }
        }
        return null;
      });
    },
    findById(id) {
      return makeQuery(async (includeHash) => {
        const user = mockUsers.get(String(id));
        if (!user) return null;
        return includeHash ? { ...user } : stripPrivate(user);
      });
    },
    async create({ name, email, passwordHash, role = 'user' }) {
      const normalized = String(email).trim().toLowerCase();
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
      return stripPrivate(record);
    },
  };

  return {
    ...actual,
    User: MockUser,
  };
});

jest.mock('../models/Document', () => {
  const actual = jest.requireActual('../models/Document');
  const mongooseLib = require('mongoose');

  const MockDocument = {
    async create(payload) {
      const id = new mongooseLib.Types.ObjectId().toString();
      const record = {
        _id: id,
        ownerId: String(payload.ownerId),
        originalName: payload.originalName,
        storedName: payload.storedName,
        mimeType: payload.mimeType,
        fileSize: payload.fileSize,
        gridFsId: String(payload.gridFsId),
        isPrivate: payload.isPrivate !== false,
        createdAt: new Date(),
      };
      mockDocuments.set(id, record);
      return { ...record };
    },
    find(filter = {}) {
      return {
        async sort() {
          const results = [];
          for (const doc of mockDocuments.values()) {
            if (!filter.ownerId || String(doc.ownerId) === String(filter.ownerId)) {
              results.push({ ...doc });
            }
          }
          return results.sort((a, b) => b.createdAt - a.createdAt);
        },
      };
    },
    async findById(id) {
      const doc = mockDocuments.get(String(id));
      return doc ? { ...doc } : null;
    },
    async deleteOne({ _id, ownerId }) {
      const doc = mockDocuments.get(String(_id));
      if (doc && (!ownerId || String(doc.ownerId) === String(ownerId))) {
        mockDocuments.delete(String(_id));
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    },
  };

  return {
    ...actual,
    Document: MockDocument,
  };
});

jest.mock('../models/Share', () => {
  const actual = jest.requireActual('../models/Share');
  const mongooseLib = require('mongoose');

  function matchesFilter(share, filter = {}) {
    if (filter.documentId !== undefined && String(share.documentId) !== String(filter.documentId)) {
      return false;
    }
    if (filter.ownerId !== undefined && String(share.ownerId) !== String(filter.ownerId)) {
      return false;
    }
    if (filter.sharedWith !== undefined && String(share.sharedWith) !== String(filter.sharedWith)) {
      return false;
    }
    if (filter.revokedAt === null && share.revokedAt !== null) {
      return false;
    }
    return true;
  }

  function hydrateRecord(share, populateFields) {
    const copy = { ...share };
    if (populateFields.includes('sharedWith')) {
      const u = mockUsers.get(String(share.sharedWith));
      copy.sharedWith = u ? { _id: u._id, name: u.name, email: u.email } : null;
    }
    if (populateFields.includes('ownerId')) {
      const u = mockUsers.get(String(share.ownerId));
      copy.ownerId = u ? { _id: u._id, name: u.name, email: u.email } : null;
    }
    if (populateFields.includes('documentId')) {
      const d = mockDocuments.get(String(share.documentId));
      copy.documentId = d ? { ...d } : null;
    }
    return copy;
  }

  const MockShare = {
    async create({ documentId, ownerId, sharedWith, permission, revokedAt = null }) {
      const id = new mongooseLib.Types.ObjectId().toString();
      const record = {
        _id: id,
        documentId: String(documentId),
        ownerId: String(ownerId),
        sharedWith: String(sharedWith),
        permission,
        revokedAt,
        createdAt: new Date(),
      };
      mockShares.set(id, record);
      return { ...record };
    },
    async findOne(filter = {}) {
      for (const share of mockShares.values()) {
        if (matchesFilter(share, filter)) {
          return { ...share };
        }
      }
      return null;
    },
    async findById(id) {
      const share = mockShares.get(String(id));
      if (!share) return null;
      return {
        ...share,
        async save() {
          mockShares.set(String(this._id), {
            _id: this._id,
            documentId: this.documentId,
            ownerId: this.ownerId,
            sharedWith: this.sharedWith,
            permission: this.permission,
            revokedAt: this.revokedAt,
            createdAt: this.createdAt,
          });
          return this;
        },
      };
    },
    find(filter = {}) {
      const populateFields = [];
      const query = {
        populate(field) {
          populateFields.push(field);
          return query;
        },
        async sort() {
          const matches = [];
          for (const share of mockShares.values()) {
            if (matchesFilter(share, filter)) {
              matches.push(hydrateRecord(share, populateFields));
            }
          }
          return matches.sort((a, b) => b.createdAt - a.createdAt);
        },
        then(resolve, reject) {
          return query.sort().then(resolve, reject);
        },
      };
      return query;
    },
    async deleteOne({ _id }) {
      const deleted = mockShares.delete(String(_id));
      return { deletedCount: deleted ? 1 : 0 };
    },
    async updateMany(filter = {}, update = {}) {
      let modifiedCount = 0;
      const setFields = update.$set || {};
      for (const [key, share] of mockShares.entries()) {
        if (matchesFilter(share, filter)) {
          mockShares.set(key, { ...share, ...setFields });
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
  };

  return {
    ...actual,
    Share: MockShare,
  };
});

jest.mock('../models/AuditLog', () => {
  const actual = jest.requireActual('../models/AuditLog');
  const mongooseLib = require('mongoose');

  const MockAuditLog = {
    findOne() {
      return {
        async sort() {
          if (mockAuditLogs.length === 0) return null;
          const sorted = [...mockAuditLogs].sort((a, b) => b.sequence - a.sequence);
          return { ...sorted[0] };
        },
      };
    },
    find(filter = {}) {
      let populateActor = false;
      const query = {
        populate(field) {
          if (field === 'actorId') populateActor = true;
          return query;
        },
        async sort(sortSpec = { sequence: 1 }) {
          let results = mockAuditLogs.filter((entry) => {
            if (filter.documentId !== undefined) {
              return String(entry.documentId) === String(filter.documentId);
            }
            return true;
          });
          const dir = sortSpec.sequence === -1 ? -1 : 1;
          results = results.map((entry) => {
            const copy = { ...entry, details: entry.details ? { ...entry.details } : {} };
            if (populateActor && copy.actorId) {
              const user = mockUsers.get(String(copy.actorId));
              copy.actorId = user ? { _id: user._id, name: user.name, email: user.email } : null;
            }
            return copy;
          });
          return results.sort((a, b) => (a.sequence - b.sequence) * dir);
        },
      };
      return query;
    },
    async create(payload) {
      if (mockTestFlags.failNextAuditCreate) {
        mockTestFlags.failNextAuditCreate = false;
        throw new Error('Simulated audit log persistence outage');
      }

      const data = Array.isArray(payload) ? payload[0] : payload;

      // Enforce unique sequence and previousHash constraints to mirror MongoDB indexes
      for (const existing of mockAuditLogs) {
        if (existing.sequence === data.sequence || existing.previousHash === data.previousHash) {
          const dupErr = new Error('Duplicate audit sequence or previousHash');
          dupErr.code = 11000;
          throw dupErr;
        }
      }

      const record = {
        _id: new mongooseLib.Types.ObjectId().toString(),
        sequence: data.sequence,
        actorId: data.actorId ? String(data.actorId) : null,
        action: data.action,
        documentId: data.documentId ? String(data.documentId) : null,
        details: data.details ? { ...data.details } : {},
        timestamp: data.timestamp,
        previousHash: data.previousHash,
        eventHash: data.eventHash,
      };
      mockAuditLogs.push(record);
      return { ...record };
    },
  };

  return {
    ...actual,
    AuditLog: MockAuditLog,
    ActualAuditLogModel: actual.AuditLog,
  };
});

jest.mock('../config/db', () => {
  const actual = jest.requireActual('../config/db');
  const mongooseLib = require('mongoose');
  const { Readable, Writable } = require('stream');

  const mockBucket = {
    openUploadStream(filename, options = {}) {
      const fileId = new mongooseLib.Types.ObjectId();
      const chunks = [];
      const stream = new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(Buffer.from(chunk));
          callback();
        },
      });
      stream.id = fileId;
      stream.on('finish', () => {
        const buffer = Buffer.concat(chunks);
        mockGridFsFiles.set(String(fileId), {
          _id: fileId,
          filename,
          length: buffer.length,
          metadata: options.metadata || {},
          buffer,
        });
      });
      return stream;
    },
    find(filter = {}) {
      return {
        async toArray() {
          if (filter._id !== undefined) {
            const file = mockGridFsFiles.get(String(filter._id));
            return file ? [{ ...file }] : [];
          }
          return Array.from(mockGridFsFiles.values());
        },
      };
    },
    openDownloadStream(id) {
      const file = mockGridFsFiles.get(String(id));
      if (!file) {
        return new Readable({
          read() {
            this.destroy(new Error(`File not found for id ${id}`));
          },
        });
      }
      return Readable.from(file.buffer);
    },
    async delete(id) {
      const key = String(id);
      if (!mockGridFsFiles.has(key)) {
        throw new Error(`File not found for id ${key}`);
      }
      mockGridFsFiles.delete(key);
    },
  };

  return {
    ...actual,
    getGridFSBucket: () => mockBucket,
  };
});

const { createApp } = require('../app');
const { ActualAuditLogModel } = require('../models/AuditLog');
const { recordAuditEvent, verifyAuditChain } = require('../services/audit.service');

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'ascii');

async function createCsrfClient(targetApp) {
  const agent = request.agent(targetApp);
  const csrfRes = await agent.get('/api/auth/csrf-token');
  let csrfToken = csrfRes.body.csrfToken;

  return {
    getToken: () => csrfToken,
    setToken: (nextToken) => {
      csrfToken = nextToken;
    },
    get: (url) => agent.get(url),
    post: (url) => agent.post(url).set('X-CSRF-Token', csrfToken),
    put: (url) => agent.put(url).set('X-CSRF-Token', csrfToken),
    patch: (url) => agent.patch(url).set('X-CSRF-Token', csrfToken),
    delete: (url) => agent.delete(url).set('X-CSRF-Token', csrfToken),
  };
}

async function registerAndLogin(app, { name, email, password = 'StrongPassword!123', role = 'user' }) {
  const client = await createCsrfClient(app);
  await client.post('/api/auth/register').send({ name, email, password });
  if (role === 'admin') {
    for (const u of mockUsers.values()) {
      if (u.email === email.toLowerCase()) {
        u.role = 'admin';
      }
    }
  }
  const loginRes = await client.post('/api/auth/login').send({ email, password });
  if (loginRes.body.csrfToken) {
    client.setToken(loginRes.body.csrfToken);
  }
  return { agent: client, user: loginRes.body.user };
}

describe('TrustVault Tamper-Evident Audit Logging Module', () => {
  let app;
  let store;

  beforeEach(() => {
    mockUsers.clear();
    mockDocuments.clear();
    mockShares.clear();
    mockGridFsFiles.clear();
    mockAuditLogs.length = 0;
    mockTestFlags.failNextAuditCreate = false;

    store = new session.MemoryStore();
    app = createApp({
      session: { store },
      auth: { loginRateLimit: { limit: 100, windowMs: 60 * 1000 } },
    });
  });

  describe('Event Recording Across Auth, Documents & Sharing', () => {
    test('records LOGIN_SUCCESS, LOGIN_FAILURE (without credentials), and LOGOUT with documentId=null and server timestamps', async () => {
      const { agent, user } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
        password: 'MySecret!Password9',
      });

      const anonClient = await createCsrfClient(app);
      const badLogin = await anonClient.post('/api/auth/login').send({
        email: 'alice@example.com',
        password: 'WrongPassword!111',
        timestamp: '1999-01-01T00:00:00.000Z', // Client-supplied timestamp must be ignored
      });
      expect(badLogin.status).toBe(401);

      const logoutRes = await agent.post('/api/auth/logout');
      expect(logoutRes.status).toBe(200);

      expect(mockAuditLogs.map((e) => e.action)).toEqual([
        'LOGIN_SUCCESS',
        'LOGIN_FAILURE',
        'LOGOUT',
      ]);

      for (const entry of mockAuditLogs) {
        expect(entry.documentId).toBeNull();
        expect(entry.timestamp).toBeInstanceOf(Date);
        expect(entry.timestamp.getFullYear()).toBeGreaterThan(2020);
        const serialized = JSON.stringify(entry);
        expect(serialized).not.toContain('MySecret!Password9');
        expect(serialized).not.toContain('WrongPassword!111');
      }

      expect(mockAuditLogs[0].actorId).toBe(user.id);
      expect(mockAuditLogs[1].actorId).toBe(user.id);
      expect(mockAuditLogs[2].actorId).toBe(user.id);
    });

    test('produces exactly one audit event for upload, share, view, download, revoke, delete, and denied access', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice Owner',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob Viewer',
        email: 'bob@example.com',
      });
      const { agent: eveAgent } = await registerAndLogin(app, {
        name: 'Eve Outsider',
        email: 'eve@example.com',
      });

      mockAuditLogs.length = 0; // Focus strictly on document & share lifecycle counts

      const uploadRes = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'audit-target.pdf');
      expect(uploadRes.status).toBe(201);
      const docId = uploadRes.body.document.id;
      expect(mockAuditLogs.filter((e) => e.action === 'DOCUMENT_UPLOAD')).toHaveLength(1);

      const shareRes = await aliceAgent.post('/api/shares').send({
        documentId: docId,
        recipientEmail: 'bob@example.com',
        permission: 'download',
      });
      expect(shareRes.status).toBe(201);
      const shareId = shareRes.body.share.id;
      expect(mockAuditLogs.filter((e) => e.action === 'DOCUMENT_SHARE')).toHaveLength(1);

      const viewRes = await bobAgent.get(`/api/documents/${docId}/view`);
      expect(viewRes.status).toBe(200);
      expect(mockAuditLogs.filter((e) => e.action === 'DOCUMENT_VIEW')).toHaveLength(1);

      const downloadRes = await bobAgent.get(`/api/documents/${docId}/download`);
      expect(downloadRes.status).toBe(200);
      expect(mockAuditLogs.filter((e) => e.action === 'DOCUMENT_DOWNLOAD')).toHaveLength(1);

      // Denied attempt by Eve
      const deniedRes = await eveAgent.get(`/api/documents/${docId}/view`);
      expect(deniedRes.status).toBe(403);
      expect(mockAuditLogs.filter((e) => e.action === 'ACCESS_DENIED')).toHaveLength(1);

      const revokeRes = await aliceAgent.delete(`/api/shares/${shareId}`);
      expect(revokeRes.status).toBe(200);
      expect(mockAuditLogs.filter((e) => e.action === 'SHARE_REVOKE')).toHaveLength(1);

      const deleteRes = await aliceAgent.delete(`/api/documents/${docId}`);
      expect(deleteRes.status).toBe(200);
      expect(mockAuditLogs.filter((e) => e.action === 'DOCUMENT_DELETE')).toHaveLength(1);
    });
  });

  describe('Authorization & Append-Only Enforcement', () => {
    test('owner and server-verified admin can read/verify audit history; unauthorized users are rejected', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });
      const { agent: adminAgent } = await registerAndLogin(app, {
        name: 'Sec Admin',
        email: 'admin@example.com',
        role: 'admin',
      });

      const uploadRes = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'secrets.pdf');
      const docId = uploadRes.body.document.id;

      // Bob cannot read or verify Alice's document audit history (even spoofing admin header)
      const bobRead = await bobAgent
        .get(`/api/audit/${docId}`)
        .set('x-user-role', 'admin');
      expect(bobRead.status).toBe(403);

      const bobVerify = await bobAgent.get(`/api/audit/${docId}/verify`);
      expect(bobVerify.status).toBe(403);

      // Owner Alice can read and verify
      const aliceRead = await aliceAgent.get(`/api/audit/${docId}`);
      expect(aliceRead.status).toBe(200);
      expect(aliceRead.body.logs.length).toBeGreaterThanOrEqual(1);

      const aliceVerify = await aliceAgent.get(`/api/audit/${docId}/verify`);
      expect(aliceVerify.status).toBe(200);
      expect(aliceVerify.body.verification.valid).toBe(true);

      // Server-verified admin can read and verify
      const adminRead = await adminAgent.get(`/api/audit/${docId}`);
      expect(adminRead.status).toBe(200);
      const adminVerify = await adminAgent.get(`/api/audit/${docId}/verify`);
      expect(adminVerify.status).toBe(200);
      expect(adminVerify.body.verification.valid).toBe(true);
    });

    test('no update or delete audit API exists and Mongoose schema blocks mutations', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const uploadRes = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'immutable.pdf');
      const docId = uploadRes.body.document.id;

      expect((await aliceAgent.put(`/api/audit/${docId}`).send({ action: 'LOGOUT' })).status).toBe(404);
      expect((await aliceAgent.patch(`/api/audit/${docId}`).send({ action: 'LOGOUT' })).status).toBe(404);
      expect((await aliceAgent.delete(`/api/audit/${docId}`)).status).toBe(404);

      await expect(ActualAuditLogModel.updateOne({}, { $set: { action: 'LOGOUT' } })).rejects.toThrow(
        /append-only/i
      );
      await expect(ActualAuditLogModel.deleteOne({})).rejects.toThrow(/append-only/i);
    });
  });

  describe('Tamper Detection, Concurrency & Fail-Secure Behavior', () => {
    test('detects modified, deleted, reordered records and invalid HMAC secret', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const uploadRes = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'chain.pdf');
      const docId = uploadRes.body.document.id;
      await aliceAgent.get(`/api/documents/${docId}/view`);
      await aliceAgent.get(`/api/documents/${docId}/download`);

      // Baseline verification succeeds
      const okVerify = await aliceAgent.get(`/api/audit/${docId}/verify`);
      expect(okVerify.status).toBe(200);
      expect(okVerify.body.verification.valid).toBe(true);

      // 1. Modify an event's action
      const originalAction = mockAuditLogs[1].action;
      mockAuditLogs[1].action = 'DOCUMENT_DELETE';
      const modifiedVerify = await aliceAgent.get(`/api/audit/${docId}/verify`);
      expect(modifiedVerify.body.verification.valid).toBe(false);
      expect(modifiedVerify.body.verification.issues.some((i) => i.reason === 'HASH_MISMATCH')).toBe(true);
      mockAuditLogs[1].action = originalAction;

      // 2. Delete an event from the middle
      const deletedEvent = mockAuditLogs.splice(1, 1)[0];
      const deletedVerify = await aliceAgent.get(`/api/audit/${docId}/verify`);
      expect(deletedVerify.body.verification.valid).toBe(false);
      expect(
        deletedVerify.body.verification.issues.some(
          (i) => i.reason === 'SEQUENCE_GAP' || i.reason === 'BROKEN_PREVIOUS_HASH'
        )
      ).toBe(true);
      mockAuditLogs.splice(1, 0, deletedEvent);

      // 3. Reorder two events (swap sequence 2 and 3)
      const seq2 = mockAuditLogs[1];
      const seq3 = mockAuditLogs[2];
      const swappedChain = [mockAuditLogs[0], seq3, seq2, ...mockAuditLogs.slice(3)];
      const reorderedResult = verifyAuditChain(swappedChain);
      expect(reorderedResult.valid).toBe(false);
      expect(
        reorderedResult.issues.some(
          (i) => i.reason === 'SEQUENCE_GAP' || i.reason === 'BROKEN_PREVIOUS_HASH'
        )
      ).toBe(true);

      // 4. Verify with wrong HMAC secret fails
      const wrongSecretResult = verifyAuditChain(mockAuditLogs, 'wrong-hmac-secret-0000000000000000');
      expect(wrongSecretResult.valid).toBe(false);
      expect(wrongSecretResult.issues.every((i) => i.reason === 'HASH_MISMATCH')).toBe(true);
    });

    test('concurrent audit writes do not silently fork the hash chain', async () => {
      const actorId = new mongoose.Types.ObjectId().toString();
      const docId = new mongoose.Types.ObjectId().toString();

      await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          recordAuditEvent({
            actorId,
            action: 'DOCUMENT_VIEW',
            documentId: docId,
            details: { index: idx },
          })
        )
      );

      expect(mockAuditLogs).toHaveLength(10);
      expect(mockAuditLogs.map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      const prevHashes = new Set(mockAuditLogs.map((e) => e.previousHash));
      expect(prevHashes.size).toBe(10);

      const integrity = verifyAuditChain(mockAuditLogs);
      expect(integrity.valid).toBe(true);
    });

    test('audit failure aborts and rolls back protected operations (fail-secure)', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      // 1. Fail audit on upload -> GridFS and Document must be rolled back
      mockTestFlags.failNextAuditCreate = true;
      const failUpload = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'must-rollback.pdf');
      expect(failUpload.status).toBe(500);
      expect(mockDocuments.size).toBe(0);
      expect(mockGridFsFiles.size).toBe(0);

      // Succeed normal upload for remaining rollback checks
      const okUpload = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'persist.pdf');
      const docId = okUpload.body.document.id;

      // 2. Fail audit on share -> Share must be rolled back
      mockTestFlags.failNextAuditCreate = true;
      const failShare = await aliceAgent.post('/api/shares').send({
        documentId: docId,
        recipientEmail: 'bob@example.com',
        permission: 'view',
      });
      expect(failShare.status).toBe(500);
      expect(mockShares.size).toBe(0);

      // 3. Fail audit on view -> must not stream document
      mockTestFlags.failNextAuditCreate = true;
      const failView = await aliceAgent.get(`/api/documents/${docId}/view`);
      expect(failView.status).toBe(500);

      // 4. Fail audit on delete -> document and GridFS must remain intact
      mockTestFlags.failNextAuditCreate = true;
      const failDelete = await aliceAgent.delete(`/api/documents/${docId}`);
      expect(failDelete.status).toBe(500);
      expect(mockDocuments.size).toBe(1);
      expect(mockGridFsFiles.size).toBe(1);
    });
  });
});
