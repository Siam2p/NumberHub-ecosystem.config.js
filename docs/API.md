# NumberHub — REST API Specification

Base URL: `http://localhost:5000/api`

---

## 1. Authentication
- `POST /auth/login`
  - Body: `{ email: string, password: string }`
  - Returns: `{ success: true, token: string, admin: object }`
- `POST /auth/logout`
  - Returns: `{ success: true, message: string }`
- `GET /auth/me` *(Protected: Bearer Token)*
  - Returns: `{ success: true, admin: object }`

---

## 2. Telegram Users
- `GET /admin/users` *(Protected)*
  - Query: `?page=1&limit=20&search=john&isBlocked=false`
  - Returns: `{ success: true, users: Array, pagination: object }`
- `GET /users/:id` *(Protected)*
  - Returns: `{ success: true, user: object }`
- `PATCH /users/:id/block` *(Protected)*
  - Body: `{ isBlocked: boolean, reason?: string }`
  - Returns: `{ success: true, user: object }`

---

## 3. Countries
- `GET /countries`
  - Returns: `{ success: true, countries: Array<{ name, code, dialCode, flag, totalNumbers, availableNumbers }> }`
- `POST /countries` *(Protected)*
  - Body: `{ name: string, code: string, dialCode: string, flag: string }`
- `PATCH /countries/:id` *(Protected)*
  - Body: `{ isActive: boolean }`

---

## 4. Phone Numbers & Inventory
- `GET /numbers/available`
  - Query: `?countryCode=US&limit=50`
  - Returns: `{ success: true, numbers: Array }`
- `GET /admin/numbers` *(Protected)*
  - Query: `?page=1&limit=20&status=available&search=+1`
- `POST /numbers` *(Protected)*
  - Body: `{ number: string, countryId: string, provider?: string }`

---

## 5. Number Assignments
- `POST /assignments` *(Protected)*
  - Body: `{ userId: string, phoneNumberId: string, durationHours?: number }`
  - Returns: `{ success: true, assignment: object }`
- `GET /admin/assignments` *(Protected)*
  - Query: `?page=1&limit=20&status=active`
- `POST /assignments/:id/release` *(Protected)*
  - Body: `{ reason?: string }`
  - Returns: `{ success: true, assignment: object }`

---

## 6. Messages
- `GET /admin/messages` *(Protected)*
  - Query: `?page=1&limit=20&search=code`
- `GET /messages/:id` *(Protected)*
  - Returns: `{ success: true, message: object }`

---

## 7. Webhooks
- `POST /webhooks/sms`
  - Headers: `x-webhook-secret: <secret>` or `x-provider-signature: <hmac>`
  - Body: `{ messageId: string, from: string, to: string, body: string, timestamp: string }`
  - Returns: `{ success: true, status: 'processed'|'duplicate_ignored'|'ignored_unassigned_number', messageId?: string, notifiedUser?: boolean }`

---

## 8. Admin Control
- `GET /admin/dashboard` *(Protected)*
  - Returns aggregated stats, 7-day chart data, and recent activity.
- `POST /admin/numbers/sync` *(Protected)*
  - Body: `{ countryCode?: string }`
  - Triggers provider inventory synchronization.
- `GET /admin/audit-logs` *(Protected)*
  - Query: `?page=1&limit=20`
- `GET /admin/settings` *(Protected)*
  - Returns subsystem status (provider, bot, retention, environment).
