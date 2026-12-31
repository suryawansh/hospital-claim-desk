/**
 * The transition table: the single source of truth for how a claim moves.
 *
 * Every allowed move is one row: which event, from which states, to which
 * state, who may trigger it, whether a reason is mandatory, and an optional
 * guard (a business precondition). Anything not in this table is refused.
 *
 * Keeping it as data rather than if/else code means:
 *  - the whole workflow can be read in one screen and checked against the spec;
 *  - the UI can ask "which buttons should this user see?" (allowedEvents);
 *  - tests can enumerate every state x event pair.
 */
import type { ClaimSnapshot, ClaimState, Role } from './states.js';

export const CLAIM_EVENTS = [
  'START_PROCESSING',
  'PROCESSING_DONE',
  'REPROCESS',
  'APPROVE',
  'RETURN_TO_HOSPITAL',
  'MARK_SUBMITTED',
  'RECORD_QUERY',
  'ANSWER_QUERY',
  'PAYER_APPROVED',
  'PAYER_REJECTED',
  'APPEAL',
  'RECORD_SETTLEMENT',
  'RECONCILE',
  'FLAG_SHORT_PAYMENT',
  'RESOLVE_DISPUTE',
  'CLOSE',
] as const;

export type ClaimEvent = (typeof CLAIM_EVENTS)[number];

/** A role, or `system` for background jobs. */
export type Permitted = Role | 'system';

/** Returns null when the guard passes, or a failure to report. */
export type Guard = (claim: ClaimSnapshot) => GuardFailure | null;

export interface GuardFailure {
  code: 'CONSENT_REQUIRED';
  message: string;
}

export interface TransitionRule {
  event: ClaimEvent;
  from: readonly ClaimState[];
  to: ClaimState;
  permitted: readonly Permitted[];
  requiresReason: boolean;
  guard?: Guard;
}

const REVIEWERS: readonly Permitted[] = ['claimdesk_reviewer', 'claimdesk_supervisor'];
const HOSPITAL: readonly Permitted[] = ['hospital_desk', 'hospital_admin'];

/** DPDP / consent rule: no claim goes towards a payer without a consent reference. */
const requireConsent: Guard = (claim) =>
  claim.consentRef != null && claim.consentRef.trim() !== ''
    ? null
    : {
        code: 'CONSENT_REQUIRED',
        message: 'A patient consent reference is required before a claim can be approved.',
      };

export const TRANSITIONS: readonly TransitionRule[] = [
  // Intake and AI processing
  {
    event: 'START_PROCESSING',
    from: ['DRAFT'],
    to: 'PROCESSING',
    permitted: [...HOSPITAL, ...REVIEWERS],
    requiresReason: false,
  },
  {
    event: 'PROCESSING_DONE',
    from: ['PROCESSING'],
    to: 'NEEDS_REVIEW',
    permitted: ['system'],
    requiresReason: false,
  },
  {
    // New documents arrived while the claim waited for review.
    event: 'REPROCESS',
    from: ['NEEDS_REVIEW'],
    to: 'PROCESSING',
    permitted: [...HOSPITAL, ...REVIEWERS, 'system'],
    requiresReason: false,
  },

  // Human review: the gate before anything reaches a payer
  {
    event: 'APPROVE',
    from: ['NEEDS_REVIEW'],
    to: 'READY',
    permitted: REVIEWERS,
    requiresReason: false,
    guard: requireConsent,
  },
  {
    event: 'RETURN_TO_HOSPITAL',
    from: ['NEEDS_REVIEW'],
    to: 'DRAFT',
    permitted: REVIEWERS,
    requiresReason: true,
  },

  // Submission and the query loop (human only: the AI never submits)
  {
    event: 'MARK_SUBMITTED',
    from: ['READY'],
    to: 'SUBMITTED',
    permitted: REVIEWERS,
    requiresReason: false,
  },
  {
    event: 'RECORD_QUERY',
    from: ['SUBMITTED'],
    to: 'QUERY',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: false,
  },
  {
    event: 'ANSWER_QUERY',
    from: ['QUERY'],
    to: 'SUBMITTED',
    permitted: REVIEWERS,
    requiresReason: false,
  },

  // Payer decision (recorded by a reviewer now, by an NHCX import later)
  {
    event: 'PAYER_APPROVED',
    from: ['SUBMITTED', 'APPEALED'],
    to: 'APPROVED',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: false,
  },
  {
    event: 'PAYER_REJECTED',
    from: ['SUBMITTED', 'APPEALED'],
    to: 'REJECTED',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: true,
  },
  {
    event: 'APPEAL',
    from: ['REJECTED'],
    to: 'APPEALED',
    permitted: REVIEWERS,
    requiresReason: true,
  },

  // Money
  {
    event: 'RECORD_SETTLEMENT',
    from: ['APPROVED'],
    to: 'SETTLED',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: false,
  },
  {
    event: 'RECONCILE',
    from: ['SETTLED'],
    to: 'RECONCILED',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: false,
  },
  {
    event: 'FLAG_SHORT_PAYMENT',
    from: ['SETTLED'],
    to: 'SHORT_PAID',
    permitted: [...REVIEWERS, 'system'],
    requiresReason: true,
  },
  {
    // The disputed balance was recovered.
    event: 'RESOLVE_DISPUTE',
    from: ['SHORT_PAID'],
    to: 'RECONCILED',
    permitted: REVIEWERS,
    requiresReason: false,
  },

  // Ending without full payment: cancel a draft, accept a rejection or a short payment.
  {
    event: 'CLOSE',
    from: ['DRAFT', 'REJECTED', 'SHORT_PAID'],
    to: 'CLOSED',
    permitted: ['hospital_admin', 'claimdesk_supervisor'],
    requiresReason: true,
  },
];
