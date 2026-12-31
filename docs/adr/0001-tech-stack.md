# ADR 0001: Tech stack

- Status: accepted
- Date: 2026-12-31

## Context

ClaimDesk handles patient health and financial data for Indian hospitals, must keep data
in India, and will be built largely with AI coding agents by a very small team.

## Decision

Adopt the stack from the build spec, with local stand-ins so development needs no cloud:

| Layer      | Choice                                        | Local dev stand-in          |
| ---------- | --------------------------------------------- | --------------------------- |
| Language   | TypeScript 5 strict, Node 22                  | —                           |
| Monorepo   | pnpm workspaces + Turborepo                   | —                           |
| API        | NestJS 11 (REST + OpenAPI)                    | —                           |
| Validation | Zod, shared across api/worker/web             | —                           |
| Database   | PostgreSQL 16 + Prisma, RLS for tenancy       | Postgres 16 in Docker       |
| Jobs       | BullMQ on Redis                               | Redis 7 in Docker           |
| Files      | S3 with SSE-KMS                               | LocalStack                  |
| Auth       | Cognito (Mumbai) with MFA                     | Local OIDC mock             |
| OCR        | Managed OCR in an India region                | Fake OCR returning fixtures |
| LLM        | Claude via Amazon Bedrock, behind LlmGateway  | Fake provider               |
| Web        | Next.js 15, React 19, Tailwind, shadcn/ui     | —                           |
| Tests      | Vitest, Supertest, Playwright, Testcontainers | —                           |
| Infra      | Terraform, ECS Fargate, ap-south-1            | —                           |

Tooling versions at start: TypeScript 5.9, Vitest 5, ESLint 10 (flat config,
typescript-eslint strict type-checked), Prettier 3, Turborepo 2.

## Why

- **One language end to end** means shared Zod schemas: a field defined once is validated
  the same way in the browser, the API and the AI output check.
- **Strict TypeScript** (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) catches
  the class of mistakes AI-written code makes most: assuming a value exists.
- **NestJS** gives every module the same shape (controller/service/repository, guards,
  interceptors), so agents copy a pattern instead of inventing one.
- **PostgreSQL RLS** puts tenant isolation in the database, below any application bug.

## Consequences and risks

- **Prisma + RLS** needs care: Prisma pools connections, so `app.tenant_id` must be set
  with `set_config(..., true)` inside the same transaction as each query (a Prisma client
  extension). The app's DB role must not own the tables and tables must use
  `FORCE ROW LEVEL SECURITY`. Task 003 must prove isolation with raw queries. If this is
  too awkward, Drizzle is the fallback (new ADR).
- **Bedrock region:** confirm which Claude models are offered in ap-south-1 (or an
  approved processor) before task 008 goes to production.
- **Docker** is required locally from task 003 onwards.
