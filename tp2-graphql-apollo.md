# TP 2 — API GraphQL avec Apollo Server & Prisma

**Durée estimée :** demi-journée (3h30 à 4h)  
**Niveau :** Master Développement Fullstack  
**Stack :** Node.js, Apollo Server 4, Prisma 7, SQLite, TypeScript

---

## Objectifs pédagogiques

- Comprendre les concepts fondamentaux de GraphQL (schema-first, types, resolvers)
- Distinguer **Query**, **Mutation** et les avantages sur une API REST
- Implémenter un **contexte** Apollo pour l'authentification par token JWT
- Gérer les **relations** entre types via des resolvers imbriqués
- Utiliser les **variables** et **opérations nommées** dans les requêtes GraphQL
- Appréhender le problème N+1 et sa solution via **DataLoader**

---

## Contexte

Même domaine métier que le TP 1 (e-commerce léger), abordé différemment. Vous allez construire une **API GraphQL standalone** avec Apollo Server. L'authentification se fait via un **token JWT** passé en header.

Vous testerez l'API avec l'extension VS Code **REST Client** (fichiers `.http`) et avec **Apollo Sandbox** disponible à `http://localhost:4000`.

---

## ⚠️ Note sur Prisma 7

Mêmes changements que le TP 1 :

- Connexion configurée dans `prisma.config.ts` (plus dans `schema.prisma`)
- Client généré dans `generated/prisma/` (plus dans `node_modules/@prisma/client`)
- `PrismaClient` requiert un driver adapter : `@prisma/adapter-better-sqlite3`

---

## Étape 0 — Mise en place du projet

### 0.1 Initialisation

```bash
mkdir tp-graphql-api && cd tp-graphql-api
npm init -y
```

### 0.2 Dépendances

```bash
# GraphQL
npm install @apollo/server graphql

# ORM et driver SQLite
npm install prisma @prisma/client @prisma/adapter-better-sqlite3 better-sqlite3
npm install dotenv jsonwebtoken bcryptjs

# Dev
npm install -D typescript ts-node @types/node \
  @types/better-sqlite3 @types/jsonwebtoken @types/bcryptjs nodemon
```

### 0.3 TypeScript

Créez `tsconfig.json` :

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src/**/*", "prisma.config.ts"],
  "exclude": ["node_modules"]
}
```

Dans `package.json`, ajoutez :

```json
"scripts": {
  "dev": "nodemon --watch src --ext ts --exec ts-node src/index.ts",
  "build": "tsc",
  "start": "node dist/index.js"
}
```

### 0.4 Prisma — schema

Créez `prisma/schema.prisma` :

```prisma
generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "sqlite"
}

model User {
  id        String   @id @default(cuid())
  email     String   @unique
  name      String?
  password  String
  createdAt DateTime @default(now())
  orders    Order[]
}

model Product {
  id          String      @id @default(cuid())
  name        String
  description String?
  price       Float
  stock       Int         @default(0)
  createdAt   DateTime    @default(now())
  orderItems  OrderItem[]
}

model Order {
  id        String      @id @default(cuid())
  userId    String
  status    String      @default("PENDING")
  createdAt DateTime    @default(now())
  user      User        @relation(fields: [userId], references: [id])
  items     OrderItem[]
}

model OrderItem {
  id        String  @id @default(cuid())
  orderId   String
  productId String
  quantity  Int
  unitPrice Float
  order     Order   @relation(fields: [orderId], references: [id])
  product   Product @relation(fields: [productId], references: [id])
}
```

### 0.5 Prisma — config

Créez `prisma.config.ts` à la racine :

```typescript
import "dotenv/config"
import { defineConfig, env } from "prisma/config"

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
})
```

### 0.6 Variables d'environnement

```env
DATABASE_URL="file:./prisma/dev.db"
JWT_SECRET="super-secret-jwt-key-32-chars-min"
```

### 0.7 Migration et génération

```bash
npx prisma migrate dev --name init
npx prisma generate
```

> ❓ **Question** : À la différence du TP 1, ici l'auth se fait via un token JWT en header. Quels sont les avantages et inconvénients de chaque approche ?


---

## Étape 1 — Utilitaires

Créez `src/lib/prisma.ts` :

```typescript
import "dotenv/config"
import { PrismaClient } from "../../generated/prisma/client"
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3"

declare global {
  var prisma: PrismaClient | undefined
}

function createPrismaClient() {
  const adapter = new PrismaBetterSqlite3({
    url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
  })
  return new PrismaClient({ adapter })
}

export const prisma = global.prisma ?? createPrismaClient()
if (process.env.NODE_ENV !== "production") global.prisma = prisma
```

Créez `src/lib/auth.ts` :

```typescript
import jwt from "jsonwebtoken"
import bcrypt from "bcryptjs"

