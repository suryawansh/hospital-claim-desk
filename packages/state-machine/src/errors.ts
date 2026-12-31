/**
 * Typed errors. The API turns these into the project-wide error format
 * `{ code, message, requestId }`, so each one carries a stable `code` that the
 * web app can switch on. Messages never contain patient data.
 */

export type StateMachineErrorCode =
  'ILLEGAL_TRANSITION' | 'TRANSITION_FORBIDDEN' | 'REASON_REQUIRED' | 'CONSENT_REQUIRED';

export class StateMachineError extends Error {
  readonly code: StateMachineErrorCode;

  constructor(code: StateMachineErrorCode, message: string) {
    super(message);
    this.name = 'StateMachineError';
    this.code = code;
  }
}
