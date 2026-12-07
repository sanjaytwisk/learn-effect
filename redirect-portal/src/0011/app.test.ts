import { describe, expect, test } from "bun:test"
import type { Config, Layer } from "effect"
import type { Migrator, SqlError } from "effect/sql"
import { AppLayer } from "./app"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Exercise 4: everything provided, so the last slot is never. Startup can
// still fail: on config, or on opening and migrating the database.
assertType<
  Equals<
    typeof AppLayer,
    Layer.Layer<
      never,
      Config.ConfigError | SqlError.SqlError | Migrator.MigrationError,
      never
    >
  >
>()

describe("Exercise 4: AppLayer", () => {
  test("is graded by tsc: run `bun src/0011/main.ts` to see it work", () => {
    expect(AppLayer).toBeDefined()
  })
})
