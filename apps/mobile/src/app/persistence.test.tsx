import { render, screen } from '@testing-library/react-native';

import { createMockServices } from '@data/mock';
import { CURRENT_NOTICES, newWriteContext, type KeyValueStore } from '@domain';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { createI18n } from '@lib/i18n';
import { createLogger } from '@lib/logger';
import { useSettings } from '@lib/settings';

import App from './App';
import {
  createQueryClient,
  createQueryPersister,
  QUERY_CACHE_KEY,
  shouldPersistQuery,
} from './query';

jest.setTimeout(20_000);

const make = (store: KeyValueStore) =>
  createMockServices({
    profile: 'test',
    store,
    clock: fixedClock(),
    ids: sequentialIds(),
    logger: createLogger({ level: 'error', sinks: [] }),
    auditContext: { platform: 'ios', appVersion: '0.0.0' },
  });

/** Signs in and consents through the ports, as a finished onboarding would. */
async function onboard(services: ReturnType<typeof make>) {
  const otp = await services.auth.requestOtp('9876543210', newWriteContext(services.ids));
  await services.auth.verifyOtp(
    {
      phone: '9876543210',
      session: otp.session,
      code: services.auth.devCode?.(otp.session) ?? '',
    },
    newWriteContext(services.ids),
  );
  await services.consent.record(
    {
      decisions: CURRENT_NOTICES.map(n => ({
        purpose: n.purpose,
        noticeVersion: n.version,
        granted: n.required,
      })),
    },
    newWriteContext(services.ids),
  );
  useSettings.getState().setPermissionsPrimed(true);
}

const wait = (ms: number) =>
  new Promise<void>(resolve => {
    setTimeout(resolve, ms);
  });

describe('persistence across restarts', () => {
  beforeEach(() => {
    useSettings.getState().reset();
  });

  it('keeps a signed-in citizen signed in after the app is closed', async () => {
    const store = memoryStore();
    await onboard(make(store));

    // "Restart": new services and a new cache over the same device storage.
    const client = createQueryClient();
    await render(
      <App
        services={make(store)}
        queryClient={client}
        persister={null}
        i18n={createI18n('en')}
      />,
    );
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('onboarding-language')).toBeNull();
    await screen.unmount();
    client.clear();
  });

  it('opens offline from the cached reports instead of an error', async () => {
    const store = memoryStore();
    const first = make(store);
    await onboard(first);

    const client1 = createQueryClient();
    await render(
      <App
        services={first}
        queryClient={client1}
        persister={createQueryPersister(store)}
        i18n={createI18n('en')}
      />,
    );
    expect(
      await screen.findByText('Garbage bin overflowing at the market'),
    ).toBeOnTheScreen();
    await wait(1200); // let the throttled persister write
    await screen.unmount();
    client1.clear();
    expect(store.getString(QUERY_CACHE_KEY)).toBeDefined();

    // Cold start with no network: the gate and Home come from the cache.
    const second = make(store);
    second.mock.setOffline(true);
    const client2 = createQueryClient();
    await render(
      <App
        services={second}
        queryClient={client2}
        persister={createQueryPersister(store)}
        i18n={createI18n('en')}
      />,
    );
    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(
      await screen.findByText('Garbage bin overflowing at the market'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('home-offline')).toBeOnTheScreen();
    await screen.unmount();
    client2.clear();
  });

  it('never writes the session or failed queries to the cache', () => {
    expect(
      shouldPersistQuery({ queryKey: ['session'], state: { status: 'success' } }),
    ).toBe(false);
    expect(
      shouldPersistQuery({
        queryKey: ['complaints', 'list'],
        state: { status: 'error' },
      }),
    ).toBe(false);
    expect(
      shouldPersistQuery({
        queryKey: ['complaints', 'list'],
        state: { status: 'success' },
      }),
    ).toBe(true);
  });
});
