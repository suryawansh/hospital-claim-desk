import { describe, expect, it } from 'vitest';
import {
  CLAIM_EVENTS,
  CLAIM_STATES,
  ROLES,
  StateMachineError,
  TRANSITIONS,
  allowedEvents,
  isTerminal,
  transition,
  type Actor,
  type ClaimEvent,
  type ClaimState,
  type Role,
} from './index.js';

// ---------------------------------------------------------------------------
// Test actors (synthetic ids only)
// ---------------------------------------------------------------------------
const human = (...roles: Role[]): Actor => ({ kind: 'human', userId: 'user-test-1', roles });
const reviewer = human('claimdesk_reviewer');
const supervisor = human('claimdesk_supervisor');
const desk = human('hospital_desk');
const hospitalAdmin = human('hospital_admin');
const auditor = human('auditor');
const worker: Actor = { kind: 'system', process: 'worker' };

const REASON = 'synthetic test reason';
const CONSENT = 'CONSENT-TEST-001';

/** Calls transition() and returns the error code it throws. */
function errorCode(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(StateMachineError);
    return (error as StateMachineError).code;
  }
  throw new Error('expected transition to throw');
}

// ---------------------------------------------------------------------------
// The expected workflow, written out independently of TRANSITIONS from the
// "Claim workflow" section of the requirements. If someone edits the table,
// these tests make them confirm the change was intended.
// ---------------------------------------------------------------------------
const EXPECTED: ReadonlyArray<[ClaimState, ClaimEvent, ClaimState]> = [
  ['DRAFT', 'START_PROCESSING', 'PROCESSING'],
  ['PROCESSING', 'PROCESSING_DONE', 'NEEDS_REVIEW'],
  ['NEEDS_REVIEW', 'REPROCESS', 'PROCESSING'],
  ['NEEDS_REVIEW', 'APPROVE', 'READY'],
  ['NEEDS_REVIEW', 'RETURN_TO_HOSPITAL', 'DRAFT'],
  ['READY', 'MARK_SUBMITTED', 'SUBMITTED'],
  ['SUBMITTED', 'RECORD_QUERY', 'QUERY'],
  ['QUERY', 'ANSWER_QUERY', 'SUBMITTED'],
  ['SUBMITTED', 'PAYER_APPROVED', 'APPROVED'],
  ['APPEALED', 'PAYER_APPROVED', 'APPROVED'],
  ['SUBMITTED', 'PAYER_REJECTED', 'REJECTED'],
  ['APPEALED', 'PAYER_REJECTED', 'REJECTED'],
  ['REJECTED', 'APPEAL', 'APPEALED'],
  ['APPROVED', 'RECORD_SETTLEMENT', 'SETTLED'],
  ['SETTLED', 'RECONCILE', 'RECONCILED'],
  ['SETTLED', 'FLAG_SHORT_PAYMENT', 'SHORT_PAID'],
  ['SHORT_PAID', 'RESOLVE_DISPUTE', 'RECONCILED'],
  ['DRAFT', 'CLOSE', 'CLOSED'],
  ['REJECTED', 'CLOSE', 'CLOSED'],
  ['SHORT_PAID', 'CLOSE', 'CLOSED'],
];

const ruleFor = (event: ClaimEvent) => {
  const rule = TRANSITIONS.find((r) => r.event === event);
  if (rule === undefined) throw new Error(`no rule for ${event}`);
  return rule;
};

/** An actor that is allowed to perform `event`. */
function actorFor(event: ClaimEvent): Actor {
  const first = ruleFor(event).permitted[0];
  if (first === undefined) throw new Error(`no one may perform ${event}`);
  return first === 'system' ? worker : human(first);
}

