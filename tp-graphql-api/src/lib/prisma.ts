import "dotenv/config"
import { PrismaClient } from "../../generated/prisma/client"
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3"

declare global {
  var prisma: PrismaClient | undefined
}

function createPrismaClient() {
  const adapter = new PrismaBetterSqlite3({
    url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
  })
  return new PrismaClient({ adapter })
}

export const prisma = global.prisma ?? createPrismaClient()
if (process.env.NODE_ENV !== "production") global.prisma = prisma