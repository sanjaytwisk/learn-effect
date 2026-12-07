import { Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { ApiRoutes } from "./handlers"
import { layerSqlite } from "./sql"

const app = HttpRouter.toWebHandler(
  ApiRoutes.pipe(
    Layer.provide(layerSqlite("portal.db")),
    // Layer.provide(RedirectRepo.layerMemory),
    Layer.provide(HttpServer.layerServices),
  ),
)

const server = Bun.serve({
  port: 3000,
  fetch: (request) => app.handler(request),
})
console.log(`Redirect portal on http://localhost:${server.port} (portal.db)`)
