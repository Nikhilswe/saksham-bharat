import {
  AuthTokens,
  CheckoutResult,
  Complaint,
  ComplaintPage,
  ConsentNoticeList,
  ConsentState,
  CreateUploadResponse,
  DataRequest,
  DataRequestList,
  DepartmentList,
  IndianMobile,
  PlansView,
  Profile,
  RequestOtpResponse,
} from '@saksham/contracts';

import { AppError } from '@lib/errors';

import type { HttpClient } from './client';
import type {
  AccountService,
  AuthService,
  ComplaintRepository,
  ConsentService,
  KeyValueStore,
  ListComplaintsQuery,
  LocalMedia,
  MediaUploader,
  Session,
  UploadPartTarget,
  WriteContext,
} from '@domain';
import type { BillingService } from '@domain/billing';

const PROFILE_KEY = 'http.profile.v1';
const TERMINAL = new Set(['CLOSED', 'REJECTED']);

/** Phone-OTP sign-in against the API; the session is the tokens plus the cached profile. */
export class HttpAuthService implements AuthService {
  constructor(
    private readonly http: HttpClient,
    private readonly store: KeyValueStore,
    /** Beta preview only: the shared sign-in code, shown on the code screen (no SMS is sent). */
    private readonly betaCode?: string,
  ) {}

  devCode(): string | undefined {
    return this.betaCode?.length ? this.betaCode : undefined;
  }

  requestOtp(phone: string, ctx: WriteContext) {
    return this.http.request('/v1/auth/otp', {
      body: { phone: IndianMobile.parse(phone) },
      ctx,
      schema: RequestOtpResponse,
      auth: false,
    });
  }

  async verifyOtp(
    req: { phone: string; session: string; code: string },
    ctx: WriteContext,
  ) {
    const tokens = await this.http.request('/v1/auth/otp/verify', {
      body: {
        phone: IndianMobile.parse(req.phone),
        session: req.session,
        code: req.code,
      },
      ctx,
      schema: AuthTokens,
      auth: false,
    });
    this.http.saveTokens(tokens);
    const profile = await this.http.request('/v1/me', { schema: Profile });
    this.store.setString(PROFILE_KEY, JSON.stringify(profile));
    return { tokens, profile };
  }

  getSession(): Promise<Session | null> {
    const tokens = this.http.tokens();
    const raw = this.store.getString(PROFILE_KEY);
    if (!tokens || !raw) return Promise.resolve(null);
    const profile = Profile.safeParse(safeJson(raw));
    return Promise.resolve(profile.success ? { tokens, profile: profile.data } : null);
  }

  signOut() {
    this.http.clearTokens();
    this.store.remove(PROFILE_KEY);
    return Promise.resolve();
  }
}

export class HttpComplaintRepository implements ComplaintRepository {
  constructor(private readonly http: HttpClient) {}

  /**
   * The API pages all of a citizen's complaints; the active/resolved views are filtered here,
   * page by page (a short page is fine: the list loads more as the citizen scrolls).
   */
  async list(query: ListComplaintsQuery) {
    const params = new URLSearchParams();
    if (query.cursor) params.set('cursor', query.cursor);
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    const page = await this.http.request(`/v1/complaints${qs ? `?${qs}` : ''}`, {
      schema: ComplaintPage,
    });
    const filter = query.filter ?? 'all';
    if (filter === 'all') return page;
    return {
      ...page,
      items: page.items.filter(c =>
        filter === 'resolved'
          ? TERMINAL.has(c.status)
          : !TERMINAL.has(c.status) && c.status !== 'DRAFTING',
      ),
    };
  }

  get(id: string) {
    return this.http.request(`/v1/complaints/${id}`, { schema: Complaint });
  }

  create(req: unknown, ctx: WriteContext) {
    return this.http.request('/v1/complaints', { body: req, ctx, schema: Complaint });
  }

  updateDraft(id: string, req: unknown, ctx: WriteContext) {
    return this.http.request(`/v1/complaints/${id}/draft`, {
      method: 'PATCH',
      body: req,
      ctx,
      schema: Complaint,
    });
  }

  addDetails(id: string, req: unknown, ctx: WriteContext) {
    return this.action(id, 'details', req, ctx);
  }

