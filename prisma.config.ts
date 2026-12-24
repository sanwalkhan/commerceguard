import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// The Prisma CLI does not read .env.local by itself; Next.js does.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Unset during `prisma generate` on a build machine, which needs no database.
  datasource: { url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || "" },
});
