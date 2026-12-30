import { defineConfig } from "drizzle-kit";

// Schema generation and drift checks do not need a live database.
const url = process.env.DATABASE_URL;
export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  ...(url ? { dbCredentials: { url } } : {}),
});
