---
title: Testing Plan & Access Policy
date: 2026-12-31
tags:
  - testing
  - security
  - mongodb
---

# Testing Plan & Access Policy

Back to [[Home]]. Related: [[Roles-and-Permissions]], [[Data-Model]].

## Storage

All student records, attendance logs, assessments, marks, and grade bands live **exclusively in MongoDB (`SRET`)** — no student CSVs or credentials are stored in this repository.

## Restricted Access Policy

> [!important] Admin & Class Teachers Only
> Only `ADMIN` and `FACULTY` (Class Teachers) can sign in, view, and edit data.
> `STUDENT` and `PARENT` logins are blocked with `403 Forbidden`.

- Batch-1 Class Teacher can view & edit **Batch-1 only** (`403` on cross-batch access).
- Batch-2 Class Teacher can view & edit **Batch-2 only** (`403` on cross-batch access).
- Admin can view & edit **both batches**.

## Environment Setup

1. Copy `apps/api/.env.example` → `apps/api/.env` and set `MONGODB_URI`, `MONGODB_DB=SRET`, `JWT_SECRET`, and SMTP credentials.
2. Start the API: `npm run dev:api` (`http://127.0.0.1:8787`)
3. Start the web portal: `npm run dev:web` (`http://localhost:3000`)
