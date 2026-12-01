/**
 * react-native-permissions on the web, backed by the browser's Permissions API and by actually
 * asking for the device (getUserMedia / geolocation), which is what shows the browser's prompt.
 */
export type Permission = string;
export type PermissionStatus =
  'unavailable' | 'denied' | 'limited' | 'granted' | 'blocked';

export const RESULTS = {
  UNAVAILABLE: 'unavailable',
  DENIED: 'denied',
  LIMITED: 'limited',
  GRANTED: 'granted',
  BLOCKED: 'blocked',
} as const;

const kinds = [
  'CAMERA',
  'MICROPHONE',
  'RECORD_AUDIO',
  'LOCATION_WHEN_IN_USE',
  'ACCESS_FINE_LOCATION',
  'PHOTO_LIBRARY',
  'READ_MEDIA_IMAGES',
];
const table = Object.fromEntries(kinds.map(k => [k, k]));
export const PERMISSIONS = { IOS: table, ANDROID: table };

type BrowserPermission = 'camera' | 'microphone' | 'geolocation' | 'photos';

function browserName(p: Permission): BrowserPermission {
  if (p === 'CAMERA') return 'camera';
  if (p === 'MICROPHONE' || p === 'RECORD_AUDIO') return 'microphone';
  if (p.includes('LOCATION')) return 'geolocation';
  return 'photos';
}

function fromState(state: PermissionState): PermissionStatus {
  if (state === 'granted') return 'granted';
  return state === 'denied' ? 'blocked' : 'denied';
}

function notificationStatus(): PermissionStatus {
  if (typeof Notification === 'undefined') return 'unavailable';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.permission === 'denied' ? 'blocked' : 'denied';
}

export async function check(p: Permission): Promise<PermissionStatus> {
  const name = browserName(p);
  if (name === 'photos') return 'granted'; // picking a file needs no permission
  try {
    const status = await navigator.permissions.query({ name });
    return fromState(status.state);
  } catch {
    return 'denied'; // Safari doesn't expose every permission: ask when needed
  }
}

function askForLocation(): Promise<void> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      () => {
        resolve();
      },
      reject,
      { timeout: 15_000 },
    );
  });
}

export async function request(p: Permission): Promise<PermissionStatus> {
  const name = browserName(p);
  if (name === 'photos') return 'granted';
  try {
    if (name === 'geolocation') {
      await askForLocation();
    } else {
      const stream = await navigator.mediaDevices.getUserMedia(
        name === 'camera' ? { video: true } : { audio: true },
      );
      stream.getTracks().forEach(t => {
        t.stop();
      });
    }
    return 'granted';
  } catch {
    return 'blocked';
  }
}

export function checkNotifications(): Promise<{ status: PermissionStatus }> {
  return Promise.resolve({ status: notificationStatus() });
}

export async function requestNotifications(): Promise<{ status: PermissionStatus }> {
  if (typeof Notification === 'undefined') return { status: 'unavailable' };
  const result = await Notification.requestPermission();
  return { status: result === 'granted' ? 'granted' : 'blocked' };
}

/** Browsers have no settings deep link; site permissions are next to the address bar. */
export function openSettings(): Promise<void> {
  return Promise.resolve();
}
