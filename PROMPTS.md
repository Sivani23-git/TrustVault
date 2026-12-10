# TrustVault AI Engineering Log (`PROMPTS.md`)

This log records the prompts, AI-assisted implementation steps, actual errors encountered during verification, corrections applied, and verified test/build results for **TrustVault**.

---

## Phase 1: Project Initialization & Baseline Security

### Prompt Summary
Initialize a full-stack TrustVault project with separate `client/` (React + Vite + Tailwind CSS + React Router + Axios + Lucide React) and `server/` (Node.js + Express + Mongoose + GridFS + bcrypt + `express-session` + `connect-mongo` + Helmet + Jest + Supertest), including `.env.example`, `.gitignore`, centralized error handling, and `GET /api/health`.

### Key Changes
- Scaffolded `client/` via `create-vite` and initialized `server/` with Express 5, Mongoose 9, `connect-mongo` 6, `helmet` 9, `bcrypt` 6, `jest` 30, and `supertest` 7.
- Configured Tailwind CSS (`@tailwindcss/vite`), Vite `/api` proxy, `axiosClient.js` (`withCredentials: true`), `env.js` fail-fast validation, `db.js` (`GridFSBucket` initialization), `session.js`, `security.js`, `errorHandler.js`, and `health.test.js`.

### Real Errors & Corrections
1. **`connect-mongo@6.0.0` CommonJS export difference:** Checking `require('connect-mongo')` at runtime showed `{ MongoStore, default }` instead of `MongoStore.create` directly on the root export. Imported `{ MongoStore } = require('connect-mongo')`.
2. **`oxlint` `react(set-state-in-effect)` warning in `HomePage.jsx`:** Calling `setHealth` synchronously inside a helper invoked from `useEffect` triggered a lint warning. Moved the async `axiosClient.get('/health')` promise chain directly inside `useEffect` with an `active` cleanup flag.

### Verification
- `server`: `npm test` — 1 suite, 5/5 tests passed.
- `client`: `npm run lint` — 0 warnings, 0 errors; `npm run build` — succeeded.

---

## Phase 2: Authentication Module

### Prompt Summary
Implement `User` model (`name`, lowercase unique `email`, `passwordHash`, `role`, timestamps), `POST /api/auth/register`, `POST /api/auth/login` (with session regeneration, `userId`-only session storage, and rate limiting), `POST /api/auth/logout`, `GET /api/auth/me`, reusable `requireAuth`, React `AuthContext` + `LoginPage` + `RegisterPage` + logout, and Jest + Supertest tests.

### Key Changes
- Added `User.js`, `auth.validator.js`, `auth.service.js`, `auth.controller.js`, `auth.routes.js`, `requireAuth.js`, `rateLimiter.js` (`express-rate-limit`), and `auth.test.js`.
- Added `AuthContext.jsx`, `useAuth.js`, `ProtectedRoute.jsx`, and connected `LoginPage.jsx`, `RegisterPage.jsx`, `Navbar.jsx`, and `VaultPage.jsx`.

### Real Errors & Corrections
1. **Jest hoisted `jest.mock()` scope `ReferenceError`:** In `auth.test.js`, `jest.mock('../models/User')` referenced helper `makeQuery` defined outside the factory. Moved `makeQuery` and `stripPrivateFields` inside the factory and prefixed the shared map `mockUsers`.
2. **Mongoose 9 `validateSync()` deprecation warning:** `doc.validateSync()` emitted a deprecation warning; switched schema tests to `await doc.validate()`.
3. **`oxlint` `react(only-export-components)` & Windows case-insensitive Vite collision:** Moving `AuthContext` to `authContext.js` collided with `AuthContext.jsx` on Windows (`[MISSING_EXPORT] "AuthProvider" is not exported by "src/context/AuthContext.js"`). Renamed the context instance file to `authContextInstance.js`.

### Verification
- `server`: `npm test` — 2 suites, 17/17 tests passed.
- `client`: `npm run lint` — 0 warnings, 0 errors; `npm run build` — succeeded.

---

## Phase 3: Private Document Upload, Listing & Owner Deletion

