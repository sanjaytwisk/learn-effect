# Lesson 0006 completed; swapped same-typed fields, asked about pipe vs a function

Finished 0006 with `check:all` green on all six lessons (2026-11-23). Followed the compiler through layerMemory and layerSql without help. Used `SqlSchema.void` with `Request: Path` for the SQL delete, staying consistent with their 0005 `save`.

First submission: forgot the stub in 0003's `stub.test.ts` (the compiler had pointed at it), named things `deleteRule` instead of the spec's `removeRule`, and **swapped `ForeignRule`'s `service`/`claimedBy`**. Both are `string`, so the types couldn't catch it, but the tests did. Fixed it all after feedback, including the optional tidy-ups (`Option.isNone`, the `source` parameter name).

Asked why `remove: pipe(insertRule, Effect.orDie)` fails. That's the same value-vs-function confusion as lesson 5's `Option.fromNullishOr`, one level up. Explained `pipe(value, …)` vs `flow(fn, …)`.

**Implication**: what each pipe step receives is the recurring gap (twice now). Name it explicitly in the next lesson, which will lean on `pipe` with Schedule/retry, and consider a short exercise like "what's the type after each step?". Same-typed fields (two strings) are a natural lead-in to branded types (`Schema.brand`) at some point, e.g. `ServiceName`.
