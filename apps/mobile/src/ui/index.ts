// Public API of the design system. Features import from '@ui', never deep paths.
export { ThemeProvider, useTheme } from './theme/ThemeProvider';
export type { ThemeProviderProps } from './theme/ThemeProvider';
export { createTheme, resolveScheme } from './theme/theme';
export type { ColorScheme, Theme, ThemePreference } from './theme/theme';
export type { ColorTokens, StatusTone, TileTone } from './theme/tokens/colors';
export type { ElevationName } from './theme/tokens/elevation';
export type { Script, TypeVariant } from './theme/tokens/typography';
export { contrastRatio } from './theme/contrast';

export { PressableSurface } from './motion/PressableSurface';
export type { PressableSurfaceProps } from './motion/PressableSurface';
export { useReducedMotion } from './motion/useReducedMotion';

export { Button } from './components/Button';
export type { ButtonProps, ButtonSize, ButtonVariant } from './components/Button';
export { Chip } from './components/Chip';
export type { ChipProps, ChipTone } from './components/Chip';
export { GlassCard } from './components/GlassCard';
export type { GlassCardProps } from './components/GlassCard';
export { Icon, iconNames } from './components/Icon';
export type { IconName, IconProps } from './components/Icon';
export { IconButton } from './components/IconButton';
export type { IconButtonProps } from './components/IconButton';
export { NavBar } from './components/NavBar';
export type { NavBarProps, NavItem } from './components/NavBar';
export { OptionGroup } from './components/OptionGroup';
export type { Option, OptionGroupProps } from './components/OptionGroup';
export { ProgressBar } from './components/ProgressBar';
export type { ProgressBarProps } from './components/ProgressBar';
export { Screen } from './components/Screen';
export type { ScreenProps } from './components/Screen';
export { Skeleton } from './components/Skeleton';
export type { SkeletonProps } from './components/Skeleton';
export { EmptyState, ErrorState } from './components/StateViews';
export type { EmptyStateProps, ErrorStateProps } from './components/StateViews';
export { Text } from './components/Text';
export type { TextProps, TextTone } from './components/Text';
export { TextField } from './components/TextField';
export type { TextFieldProps } from './components/TextField';
export { Tile } from './components/Tile';
export type { TileProps } from './components/Tile';
export { TiltCard } from './components/TiltCard';
export type { TiltCardProps } from './components/TiltCard';
export { Banner } from './components/Banner';
export type { BannerProps, BannerTone } from './components/Banner';
export { ListRow, RowDivider } from './components/ListRow';
export type { ListRowProps } from './components/ListRow';
export { LoadingState } from './components/LoadingState';
export { Logo } from './components/Logo';
export type { LogoProps } from './components/Logo';
export type { LoadingStateProps } from './components/LoadingState';
export { OtpInput, sanitizeCode } from './components/OtpInput';
export type { OtpInputProps } from './components/OtpInput';
export { PermissionPrompt } from './components/PermissionPrompt';
export type { PermissionPromptProps } from './components/PermissionPrompt';
export { ProgressPanel } from './components/ProgressPanel';
export type { ProgressPanelProps } from './components/ProgressPanel';
export { ReportCard, ReportCardSkeleton } from './components/ReportCard';
export type { ReportCardProps } from './components/ReportCard';
export { ScreenHeader } from './components/ScreenHeader';
export type { ScreenHeaderProps } from './components/ScreenHeader';
export { Section } from './components/Section';
export type { SectionProps } from './components/Section';
export { StepProgress } from './components/StepProgress';
export type { StepProgressProps } from './components/StepProgress';
export { ThumbnailStrip } from './components/ThumbnailStrip';
export type { Thumbnail, ThumbnailStripProps } from './components/ThumbnailStrip';
export { ToneBadge } from './components/ToneBadge';
export type { ToneBadgeProps } from './components/ToneBadge';
export { Waveform } from './components/Waveform';
export type { WaveformProps } from './components/Waveform';
export { Timeline } from './components/Timeline';
export type {
  TimelineProps,
  TimelineStep,
  TimelineStepState,
} from './components/Timeline';
