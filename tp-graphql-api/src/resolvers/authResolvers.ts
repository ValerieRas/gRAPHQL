import { GraphQLError } from "graphql"
import { hashPassword, comparePassword, signToken } from "../lib/auth"
import type { Context } from "../types/context"

export const authResolvers = {
  Mutation: {
    register: async (
      _: unknown,
      args: { email: string; password: string; name?: string },
      { prisma }: Context,
    ) => {
      const existing = await prisma.user.findUnique({
        where: { email: args.email },
      })
      if (existing) {
        throw new GraphQLError("Email déjà utilisé", {
          extensions: { code: "BAD_USER_INPUT" },
        })
      }
      const password = await hashPassword(args.password)
      const user = await prisma.user.create({
        data: { email: args.email, password, name: args.name },
      })
      return { token: signToken(user.id), user }
    },

    login: async (
      _: unknown,
      args: { email: string; password: string },
      { prisma }: Context,
    ) => {
      const user = await prisma.user.findUnique({
        where: { email: args.email },
      })
      const valid =
        user && (await comparePassword(args.password, user.password))
      if (!valid) {
        throw new GraphQLError("Identifiants invalides", {
          extensions: { code: "UNAUTHENTICATED" },
        })
      }
      return { token: signToken(user.id), user }
    },
  },
}