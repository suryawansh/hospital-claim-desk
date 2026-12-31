# ClaimDesk architecture

## 1. Shape: a modular monolith

Three deployables share one codebase and one set of domain packages:

| App           | What it does                                                     |
| ------------- | ---------------------------------------------------------------- |
| `apps/api`    | NestJS REST API: auth, tenancy, claims, documents, review, audit |
| `apps/worker` | BullMQ processors: OCR, classify, extract, rules, SLA, reconcile |
| `apps/web`    | Next.js: hospital portal + reviewer console                      |

Why not microservices: one small team, one database, strong consistency needs (a claim's
state and its event log must change together). Modules are kept separate inside the
monolith (each owns its tables and exposes a service), so one can be split out later if it
needs to scale alone, most likely the worker.

## 2. System diagram

```mermaid
flowchart TB
  hs[Hospital staff] --> waf
  rv[ClaimDesk reviewers] --> waf
  waf[AWS WAF + ALB, TLS] --> web[Next.js web app]
  waf --> api[NestJS API<br/>auth guards, tenant RLS, audit]
  web --> api
  api --> cog[Cognito<br/>MFA sign-in]
  api --> pg[(PostgreSQL 16<br/>RLS, field encryption)]
  api --> rq[(Redis + BullMQ)]
  api --> s3[(S3<br/>KMS-encrypted, versioned)]
  rq --> wk[Worker<br/>OCR, extract, rules, SLA]
  wk --> pg
  wk --> s3
  wk --> ocr[Managed OCR<br/>India region]
  wk --> gw[LLM gateway<br/>PII minimised, every call logged]
  gw --> llm[Claude via Bedrock<br/>India endpoint, no training]
```

Everything runs in AWS ap-south-1 (Mumbai) in private subnets; nightly encrypted backups
copy to ap-south-2 (Hyderabad). Only the load balancer is public.

## 3. How a claim flows

```mermaid
sequenceDiagram
  participant H as Hospital desk
  participant W as Web app
  participant A as API
  participant S as S3
  participant Q as BullMQ
  participant K as Worker
  participant R as Reviewer
  H->>W: create claim, drop documents
  W->>A: request upload URL
  A-->>W: pre-signed PUT URL (5 min)
  W->>S: upload file directly (API never streams files)
  W->>A: confirm upload
  A->>Q: queue scan + OCR jobs
  Q->>K: scan (ClamAV) -> OCR -> classify -> extract -> normalise -> rules
  K->>A: results saved; PROCESSING_DONE -> NEEDS_REVIEW
  R->>W: open claim (document left, fields right)
  R->>A: fix fields (source=human), APPROVE
  A->>A: state machine checks role + consent_ref
  A->>K: generate packet (merged PDF + JSON)
  R->>R: submits on payer portal, MARK_SUBMITTED
```

Why direct-to-S3 uploads: a 25 MB scan never passes through the API process, so the API
stays fast and cheap, and S3 handles retries and encryption at rest.

Why a queue: OCR and LLM calls take seconds to minutes and sometimes fail. BullMQ gives
retries with backoff, per-payer rate limits and scheduled SLA checks without blocking
an HTTP request.

## 4. Claim lifecycle

