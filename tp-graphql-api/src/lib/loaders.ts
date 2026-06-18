import DataLoader from "dataloader"
import { prisma } from "./prisma"
import type { Product } from "../../generated/prisma/client"

export function createProductLoader() {
  return new DataLoader<string, Product>(async (ids) => {
    const products = await prisma.product.findMany({
      where: { id: { in: [...ids] } },
    })
    const map = new Map(products.map((p) => [p.id, p]))
    return ids.map(
      (id) => map.get(id) ?? new Error(`Produit ${id} introuvable`),
    )
  })
}