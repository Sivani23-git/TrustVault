# TrustVault Threat Model & Security Controls

This document details the security threats, attack scenarios, potential impact, implemented mitigations, and automated verification tests for **TrustVault**.

---

## 1. Authentication & Session Threats

| Threat | Attack Scenario | Impact | Implemented Mitigation | Verification Tests |
| :--- | :--- | :--- | :--- | :--- |
| **Credential Theft / Plaintext Exposure** | Database leak exposes stored user credentials. | Account takeover across TrustVault and reused passwords elsewhere. | Passwords hashed with `bcrypt` (`BCRYPT_SALT_ROUNDS`, default `12`), `passwordHash` marked `select: false` and stripped by `toSafeProfile()` / `toJSON`. | `server/src/tests/auth.test.js` |
| **Brute-Force Login Attacks** | Automated credential stuffing or password guessing against `/api/auth/login`. | Unauthorized account access. | `express-rate-limit` (`createLoginRateLimiter`) enforcing HTTP `429` after threshold; generic `"Invalid email or password."` error plus dummy bcrypt comparison to resist timing-based user enumeration. | `server/src/tests/auth.test.js` |
| **Session Fixation** | Attacker pre-sets a known session cookie before victim authenticates. | Attacker hijacks authenticated session after victim logs in. | `req.session.regenerate()` executed on every successful login; only `userId` is stored in the MongoDB-backed `connect-mongo` session. | `server/src/tests/auth.test.js` |
| **XSS Token Theft & CSRF** | Malicious script reads `localStorage` or forged cross-origin requests reuse session cookie. | Unauthorized actions on behalf of victim. | Session cookies are `httpOnly: true`, `sameSite: 'lax'`, and `secure: true` in production; frontend stores session-bound CSRF token in memory only (never `localStorage`/`sessionStorage`). `csrfProtection` validates `Origin`/`Referer` against `CLIENT_URL` / same-origin and requires matching `X-CSRF-Token` (`crypto.timingSafeEqual`) on all `POST`/`PUT`/`PATCH`/`DELETE` requests, rotating on login. | `server/src/tests/auth.test.js` |
| **Client-Side Identity Spoofing** | Attacker passes `userId`, `ownerId`, or `role: "admin"` in request bodies, query params, or headers. | Privilege escalation or impersonation. | `requireAuth` derives `req.user` exclusively from `req.session.userId` + live MongoDB `User.findById()` lookup; deleted users are rejected immediately. | `server/src/tests/auth.test.js` |
| **Proxy Header Spoofing & Registration Spam** | Spoofed `X-Forwarded-For` bypasses IP rate limits; automated bots spam `/api/auth/register`. | Rate-limit evasion or account spam. | Express `trust proxy` defaults to `false` and is enabled only when explicitly configured via `TRUST_PROXY`; `createRegisterRateLimiter` limits registration bursts. | `server/src/config/env.js`, `server/src/middleware/rateLimiter.js` |

---

## 2. Private Document Storage & Upload Threats

| Threat | Attack Scenario | Impact | Implemented Mitigation | Verification Tests |
| :--- | :--- | :--- | :--- | :--- |
| **Public Static Exposure / Direct URL Enumeration** | Attacker guesses filenames under `/uploads/` or enumerates GridFS IDs. | Unauthorized download of private documents. | No `express.static` upload folder exists; uploads buffer in `multer.memoryStorage()` and stream into private MongoDB `GridFSBucket`. API responses omit `gridFsId`. | `server/src/tests/documents.test.js` |
| **Malicious File Upload / MIME Spoofing** | Attacker renames `.exe`/HTML payload to `.txt`/`.png` or spoofs `Content-Type` header. | Malware storage or stored XSS if rendered inline. | Server ignores client MIME types; `document.validator.js` inspects actual file magic bytes (`%PDF-`, PNG signature, DOCX OOXML ZIP entries `[Content_Types].xml` + `word/`, strict UTF-8 plain text without NUL/binary headers) and generates UUID `storedName`. | `server/src/tests/documents.test.js` |
| **Denial of Service via Oversized Uploads** | Attacker uploads multi-gigabyte payloads to exhaust memory or storage. | Service degradation or crash. | `multer` enforces `MAX_FILE_SIZE_BYTES` (default 10 MB) returning HTTP `413 FILE_TOO_LARGE`. | `server/src/tests/documents.test.js` |
| **MIME Sniffing / Header Injection on View & Download** | Browser sniffs `text/plain` as HTML/JS or attacker injects `\r\n` in `originalName` to forge HTTP headers. | Cross-site scripting or HTTP response splitting. | `X-Content-Type-Options: nosniff`, Helmet CSP (`default-src 'none'; frame-ancestors 'none'`), `Cache-Control: private, no-store`, RFC 6266/5987 sanitized `Content-Disposition`, and inline rendering restricted to PDF, PNG, and TXT (`415` for DOCX). | `server/src/tests/documents.test.js` |
| **Orphaned Storage on Failure** | Metadata write or audit write fails after GridFS stream finishes. | Unreferenced files or unaudited uploads left in storage. | `uploadDocument` rolls back both `Document` metadata and the `GridFSBucket` file if persistence or audit logging fails. | `server/src/tests/documents.test.js`, `server/src/tests/audit.test.js` |

