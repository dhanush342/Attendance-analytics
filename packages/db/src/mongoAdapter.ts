/**
 * Native MongoDB adapter exposing the exact Prisma-style query surface used by
 * the API routes — runs cleanly on standalone MongoDB 8.0 (no replica set,
 * no Prisma SQLite/D1, no Cloudflare Workers).
 */
import crypto from "node:crypto";
import { MongoClient, type Db, type Document } from "mongodb";

const COLLECTION_MAP: Record<string, string> = {
  organization: "organizations",
  academicYear: "academic_years",
  semester: "semesters",
  department: "departments",
  section: "sections",
  subject: "subjects",
  calendarDay: "calendar_days",
  hourOverride: "hour_overrides",
  hourConfig: "hour_configs",
  timetable: "timetables",
  timetableOverride: "timetable_overrides",
  user: "users",
  student: "students",
  faculty: "faculty",
  attendance: "attendance",
  auditLog: "audit_logs",
  settings: "settings",
  bunkFlag: "bunk_flags",
  healthScore: "health_scores",
  notification: "notifications",
  parentStudent: "parent_students",
  teacherAllocation: "teacher_allocations",
  assessment: "assessments",
  assessmentMark: "assessment_marks",
  markAuditLog: "mark_audit_logs",
  gradeBand: "grade_bands",
};

const DATE_FIELDS = new Set([
  "date",
  "startDate",
  "endDate",
  "createdAt",
  "updatedAt",
  "markedAt",
  "changedAt",
  "otpExpiresAt",
]);

const BOOL_FIELDS = new Set([
  "isActive",
  "isLocked",
  "countsForAttendance",
  "isPassing",
  "isClassTeacher",
  "mustChangePassword",
  "isRead",
  "attendanceEnabled",
]);

type RelDef = {
  target: string;
  localField: string;
  foreignField: string;
  many?: boolean;
};

const RELATIONS: Record<string, Record<string, RelDef>> = {
  academicYear: {
    organization: { target: "organization", localField: "organizationId", foreignField: "id" },
    semesters: { target: "semester", localField: "id", foreignField: "academicYearId", many: true },
  },
  semester: {
    academicYear: { target: "academicYear", localField: "academicYearId", foreignField: "id" },
    sections: { target: "section", localField: "id", foreignField: "semesterId", many: true },
    assessments: { target: "assessment", localField: "id", foreignField: "semesterId", many: true },
  },
  department: {
    organization: { target: "organization", localField: "organizationId", foreignField: "id" },
    sections: { target: "section", localField: "id", foreignField: "departmentId", many: true },
    subjects: { target: "subject", localField: "id", foreignField: "departmentId", many: true },
    faculty: { target: "faculty", localField: "id", foreignField: "departmentId", many: true },
  },
  section: {
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
    department: { target: "department", localField: "departmentId", foreignField: "id" },
    students: { target: "student", localField: "id", foreignField: "sectionId", many: true },
  },
  subject: {
    department: { target: "department", localField: "departmentId", foreignField: "id" },
  },
  calendarDay: {
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
    hourOverrides: { target: "hourOverride", localField: "id", foreignField: "calendarDayId", many: true },
  },
  hourOverride: {
    calendarDay: { target: "calendarDay", localField: "calendarDayId", foreignField: "id" },
  },
  timetable: {
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    subject: { target: "subject", localField: "subjectId", foreignField: "id" },
    faculty: { target: "faculty", localField: "facultyId", foreignField: "id" },
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
  },
  timetableOverride: {
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    subject: { target: "subject", localField: "subjectId", foreignField: "id" },
    faculty: { target: "faculty", localField: "facultyId", foreignField: "id" },
    createdBy: { target: "user", localField: "createdById", foreignField: "id" },
  },
  user: {
    student: { target: "student", localField: "id", foreignField: "userId" },
    faculty: { target: "faculty", localField: "id", foreignField: "userId" },
    parentLinks: { target: "parentStudent", localField: "id", foreignField: "parentUserId", many: true },
  },
  student: {
    user: { target: "user", localField: "userId", foreignField: "id" },
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    parents: { target: "parentStudent", localField: "id", foreignField: "studentId", many: true },
    assessmentMarks: { target: "assessmentMark", localField: "id", foreignField: "studentId", many: true },
  },
  faculty: {
    user: { target: "user", localField: "userId", foreignField: "id" },
    department: { target: "department", localField: "departmentId", foreignField: "id" },
    allocations: { target: "teacherAllocation", localField: "id", foreignField: "facultyId", many: true },
  },
  attendance: {
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
    subject: { target: "subject", localField: "subjectId", foreignField: "id" },
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    student: { target: "student", localField: "studentId", foreignField: "id" },
    markedBy: { target: "user", localField: "markedById", foreignField: "id" },
    auditLogs: { target: "auditLog", localField: "id", foreignField: "attendanceId", many: true },
  },
  auditLog: {
    attendance: { target: "attendance", localField: "attendanceId", foreignField: "id" },
    changedBy: { target: "user", localField: "changedById", foreignField: "id" },
  },
  bunkFlag: {
    student: { target: "student", localField: "studentId", foreignField: "id" },
  },
  healthScore: {
    student: { target: "student", localField: "studentId", foreignField: "id" },
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
  },
  notification: {
    user: { target: "user", localField: "userId", foreignField: "id" },
  },
  parentStudent: {
    parentUser: { target: "user", localField: "parentUserId", foreignField: "id" },
    student: { target: "student", localField: "studentId", foreignField: "id" },
  },
  teacherAllocation: {
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    subject: { target: "subject", localField: "subjectId", foreignField: "id" },
    faculty: { target: "faculty", localField: "facultyId", foreignField: "id" },
  },
  assessment: {
    semester: { target: "semester", localField: "semesterId", foreignField: "id" },
    section: { target: "section", localField: "sectionId", foreignField: "id" },
    subject: { target: "subject", localField: "subjectId", foreignField: "id" },
    createdBy: { target: "user", localField: "createdById", foreignField: "id" },
    marks: { target: "assessmentMark", localField: "id", foreignField: "assessmentId", many: true },
  },
  assessmentMark: {
    assessment: { target: "assessment", localField: "assessmentId", foreignField: "id" },
    student: { target: "student", localField: "studentId", foreignField: "id" },
    updatedBy: { target: "user", localField: "updatedById", foreignField: "id" },
    auditLogs: { target: "markAuditLog", localField: "id", foreignField: "assessmentMarkId", many: true },
  },
  markAuditLog: {
    assessmentMark: { target: "assessmentMark", localField: "assessmentMarkId", foreignField: "id" },
    changedBy: { target: "user", localField: "changedById", foreignField: "id" },
  },
  gradeBand: {
    organization: { target: "organization", localField: "organizationId", foreignField: "id" },
  },
};

