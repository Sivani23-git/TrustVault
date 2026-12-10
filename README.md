# TrustVault — Secure Document-Sharing Application

**TrustVault** is a security-first full-stack document-sharing application built for the **SNOVASYS Fresher Hiring Challenge 2026**. It combines server-side authentication, private MongoDB GridFS document storage, deny-by-default authorization with immediate share revocation, CSRF protection, and an append-only HMAC-SHA256 tamper-evident audit log.

---

## Architecture Overview

```text
trustvault/
├── client/                 # React 19 + Vite + Tailwind CSS v4 + React Router + Axios
│   ├── src/
│   │   ├── api/            # Axios client (credentials + in-memory CSRF), auth/docs/shares/audit APIs
│   │   ├── components/     # ProtectedRoute, Navbar, DocumentViewerModal, ShareModal, AuditHistory*
│   │   ├── context/        # AuthContext backed strictly by HTTP-only session cookies
│   │   ├── hooks/          # useAuth
│   │   ├── pages/          # HomePage, LoginPage, RegisterPage, VaultPage, SharedWithMePage, AuditPage
│   │   └── routes/         # AppRoutes
│   └── .env.example
├── server/                 # Node.js + Express 5 + Mongoose 9 + MongoDB GridFS
│   ├── src/
│   │   ├── config/         # env validation, MongoDB + GridFSBucket setup, connect-mongo sessions
│   │   ├── controllers/    # auth, health, document, share, audit controllers
│   │   ├── middleware/     # requireAuth, csrfProtection, Helmet/CORS, Multer memory upload, rateLimiter, errorHandler
│   │   ├── models/         # User, Document, Share, AuditLog (append-only)
│   │   ├── routes/         # /api/health, /api/auth, /api/documents, /api/shares, /api/audit
│   │   ├── services/       # auth, document, documentAuth, share, audit (HMAC-SHA256 chain)
│   │   ├── validators/     # auth, document (magic bytes + OOXML/UTF-8), share validators
│   │   └── tests/          # Jest + Supertest unit/API suites + live Atlas integration suite
│   ├── .env.example
│   └── jest.config.js
├── THREATS.md              # Threat model, mitigations, trust boundaries, and mapped tests
└── PROMPTS.md              # Engineering log of prompts, errors encountered, fixes, and test results
```

---

## Core Security Features

- **Authentication & Sessions:**
  - `bcrypt` password hashing (`BCRYPT_SALT_ROUNDS`, default `12`) with `passwordHash` hidden (`select: false`) and constant-time dummy hash check against user enumeration.
  - Server-side sessions persisted in MongoDB via `express-session` + `connect-mongo` using `httpOnly`, `sameSite: 'lax'`, and `secure` (in production) cookies.
  - Session ID regeneration (`req.session.regenerate`) and CSRF token rotation on login; no tokens or session IDs stored in `localStorage` or `sessionStorage`.
  - Rate limiting on login and registration endpoints via `express-rate-limit`.
- **CSRF Protection:**
  - `GET /api/auth/csrf-token` issues a session-bound token stored in memory on the frontend (`Axios` interceptor) and validated with `crypto.timingSafeEqual` plus `Origin`/`Referer` checks on all `POST`, `PUT`, `PATCH`, and `DELETE` requests.
- **Private GridFS Document Storage & Streaming:**
  - Uploads use `multer.memoryStorage()` (10 MB configurable limit) and stream into private MongoDB `GridFSBucket` — no public upload folder, `express.static`, or permanent public URLs exist.
  - Server-side magic-byte and content validation for PDF, DOCX, TXT, and PNG with UUID `storedName` generation.
  - Hardened inline/attachment streaming (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, RFC 6266/5987 `Content-Disposition`, `415` rejection for inline DOCX rendering).
