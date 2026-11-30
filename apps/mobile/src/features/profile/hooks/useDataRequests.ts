import { useQuery } from '@tanstack/react-query';

import { queryKeys, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

import type { DataRequest } from '@saksham/contracts';

export function useDataRequests() {
  const { account } = useServices();
  return useQuery({
    queryKey: queryKeys.dataRequests,
    queryFn: () => account.listDataRequests(),
  });
}

/** DPDP export or deletion request, audited with its correlation ID. */
export function useRequestData() {
  const { account, audit } = useServices();
  const client = useQueryClient();
  return useWriteMutation(
    async (kind: DataRequest['kind'], ctx) => {
      const request = await account.requestData(kind, ctx);
      audit.record({
        type:
          kind === 'export' ? 'account.export_requested' : 'account.deletion_requested',
        subject: { kind: 'account', id: request.id },
        correlationId: ctx.correlationId,
        screen: 'Profile',
      });
      void audit.flush();
      return request;
    },
    { onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.dataRequests }) },
  );
}
