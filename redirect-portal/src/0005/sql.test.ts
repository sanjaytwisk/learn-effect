import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { afterAll, describe, expect, test } from "bun:test"
import { Cause, Effect, Exit, Layer, Option } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient, SqlError } from "effect/sql"
import type { MigrationError } from "effect/sql/Migrator"
import { rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { RedirectRule } from "../0002/rule"
import { RedirectRepo } from "../0003/repo"
import { ApiRoutes } from "../0004/handlers"
import { layerSql, layerSqlite, migrations } from "./sql"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// layerSql: provides a RedirectRepo, needs a SqlClient, and can't fail to build.
assertType<Equals<Layer.Success<typeof layerSql>, RedirectRepo>>()
assertType<Equals<Layer.Services<typeof layerSql>, SqlClient.SqlClient>>()
assertType<Equals<Layer.Error<typeof layerSql>, never>>()

// layerSqlite: self-contained. It can fail at startup (bad file, bad migration).
type Sqlite = ReturnType<typeof layerSqlite>
assertType<Equals<Layer.Success<Sqlite>, RedirectRepo>>()
assertType<Equals<Layer.Services<Sqlite>, never>>()
assertType<Equals<Layer.Error<Sqlite>, SqlError.SqlError | MigrationError>>()

// ── Runtime checks ──
const blog: RedirectRule = {
  source: "/old-blog",
  destination: "/blog",
  statusCode: 301,
  service: "marketing",
}

type Repo = Parameters<typeof RedirectRepo.of>[0]
const useRepo = <A>(filename: string, f: (repo: Repo) => Effect.Effect<A>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* f(yield* RedirectRepo)
    }).pipe(Effect.provide(layerSqlite(filename))),
  )
// A fresh in-memory database per call.
const withRepo = <A>(f: (repo: Repo) => Effect.Effect<A>) =>
  useRepo(":memory:", f)

describe("Exercise 1: migrations", () => {
  test("create redirect_rules with source as the primary key", async () => {
    const columns = await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        return yield* sql<{ name: string; pk: number }>`
          SELECT name, pk FROM pragma_table_info('redirect_rules')`
      }).pipe(
        Effect.provide(
          SqliteMigrator.layer({ loader: migrations }).pipe(
            Layer.provideMerge(SqliteClient.layer({ filename: ":memory:" })),
          ),
        ),
      ),
    )
    expect(columns.map((c) => c.name).sort()).toEqual(
      ["destination", "service", "source", "statusCode"].sort(),
    )
    expect(columns.find((c) => c.pk === 1)?.name).toBe("source")
  })
})

describe("Exercise 2 + 3: the same contract as layerMemory", () => {
  test("find on an empty database is None", async () => {
    const found = await withRepo((repo) => repo.find("/old-blog"))
    expect(Option.isNone(found)).toBe(true)
  })
  test("save, then find, round-trips the rule", async () => {
    const found = await withRepo((repo) =>
      repo.save(blog).pipe(Effect.andThen(repo.find("/old-blog"))),
    )
    expect(found).toEqual(Option.some(blog))
  })
  test("saving the same source again replaces the rule", async () => {
    const all = await withRepo((repo) =>
      Effect.gen(function* () {
        yield* repo.save(blog)
        yield* repo.save({ ...blog, destination: "/news", statusCode: 302 })
        return yield* repo.all
      }),
    )
    expect(all).toEqual([{ ...blog, destination: "/news", statusCode: 302 }])
  })
  test("all returns every rule, ordered by source", async () => {
    const shop = { ...blog, source: "/b-sale", service: "shop" }
    const all = await withRepo((repo) =>
      Effect.gen(function* () {
        yield* repo.save(blog)
        yield* repo.save(shop)
        return yield* repo.all
      }),
    )
    expect(all).toEqual([shop, blog])
  })
  test("a corrupt row is a defect, not a typed error", async () => {
    const exit = await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        // Someone edited the database by hand. 999 isn't a valid statusCode.
        yield* sql`INSERT INTO redirect_rules VALUES ('/x', '/y', 999, 'ops')`
        const repo = yield* RedirectRepo
        return yield* repo.all
      }).pipe(
        Effect.exit,
        Effect.provide(
          layerSql.pipe(
            Layer.provideMerge(SqliteMigrator.layer({ loader: migrations })),
            Layer.provideMerge(SqliteClient.layer({ filename: ":memory:" })),
          ),
        ),
      ),
    )
    expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true)
  })
})

describe("persistence", () => {
  const file = join(tmpdir(), `portal-test-${crypto.randomUUID()}.db`)
  afterAll(() => {
    for (const suffix of ["", "-wal", "-shm"])
      rmSync(file + suffix, { force: true })
  })

  test("rules survive the layer being torn down and rebuilt", async () => {
    // Two separate runs = two separate "server starts" on the same file.
    // Running the migrations twice must be harmless too.
    await useRepo(file, (repo) => repo.save(blog))
    const found = await useRepo(file, (repo) => repo.find("/old-blog"))
    expect(found).toEqual(Option.some(blog))
  })
})

describe("lesson 0004's API, unchanged, on SQLite", () => {
  const app = HttpRouter.toWebHandler(
    ApiRoutes.pipe(
      Layer.provide(layerSqlite(":memory:")),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  )
  afterAll(() => app.dispose())

  const submit = (service: string, body: unknown) =>
    app.handler(
      new Request(`http://portal/services/${service}/rules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    )

  test("submit, conflict, lookup", async () => {
    expect((await submit("marketing", blog)).status).toBe(200)
    expect((await submit("shop", { ...blog, service: "shop" })).status).toBe(
      409,
    )
    const res = await app.handler(
      new Request("http://portal/rules/lookup?source=/old-blog"),
    )
    expect(await res.json()).toEqual(blog)
  })
})