- **Authorization, Sharing & Immediate Revocation:**
  - Centralized `documentAuth.service.js` performs fresh MongoDB `Document` and `Share` lookups on every request (deny-by-default; `view` permission never authorizes `download`).
  - Partial unique index `{ documentId: 1, sharedWith: 1 }` (`revokedAt: null`) prevents duplicate active shares while preserving revoked records.
  - Revoking a share or deleting a document stamps `revokedAt` immediately; document deletion revokes active shares and deletes metadata inside a MongoDB replica-set transaction before removing GridFS data.
- **Tamper-Evident Append-Only Audit Log:**
  - Records `LOGIN_SUCCESS`, `LOGIN_FAILURE`, `LOGOUT`, `DOCUMENT_UPLOAD`, `DOCUMENT_DELETE`, `DOCUMENT_VIEW`, `DOCUMENT_DOWNLOAD`, `DOCUMENT_SHARE`, `SHARE_REVOKE`, and `ACCESS_DENIED`.
  - Linear hash chain linking monotonic `sequence`, `previousHash`, server `timestamp`, canonicalized sanitized `details`, and HMAC-SHA256 (`AUDIT_HMAC_SECRET`).
  - Concurrency-safe writes (in-process serialization, replica-set transactions, unique `sequence` and `previousHash` indexes) and fail-secure rollbacks if audit persistence fails.
  - `GET /api/audit/:documentId` and `GET /api/audit/:documentId/verify` restricted strictly to document owners and server-verified admins.

---

## Environment Variables

Copy `server/.env.example` to `server/.env` and configure locally (never commit `.env`):

| Variable | Required | Description |
| :--- | :---: | :--- |
| `MONGODB_URI` | Yes | MongoDB Atlas replica-set connection string targeting `trustvault` |
| `SESSION_SECRET` | Yes | Cryptographically random string (min 32 chars) |
| `AUDIT_HMAC_SECRET` | Yes | Distinct cryptographically random HMAC-SHA256 secret (min 32 chars) |
| `MONGODB_TEST_URI` | Tests | Separate MongoDB Atlas replica-set URI targeting `trustvault_test` (must include `test` in DB name) |
| `PORT` | No | Backend port (default `5000`) |
| `CLIENT_URL` | No | Allowed frontend origin(s) for CORS & CSRF validation (default `http://localhost:5173`) |
| `TRUST_PROXY` | No | Express proxy trust (`false` default; set e.g. `1` only behind a trusted reverse proxy) |
| `SERVE_CLIENT` | No | Set `true` to serve `client/dist` from Express on the same origin outside `NODE_ENV=production` |
| `BCRYPT_SALT_ROUNDS` | No | Bcrypt cost factor (min `10`, default `12`) |
| `MAX_FILE_SIZE_BYTES` | No | Max upload size in bytes (default `10485760` / 10 MB) |

Generate strong secrets locally:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## Setup & Running Locally

1. **Install dependencies:**
   ```powershell
   cd server; npm install
   cd ..\client; npm install
   ```

2. **Start backend (`server/`):**
   ```powershell
   cd server
   npm run dev
   ```

3. **Start frontend (`client/`):**
   ```powershell
   cd client
   npm run dev
   ```
   Open `http://localhost:5173` (Vite proxies `/api` requests to `http://localhost:5000`).

4. **Production same-origin build:**
   ```powershell
   cd client; npm run build
   cd ..\server; $env:NODE_ENV="production"; npm start
   ```

---

## Testing & Verification

- **Run full backend Jest suite (unit/API + live Atlas integration when `MONGODB_TEST_URI` is set):**
  ```powershell
  cd server
  npm test
  ```
- **Run live MongoDB Atlas integration tests only (requires `MONGODB_TEST_URI` targeting a dedicated test DB):**
  ```powershell
  cd server
  npm run test:integration
  ```
- **Run frontend lint and production build:**
  ```powershell
  cd client
  npm run lint
  npm run build
  ```

---

## Documentation

- [THREATS.md](./THREATS.md) — Threat model, mitigations, mapped automated tests, and HMAC trust-boundary analysis.
- [PROMPTS.md](./PROMPTS.md) — Prompt, implementation, error-resolution, and verification log.
