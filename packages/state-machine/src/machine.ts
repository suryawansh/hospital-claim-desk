/**
 * The only way to change a claim's state.
 *
 * `transition()` is a pure function: no database, no clock, no I/O. Given the
 * same claim, event and actor it always gives the same answer, which makes it
 * trivial to test exhaustively. The claims service in the API calls it, then
 * saves the new state and a claim_events row (with the timestamp) in one
 * database transaction.
 */
import { StateMachineError } from './errors.js';
import type { Actor, ClaimSnapshot, ClaimState } from './states.js';
import { TRANSITIONS, type ClaimEvent, type TransitionRule } from './transitions.js';

export interface TransitionOptions {
  /** Why the change is made. Mandatory for rejections, returns, closures and similar. */
  reason?: string;
}

/** What the caller persists as a claim_events row. */
export interface TransitionResult {
  from: ClaimState;
  to: ClaimState;
  event: ClaimEvent;
  actor: Actor;
  reason: string | null;
}

/** Index: event -> rule, built once at load time. Each event has exactly one rule. */
const RULES = new Map<ClaimEvent, TransitionRule>(TRANSITIONS.map((rule) => [rule.event, rule]));

function isPermitted(rule: TransitionRule, actor: Actor): boolean {
  if (actor.kind === 'system') {
    return rule.permitted.includes('system');
  }
  return actor.roles.some((role) => rule.permitted.includes(role));
}

function describeActor(actor: Actor): string {
  return actor.kind === 'system' ? `system process "${actor.process}"` : 'this user';
}

export function transition(
  claim: ClaimSnapshot,
  event: ClaimEvent,
  actor: Actor,
  options: TransitionOptions = {},
): TransitionResult {
  // 1. Is this move on the map at all? (Unknown events also land here: the
  //    API validates input, but a pure module must not trust its caller.)
  const rule = RULES.get(event);
  if (rule === undefined || !rule.from.includes(claim.state)) {
    throw new StateMachineError(
      'ILLEGAL_TRANSITION',
      `Event ${event} is not allowed when a claim is ${claim.state}.`,
    );
  }

  // 2. May this actor make it? Deny by default.
  if (!isPermitted(rule, actor)) {
    throw new StateMachineError(
      'TRANSITION_FORBIDDEN',
      `${describeActor(actor)} may not perform ${event}.`,
    );
  }

  // 3. Every side-path change must say why (audit: who, when, why).
  const reason = options.reason?.trim() ?? '';
  if (rule.requiresReason && reason === '') {
    throw new StateMachineError('REASON_REQUIRED', `A reason is required for ${event}.`);
  }

  // 4. Business preconditions.
  const failure = rule.guard?.(claim) ?? null;
  if (failure !== null) {
    throw new StateMachineError(failure.code, failure.message);
  }

  return {
    from: claim.state,
    to: rule.to,
    event,
    actor,
    reason: reason === '' ? null : reason,
  };
}

/**
 * Events this actor could trigger on this claim right now. The web app uses
 * it to decide which buttons to show; the server still re-checks on submit.
 * Guards and reasons are not checked here: a button can be shown and then
 * explain what is missing.
 */
export function allowedEvents(claim: ClaimSnapshot, actor: Actor): ClaimEvent[] {
  return TRANSITIONS.filter(
    (rule) => rule.from.includes(claim.state) && isPermitted(rule, actor),
  ).map((rule) => rule.event);
}
