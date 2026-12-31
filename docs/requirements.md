# ClaimDesk: requirements

Condensed from "ClaimDesk: requirements and build spec" (30 Dec 2026). This file is the
version agents read; when it and the original disagree, raise it rather than guess.

## 1. What it is

An AI-assisted insurance claims desk for Indian private hospitals (30–200 beds). It
prepares, checks, submits and chases cashless and reimbursement claims. The hospital pays
a setup fee plus a share (1.5–3%, to be validated) of what it collects.

ClaimDesk is a **claims preparation service**. It does not adjudicate claims or act as a
TPA or insurer (that needs an IRDAI licence), makes no clinical decisions and gives no
medical advice.

**MVP scope:** one hospital's cashless claims end to end, from pre-authorisation to money
received, with a human reviewer approving every submission.

## 2. Users and roles

| Role (code)                                   | Who                          | Main jobs                                       |
| --------------------------------------------- | ---------------------------- | ----------------------------------------------- |
| Hospital desk user (`hospital_desk`)          | Hospital TPA/insurance desk  | Upload documents, see status, answer queries    |
| Hospital admin (`hospital_admin`)             | Billing head or CFO          | Dashboards, approve users, see money owed       |
| ClaimDesk reviewer (`claimdesk_reviewer`)     | Trained claims executive     | Check AI output, fix fields, approve submission |
| ClaimDesk supervisor (`claimdesk_supervisor`) | Senior claims lead           | Escalations, audit samples, payer rules         |
| Platform admin (`platform_admin`)             | Engineering/ops              | Tenants, configs, access, incidents             |
| Auditor (`auditor`)                           | Internal or external auditor | Read audit logs and reports (read-only)         |

## 3. Claim workflow

A claim moves through fixed states. The AI never submits anything on its own: a named
reviewer approves every packet. Every state change is logged with who, when and why.

Main path: `DRAFT → PROCESSING → NEEDS_REVIEW → READY → SUBMITTED ⇄ QUERY → APPROVED →
SETTLED → RECONCILED`. Side states: `REJECTED`, `APPEALED`, `SHORT_PAID`, `CLOSED`.
Short payments loop back from reconciliation into a dispute task. Transitions are enforced
in one module (`packages/state-machine`); any other transition is refused.

## 4. Functional requirements

| ID    | Requirement                                                                          | Priority |
| ----- | ------------------------------------------------------------------------------------ | -------- |
| FR-01 | Tenants (hospitals), branches, users and roles; invite by email with MFA             | Must     |
| FR-02 | Upload PDF, JPG, PNG, HEIC up to 25 MB each; email-in address per hospital           | Must     |
| FR-03 | Virus-scan, de-duplicate (hash) and store every file encrypted                       | Must     |
| FR-04 | Classify each page into a document type with confidence                              | Must     |
| FR-05 | Extract patient, policy, admission, diagnosis text, procedure, bill lines and totals | Must     |
| FR-06 | Per-field confidence; fields below threshold highlighted for the reviewer            | Must     |
| FR-07 | Payer rule packs (required documents, limits, room-rent caps, date logic)            | Must     |
| FR-08 | Reviewer screen: document viewer, field editor, rule results, approve/return         | Must     |
| FR-09 | Claim packet: merged PDF in payer order + JSON summary                               | Must     |
| FR-10 | Deadlines and SLAs per payer; reminders by email and in-app                          | Must     |
| FR-11 | Query inbox with AI-drafted reply for the reviewer to edit and send                  | Should   |
| FR-12 | Import settlement advice (PDF/CSV/email) and auto-match to claims                    | Must     |
| FR-13 | Dashboards and CSV export by hospital, payer, stage, reason                          | Must     |
| FR-14 | Immutable audit log, searchable by claim, user and date                              | Must     |
| FR-15 | Data-rights requests: access, correction, erasure (subject to legal retention)       | Must     |
| FR-16 | NHCX electronic submission                                                           | Later    |
| FR-17 | Denial-risk score before submission                                                  | Later    |

Document types: pre-auth form, ID, policy card, discharge summary, final bill,
investigation reports.

## 5. Non-functional requirements

- Availability 99.5% in IST business hours (MVP); 99.9% after 10 hospitals.
- Document processing under 2 minutes for a 20-page file (p95).
- UI pages load under 2 seconds (p95) on hospital broadband.
- All data stored and processed in India regions.
- Chrome and Edge, 1366×768 upward; reviewer screen optimised for two monitors.
- English UI first; Hindi labels in phase 2.

## 6. Compliance

| Area                                                            | Build impact                                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| DPDP Act 2023 + Rules 2025 (most duties from 13 May 2027)       | Hospital is data fiduciary, ClaimDesk its processor. DPA, encryption, access logs, retention engine, breach runbook, data-rights API |
| Patient consent                                                 | `consent_ref` required before a claim can be approved for submission                                                                 |
| IRDAI cashless timelines (decision within 1 hour of final bill) | SLA timers, instant alerts when a file is incomplete                                                                                 |
| IRDAI licensing                                                 | Copy and contracts say "claims preparation service"                                                                                  |
| NHCX (ABDM)                                                     | FHIR-compatible claim data model now; integrate in phase 2                                                                           |
| CERT-In                                                         | Report incidents within 6 hours; logs kept 180 days in India                                                                         |
| Data location                                                   | India regions only; LLM calls only to India-hosted or approved endpoints                                                             |

## 7. Data model (summary)

Every business table carries `tenant_id`; PostgreSQL row-level security blocks
cross-tenant queries even if application code has a bug.

`tenants`, `facilities` (ROHINI ID), `users` (Cognito sub, no passwords),
`role_assignments` (per facility), `payers` (+ `sla_rules` JSONB), `payer_rule_packs`
(versioned), `patients` (name/DOB/phone/ABHA encrypted), `policies` (policy and member no.
encrypted), `claims`, `claim_events` (append-only), `documents` (S3 key, sha256, type,
confidence, scan status), `extractions` (raw AI output + prompt version), `claim_fields`
(final values with source page and bbox), `rule_results`, `queries`, `settlements`,
`settlement_matches`, `llm_calls` (no raw text), `audit_log` (hash-chained),
`data_requests`.

## 8. Security (summary)

OWASP ASVS Level 2 for the app, OWASP Top 10 for LLM Applications for the AI parts. MFA
for everyone; 15-minute access tokens; RBAC + facility checks on every route; Zod on every
input; file allow-list + magic bytes + ClamAV; strict CSP; field-level envelope encryption
(KMS); audit every read/edit/export; no PII in logs; retention job with legal holds.
AI: document text is untrusted, model returns only schema-validated JSON and has no tools
that change data; AI never submits, approves or sends.

## 9. AI pipeline

OCR → classify (LLM) → extract (LLM, one prompt per document type, Zod-validated, each
field with value/confidence/page/bbox) → normalise (code) → cross-check (rules, not AI) →
route (fast review vs full review) → later: draft query replies.

Eval bars: key-field accuracy 95%+ (no key field drops >1 point), classification 98%+,
schema validity 100% after one retry, zero behaviour change on prompt injection.

## 10. Pilot success metrics (hypotheses)

First-pass acceptance +15 points; days to payment −30%; rejected/short-paid value −25%;
reviewer time under 10 minutes per claim; key-field extraction accuracy 95%+.
