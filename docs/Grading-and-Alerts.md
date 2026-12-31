---
title: Grading and Alerts
date: 2026-12-31
tags:
  - grading
  - analytics
  - alerts
---

# Grading Rules & Configurable Alerts

Back to [[Home]]. Related: [[Data-Model]], [[Roles-and-Permissions]].

## Points-Weighted Scoring

For a student's assessments in a subject (or across a term), percentage is calculated using ==total points obtained ÷ total max marks==:

$$
\text{Score \%} = \frac{\sum_{i \in \text{graded}} \text{marksObtained}_i}{\sum_{i \in \text{graded} \cup \text{absent}} \text{maxMarks}_i} \times 100
$$

- `EXEMPT` assessments are excluded from both numerator and denominator.
- `ABSENT` assessments contribute `0` points to the numerator and `maxMarks` to the denominator.

## SRIHER / SRET 10-Point Grade Bands (`GradeBand`)

| Grade | Min % | Max % | Grade Point | Passing |
| --- | --- | --- | --- | --- |
| O | 90 | 100 | 10.0 | Yes |
| A+ | 80 | 89.99 | 9.0 | Yes |
| A | 70 | 79.99 | 8.0 | Yes |
| B+ | 60 | 69.99 | 7.0 | Yes |
| B | 50 | 59.99 | 6.0 | Yes |
| RA | 0 | 49.99 | 0.0 | No |

Admins can customize all bands in `/admin/grading`.

## Alert Thresholds (`Settings`)

- `minAttendancePct` — Triggers `CRITICAL` attendance risk alert (default `80%`, demo seed `75%`).
- `minPerformancePct` — Triggers `CRITICAL` performance alert immediately on mark save and on the At-Risk dashboard (default `50%`).
- `warningPerformancePct` — Flags students in the `WARNING` tier (default `60%`).

> [!note] Nightly Cron
> `apps/api/src/lib/cron.ts` no longer hardcodes an 80% attendance alert; it uses each semester's configured `minAttendancePct` threshold.
