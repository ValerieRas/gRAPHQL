import { requireAuth } from "./helpers"
import type { Context } from "../types/context"

export const productResolvers = {
  Query: {
    products: (_: unknown, __: unknown, { prisma }: Context) =>
      prisma.product.findMany({ 
        where: {},
        orderBy: { createdAt: "desc" }
      }),

    product: (_: unknown, { id }: { id: string }, { prisma }: Context) =>
      prisma.product.findUnique({ where: { id } }),
  },

  Mutation: {
    createProduct: (
      _: unknown,
      args: {
        name: string
        description?: string
        price: number
        stock?: number
      },
      context: Context,
    ) => {
      requireAuth(context)
      return context.prisma.product.create({
        data: { ...args, stock: args.stock ?? 0 },
      })
    },

    updateProduct: (
      _: unknown,
      {
        id,
        ...data
      }: {
        id: string
        name?: string
        description?: string
        price?: number
        stock?: number
      },
      context: Context,
    ) => {
      requireAuth(context)
      return context.prisma.product.update({ where: { id }, data })
    },

    deleteProduct: async (
      _: unknown,
      { id }: { id: string },
      context: Context,
    ) => {
      requireAuth(context)
      await context.prisma.product.delete({ where: { id } })
      return true
    },
  },
}