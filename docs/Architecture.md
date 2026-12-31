---
title: System Architecture
date: 2026-12-31
tags:
  - architecture
  - mongodb
  - smtp
  - nodejs
---

# System Architecture

Back to [[Home]]. See also [[Data-Model]] and [[Roles-and-Permissions]].

> [!success] Zero Cloudflare • Zero SQLite
> The platform runs directly on **Node.js + Hono (`@hono/node-server`)**, **MongoDB 8.0 (`SRET`)**, and **standard SMTP (Nodemailer)**.

```mermaid
flowchart LR
  Web["Next.js 15 Web App\n(http://localhost:3000)"] -->|"JWT REST"| API["Hono Node.js API\n(http://127.0.0.1:8787)"]
  API -->|"Native mongodb driver"| Mongo["MongoDB 8.0\nDatabase: SRET"]
  API -->|"Standard SMTP (STARTTLS/SMTPS)"| SMTP["SMTP Server\n(Nodemailer)"]
```

## Components

| Package | Stack | Responsibility |
| --- | --- | --- |
| `apps/api` | Node.js, Hono, `@hono/node-server`, Nodemailer, Zod | REST API, JWT auth, RBAC, SMTP OTP email, CSV/XLSX export |
| `apps/web` | Next.js 15, Tailwind, TanStack Query, Zustand, Recharts | Admin & Class Teacher portal (restricted access) |
| `packages/db` | Native `mongodb` driver (`mongoAdapter.ts`) | Direct MongoDB `SRET` queries, aggregations, relation hydration |
