import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithTheme } from '../test-utils';

import { Banner } from './Banner';
import { ListRow } from './ListRow';
import { Logo } from './Logo';
import { OtpInput, sanitizeCode } from './OtpInput';
import { PermissionPrompt } from './PermissionPrompt';
import { ProgressPanel } from './ProgressPanel';
import { ReportCard } from './ReportCard';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { Section } from './Section';
import { StepProgress } from './StepProgress';
import { ThumbnailStrip } from './ThumbnailStrip';
import { Waveform } from './Waveform';

describe('app primitives', () => {
  it('Section shows a header and a working action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <Section title="Active reports" actionLabel="See all" onAction={onAction}>
        {null}
      </Section>,
    );
    expect(screen.getByRole('header', { name: 'Active reports' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'See all' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('ScreenHeader back button is labelled', async () => {
    const onBack = jest.fn();
    await renderWithTheme(
      <ScreenHeader
        title="Edit draft"
        onBack={onBack}
        backLabel="Close"
        backIcon="close"
      />,
    );
    await fireEvent.press(screen.getByLabelText('Close'));
    expect(onBack).toHaveBeenCalled();
  });

  it('StepProgress announces the step', async () => {
    await renderWithTheme(
      <StepProgress current={2} total={5} accessibilityLabel="Step 2 of 5" />,
    );
    expect(screen.getByLabelText('Step 2 of 5')).toHaveAccessibilityValue({
      now: 2,
      min: 1,
      max: 5,
    });
  });

  it('Banner renders title, message and action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <Banner
        tone="warning"
        title="Offline"
        message="Try later"
        actionLabel="Retry"
        onAction={onAction}
      />,
    );
    expect(screen.getByText('Try later')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('ListRow toggles as a switch and presses as a button', async () => {
    const onSwitch = jest.fn();
    const onPress = jest.fn();
    await renderWithTheme(
      <>
        <ListRow
          title="Updates"
          subtitle="By SMS"
          switchValue={false}
          onSwitchChange={onSwitch}
        />
        <ListRow title="Consent" onPress={onPress} />
        <ListRow title="Disabled" onPress={onPress} disabled />
      </>,
    );
    await fireEvent.press(screen.getByRole('switch', { name: 'Updates, By SMS' }));
    expect(onSwitch).toHaveBeenCalledWith(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Consent' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Disabled' })).toBeDisabled();
  });

  it('OtpInput keeps digits only and completes', async () => {
    expect(sanitizeCode('12 3a45678', 6)).toBe('123456');
    const onChange = jest.fn();
    const onComplete = jest.fn();
    await renderWithTheme(
      <OtpInput
        testID="otp"
        value=""
        onChange={onChange}
        onComplete={onComplete}
        accessibilityLabel="Code"
        autoFocus={false}
      />,
    );
    await fireEvent.changeText(screen.getByTestId('otp'), '123-456');
    expect(onChange).toHaveBeenCalledWith('123456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('ReportCard is one labelled tap target', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <ReportCard
        title="Pothole"
        meta="SB-1 · Ward 14"
        statusLabel="Filed"
        statusTone="progress"
        icon="road"
        tone="lavender"
        progress={0.4}
        progressLabel="Progress"
        onPress={onPress}
      />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Pothole, Filed, SB-1 · Ward 14' }),
    );
    expect(onPress).toHaveBeenCalled();
  });

  it('PermissionPrompt switches to Settings when blocked', async () => {
    const onAllow = jest.fn();
    const onSettings = jest.fn();
    const props = {
      icon: 'mic' as const,
      title: 'Allow the microphone',
      message: 'Why',
      blockedTitle: 'Turned off',
      blockedMessage: 'Use Settings',
      allowLabel: 'Allow',
      settingsLabel: 'Open Settings',
      onAllow,
      onOpenSettings: onSettings,
    };
    await renderWithTheme(<PermissionPrompt {...props} blocked={false} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Allow' }));
    expect(onAllow).toHaveBeenCalled();
    await renderWithTheme(<PermissionPrompt {...props} blocked />);
    expect(screen.getByText('Turned off')).toBeOnTheScreen();
  });

  it('ThumbnailStrip removes photos and Waveform/ProgressPanel render', async () => {
    const onRemove = jest.fn();
    await renderWithTheme(
      <>
        <ThumbnailStrip
          items={[{ id: 'a', uri: 'file:///a.jpg' }]}
          onRemove={onRemove}
          removeLabel={i => `Remove photo ${i + 1}`}
          imageLabel={i => `Photo ${i + 1}`}
        />
        <Waveform levels={[0.2, 0.8]} testID="wave" />
        <ProgressPanel title="Sending" status="Uploading, 40%" value={0.4} />
      </>,
    );
    await fireEvent.press(screen.getByLabelText('Remove photo 1'));
    expect(onRemove).toHaveBeenCalledWith('a');
    expect(screen.getByTestId('wave', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('Uploading, 40%')).toBeOnTheScreen();
  });

  it('Logo is labelled only when asked', async () => {
    await renderWithTheme(<Logo accessibilityLabel="Saksham" />);
    expect(screen.getByLabelText('Saksham')).toBeOnTheScreen();
  });

  it('Screen renders a fixed header and footer', async () => {
    await renderWithTheme(
      <Screen
        scroll
        header={<ScreenHeader title="Title" />}
        footer={<Banner title="Footer" />}
        withNavBar
      >
        {null}
      </Screen>,
    );
    expect(screen.getByText('Title')).toBeOnTheScreen();
    expect(screen.getByText('Footer')).toBeOnTheScreen();
  });
});