const COMPOUND_KEYS = new Set([
  "organizationId_code",
  "semesterId_departmentId_name",
  "departmentId_code",
  "semesterId_date",
  "calendarDayId_hourNumber",
  "semesterId_dayOfWeek_hourNumber",
  "sectionId_dayOfWeek_hourNumber",
  "sectionId_date_hourNumber",
  "organizationId_email",
  "organizationId_externalId",
  "sectionId_rollNo",
  "departmentId_employeeId",
  "date_hourNumber_studentId_subjectId",
  "studentId_semesterId",
  "parentUserId_studentId",
  "sectionId_subjectId_facultyId",
  "assessmentId_studentId",
  "organizationId_label",
]);

function newId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 24);
}

function normalizeDoc(doc: Document | null): any {
  if (!doc) return null;
  const out: any = { ...doc };
  delete out._id;
  if (!out.id && doc._id !== undefined) out.id = String(doc._id);
  for (const [k, v] of Object.entries(out)) {
    if (v === null || v === undefined) continue;
    if (DATE_FIELDS.has(k) && !(v instanceof Date)) {
      const d = new Date(v as any);
      if (!Number.isNaN(d.getTime())) out[k] = d;
    } else if (BOOL_FIELDS.has(k) && typeof v === "number") {
      out[k] = v !== 0;
    }
  }
  return out;
}

