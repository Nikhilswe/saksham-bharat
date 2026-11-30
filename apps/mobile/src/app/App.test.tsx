import { render, screen } from '@testing-library/react-native';

import { createMockServices } from '@data/mock';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { createI18n } from '@lib/i18n';
import { createLogger } from '@lib/logger';

import App, { isGalleryEnabled } from './App';
import { createQueryClient } from './query';

function services() {
  return createMockServices({
    profile: 'test',
    store: memoryStore(),
    clock: fixedClock(),
    ids: sequentialIds(),
    logger: createLogger({ level: 'error', sinks: [] }),
    auditContext: { platform: 'ios', appVersion: '0.0.0' },
  });
}

describe('App', () => {
  it('starts signed out at the language step of onboarding', async () => {
    const client = createQueryClient();
    await render(
      <App
        services={services()}
        queryClient={client}
        persister={null}
        i18n={createI18n('en')}
      />,
    );
    expect(await screen.findByTestId('onboarding-language')).toBeOnTheScreen();
    expect(screen.getByText('Choose your language')).toBeOnTheScreen();
    await screen.unmount();
    client.clear();
  });

  it.each([
    ['dev', true, true],
    ['dev', false, false],
    ['staging', true, false],
    ['prod', true, false],
    [undefined, true, false],
  ] as const)('gallery for env=%s, __DEV__=%s → %s', (env, dev, expected) => {
    expect(isGalleryEnabled(env, dev)).toBe(expected);
  });
});