  submit(id: string, req: unknown, ctx: WriteContext) {
    return this.action(id, 'submit', req, ctx);
  }

  escalate(id: string, req: unknown, ctx: WriteContext) {
    return this.action(id, 'escalate', req, ctx);
  }

  askUpdate(id: string, req: unknown, ctx: WriteContext) {
    return this.action(id, 'ask-update', req, ctx);
  }

  confirmResolution(id: string, req: unknown, ctx: WriteContext) {
    return this.action(id, 'confirm-resolution', req, ctx);
  }

  async listDepartments() {
    return (await this.http.request('/v1/departments', { schema: DepartmentList })).items;
  }

  private action(id: string, name: string, body: unknown, ctx: WriteContext) {
    return this.http.request(`/v1/complaints/${id}/${name}`, {
      body,
      ctx,
      schema: Complaint,
    });
  }
}

/**
 * Pre-signed multipart upload: the API plans the parts, the device PUTs each byte range straight
 * to S3 (no app traffic through our servers), then the API completes the upload.
 */
export class HttpMediaUploader implements MediaUploader {
  constructor(
    private readonly http: HttpClient,
    private readonly readFile: (uri: string) => Promise<Blob>,
  ) {}

  createUpload(req: unknown, ctx: WriteContext) {
    return this.http.request('/v1/media/uploads', {
      body: req,
      ctx,
      schema: CreateUploadResponse,
    });
  }

  async uploadPart(file: LocalMedia, part: UploadPartTarget, signal?: AbortSignal) {
    const blob = await this.readFile(file.uri);
    let response: Response;
    try {
      response = await fetch(part.url, {
        method: 'PUT',
        body: blob.slice(part.start, part.end),
        signal,
      });
    } catch (cause) {
      throw new AppError(signal?.aborted ? 'CANCELLED' : 'OFFLINE', { cause });
    }
    const etag = response.headers.get('ETag');
    if (!response.ok || !etag) {
      throw new AppError('UPSTREAM_UNAVAILABLE', {
        message: `Part ${part.partNumber} upload failed (${response.status})`,
      });
    }
    return { etag };
  }

  async completeUpload(mediaId: string, req: unknown, ctx: WriteContext): Promise<void> {
    await this.http.request(`/v1/media/uploads/${mediaId}/complete`, { body: req, ctx });
  }
}

export class HttpConsentService implements ConsentService {
  constructor(private readonly http: HttpClient) {}

  async getNotices() {
    return (
      await this.http.request('/v1/consent/notices', {
        schema: ConsentNoticeList,
        auth: false,
      })
    ).notices;
  }

  /** Signed out, there are no records yet (the gate asks before sign-in, as with the mock). */
  async getRecords() {
    if (!this.http.tokens()) return [];
    return (await this.http.request('/v1/me/consents', { schema: ConsentState })).records;
  }

  async record(req: unknown, ctx: WriteContext) {
    return (
      await this.http.request('/v1/me/consents', { body: req, ctx, schema: ConsentState })
    ).records;
  }
}

export class HttpAccountService implements AccountService {
  constructor(
    private readonly http: HttpClient,
    private readonly store: KeyValueStore,
  ) {}

  getProfile() {
    return this.http.request('/v1/me', { schema: Profile });
  }

  async updateProfile(req: unknown, ctx: WriteContext) {
    const profile = await this.http.request('/v1/me', {
      method: 'PATCH',
      body: req,
      ctx,
      schema: Profile,
    });
    this.store.setString(PROFILE_KEY, JSON.stringify(profile));
    return profile;
  }

  requestData(kind: DataRequest['kind'], ctx: WriteContext) {
    return this.http.request('/v1/me/data-requests', {
      body: { kind },
      ctx,
      schema: DataRequest,
    });
  }

  async listDataRequests() {
    return (await this.http.request('/v1/me/data-requests', { schema: DataRequestList }))
      .items;
  }
}

export class HttpBillingService implements BillingService {
  constructor(private readonly http: HttpClient) {}

  getPlans() {
    return this.http.request('/v1/billing/plans', { schema: PlansView });
  }

  checkout(req: unknown, ctx: WriteContext) {
    return this.http.request('/v1/billing/checkout', {
      body: req,
      ctx,
      schema: CheckoutResult,
    });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
