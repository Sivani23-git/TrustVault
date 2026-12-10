const mongoose = require('mongoose');
const request = require('supertest');
const session = require('express-session');

// Prefixed with "mock" so Jest's hoisted jest.mock() factories can reference them safely
const mockUsers = new Map();
const mockDocuments = new Map();
const mockShares = new Map();
const mockGridFsFiles = new Map();
const mockAuditLogs = [];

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
      for (const existing of mockShares.values()) {
        if (
          String(existing.documentId) === String(documentId) &&
          String(existing.sharedWith) === String(sharedWith) &&
          existing.revokedAt === null &&
          revokedAt === null
        ) {
          const dupErr = new Error('Duplicate active share');
          dupErr.code = 11000;
          throw dupErr;
        }
      }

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
    ActualShareModel: actual.Share,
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
                const u = mockUsers.get(String(copy.actorId));
                copy.actorId = u ? { _id: u._id, name: u.name, email: u.email } : null;
              }
              return copy;
            });
            return results.sort((a, b) => (a.sequence - b.sequence) * dir);
          },
        };
        return query;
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
const { Share: ShareModel, ActualShareModel } = require('../models/Share');

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'ascii');
const VALID_TXT_BUFFER = Buffer.from('Shared TrustVault document contents.', 'utf8');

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

async function uploadPdf(agent, filename = 'confidential.pdf') {
  const res = await agent
    .post('/api/documents/upload')
    .attach('file', VALID_PDF_BUFFER, filename);
  return res.body.document;
}

