---
title: Data Model (MongoDB SRET)
date: 2026-12-31
tags:
  - database
  - mongodb
  - sret
---

# Data Model — MongoDB `SRET`

Back to [[Home]]. Related: [[Architecture]], [[Grading-and-Alerts]].

All reads and writes go **directly** to MongoDB 8.0 database **`SRET`** at `mongodb://127.0.0.1:27017/SRET`.

- **Primary Engine:** Native `mongodb` driver via `packages/db/src/mongoAdapter.ts` (works on standalone MongoDB 8.0 — no replica set required).
- **Live Sync:** When Admin or Class Teacher edits any record, the change writes **immediately** to MongoDB `SRET` and is visible immediately to authorized users in both the web app and MongoDB Compass.

## Collections in `SRET`

| Collection | Docs | Purpose |
| --- | :---: | --- |
| `students` | 96 | Batch-1 (50) & Batch-2 (46) |
| `users` | 99 | Admin + 2 Class Teachers + 96 locked student records |
| `faculty` | 2 | Class Teacher Batch-1 & Class Teacher Batch-2 |
| `subjects` | 15 | 8 core graded + 7 attendance-only |
| `assessments` | 16 | `Semester Assessment` (max 100) per core subject × 2 batches |
| `assessment_marks` | 768 | Marks per student per core subject |
| `attendance` | 144,000 | 100 periods per subject per student |
| `grade_bands` | 6 | SRIHER / SRET 10-point scale (`O`, `A+`, `A`, `B+`, `B`, `RA`) |
| `teacher_allocations` | 30 | Class Teacher ↔ subject ↔ batch links |
| `student_overview` | 96 | Compass-friendly student summary view |
| `audit_logs` / `mark_audit_logs` | — | Mandatory edit history with old/new values and reason |
