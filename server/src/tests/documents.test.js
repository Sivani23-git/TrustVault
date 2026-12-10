const mongoose = require('mongoose');
const request = require('supertest');
const session = require('express-session');

// Prefixed with "mock" so Jest's hoisted jest.mock() factories can reference them safely
const mockUsers = new Map();
const mockDocuments = new Map();
const mockGridFsFiles = new Map();
const mockAuditLogs = [];
const mockTestFlags = { failNextDocumentCreate: false };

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
      if (mockTestFlags.failNextDocumentCreate) {
        mockTestFlags.failNextDocumentCreate = false;
        throw new Error('Simulated metadata persistence failure');
      }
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
    ActualDocumentModel: actual.Document,
  };
});

jest.mock('../models/Share', () => {
  const actual = jest.requireActual('../models/Share');
  return {
    ...actual,
    Share: {
      async findOne() {
        return null;
      },
      async find() {
        return [];
      },
      async updateMany() {
        return { modifiedCount: 0 };
      },
    },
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
        const errStream = new Readable({
          read() {
            this.destroy(new Error(`File not found for id ${id}`));
          },
        });
        return errStream;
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
const { Document: DocumentModel, ActualDocumentModel } = require('../models/Document');
const {
  authorizeDocumentView,
  authorizeDocumentDownload,
  SHARE_PERMISSIONS,
} = require('../services/documentAuth.service');

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'ascii');
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_TXT_BUFFER = Buffer.from('Confidential TrustVault specification.\nLine 2.', 'utf8');
const VALID_DOCX_BUFFER = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('mock-zip-entry [Content_Types].xml word/document.xml', 'utf8'),
]);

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

async function registerAndLogin(app, { name, email, password = 'StrongPassword!123' }) {
  const client = await createCsrfClient(app);
  await client.post('/api/auth/register').send({ name, email, password });
  const loginRes = await client.post('/api/auth/login').send({ email, password });
  if (loginRes.body.csrfToken) {
    client.setToken(loginRes.body.csrfToken);
  }
  return { agent: client, user: loginRes.body.user };
}

