# Design system

Code lives in `src/ui`. Features import from `@ui` only. Decisions are in
[ADR 0005](adr/0005-theming-and-design-tokens.md); this page covers how to use
the system.

## Principles

1. **Everything is a token.** Components never hard-code colours or sizes. Lint
   enforces this with `react-native/no-color-literals` and `no-inline-styles`.
2. **Both themes are first-class.** Every text/background pairing is
   contrast-tested in CI (`src/ui/theme/contrast.test.ts`).
3. **Calm, not loud.** The backgrounds are fixed and solid. Tiles and nav use
   pastels. There is one calm jade accent, used only for primary emphasis.
4. **Depth from light, not lines.** Soft layered shadows, a top-lit sheen and
   rim, and a spring press that sinks the surface. No hard dark outlines
   ([ADR 0009](adr/0009-jade-accent-and-soft-depth.md)).
5. **Accessible by construction.** Roles, labels, 44pt targets, dynamic type
   and Reduce Motion support are built into the primitives, so a feature gets
   them without extra work.

## Tokens (`src/ui/theme/tokens`)

| Group                   | File            | Notes                                                            |
| ----------------------- | --------------- | ---------------------------------------------------------------- |
| Palette (primitives)    | `palette.ts`    | Raw hex values. Never used by components directly.               |
| Colours (semantic)      | `colors.ts`     | `lightColors` / `darkColors`, typed `ColorTokens`                |
| Spacing, radius, layout | `scale.ts`      | 4-pt spacing grid; `minTouchTarget: 44`; `gutter: 20`            |
| Elevation               | `elevation.ts`  | `flat · low · raised · floating`, each an ambient + key shadow   |
| Typography              | `typography.ts` | Type scale, font family per script and weight, dynamic-type caps |
| Motion                  | `motion.ts`     | Durations (200–300 ms), springs, press scale 0.97                |

Use them through `useTheme()`:

```tsx
const theme = useTheme();
<View style={{ padding: theme.spacing.lg, backgroundColor: theme.colors.surface }} />;
```

### Colour roles

| Token                                           | Light                 | Dark                  | Use                                                    |
| ----------------------------------------------- | --------------------- | --------------------- | ------------------------------------------------------ |
| `background`                                    | `#F4F6FA`             | `#0E1224`             | Screen background (fixed, solid)                       |
| `surface`                                       | `#FFFFFF`             | `#1A2038`             | Cards, inputs                                          |
| `textPrimary`                                   | `#121735`             | `#F2F4FA`             | Body and headings                                      |
| `textSecondary`                                 | `#5A6080`             | `#A6ADC8`             | Supporting text                                        |
| `accent`                                        | `#2FA89B`             | `#2FA89B`             | Primary button fill, indicators. **Never as text.**    |
| `textOnAccent`                                  | `#121735`             | `#121735`             | Text on the accent (6.0:1)                             |
| `accentPressed`                                 | `#56C2B6`             | `#6ED3C6`             | Pressed fill: lighter, so ink stays readable           |
| `accentSubtle`                                  | `#D3F0EB` / `#1D7268` | `#163A38` / `#6ED3C6` | Accent chips, the current timeline step                |
| `accentText`                                    | `#1D7268`             | `#6ED3C6`             | Accent-coloured text and links                         |
| `tile.{sage,sky,lavender,peach}`                | pastels               | muted deep            | Category tiles. Each has `fg` and `fgSecondary`        |
| `status.{info,progress,success,warning,danger}` | tint + deep fg        | deep + light fg       | Status chips, errors                                   |
| `navActive`                                     | sky pastel            | deep sky              | Active nav pill, selected options                      |
| `hairline`                                      | ink 6%                | white 7%              | Near-invisible outline on pressables (no hard borders) |
| `border`                                        | `#D5DAE6`             | `#343C5E`             | Text-input outlines only                               |
| `rimLight`, `innerShade`, `sheen`               |                       |                       | The lit face of raised surfaces (see Depth)            |

Why the accent never carries white text: white on `#2FA89B` is 2.9:1, which
fails WCAG AA. Primary buttons use dark ink on the accent instead. The accent
replaced orange `#F07A2E` in [ADR 0009](adr/0009-jade-accent-and-soft-depth.md).

Every category maps to exactly one tile tone. The mapping lives with the
category definitions in `domain` (M3) and is resolved to colours in the UI.

### Glass

`GlassCard` is the frosted surface.

