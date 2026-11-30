/**
 * Dev-only component gallery (brief §5, ADR 0005): every primitive in every state, in
 * light and dark side by side. Registered only in the dev flavor. Copy here is fixture
 * text for designers, not product copy, so it is exempt from the i18n lint rule.
 */
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { GlassCard } from '../components/GlassCard';
import { Icon, iconNames } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { ListRow, RowDivider } from '../components/ListRow';
import { LoadingState } from '../components/LoadingState';
import { Logo } from '../components/Logo';
import { NavBar } from '../components/NavBar';
import { OptionGroup } from '../components/OptionGroup';
import { OtpInput } from '../components/OtpInput';
import { PermissionPrompt } from '../components/PermissionPrompt';
import { ProgressBar } from '../components/ProgressBar';
import { ProgressPanel } from '../components/ProgressPanel';
import { ReportCard, ReportCardSkeleton } from '../components/ReportCard';
import { ScreenHeader } from '../components/ScreenHeader';
import { Section as Card } from '../components/Section';
import { Skeleton } from '../components/Skeleton';
import { EmptyState, ErrorState } from '../components/StateViews';
import { StepProgress } from '../components/StepProgress';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { Tile } from '../components/Tile';
import { TiltCard } from '../components/TiltCard';
import { Timeline } from '../components/Timeline';
import { Waveform } from '../components/Waveform';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { typeScale, type TypeVariant } from '../theme/tokens/typography';

import type { ColorScheme } from '../theme/theme';
import type { ElevationName } from '../theme/tokens/elevation';

type View_ = 'both' | ColorScheme;
const noop = () => undefined;

export function GalleryScreen() {
  const [mode, setMode] = useState<View_>('both');
  const insets = useSafeAreaInsets();
  const schemes: ColorScheme[] = mode === 'both' ? ['light', 'dark'] : [mode];

  return (
    <ThemeProvider preference="light">
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <ThemeSwitch mode={mode} onChange={setMode} />
        {schemes.map(scheme => (
          <ThemeProvider key={scheme} preference={scheme}>
            <Panel title={scheme === 'light' ? 'Light theme' : 'Dark theme'} />
          </ThemeProvider>
        ))}
      </ScrollView>
    </ThemeProvider>
  );
}

