import { uploadMedia, type LocalMedia } from '@domain';
import { queryKeys, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

/** "Yes, it's fixed": uploads the confirmation clip, then closes the complaint. */
export function useConfirmResolution(complaintId: string | undefined) {
  const services = useServices();
  const client = useQueryClient();
  return useWriteMutation(
    async (video: LocalMedia, ctx) => {
      if (!complaintId) throw new Error('No complaint to confirm');
      const videoMediaId = await uploadMedia(
        { uploader: services.media, files: services.mediaFiles, ids: services.ids },
        video,
        ctx.correlationId,
      );
      const result = await services.complaints.confirmResolution(
        complaintId,
        { resolved: true, videoMediaId },
        ctx,
      );
      services.audit.record({
        type: 'complaint.resolution_confirmed',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: [
          {
            field: 'status',
            before: 'RESOLVED_PENDING_CONFIRMATION',
            after: result.status,
          },
        ],
        screen: 'CaptureVideo',
      });
      client.setQueryData(queryKeys.complaints.detail(complaintId), result);
      void client.invalidateQueries({ queryKey: [...queryKeys.complaints.all, 'list'] });
      return result;
    },
    { retry: false },
  );
}