describe('transition table', () => {
  it('has exactly one rule per event', () => {
    expect(TRANSITIONS.map((r) => r.event).sort()).toEqual([...CLAIM_EVENTS].sort());
  });

  it.each(EXPECTED)('%s --%s--> %s', (from, event, to) => {
    const result = transition({ state: from, consentRef: CONSENT }, event, actorFor(event), {
      reason: REASON,
    });
    expect(result.from).toBe(from);
    expect(result.to).toBe(to);
    expect(result.event).toBe(event);
  });

  // Exhaustive: all 13 states x 16 events. Anything not in EXPECTED must throw.
  const allowed = new Set(EXPECTED.map(([from, event]) => `${from}:${event}`));
  const illegal = CLAIM_STATES.flatMap((state) =>
    CLAIM_EVENTS.filter((event) => !allowed.has(`${state}:${event}`)).map(
      (event) => [state, event] as const,
    ),
  );

  it.each(illegal)('refuses %s --%s-->', (state, event) => {
    expect(
      errorCode(() =>
        transition({ state, consentRef: CONSENT }, event, actorFor(event), { reason: REASON }),
      ),
    ).toBe('ILLEGAL_TRANSITION');
  });

  it('refuses an unknown event coming from untyped input', () => {
    const bogus = 'DELETE_CLAIM' as ClaimEvent;
    expect(errorCode(() => transition({ state: 'DRAFT' }, bogus, reviewer))).toBe(
      'ILLEGAL_TRANSITION',
    );
  });

  it('lets nothing leave a terminal state', () => {
    for (const state of CLAIM_STATES.filter(isTerminal)) {
      expect(EXPECTED.some(([from]) => from === state)).toBe(false);
    }
    expect(isTerminal('RECONCILED')).toBe(true);
    expect(isTerminal('CLOSED')).toBe(true);
    expect(isTerminal('SUBMITTED')).toBe(false);
  });
});

describe('safety invariants', () => {
  // The core promise of the product: the AI never submits anything on its own.
  const HUMAN_ONLY: ClaimEvent[] = ['APPROVE', 'MARK_SUBMITTED', 'ANSWER_QUERY', 'APPEAL'];

  it.each(HUMAN_ONLY)('a system process can never %s', (event) => {
    expect(ruleFor(event).permitted).not.toContain('system');
  });

  it('only ClaimDesk reviewers or supervisors can approve a claim', () => {
    expect(ruleFor('APPROVE').permitted).toEqual(['claimdesk_reviewer', 'claimdesk_supervisor']);
  });

  it('the read-only auditor can perform no transition at all', () => {
    for (const rule of TRANSITIONS) {
      expect(rule.permitted).not.toContain('auditor');
    }
    for (const state of CLAIM_STATES) {
      expect(allowedEvents({ state }, auditor)).toEqual([]);
    }
  });

  it('platform admins cannot touch claim workflow', () => {
    for (const rule of TRANSITIONS) {
      expect(rule.permitted).not.toContain('platform_admin');
    }
  });

  it('every role listed in the table is a known role', () => {
    const known = new Set<string>([...ROLES, 'system']);
    for (const rule of TRANSITIONS) {
      for (const who of rule.permitted) expect(known.has(who)).toBe(true);
    }
  });
});

describe('permissions', () => {
  it('refuses a hospital desk user approving a claim', () => {
    expect(
      errorCode(() => transition({ state: 'NEEDS_REVIEW', consentRef: CONSENT }, 'APPROVE', desk)),
    ).toBe('TRANSITION_FORBIDDEN');
  });

  it('refuses the worker approving a claim, with a message naming the process', () => {
    expect(() =>
      transition({ state: 'NEEDS_REVIEW', consentRef: CONSENT }, 'APPROVE', worker),
    ).toThrow('system process "worker" may not perform APPROVE.');
  });

  it('refuses a reviewer marking AI processing done (system only)', () => {
    expect(errorCode(() => transition({ state: 'PROCESSING' }, 'PROCESSING_DONE', reviewer))).toBe(
      'TRANSITION_FORBIDDEN',
    );
  });

  it('refuses a human with no roles', () => {
    expect(errorCode(() => transition({ state: 'DRAFT' }, 'START_PROCESSING', human()))).toBe(
      'TRANSITION_FORBIDDEN',
    );
  });

  it('allows a user holding several roles if any one is permitted', () => {
    const both = human('auditor', 'claimdesk_reviewer');
    expect(transition({ state: 'NEEDS_REVIEW', consentRef: CONSENT }, 'APPROVE', both).to).toBe(
      'READY',
    );
  });

  it('lets a hospital admin cancel a draft but not a reviewer', () => {
    expect(transition({ state: 'DRAFT' }, 'CLOSE', hospitalAdmin, { reason: REASON }).to).toBe(
      'CLOSED',
    );
    expect(
      errorCode(() => transition({ state: 'DRAFT' }, 'CLOSE', reviewer, { reason: REASON })),
    ).toBe('TRANSITION_FORBIDDEN');
  });
});

