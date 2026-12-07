# Lesson 0009 completed in one go, unaided

Finished all four exercises of 0009 (2026-12-04) in one go, with no help between the walkthrough and "Done!". `check:all` is green on all nine lessons, and the demo runs.

`SyncSettings.layer` matches the reference, except it uses `Schema.isGreaterThan(0)` (equivalent for Int) and has no `readonly` on the service shape. `syncConfigured` is the clean three-liner: yield the service, `byPriority`, pass the concurrency. The 0008 `syncInOrder` got a default parameter, and `AppLayer` uses `Layer.mergeAll`.

**Implication**: when a lesson's pattern maps onto an earlier one (layer = startup failure, like `layerSqlite`; test layer via `Layer.succeed`, like the 0003 stub), the learner moves fast. The previous record's "context threading" gap didn't come up, because `byPriority` was given. The next lesson could test it again (e.g. log annotations that carry the service name through the sync).
