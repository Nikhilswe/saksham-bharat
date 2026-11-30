module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // zod 4 (shared contracts) ships `export * as core from …`, which Metro's preset doesn't transform.
    '@babel/plugin-transform-export-namespace-from',
    [
      'module-resolver',
      {
        root: ['.'],
        extensions: ['.ts', '.tsx', '.js', '.json'],
        // Keep in sync with tsconfig.json "paths".
        alias: {
          '@app': './src/app',
          '@domain': './src/domain',
          '@data': './src/data',
          '@features': './src/features',
          '@ui': './src/ui',
          '@lib': './src/lib',
        },
      },
    ],
    // Must be last (Reanimated 4 / worklets).
    'react-native-worklets/plugin',
  ],
};
