import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useServices } from './services';

/**
 * The current time, re-rendered every `intervalMs` while `active` (countdowns, SLA
 * chips). The interval is cleared on unmount and whenever it's switched off.
 */
export function useNow(intervalMs = 1000, active = true): Date {
  const { clock } = useServices();
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setNow(clock.now());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [active, clock, intervalMs]);
  return now;
}

/** True while the app is in the foreground (camera and mic stop in the background). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setActive(state === 'active');
    });
    return () => {
      sub.remove();
    };
  }, []);
  return active;
}

/** False once the component has unmounted; guards async callbacks. */
export function useMountedRef() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
