import { authResolvers } from "./authResolvers"
import { productResolvers } from "./productResolvers"
import { orderResolvers } from "./orderResolvers"
import { userResolvers } from "./userResolvers"

export const resolvers = {
  Query: {
    ...productResolvers.Query,
    ...orderResolvers.Query,
    ...userResolvers.Query,
  },
  Mutation: {
    ...authResolvers.Mutation,
    ...productResolvers.Mutation,
    ...orderResolvers.Mutation,
  },
  Order: orderResolvers.Order,
  OrderItem: orderResolvers.OrderItem,
  User: userResolvers.User,
}