- **iOS:** a native blur (`@react-native-community/blur`) under a theme tint
  (`glassTint`).
- **Android, and iOS with Reduce Transparency on:** `glassFallback`, a near-opaque
  surface that passes contrast on its own.
- The shadow sits on an outer view and the clipping on an inner one, so rounded
  corners don't cut the shadow off.

### Depth

Depth comes from light falling on a surface, never from dark outlines
([ADR 0009](adr/0009-jade-accent-and-soft-depth.md)).

- **Outer shadows** (`toBoxShadow`) come in three layers: a faint, wide
  **contact** shadow, a **key** shadow and a soft **ambient** one. A test
  ensures any tight shadow (blur ≤ 6) stays at or below 10% opacity, so it can
  never read as a border. Dark mode scales opacity ×1.6.
- **The lit face** (`DepthFace`) is a top-lit `sheen` gradient (native
  `backgroundImage`), a bright top rim and a very soft shade inside the bottom
  edge. It is rendered as the first child of the surface, so it paints above
  the fill and below the content and never dims text.
- **Press:** the surface sinks towards a lower level. It moves down by the
  height it loses (`lift`), scales to 0.97, and its shadows tighten.
- **Tiles** rest at `raised` and sink to `low`. The icon sits on an embossed
  badge (`tileBadge`) with its own small shadow and rim.
- Text under the sheen's brightest point and on the badge is contrast-tested.
- Everything uses RN's multi-layer `boxShadow` (New Architecture; Android 9+).

## Typography

- Inter is used for Latin and Noto Sans Devanagari for Devanagari. Static
  weights 400/500/600/700 are bundled in `assets/fonts` (OFL licences
  alongside).
- Font files are named by **PostScript name** (`Inter-SemiBold.ttf`), so one
  `fontFamily` string works on iOS and Android. React Native can't synthesise
  weights for custom fonts, so each weight is its own family.
- `ThemeProvider script="devanagari"` switches every `Text` to Noto. It also
  adds 18% line height so matras aren't clipped, and removes letter spacing.
  More scripts mean adding a font and a row in `fontFamilies` (ADR 0007).
- Each variant has a `maxFontSizeMultiplier`: body text can grow to 2×, while
  dense labels like nav captions cap at 1.4× to protect layouts.

| Variant  | Size / line | Weight   |
| -------- | ----------- | -------- |
| display  | 30 / 36     | bold     |
| title1   | 22 / 28     | bold     |
| title2   | 19 / 25     | bold     |
| headline | 17 / 22     | semibold |
| body     | 15 / 22     | regular  |
| callout  | 14 / 20     | regular  |
| footnote | 13 / 18     | regular  |
| caption  | 12 / 16     | medium   |
| label    | 11 / 14     | semibold |
| button   | 17 / 22     | semibold |

Adding a font: copy the TTF to `assets/fonts/` named by its PostScript name,
then run `bundle exec ruby scripts/ios/link-fonts.rb`. Android picks it up
automatically through the `assets` source set.

## Components (`src/ui/components`)

