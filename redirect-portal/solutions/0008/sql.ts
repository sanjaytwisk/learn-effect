import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Effect, Layer, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { Path, RedirectRule } from "../0002/rule"
import { RedirectRepo } from "./repo"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
export const migrations = SqliteMigrator.fromRecord({
  "0001_create_redirect_rules": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`
      CREATE TABLE redirect_rules (
        source      TEXT PRIMARY KEY,
        destination TEXT NOT NULL,
        statusCode  INTEGER NOT NULL,
        service     TEXT NOT NULL
      )
    `
  }),
})

// ─── Exercise 2 ────────────────────────────────────────────────────────────
export const layerSql = Layer.effect(
  RedirectRepo,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    // Rows come back as `unknown`: decode them with the same schema the API uses.
    const findBySource = SqlSchema.findOneOption({
      Request: Path,
      Result: RedirectRule,
      execute: (source) =>
        sql`SELECT * FROM redirect_rules WHERE source = ${source}`,
    })
    const findAll = SqlSchema.findAll({
      Request: Schema.Void,
      Result: RedirectRule,
      execute: () => sql`SELECT * FROM redirect_rules ORDER BY source`,
    })

    return RedirectRepo.of({
      // A broken database or a corrupt row is not something a caller can
      // handle, so the interface stays failure-free: SqlError and
      // SchemaError become defects.
      find: (source) => findBySource(source).pipe(Effect.orDie),
      all: findAll(undefined).pipe(Effect.orDie),
      remove: (source) =>
        sql`DELETE FROM redirect_rules WHERE source = ${source}`.pipe(
          Effect.asVoid,
          Effect.orDie,
        ),
      save: (rule) =>
        sql`INSERT OR REPLACE INTO redirect_rules ${sql.insert(rule)}`.pipe(
          Effect.asVoid,
          Effect.orDie,
        ),
      // Lesson 0008. BEGIN IMMEDIATE … COMMIT, or ROLLBACK if `effect` fails.
      // The SQLite client runs every statement through one connection, so a
      // second transaction waits for the first to finish.
      // Failing to BEGIN or COMMIT is a broken database, like everywhere else
      // in this layer, so only the SqlError becomes a defect: the effect's
      // own errors pass through untouched.
      atomically: (effect) =>
        sql
          .withTransaction(effect)
          .pipe(Effect.catchTag("SqlError", Effect.die)),
    })
  }),
)

// ─── Exercise 3 ────────────────────────────────────────────────────────────
export const layerSqlite = (filename: string) =>
  layerSql.pipe(
    Layer.provide(SqliteMigrator.layer({ loader: migrations })),
    Layer.provide(SqliteClient.layer({ filename })),
  )
