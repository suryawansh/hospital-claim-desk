/**
 * Claim states, roles and actors.
 *
 * These are `as const` arrays rather than TypeScript enums so that the same
 * list can later feed Zod (`z.enum(CLAIM_STATES)`) in packages/schemas and the
 * Prisma enum, without anyone retyping it.
 */

export const CLAIM_STATES = [
  // Main path
  'DRAFT', // hospital is collecting documents
  'PROCESSING', // worker is running OCR, classification, extraction, rules
  'NEEDS_REVIEW', // waiting for a ClaimDesk reviewer
  'READY', // reviewer approved; packet generated, ready to submit on the payer portal
  'SUBMITTED', // submitted to the insurer/TPA
  'QUERY', // payer asked a question; reply pending
  'APPROVED', // payer approved an amount
  'SETTLED', // money received
  'RECONCILED', // money matched to the claim; done
  // Side states
  'REJECTED', // payer rejected; appeal or close
  'APPEALED', // appeal sent; waiting for the payer
  'SHORT_PAID', // less money than approved; dispute task open
  'CLOSED', // finished without full payment (cancelled, written off)
] as const;

export type ClaimState = (typeof CLAIM_STATES)[number];

/** States with no way out. A claim here is finished. */
export const TERMINAL_STATES: readonly ClaimState[] = ['RECONCILED', 'CLOSED'];

export function isTerminal(state: ClaimState): boolean {
  return TERMINAL_STATES.includes(state);
}

/** The roles from the "Users and roles" table in the requirements. */
export const ROLES = [
  'hospital_desk',
  'hospital_admin',
  'claimdesk_reviewer',
  'claimdesk_supervisor',
  'platform_admin',
  'auditor',
] as const;

export type Role = (typeof ROLES)[number];

/**
 * Who is asking for a state change.
 *
 * `system` is a background job (the worker, the reconciliation matcher, a
 * future NHCX import). It is never an AI model acting on its own judgement:
 * the transition table below refuses `system` for every event that sends
 * something to a payer.
 */
export type Actor =
  { kind: 'human'; userId: string; roles: readonly Role[] } | { kind: 'system'; process: string };

/** The minimum a transition needs to know about a claim. */
export interface ClaimSnapshot {
  state: ClaimState;
  /** Reference to the patient's consent to share data with the payer. */
  consentRef?: string | null | undefined;
}
