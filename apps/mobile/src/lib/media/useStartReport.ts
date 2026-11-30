import { useCallback, useEffect, useRef, useState } from 'react';

import { startReport, type CapturedReport, type ReportPhase } from '@domain';

import { useMountedRef } from '../hooks';
import { queryKeys, useQueryClient, useWriteMutation } from '../queries';
import { useServices } from '../services';

import { useLocalMedia } from './localMedia';

export interface ReportProgress {
  phase: ReportPhase;
  /** 0–1 within the phase. */
  fraction: number;
}

/**
 * Capture → draft for the video and voice flows: uploads every file (pre-signed
 * multipart) and starts drafting. Progress is local state; the upload is aborted if
 * the screen unmounts.
 */
export function useStartReport(screen: string) {
  const services = useServices();
  const client = useQueryClient();
  const remember = useLocalMedia(s => s.remember);
  const mounted = useMountedRef();
  const abort = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<ReportProgress | null>(null);

  useEffect(
    () => () => {
      abort.current?.abort();
    },
    [],
  );

  const mutation = useWriteMutation(
    async (report: CapturedReport) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      remember(report.media);
      const complaint = await startReport(
        {
          uploader: services.media,
          files: services.mediaFiles,
          ids: services.ids,
          complaints: services.complaints,
          audit: services.audit,
        },
        report,
        {
          signal: controller.signal,
          screen,
          onProgress: (phase, fraction) => {
            if (mounted.current) setProgress({ phase, fraction });
          },
        },
      );
      client.setQueryData(queryKeys.complaints.detail(complaint.id), complaint);
      void client.invalidateQueries({ queryKey: [...queryKeys.complaints.all, 'list'] });
      return complaint;
    },
    // Retrying re-uploads only what's needed; the user retries explicitly.
    { retry: false },
  );

  const { reset: resetMutation } = mutation;
  const reset = useCallback(() => {
    abort.current?.abort();
    setProgress(null);
    resetMutation();
  }, [resetMutation]);

  return { ...mutation, progress, reset };
}
