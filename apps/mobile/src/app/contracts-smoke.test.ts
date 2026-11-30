import { canTransition, IndianMobile } from '@saksham/contracts';

// Guards the monorepo wiring (ADR 0010): the app resolves and transforms the shared
// contracts package under Jest and TypeScript.
describe('@saksham/contracts in the app', () => {
  it('resolves shared schemas and the state machine', () => {
    expect(canTransition('DRAFT_READY', 'SUBMITTED')).toBe(true);
    expect(IndianMobile.parse('9876543210')).toBe('+919876543210');
  });
});
