import "dotenv/config"
import { prisma } from "./lib/prisma"
import { verifyToken } from "./lib/auth"
import { createProductLoader } from "./lib/loaders"
import type { Context } from "./types/context"

export async function createContext({ req }: { req: any }): Promise<Context> {
  const authHeader = req.headers["authorization"] ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null
  const payload = token ? verifyToken(token) : null

  return {
    prisma,
    userId: payload?.userId ?? null,
    loaders: {
      product: createProductLoader(),
    },
  }
}