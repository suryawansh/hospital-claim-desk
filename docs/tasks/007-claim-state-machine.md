# Task 007: Claim state machine

## Goal

Implement claim states and allowed transitions as a pure, fully tested module that is the
only way to change a claim's state.

## Context

- requirements.md §3 Claim workflow; §6 Patient consent
- architecture.md §4; ADR 0002

## Acceptance criteria

- [x] Given any state and event, when the pair is not in the workflow, then
      `transition()` throws `ILLEGAL_TRANSITION`.
- [x] Given an actor without a permitted role, then it throws `TRANSITION_FORBIDDEN`.
- [x] Given a `system` actor, when the event is APPROVE, MARK_SUBMITTED, ANSWER_QUERY or
      APPEAL, then it is refused (AI never submits).
- [x] Given REJECT/RETURN/CLOSE/APPEAL/FLAG_SHORT_PAYMENT without a reason, then
      `REASON_REQUIRED`.
- [x] Given a claim with no consent reference, when a reviewer approves, then
      `CONSENT_REQUIRED`.
- [x] 100% branch, line, function and statement coverage (enforced in vitest.config.ts).

## Out of scope

Persisting state and `claim_events` (claims service, after task 003).

## Test plan

Unit only (pure module): 20 legal transitions, 188 illegal pairs, permission, reason,
consent, `allowedEvents` and one full happy path with a query round trip.

## Security notes

No data stored. Error messages contain no patient data. Auditor and platform admin can
perform no transition.