### Prompt Summary
Implement `Document` model, `POST /api/documents/upload` (Multer + GridFS + 10 MB limit + magic-byte validation + rollback on metadata failure), `GET /api/documents/owned` (omitting `gridFsId`), `DELETE /api/documents/:id` (owner-only), `VaultPage` upload/list/delete UI, and tests.

### Key Changes
- Installed `multer` (`memoryStorage`), created `Document.js`, `document.validator.js`, `upload.js`, `document.service.js`, `document.controller.js`, `document.routes.js`, and `documents.test.js`.
- Updated `requireAuth.js` to include `_id` on `req.user`, `errorHandler.js` for `MulterError` (`413 FILE_TOO_LARGE`), `axiosClient.js` for `FormData` headers, `documentsApi.js`, and `VaultPage.jsx`.

### Real Errors & Corrections
1. **Jest hoisted `jest.mock()` `ReferenceError: Invalid variable access: Writable`:** In `documents.test.js`, `Writable` was imported at top level and used inside `jest.mock('../config/db')`. Moved `require('stream')` inside the mock factory.

### Verification
- `server`: `npm test` — 3 suites, 26/26 tests passed.
- `client`: `npm run lint` — 0 warnings, 0 errors; `npm run build` — succeeded.

---

## Phase 4: Secure Document Viewing, Downloading & Centralized Authorization

### Prompt Summary
Implement `GET /api/documents/:id/view` (`inline`, `X-Content-Type-Options: nosniff`, supported formats only), `GET /api/documents/:id/download` (`attachment`, `Content-Length`), centralized deny-by-default `documentAuth.service.js` prepared for `view`/`download` shares, `VaultPage` View/Download modal preview, and security tests.

### Key Changes
- Created `documentAuth.service.js`, updated `document.service.js` (`getAuthorizedDocumentStream`, `buildContentDisposition`, `INLINE_VIEWABLE_MIME_TYPES`), `document.controller.js`, `document.routes.js`, `axiosClient.js` (JSON parsing for `Blob` errors), `documentsApi.js`, `DocumentViewerModal.jsx`, `VaultPage.jsx`, and `documents.test.js`.

### Verification
- `server`: `npm test` — 3 suites, 34/34 tests passed.
- `client`: `npm run lint` — 0 warnings, 0 errors; `npm run build` — succeeded.

---

## Phase 5: Document Sharing & Immediate Revocation

### Prompt Summary
Implement `Share` model, `POST /api/shares`, `GET /api/shares/document/:documentId`, `DELETE /api/shares/:shareId` (stamping `revokedAt` without deleting), live `Share.findOne` lookup in `documentAuth.service.js`, `GET /api/documents/shared`, React `ShareModal` and `SharedWithMePage`, security tests, and subsequent verification/hardening.

### Key Changes
- Created `Share.js`, `share.validator.js`, `share.service.js`, `share.controller.js`, `share.routes.js`, and `shares.test.js`.
- Connected `defaultFindActiveShare` in `documentAuth.service.js` to query `Share.findOne({ documentId, sharedWith: userId, revokedAt: null })` on every request; added `GET /api/documents/shared`.
- Added `sharesApi.js`, `ShareModal.jsx`, `SharedWithMePage.jsx`, and updated `Navbar.jsx`, `AppRoutes.jsx`, `VaultPage.jsx`, and `DocumentViewerModal.jsx`.
- Follow-up audit hardened `toSafeShare` and `ShareModal.jsx` against null recipient references and added explicit `401` and `Share.findOne` spy assertions in `shares.test.js`.

### Real Corrections Noted
- Previous milestone report misstated `auth.test.js` / `shares.test.js` breakdown informally while reporting the 42 total; verified exact counts in Phase 6 using `npx jest --runInBand --verbose`.

### Verification
- `server`: `npm test` — 4 suites, 42/42 tests passed.
- `client`: `npm run lint` — 0 warnings, 0 errors; `npm run build` — succeeded.

---

## Phase 6: Tamper-Evident Audit Logging & Documentation

### Prompt Summary
Implement append-only `AuditLog` model, HMAC-SHA256 hash-chained `audit.service.js` with `AUDIT_HMAC_SECRET`, concurrency-safe writes, fail-secure integration across auth/documents/shares, `GET /api/audit/:documentId` and `GET /api/audit/:documentId/verify`, React Audit History UI & integrity verification control, automated audit/tamper tests, `THREATS.md`, and `PROMPTS.md`.

