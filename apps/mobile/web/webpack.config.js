/**
 * Web build of the mobile app (React Native for Web): the same screens, components and design
 * tokens as iOS and Android. Native-only modules are aliased to web shims in ./shims, which
 * implement the API surface the app uses with browser features (camera, recorder, storage, blur).
 */
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');

const app = path.resolve(__dirname, '..');
const shim = name => path.resolve(__dirname, 'shims', name);

// RN libraries that ship untranspiled JSX/Flow or need the worklets plugin on web.
const transpile = [
  'react-native-reanimated',
  'react-native-worklets',
  'react-native-gesture-handler',
  'react-native-safe-area-context',
  'react-native-screens',
  'react-native-svg',
  '@react-navigation',
  '@shopify/flash-list',
  'react-native-get-random-values',
  '@react-native-community/netinfo',
  'react-native-localize',
  'react-native-image-picker',
  'react-native-is-edge-to-edge',
];

module.exports = (env, argv) => ({
  mode: argv.mode ?? 'development',
  entry: path.resolve(__dirname, 'index.web.tsx'),
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'assets/[name].[contenthash].js',
    publicPath: '/',
    clean: true,
  },
  resolve: {
    extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
    alias: {
      'react-native$': 'react-native-web',
      '@app': path.join(app, 'src/app'),
      '@domain': path.join(app, 'src/domain'),
      '@data': path.join(app, 'src/data'),
      '@features': path.join(app, 'src/features'),
      '@ui': path.join(app, 'src/ui'),
      '@lib': path.join(app, 'src/lib'),
      'react-native-config': shim('config.ts'),
      'react-native-mmkv': shim('mmkv.ts'),
      'react-native-keyboard-controller': shim('keyboard-controller.tsx'),
      'react-native-haptic-feedback': shim('haptics.ts'),
      '@react-native-community/blur': shim('blur.tsx'),
      'react-native-permissions': shim('permissions.ts'),
      'react-native-vision-camera': shim('vision-camera.tsx'),
      'react-native-nitro-sound': shim('nitro-sound.ts'),
      'react-native-video': shim('video.tsx'),
      '@react-native/assets-registry/registry': shim('assets-registry.ts'),
    },
  },
  module: {
    rules: [
      // Some RN libraries are ES modules that import without file extensions.
      { test: /\.m?js$/, resolve: { fullySpecified: false } },
      {
        test: /\.[jt]sx?$/,
        include: [
          path.join(app, 'src'),
          __dirname,
          path.resolve(app, '../../packages/contracts/src'),
          ...transpile.map(
            p => new RegExp(`node_modules[\\\\/]${p.replace('/', '[\\\\/]')}`),
          ),
        ],
        use: {
          loader: 'babel-loader',
          options: {
            // The app's Babel config, with ES modules kept for webpack (the RN preset otherwise
            // emits CommonJS, which breaks webpack's module handling on the web).
            babelrc: false,
            configFile: false,
            cacheDirectory: true,
            sourceType: 'unambiguous',
            presets: [
              [
                'module:@react-native/babel-preset',
                { disableImportExportTransform: true },
              ],
            ],
            plugins: require(path.join(app, 'babel.config.js')).plugins,
          },
        },
      },
      {
        test: /\.(png|jpe?g|gif|svg|ttf|otf|woff2?)$/,
        type: 'asset/resource',
        generator: { filename: 'assets/[name].[contenthash][ext]' },
      },
    ],
  },
  plugins: [
    new HtmlWebpackPlugin({ template: path.resolve(__dirname, 'index.html') }),
    new webpack.DefinePlugin({
      __DEV__: JSON.stringify(argv.mode !== 'production'),
      'process.env.NODE_ENV': JSON.stringify(argv.mode ?? 'development'),
      'process.env.SAKSHAM_DATA_SOURCE': JSON.stringify(
        process.env.SAKSHAM_DATA_SOURCE ?? 'http',
      ),
      'process.env.SAKSHAM_BETA_OTP_CODE': JSON.stringify(
        process.env.SAKSHAM_BETA_OTP_CODE ?? '',
      ),
    }),
  ],
  devServer: {
    port: 3100,
    historyApiFallback: true,
    proxy: [
      { context: ['/v1', '/health', '/local-media'], target: 'http://localhost:3000' },
    ],
  },
  performance: { hints: false },
});
