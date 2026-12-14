# NumberHub

NumberHub includes a Node.js/Express backend for the Telegram number-management service and a React administration dashboard.

## Repository layout

- `src/` — API, Telegram bot, models, services, and providers
- `tests/` — Jest and Supertest suites
- `dashboard/` — React, Vite, and Tailwind administration UI
- `docs/` — API, architecture, and deployment documentation

## Quick start

### Backend

From the repository root:

```bash
npm install
cp .env.example .env
# Configure the required environment variables in .env.
npm run seed
npm run dev
```

The API listens on `http://localhost:5000`.

### Dashboard

In another terminal:

```bash
cd dashboard
npm install
npm run dev
```

The Vite development server listens on `http://localhost:5173`.

## Security and compliance

- Use only authorized and leased phone numbers.
- Do not use the platform to harvest OTPs or bypass third-party verification.
- Protect inbound message content with role-based access controls and configured retention policies.
