// Native MongoDB client factory — connects directly to MongoDB ("SRET" database).
// Zero Cloudflare D1, zero SQLite, zero Prisma runtime dependency.
export { getMongoClient, MongoPrismaClient } from "./mongoAdapter";
export type PrismaClient = import("./mongoAdapter").MongoPrismaClient;

export type Role = "SUPER_ADMIN" | "ADMIN" | "CLASS_ADMIN" | "FACULTY" | "STUDENT" | "PARENT";

export type MarkStatus = "GRADED" | "ABSENT" | "EXEMPT";

export type SemesterStatus = "UPCOMING" | "ACTIVE" | "ARCHIVED";

export type DayType =
  | "WORKING"
  | "HOLIDAY"
  | "EXAM"
  | "INTERNAL_EXAM"
  | "EVENT"
  | "WORKSHOP"
  | "INDUSTRIAL_VISIT"
  | "SPORTS_DAY"
  | "SYMPOSIUM"
  | "STUDY_HOLIDAY"
  | "CUSTOM";

export type AttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "LATE"
  | "VERY_LATE"
  | "MEDICAL"
  | "OD"
  | "DUTY_LEAVE"
  | "SPORTS"
  | "WORKSHOP"
  | "EVENT"
  | "CANCELLED";

export type StudentStatus = "ACTIVE" | "INACTIVE" | "GRADUATED" | "TRANSFERRED";

export type BunkFlagType = "SINGLE_HOUR_SKIP" | "MID_CLASS_BUNK";

export type BunkSeverity = "LOW" | "MEDIUM" | "HIGH";

export type RiskLevel = "SAFE" | "WARNING" | "CRITICAL";

export type NotificationType =
  | "RISK_ALERT"
  | "BUNK_FLAG"
  | "ATTENDANCE_EDIT"
  | "SYSTEM"
  | "ANNOUNCEMENT";
