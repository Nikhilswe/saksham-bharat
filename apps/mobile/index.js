/**
 * @format
 */

// Must be first: polyfills crypto.getRandomValues for `uuid` (idempotency keys, media IDs).
import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';

import { name as appName } from './app.json';
import App from './src/app/App';

AppRegistry.registerComponent(appName, () => App);
