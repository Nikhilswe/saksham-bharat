import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { Alert } from 'react-native';

import { createMockServices } from '@data/mock';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { PlansScreen } from '@features/billing';
import { createI18n } from '@lib/i18n';
import { createLogger } from '@lib/logger';
import { ServicesProvider } from '@lib/services';
import { ThemeProvider } from '@ui';

import type * as ReactNative from 'react-native';
import type { AlertButton } from 'react-native';

async function renderPlans() {
  const services = createMockServices({
    profile: 'test',
    store: memoryStore(),
    clock: fixedClock(),
    ids: sequentialIds(),
    logger: createLogger({ level: 'error', sinks: [] }),
    auditContext: { platform: 'ios', appVersion: '0.0.0' },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const record = jest.spyOn(services.audit, 'record');
  const view = await render(
    <ServicesProvider services={services}>
      <QueryClientProvider client={client}>
        <I18nextProvider i18n={createI18n('en')}>
          <ThemeProvider preference="light">
            <PlansScreen onBack={jest.fn()} />
          </ThemeProvider>
        </I18nextProvider>
      </QueryClientProvider>
    </ServicesProvider>,
  );
  return { services, client, record, view };
}

/** Presses the confirming button of the next native Alert. */
function confirmNextAlert() {
  jest
    .spyOn(Alert, 'alert')
    .mockImplementationOnce((_title, _message, buttons?: AlertButton[]) => {
      buttons?.find(b => b.style !== 'cancel')?.onPress?.();
    });
}

describe('PlansScreen', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows usage, the current plan and the offers', async () => {
    const { client } = await renderPlans();
    expect(await screen.findByText('4 of 5 reports used')).toBeOnTheScreen();
    expect(screen.getByText('1 report left')).toBeOnTheScreen();
    expect(screen.getByText('Current plan: Free')).toBeOnTheScreen();
    expect(screen.getByText('Free, no expiry')).toBeOnTheScreen();
    expect(screen.getByText('₹49 for 30 days')).toBeOnTheScreen();
    expect(screen.queryByTestId('plan-free-buy')).toBeNull();
    await screen.unmount();
    client.clear();
  });

  it('confirms, buys, shows the new expiry and audits the purchase', async () => {
    const { client, record } = await renderPlans();
    confirmNextAlert();
    await fireEvent.press(await screen.findByTestId('plan-plus-buy'));
    expect(await screen.findByTestId('plans-success')).toBeOnTheScreen();
    expect(screen.getByText("Done. You're on Plus until 28 Dec 2026.")).toBeOnTheScreen();
    expect(await screen.findByText('Current plan: Plus')).toBeOnTheScreen();
    const types = record.mock.calls.map(([e]) => e.type);
    expect(types).toEqual(['billing.checkout_started', 'billing.plan_purchased']);
    const purchased = record.mock.calls[1]?.[0];
    expect(purchased?.changes).toEqual([
      { field: 'plan', before: 'free', after: 'plus' },
    ]);
    expect(purchased?.correlationId).toBe(record.mock.calls[0]?.[0].correlationId);
    await screen.unmount();
    client.clear();
  });

  it('opens the payment page when the provider returns pending', async () => {
    const { client, services } = await renderPlans();
    services.billing.mode = 'pending';
    const { Linking } = jest.requireActual<typeof ReactNative>('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    confirmNextAlert();
    await fireEvent.press(await screen.findByTestId('plan-society-buy'));
    expect(await screen.findByTestId('plans-pending')).toBeOnTheScreen();
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/pay\.mock\.invalid\//),
    );
    await fireEvent.press(screen.getByRole('button', { name: "I've paid, check again" }));
    expect(await screen.findByTestId('plans-success')).toBeOnTheScreen();
    await screen.unmount();
    client.clear();
  });
});
