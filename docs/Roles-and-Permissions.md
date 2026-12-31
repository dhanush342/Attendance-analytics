---
title: Roles and Permissions
date: 2026-12-31
tags:
  - security
  - rbac
---

# Roles and Permissions

Back to [[Home]]. Related: [[Architecture]], [[Testing-Plan]].

| Capability | SUPER_ADMIN | ADMIN | CLASS_ADMIN | FACULTY | STUDENT | PARENT |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Manage org settings & grading rules | Yes | Yes | No | No | No | No |
| Manage teacher allocations | Yes | Yes | No | No | No | No |
| Mark/edit attendance | All | All | All | Allocated only | No | No |
| Create assessments & enter marks | All | All | All | Allocated only | No | No |
| View academic & at-risk dashboards | Yes | Yes | Yes | Yes | No | No |
| View own/linked student progress report | Yes | Yes | Own | View any | Own | Linked children |
| Export CSV/XLSX reports | Yes | Yes | Yes | Yes | Own report | Linked child report |

> [!tip] Faculty Allocation Rule
> A `FACULTY` user can mark attendance or enter marks for a `(sectionId, subjectId)` pair if they are assigned via **either** `TeacherAllocation` **or** the weekly `Timetable`.
