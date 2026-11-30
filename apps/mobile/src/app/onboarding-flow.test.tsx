import { fireEvent, render, screen } from '@testing-library/react-native';

import { createMockServices } from '@data/mock';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { createI18n } from '@lib/i18n';
import { createLogger } from '@lib/logger';
import { useSettings } from '@lib/settings';

import App from './App';
import { createQueryClient } from './query';

jest.setTimeout(20_000);

/**
 * The gate end to end: language → phone → OTP → consent → permissions → Home, with
 * the deterministic `e2e` mocks (fixed OTP, short latency) and no native modules.
 */
describe('onboarding flow', () => {
  it('signs in, records consent and lands on Home', async () => {
    useSettings.getState().reset();
    const services = createMockServices({
      profile: 'e2e',
      store: memoryStore(),
      clock: fixedClock(),
      ids: sequentialIds(),
      logger: createLogger({ level: 'error', sinks: [] }),
      auditContext: { platform: 'ios', appVersion: '0.0.0' },
    });
    // The queue flushes to the sink as it goes, so watch what gets recorded.
    const record = jest.spyOn(services.audit, 'record');
    const client = createQueryClient();
    await render(
      <App
        services={services}
        queryClient={client}
        persister={null}
        i18n={createI18n('en')}
      />,
    );

    await fireEvent.press(await screen.findByTestId('language-continue'));

    await fireEvent.changeText(await screen.findByTestId('phone-input'), '98765 43210');
    await fireEvent.press(screen.getByTestId('phone-send'));

    expect(await screen.findByTestId('otp-dev-code')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');

    expect(
      await screen.findByTestId('onboarding-consent', {}, { timeout: 5000 }),
    ).toBeOnTheScreen();
    expect(await screen.findByTestId('consent-agree')).toBeDisabled();
    for (const purpose of ['media_processing', 'location', 'portal_sharing']) {
      await fireEvent.press(screen.getByTestId(`consent-${purpose}`));
    }
    await fireEvent.press(screen.getByTestId('consent-agree'));

    await fireEvent.press(
      await screen.findByTestId('permissions-finish', {}, { timeout: 5000 }),
    );
    expect(
      await screen.findByTestId('home-screen', {}, { timeout: 5000 }),
    ).toBeOnTheScreen();

    const types = record.mock.calls.map(([event]) => event.type);
    expect(types).toContain('auth.signed_in');
    expect(types.filter(t => t === 'consent.granted')).toHaveLength(3);

    await screen.unmount();
    client.clear();
  });
});