describe('reasons', () => {
  const NEEDS_REASON = TRANSITIONS.filter((r) => r.requiresReason).map((r) => r.event);

  it('requires a reason for every side-path change', () => {
    expect(NEEDS_REASON.sort()).toEqual(
      ['APPEAL', 'CLOSE', 'FLAG_SHORT_PAYMENT', 'PAYER_REJECTED', 'RETURN_TO_HOSPITAL'].sort(),
    );
  });

  it.each(NEEDS_REASON)('%s without a reason is refused', (event) => {
    const from = ruleFor(event).from[0] as ClaimState;
    expect(errorCode(() => transition({ state: from }, event, actorFor(event)))).toBe(
      'REASON_REQUIRED',
    );
  });

  it('treats a whitespace-only reason as missing', () => {
    expect(
      errorCode(() =>
        transition({ state: 'NEEDS_REVIEW' }, 'RETURN_TO_HOSPITAL', reviewer, { reason: '   ' }),
      ),
    ).toBe('REASON_REQUIRED');
  });

  it('trims and records the reason', () => {
    const result = transition({ state: 'NEEDS_REVIEW' }, 'RETURN_TO_HOSPITAL', reviewer, {
      reason: '  final bill missing  ',
    });
    expect(result.reason).toBe('final bill missing');
    expect(result.actor).toBe(reviewer);
  });

  it('records null when an optional reason is not given', () => {
    expect(transition({ state: 'DRAFT' }, 'START_PROCESSING', desk).reason).toBeNull();
  });

  it('keeps an optional reason when one is given', () => {
    expect(
      transition({ state: 'DRAFT' }, 'START_PROCESSING', desk, { reason: 'all docs in' }).reason,
    ).toBe('all docs in');
  });
});

describe('consent guard', () => {
  it.each([undefined, null, '', '   '])('refuses approval when consentRef is %j', (consentRef) => {
    expect(
      errorCode(() => transition({ state: 'NEEDS_REVIEW', consentRef }, 'APPROVE', reviewer)),
    ).toBe('CONSENT_REQUIRED');
  });

  it('allows approval once consent is recorded', () => {
    expect(
      transition({ state: 'NEEDS_REVIEW', consentRef: CONSENT }, 'APPROVE', supervisor).to,
    ).toBe('READY');
  });
});

describe('allowedEvents', () => {
  it('shows a reviewer approve, return and reprocess on a claim in review', () => {
    expect(allowedEvents({ state: 'NEEDS_REVIEW' }, reviewer).sort()).toEqual(
      ['APPROVE', 'REPROCESS', 'RETURN_TO_HOSPITAL'].sort(),
    );
  });

  it('shows a desk user only reprocess on a claim in review', () => {
    expect(allowedEvents({ state: 'NEEDS_REVIEW' }, desk)).toEqual(['REPROCESS']);
  });

  it('shows the worker only system events', () => {
    expect(allowedEvents({ state: 'PROCESSING' }, worker)).toEqual(['PROCESSING_DONE']);
    expect(allowedEvents({ state: 'READY' }, worker)).toEqual([]);
  });

  it('shows nothing on a terminal claim', () => {
    expect(allowedEvents({ state: 'RECONCILED' }, supervisor)).toEqual([]);
  });
});

describe('a full claim life', () => {
  it('walks the happy path with a query round trip', () => {
    let claim = { state: 'DRAFT' as ClaimState, consentRef: CONSENT };
    const steps: Array<[ClaimEvent, Actor]> = [
      ['START_PROCESSING', desk],
      ['PROCESSING_DONE', worker],
      ['APPROVE', reviewer],
      ['MARK_SUBMITTED', reviewer],
      ['RECORD_QUERY', reviewer],
      ['ANSWER_QUERY', reviewer],
      ['PAYER_APPROVED', reviewer],
      ['RECORD_SETTLEMENT', worker],
      ['RECONCILE', worker],
    ];
    for (const [event, actor] of steps) {
      claim = { ...claim, state: transition(claim, event, actor).to };
    }
    expect(claim.state).toBe('RECONCILED');
  });
});
