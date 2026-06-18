export const typeDefs = `#graphql
  scalar DateTime

  enum OrderStatus {
    PENDING
    CONFIRMED
    SHIPPED
    CANCELLED
  }

  type User {
    id: ID!
    email: String!
    name: String
    createdAt: DateTime!
    orders: [Order!]!
  }

  type Product {
    id: ID!
    name: String!
    description: String
    price: Float!
    stock: Int!
    createdAt: DateTime!
  }

  type Order {
    id: ID!
    status: OrderStatus!
    createdAt: DateTime!
    user: User!
    items: [OrderItem!]!
    total: Float!
  }

  type OrderItem {
    id: ID!
    quantity: Int!
    unitPrice: Float!
    product: Product!
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type Query {
    products(search: String, minPrice: Float, maxPrice: Float, limit: Int, offset: Int): ProductsResult!
    product(id: ID!): Product
    myOrders: [Order!]!
    order(id: ID!): Order
    me: User!
  }

  type Mutation {
    register(email: String!, password: String!, name: String): AuthPayload!
    login(email: String!, password: String!): AuthPayload!
    createProduct(name: String!, description: String, price: Float!, stock: Int): Product!
    updateProduct(id: ID!, name: String, description: String, price: Float, stock: Int): Product!
    deleteProduct(id: ID!): Boolean!
    createOrder(items: [OrderItemInput!]!): Order!
    updateOrderStatus(id: ID!, status: OrderStatus!): Order!
  }

  type ProductsResult {
  items: [Product!]!
  total: Int!
  }

  input OrderItemInput {
    productId: ID!
    quantity: Int!
  }

`