---

## 3. Authorization, Sharing & Revocation Threats

| Threat | Attack Scenario | Impact | Implemented Mitigation | Verification Tests |
| :--- | :--- | :--- | :--- | :--- |
| **Broken Object Level Authorization (IDOR)** | Authenticated User A requests `view`, `download`, `delete`, `share`, or `audit` on User B's document ID. | Unauthorized data access or destruction. | Centralized `documentAuth.service.js` and `audit.service.js` perform fresh database lookups on every request with deny-by-default rules (`403 FORBIDDEN` without leaking document metadata). | `server/src/tests/documents.test.js`, `server/src/tests/shares.test.js`, `server/src/tests/audit.test.js` |
| **Permission Escalation (`view` -> `download`)** | Recipient with `view` share calls `GET /api/documents/:id/download` directly. | Unauthorized offline copy of view-only document. | `ACTION_ALLOWED_SHARE_PERMISSIONS` explicitly restricts `DOWNLOAD` to `{ 'download' }`; `view` shares are rejected with `403`. | `server/src/tests/documents.test.js`, `server/src/tests/shares.test.js` |
| **Stale Access After Revocation or Deletion** | Revoked recipient replays previously known document URL/ID, or active shares survive document deletion. | Continued access after owner revoked share or deleted document. | Permissions are never cached and no long-lived access tokens exist. `revokeShare` sets `revokedAt` immediately, and `deleteOwnedDocument` revokes all active shares (`revokedAt`) + deletes `Document` metadata transactionally while preserving share history and admin-accessible audit logs. | `server/src/tests/shares.test.js`, `server/src/tests/integration/mongo.integration.test.js` |
| **Unauthorized Sharing or Duplicate Active Shares** | Non-owner creates/lists/revokes shares, shares with self, or creates conflicting active shares. | Unauthorized access propagation. | Ownership verified server-side; self-share blocked at validator + schema layers; partial unique index on `{ documentId, sharedWith }` (`revokedAt: null`) prevents duplicate active shares while preserving revoked records. | `server/src/tests/shares.test.js` |

---

## 4. Audit Logging & Tamper-Evidence Threats

| Threat | Attack Scenario | Impact | Implemented Mitigation | Verification Tests |
| :--- | :--- | :--- | :--- | :--- |
| **Log Tampering (Modify, Delete, Reorder)** | Attacker with partial DB write access alters `action`/`details`, deletes an intermediate log, or reorders events. | Cover-up of unauthorized access or exfiltration. | Each `AuditLog` stores monotonic `sequence`, `previousHash`, server-generated `timestamp`, and `HMAC-SHA256` over a canonically sorted JSON payload using `AUDIT_HMAC_SECRET`. `verifyAuditChain` detects hash mismatches, sequence gaps, broken `previousHash` links, and timestamp regressions. | `server/src/tests/audit.test.js` |
| **API-Based Log Deletion or Mutation** | User or attacker calls `PUT`/`PATCH`/`DELETE` on `/api/audit/:documentId`. | Erasure of forensic trail. | No mutation/deletion audit routes exist (`404`); Mongoose pre-hooks reject `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete`. | `server/src/tests/audit.test.js` |
| **Concurrent Chain Forking** | Two simultaneous requests read the same tail `eventHash` and create branching chain entries. | Ambiguous or broken audit verification. | `recordAuditEvent` serializes writes via an in-process queue, uses MongoDB transactions on replica sets with optimistic `E11000` retry, and enforces `unique: true` database indexes on both `sequence` and `previousHash`. | `server/src/tests/audit.test.js` |
| **Silent Audit Bypass** | Audit persistence fails while protected operation (upload, share, view, download, delete, login) still succeeds. | Unaudited security-critical actions. | Fail-secure design: audit persistence is required for completion; failures roll back uploads/shares/revocations/sessions and abort view/download streams before sending bytes. | `server/src/tests/audit.test.js` |
| **Credential Leakage in Audit Logs** | Failed login or session event logs plaintext passwords or session cookies. | Secondary credential compromise via log exposure. | `LOGIN_FAILURE` records exclude passwords; `sanitizeAuditDetails` strips keys matching `password`, `secret`, `token`, `cookie`, `sessionId`, `hash`, `buffer`, `content`. | `server/src/tests/audit.test.js` |

### Important Trust Boundary Note on HMAC Chains

An HMAC-SHA256 hash chain detects tampering by attackers who can modify database records **without** possessing `AUDIT_HMAC_SECRET` (as well as accidental corruption or uncoordinated row deletions). However, **it is NOT impossible for a privileged database administrator or attacker who compromises BOTH full MongoDB write access AND the `AUDIT_HMAC_SECRET` environment variable to rewrite, truncate, and re-sign the entire chain**.

For stronger protection against privileged insiders, **independent immutable anchoring** should be added — for example, periodically publishing the latest `(sequence, eventHash)` checkpoint to an external append-only WORM target (such as AWS S3 Object Lock, an external write-once syslog/ledger service, or a separate administrative trust domain) where neither the application server nor the primary MongoDB DBA holds delete/overwrite permissions.
