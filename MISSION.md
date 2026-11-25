# Mission: Effect TS

## Why
Get good enough at Effect (v4) to credibly pitch it to my team at work, backed by a working prototype I built myself: a **redirect portal** that syncs redirect rules from multiple services into one database through a CRUD API.

## Success looks like
- Can explain, with my own code as evidence, what Effect buys over plain TS: typed errors, dependency injection via services/layers, resilience such as retries, timeouts and concurrency, and testability
- Built the redirect portal: Schema-validated rules, a CRUD HttpApi, SQL persistence, conflict and loop detection, and a sync job that pulls rules from several services
- Can test Effect code by swapping in test layers
- Can read existing Effect code (including v3-era code online) and translate it to v4

## Constraints
- Learns by doing: code-along plus small exercises, in small steps on one evolving app
- Runtime: Bun. Target: latest stable Effect (4.1.x as of Nov 2026)
- Strong TypeScript, has dabbled with Effect before (it didn't stick)

## Out of scope
- Frontend / full-stack Effect (for now)
- Effect internals and the FP theory behind them, beyond what's needed to use it well
- Cluster, workflow, and AI modules