describe('TrustVault Document Sharing & Revocation Module', () => {
  let app;
  let store;

  beforeEach(() => {
    mockUsers.clear();
    mockDocuments.clear();
    mockShares.clear();
    mockGridFsFiles.clear();
    mockAuditLogs.length = 0;

    store = new session.MemoryStore();
    app = createApp({
      session: { store },
      auth: { loginRateLimit: { limit: 50, windowMs: 60 * 1000 } },
    });
  });

  describe('Share Mongoose Schema', () => {
    test('validates references, enum permission, default revokedAt=null, and rejects self-sharing', async () => {
      const ownerId = new mongoose.Types.ObjectId();
      const recipientId = new mongoose.Types.ObjectId();
      const documentId = new mongoose.Types.ObjectId();

      const validShare = new ActualShareModel({
        documentId,
        ownerId,
        sharedWith: recipientId,
        permission: 'view',
      });
      await expect(validShare.validate()).resolves.toBeUndefined();
      expect(validShare.revokedAt).toBeNull();

      const selfShare = new ActualShareModel({
        documentId,
        ownerId,
        sharedWith: ownerId,
        permission: 'download',
      });
      await expect(selfShare.validate()).rejects.toThrow(/yourself/i);

      const invalidPerm = new ActualShareModel({
        documentId,
        ownerId,
        sharedWith: recipientId,
        permission: 'admin',
      });
      await expect(invalidPerm.validate()).rejects.toThrow(/view or download/i);
    });
  });

  describe('POST /api/shares & GET /api/shares/document/:documentId', () => {
    test('rejects unauthenticated share creation, listing, revocation, and shared listing with 401', async () => {
      const someId = new mongoose.Types.ObjectId().toString();
      const anonClient = await createCsrfClient(app);

      expect((await anonClient.post('/api/shares').send({})).status).toBe(401);
      expect((await anonClient.get(`/api/shares/document/${someId}`)).status).toBe(401);
      expect((await anonClient.delete(`/api/shares/${someId}`)).status).toBe(401);
      expect((await anonClient.get('/api/documents/shared')).status).toBe(401);
    });

    test('owner can share their document and list shares without exposing sensitive fields', async () => {
      const { agent: aliceAgent, user: alice } = await registerAndLogin(app, {
        name: 'Alice Owner',
        email: 'alice@example.com',
      });
      const { user: bob } = await registerAndLogin(app, {
        name: 'Bob Recipient',
        email: 'bob@example.com',
      });
      const doc = await uploadPdf(aliceAgent, 'roadmap.pdf');

      const shareRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'BOB@EXAMPLE.COM',
        ownerId: bob.id, // Attempt owner spoofing; must be ignored
        permission: 'view',
      });

      expect(shareRes.status).toBe(201);
      expect(shareRes.body.success).toBe(true);
      expect(shareRes.body.share).toMatchObject({
        documentId: doc.id,
        permission: 'view',
        revokedAt: null,
        recipient: {
          id: bob.id,
          name: 'Bob Recipient',
          email: 'bob@example.com',
        },
      });
      expect(shareRes.body.share.recipient.passwordHash).toBeUndefined();

      const storedShare = Array.from(mockShares.values())[0];
      expect(storedShare.ownerId).toBe(alice.id);

      const listRes = await aliceAgent.get(`/api/shares/document/${doc.id}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.shares).toHaveLength(1);
      expect(listRes.body.shares[0].recipient).toEqual({
        id: bob.id,
        name: 'Bob Recipient',
        email: 'bob@example.com',
      });
      expect(listRes.body.shares[0].gridFsId).toBeUndefined();
    });

    test('non-owner cannot share or list shares for another user document', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });
      await registerAndLogin(app, {
        name: 'Charlie',
        email: 'charlie@example.com',
      });

      const doc = await uploadPdf(aliceAgent);

      const shareRes = await bobAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'charlie@example.com',
        permission: 'view',
      });
      expect(shareRes.status).toBe(403);
      expect(shareRes.body.code).toBe('FORBIDDEN');

      const listRes = await bobAgent.get(`/api/shares/document/${doc.id}`);
      expect(listRes.status).toBe(403);
      expect(listRes.body.code).toBe('FORBIDDEN');
    });

    test('rejects self-sharing, invalid permissions, unknown recipients, and duplicate active shares', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      const doc = await uploadPdf(aliceAgent);

      // Self-share
      const selfRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'alice@example.com',
        permission: 'view',
      });
      expect(selfRes.status).toBe(400);
      expect(selfRes.body.code).toBe('SELF_SHARE_NOT_ALLOWED');

      // Invalid permission
      const badPermRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'edit',
      });
      expect(badPermRes.status).toBe(400);
      expect(badPermRes.body.code).toBe('INVALID_PERMISSION');

      // Unknown recipient
      const unknownRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'ghost@example.com',
        permission: 'view',
      });
      expect(unknownRes.status).toBe(404);
      expect(unknownRes.body.code).toBe('RECIPIENT_NOT_FOUND');

      // First valid share succeeds
      const okRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'view',
      });
      expect(okRes.status).toBe(201);

      // Duplicate active share rejected
      const dupRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'download',
      });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.code).toBe('DUPLICATE_SHARE');
    });
  });

  describe('Permission Enforcement, Revocation & GET /api/documents/shared', () => {
    test('recipient with view permission can view but cannot download; download permission grants both', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });
      const { agent: charlieAgent } = await registerAndLogin(app, {
        name: 'Charlie',
        email: 'charlie@example.com',
      });

      const doc = await uploadPdf(aliceAgent, 'policy.pdf');

      // Share with Bob (view only) and Charlie (download)
      await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'view',
      });
      await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'charlie@example.com',
        permission: 'download',
      });

      // Bob can view, CANNOT download
      const bobView = await bobAgent.get(`/api/documents/${doc.id}/view`);
      expect(bobView.status).toBe(200);
      const bobDownload = await bobAgent.get(`/api/documents/${doc.id}/download`);
      expect(bobDownload.status).toBe(403);
      expect(bobDownload.body.code).toBe('FORBIDDEN');

      // Charlie can both view and download
      const charlieView = await charlieAgent.get(`/api/documents/${doc.id}/view`);
      expect(charlieView.status).toBe(200);
      const charlieDownload = await charlieAgent.get(`/api/documents/${doc.id}/download`);
      expect(charlieDownload.status).toBe(200);
    });

    test('revocation takes effect on the very next request, preserves audit record, and owner retains access', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });
      const { agent: eveAgent } = await registerAndLogin(app, {
        name: 'Eve',
        email: 'eve@example.com',
      });

      const doc = await uploadPdf(aliceAgent, 'sensitive.pdf');

      const createRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'download',
      });
      const shareId = createRes.body.share.id;

      // Unrelated user Eve cannot revoke Alice's share
      const eveRevoke = await eveAgent.delete(`/api/shares/${shareId}`);
      expect(eveRevoke.status).toBe(403);
      expect(eveRevoke.body.code).toBe('FORBIDDEN');

      // Bob currently has access via exact document endpoints (fresh Share lookup per request)
      const shareFindOneSpy = jest.spyOn(ShareModel, 'findOne');
      const preRevokeViewUrl = `/api/documents/${doc.id}/view`;
      const preRevokeDownloadUrl = `/api/documents/${doc.id}/download`;
      expect((await bobAgent.get(preRevokeViewUrl)).status).toBe(200);
      expect((await bobAgent.get(preRevokeDownloadUrl)).status).toBe(200);
      expect(shareFindOneSpy).toHaveBeenCalledTimes(2);

      // Owner revokes the share
      const revokeRes = await aliceAgent.delete(`/api/shares/${shareId}`);
      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.share.revokedAt).toBeTruthy();

      // Share record is NOT deleted; revokedAt timestamp is stamped
      const storedShare = mockShares.get(shareId);
      expect(storedShare).toBeDefined();
      expect(storedShare.revokedAt).toBeInstanceOf(Date);

      // Revoking an already-revoked share is rejected
      const secondRevoke = await aliceAgent.delete(`/api/shares/${shareId}`);
      expect(secondRevoke.status).toBe(400);
      expect(secondRevoke.body.code).toBe('SHARE_ALREADY_REVOKED');

      // Bob's VERY NEXT request using old document URLs is immediately rejected (fresh lookup)
      const postRevokeView = await bobAgent.get(preRevokeViewUrl);
      expect(postRevokeView.status).toBe(403);
      const postRevokeDownload = await bobAgent.get(preRevokeDownloadUrl);
      expect(postRevokeDownload.status).toBe(403);
      expect(shareFindOneSpy).toHaveBeenCalledTimes(4);
      shareFindOneSpy.mockRestore();

      // Owner retains full access after revoking
      expect((await aliceAgent.get(preRevokeViewUrl)).status).toBe(200);
      expect((await aliceAgent.get(preRevokeDownloadUrl)).status).toBe(200);

      // Owner can re-share later after revocation
      const reshareRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'view',
      });
      expect(reshareRes.status).toBe(201);
    });

    test('GET /api/documents/shared returns only actively shared documents for the user without GridFS IDs', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice Owner',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob Viewer',
        email: 'bob@example.com',
      });
      const { agent: charlieAgent } = await registerAndLogin(app, {
        name: 'Charlie',
        email: 'charlie@example.com',
      });

      const doc1 = await uploadPdf(aliceAgent, 'for-bob.pdf');
      const txtRes = await aliceAgent
        .post('/api/documents/upload')
        .attach('file', VALID_TXT_BUFFER, 'for-charlie-only.txt');
      const doc2 = txtRes.body.document;

      const bobShareRes = await aliceAgent.post('/api/shares').send({
        documentId: doc1.id,
        recipientEmail: 'bob@example.com',
        permission: 'view',
      });
      await aliceAgent.post('/api/shares').send({
        documentId: doc2.id,
        recipientEmail: 'charlie@example.com',
        permission: 'download',
      });

      const bobShared = await bobAgent.get('/api/documents/shared');
      expect(bobShared.status).toBe(200);
      expect(bobShared.body.documents).toHaveLength(1);
      expect(bobShared.body.documents[0]).toMatchObject({
        shareId: bobShareRes.body.share.id,
        permission: 'view',
        owner: {
          name: 'Alice Owner',
          email: 'alice@example.com',
        },
        document: {
          id: doc1.id,
          originalName: 'for-bob.pdf',
        },
      });
      expect(bobShared.body.documents[0].document.gridFsId).toBeUndefined();

      const charlieShared = await charlieAgent.get('/api/documents/shared');
      expect(charlieShared.status).toBe(200);
      expect(charlieShared.body.documents).toHaveLength(1);
      expect(charlieShared.body.documents[0].document.id).toBe(doc2.id);

      // Revoke Bob's share -> immediately disappears from GET /api/documents/shared
      await aliceAgent.delete(`/api/shares/${bobShareRes.body.share.id}`);
      const bobSharedAfterRevoke = await bobAgent.get('/api/documents/shared');
      expect(bobSharedAfterRevoke.status).toBe(200);
      expect(bobSharedAfterRevoke.body.documents).toHaveLength(0);
    });

    test('deleting a shared document revokes all active shares, preserves history, blocks recipients, and preserves admin audit trail', async () => {
      const { agent: aliceAgent } = await registerAndLogin(app, {
        name: 'Alice Owner',
        email: 'alice@example.com',
      });
      const { agent: bobAgent } = await registerAndLogin(app, {
        name: 'Bob Viewer',
        email: 'bob@example.com',
      });
      const { agent: adminAgent } = await registerAndLogin(app, {
        name: 'Sec Admin',
        email: 'admin@example.com',
        role: 'admin',
      });

      const doc = await uploadPdf(aliceAgent, 'cleanup-target.pdf');
      const shareRes = await aliceAgent.post('/api/shares').send({
        documentId: doc.id,
        recipientEmail: 'bob@example.com',
        permission: 'download',
      });
      const shareId = shareRes.body.share.id;

      // Bob can access before deletion
      expect((await bobAgent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
      expect((await bobAgent.get('/api/documents/shared')).body.documents).toHaveLength(1);

      // Alice deletes the document
      const deleteRes = await aliceAgent.delete(`/api/documents/${doc.id}`);
      expect(deleteRes.status).toBe(200);

      // Historical share record is preserved with revokedAt stamped
      const storedShare = mockShares.get(shareId);
      expect(storedShare).toBeDefined();
      expect(storedShare.revokedAt).toBeInstanceOf(Date);

      // Bob loses access immediately
      expect((await bobAgent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);
      expect((await bobAgent.get('/api/documents/shared')).body.documents).toHaveLength(0);

      // Admin can still access and verify audit history for deleted document
      const adminAudit = await adminAgent.get(`/api/audit/${doc.id}`);
      expect(adminAudit.status).toBe(200);
      expect(adminAudit.body.logs.some((e) => e.action === 'DOCUMENT_DELETE')).toBe(true);
    });
  });
});
