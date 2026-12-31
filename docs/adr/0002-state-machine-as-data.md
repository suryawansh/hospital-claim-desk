# ADR 0002: Claim state machine as a pure data table

- Status: accepted
- Date: 2026-12-31

## Context

The spec requires that claim transitions are enforced in one module and that the AI
never submits anything. Options were a library (XState), a class per state, or a plain
table of rules plus one function.

## Decision

`packages/state-machine` holds a `TRANSITIONS` array: one row per event with `from`,
`to`, `permitted` (roles or `system`), `requiresReason` and an optional `guard`.
`transition(claim, event, actor, { reason })` is a pure function that checks, in order:
legal move → actor permitted → reason present → guards pass, then returns
`{ from, to, event, actor, reason }` or throws a `StateMachineError` with a stable code.

Events (16): START_PROCESSING, PROCESSING_DONE, REPROCESS, APPROVE, RETURN_TO_HOSPITAL,
MARK_SUBMITTED, RECORD_QUERY, ANSWER_QUERY, PAYER_APPROVED, PAYER_REJECTED, APPEAL,
RECORD_SETTLEMENT, RECONCILE, FLAG_SHORT_PAYMENT, RESOLVE_DISPUTE, CLOSE.

## Why

- No dependency; the whole workflow fits on one screen and can be compared with the spec.
- Pure function → no mocks, exhaustive tests (all 208 state × event pairs).
- The same table answers "which buttons can this user see?" (`allowedEvents`).
- Role rules that are part of the workflow (only reviewers approve; only system marks
  processing done) live next to the transition, so they cannot drift apart.

## Decisions made where the spec was silent (review these)

- `APPEALED` returns to the payer decision: it goes to `APPROVED` or `REJECTED`.
- `CLOSE` is allowed from `DRAFT` (cancel), `REJECTED` and `SHORT_PAID` (accept the loss),
  only by `hospital_admin` or `claimdesk_supervisor`, with a reason.
- `RETURN_TO_HOSPITAL` sends a claim from review back to `DRAFT` with a reason.
- Payer outcomes (query, approve, reject) may be recorded by a reviewer or by `system`
  (future NHCX/email import); submission-type events are human only.
- The consent guard sits on `APPROVE`: `READY` can only be reached through it.
- Hospital staff cannot record payer outcomes or settlements in the MVP; ClaimDesk staff
  and the reconciliation worker do.
