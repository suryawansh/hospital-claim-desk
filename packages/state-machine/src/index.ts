export { CLAIM_STATES, TERMINAL_STATES, ROLES, isTerminal } from './states.js';
export type { ClaimState, Role, Actor, ClaimSnapshot } from './states.js';
export { CLAIM_EVENTS, TRANSITIONS } from './transitions.js';
export type { ClaimEvent, Permitted, TransitionRule } from './transitions.js';
export { transition, allowedEvents } from './machine.js';
export type { TransitionOptions, TransitionResult } from './machine.js';
export { StateMachineError } from './errors.js';
export type { StateMachineErrorCode } from './errors.js';
