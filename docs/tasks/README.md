# Build plan and progress

16 tasks, about 12 weeks. One task per session; each gets a task file
(`NNN-name.md`) using the template below before work starts.

| #   | Task                       | Phase               | Status                                                                                       |
| --- | -------------------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| 001 | Repo scaffold              | 1 Foundation        | In progress: root tooling + CI done; apps/api, apps/worker, apps/web, docker-compose pending |
| 002 | Security pipeline          | 1 Foundation        | Not started                                                                                  |
| 003 | Database and tenancy (RLS) | 1 Foundation        | Not started (needs Docker)                                                                   |
| 004 | Auth and roles             | 1 Foundation        | Not started                                                                                  |
| 005 | Audit and encryption       | 1 Foundation        | Not started                                                                                  |
| 006 | Document upload            | 2 Documents and AI  | Not started                                                                                  |
| 007 | Claim state machine        | 2 Documents and AI  | **Done** (pulled forward: pure, no infra)                                                    |
| 008 | LLM gateway and OCR        | 2 Documents and AI  | Not started                                                                                  |
| 009 | Classification/extraction  | 2 Documents and AI  | Not started                                                                                  |
| 010 | Eval harness               | 2 Documents and AI  | Not started                                                                                  |
| 011 | Rule engine                | 2 Documents and AI  | Not started                                                                                  |
| 012 | Reviewer console           | 3 Review/submission | Not started                                                                                  |
| 013 | Hospital portal            | 3 Review/submission | Not started                                                                                  |
| 014 | Packet, SLA and queries    | 3 Review/submission | Not started                                                                                  |
| 015 | Settlements and dashboards | 4 Money and launch  | Not started                                                                                  |
| 016 | Infrastructure and go-live | 4 Money and launch  | Not started                                                                                  |

## Task file template

```md
# Task NNN: <name>

## Goal

## Context (links to requirements sections, related modules)

## Acceptance criteria

- [ ] Given ..., when ..., then ...

## Out of scope

## Test plan (unit / API / e2e cases)

## Security notes (data touched, roles allowed, audit events)
```