const SECRET = process.env.JWT_SECRET!

export const hashPassword = (password: string) => bcrypt.hash(password, 10)
export const comparePassword = (password: string, hash: string) =>
  bcrypt.compare(password, hash)

export const signToken = (userId: string) =>
  jwt.sign({ userId }, SECRET, { expiresIn: "7d" })

export const verifyToken = (token: string): { userId: string } | null => {
  try {
    return jwt.verify(token, SECRET) as { userId: string }
  } catch {
    return null
  }
}
```

> ❓ **Question** : Que contient un token JWT ? Est-il chiffré ou simplement encodé ? Quelles données ne doit-on **jamais** y stocker ?
3 parties, encodé mais le dernier est chiffré. Les données sensibles, les mot de passe. 

---

## Étape 2 — Schema GraphQL (30 min)

Le schema est le **contrat** de votre API. Il est défini en SDL (Schema Definition Language).

Créez `src/schema/typeDefs.ts` :

```typescript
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
    products: [Product!]!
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

  input OrderItemInput {
    productId: ID!
    quantity: Int!
  }
`
```

> ❓ **Question** : Expliquez la différence entre `String` et `String!`. Pourquoi `product(id: ID!)` retourne `Product` (nullable) et non `Product!` ?
! informe que c'est obligatoire. 
Pas sur qu'il y a un produit avec cet id

> ❓ **Question** : Que représente le type `input` (`OrderItemInput`) ? Pourquoi ne peut-on pas réutiliser directement le type `OrderItem` en argument de mutation ?
input reçoit la donnée
Ne peut pas mettre de type dans une mutation
---

## Étape 3 — Contexte et types

Le **contexte** Apollo est un objet partagé entre tous les resolvers d'une même requête.

Créez `src/types/context.ts` :

```typescript
import { PrismaClient } from "../../generated/prisma/client"

export interface Context {
  prisma: PrismaClient
  userId: string | null
}
```

Créez `src/context.ts` :

```typescript
import { prisma } from "./lib/prisma"
import { verifyToken } from "./lib/auth"
import type { Context } from "./types/context"

export async function createContext({ req }: { req: any }): Promise<Context> {
  const authHeader = req.headers["authorization"] ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null

  const payload = token ? verifyToken(token) : null

  return {
    prisma,
    userId: payload?.userId ?? null,
  }
}
```

> ❓ **Question** : Le contexte est recréé à chaque requête GraphQL. Pourquoi est-ce important pour la sécurité ? Que se passerait-il si le contexte était partagé entre toutes les requêtes ?
Contrôle le token à chaque requêtre 
imutabilité le context de l'utilisateur A doit lui retourné lles données qui lui correspond
Le contexte ne devrait pas être partagé et recréé à chaqque fois

---

## Étape 4 — Resolvers (60 min)

### 4.1 Helper d'authentification

Créez `src/resolvers/helpers.ts` :

```typescript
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
```

### 4.2 Resolvers Auth

Créez `src/resolvers/authResolvers.ts` :

```typescript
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
```

### 4.3 Resolvers Produits

Créez `src/resolvers/productResolvers.ts` :

```typescript
import { requireAuth } from "./helpers"
import type { Context } from "../types/context"

export const productResolvers = {
  Query: {
    products: (_: unknown, __: unknown, { prisma }: Context) =>
      prisma.product.findMany({ orderBy: { createdAt: "desc" } }),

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
```

### 4.4 Resolvers Commandes

Créez `src/resolvers/orderResolvers.ts` :

```typescript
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
```

### 4.5 Resolvers Utilisateur

Créez `src/resolvers/userResolvers.ts` :

```typescript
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
```

### 4.6 Fusion des resolvers

Créez `src/resolvers/index.ts` :

```typescript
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
```

> ❓ **Question** : Les resolvers `Order.user` et `Order.items` sont des **resolvers de relation**. Quand sont-ils appelés ? Si le client ne demande pas le champ `user` dans sa query, la requête SQL est-elle exécutée ?
S'il n'est pas demandé la requête ne sera pas exécuté

---

## Étape 5 — Serveur Apollo

Créez `src/index.ts` :

```typescript
import "dotenv/config"
import { ApolloServer } from "@apollo/server"
import { startStandaloneServer } from "@apollo/server/standalone"
import { typeDefs } from "./schema/typeDefs"
import { resolvers } from "./resolvers"
import { createContext } from "./context"

async function main() {
  const server = new ApolloServer({
    typeDefs,
    resolvers,
  })

  const { url } = await startStandaloneServer(server, {
    listen: { port: 4000 },
    context: createContext,
  })

  console.log(`🚀 Serveur GraphQL prêt sur ${url}`)
}

main().catch(console.error)
```

