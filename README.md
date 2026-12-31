# ClaimDesk

AI-assisted insurance claims preparation for Indian private hospitals. ClaimDesk prepares,
checks and tracks cashless and reimbursement claims; a named human reviewer approves every
submission.

> Status: early build. See [docs/tasks/README.md](docs/tasks/README.md) for progress.

## Docs

- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md) (system diagram, claim flow, state machine, tenancy)
- [Decisions (ADRs)](docs/adr/)
- [Rules for AI coding agents](CLAUDE.md)

## Run locally

Requires Node 22 and pnpm 9 (`npm install -g pnpm@9`). Docker is needed from the
database task onwards.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test            # or: pnpm test:coverage
```

## Layout

```
apps/        api (NestJS), worker (BullMQ), web (Next.js)       — coming next
packages/    state-machine (done), schemas, db, security, ai, prompts, rules, ui
docs/        requirements, architecture, ADRs, task files
```

All data in this repository is synthetic. Never commit real patient data.
