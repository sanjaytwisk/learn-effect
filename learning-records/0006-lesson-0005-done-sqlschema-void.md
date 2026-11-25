# Lesson 0005 completed; used `SqlSchema.void` to encode on write

Finished 0005 green (2026-11-22), including the restart exercise (portal.db present). Went past the reference solution: `save` uses `SqlSchema.void({ Request: RedirectRule, ... })`, so writes are encoded through the schema too, not only reads. `findOneOption`/`findAll` were built once in the layer's generator after feedback.

Stumbles on the way: (1) piped `Option.fromNullishOr` straight into an Effect pipe, i.e. treated an Effect like the value it produces. Explained "plain functions need `Effect.map`". (2) Started with `findOne` and died on `NoSuchElementError`, which would have turned "not found" into a 500. Switched to `findOneOption` after the explanation. (3) Typo `CREAT TABLE` (caught by the test). Uses `catchTags({ X: Effect.die, ... })` where `orDie` would do. Fine, just verbose.

**Implication**: the Effect-vs-value distinction in pipes still slips. Revisit it in the next lesson with a quick "what type is this step?" prompt. Absence-as-value vs absence-as-error is landing, but needed a nudge. They read the API on their own (found `SqlSchema.void`), so keep pointing at `node_modules/effect` sources.
