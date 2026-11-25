import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiTest } from "effect/http-api"
import { RedirectRepo } from "../0003/repo"
import * as Api from "./api"
import { ApiRoutes, RulesHandlers } from "./handlers"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Taken = InstanceType<typeof Api.SourceTaken>
type NotYours = InstanceType<typeof Api.NotYourRule>
assertType<Equals<Taken["_tag"], "SourceTaken">>()
assertType<
  Equals<
    Pick<Taken, "source" | "owner">,
    { readonly source: string; readonly owner: string }
  >
>()
assertType<Equals<NotYours["_tag"], "NotYourRule">>()
assertType<
  Equals<
    Pick<NotYours, "service" | "claimedBy">,
    { readonly service: string; readonly claimedBy: string }
  >
>()

// ── Runtime checks: real HTTP requests against a web handler ──
// A fresh app (and so a fresh in-memory repo) for every test.
// If a handler leaks a requirement per request, `app.handler` demands a second
// argument and `tsc` fails right here.
const makeApp = () =>
  HttpRouter.toWebHandler(
    ApiRoutes.pipe(
      Layer.provide(RedirectRepo.layerMemory),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  )
let app: ReturnType<typeof makeApp>
beforeEach(() => {
  app = makeApp()
})
afterEach(() => app.dispose())

const get = (path: string) => app.handler(new Request(`http://portal${path}`))
const submit = (service: string, body: unknown) =>
  app.handler(
    new Request(`http://portal/services/${service}/rules`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )

const blog = {
  source: "/old-blog",
  destination: "/blog",
  statusCode: 301,
  service: "marketing",
}

describe("POST /services/:service/rules", () => {
  test("stores a valid rule: 200, decoded body (statusCode defaults to 301)", async () => {
    const res = await submit("marketing", {
      source: "/old-blog",
      destination: "/blog",
      service: "marketing",
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(blog)
  })
  test("another service taking a source: 409 SourceTaken", async () => {
    await submit("marketing", blog)
    const res = await submit("shop", { ...blog, service: "shop" })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      _tag: "SourceTaken",
      source: "/old-blog",
      owner: "marketing",
    })
  })
  test("submitting a rule that names another service: 403 NotYourRule", async () => {
    const res = await submit("shop", blog)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      _tag: "NotYourRule",
      service: "shop",
      claimedBy: "marketing",
    })
  })
  test("an invalid payload is rejected at the boundary: 400, nothing stored", async () => {
    const res = await submit("marketing", { source: "no-slash" })
    expect(res.status).toBe(400)
    expect(await (await get("/rules")).json()).toEqual([])
  })
})

describe("GET /rules and /rules/lookup", () => {
  test("list returns every stored rule", async () => {
    await submit("marketing", blog)
    const res = await get("/rules")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([blog])
  })
  test("lookup finds a rule by source", async () => {
    await submit("marketing", blog)
    const res = await get("/rules/lookup?source=/old-blog")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(blog)
  })
  test("lookup of an unknown source: 404 RuleNotFound", async () => {
    const res = await get("/rules/lookup?source=/nope")
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ _tag: "RuleNotFound", source: "/nope" })
  })
  test("lookup with a source that isn't a Path: 400", async () => {
    const res = await get("/rules/lookup?source=nope")
    expect(res.status).toBe(400)
  })
})

// ── The same API through the typed client: errors come back as tagged values ──
describe("typed client (HttpApiTest)", () => {
  const run = <A, E>(
    f: (
      client: Effect.Success<ReturnType<typeof makeClient>>,
    ) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      makeClient().pipe(
        Effect.flatMap(f),
        Effect.scoped,
        Effect.provide(
          RulesHandlers.pipe(
            Layer.provide(RedirectRepo.layerMemory),
            Layer.provideMerge(HttpServer.layerServices),
          ),
        ),
      ),
    )
  const makeClient = () => HttpApiTest.groups(Api.PortalApi, ["rules"])

  test("submit, then lookup, round-trips the rule", async () => {
    const found = await run((client) =>
      Effect.gen(function* () {
        yield* client.rules.submit({
          params: { service: "marketing" },
          payload: { ...blog, statusCode: 301 },
        })
        return yield* client.rules.lookup({ query: { source: "/old-blog" } })
      }),
    )
    expect(found).toEqual({ ...blog, statusCode: 301 })
  })
  test("a conflict arrives on the client as a SourceTaken value", async () => {
    const error = await run((client) =>
      Effect.gen(function* () {
        yield* client.rules.submit({
          params: { service: "marketing" },
          payload: { ...blog, statusCode: 301 },
        })
        return yield* client.rules
          .submit({
            params: { service: "shop" },
            payload: { ...blog, statusCode: 301, service: "shop" },
          })
          .pipe(Effect.flip)
      }),
    )
    expect(error).toBeInstanceOf(Api.SourceTaken)
  })
})
