/**
 * Lesson 0005 — ✅ Given: lesson 0004's server, now on SQLite.
 *
 *   bun src/0005/server.ts
 *
 * Compare with ../0004/server.ts: one line changed. The rules live in
 * portal.db, so they survive a restart.
 */
import { Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { ApiRoutes } from "../0004/handlers"
import { layerSqlite } from "./sql"

const app = HttpRouter.toWebHandler(
  ApiRoutes.pipe(
    Layer.provide(layerSqlite("portal.db")),
    Layer.provide(HttpServer.layerServices),
  ),
)

const server = Bun.serve({
  port: 3000,
  fetch: (request) => app.handler(request),
})
console.log(`Redirect portal on http://localhost:${server.port} (portal.db)`)
