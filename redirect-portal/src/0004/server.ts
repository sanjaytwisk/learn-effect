/**
 * Lesson 0004 — ✅ Given: serve the portal on http://localhost:3000
 *
 *   bun src/0004/server.ts
 *
 * HttpRouter.toWebHandler turns the API layer into a plain
 * `(Request) => Promise<Response>`, which is exactly what Bun.serve wants.
 * (A dedicated Bun platform package exists too; this keeps us on `effect` only.)
 */
import { Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { RedirectRepo } from "../0003/repo"
import { ApiRoutes } from "./handlers"

const app = HttpRouter.toWebHandler(
  ApiRoutes.pipe(
    // The one place the app picks its implementations.
    Layer.provide(RedirectRepo.layerMemory),
    Layer.provide(HttpServer.layerServices),
  ),
)

const server = Bun.serve({
  port: 3000,
  fetch: (request) => app.handler(request),
})
console.log(`Redirect portal on http://localhost:${server.port}`)
