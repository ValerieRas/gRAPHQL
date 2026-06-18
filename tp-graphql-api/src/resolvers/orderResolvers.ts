import { GraphQLError } from "graphql"
import { requireAuth } from "./helpers"
import type { Context } from "../types/context"

export const orderResolvers = {
  Query: {
    myOrders: (_: unknown, __: unknown, context: Context) => {
      const userId = requireAuth(context)
      return context.prisma.order.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      })
    },

    order: async (_: unknown, { id }: { id: string }, context: Context) => {
      const userId = requireAuth(context)
      const order = await context.prisma.order.findFirst({
        where: { id, userId },
      })
      if (!order)
        throw new GraphQLError("Introuvable", {
          extensions: { code: "NOT_FOUND" },
        })
      return order
    },
  },

  Mutation: {
    createOrder: async (
      _: unknown,
      { items }: { items: { productId: string; quantity: number }[] },
      context: Context,
    ) => {
      const userId = requireAuth(context)

      const products = await context.prisma.product.findMany({
        where: { id: { in: items.map((i) => i.productId) } },
      })

      for (const item of items) {
        const product = products.find((p) => p.id === item.productId)
        if (!product)
          throw new GraphQLError(`Produit ${item.productId} introuvable`)
        if (product.stock < item.quantity)
          throw new GraphQLError(`Stock insuffisant pour ${product.name}`)
      }

      return context.prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            userId,
            items: {
              create: items.map((item) => ({
                productId: item.productId,
                quantity: item.quantity,
                unitPrice: products.find((p) => p.id === item.productId)!.price,
              })),
            },
          },
        })
        for (const item of items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { decrement: item.quantity } },
          })
        }
        return order
      })
    },

    updateOrderStatus: async (
      _: unknown,
      { id, status }: { id: string; status: string },
      context: Context,
    ) => {
      const userId = requireAuth(context)
      const order = await context.prisma.order.findFirst({
        where: { id, userId },
      })
      if (!order) throw new GraphQLError("Introuvable")
      return context.prisma.order.update({ where: { id }, data: { status } })
    },
  },

  Order: {
    user: (parent: { userId: string }, _: unknown, { prisma }: Context) =>
      prisma.user.findUnique({ where: { id: parent.userId } }),

    items: (parent: { id: string }, _: unknown, { prisma }: Context) =>
      prisma.orderItem.findMany({ where: { orderId: parent.id } }),

    total: async (parent: { id: string }, _: unknown, { prisma }: Context) => {
      const items = await prisma.orderItem.findMany({
        where: { orderId: parent.id },
      })
      return items.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      )
    },
  },

  OrderItem: {
    product: (parent: { productId: string }, _: unknown, { prisma }: Context) =>
      prisma.product.findUnique({ where: { id: parent.productId } }),
  },
}