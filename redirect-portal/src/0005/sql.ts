/**
 * Lesson 0005 — SQLite: rules that survive a restart
 * Open ../../../lessons/0005-sql-persistence.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0005
 * Then try it for real:    bun src/0005/server.ts   (stop it, start it, rules are still there)
 *
 * Same RedirectRepo interface as lesson 0003. Only the layer behind it is new,
 * so submitRule, the handlers and the HTTP API don't change at all.
 */
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Effect, Layer, Schema, pipe } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { Path, RedirectRule } from "../0002/rule"
import { RedirectRepo } from "../0003/repo"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// The database starts empty. Add one migration, keyed "0001_create_redirect_rules",
// that creates the `redirect_rules` table:
//   source       TEXT, the primary key (one rule per source, like the Map in 0003)
//   destination  TEXT NOT NULL
//   statusCode   INTEGER NOT NULL
//   service      TEXT NOT NULL
// Keep the column names identical to RedirectRule's fields, so a row decodes as-is.
// A migration is an Effect that needs SqlClient: grab it, then run a `sql\`...\``.
export const migrations = SqliteMigrator.fromRecord({
  "0001_create_redirect_rules": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`CREATE TABLE redirect_rules (source TEXT PRIMARY KEY, destination TEXT NOT NULL, statusCode INTEGER NOT NULL, service TEXT NOT NULL)`
  }),
})

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// RedirectRepo backed by SQL. It needs a SqlClient, and doesn't care which
// database is behind it.
//   find(source)  SELECT one row. Decode it with SqlSchema.findOneOption.
//   all           SELECT every row, ORDER BY source. Decode with SqlSchema.findAll.
//   save(rule)    insert, or replace the row with the same source.
// The interface can't fail. What do you do with SqlError and SchemaError?
// (See the lesson: who could possibly handle them?)
export const layerSql = Layer.effect(
  RedirectRepo,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const findBySource = SqlSchema.findOneOption({
      Request: Path,
      Result: RedirectRule,
      execute: (source) =>
        sql`SELECT * from redirect_rules where source=${source}`,
    })

    const findAall = SqlSchema.findAll({
      Request: Schema.Void,
      Result: RedirectRule,
      execute: () => sql`SELECT * from redirect_rules ORDER BY source ASC`,
    })

    const insertRule = SqlSchema.void({
      Request: RedirectRule,
      execute: (rule) =>
        sql`INSERT OR REPLACE INTO redirect_rules ${sql.insert(rule)}`,
    })

    const removeRule = SqlSchema.void({
      Request: Path,
      execute: (source) =>
        sql`DELETE from redirect_rules where source=${source}`,
    })

    return RedirectRepo.of({
      find: (source) => findBySource(source).pipe(Effect.orDie),
      all: findAall().pipe(Effect.orDie),
      save: (rule) => insertRule(rule).pipe(Effect.orDie),
      remove: (source) => removeRule(source).pipe(Effect.orDie),
      atomically: (effect) =>
        sql
          .withTransaction(effect)
          .pipe(Effect.catchTag("SqlError", Effect.die)),
    })
  }),
)

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// A RedirectRepo that needs nothing: layerSql, plus the migrations, plus a
// SQLite client for `filename` (":memory:" in tests, a file in server.ts).
// The type test wants Layer<RedirectRepo, SqlError | MigrationError, never>.
// Read the error tsc gives you: it lists what's still missing.
export const layerSqlite = (filename: string) =>
  layerSql.pipe(
    Layer.provide(SqliteMigrator.layer({ loader: migrations })),
    Layer.provide(SqliteClient.layer({ filename })),
  )
