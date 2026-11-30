import { queryKeys, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

import { useOnboarding } from '../model/onboarding';

/** Sends (or resends) the OTP and remembers the challenge for the code step. */
export function useRequestOtp() {
  const { auth } = useServices();
  const codeSent = useOnboarding(s => s.codeSent);
  return useWriteMutation((phone: string, ctx) => auth.requestOtp(phone, ctx), {
    retry: false,
    onSuccess: (challenge, { vars: phone }) => {
      codeSent(phone, challenge);
    },
  });
}

/** Verifies the code; on success the session query flips the app gate to consent. */
export function useVerifyOtp() {
  const { auth, audit } = useServices();
  const client = useQueryClient();
  return useWriteMutation(
    (vars: { phone: string; session: string; code: string }, ctx) =>
      auth.verifyOtp(vars, ctx),
    {
      retry: false,
      onSuccess: (session, { ctx }) => {
        audit.record({
          type: 'auth.signed_in',
          subject: { kind: 'account', id: session.profile.userId },
          correlationId: ctx.correlationId,
          screen: 'Otp',
        });
        // Flipping the session moves the app gate on; the used challenge is harmless
        // in memory and clearing it here would bounce the OTP screen back first.
        client.setQueryData(queryKeys.session, session);
      },
    },
  );
}
