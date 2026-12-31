import type { MiddlewareHandler } from "hono";
import { getMongoClient } from "@attendance/db";
import type { AppEnv } from "../types";

export const prismaMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const uri = c.env.MONGODB_URI ?? process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
  const dbName = c.env.MONGODB_DB ?? process.env.MONGODB_DB ?? "SRET";
  const db = await getMongoClient(uri, dbName);
  c.set("prisma", db);
  await next();
};