```bash
npm run dev
```

Ouvrez `http://localhost:4000` — **Apollo Sandbox** est disponible pour explorer le schema.

---

## Étape 6 — Tests REST Client (30 min)

GraphQL n'expose qu'**un seul endpoint** (`POST /`). REST Client supporte GraphQL nativement via le header `X-REQUEST-TYPE: GraphQL` — la query s'écrit alors en clair, et les variables dans un bloc JSON séparé en dessous, sans avoir à tout mettre en string sur une ligne.

Créez `requests/graphql.http` :

```http
### Variables globales
@baseUrl = http://localhost:4000
# Collez votre token JWT ici après login
@token = VOTRE_TOKEN_JWT_ICI

### ── AUTH ─────────────────────────────────────────────

### Inscription
POST {{baseUrl}}/
Content-Type: application/json
X-REQUEST-TYPE: GraphQL

mutation Register($email: String!, $password: String!, $name: String) {
  register(email: $email, password: $password, name: $name) {
    token
    user {
      id
      email
      name
    }
  }
}

{
  "email": "alice@example.com",
  "password": "password123",
  "name": "Alice"
}

###

### Connexion — copiez le token retourné dans @token ci-dessus
POST {{baseUrl}}/
Content-Type: application/json
X-REQUEST-TYPE: GraphQL

mutation Login($email: String!, $password: String!) {
  login(email: $email, password: $password) {
    token
    user {
      id
      email
    }
  }
}

{
  "email": "alice@example.com",
  "password": "password123"
}

###

### Mon profil
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

query {
  me {
    id
    email
    name
    createdAt
  }
}

### ── PRODUITS ──────────────────────────────────────────

### Lister les produits (public, sans token)
POST {{baseUrl}}/
Content-Type: application/json
X-REQUEST-TYPE: GraphQL

query {
  products {
    id
    name
    price
    stock
  }
}

###

### Créer un produit (auth requise)
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

mutation CreateProduct($name: String!, $price: Float!, $stock: Int, $description: String) {
  createProduct(name: $name, price: $price, stock: $stock, description: $description) {
    id
    name
    price
    stock
  }
}

{
  "name": "Casque audio BT",
  "description": "Casque sans fil Bluetooth 5.0",
  "price": 89.99,
  "stock": 50
}

###

### Créer un produit sans token → doit retourner une erreur UNAUTHENTICATED
POST {{baseUrl}}/
Content-Type: application/json
X-REQUEST-TYPE: GraphQL

mutation {
  createProduct(name: "Test", price: 10) {
    id
  }
}

###

### Modifier un produit (remplacez l'id dans les variables)
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

mutation UpdateProduct($id: ID!, $stock: Int) {
  updateProduct(id: $id, stock: $stock) {
    id
    name
    stock
  }
}

{
  "id": "REMPLACER_PAR_ID_PRODUIT",
  "stock": 30
}

### ── COMMANDES ─────────────────────────────────────────

### Créer une commande
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

mutation CreateOrder($items: [OrderItemInput!]!) {
  createOrder(items: $items) {
    id
    status
    total
    items {
      quantity
      unitPrice
      product {
        name
      }
    }
  }
}

{
  "items": [
    { "productId": "REMPLACER_PAR_ID_PRODUIT", "quantity": 2 }
  ]
}

###

### Mes commandes avec détails imbriqués
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

query {
  myOrders {
    id
    status
    createdAt
    total
    items {
      quantity
      unitPrice
      product {
        name
        price
      }
    }
  }
}

###

### Changer le statut d'une commande
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

mutation UpdateStatus($id: ID!, $status: OrderStatus!) {
  updateOrderStatus(id: $id, status: $status) {
    id
    status
  }
}

{
  "id": "REMPLACER_PAR_ID_COMMANDE",
  "status": "CONFIRMED"
}

###

### Stock insuffisant → doit retourner une erreur métier
POST {{baseUrl}}/
Content-Type: application/json
Authorization: Bearer {{token}}
X-REQUEST-TYPE: GraphQL

mutation {
  createOrder(items: [{ productId: "REMPLACER", quantity: 99999 }]) {
    id
  }
}
```

> 💡 **Comment ça marche ?** Le header `X-REQUEST-TYPE: GraphQL` indique à REST Client de sérialiser automatiquement la requête au format attendu par Apollo : `{ "query": "...", "variables": {...} }`. La query s'écrit en clair avec indentation, et les variables dans le bloc JSON qui suit (séparé par une ligne vide). Pas de variables → pas de bloc JSON.



> ❓ **Question** : Contrairement à REST, toutes les requêtes GraphQL retournent **HTTP 200**, même en cas d'erreur. Où se trouvent les erreurs dans la réponse JSON ? Quelle propriété du body faut-il inspecter ?
Dans le tableau errors[], on a les messages d'erreur. 

