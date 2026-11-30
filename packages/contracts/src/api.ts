import { z } from 'zod';

import { Timestamp } from './common';
import { ConsentNotice, ConsentRecord, DataRequest } from './consent';
import { Department } from './complaint';

/**
 * Request/response shapes used only at the HTTP boundary (wrappers and small bodies). The
 * endpoint list itself lives in scripts/generate-openapi.ts (ADR 0013, 0024).
 */
export const RefreshRequest = z.object({ refreshToken: z.string().min(1) });

export const RegisterDeviceRequest = z.object({
  platform: z.enum(['ios', 'android']),
  token: z.string().min(1),
});

export const ConsentState = z.object({
  notices: z.array(ConsentNotice),
  records: z.array(ConsentRecord),
  /** True when every required purpose has current consent. */
  complete: z.boolean(),
});
export type ConsentState = z.infer<typeof ConsentState>;

export const ConsentNoticeList = z.object({ notices: z.array(ConsentNotice) });
export const DataRequestList = z.object({ items: z.array(DataRequest) });
export const CreateDataRequest = z.object({ kind: z.enum(['export', 'delete']) });
export const DepartmentList = z.object({ items: z.array(Department) });

/** App audit events sent by the app's AuditSink queue (ADR 0021). */
/** Where an app action happened. */
export const ClientContext = z.object({
  platform: z.enum(['ios', 'android', 'web']),
  appVersion: z.string().min(1).max(40),
  screen: z.string().min(1).max(80).optional(),
});

/**
 * An action the app records for the audit trail. `correlationId` is the one sent as
 * `X-Correlation-Id` with that action's API call, so app and server logs join up. The actor is
 * always the signed-in user; the app never sends it.
 */
export const ClientAuditEvent = z.object({
  at: Timestamp,
  action: z.string().min(1).max(80),
  entityType: z.string().min(1).max(40),
  entityId: z.string().min(1).max(80),
  before: z.record(z.string(), z.unknown()).optional(),
  after: z.record(z.string(), z.unknown()).optional(),
  correlationId: z.string().min(1).max(128),
  context: ClientContext,
});
export const ClientAuditEvents = z.object({ events: z.array(ClientAuditEvent).max(100) });
export const Count = z.object({ count: z.number().int().nonnegative() });

/** Ops endpoints for portals without automation (ADR 0019). */
export const OpsFilingRequest = z.object({
  portal: z.string().min(1),
  reference: z.string().min(1),
});
export const OpsStatusRequest = z.object({
  state: z.enum(['assigned', 'resolved', 'rejected']),
  note: z.string().max(280).optional(),
});
export const StatusReply = z.object({ status: z.string() });

export const Liveness = z.object({ status: z.literal('ok') });
export const Readiness = z.object({
  status: z.enum(['ready', 'degraded']),
  checks: z.record(
    z.string(),
    z.object({ ok: z.boolean(), error: z.string().optional() }),
  ),
});
