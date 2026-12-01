import {
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import {
  consentDecisions,
  CURRENT_NOTICES,
  newWriteContext,
  type ConsentChoices,
  type ListComplaintsQuery,
  type PurposeState,
  type WriteContext,
} from '@domain';

import { useServices } from './services';

import type { ConsentPurpose } from '@saksham/contracts';

/**
 * Server state shared by several features (ADR 0003). Feature-only queries live in the
 * feature's `hooks/`. Keys come from this one factory so invalidation stays consistent.
 */
export const queryKeys = {
  session: ['session'] as const,
  consent: ['consent'] as const,
  profile: ['profile'] as const,
  dataRequests: ['dataRequests'] as const,
  plans: ['billing', 'plans'] as const,
  departments: ['departments'] as const,
  complaints: {
    all: ['complaints'] as const,
    list: (q: ListComplaintsQuery) => ['complaints', 'list', q] as const,
    detail: (id: string) => ['complaints', 'detail', id] as const,
  },
};

export function useSession() {
  const { auth } = useServices();
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: () => auth.getSession(),
    staleTime: Infinity,
    networkMode: 'always',
  });
}

/** Consent notices and records; the app is gated until required consent is current. */
export function useConsent() {
  const { consent } = useServices();
  return useQuery({
    queryKey: queryKeys.consent,
    queryFn: async () => {
      const [notices, records] = await Promise.all([
        consent.getNotices(),
        consent.getRecords(),
      ]);
      return { notices: notices.length ? notices : [...CURRENT_NOTICES], records };
    },
    staleTime: 5 * 60_000,
    networkMode: 'always',
  });
}

/**
 * How often to refresh a complaint while the server is moving it on by itself: drafting takes
 * seconds (poll fast where the draft is awaited); filing follows submission within seconds to
 * minutes. Settled states refresh on focus and through the default staleness instead.
 */
export function refreshEvery(
  status: string | undefined,
  pollWhileDrafting: boolean,
): number | false {
  if (status === 'DRAFTING') return pollWhileDrafting ? 1500 : false;
  if (status === 'SUBMITTED') return 5000;
  return false;
}

export function useComplaint(
  id: string,
  options: { pollWhileDrafting?: boolean; enabled?: boolean } = {},
) {
  const { complaints } = useServices();
  return useQuery({
    queryKey: queryKeys.complaints.detail(id),
    queryFn: () => complaints.get(id),
    enabled: options.enabled ?? true,
    refetchInterval: q =>
      refreshEvery(q.state.data?.status, options.pollWhileDrafting ?? false),
  });
}

/** Current plan, this month's usage and the offers (Plans screen, Profile row). */
export function usePlans() {
  const { billing } = useServices();
  return useQuery({ queryKey: queryKeys.plans, queryFn: () => billing.getPlans() });
}

export function useDepartments() {
  const { complaints } = useServices();
  return useQuery({
    queryKey: queryKeys.departments,
    queryFn: () => complaints.listDepartments(),
    staleTime: 60 * 60_000,
  });
}

/** True while TanStack Query considers the device online (NetInfo + the mock toggle). */
export function useIsOnline(): boolean {
  return useSyncExternalStore(
    useCallback(cb => onlineManager.subscribe(cb), []),
    () => onlineManager.isOnline(),
  );
}

/**
 * A mutation for one user action. The `WriteContext` (idempotency key, correlation ID)
 * is created once when the citizen acts, so TanStack's retries reuse the same key.
 */
export function useWriteMutation<TVars, TResult>(
  fn: (vars: TVars, ctx: WriteContext) => Promise<TResult>,
  options: Omit<
    UseMutationOptions<TResult, unknown, { vars: TVars; ctx: WriteContext }>,
    'mutationFn'
  > = {},
) {
  const { ids } = useServices();
  const mutation = useMutation({
    retry: 1,
    ...options,
    mutationFn: ({ vars, ctx }) => fn(vars, ctx),
  });
  const { mutate, mutateAsync } = mutation;
  return {
    ...mutation,
    /**
     * Starts the action with a fresh WriteContext. Per-call callbacks run only while
     * the caller is still mounted (TanStack Query drops them after unmount).
     */
    run: useCallback(
      (
        vars: TVars,
        callbacks?: MutateOptions<TResult, unknown, { vars: TVars; ctx: WriteContext }>,
      ) => {
        mutate({ vars, ctx: newWriteContext(ids) }, callbacks);
      },
      [ids, mutate],
    ),
    runAsync: useCallback(
      (vars: TVars) => mutateAsync({ vars, ctx: newWriteContext(ids) }),
      [ids, mutateAsync],
    ),
  };
}

/**
 * Saves consent choices: records only what changed (or was never decided for the
 * current notice version) and writes one audit event per purpose granted or withdrawn.
 */
export function useSaveConsent(screen: string) {
  const { consent, audit } = useServices();
  const client = useQueryClient();
  return useWriteMutation(
    async (
      vars: { state: Record<ConsentPurpose, PurposeState>; choices: ConsentChoices },
      ctx,
    ) => {
      const decisions = consentDecisions(vars.state, vars.choices);
      if (decisions.length === 0) return [];
      const records = await consent.record({ decisions }, ctx);
      for (const d of decisions) {
        audit.record({
          type: d.granted ? 'consent.granted' : 'consent.withdrawn',
          subject: { kind: 'consent', id: d.purpose },
          correlationId: ctx.correlationId,
          metadata: { noticeVersion: d.noticeVersion },
          screen,
        });
      }
      void audit.flush();
      return records;
    },
    {
      onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.consent }),
    },
  );
}

/** Signs out and clears every cached query, so the next citizen sees nothing stale. */
export function useSignOut() {
  const { auth, audit, ids } = useServices();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      audit.record({
        type: 'auth.signed_out',
        subject: { kind: 'account', id: 'self' },
        correlationId: ids.uuid(),
      });
      await audit.flush();
      await auth.signOut();
    },
    onSuccess: () => {
      client.clear();
      client.setQueryData(queryKeys.session, null);
    },
  });
}

export { useQueryClient };
