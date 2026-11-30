import type { AuditQueue } from './audit';
import type { BillingService } from './billing';
import type {
  AccountService,
  AnalyticsService,
  AuthService,
  Clock,
  ComplaintRepository,
  ConsentService,
  IdGenerator,
  LocationService,
  MediaFileService,
  MediaUploader,
  SpeechService,
} from './ports';

/** Runtime switches the mock adapters expose; absent when real adapters are wired. */
export interface MockControls {
  profile: 'default' | 'e2e';
  isOffline(): boolean;
  setOffline(offline: boolean): void;
  /** Probability (0–1) that a call fails with a transient error. */
  failureRate(): number;
  setFailureRate(rate: number): void;
  subscribe(listener: () => void): () => void;
  /** Clears the simulated backend, session, consent and data requests (dev tools, e2e). */
  reset(): void;
}

/** Everything features get from `useServices()` (ADR 0004). Built in `app/di`. */
export interface Services {
  complaints: ComplaintRepository;
  media: MediaUploader;
  mediaFiles: MediaFileService;
  speech: SpeechService;
  location: LocationService;
  auth: AuthService;
  consent: ConsentService;
  account: AccountService;
  billing: BillingService;
  analytics: AnalyticsService;
  audit: AuditQueue;
  clock: Clock;
  ids: IdGenerator;
  mock?: MockControls;
}
