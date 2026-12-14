# NumberHub — Telegram Number Management Platform

NumberHub is a production-oriented platform featuring a user-friendly Telegram bot and an enterprise React administration dashboard for managing authorized phone numbers, country inventories, user assignments, and real-time inbound SMS notifications.

---

## Architecture Overview

```
numberhub/
├── backend/            # Node.js + Express + Mongoose + Telegraf.js
│   ├── src/
│   │   ├── bot/        # Telegram Bot commands & keyboards
│   │   ├── config/     # Environment & DB config
│   │   ├── controllers/# Express route controllers
│   │   ├── middleware/ # Auth, RBAC, Validation & Rate limiting
│   │   ├── models/     # Mongoose Schemas (User, Country, Number, Assignment, Message, Admin)
│   │   ├── providers/  # SMS Provider Adapter Interface & Mock Adapter
│   │   ├── routes/     # REST Endpoints & Webhooks
│   │   ├── services/   # Business logic (assignment, notification, retention)
│   │   ├── jobs/       # Retention & expiration background jobs
│   │   ├── utils/      # Database seed & helper scripts
│   │   ├── app.js      # Express application setup
│   │   └── server.js   # HTTP server & bot lifecycle
│   ├── tests/          # Jest & Supertest suites
│   ├── .env.example    # Environment variable template
│   └── package.json
├── dashboard/          # React + Vite + Tailwind CSS + Recharts + Lucide
│   ├── src/
│   │   ├── components/ # Reusable UI components
│   │   ├── layouts/    # Admin layout with sidebar & topbar
│   │   ├── pages/      # Overview, Users, Countries, Numbers, Assignments, Messages, Settings
│   │   ├── context/    # Auth & Theme providers
│   │   └── services/   # Axios API client
│   └── package.json
└── docs/               # System documentation & API specs
```

---

## Quick Start

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your Telegram BOT_TOKEN and MongoDB URI
npm run seed     # Pre-populates countries, numbers, and default admin
npm run dev      # Starts API server on http://localhost:5000
```

### 2. Dashboard Setup
```bash
cd ../dashboard
npm install
npm run dev      # Starts Vite dev server on http://localhost:5173
```

---

## Security & Compliance Notice
- Uses only authorized and leased numbers.
- Zero support for OTP harvesting or third-party verification bypass.
- Strictly protects inbound message content with RBAC and configurable data retention policies.