The state machine lives in `packages/state-machine` as a **data table** of allowed
transitions. It is a pure function: no database or clock, so it is tested exhaustively
(every state × every event).

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PROCESSING: START_PROCESSING
  PROCESSING --> NEEDS_REVIEW: PROCESSING_DONE (system)
  NEEDS_REVIEW --> PROCESSING: REPROCESS
  NEEDS_REVIEW --> READY: APPROVE (reviewer, consent required)
  NEEDS_REVIEW --> DRAFT: RETURN_TO_HOSPITAL (reason)
  READY --> SUBMITTED: MARK_SUBMITTED (reviewer)
  SUBMITTED --> QUERY: RECORD_QUERY
  QUERY --> SUBMITTED: ANSWER_QUERY (reviewer)
  SUBMITTED --> APPROVED: PAYER_APPROVED
  SUBMITTED --> REJECTED: PAYER_REJECTED (reason)
  REJECTED --> APPEALED: APPEAL (reason)
  APPEALED --> APPROVED: PAYER_APPROVED
  APPEALED --> REJECTED: PAYER_REJECTED
  APPROVED --> SETTLED: RECORD_SETTLEMENT
  SETTLED --> RECONCILED: RECONCILE
  SETTLED --> SHORT_PAID: FLAG_SHORT_PAYMENT (reason)
  SHORT_PAID --> RECONCILED: RESOLVE_DISPUTE
  DRAFT --> CLOSED: CLOSE (reason)
  REJECTED --> CLOSED: CLOSE
  SHORT_PAID --> CLOSED: CLOSE
  RECONCILED --> [*]
  CLOSED --> [*]
```

Checks run in a fixed order: is the move on the map → may this actor make it → is a
reason given when required → do business guards pass (e.g. consent). The function
returns `{from, to, event, actor, reason}`; the claims service stores the new state and a
`claim_events` row in one transaction, adding the timestamp.

**Safety invariant:** `APPROVE`, `MARK_SUBMITTED`, `ANSWER_QUERY` and `APPEAL` never
permit the `system` actor. Tests assert this, so a code change that lets the AI submit
fails CI.

## 5. Tenant isolation: three layers

1. **Token:** Cognito JWT carries user id; tenant and roles are loaded server-side from
   `role_assignments` (never trusted from the client).
2. **Application:** a NestJS guard checks role and facility on every route (deny by
   default); repositories always filter by tenant.
3. **Database:** PostgreSQL row-level security. Each request runs in a transaction that
   first does `SELECT set_config('app.tenant_id', $1, true)`; every tenant table has a
   policy `tenant_id = current_setting('app.tenant_id')::uuid`. The app connects as a role
   that does not own the tables and has no `BYPASSRLS`, and tables use
   `FORCE ROW LEVEL SECURITY`. A bug in layer 2 still cannot leak another hospital's rows.

## 6. AI design principles

- The LLM only **reads and drafts**. Every decision that can be written as a rule (totals
  match, dates in order, required documents present, room-rent cap) is deterministic code
  in `packages/rules`.
- All model calls go through one `LlmGateway`: model allow-list, retries, timeouts, token
  and cost logging (no raw text), PII minimisation, India-region endpoint.
- Output is JSON validated by Zod; schema failure → one retry → manual review.
- Document text is untrusted (a scan can contain "ignore previous instructions"). The
  model has no tools that change data, so injected text can at worst produce wrong
  field values, which the reviewer and rule checks catch.
- Every reviewer correction becomes a labelled eval example.

## 7. Package map

| Package                  | Responsibility                                     | Status  |
| ------------------------ | -------------------------------------------------- | ------- |
| `packages/state-machine` | Claim states, transitions, permissions, guards     | Done    |
| `packages/schemas`       | Zod schemas shared by api, worker, web             | Planned |
| `packages/db`            | Prisma schema, migrations, RLS SQL, synthetic seed | Planned |
| `packages/security`      | Envelope encryption, PII scrubber, audit writer    | Planned |
| `packages/ai`            | LlmGateway, OCR client, extraction runners         | Planned |
| `packages/prompts`       | Versioned prompt files + eval datasets             | Planned |
| `packages/rules`         | Payer rule engine + rule packs                     | Planned |
| `packages/ui`            | Shared React components                            | Planned |

Dependency direction: apps depend on packages; packages never import apps;
`state-machine` and `schemas` depend on nothing internal.

## 8. Local development

Docker Compose runs Postgres 16, Redis 7 and LocalStack (S3). Cognito is replaced by a
local OIDC mock and the LLM by a fake provider, so development needs no AWS account and
never touches real patient data.
