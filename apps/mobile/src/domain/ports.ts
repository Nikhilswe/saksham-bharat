import type { AuditEvent } from './audit';
import type {
  AddDetailsRequest,
  AskUpdateRequest,
  AuthTokens,
  CompleteUploadRequest,
  Complaint,
  ComplaintPage,
  ConfirmResolutionRequest,
  ConsentNotice,
  ConsentRecord,
  CreateComplaintRequest,
  CreateUploadRequest,
  CreateUploadResponse,
  DataRequest,
  Department,
  EscalateRequest,
  LanguageCode,
  MediaKind,
  Place,
  Profile,
  RecordConsentRequest,
  RequestOtpResponse,
  SubmitComplaintRequest,
  UpdateDraftRequest,
  UpdateProfileRequest,
} from '@saksham/contracts';
import type { z } from 'zod';

/**
 * Ports (ADR 0004): what features depend on. Adapters in `src/data` implement them.
 * Every method that changes server state takes a `WriteContext`, so each request
 * carries an `Idempotency-Key` and an `X-Correlation-Id` (backend brief §2–3).
 * Failures reject with `AppError` from `@lib/errors`.
 */
export interface WriteContext {
  /** Stable across retries of the same user action. */
  idempotencyKey: string;
  /** Traces one user action across app, API and pipeline. */
  correlationId: string;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  uuid(): string;
}

/** Device key-value storage (MMKV in the app, a Map in tests). */
export interface KeyValueStore {
  getString(key: string): string | undefined;
  setString(key: string, value: string): void;
  remove(key: string): void;
}

// ---- Complaints ------------------------------------------------------------------

export interface ListComplaintsQuery {
  cursor?: string;
  limit?: number;
  /** `active` = not CLOSED or REJECTED. */
  filter?: 'active' | 'resolved' | 'all';
}

export interface ComplaintRepository {
  list(query: ListComplaintsQuery): Promise<ComplaintPage>;
  get(id: string): Promise<Complaint>;
  create(req: CreateComplaintRequest, ctx: WriteContext): Promise<Complaint>;
  updateDraft(
    id: string,
    req: z.input<typeof UpdateDraftRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  addDetails(
    id: string,
    req: z.input<typeof AddDetailsRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  submit(
    id: string,
    req: z.input<typeof SubmitComplaintRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  escalate(
    id: string,
    req: z.input<typeof EscalateRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  askUpdate(
    id: string,
    req: z.input<typeof AskUpdateRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  confirmResolution(
    id: string,
    req: z.input<typeof ConfirmResolutionRequest>,
    ctx: WriteContext,
  ): Promise<Complaint>;
  listDepartments(): Promise<Department[]>;
}

// ---- Media (pre-signed multipart, contracts/media.ts) -----------------------------

/** A captured file on the device, before upload. */
export interface LocalMedia {
  /** Client-generated, so retries are idempotent. */
  mediaId: string;
  kind: MediaKind;
  /** `file://` URI in the app's cache directory. */
  uri: string;
  mimeType: string;
  sizeBytes: number;
  durationMs?: number;
}

export interface UploadPartTarget {
  url: string;
  partNumber: number;
  /** Byte range [start, end) of the file. */
  start: number;
  end: number;
}

export interface MediaUploader {
  /** POST /media/uploads: returns pre-signed part URLs. */
  createUpload(
    req: CreateUploadRequest,
    ctx: WriteContext,
  ): Promise<CreateUploadResponse>;
  /** PUT one part to its pre-signed URL; resolves with the ETag S3 returned. */
  uploadPart(
    file: LocalMedia,
    part: UploadPartTarget,
    signal?: AbortSignal,
  ): Promise<{ etag: string }>;
  /** POST /media/uploads/{mediaId}/complete. */
  completeUpload(
    mediaId: string,
    req: CompleteUploadRequest,
    ctx: WriteContext,
  ): Promise<void>;
}

/** Reads facts about local files that the upload contract needs. */
export interface MediaFileService {
  /** Hex SHA-256 of the file. */
  sha256(uri: string): Promise<string>;
  /** File size, for recorders that don't report it. */
  sizeBytes(uri: string): Promise<number>;
}

// ---- Speech ------------------------------------------------------------------------

export interface PartialTranscript {
  language: LanguageCode;
  /** 0–1 confidence in the detected language. */
  languageConfidence: number;
  original: string;
  english: string;
  final: boolean;
}

export interface SpeechSession {
  pause(): void;
  resume(): void;
  /** Stops listening and resolves with the final transcript. */
  stop(): Promise<PartialTranscript>;
  /** Stops without a result; always safe to call (unmount, blur). */
  cancel(): void;
}

export interface SpeechService {
  start(options: {
    languageHint?: LanguageCode;
    /** Earlier transcript to continue from ("speak again"). */
    continueFrom?: PartialTranscript;
    onPartial: (t: PartialTranscript) => void;
    onError: (error: unknown) => void;
  }): SpeechSession;
}

// ---- Location ------------------------------------------------------------------------

export interface LocationService {
  /** Current fix, reverse-geocoded to a ward. Rejects if no fix within `timeoutMs`. */
  getCurrentPlace(options: { timeoutMs: number }): Promise<Place>;
}

// ---- Auth, consent, account -----------------------------------------------------------

export interface Session {
  tokens: AuthTokens;
  profile: Profile;
}

export interface AuthService {
  /** `phone` is E.164 (validated with `IndianMobile`). */
  requestOtp(phone: string, ctx: WriteContext): Promise<RequestOtpResponse>;
  verifyOtp(
    req: { phone: string; session: string; code: string },
    ctx: WriteContext,
  ): Promise<Session>;
  getSession(): Promise<Session | null>;
  signOut(): Promise<void>;
  /**
   * Development only: the code the mock "sent", so the dev banner can show it.
   * Real adapters don't implement this.
   */
  devCode?(session: string): string | undefined;
}

export interface ConsentService {
  /** Current notice per purpose (version bumps require consent again). */
  getNotices(): Promise<ConsentNotice[]>;
  getRecords(): Promise<ConsentRecord[]>;
  record(req: RecordConsentRequest, ctx: WriteContext): Promise<ConsentRecord[]>;
}

export interface AccountService {
  getProfile(): Promise<Profile>;
  updateProfile(
    req: z.input<typeof UpdateProfileRequest>,
    ctx: WriteContext,
  ): Promise<Profile>;
  /** DPDP data-principal rights: export my data, delete my account. */
  requestData(kind: DataRequest['kind'], ctx: WriteContext): Promise<DataRequest>;
  listDataRequests(): Promise<DataRequest[]>;
}

// ---- Telemetry -----------------------------------------------------------------------

/** Product analytics. Events never carry PII (no phone, text, or precise location). */
export interface AnalyticsEvent {
  name: string;
  props?: Record<string, string | number | boolean>;
}

export interface AnalyticsService {
  track(event: AnalyticsEvent): void;
  screen(name: string): void;
}

/** Where queued audit events go (backend later; ADR 0021). */
export interface AuditSink {
  send(events: readonly AuditEvent[]): Promise<void>;
}
