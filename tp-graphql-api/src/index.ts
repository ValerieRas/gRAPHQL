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