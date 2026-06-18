import { GraphQLError } from "graphql"
import type { Context } from "../types/context"

export function requireAuth(context: Context): string {
  if (!context.userId) {
    throw new GraphQLError("Non authentifié", {
      extensions: { code: "UNAUTHENTICATED" },
    })
  }
  return context.userId
}