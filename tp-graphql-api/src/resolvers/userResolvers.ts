import { requireAuth } from "./helpers"
import type { Context } from "../types/context"

export const userResolvers = {
  Query: {
    me: (_: unknown, __: unknown, context: Context) => {
      const userId = requireAuth(context)
      return context.prisma.user.findUnique({ where: { id: userId } })
    },
  },

  User: {
    orders: (parent: { id: string }, _: unknown, { prisma }: Context) =>
      prisma.order.findMany({ where: { userId: parent.id } }),
  },
}