> ❓ **Question** : Dans la query `myOrders` avec `items { product { name } }`, dessinez le graphe d'appels de resolvers. Combien de requêtes SQL sont exécutées si vous avez 3 commandes avec 2 items chacune ?
 1 pour les order, 3 pour les items et 6 pour les produits
---

## Étape 7 — Problème N+1 et DataLoader

### Observez le problème

Avec les logs Prisma activés, exécutez la query `myOrders` avec les items et produits imbriqués. Observez dans le terminal : **une requête SQL par `OrderItem`** pour charger le produit associé. C'est le **problème N+1**.

### Solution : DataLoader

```bash
npm install dataloader
```

Créez `src/lib/loaders.ts` :

```typescript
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
```

Mettez à jour `src/types/context.ts` :

```typescript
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
```

Mettez à jour `src/context.ts` pour instancier le loader à chaque requête :

```typescript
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
```

Dans `src/resolvers/orderResolvers.ts`, remplacez `OrderItem.product` :

```typescript
OrderItem: {
  product: (parent: { productId: string }, _: unknown, { loaders }: Context) =>
    loaders.product.load(parent.productId),
},
```

Relancez la même query et comparez le nombre de requêtes SQL dans les logs.

> ❓ **Question** : Pourquoi le loader doit-il être instancié à chaque requête GraphQL et non une seule fois au démarrage du serveur ?
POur isoler chacune des requêtes. 
---

## Récapitulatif — Comparaison REST vs GraphQL

|                | REST (TP 1)                     | GraphQL (TP 2)                                       |
| -------------- | ------------------------------- | ---------------------------------------------------- |
| **Contrat**    | Convention d'URL + méthode HTTP | Schema SDL fortement typé                            |
| **Sur-fetch**  | Toujours tous les champs        | Le client sélectionne exactement ce dont il a besoin |
| **Sous-fetch** | Plusieurs requêtes nécessaires  | Relations résolues en une passe                      |
| **Erreurs**    | HTTP status codes               | `errors[]` dans la réponse, HTTP toujours 200        |
| **Discovery**  | OpenAPI/Swagger                 | Introspection native + Sandbox                       |
| **Auth**       | Cookie de session (stateful)    | Token JWT en header (stateless)                      |

---

## Bonus

### 🟡 Bonus 1 — Filtres sur `products`

Ajoutez des arguments à la query `products` dans le schema :

```graphql
products(search: String, minPrice: Float, maxPrice: Float, limit: Int, offset: Int): ProductsResult!

type ProductsResult {
  items: [Product!]!
  total: Int!
}
```

Implémentez le resolver avec Prisma (`where`, `take`, `skip`).

Testez :

```http
POST {{baseUrl}}/
Content-Type: application/json

{
  "query": "query { products(search: \"casque\", minPrice: 20, limit: 5) { items { id name price } total } }"
}
```

### 🟡 Bonus 2 — Champ `inStock` calculé

Ajoutez `inStock: Boolean!` au type `Product`. Ce champ n'existe pas en base — calculez-le depuis `stock` dans un resolver :

```typescript
Product: {
  inStock: (parent: { stock: number }) => parent.stock > 0,
},
```

### 🔴 Bonus 3 — Loader pour les utilisateurs

Implémentez un `userLoader` pour le resolver `Order.user`, sur le même modèle que `productLoader`. Observez la réduction du nombre de requêtes SQL quand plusieurs commandes appartiennent au même utilisateur.

### 🔴 Bonus 4 — Fragments dans les requêtes REST Client

Refactorisez `graphql.http` pour éviter la répétition des champs. Comme les fragments doivent être inline dans la query string, utilisez la syntaxe :

```json
{
  "query": "fragment ProductFields on Product { id name price stock } query { products { ...ProductFields } }"
}
```

### ⚫ Bonus 5 — Scalar custom `PositiveFloat`

Ajoutez un scalar `PositiveFloat` qui rejette toute valeur ≤ 0, et utilisez-le pour le champ `price`. Un prix négatif doit provoquer une erreur de validation au niveau du schema, avant d'atteindre le resolver.

Indice : explorez la librairie `graphql-scalars`.

---

## Critères d'évaluation suggérés

- [ ] Le schema est cohérent et les `!` sont justifiés
- [ ] Les mutations protégées retournent une erreur `UNAUTHENTICATED` sans token
- [ ] La transaction de commande gère les erreurs de stock
- [ ] Les resolvers de relations fonctionnent (`Order.user`, `Order.items`, `OrderItem.product`)
- [ ] Le champ calculé `Order.total` retourne la bonne valeur
- [ ] (Bonus) Le DataLoader réduit le nombre de requêtes SQL dans les logs