| Component                   | Purpose                                                                                            | Accessibility built in                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `Text`                      | All copy; variant, tone, script font                                                               | Dynamic-type cap per variant                                 |
| `Icon`                      | 24-grid stroke icons (`iconNames`)                                                                 | Hidden from screen readers                                   |
| `PressableSurface`          | Shared 3D press: scale + shadow spring, haptic                                                     | `button` role, disabled state                                |
| `GlassCard`                 | Frosted surface, optionally pressable                                                              | Label passthrough                                            |
| `TiltCard`                  | Hero card with device-motion parallax                                                              | No sensor under Reduce Motion                                |
| `Button`                    | primary / secondary / ghost; lg 64 · md 56 · sm 48                                                 | Label, busy, disabled; haptic on primary                     |
| `IconButton`                | Icon-only, ≥44pt                                                                                   | `accessibilityLabel` is **required**                         |
| `Chip`                      | Status / category tag, optional toggle                                                             | Selected state; hitSlop to 44pt                              |
| `Tile`                      | Pastel category tile                                                                               | Title + subtitle combined into one label                     |
| `ProgressBar`               | Animated progress                                                                                  | `progressbar` role with a percentage value                   |
| `Timeline`                  | Vertical status steps                                                                              | Each step reads "title, subtitle, state" (localised)         |
| `NavBar`                    | Floating pill nav with active pill                                                                 | `tablist` / `tab`, selected state                            |
| `TextField`                 | Labelled input, helper, error                                                                      | Label; error announced (hint + live region)                  |
| `OptionGroup`               | Single-select picker (chips or list)                                                               | `radiogroup` / `radio`, checked state                        |
| `EmptyState` / `ErrorState` | Standard empty and error views                                                                     | Header role; errors in a polite live region                  |
| `Skeleton`                  | Loading placeholder                                                                                | Hidden from screen readers (the container announces loading) |
| `Screen`                    | Screen root: background, safe area, gutter; fixed `header`/`footer`, `keyboardAware`, `withNavBar` | Status bar style per theme                                   |
| `Section`                   | Bounded card (or `plain`) with title, subtitle, icon, action                                       | Title is a header; action ≥44pt                              |
| `ScreenHeader`              | Title, subtitle, back/close, trailing slot                                                         | Header role; back button label required                      |
| `StepProgress`              | Segmented progress for multi-step flows                                                            | `progressbar` with step value                                |
| `Banner`                    | Inline notice: accent/info/progress/success/warning/danger                                         | Warnings and errors in a polite live region                  |
| `ListRow` / `RowDivider`    | Settings row: icon badge, title, subtitle, value, chevron or switch                                | One element; `switch` role with checked state                |
| `ToneBadge`                 | Icon on a tile tone (category icons)                                                               | Decorative                                                   |
| `ReportCard` (+ `Skeleton`) | Complaint row: badge, title, meta, progress, status                                                | One tap target; full summary as label                        |
| `ProgressPanel`             | Section with a progress bar for long tasks (upload)                                                | Status text in a live region                                 |
| `PermissionPrompt`          | Explains a permission, or how to re-enable it                                                      | Header; one clear action                                     |
| `OtpInput`                  | One real input drawn as digit cells                                                                | `oneTimeCode` / `sms-otp` autofill; single field             |
| `Waveform`                  | Live mic levels                                                                                    | Decorative; the screen announces state                       |
| `ThumbnailStrip`            | Photo thumbnails with remove buttons                                                               | Labelled images and remove buttons                           |
| `LoadingState`              | Centered spinner with label                                                                        | Busy state, polite announcement                              |

Components take copy as props. They never contain strings, so features pass
`t('…')`.

**Composition rule (M3–M9).** Every screen is a `Screen` built from `Section`s,
so each part has a visible edge and consistent gutters. Titles go in the fixed
header, and the one primary action goes in the fixed footer. Features never set
colours or sizes; they pass tokens through these primitives. `TextField`
gained a `prefix` slot (the +91 country code).

**Picker choice:** the brief's "category/department picker" is an `OptionGroup`
(every option visible, radio semantics) rather than a dropdown. It needs one
fewer tap, it's easier with a screen reader, and our option lists are short.
Revisit it in an ADR if a list grows past about 12 items.

## Motion

- Durations are 200–300 ms. Springs are `press` (snappy) and `gentle` (settle).
- **Reduce Motion** comes from `useReducedMotion()` in `src/ui/motion`, and every
  motion decision goes through it:
  - press uses an instant opacity change instead of scale/shadow springs;
  - no hero tilt, and no sensor subscription;
  - skeletons are static;
  - **haptics off** (brief §5);
  - springs also pass `ReduceMotion.System` as a second guard.
- Haptics: `impactLight` on primary actions and `selection` on tiles. All go
  through `@lib/haptics`, which respects the OS haptics setting.

## Component gallery (dev only)

`src/ui/gallery/GalleryScreen.tsx` shows every primitive in every state, in
light and dark side by side, with a switch for one theme at a time. Use it to
check blur, shadows, press feel, haptics, dynamic type and screen-reader output
on a real device.

- It only appears when the flavor is `dev` **and** it's a debug build
  (`isGalleryEnabled` in `src/app/config.ts`). It's a dev-only route, opened from
  Profile → Developer tools or `saksham://dev/gallery`.
- Gallery copy is fixture text, so the gallery is exempt from the i18n lint rule.

## Testing

- `contrast.test.ts` checks every text/background pairing in both themes for
  ≥ 4.5:1, plus 3:1 for focus rings and indicators.
- `components.test.tsx` queries by role and label, which also verifies the
  accessibility wiring. Reduce Motion is tested through the
  `motion/useReducedMotion` seam.
- Reanimated runs under Jest via `react-native-reanimated/jest/resolver`.
