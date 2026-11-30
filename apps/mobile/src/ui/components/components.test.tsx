import { fireEvent, screen } from '@testing-library/react-native';
import { trigger } from 'react-native-haptic-feedback';
import { useAnimatedSensor } from 'react-native-reanimated';

import { useReducedMotion } from '../motion/useReducedMotion';
import { renderWithTheme } from '../test-utils';

import { Button } from './Button';
import { Chip } from './Chip';
import { IconButton } from './IconButton';
import { NavBar } from './NavBar';
import { OptionGroup } from './OptionGroup';
import { clampProgress, ProgressBar } from './ProgressBar';
import { Skeleton } from './Skeleton';
import { EmptyState, ErrorState } from './StateViews';
import { Text } from './Text';
import { TextField } from './TextField';
import { Tile } from './Tile';
import { TiltCard } from './TiltCard';
import { Timeline } from './Timeline';

import type * as ReanimatedModule from 'react-native-reanimated';

jest.mock('../motion/useReducedMotion', () => ({
  useReducedMotion: jest.fn(() => false),
}));
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual<typeof ReanimatedModule>('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    useAnimatedSensor: jest.fn(actual.useAnimatedSensor),
  };
});

const reduceMotion = (on: boolean) => jest.mocked(useReducedMotion).mockReturnValue(on);

afterEach(() => {
  jest.restoreAllMocks();
  reduceMotion(false);
  jest.mocked(trigger).mockClear();
  jest.mocked(useAnimatedSensor).mockClear();
});

describe('Button', () => {
  it('is an accessible button that calls onPress and fires a haptic when primary', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Button label="Record a video" icon="video" onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Record a video' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith('impactLight', expect.anything());
  });

  it('does not fire haptics for secondary buttons', async () => {
    await renderWithTheme(
      <Button label="Speak" variant="secondary" onPress={jest.fn()} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Speak' }));
    expect(trigger).not.toHaveBeenCalled();
  });

  it('suppresses haptics under Reduce Motion', async () => {
    reduceMotion(true);
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Submit" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));
    expect(onPress).toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
  });

  it('is disabled and announces it', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Submit" disabled onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Submit' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows busy state while loading and ignores presses', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Submit" loading onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Submit' });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('IconButton', () => {
  it('requires a label and meets the 44pt touch target', async () => {
    await renderWithTheme(
      <IconButton icon="back" accessibilityLabel="Back" size={32} onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Back' })).toHaveStyle({
      width: 44,
      height: 44,
    });
  });
});

describe('Chip', () => {
  it('renders a static label', async () => {
    await renderWithTheme(<Chip label="Ward 12" />);
    expect(screen.getByLabelText('Ward 12')).toBeOnTheScreen();
  });

  it('acts as a selectable toggle when pressable', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Chip label="High" tone="danger" selected onPress={onPress} />);
    const chip = screen.getByRole('button', { name: 'High' });
    expect(chip).toBeSelected();
    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('Tile', () => {
  it('combines title and subtitle into one label', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <Tile tone="sage" icon="tree" title="Parks" subtitle="3 open" onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Parks, 3 open' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('is readable as one element when not pressable', async () => {
    await renderWithTheme(<Tile tone="sky" icon="water" title="Water" />);
    expect(screen.getByLabelText('Water')).toBeOnTheScreen();
  });
});

describe('ProgressBar', () => {
  it.each([
    [-1, 0],
    [0.62, 0.62],
    [3, 1],
    [Number.NaN, 0],
  ])('clamps %p to %p', (input, expected) => {
    expect(clampProgress(input)).toBe(expected);
  });

  it('exposes progress to screen readers as a percentage', async () => {
    await renderWithTheme(
      <ProgressBar value={0.62} accessibilityLabel="Complaint progress" />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Complaint progress' });
    expect(bar).toHaveAccessibilityValue({ min: 0, max: 100, now: 62 });
  });
});

describe('Timeline', () => {
  it('reads each step with its localised state', async () => {
    await renderWithTheme(
      <Timeline
        testID="tl"
        stateLabels={{ done: 'completed', current: 'in progress', upcoming: 'pending' }}
        steps={[
          { id: 'received', title: 'Received', state: 'done' },
          { id: 'assigned', title: 'Assigned', subtitle: '2h ago', state: 'current' },
          { id: 'resolved', title: 'Resolved', state: 'upcoming' },
        ]}
      />,
    );
    expect(screen.getByLabelText('Received, completed')).toBeOnTheScreen();
    expect(screen.getByLabelText('Assigned, 2h ago, in progress')).toBeOnTheScreen();
    expect(screen.getByLabelText('Resolved, pending')).toBeOnTheScreen();
  });
});

describe('NavBar', () => {
  const items = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'reports', label: 'Reports', icon: 'reports' },
  ] as const;

  it('marks the active tab and reports selection', async () => {
    const onSelect = jest.fn();
    await renderWithTheme(
      <NavBar items={[...items]} activeKey="home" onSelect={onSelect} />,
    );
    expect(screen.getByRole('tab', { name: 'Home' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Reports' })).not.toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Reports' }));
    expect(onSelect).toHaveBeenCalledWith('reports');
  });
});

