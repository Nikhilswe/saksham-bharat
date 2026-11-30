/**
 * Generates openapi/openapi.json (OpenAPI 3.1) from the zod contracts (ADR 0013, 0024).
 * The Java API serves this file at /openapi.json and its contract test validates every
 * request and response against it, so app, contracts and backend cannot drift.
 *
 *   pnpm --filter @saksham/contracts openapi
 */
import { writeFileSync } from 'node:fs';

import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

import * as c from '../src/index';

const registry = new OpenAPIRegistry();
const bearer = registry.registerComponent('securitySchemes', 'bearer', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const json = (schema: z.ZodType, description = 'OK') => ({
  description,
  content: { 'application/json': { schema } },
});
const errors = {
  400: json(c.ApiError, 'Validation failed'),
  401: json(c.ApiError, 'Unauthenticated'),
  402: json(c.ApiError, 'Plan quota exceeded'),
  403: json(c.ApiError, 'Forbidden or consent required'),
  404: json(c.ApiError, 'Not found'),
  409: json(c.ApiError, 'Conflict or illegal transition'),
  429: json(c.ApiError, 'Rate limited'),
  503: json(c.ApiError, 'Upstream unavailable'),
};
const idempotencyKey = z.object({ 'Idempotency-Key': z.string().min(1).max(128) });
const complaintId = z.object({ id: c.Uuid });

type Method = 'get' | 'post' | 'patch';

/** Registers one endpoint; authenticated writes require an Idempotency-Key. */
function endpoint(
  method: Method,
  path: string,
  summary: string,
  options: {
    auth?: boolean;
    body?: z.ZodType;
    params?: z.ZodObject;
    query?: z.ZodObject;
    status?: number;
    response?: z.ZodType;
  },
) {
  const auth = options.auth ?? true;
  const write = method !== 'get';
  const status = options.status ?? (options.response ? 200 : 204);
  registry.registerPath({
    method,
    path,
    summary,
    tags: [path.split('/')[2] ?? 'health'],
    security: auth ? [{ [bearer.name]: [] }] : [],
    request: {
      ...(options.params && { params: options.params }),
      ...(options.query && { query: options.query }),
      ...(auth && write && { headers: idempotencyKey }),
      ...(options.body && {
        body: { content: { 'application/json': { schema: options.body } } },
      }),
    },
    responses: {
      [status]: options.response ? json(options.response) : { description: 'No content' },
      ...errors,
    },
  });
}

// ---- health ------------------------------------------------------------------------------------
endpoint('get', '/health/live', 'Process is up', { auth: false, response: c.Liveness });
endpoint('get', '/health/ready', 'Dependencies are reachable', {
  auth: false,
  response: c.Readiness,
});

// ---- auth --------------------------------------------------------------------------------------
endpoint('post', '/v1/auth/otp', 'Send a sign-in code by SMS', {
  auth: false,
  body: z.object({ phone: z.string() }),
  response: c.RequestOtpResponse,
});
endpoint('post', '/v1/auth/otp/verify', 'Verify the code and sign in', {
  auth: false,
  body: z.object({
    phone: z.string(),
    session: z.string().min(1),
    code: z.string().regex(/^\d{4,8}$/),
  }),
  response: c.AuthTokens,
});
endpoint('post', '/v1/auth/refresh', 'Refresh the session', {
  auth: false,
  body: c.RefreshRequest,
  response: c.AuthTokens,
});

// ---- account -----------------------------------------------------------------------------------
endpoint('get', '/v1/me', 'My profile', { response: c.Profile });
endpoint('patch', '/v1/me', 'Update my profile', {
  body: c.UpdateProfileRequest,
  response: c.Profile,
});
endpoint('get', '/v1/consent/notices', 'Current consent notices', {
  auth: false,
  response: c.ConsentNoticeList,
});
endpoint('get', '/v1/me/consents', 'My consent state', { response: c.ConsentState });
endpoint('post', '/v1/me/consents', 'Record consent decisions', {
  body: c.RecordConsentRequest,
  response: c.ConsentState,
});
endpoint('get', '/v1/me/data-requests', 'My data requests', {
  response: c.DataRequestList,
});
endpoint('post', '/v1/me/data-requests', 'Request a data export or deletion', {
  body: c.CreateDataRequest,
  status: 202,
  response: c.DataRequest,
});
endpoint('post', '/v1/me/devices', 'Register a push token', {
  body: c.RegisterDeviceRequest,
});

// ---- media -------------------------------------------------------------------------------------
endpoint('post', '/v1/media/uploads', 'Start a pre-signed multipart upload', {
  body: c.CreateUploadRequest,
  status: 201,
  response: c.CreateUploadResponse,
});
endpoint('post', '/v1/media/uploads/{mediaId}/complete', 'Complete an upload', {
  params: z.object({ mediaId: c.Uuid }),
  body: c.CompleteUploadRequest,
});

// ---- complaints --------------------------------------------------------------------------------
endpoint('post', '/v1/complaints', 'Create a complaint from uploaded media', {
  body: c.CreateComplaintRequest,
  status: 201,
  response: c.Complaint,
});
endpoint('get', '/v1/complaints', 'My complaints', {
  query: z.object({ cursor: z.string().optional(), limit: z.string().optional() }),
  response: c.ComplaintPage,
});
endpoint('get', '/v1/complaints/{id}', 'One complaint with its timeline', {
  params: complaintId,
  response: c.Complaint,
});
endpoint('patch', '/v1/complaints/{id}/draft', 'Edit the draft', {
  params: complaintId,
  body: c.UpdateDraftRequest,
  response: c.Complaint,
});
endpoint('post', '/v1/complaints/{id}/details', 'Add details by voice (re-drafts)', {
  params: complaintId,
  body: c.AddDetailsRequest,
  status: 202,
  response: c.Complaint,
});
endpoint('post', '/v1/complaints/{id}/submit', 'Submit the reviewed draft', {
  params: complaintId,
  body: c.SubmitComplaintRequest,
  response: c.Complaint,
});
endpoint('post', '/v1/complaints/{id}/escalate', 'Escalate', {
  params: complaintId,
  body: c.EscalateRequest,
  response: c.Complaint,
});
endpoint('post', '/v1/complaints/{id}/ask-update', 'Ask for an update', {
  params: complaintId,
  body: c.AskUpdateRequest,
  response: c.Complaint,
});
endpoint('post', '/v1/complaints/{id}/confirm-resolution', 'Confirm the fix or reopen', {
  params: complaintId,
  body: c.ConfirmResolutionRequest,
  response: c.Complaint,
});
endpoint('get', '/v1/billing/plans', 'My plan, usage and the plans on offer', {
  response: c.PlansView,
});
endpoint('post', '/v1/billing/checkout', 'Buy a plan', {
  body: c.CheckoutRequest,
  response: c.CheckoutResult,
});
endpoint('get', '/v1/departments', 'Departments for the draft editor', {
  response: c.DepartmentList,
});
endpoint('post', '/v1/audit-events', 'Record app audit events', {
  body: c.ClientAuditEvents,
  status: 202,
  response: c.Count,
});

// ---- ops and billing ---------------------------------------------------------------------------
endpoint('get', '/v1/ops/queue', 'Complaints waiting to be filed by hand (ops_agent)', {
  response: z.object({ items: z.array(c.ComplaintSummary) }),
});
endpoint('post', '/v1/ops/complaints/{id}/filing', 'Record a manual filing (ops_agent)', {
  params: complaintId,
  body: c.OpsFilingRequest,
  response: c.StatusReply,
});
endpoint(
  'post',
  '/v1/ops/complaints/{id}/status',
  'Record a portal status change (ops_agent)',
  {
    params: complaintId,
    body: c.OpsStatusRequest,
    response: c.StatusReply,
  },
);
endpoint(
  'post',
  '/v1/billing/webhooks/razorpay',
  'Razorpay webhook (signature-verified)',
  {
    auth: false,
    body: z.record(z.string(), z.unknown()),
    response: c.StatusReply,
  },
);

const document = new OpenApiGeneratorV31(registry.definitions).generateDocument({
  openapi: '3.1.0',
  info: {
    title: 'Saksham Bharat API',
    version: '1.0.0',
    description: 'Generated from packages/contracts. Do not edit by hand.',
  },
  servers: [{ url: '/' }],
});
writeFileSync(
  new URL('../openapi/openapi.json', import.meta.url),
  `${JSON.stringify(document, null, 2)}\n`,
);
console.log(
  `wrote openapi.json with ${String(Object.keys(document.paths ?? {}).length)} paths`,
);
