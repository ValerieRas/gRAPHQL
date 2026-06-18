import { PrismaClient } from "../../generated/prisma/client"
import DataLoader from "dataloader"
import type { Product } from "../../generated/prisma/client"

export interface Context {
  prisma: PrismaClient
  userId: string | null
  loaders: {
    product: DataLoader<string, Product>
  }
}