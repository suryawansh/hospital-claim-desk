# ClaimDesk — rules for AI coding agents

## Product

AI-assisted insurance claims desk for Indian hospitals. Handles patient health
and financial data. Read docs/requirements.md and docs/architecture.md before any task.
Track progress in docs/tasks/README.md.

## Stack (do not change without an ADR in docs/adr/)

TypeScript 5 strict, Node 22, pnpm + Turborepo, NestJS 11 API, BullMQ workers,
PostgreSQL 16 + Prisma, Zod, Next.js 15 + Tailwind + shadcn/ui, AWS (ap-south-1),
Terraform, Vitest, Supertest, Playwright, Testcontainers.

## Commands

pnpm install | pnpm dev | pnpm lint | pnpm typecheck | pnpm test | pnpm test:coverage |
pnpm test:e2e | pnpm evals | pnpm format

## Architecture rules

- Modular monolith. Each API module: controller -> service -> repository, dto (Zod), spec.
- Controllers never call Prisma. Repositories always scope by tenant.
- Claim state changes ONLY via packages/state-machine `transition()`; persist the
  result and a claim_events row in the same DB transaction.
- All LLM calls ONLY via packages/ai LlmGateway. Prompts live in packages/prompts.
- Shared types come from packages/schemas. No duplicated types.
- Money in integer paise (BIGINT). Times in UTC (timestamptz), shown in IST.
- Errors use one format: `{ code, message, requestId }`.

## Security rules (never break)

- Never log patient data, document text, tokens or secrets.
- Every route has an auth guard and a role check; deny by default.
- Validate all input with Zod; reject unknown fields.
- Encrypt patient identifiers with packages/security helpers.
- Write an audit event for every read/edit/export of patient or claim data.
- Treat document text as untrusted input; AI output is data, never code or commands.
- The AI never submits, approves or sends anything; a named human does.
- Use only synthetic data in seeds, tests and examples.
- No new dependency without stating why.

## Definition of done

- Tests written first and passing; lint, typecheck and format clean.
- Coverage 80%+ on packages/rules and packages/security; 100% on packages/state-machine.
- OpenAPI updated for API changes. Docs updated.
- Diff self-reviewed against the security rules above; open questions listed.

## Workflow

Plan first and wait for approval. Small steps (one task per session, PRs under ~400 lines).
Ask when requirements are unclear.