function ThemeSwitch({ mode, onChange }: { mode: View_; onChange: (m: View_) => void }) {
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.layout.gutter,
        gap: theme.spacing.md,
        backgroundColor: theme.colors.background,
      }}
    >
      <Text variant="display">Component gallery</Text>
      <OptionGroup
        label="Show"
        value={mode}
        onChange={onChange}
        options={[
          { value: 'both', label: 'Both' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Text variant="title2" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Row({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.row, { gap: theme.spacing.sm }]}>{children}</View>;
}

function Panel({ title }: { title: string }) {
  const theme = useTheme();
  const { colors } = theme;
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('high');
  const [dept, setDept] = useState<string | null>('municipal');
  const [tab, setTab] = useState<'home' | 'reports' | 'schemes' | 'profile'>('home');
  const [text, setText] = useState('Streetlight not working for 3 days');
  const [chip, setChip] = useState(true);

  return (
    <View
      style={{
        backgroundColor: colors.background,
        padding: theme.layout.gutter,
        gap: theme.spacing.xxxl,
      }}
    >
      <Text variant="title1" accessibilityRole="header">
        {title}
      </Text>

      <Section title="Typography">
        {(Object.keys(typeScale) as TypeVariant[]).map(v => (
          <Text key={v} variant={v}>
            {v} · Show us the problem.
          </Text>
        ))}
        <ThemeProvider preference={theme.scheme} script="devanagari">
          <Text variant="title1">समस्या दिखाइए।</Text>
          <Text variant="body">
            एक छोटा वीडियो रिकॉर्ड करें या बस बोलें। सक्षम शिकायत लिखता है।
          </Text>
        </ThemeProvider>
        <Text tone="secondary">Secondary text</Text>
        <Text tone="accent">Accent text (links, emphasis)</Text>
      </Section>

      <Section title="Colour tokens">
        <Row>
          {(
            [
              ['background', colors.background],
              ['surface', colors.surface],
              ['accent', colors.accent],
              ['navActive', colors.navActive],
              ['border', colors.border],
            ] as const
          ).map(([name, value]) => (
            <Swatch key={name} name={name} color={value} />
          ))}
        </Row>
        <Row>
          {(['sage', 'sky', 'lavender', 'peach'] as const).map(t => (
            <Swatch key={t} name={`tile.${t}`} color={colors.tile[t].bg} />
          ))}
        </Row>
      </Section>

      <Section title="Elevation & glass">
        {(['flat', 'low', 'raised', 'floating'] as ElevationName[]).map(level => (
          <GlassCard key={level} elevation={level}>
            <Text variant="headline">{level}</Text>
            <Text variant="footnote" tone="secondary">
              Contact, key and ambient shadows; lit sheen and rim
            </Text>
          </GlassCard>
        ))}
        <GlassCard onPress={noop} accessibilityLabel="Pressable card">
          <Text variant="headline">Pressable card</Text>
          <Text variant="footnote" tone="secondary">
            Press: scale 0.97 + shadow shrink (spring)
          </Text>
        </GlassCard>
      </Section>

      <Section title="Hero (tilt with device motion)">
        <TiltCard>
          <View style={{ gap: theme.spacing.lg }}>
            <Text variant="title1">Show us the problem.</Text>
            <Text tone="secondary">
              Record a short video or just speak. Saksham writes the complaint and files
              it.
            </Text>
            <Button
              label="Record a video"
              icon="video"
              size="lg"
              onPress={noop}
              fullWidth
            />
            <Row>
              <Button
                label="Speak"
                icon="mic"
                variant="secondary"
                onPress={noop}
                style={styles.flex}
              />
              <Button
                label="Upload"
                icon="image"
                variant="secondary"
                onPress={noop}
                style={styles.flex}
              />
            </Row>
          </View>
        </TiltCard>
      </Section>

      <Section title="Buttons">
        <Button label="Primary" onPress={noop} />
        <Button
          label="Primary with icon"
          icon="forward"
          iconPosition="end"
          onPress={noop}
        />
        <Button label="Secondary" variant="secondary" onPress={noop} />
        <Button label="Ghost" variant="ghost" onPress={noop} />
        <Button label="Loading" loading onPress={noop} />
        <Button label="Disabled" disabled onPress={noop} />
        <Row>
          <Button label="Small" size="sm" onPress={noop} />
          <Button label="Small secondary" size="sm" variant="secondary" onPress={noop} />
        </Row>
        <Row>
          <IconButton icon="back" accessibilityLabel="Back" onPress={noop} />
          <IconButton icon="retake" accessibilityLabel="Retake" onPress={noop} />
          <IconButton
            icon="mic"
            accessibilityLabel="Speak"
            variant="accent"
            onPress={noop}
          />
          <IconButton
            icon="close"
            accessibilityLabel="Close"
            variant="plain"
            onPress={noop}
          />
          <IconButton icon="edit" accessibilityLabel="Edit" disabled onPress={noop} />
        </Row>
      </Section>

      <Section title="Chips">
        <Row>
          <Chip label="Electrical" />
          <Chip label="Ward 12" icon="pin" />
          <Chip label="Priority: High" tone="accent" />
        </Row>
        <Row>
          <Chip label="Received" tone="info" />
          <Chip label="In progress" tone="progress" />
          <Chip label="Resolved" tone="success" />
          <Chip label="SLA at risk" tone="warning" />
          <Chip label="Overdue" tone="danger" />
        </Row>
        <Row>
          <Chip
            label="Selectable"
            selected={chip}
            onPress={() => {
              setChip(c => !c);
            }}
          />
        </Row>
      </Section>

      <Section title="Tiles">
        <Row>
          <View style={styles.flex}>
            <Tile
              tone="sage"
              icon="tree"
              title="Parks"
              subtitle="2 open"
              onPress={noop}
            />
          </View>
          <View style={styles.flex}>
            <Tile
              tone="sky"
              icon="water"
              title="Water"
              subtitle="1 open"
              onPress={noop}
            />
          </View>
        </Row>
        <Row>
          <View style={styles.flex}>
            <Tile
              tone="lavender"
              icon="streetlight"
              title="Streetlights"
              onPress={noop}
            />
          </View>
          <View style={styles.flex}>
            <Tile
              tone="peach"
              icon="road"
              title="Roads"
              subtitle="Potholes"
              onPress={noop}
            />
          </View>
        </Row>
      </Section>

      <Section title="Progress & timeline">
        <ProgressBar value={0.62} accessibilityLabel="Progress" />
        <ProgressBar value={1} tone="success" accessibilityLabel="Done" />
        <GlassCard>
          <Timeline
            stateLabels={{
              done: 'completed',
              current: 'in progress',
              upcoming: 'pending',
            }}
            steps={[
              {
                id: '1',
                title: 'Video received',
                subtitle: 'Issue, location and department detected',
                state: 'done',
              },
              {
                id: '2',
                title: 'Filed on official portal',
                subtitle: 'Reference PG-000000 · yesterday',
                state: 'done',
              },
              {
                id: '3',
                title: 'Assigned to field team',
                subtitle: '2h ago',
                state: 'current',
              },
              {
                id: '4',
                title: 'Resolved',
                subtitle: 'You confirm with a quick video',
                state: 'upcoming',
              },
            ]}
          />
        </GlassCard>
      </Section>

      <Section title="Navigation">
        <NavBar
          activeKey={tab}
          onSelect={setTab}
          items={[
            { key: 'home', label: 'Home', icon: 'home' },
            { key: 'reports', label: 'Reports', icon: 'reports' },
            { key: 'schemes', label: 'Schemes', icon: 'schemes' },
            { key: 'profile', label: 'Profile', icon: 'profile' },
          ]}
        />
      </Section>

      <Section title="Forms">
        <TextField
          label="Title"
          value={text}
          onChangeText={setText}
          helper="Keep it short and specific"
        />
        <TextField label="Title (error)" value="" error="Title is required" />
        <TextField
          label="Description"
          multiline
          value="Pole near the lane is dark at night."
        />
        <TextField label="Disabled" disabled value="Not editable" />
        <OptionGroup
          label="Priority"
          value={priority}
          onChange={setPriority}
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ]}
        />
        <OptionGroup
          label="Department"
          layout="list"
          value={dept}
          onChange={setDept}
          options={[
            { value: 'municipal', label: 'Municipal Corporation', icon: 'streetlight' },
            { value: 'jal', label: 'Jal Board', icon: 'water' },
            { value: 'pwd', label: 'Public Works', icon: 'road' },
          ]}
        />
      </Section>

      <Section title="States">
        <GlassCard>
          <EmptyState
            title="No reports yet"
            message="Reports you file will show up here."
            actionLabel="Report an issue"
            onAction={noop}
          />
        </GlassCard>
        <GlassCard>
          <ErrorState
            title="Couldn't load your reports"
            message="Check your connection."
            retryLabel="Try again"
            onRetry={noop}
          />
        </GlassCard>
        <GlassCard>
          <View style={{ gap: theme.spacing.sm }}>
            <Skeleton height={20} width="60%" />
            <Skeleton height={14} />
            <Skeleton height={14} width="80%" />
          </View>
        </GlassCard>
      </Section>

      <Section title="Screen building blocks">
        <Logo size={48} accessibilityLabel="Saksham" />
        <ScreenHeader
          title="Track report"
          subtitle="SB-2026-04811"
          onBack={noop}
          backLabel="Back"
        />
        <StepProgress current={2} total={5} accessibilityLabel="Step 2 of 5" />
        <Card
          title="Section title"
          subtitle="Bounded card with a header"
          icon="flag"
          actionLabel="See all"
          onAction={noop}
        >
          <ListRow
            icon="shield"
            iconTone="accent"
            title="Consent and permissions"
            subtitle="1 of 2 optional on"
            onPress={noop}
          />
          <RowDivider />
          <ListRow
            icon="bell"
            title="Send me updates"
            subtitle="Status changes by SMS"
            switchValue
            onSwitchChange={noop}
          />
          <RowDivider />
          <ListRow icon="trash" title="Delete my account" destructive onPress={noop} />
        </Card>
        <Banner
          tone="accent"
          icon="clock"
          title="Saksham follows up for you"
          message="We'll chase the department on 30 Nov."
        />
        <Banner
          tone="warning"
          icon="wifiOff"
          title="You're offline"
          message="Changes will wait until you're back online."
          actionLabel="Retry"
          onAction={noop}
        />
        <Banner tone="danger" title="The upload didn't finish" />
        <ReportCard
          title="Streetlight not working near Block B"
          meta="SB-2026-04811 · Ward 14"
          statusLabel="Assigned"
          statusTone="progress"
          detail="Due in 4 days"
          icon="streetlight"
          tone="peach"
          progress={0.65}
          progressLabel="Progress"
          onPress={noop}
        />
        <ReportCardSkeleton />
        <ProgressPanel
          title="Sending your report"
          status="Uploading, 42%"
          message="Keep the app open."
          value={0.42}
        />
        <Card>
          <OtpInput
            value="1234"
            onChange={noop}
            autoFocus={false}
            accessibilityLabel="6-digit code"
          />
          <Waveform
            levels={[0.1, 0.3, 0.6, 0.9, 0.5, 0.2, 0.7, 0.4, 0.8, 0.3, 0.1, 0.5]}
            height={48}
          />
        </Card>
        <PermissionPrompt
          icon="mic"
          title="Allow the microphone"
          message="So you can describe the problem in your own words."
          blocked={false}
          blockedTitle="Permission is turned off"
          blockedMessage="Turn it on in Settings."
          allowLabel="Allow"
          settingsLabel="Open Settings"
          onAllow={noop}
          onOpenSettings={noop}
        />
        <LoadingState label="Loading your reports" />
      </Section>

      <Section title="Icons">
        <Row>
          {iconNames.map(name => (
            <View key={name} style={[styles.icon, { gap: theme.spacing.xxs }]}>
              <Icon name={name} color={colors.textPrimary} />
              <Text variant="label" tone="secondary">
                {name}
              </Text>
            </View>
          ))}
        </Row>
      </Section>
    </View>
  );
}

function Swatch({ name, color }: { name: string; color: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.swatch, { gap: theme.spacing.xs }]}>
      <View
        style={[
          styles.chipColor,
          {
            backgroundColor: color,
            borderRadius: theme.radius.md,
            borderColor: theme.colors.border,
          },
        ]}
      />
      <Text variant="label" tone="secondary">
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  flex: { flex: 1 },
  swatch: { width: 72, alignItems: 'center' },
  chipColor: { width: 56, height: 56, borderWidth: 1 },
  icon: { width: 64, alignItems: 'center' },
});
