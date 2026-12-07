# Lesson 0008 completed; wrapped removeRule in a bare Effect.gen and forgot `atomically`

Finished all four exercises of 0008 (2026-12-04), and `check:all` is green on all eight lessons. Learner said up front they're not well versed in databases and queries, so the session explained race/check-then-act, transactions (BEGIN/COMMIT/ROLLBACK), and semaphores in plain terms before any code.

Exercise 1 (interface, memory, SQL, stub) was done unaided and correct on the first try: `Semaphore.withPermit(lock)` point-free, and `catchTag("SqlError", Effect.die)` (not `orDie`) after the warning in the walkthrough.

Exercise 2: `submitRule` was right on the first try (`ingestRule` outside the block). In `removeRule` they moved the steps into an inner `Effect.gen` but didn't pass it to `repo.atomically`. The types stayed green, and only the memory race test caught it (SQLite passed by luck, because the driver serializes). Fixed after one pointer.

Exercise 4: got stuck on "how do I access the service for a set of rules": `partition(sources, fetchWithRetry)` loses the service name. Needed the "fetch that remembers its service" `map` explained via per-step types. Solved phase 2 with `Effect.all(fetched.map(applyRules…))` rather than `forEach`, which is correct (sequential by default).

**Implication**: value vs Effect looks better this time (`fetched.map` to an array of Effects, then `Effect.all`, was their own idea). The new gap is threading context through a pipeline: when a step's output drops information a later step needs. Name this explicitly in future lessons. DB concepts need plain-language framing first; the learner handles them well once the framing is there.
