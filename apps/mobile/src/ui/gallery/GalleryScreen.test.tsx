import { fireEvent, render, screen } from '@testing-library/react-native';

import { GalleryScreen } from './GalleryScreen';

describe('GalleryScreen', () => {
  beforeEach(() => {
    // Jest has no motion sensor for the hero tilt; Reanimated warns, which is expected.
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('renders every primitive in both themes, then a single theme on request', async () => {
    await render(<GalleryScreen />);
    expect(screen.getByRole('header', { name: 'Light theme' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Dark theme' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Record a video' })).toHaveLength(2);

    await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.queryByRole('header', { name: 'Light theme' })).toBeNull();
    expect(screen.getByRole('header', { name: 'Dark theme' })).toBeOnTheScreen();
  });
});
