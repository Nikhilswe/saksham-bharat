import {
  AuthTokens,
  Complaint,
  ComplaintPage,
  ConsentState,
  CreateComplaintRequest,
  CreateUploadRequest,
  CreateUploadResponse,
  CompleteUploadRequest,
  RecordConsentRequest,
  Profile,
  RequestOtpResponse,
  SubmitComplaintRequest,
  UpdateDraftRequest,
} from '@saksham/contracts';

import { ApiClient } from './client';
import { z } from 'zod';

export class SakshamApi {
  constructor(private readonly http = new ApiClient()) {}

  startSignIn(phone: string) {
    return this.http.request('/v1/auth/otp', RequestOtpResponse, {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async completeSignIn(phone: string, session: string, code: string): Promise<void> {
    const tokens = await this.http.request('/v1/auth/otp/verify', AuthTokens, {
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

  complaint(id: string) {
    return this.http.request(`/v1/complaints/${encodeURIComponent(id)}`, Complaint);
  }

  consent() {
    return this.http.request('/v1/me/consents', ConsentState);
  }

  recordConsent(body: RecordConsentRequest) {
    return this.post('/v1/me/consents', ConsentState, RecordConsentRequest.parse(body));
  }

  beginUpload(body: CreateUploadRequest) {
    return this.post(
      '/v1/media/uploads',
      CreateUploadResponse,
      CreateUploadRequest.parse(body),
    );
  }

  finishUpload(id: string, body: CompleteUploadRequest) {
    return this.post(
      `/v1/media/uploads/${id}/complete`,
      z.undefined(),
      CompleteUploadRequest.parse(body),
    );
  }

  createComplaint(body: CreateComplaintRequest, key: string) {
    return this.post(
      '/v1/complaints',
      Complaint,
      CreateComplaintRequest.parse(body),
      key,
    );
  }

  private post<T>(
    path: string,
    schema: z.ZodType<T>,
    body: object,
    key: string = crypto.randomUUID(),
  ) {
    return this.http.request(path, schema, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
  }

  updateDraft(id: string, body: UpdateDraftRequest) {
    return this.write(id, 'draft', 'PATCH', UpdateDraftRequest.parse(body));
  }

  submitDraft(id: string, version: number) {
    return this.write(
      id,
      'submit',
      'POST',
      SubmitComplaintRequest.parse({ draftVersion: version }),
    );
  }

  private write(
    id: string,
    action: 'draft' | 'submit',
    method: 'PATCH' | 'POST',
    body: object,
  ) {
    return this.http.request(
      `/v1/complaints/${encodeURIComponent(id)}/${action}`,
      Complaint,
      {
        method,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      },
    );
  }

  signOut(): void {
    this.http.clearSession();
  }
}
