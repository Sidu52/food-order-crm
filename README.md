# Food Order CRM (Role-Based Kitchen Operations System)

A full-stack, role-based **Food Order CRM & Kitchen Operations System** built as an npm workspaces monorepo with strict server-side RBAC, zero hardcoded configuration, integer-paise pricing integrity, real-time Socket.IO updates, and append-only audit logging.

---

## Architecture

```text
food-order-crm/
├── package.json              # npm workspaces root + convenience scripts
├── docs/                     # Requirements, RBAC matrix, API contracts, schema, go-live checklist
├── agent/                    # Project tracker & sprint logs
└── apps/
    ├── api/                  # Express 5 + TypeScript + Mongoose 9 + Zod 4 + Socket.IO + Nodemailer
    └── web/                  # Next.js 16 + React 19 + TypeScript + Tailwind v4 + socket.io-client
```

## Roles & Access Boundaries

| Role | Access |
|---|---|
| `ADMIN` | Full access: Dashboard, Orders, Kitchen Queue, Menu, Customers, Payments, Staff & Access (all roles), Audit Logs |
| `MANAGER` | Operations: Dashboard, Orders, Kitchen Queue, Menu, Customers, Payments, Staff & Access (**`KITCHEN_STAFF` only**) |
| `KITCHEN_STAFF` | Live Kitchen Queue only (`CONFIRMED`, `PREPARING`, `READY`) — **no customer PII, no prices** |
| `CUSTOMER` | Own portal only: Place Order, My Orders (live tracker), My Profile |

See [docs/role-permissions.md](./docs/role-permissions.md) and [docs/api-contracts.md](./docs/api-contracts.md) for exact rules.

---

## Quick Start (Local Development)

### 1. Install Dependencies
```powershell
npm install
```

### 2. Configure Environment Variables
Copy the example templates and fill in real values (never commit `.env` or `.env.local`):
- `apps/api/.env.example` → `apps/api/.env`
- `apps/web/.env.example` → `apps/web/.env.local`

Key backend settings in `apps/api/.env`:
- `PORT`, `NODE_ENV`, `API_PREFIX`, `APP_TIMEZONE` (e.g. `Asia/Kolkata`)
- `MONGODB_URI`, `FRONTEND_URL`
- `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`
- `COOKIE_ACCESS_NAME`, `COOKIE_REFRESH_NAME`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`
- `BCRYPT_SALT_ROUNDS`, `LOGIN_RATE_LIMIT_*`, `OTP_*`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` *(optional for startup; required for live customer OTP emails)*
- `ADMIN_SEED_NAME`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` *(for initial admin seeding only)*

### 3. Seed the First `ADMIN` Account (Securely)
Public admin registration is intentionally disabled. Seed the first `ADMIN` once:
```powershell
npm --prefix apps/api run seed:admin
```

### 4. Run Dev Servers
```powershell
# Terminal 1 — Express API + Socket.IO (default http://localhost:5000/api/v1)
npm run dev:api

# Terminal 2 — Next.js Web App (default http://localhost:3000)
npm run dev:web
```

---

## Build, Lint & Typecheck Commands

```powershell
npm run typecheck:api   # TypeScript check (API)
npm run build:api       # Compile API to apps/api/dist
npm run lint:web        # ESLint check (Web)
npm run build:web       # Production Next.js build (Web)
```

---

## Documentation Index
- [Requirements (Week 1 MVP)](./docs/requirements.md)
- [Role-Permission Matrix](./docs/role-permissions.md)
- [API Contracts](./docs/api-contracts.md)
- [Database Schema](./docs/database-schema.md)
- [Production Go-Live Checklist](./docs/production-go-live-checklist.md)
- [Project Tracker](./agent/project-tracker.md)
