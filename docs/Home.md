---
title: Student Attendance & Academic Performance Analytics System
date: 2026-12-31
tags:
  - project
  - moc
  - active
aliases:
  - Attendance ERP Home
  - Project MOC
---

# Student Attendance & Academic Performance Analytics System

> [!abstract] Project Overview
> A full-stack school & college analytics platform built on **Cloudflare Workers (Hono)**, **Next.js 15**, and **Cloudflare D1 (SQLite)**. It combines period-level attendance tracking, flat subject assessments, configurable grading rules, role-based dashboards, automated risk alerts, and printable student progress reports.

## Documentation Map

- [[Architecture]] — Monorepo layout, runtime topology, and key technical tradeoffs
- [[Data-Model]] — Entity-relationship diagram and core schema decisions
- [[Grading-and-Alerts]] — Points-weighted scoring, grade bands, risk tiers, and cron behavior
- [[Roles-and-Permissions]] — Access control matrix across `SUPER_ADMIN`, `ADMIN`, `CLASS_ADMIN`, `FACULTY`, `STUDENT`, and `PARENT`
- [[Testing-Plan]] — Demo credentials, Playwright E2E verification flow, and manual checks

## Implemented Modules

- [x] Student, class (section), and subject records
- [x] Academic year and term (semester) setup with archive & clone
- [x] Teacher allocation (`TeacherAllocation` + `Timetable`)
- [x] Daily period-wise attendance capture, multi-hour blocks, locking, and audit log
- [x] Assessments and marks entry (`GRADED`, `ABSENT`, `EXEMPT`) with edit audit log
- [x] Configurable org-wide grading rules (`GradeBand`)
- [x] Attendance & academic performance dashboards (with At-Risk view)
- [x] Printable/PDF student progress reports with Parent child switcher
- [x] Configurable alerts for low attendance and low performance
- [x] Role-based views and CSV/XLSX exports

> [!tip] Local Dev Servers
> - API (`wrangler dev` + local D1): `http://127.0.0.1:8787`
> - Web (`next dev`): `http://localhost:3000`