function serializeData(data: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (DATE_FIELDS.has(k) && typeof v === "string") {
      const d = new Date(v);
      out[k] = Number.isNaN(d.getTime()) ? v : d;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function flattenCompoundWhere(where: any): any {
  if (!where || typeof where !== "object") return {};
  const out: any = {};
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    if (COMPOUND_KEYS.has(k) && v && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class MongoPrismaClient {
  [key: string]: any;
  private db: Db;

  constructor(private client: MongoClient, dbName: string) {
    this.db = client.db(dbName);
    for (const model of Object.keys(COLLECTION_MAP)) {
      this[model] = this.makeDelegate(model);
    }
  }

  getRawDb(): Db {
    return this.db;
  }

  async $transaction<T>(input: Promise<any>[] | ((tx: any) => Promise<T>)): Promise<any> {
    if (typeof input === "function") return input(this);
    return Promise.all(input);
  }

  async $disconnect(): Promise<void> {
    await this.client.close();
  }

  private col(model: string) {
    return this.db.collection(COLLECTION_MAP[model]);
  }

  private async buildFilter(model: string, rawWhere: any): Promise<Document> {
    const where = flattenCompoundWhere(rawWhere);
    const filter: Document = {};
    const rels = RELATIONS[model] ?? {};
    const andClauses: Document[] = [];

    for (const [key, val] of Object.entries(where)) {
      if (val === undefined) continue;

      if (key === "AND" && Array.isArray(val)) {
        for (const sub of val) {
          const sf = await this.buildFilter(model, sub);
          if (Object.keys(sf).length > 0) andClauses.push(sf);
        }
        continue;
      }
      if (key === "OR" && Array.isArray(val)) {
        const orList = await Promise.all(val.map((sub) => this.buildFilter(model, sub)));
        andClauses.push({ $or: orList });
        continue;
      }
      if (key === "NOT") {
        const nf = await this.buildFilter(model, val);
        andClauses.push({ $nor: [nf] });
        continue;
      }

      // Relational filter -> resolve matching foreign IDs
      const rel = rels[key];
      if (rel) {
        if (val === null) {
          filter[rel.localField] = null;
          continue;
        }
        const subFilter = await this.buildFilter(rel.target, val);
        const matches = await this.col(rel.target)
          .find(subFilter, { projection: { [rel.foreignField]: 1, _id: 1 } })
          .toArray();
        const ids = matches.map((m) => (rel.foreignField === "id" ? (m.id ?? String(m._id)) : m[rel.foreignField]));
        andClauses.push({ [rel.localField]: { $in: ids } });
        continue;
      }

      // Scalar / operator filter
      if (val !== null && typeof val === "object" && !(val instanceof Date) && !Array.isArray(val)) {
        const ops: Document = {};
        let hasOp = false;
        for (const [op, opVal] of Object.entries(val)) {
          if (opVal === undefined) continue;
          hasOp = true;
          if (op === "in") ops.$in = opVal;
          else if (op === "notIn") ops.$nin = opVal;
          else if (op === "not") ops.$ne = opVal;
          else if (op === "gte") ops.$gte = opVal;
          else if (op === "gt") ops.$gt = opVal;
          else if (op === "lte") ops.$lte = opVal;
          else if (op === "lt") ops.$lt = opVal;
          else if (op === "equals") ops.$eq = opVal;
          else if (op === "contains") ops.$regex = new RegExp(String(opVal), "i");
          else if (op === "startsWith") ops.$regex = new RegExp(`^${String(opVal)}`, "i");
        }
        if (hasOp) {
          filter[key] = ops;
          continue;
        }
      }

      filter[key] = val;
    }

    if (andClauses.length > 0) {
      if (Object.keys(filter).length > 0) return { $and: [filter, ...andClauses] };
      return andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
    }
    return filter;
  }

  private async buildSort(orderBy: any): Promise<Record<string, 1 | -1> | undefined> {
    if (!orderBy) return undefined;
    const arr = Array.isArray(orderBy) ? orderBy : [orderBy];
    const sort: Record<string, 1 | -1> = {};
    for (const entry of arr) {
      for (const [k, v] of Object.entries(entry)) {
        if (typeof v === "string") {
          sort[k] = v.toLowerCase() === "desc" ? -1 : 1;
        }
      }
    }
    return Object.keys(sort).length > 0 ? sort : undefined;
  }

  private async hydrate(model: string, rows: any[], include?: any, select?: any): Promise<any[]> {
    if (rows.length === 0) return rows;
    const rels = RELATIONS[model] ?? {};
    const spec = select ?? include;

    if (spec && typeof spec === "object") {
      // Load requested relations in parallel batches
      await Promise.all(
        Object.entries(spec).map(async ([field, subSpec]) => {
          if (!subSpec) return;

          if (field === "_count" && typeof subSpec === "object" && (subSpec as any).select) {
            const countSel = (subSpec as any).select as Record<string, boolean>;
            for (const [cField, enabled] of Object.entries(countSel)) {
              if (!enabled || !rels[cField]) continue;
              const rel = rels[cField];
              const localIds = [...new Set(rows.map((r) => r[rel.localField]).filter(Boolean))];
              const counts = await this.col(rel.target)
                .aggregate([
                  { $match: { [rel.foreignField]: { $in: localIds } } },
                  { $group: { _id: `$${rel.foreignField}`, cnt: { $sum: 1 } } },
                ])
                .toArray();
              const map = new Map(counts.map((c) => [c._id, c.cnt]));
              for (const r of rows) {
                r._count = r._count ?? {};
                r._count[cField] = map.get(r[rel.localField]) ?? 0;
              }
            }
            return;
          }

          const rel = rels[field];
          if (!rel) return;
          const localIds = [...new Set(rows.map((r) => r[rel.localField]).filter(Boolean))];
          if (localIds.length === 0) {
            for (const r of rows) r[field] = rel.many ? [] : null;
            return;
          }

          const subWhere = typeof subSpec === "object" && (subSpec as any).where ? (subSpec as any).where : {};
          const mergedWhere = { ...subWhere, [rel.foreignField]: { in: localIds } };
          const subFilter = await this.buildFilter(rel.target, mergedWhere);
          let cursor = this.col(rel.target).find(subFilter);
          if (typeof subSpec === "object" && (subSpec as any).orderBy) {
            const sort = await this.buildSort((subSpec as any).orderBy);
            if (sort) cursor = cursor.sort(sort);
          }
          const rawRelated = (await cursor.toArray()).map(normalizeDoc);
          const hasSelect = typeof subSpec === "object" && (subSpec as any).select;
          const hydratedRelated =
            typeof subSpec === "object"
              ? await this.hydrate(rel.target, rawRelated, (subSpec as any).include, (subSpec as any).select)
              : rawRelated;

          // Match against the unprojected foreign key so `select: { email: true }` still joins cleanly.
          if (rel.many) {
            const grouped = new Map<any, any[]>();
            rawRelated.forEach((rawItem, idx) => {
              const key = rawItem[rel.foreignField];
              const list = grouped.get(key) ?? [];
              list.push(hydratedRelated[idx]);
              grouped.set(key, list);
            });
            for (const r of rows) r[field] = grouped.get(r[rel.localField]) ?? [];
          } else {
            const byKey = new Map<any, any>();
            rawRelated.forEach((rawItem, idx) => {
              byKey.set(rawItem[rel.foreignField], hydratedRelated[idx]);
            });
            for (const r of rows) r[field] = byKey.get(r[rel.localField]) ?? null;
          }
          void hasSelect;
        })
      );
    }

    if (select && typeof select === "object") {
      return rows.map((r) => {
        const out: any = {};
        for (const [k, enabled] of Object.entries(select)) {
          if (enabled) out[k] = r[k] !== undefined ? r[k] : null;
        }
        return out;
      });
    }

    return rows;
  }

  private async sortByNestedIfNeeded(model: string, rows: any[], orderBy: any): Promise<any[]> {
    // Handles simple nested orderBy like { section: { name: "asc" } }
    if (!orderBy || rows.length <= 1) return rows;
    const arr = Array.isArray(orderBy) ? orderBy : [orderBy];
    const nested = arr.filter((e) =>
      Object.values(e).some((v) => v && typeof v === "object")
    );
    if (nested.length === 0) return rows;
    return rows.sort((a, b) => {
      for (const entry of arr) {
        for (const [k, v] of Object.entries(entry)) {
          let av: any, bv: any, dir = 1;
          if (v && typeof v === "object") {
            const [subK, subDir] = Object.entries(v)[0];
            av = a[k]?.[subK] ?? "";
            bv = b[k]?.[subK] ?? "";
            dir = String(subDir).toLowerCase() === "desc" ? -1 : 1;
          } else {
            av = a[k] ?? "";
            bv = b[k] ?? "";
            dir = String(v).toLowerCase() === "desc" ? -1 : 1;
          }
          if (av < bv) return -1 * dir;
          if (av > bv) return 1 * dir;
        }
      }
      return 0;
    });
  }

  private makeDelegate(model: string) {
    const col = () => this.col(model);

    return {
      findMany: async (args: any = {}) => {
        const filter = await this.buildFilter(model, args.where);
        let cursor = col().find(filter);
        const sort = await this.buildSort(args.orderBy);
        if (sort) cursor = cursor.sort(sort);
        if (args.skip) cursor = cursor.skip(args.skip);
        if (args.take) cursor = cursor.limit(args.take);
        let rows = (await cursor.toArray()).map(normalizeDoc);
        rows = await this.hydrate(model, rows, args.include, args.select);
        rows = await this.sortByNestedIfNeeded(model, rows, args.orderBy);
        return rows;
      },

      findFirst: async (args: any = {}) => {
        const filter = await this.buildFilter(model, args.where);
        let cursor = col().find(filter);
        const sort = await this.buildSort(args.orderBy);
        if (sort) cursor = cursor.sort(sort);
        const raw = await cursor.limit(1).next();
        if (!raw) return null;
        const [hydrated] = await this.hydrate(model, [normalizeDoc(raw)], args.include, args.select);
        return hydrated;
      },

      findUnique: async (args: any = {}) => {
        const filter = await this.buildFilter(model, args.where);
        const raw = await col().findOne(filter);
        if (!raw) return null;
        const [hydrated] = await this.hydrate(model, [normalizeDoc(raw)], args.include, args.select);
        return hydrated;
      },

      count: async (args: any = {}) => {
        const filter = await this.buildFilter(model, args.where);
        return col().countDocuments(filter);
      },

      create: async (args: any) => {
        const data = serializeData(args.data ?? {});
        const now = new Date();
        const id = data.id ?? newId();
        const doc: Record<string, any> = {
          _id: id,
          id,
          ...data,
        };
        if ((model === "user" || model === "assessment" || model === "assessmentMark" || model === "settings" || model === "healthScore") && !doc.updatedAt) {
          doc.updatedAt = now;
        }
        if (
          [
            "organization",
            "academicYear",
            "semester",
            "user",
            "bunkFlag",
            "notification",
            "parentStudent",
            "teacherAllocation",
            "assessment",
            "timetableOverride",
          ].includes(model) &&
          !doc.createdAt
        ) {
          doc.createdAt = now;
        }
        if (model === "attendance" && !doc.markedAt) doc.markedAt = now;
        if ((model === "auditLog" || model === "markAuditLog") && !doc.changedAt) doc.changedAt = now;
        if (model === "user" && doc.otpAttempts === undefined) doc.otpAttempts = 0;
        if (model === "notification" && doc.isRead === undefined) doc.isRead = false;

        await col().insertOne(doc);
        const [hydrated] = await this.hydrate(model, [normalizeDoc(doc)], args.include, args.select);
        return hydrated;
      },

      createMany: async (args: any) => {
        const items: any[] = args.data ?? [];
        if (items.length === 0) return { count: 0 };
        const now = new Date();
        const docs = items.map((raw) => {
          const data = serializeData(raw);
          const id = data.id ?? newId();
          return {
            _id: id,
            id,
            createdAt: now,
            ...(model === "notification" && data.isRead === undefined ? { isRead: false } : {}),
            ...data,
          };
        });
        const res = await col().insertMany(docs, { ordered: false });
        return { count: res.insertedCount };
      },

      update: async (args: any) => {
        const filter = await this.buildFilter(model, args.where);
        const rawData = args.data ?? {};
        const setFields: Record<string, any> = {};
        const incFields: Record<string, number> = {};

        for (const [k, v] of Object.entries(rawData)) {
          if (v === undefined) continue;
          if (v && typeof v === "object" && !(v instanceof Date) && "increment" in v) {
            incFields[k] = Number((v as any).increment);
          } else {
            setFields[k] = DATE_FIELDS.has(k) && typeof v === "string" ? new Date(v) : v;
          }
        }
        if (["user", "assessment", "assessmentMark", "settings", "healthScore"].includes(model)) {
          setFields.updatedAt = new Date();
        }

        const updateDoc: Document = {};
        if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
        if (Object.keys(incFields).length > 0) updateDoc.$inc = incFields;

        const res = await col().findOneAndUpdate(filter, updateDoc, { returnDocument: "after" });
        if (!res) throw new Error(`${model} record not found for update`);
        const [hydrated] = await this.hydrate(model, [normalizeDoc(res)], args.include, args.select);
        return hydrated;
      },

      updateMany: async (args: any) => {
        const filter = await this.buildFilter(model, args.where);
        const data = serializeData(args.data ?? {});
        const res = await col().updateMany(filter, { $set: data });
        return { count: res.modifiedCount };
      },

      upsert: async (args: any) => {
        const filter = await this.buildFilter(model, args.where);
        const existing = await col().findOne(filter);
        if (existing) {
          return this.makeDelegate(model).update({
            where: { id: existing.id ?? String(existing._id) },
            data: args.update,
            include: args.include,
            select: args.select,
          });
        }
        return this.makeDelegate(model).create({
          data: args.create,
          include: args.include,
          select: args.select,
        });
      },

      delete: async (args: any) => {
        const filter = await this.buildFilter(model, args.where);
        const existing = await col().findOneAndDelete(filter);
        if (!existing) throw new Error(`${model} record not found for delete`);
        return normalizeDoc(existing);
      },

      deleteMany: async (args: any = {}) => {
        const filter = await this.buildFilter(model, args.where);
        const res = await col().deleteMany(filter);
        return { count: res.deletedCount };
      },

      groupBy: async (args: any) => {
        const filter = await this.buildFilter(model, args.where);
        const by: string[] = Array.isArray(args.by) ? args.by : [args.by];
        const groupId: Document = {};
        for (const f of by) groupId[f] = `$${f}`;

        const pipeline: Document[] = [
          { $match: filter },
          { $group: { _id: groupId, __countAll: { $sum: 1 } } },
        ];
        const raw = await col().aggregate(pipeline).toArray();
        return raw.map((row) => {
          const out: Record<string, any> = {};
          for (const f of by) {
            const val = row._id[f];
            out[f] = DATE_FIELDS.has(f) && val && !(val instanceof Date) ? new Date(val) : val;
          }
          if (args._count) {
            out._count = args._count === true ? row.__countAll : { _all: row.__countAll };
          }
          return out;
        });
      },
    };
  }
}

let cachedClient: MongoPrismaClient | null = null;
let cachedKey = "";

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection("attendance").createIndex({ id: 1 }),
    db.collection("attendance").createIndex({ semesterId: 1, countsForAttendance: 1, sectionId: 1, date: 1 }),
    db.collection("attendance").createIndex({ sectionId: 1, date: 1, hourNumber: 1 }),
    db.collection("attendance").createIndex({ studentId: 1, semesterId: 1 }),
    db.collection("audit_logs").createIndex({ id: 1 }),
    db.collection("audit_logs").createIndex({ attendanceId: 1 }),
    db.collection("audit_logs").createIndex({ changedAt: -1 }),
    db.collection("timetables").createIndex({ id: 1 }),
    db.collection("timetables").createIndex({ sectionId: 1, semesterId: 1, dayOfWeek: 1, hourNumber: 1 }),
    db.collection("assessments").createIndex({ id: 1 }),
    db.collection("assessments").createIndex({ semesterId: 1, sectionId: 1, subjectId: 1 }),
    db.collection("assessment_marks").createIndex({ id: 1 }),
    db.collection("assessment_marks").createIndex({ studentId: 1 }),
    db.collection("teacher_allocations").createIndex({ id: 1 }),
    db.collection("teacher_allocations").createIndex({ facultyId: 1, sectionId: 1, subjectId: 1 }),
    db.collection("users").createIndex({ id: 1 }),
    db.collection("users").createIndex({ email: 1 }),
    db.collection("users").createIndex({ organizationId: 1, role: 1 }),
    db.collection("faculty").createIndex({ id: 1 }),
    db.collection("faculty").createIndex({ userId: 1 }),
    db.collection("students").createIndex({ id: 1 }),
    db.collection("students").createIndex({ sectionId: 1, status: 1, rollNo: 1 }),
    db.collection("sections").createIndex({ id: 1 }),
    db.collection("sections").createIndex({ semesterId: 1 }),
    db.collection("hour_configs").createIndex({ id: 1 }),
    db.collection("hour_configs").createIndex({ semesterId: 1, dayOfWeek: 1, hourNumber: 1 }),
  ]).catch((err) => {
    console.warn("[mongoAdapter] Index creation warning:", err?.message ?? err);
  });
}

export async function getMongoClient(uri: string, dbName: string): Promise<MongoPrismaClient> {
  const key = `${uri}/${dbName}`;
  if (cachedClient && cachedKey === key) return cachedClient;

  const client = new MongoClient(uri);
  await client.connect();
  await ensureIndexes(client.db(dbName));
  cachedClient = new MongoPrismaClient(client, dbName);
  cachedKey = key;
  return cachedClient;
}
