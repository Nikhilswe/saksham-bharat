import { Image, ScrollView, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { IconButton } from './IconButton';

export interface Thumbnail {
  id: string;
  uri: string;
}

export interface ThumbnailStripProps {
  items: readonly Thumbnail[];
  /** Omit to make the strip read-only. */
  onRemove?: (id: string) => void;
  /** Spoken label for each remove button, e.g. "Remove photo 2". */
  removeLabel?: (index: number) => string;
  /** Spoken label for each image, e.g. "Photo 2 of 3". */
  imageLabel: (index: number) => string;
  size?: number;
  testID?: string;
}

/** Horizontal strip of photo thumbnails, each with an optional remove button. */
export function ThumbnailStrip({
  items,
  onRemove,
  removeLabel,
  imageLabel,
  size = 88,
  testID,
}: ThumbnailStripProps) {
  const theme = useTheme();
  return (
    <ScrollView
      testID={testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: theme.spacing.md, paddingVertical: theme.spacing.xs }}
    >
      {items.map((item, index) => (
        <View key={item.id} style={{ width: size, height: size }}>
          <Image
            source={{ uri: item.uri }}
            accessible
            accessibilityRole="image"
            accessibilityLabel={imageLabel(index)}
            style={[
              styles.image,
              { borderRadius: theme.radius.md, backgroundColor: theme.colors.skeleton },
            ]}
          />
          {onRemove && removeLabel ? (
            <View style={styles.remove}>
              <IconButton
                icon="close"
                variant="surface"
                accessibilityLabel={removeLabel(index)}
                onPress={() => {
                  onRemove(item.id);
                }}
              />
            </View>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: '100%' },
  remove: { position: 'absolute', top: -6, right: -6 },
});
