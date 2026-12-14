# NumberHub — System Architecture & Design Specification

## 1. Architectural Overview

NumberHub is an enterprise-grade platform uniting a Telegraf-based Telegram Bot interface with a modern React SPA administrative portal powered by a Node.js Express backend and MongoDB database.

```
                    ┌────────────────────────────────────────┐
                    │            Telegram Users              │
                    └───────────────────┬────────────────────┘
                                        │
                                        ▼ (Telegraf / Long Polling or Webhook)
┌──────────────────────┐    ┌────────────────────────────────────────┐
│  React Admin Portal  │───▶│         NumberHub Express API          │
│  (Vite + Tailwind)   │◀───│         (Port 5000 / JWT Auth)         │
└──────────────────────┘    └──────┬──────────────────────┬──────────┘
                                   │                      │
             (Mongoose ODM)        ▼                      ▼ (HMAC Signature Verified)
┌──────────────────────────────────────┐    ┌────────────────────────────────────────┐
│           MongoDB Replica Set        │    │          SMS Provider Webhook          │
│ (Users, Fleets, Messages, Audits)    │    │       (Inbound SMS Delivery)           │
└──────────────────────────────────────┘    └────────────────────────────────────────┘
```

---

## 2. Core Subsystems

### A. Telegram Bot (Telegraf.js)
- **Token Isolation**: `BOT_TOKEN` strictly loaded via environment variables; never transmitted to clients.
- **Auto User Registration**: Any message or command auto-upserts user details (`telegramId`, `username`, `firstName`) into MongoDB.
- **Block Protection**: Blocked users are stopped by middleware before query processing.
- **Monospace Copying**: Assigned numbers are presented in monospace markdown code blocks so that tapping on mobile immediately copies the number to clipboard.
- **Inbound Alerts**: Webhook deliveries trigger immediate, high-priority Telegram message notifications to the assigned user.

### B. SMS Provider Adapter Framework
- Follows the adapter pattern (`BaseProvider.js`).
- Implements:
  - `getCountries()`
  - `getAvailableNumbers(countryCode)`
  - `assignNumber(numberId)`
  - `releaseNumber(numberId)`
  - `verifyWebhook(req)`
  - `parseIncomingMessage(req)`
- Includes a production-ready `MockSmsProvider` with HMAC-SHA256 signature verification and simulated inventories across US, GB, CA, DE, NL, FR.

### C. Atomic Assignment Safeguards
- Number assignment uses atomic `findOneAndUpdate({ _id: phoneNumberId, status: 'available' }, { status: 'assigned' })`.
- This ensures zero race conditions: no two Telegram users can ever be assigned the same phone number concurrently.
- Maximum active rental limits (default: 5 per user) prevent inventory hoarding.

### D. Data Retention Policy & Background Workers
- Every inbound message receives an automated `retentionExpiresAt = Date.now() + (RETENTION_DAYS * 86400000)`.
- Scheduled worker (`retentionJob.js`) runs daily at 02:00 AM to purge expired messages.
- Periodic expiration job runs every 10 minutes to release expired number leases back to the pool.

### E. Security & Audit Trail
- Passwords hashed with `bcryptjs` (salt rounds: 10).
- Standard JWT Bearer token authentication with role-based authorization (`superadmin`, `admin`).
- Rate limiting on API endpoints (500 req/15min).
- Sensitive administrative events (`SYSTEM_SEED`, `BLOCK_USER`, `UNBLOCK_USER`, `SYNC_INVENTORY`, `RELEASE_ASSIGNMENT`) are written to an immutable `AuditLog` collection with actor email and client IP.