### Key Changes
- Added `AUDIT_HMAC_SECRET` handling in `env.js` and `.env.example`, `AuditLog.js` (append-only hooks, unique `sequence` and `previousHash` indexes), `audit.service.js`, `audit.controller.js`, `audit.routes.js`, and mounted `/api/audit` in `routes/index.js`.
- Integrated fail-secure `recordAuditEvent` into `auth.service.js`, `auth.controller.js`, `documentAuth.service.js`, `document.service.js`, and `share.service.js` with rollback on upload, share, revoke, login, and stream abortion before response headers on view/download.
- Created `auditApi.js`, `AuditHistoryPanel.jsx`, `AuditHistoryModal.jsx`, `AuditPage.jsx`, and wired them into `VaultPage.jsx` and `AppRoutes.jsx`.
- Created `server/src/tests/audit.test.js`, updated mocks in `auth.test.js`, `documents.test.js`, and `shares.test.js`, and wrote `THREATS.md` and `PROMPTS.md`.

### Verification Results (Current)
- **Backend (`npx jest --runInBand --verbose` in `server/`):** **5 test suites passed, 49/49 tests passed** (`86.107 s`):
  - `src/tests/audit.test.js`: 7 passed
  - `src/tests/documents.test.js`: 17 passed
  - `src/tests/shares.test.js`: 8 passed
  - `src/tests/auth.test.js`: 12 passed
  - `src/tests/health.test.js`: 5 passed
  *(Executed against isolated in-memory mocks for MongoDB collections, GridFSBucket, and express-session MemoryStore rather than a live MongoDB Atlas instance, while exercising real Express routes, Mongoose schema validations, bcrypt, Multer, Helmet, HMAC-SHA256 chaining, and authorization logic.)*
- **Frontend (`npm run lint` in `client/`):** `oxlint` passed with **0 warnings and 0 errors** across 24 files.
- **Frontend (`npm run build` in `client/`):** `vite build` succeeded in **970 ms** (`2298 modules transformed`).

---

## Phase 7: Production-Readiness & Security-Hardening Pass

### Prompt Summary
Perform a pre-deployment production-readiness and security-hardening pass: add real MongoDB Atlas integration tests (`MONGODB_TEST_URI`, no mocks, skip explicitly if unset), implement session-bound CSRF protection + Origin/Referer validation + Axios integration, fix document deletion to revoke active shares while preserving share history & admin audit access, review all security controls, harden production configuration (`TRUST_PROXY`, same-origin SPA serving with scoped Helmet CSP), and update `THREATS.md` and `PROMPTS.md`.

### Key Changes
- **CSRF Protection:** Created `server/src/middleware/csrf.js` (`ensureCsrfToken`, `rotateCsrfToken`, `csrfProtection` validating `Origin`/`Referer` and timing-safe `X-CSRF-Token` on `POST`/`PUT`/`PATCH`/`DELETE`), added `GET /api/auth/csrf-token`, rotated token on login, updated CORS `allowedHeaders` (`X-CSRF-Token`), and integrated in-memory CSRF token management + automatic retry on stale token into `client/src/api/axiosClient.js` and `AuthContext.jsx`.
- **Document Deletion & Share Cleanup:** Updated `deleteOwnedDocument` in `server/src/services/document.service.js` to record `DOCUMENT_DELETE`, revoke all active shares (`Share.updateMany` setting `revokedAt`, preserving historical records) and delete `Document` metadata transactionally (with standalone fallback) before removing the GridFS object.
- **Production Hardening:** Added explicit `TRUST_PROXY` parsing (default `false`), `createRegisterRateLimiter` on `POST /api/auth/register`, `SERVE_CLIENT` / production same-origin `client/dist` SPA serving with `getSpaSecurityMiddleware()` (allowing `blob:` URLs for PDF/PNG modal previews while keeping `defaultSrc: ["'none'"]` on `/api`), credential sanitization on MongoDB connection/startup error logs (`db.js`, `server.js`), and standalone rollback guard in `deleteOwnedDocument`.
- **Live Integration Suite:** Created `server/src/tests/integration/mongo.integration.test.js` (skipped cleanly when `MONGODB_TEST_URI` is unset) and added `"test:integration"` to `server/package.json`.

