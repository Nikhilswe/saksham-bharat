import { z } from 'zod';

import { ComplaintPage } from '@saksham/contracts';

import { ApiClient } from './client';

const OtpChallenge = z.object({
  session: z.string(),
  codeLength: z.number().int().positive(),
});
const Tokens = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.string(),
});
const Profile = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  language: z.string(),
});

export class SakshamApi {
  constructor(private readonly http = new ApiClient()) {}

  startSignIn(phone: string) {
    return this.http.request('/v1/auth/otp', OtpChallenge, {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async completeSignIn(phone: string, session: string, code: string): Promise<void> {
    const tokens = await this.http.request('/v1/auth/otp/verify', Tokens, {
      method: 'POST',
      body: JSON.stringify({ phone, session, code }),
    });
    this.http.setAccessToken(tokens.accessToken);
  }

  profile() {
    return this.http.request('/v1/me', Profile);
  }

  complaints() {
    return this.http.request('/v1/complaints?limit=20', ComplaintPage);
  }

  signOut(): void {
    this.http.clearSession();
  }
}
