# Student Attendance & Academic Performance Analytics System

A full-stack school/college attendance and academic performance analytics platform built with **Next.js 15**, **Hono on Node.js**, **MongoDB**, and **standard SMTP (Nodemailer)**.

## Features

- **Attendance Capture & Corrections** — period-wise marking, multi-hour lab blocks, locking, mandatory edit reasons, and append-only audit logs
- **Timetable & Calendar** — weekly grids, one-off overrides, partial-day exam overrides, and faculty conflict detection
- **Teacher Allocations** — assign faculty to batches/sections and subjects with strict batch-level access isolation
- **Assessments & Marks Entry** — flat assessments per subject/term with `GRADED`, `ABSENT`, and `EXEMPT` statuses, locking, and mark edit audit trail
- **Configurable Grading Rules** — org-wide percentage-to-grade bands (default 10-point scale: `O`, `A+`, `A`, `B+`, `B`, `RA`)
- **Performance & At-Risk Analytics** — subject averages, grade distribution, attendance heatmaps, and combined attendance + performance risk flags
- **Student Progress Reports** — printable/PDF-ready report cards with CSV/XLSX exports
- **Strict Role-Based Access Control** — restricted to **Admin** (all batches) and **Class Teachers** (assigned batch only)
- **Standard SMTP Email** — OTP and alert delivery via Nodemailer (STARTTLS on port `587` or SMTPS on port `465`)

## Architecture

```text
attendance-analytics/
├── apps/
│   ├── api/      Hono REST API on Node.js (@hono/node-server) + Nodemailer SMTP
│   └── web/      Next.js 15 App Router + Tailwind + TanStack Query + Zustand + Recharts
├── packages/
│   └── db/       Native MongoDB adapter (standalone MongoDB compatible)
└── docs/         Interlinked Obsidian Markdown documentation
```

## Quick Start

### Requirements
- Node.js 20+
- MongoDB 6+ / 8+ running locally (or a remote MongoDB URI)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables

**API (`apps/api/.env`)** — copy from `apps/api/.env.example`:
```env
PORT=8787
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=SRET
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRY_SECONDS=3600
OTP_TTL_MINUTES=10

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
SMTP_FROM=Attendance Portal <your-email@gmail.com>
```

**Web (`apps/web/.env.local`)** — copy from `apps/web/.env.example`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8787
```

### 3. Run locally
```bash
npm run dev:api   # API on http://127.0.0.1:8787
npm run dev:web   # Web on http://localhost:3000
```

## Security & Privacy
- No real student records, CSV exports, credentials, or `.env` files are stored in this repository.
- `.gitignore` excludes `.env`, `CREDENTIALS.md`, `*.csv`, and `seed-*.sql`.
- All API routes (except `/api/auth/*`) require a valid JWT and enforce role & batch isolation.

## Documentation
Open the `docs/` folder in [Obsidian](https://obsidian.md/) to browse linked notes (`Home.md`, `Architecture.md`, `Data-Model.md`, `Grading-and-Alerts.md`, `Roles-and-Permissions.md`, `Testing-Plan.md`).

## License
MIT
