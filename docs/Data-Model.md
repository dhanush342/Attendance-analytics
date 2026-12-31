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
| `users` | 129 | Admin + 2 Class Teachers + 30 subject faculty (inactive) + 96 locked student records |
| `faculty` | 32 | 2 Class Teachers + 30 subject faculty (15 subjects × 2 batches) |
| `subjects` | 15 | All 15 graded & attendance-tracked subjects (full official names) |
| `hour_configs` | 42 | Mon–Sat × 7 periods (`08:00`–`15:45`) |
| `timetables` | 84 | Complete 42-slot weekly grid × 2 batches (zero empty slots) |
| `assessments` | 30 | `Semester Assessment` (max 100) per subject × 2 batches |
| `assessment_marks` | 1,440 | Marks per student across all 15 subjects |
| `attendance` | 144,000 | 100 periods per subject per student |
| `grade_bands` | 6 | SRIHER / SRET 10-point scale (`O`, `A+`, `A`, `B+`, `B`, `RA`) |
| `teacher_allocations` | 60 | 30 Class Teacher allocations + 30 Subject Faculty allocations |
| `student_overview` | 96 | Compass-friendly student summary view (all 15 subjects) |
| `audit_logs` / `mark_audit_logs` | 3+ | Edit history & pending correction notes with old/new values and reason |
