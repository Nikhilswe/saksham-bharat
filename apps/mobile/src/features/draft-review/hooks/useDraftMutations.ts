import { changedDraftFields, diffDraftFields } from '@domain';
import { toAppError } from '@lib/errors';
import { queryKeys, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

import type { Complaint, EditableDraftFields } from '@saksham/contracts';

function useCacheComplaint() {
  const client = useQueryClient();
  return (complaint: Complaint) => {
    client.setQueryData(queryKeys.complaints.detail(complaint.id), complaint);
    void client.invalidateQueries({ queryKey: [...queryKeys.complaints.all, 'list'] });
  };
}

/**
 * Saves edits with optimistic concurrency (`expectedVersion`). Records a
 * `complaint.edited` audit event with each changed field's before and after value.
 * On CONFLICT the latest draft is refetched so the form can reset to it.
 */
export function useUpdateDraft(complaintId: string) {
  const { complaints, audit } = useServices();
  const client = useQueryClient();
  const cache = useCacheComplaint();
  return useWriteMutation(
    async (
      vars: { version: number; before: EditableDraftFields; after: EditableDraftFields },
      ctx,
    ) => {
      const changes = changedDraftFields(vars.before, vars.after);
      if (Object.keys(changes).length === 0) return null;
      const result = await complaints.updateDraft(
        complaintId,
        { expectedVersion: vars.version, changes },
        ctx,
      );
      audit.record({
        type: 'complaint.edited',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: diffDraftFields(vars.before, vars.after),
        metadata: {
          fromVersion: vars.version,
          toVersion: result.draft?.version ?? vars.version,
        },
        screen: 'EditDraft',
      });
      return result;
    },
    {
      retry: false,
      onSuccess: result => {
        if (result) cache(result);
      },
      onError: error => {
        if (toAppError(error).code === 'CONFLICT') {
          void client.invalidateQueries({
            queryKey: queryKeys.complaints.detail(complaintId),
          });
        }
      },
    },
  );
}

/** Submits the reviewed draft version; stale versions are rejected by the API. */
export function useSubmitDraft(complaintId: string) {
  const { complaints, audit } = useServices();
  const cache = useCacheComplaint();
  return useWriteMutation(
    async (draftVersion: number, ctx) => {
      const result = await complaints.submit(complaintId, { draftVersion }, ctx);
      audit.record({
        type: 'complaint.submitted',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: [{ field: 'status', before: 'DRAFT_READY', after: result.status }],
        metadata: { draftVersion },
        screen: 'DraftReview',
      });
      void audit.flush();
      return result;
    },
    { onSuccess: cache },
  );
}