### Real Errors & Corrections
1. **`shares.test.js` `MockAuditLog.find` missing:** The new deletion cleanup test verified that an authorized admin can read `GET /api/audit/:documentId` after document deletion, which failed with HTTP `500` because `MockAuditLog` in `shares.test.js` lacked `.find(...).populate(...).sort(...)`. Added `MockAuditLog.find` to `shares.test.js` and re-ran the full suite.

### Verification Results (Current)
- **Backend (`npx jest --runInBand --verbose` in `server/`):** **5 suites passed, 1 suite skipped (5 of 6 total), 53 tests passed, 3 tests skipped, 56 total** (`64.741 s`):
  - `src/tests/shares.test.js`: 9 passed
  - `src/tests/documents.test.js`: 17 passed
  - `src/tests/auth.test.js`: 14 passed (including 2 new CSRF & Origin/Referer tests)
  - `src/tests/audit.test.js`: 7 passed
  - `src/tests/health.test.js`: 6 passed (including same-origin SPA serving + dual CSP test)
  - `src/tests/integration/mongo.integration.test.js`: 3 skipped (not executed because `MONGODB_TEST_URI` is not configured)
- **Frontend (`npm run lint` in `client/`):** `oxlint` passed with **0 warnings and 0 errors** across 24 files.
- **Frontend (`npm run build` in `client/`):** `vite build` succeeded in **916 ms** (`2298` modules transformed).


---

## Phase 8: Live MongoDB Atlas Integration Verification & GitHub Prep

### Prompt Summary
Verify `server/.env` configuration safely (never exposing secrets), run read-only ping checks against `trustvault` (`MONGODB_URI`) and `trustvault_test` (`MONGODB_TEST_URI`), execute the live MongoDB Atlas integration test suite (`npm run test:integration`), run the complete backend Jest suite + frontend lint/build, and prepare the repository for GitHub submission without staging/committing or exposing credentials.

### Real Errors & Corrections
1. **Missing database names & short `SESSION_SECRET`:** Initial `server/.env` check showed `pathname: "/"` on both URIs and a 9-char `SESSION_SECRET`; `assertSafeTestDatabaseUri` blocked execution before touching MongoDB. User added `/trustvault`, `/trustvault_test`, and a 32+ char `SESSION_SECRET`.
2. **MongoDB Atlas SCRAM `code 8000` (`bad auth`) & angle-bracket wrapping:** Read-only connection diagnostics caught `code 8000` due to literal `<` and `>` angle brackets left around passwords and usernames in `server/.env`. After user removed angle brackets around both 64-char hex passwords and usernames, read-only pings succeeded (`ok: 1`) on both `trustvault` and `trustvault_test`.
3. **GitHub submission prep:** Initialized local Git repository, added `server/.gitignore`, updated root `.gitignore`, and created root `README.md`.

### Final Verification Results
- **Live MongoDB Atlas Integration Suite (`npm run test:integration -- --verbose` in `server/`, targeting `trustvault_test` with zero mocks):**
  - **1 suite passed; 3/3 tests passed, 0 failed, 0 skipped** (`26.427 s`).
- **Complete Backend Jest Suite (`npx jest --runInBand --verbose` in `server/`):**
  - **6 suites passed, 6 total; 56 tests passed, 0 failed, 0 skipped** (`82.482 s`):
    - `src/tests/integration/mongo.integration.test.js` (Live Atlas, no mocks): 3 passed
    - `src/tests/shares.test.js` (Mocked DB/GridFS): 9 passed
    - `src/tests/documents.test.js` (Mocked DB/GridFS): 17 passed
    - `src/tests/auth.test.js` (Mocked DB): 14 passed
    - `src/tests/audit.test.js` (Mocked DB/GridFS): 7 passed
    - `src/tests/health.test.js`: 6 passed
- **Frontend (`npm run lint` & `npm run build` in `client/`):** `oxlint` passed (**0 warnings, 0 errors** across 24 files); `vite build` succeeded in **925 ms**.