describe('TrustVault Private Document Storage Module (Isolated GridFS/Model Mocks)', () => {
  let app;
  let store;

  beforeEach(() => {
    mockUsers.clear();
    mockDocuments.clear();
    mockGridFsFiles.clear();
    mockAuditLogs.length = 0;
    mockTestFlags.failNextDocumentCreate = false;

    store = new session.MemoryStore();
    app = createApp({
      session: { store },
      auth: { loginRateLimit: { limit: 30, windowMs: 60 * 1000 } },
    });
  });

  describe('Document Mongoose Schema', () => {
    test('defaults isPrivate to true and hides gridFsId & ownerId in toJSON', async () => {
      const ownerId = new mongoose.Types.ObjectId();
      const gridFsId = new mongoose.Types.ObjectId();
      const doc = new ActualDocumentModel({
        ownerId,
        originalName: 'report.pdf',
        storedName: 'uuid-report.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        gridFsId,
      });

      await expect(doc.validate()).resolves.toBeUndefined();
      expect(doc.isPrivate).toBe(true);

      const json = doc.toJSON();
      expect(json.gridFsId).toBeUndefined();
      expect(json.ownerId).toBeUndefined();
      expect(json.originalName).toBe('report.pdf');
    });
  });

  describe('Authentication & Authorization Boundaries', () => {
    test('rejects unauthenticated upload, list, and delete requests with 401', async () => {
      const anonClient = await createCsrfClient(app);
      const uploadRes = await anonClient
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'secret.pdf');
      expect(uploadRes.status).toBe(401);

      const listRes = await anonClient.get('/api/documents/owned');
      expect(listRes.status).toBe(401);

      const delRes = await anonClient.delete(`/api/documents/${new mongoose.Types.ObjectId()}`);
      expect(delRes.status).toBe(401);
    });
  });

  describe('POST /api/documents/upload', () => {
    test('uploads valid PDF, DOCX, TXT, and PNG documents privately to GridFS owned by req.user._id', async () => {
      const { agent: agentA, user: userA } = await registerAndLogin(app, {
        name: 'Alice Owner',
        email: 'alice@example.com',
      });
      const fakeOwnerId = new mongoose.Types.ObjectId().toString();

      const cases = [
        { buf: VALID_PDF_BUFFER, name: '../../evil/secret.pdf', mime: 'application/pdf' },
        {
          buf: VALID_DOCX_BUFFER,
          name: 'contract.docx',
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
        { buf: VALID_TXT_BUFFER, name: 'notes.txt', mime: 'text/plain' },
        { buf: VALID_PNG_BUFFER, name: 'diagram.png', mime: 'image/png' },
      ];

      for (const item of cases) {
        const res = await agentA
          .post('/api/documents/upload')
          .field('ownerId', fakeOwnerId) // attempt owner spoofing
          .attach('file', item.buf, { filename: item.name, contentType: 'application/octet-stream' });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.document.isPrivate).toBe(true);
        expect(res.body.document.mimeType).toBe(item.mime);
        expect(res.body.document.gridFsId).toBeUndefined();
        expect(res.body.document.storedName).not.toContain('..');
        expect(res.body.document.storedName).not.toBe(item.name);
      }

      expect(mockDocuments.size).toBe(4);
      expect(mockGridFsFiles.size).toBe(4);

      for (const storedDoc of mockDocuments.values()) {
        expect(storedDoc.ownerId).toBe(userA.id);
        expect(storedDoc.ownerId).not.toBe(fakeOwnerId);
        expect(storedDoc.isPrivate).toBe(true);
        expect(mockGridFsFiles.has(storedDoc.gridFsId)).toBe(true);
      }
    });

    test('enforces the 10 MB file size limit', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const oversizedPdf = Buffer.concat([
        VALID_PDF_BUFFER,
        Buffer.alloc(10 * 1024 * 1024 + 10, 0x41),
      ]);

      const res = await agent
        .post('/api/documents/upload')
        .attach('file', oversizedPdf, 'huge.pdf');

      expect(res.status).toBe(413);
      expect(res.body).toMatchObject({
        success: false,
        code: 'FILE_TOO_LARGE',
      });
      expect(mockDocuments.size).toBe(0);
      expect(mockGridFsFiles.size).toBe(0);
    });

    test('rejects unsupported file extensions and spoofed binary content', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      // Disallowed extension
      const exeRes = await agent
        .post('/api/documents/upload')
        .attach('file', Buffer.from('MZ\x90\x00binary'), 'payload.exe');
      expect(exeRes.status).toBe(400);
      expect(exeRes.body.code).toBe('UNSUPPORTED_FILE_TYPE');

      // PE/MZ executable disguised with .txt extension and text/plain MIME
      const spoofedTxtRes = await agent
        .post('/api/documents/upload')
        .attach('file', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]), {
          filename: 'fake.txt',
          contentType: 'text/plain',
        });
      expect(spoofedTxtRes.status).toBe(400);
      expect(spoofedTxtRes.body.code).toBe('UNSUPPORTED_FILE_TYPE');

      // PDF bytes disguised with .png extension
      const spoofedPngRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, {
          filename: 'not-a-png.png',
          contentType: 'image/png',
        });
      expect(spoofedPngRes.status).toBe(400);
      expect(spoofedPngRes.body.code).toBe('UNSUPPORTED_FILE_TYPE');

      expect(mockDocuments.size).toBe(0);
      expect(mockGridFsFiles.size).toBe(0);
    });

    test('cleans up uploaded GridFS file if metadata creation fails', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      mockTestFlags.failNextDocumentCreate = true;

      const res = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'rollback.pdf');

      expect(res.status).toBe(500);
      expect(mockDocuments.size).toBe(0);
      expect(mockGridFsFiles.size).toBe(0);
    });
  });

  describe('GET /api/documents/owned & DELETE /api/documents/:id', () => {
    test('lists only documents owned by the authenticated user without exposing GridFS IDs', async () => {
      const { agent: agentA } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: agentB } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      await agentA.post('/api/documents/upload').attach('file', VALID_PDF_BUFFER, 'alice-doc.pdf');
      await agentB.post('/api/documents/upload').attach('file', VALID_TXT_BUFFER, 'bob-secret.txt');

      const listARes = await agentA.get('/api/documents/owned');
      expect(listARes.status).toBe(200);
      expect(listARes.body.documents).toHaveLength(1);
      expect(listARes.body.documents[0].originalName).toBe('alice-doc.pdf');
      expect(listARes.body.documents[0].gridFsId).toBeUndefined();
      expect(listARes.body.documents[0].buffer).toBeUndefined();

      const listBRes = await agentB.get('/api/documents/owned');
      expect(listBRes.status).toBe(200);
      expect(listBRes.body.documents).toHaveLength(1);
      expect(listBRes.body.documents[0].originalName).toBe('bob-secret.txt');
    });

    test('prevents User A from deleting User B document and rejects invalid IDs', async () => {
      const { agent: agentA } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: agentB } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      const bobUpload = await agentB
        .post('/api/documents/upload')
        .attach('file', VALID_TXT_BUFFER, 'bob-only.txt');
      const bobDocId = bobUpload.body.document.id;

      // Invalid ObjectId
      const invalidIdRes = await agentA.delete('/api/documents/not-a-valid-id');
      expect(invalidIdRes.status).toBe(400);
      expect(invalidIdRes.body.code).toBe('INVALID_DOCUMENT_ID');

      // Cross-user deletion forbidden without leaking document details
      const crossDeleteRes = await agentA.delete(`/api/documents/${bobDocId}`);
      expect(crossDeleteRes.status).toBe(403);
      expect(crossDeleteRes.body.code).toBe('FORBIDDEN');
      expect(crossDeleteRes.body.message).not.toContain('bob-only.txt');

      // Bob's document and GridFS content remain intact
      expect(mockDocuments.size).toBe(1);
      expect(mockGridFsFiles.size).toBe(1);
    });

    test('allows the document owner to delete both metadata and GridFS file', async () => {
      const { agent: agentA } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const uploadRes = await agentA
        .post('/api/documents/upload')
        .attach('file', VALID_PNG_BUFFER, 'diagram.png');
      const docId = uploadRes.body.document.id;

      expect(mockDocuments.size).toBe(1);
      expect(mockGridFsFiles.size).toBe(1);

      const deleteRes = await agentA.delete(`/api/documents/${docId}`);
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body).toMatchObject({
        success: true,
        deletedId: docId,
      });

      expect(mockDocuments.size).toBe(0);
      expect(mockGridFsFiles.size).toBe(0);

      // Deleting again returns 404
      const secondDeleteRes = await agentA.delete(`/api/documents/${docId}`);
      expect(secondDeleteRes.status).toBe(404);
      expect(secondDeleteRes.body.code).toBe('DOCUMENT_NOT_FOUND');
    });
  });

  describe('GET /api/documents/:id/view & GET /api/documents/:id/download', () => {
    test('unauthenticated view and download requests return 401', async () => {
      const docId = new mongoose.Types.ObjectId().toString();

      const viewRes = await request(app).get(`/api/documents/${docId}/view`);
      expect(viewRes.status).toBe(401);

      const downloadRes = await request(app).get(`/api/documents/${docId}/download`);
      expect(downloadRes.status).toBe(401);
    });

    test('owner can view supported documents inline with safe headers', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const uploadRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'Q1 "Summary"; report.pdf');
      const docId = uploadRes.body.document.id;

      const viewRes = await agent
        .get(`/api/documents/${docId}/view`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(viewRes.status).toBe(200);
      expect(viewRes.headers['content-type']).toContain('application/pdf');
      expect(viewRes.headers['x-content-type-options']).toBe('nosniff');
      expect(viewRes.headers['cache-control']).toContain('no-store');
      expect(viewRes.headers['content-disposition']).toMatch(/^inline; filename="/);
      expect(viewRes.headers['content-disposition']).toContain("filename*=UTF-8''");
      expect(viewRes.body.equals(VALID_PDF_BUFFER)).toBe(true);
    });

    test('owner can download any owned document with attachment disposition and content-length', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const uploadRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_DOCX_BUFFER, 'contract.docx');
      const docId = uploadRes.body.document.id;

      const downloadRes = await agent
        .get(`/api/documents/${docId}/download`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(downloadRes.status).toBe(200);
      expect(downloadRes.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
      expect(downloadRes.headers['content-length']).toBe(String(VALID_DOCX_BUFFER.length));
      expect(downloadRes.headers['content-disposition']).toMatch(/^attachment; filename="contract\.docx"/);
      expect(downloadRes.body.equals(VALID_DOCX_BUFFER)).toBe(true);
    });

    test('unsupported inline formats (DOCX) are rejected on /view with 415', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const uploadRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_DOCX_BUFFER, 'agreement.docx');
      const docId = uploadRes.body.document.id;

      const viewRes = await agent.get(`/api/documents/${docId}/view`);
      expect(viewRes.status).toBe(415);
      expect(viewRes.body.code).toBe('UNSUPPORTED_INLINE_FORMAT');
    });

    test('non-owner cannot view or download an unshared document', async () => {
      const { agent: agentA } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { agent: agentB } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      const uploadRes = await agentA
        .post('/api/documents/upload')
        .attach('file', VALID_PNG_BUFFER, 'private-diagram.png');
      const docId = uploadRes.body.document.id;

      const viewRes = await agentB.get(`/api/documents/${docId}/view`);
      expect(viewRes.status).toBe(403);
      expect(viewRes.body.code).toBe('FORBIDDEN');
      expect(viewRes.body.message).not.toContain('private-diagram.png');

      const downloadRes = await agentB.get(`/api/documents/${docId}/download`);
      expect(downloadRes.status).toBe(403);
      expect(downloadRes.body.code).toBe('FORBIDDEN');
    });

    test('rejects invalid document IDs and handles missing GridFS files safely', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const invalidView = await agent.get('/api/documents/bad-id/view');
      expect(invalidView.status).toBe(400);
      expect(invalidView.body.code).toBe('INVALID_DOCUMENT_ID');

      const invalidDownload = await agent.get('/api/documents/bad-id/download');
      expect(invalidDownload.status).toBe(400);
      expect(invalidDownload.body.code).toBe('INVALID_DOCUMENT_ID');

      const uploadRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_TXT_BUFFER, 'orphaned.txt');
      const docId = uploadRes.body.document.id;

      // Simulate missing GridFS file while metadata still exists
      mockGridFsFiles.clear();

      const missingView = await agent.get(`/api/documents/${docId}/view`);
      expect(missingView.status).toBe(404);
      expect(missingView.body.code).toBe('FILE_NOT_FOUND');

      const missingDownload = await agent.get(`/api/documents/${docId}/download`);
      expect(missingDownload.status).toBe(404);
      expect(missingDownload.body.code).toBe('FILE_NOT_FOUND');
    });

    test('performs fresh authorization lookup on every request (no cached permissions)', async () => {
      const { agent } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });

      const uploadRes = await agent
        .post('/api/documents/upload')
        .attach('file', VALID_TXT_BUFFER, 'fresh-check.txt');
      const docId = uploadRes.body.document.id;

      const findByIdSpy = jest.spyOn(DocumentModel, 'findById');

      const firstView = await agent.get(`/api/documents/${docId}/view`);
      expect(firstView.status).toBe(200);

      const firstDownload = await agent.get(`/api/documents/${docId}/download`);
      expect(firstDownload.status).toBe(200);
      expect(findByIdSpy).toHaveBeenCalledTimes(2);

      // Removing document immediately revokes subsequent access without cache staleness
      mockDocuments.delete(docId);
      const afterDeleteView = await agent.get(`/api/documents/${docId}/view`);
      expect(afterDeleteView.status).toBe(404);
      expect(findByIdSpy).toHaveBeenCalledTimes(3);

      findByIdSpy.mockRestore();
    });

    test('authorization service enforces share rules: view share never authorizes download', async () => {
      const { agent: agentA } = await registerAndLogin(app, {
        name: 'Alice',
        email: 'alice@example.com',
      });
      const { user: userB } = await registerAndLogin(app, {
        name: 'Bob',
        email: 'bob@example.com',
      });

      const uploadRes = await agentA
        .post('/api/documents/upload')
        .attach('file', VALID_PDF_BUFFER, 'shared-soon.pdf');
      const docId = uploadRes.body.document.id;

      const viewOnlyShareLookup = async () => ({
        permission: SHARE_PERMISSIONS.VIEW,
        revoked: false,
      });

      const allowedView = await authorizeDocumentView({
        documentId: docId,
        userId: userB.id,
        findActiveShare: viewOnlyShareLookup,
      });
      expect(allowedView.accessLevel).toBe('view');

      await expect(
        authorizeDocumentDownload({
          documentId: docId,
          userId: userB.id,
          findActiveShare: viewOnlyShareLookup,
        })
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

      const downloadShareLookup = async () => ({
        permission: SHARE_PERMISSIONS.DOWNLOAD,
        revoked: false,
      });
      const allowedDownload = await authorizeDocumentDownload({
        documentId: docId,
        userId: userB.id,
        findActiveShare: downloadShareLookup,
      });
      expect(allowedDownload.accessLevel).toBe('download');

      // Revoked or expired shares must be denied
      await expect(
        authorizeDocumentView({
          documentId: docId,
          userId: userB.id,
          findActiveShare: async () => ({
            permission: SHARE_PERMISSIONS.DOWNLOAD,
            revoked: true,
          }),
        })
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    });
  });
});
