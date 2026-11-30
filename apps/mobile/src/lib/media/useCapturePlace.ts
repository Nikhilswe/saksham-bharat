import { useCallback, useEffect, useState } from 'react';

import { useMountedRef } from '../hooks';
import { useServices } from '../services';

import type { Place } from '@saksham/contracts';

export type PlaceState =
  | { status: 'finding' }
  | { status: 'found'; place: Place }
  | { status: 'failed'; error: unknown };

/** Location timeout for a capture (ADR 0006): after this, ask the citizen to retry. */
export const CAPTURE_FIX_TIMEOUT_MS = 10_000;

/** Gets a GPS fix for a capture as soon as the screen opens, with a retry. */
export function useCapturePlace() {
  const { location } = useServices();
  const mounted = useMountedRef();
  const [state, setState] = useState<PlaceState>({ status: 'finding' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    location
      .getCurrentPlace({ timeoutMs: CAPTURE_FIX_TIMEOUT_MS })
      .then(place => {
        if (current && mounted.current) setState({ status: 'found', place });
      })
      .catch((error: unknown) => {
        if (current && mounted.current) setState({ status: 'failed', error });
      });
    return () => {
      current = false;
    };
  }, [attempt, location, mounted]);

  const retry = useCallback(() => {
    setState({ status: 'finding' });
    setAttempt(a => a + 1);
  }, []);

  return { state, retry };
}
