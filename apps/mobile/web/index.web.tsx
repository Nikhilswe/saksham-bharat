/** Web entry: the same App as iOS and Android, rendered with React Native for Web. */
import NetInfo from '@react-native-community/netinfo';
import { AppRegistry, type RootTag } from 'react-native';

import App from '../src/app/App';

// NetInfo's web default probes a Google URL, which a page on another origin can't read, so the app
// would think it is offline. Probe our own API instead (same origin: CloudFront or nginx).
NetInfo.configure({
  reachabilityUrl: '/health/live',
  reachabilityMethod: 'GET',
  reachabilityTest: response => Promise.resolve(response.status === 200),
  reachabilityShortTimeout: 5_000,
  reachabilityLongTimeout: 60_000,
});

AppRegistry.registerComponent('Saksham', () => App);
const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing #root');
// react-native-web takes the DOM element; React Native's types only know native root tags.
AppRegistry.runApplication('Saksham', {
  rootTag: root as unknown as RootTag,
  initialProps: {},
});