describe('TextField', () => {
  it('is labelled and shows helper text', async () => {
    await renderWithTheme(
      <TextField
        label="Title"
        helper="Keep it short"
        value=""
        onChangeText={jest.fn()}
      />,
    );
    expect(screen.getByLabelText('Title')).toBeOnTheScreen();
    expect(screen.getByText('Keep it short')).toBeOnTheScreen();
  });

  it('shows the error instead of the helper and exposes it as a hint', async () => {
    await renderWithTheme(
      <TextField
        label="Title"
        helper="Keep it short"
        error="Title is required"
        value=""
        onChangeText={jest.fn()}
      />,
    );
    expect(screen.getByText('Title is required')).toBeOnTheScreen();
    expect(screen.queryByText('Keep it short')).toBeNull();
    expect(screen.getByLabelText('Title').props.accessibilityHint).toBe(
      'Title is required',
    );
  });

  it('forwards text changes and focus events', async () => {
    const onChangeText = jest.fn();
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    await renderWithTheme(
      <TextField
        label="Title"
        value=""
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
      />,
    );
    const input = screen.getByLabelText('Title');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, 'Streetlight');
    await fireEvent(input, 'blur');
    expect(onFocus).toHaveBeenCalled();
    expect(onChangeText).toHaveBeenCalledWith('Streetlight');
    expect(onBlur).toHaveBeenCalled();
  });

  it('is not editable when disabled', async () => {
    await renderWithTheme(<TextField label="Title" disabled value="x" />);
    expect(screen.getByLabelText('Title')).toBeDisabled();
  });
});

describe('OptionGroup', () => {
  it('is a radio group with the current value checked', async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      <OptionGroup
        testID="priority"
        label="Priority"
        value="high"
        onChange={onChange}
        options={[
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' },
        ]}
      />,
    );
    // The group is not itself an accessibility element (that would collapse its radios on iOS),
    // so assert the role it exposes rather than query by role.
    expect(screen.getByTestId('priority')).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.getByTestId('priority')).toHaveProp('accessibilityLabel', 'Priority');
    expect(screen.getByRole('radio', { name: 'High' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith('low');
  });

  it('supports a list layout', async () => {
    await renderWithTheme(
      <OptionGroup
        layout="list"
        label="Department"
        value={null}
        onChange={jest.fn()}
        options={[{ value: 'jal', label: 'Jal Board', icon: 'water' }]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Jal Board' })).not.toBeChecked();
  });
});

describe('State views', () => {
  it('EmptyState shows its message and optional action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <EmptyState
        title="No reports yet"
        message="Your reports will appear here."
        actionLabel="Report an issue"
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('header', { name: 'No reports yet' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Report an issue' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('ErrorState offers a retry', async () => {
    const onRetry = jest.fn();
    await renderWithTheme(
      <ErrorState title="Couldn't load" retryLabel="Try again" onRetry={onRetry} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('Skeleton', () => {
  it('is hidden from screen readers', async () => {
    await renderWithTheme(<Skeleton testID="sk" height={20} />);
    expect(screen.queryByTestId('sk')).toBeNull();
    expect(screen.getByTestId('sk', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('TiltCard', () => {
  it('renders its content with motion on', async () => {
    // Jest has no motion sensor; Reanimated warns about that, which is expected here.
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await renderWithTheme(
      <TiltCard>
        <Text>Show us the problem.</Text>
      </TiltCard>,
    );
    expect(screen.getByText('Show us the problem.')).toBeOnTheScreen();
    expect(useAnimatedSensor).toHaveBeenCalled();
  });

  it('renders a plain card under Reduce Motion', async () => {
    reduceMotion(true);
    await renderWithTheme(
      <TiltCard>
        <Text>Show us the problem.</Text>
      </TiltCard>,
    );
    expect(screen.getByText('Show us the problem.')).toBeOnTheScreen();
    expect(useAnimatedSensor).not.toHaveBeenCalled();
  });
});
