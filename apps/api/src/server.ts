/**
 * Node.js API server entrypoint — MongoDB ("SRET") + standard SMTP (Nodemailer).
 * Zero Cloudflare Workers, zero Wrangler, zero D1/SQLite.
 */
import "dotenv/config";
import crypto from "node:crypto";
import { serve } from "@hono/node-server";
import { getMongoClient } from "@attendance/db";
import app from "./index";
import type { Bindings } from "./types";

const PORT = Number(process.env.PORT ?? 8787);

const env: Bindings = {
  MONGODB_URI: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017",
  MONGODB_DB: process.env.MONGODB_DB ?? "SRET",
  JWT_SECRET: process.env.JWT_SECRET ?? crypto.randomBytes(32).toString("hex"),
  JWT_EXPIRY_SECONDS: process.env.JWT_EXPIRY_SECONDS ?? "3600",
  SMTP_HOST: process.env.SMTP_HOST ?? "smtp.gmail.com",
  SMTP_PORT: process.env.SMTP_PORT ?? "587",
  SMTP_USER: process.env.SMTP_USER ?? "",
  SMTP_PASS: process.env.SMTP_PASS ?? "",
  SMTP_FROM: process.env.SMTP_FROM,
  OTP_TTL_MINUTES: process.env.OTP_TTL_MINUTES ?? "10",
  TEMP_STUDENT_PASSWORD: process.env.TEMP_STUDENT_PASSWORD ?? crypto.randomBytes(12).toString("base64url"),
};

async function start() {
  // Verify MongoDB connection eagerly so startup fails loudly if mongod isn't running.
  await getMongoClient(env.MONGODB_URI, env.MONGODB_DB);
  console.log(`Connected to MongoDB: ${env.MONGODB_URI}/${env.MONGODB_DB}`);
  console.log(
    `SMTP configured: ${env.SMTP_HOST}:${env.SMTP_PORT} (${env.SMTP_USER ? "authenticated" : "set SMTP_USER & SMTP_PASS in apps/api/.env"})`
  );

  serve(
    {
      fetch: (request) => app.fetch(request, env),
      port: PORT,
    },
    (info) => {
      console.log(`API running on http://127.0.0.1:${info.port} (Node.js + MongoDB + SMTP)`);
    }
  );
}

start().catch((err) => {
  console.error("Failed to start API server:", err);
  process.exit(1);
});
