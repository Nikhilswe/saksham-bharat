import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  check,
  checkNotifications,
  openSettings,
  PERMISSIONS,
  request,
  requestNotifications,
  RESULTS,
  type Permission,
  type PermissionStatus as RNPermissionStatus,
} from 'react-native-permissions';

/**
 * Permission helpers over react-native-permissions. The app always explains *why*
 * before the OS prompt (priming), and sends a blocked permission to Settings.
 */
export type PermissionKind =
  'camera' | 'microphone' | 'location' | 'photos' | 'notifications';
export type PermissionState =
  'granted' | 'denied' | 'blocked' | 'unavailable' | 'limited';

const NATIVE: Record<
  Exclude<PermissionKind, 'notifications'>,
  { ios: Permission; android: Permission }
> = {
  camera: { ios: PERMISSIONS.IOS.CAMERA, android: PERMISSIONS.ANDROID.CAMERA },
  microphone: {
    ios: PERMISSIONS.IOS.MICROPHONE,
    android: PERMISSIONS.ANDROID.RECORD_AUDIO,
  },
  location: {
    ios: PERMISSIONS.IOS.LOCATION_WHEN_IN_USE,
    android: PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION,
  },
  // Android 13+ uses the system photo picker, which needs no permission.
  photos: {
    ios: PERMISSIONS.IOS.PHOTO_LIBRARY,
    android: PERMISSIONS.ANDROID.READ_MEDIA_IMAGES,
  },
};

export function toPermissionState(status: RNPermissionStatus): PermissionState {
  switch (status) {
    case RESULTS.GRANTED:
      return 'granted';
    case RESULTS.LIMITED:
      return 'limited';
    case RESULTS.BLOCKED:
      return 'blocked';
    case RESULTS.UNAVAILABLE:
      return 'unavailable';
    default:
      return 'denied';
  }
}

function nativePermission(kind: Exclude<PermissionKind, 'notifications'>): Permission {
  return Platform.OS === 'ios' ? NATIVE[kind].ios : NATIVE[kind].android;
}

export async function checkPermission(kind: PermissionKind): Promise<PermissionState> {
  if (kind === 'notifications')
    return toPermissionState((await checkNotifications()).status);
  return toPermissionState(await check(nativePermission(kind)));
}

export async function requestPermission(kind: PermissionKind): Promise<PermissionState> {
  if (kind === 'notifications') {
    return toPermissionState((await requestNotifications(['alert', 'sound'])).status);
  }
  return toPermissionState(await request(nativePermission(kind)));
}

export function isUsable(state: PermissionState | null): boolean {
  return state === 'granted' || state === 'limited';
}

export function openAppSettings(): Promise<void> {
  return openSettings();
}

/**
 * Current state of one permission. Re-checks when the app returns to the foreground,
 * since the citizen may have changed it in Settings. Never sets state after unmount.
 */
export function usePermission(kind: PermissionKind) {
  const [state, setState] = useState<PermissionState | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const refresh = () => {
      checkPermission(kind)
        .then(s => {
          if (alive.current) setState(s);
        })
        .catch(() => {
          if (alive.current) setState('unavailable');
        });
    };
    refresh();
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') refresh();
    });
    return () => {
      alive.current = false;
      sub.remove();
    };
  }, [kind]);

  const ask = useCallback(async () => {
    const next = await requestPermission(kind);
    if (alive.current) setState(next);
    return next;
  }, [kind]);

  return { state, request: ask, openSettings: openAppSettings };
}
