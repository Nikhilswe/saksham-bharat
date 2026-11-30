import { uploadMedia, type LocalMedia } from '@domain';
import { queryKeys, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

import type { Complaint } from '@saksham/contracts';

/** Puts the server's latest complaint in the cache and refreshes the lists. */
function useApplyComplaint() {
  const client = useQueryClient();
  return (complaint: Complaint) => {
    client.setQueryData(queryKeys.complaints.detail(complaint.id), complaint);
    void client.invalidateQueries({ queryKey: [...queryKeys.complaints.all, 'list'] });
  };
}

export function useEscalate(complaintId: string) {
  const { complaints, audit } = useServices();
  const apply = useApplyComplaint();
  return useWriteMutation(
    async (reason: string | undefined, ctx) => {
      const before = await complaints.get(complaintId);
      const result = await complaints.escalate(complaintId, { reason }, ctx);
      audit.record({
        type: 'complaint.escalated',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: [{ field: 'status', before: before.status, after: result.status }],
        screen: 'Complaint',
      });
      return result;
    },
    { onSuccess: apply },
  );
}

export function useReopen(complaintId: string) {
  const { complaints, audit } = useServices();
  const apply = useApplyComplaint();
  return useWriteMutation(
    async (_: undefined, ctx) => {
      const result = await complaints.confirmResolution(
        complaintId,
        { resolved: false },
        ctx,
      );
      audit.record({
        type: 'complaint.reopened',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: [
          {
            field: 'status',
            before: 'RESOLVED_PENDING_CONFIRMATION',
            after: result.status,
          },
        ],
        screen: 'Complaint',
      });
      return result;
    },
    { onSuccess: apply },
  );
}

/** "Ask update": a typed question or a voice note (uploaded first, same correlation ID). */
export function useAskUpdate(complaintId: string) {
  const services = useServices();
  const apply = useApplyComplaint();
  return useWriteMutation(
    async (vars: { text?: string; audio?: LocalMedia }, ctx) => {
      const audioMediaId = vars.audio
        ? await uploadMedia(
            { uploader: services.media, files: services.mediaFiles, ids: services.ids },
            vars.audio,
            ctx.correlationId,
          )
        : undefined;
      const text = vars.text?.trim();
      const result = await services.complaints.askUpdate(
        complaintId,
        { text: text && text.length > 0 ? text : undefined, audioMediaId },
        ctx,
      );
      services.audit.record({
        type: 'complaint.update_requested',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        metadata: { voice: !!audioMediaId, text: !!vars.text?.trim() },
        screen: 'AskUpdate',
      });
      return result;
    },
    { onSuccess: apply },
  );
}
